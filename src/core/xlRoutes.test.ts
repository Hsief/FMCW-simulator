import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import { type CachedMeshBvhEntry, MeshBvhRegistry, raycastMeshBvhFirst } from './meshBvh';
import { builtInAssetId, loadModeledSite } from './modeledSites';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { buildRouteTemplates, computeRouteLengthM } from './routePlanner';
import type { Vec3 } from './types';
import { WORLD_PRESET_META } from './world';
import type { XLSite } from './xlSites';

// Independent contract for the open street grid. Coordinates are metres in
// the mesh itself, not the dimensions of a minimap or far clipping plane.
const corridors = {
  urbanTraffic: { east: 900, north: 400, blockX: 180, blockY: 200 },
  urban_xl:     { east: 900, north: 400, blockX: 180, blockY: 200 },
  garage_xl:    { east: 280, north: 100, blockX: 140, blockY: 100 },
  warehouse_xl: { east: 280, north: 100, blockX: 140, blockY: 100 },
  port_xl:      { east: 960, north: 320, blockX: 240, blockY: 160 },
  tunnel_xl:    { east: 1980, north: 50, blockX: 3960, blockY: 50 },
} satisfies Record<XLSite, object>;

// Sweep a straight, oriented corridor around every segment, including
// overhang and rounded-corner chords. This checks geometric clearance only,
// not the controller's dynamic tracking error. Sample both wheel tracks.
function checkSegment(mesh: CachedMeshBvhEntry, from: Pick<Vec3, 'x' | 'y'>, to: Pick<Vec3, 'x' | 'y'>) {
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
  assert.ok(length > 0 && Number.isFinite(length));
  const transform = new Matrix4().makeRotationZ(Math.atan2(dy, dx)).setPosition(from.x, from.y, 0);
  const swept = new Box3(new Vector3(-2.2, -1.1, .08), new Vector3(length + 2.2, 1.1, 2.2));
  assert.equal(mesh.bvh.intersectsBox(swept, transform), false,
    `blocked segment (${from.x}, ${from.y}) to (${to.x}, ${to.y})`);
  const samples = Math.ceil(length / 10);
  for (let i = 0; i <= samples; i++) {
    for (const lateral of [-.78, .78]) {
      const x = from.x + i / samples * dx - lateral * dy / length;
      const y = from.y + i / samples * dy + lateral * dx / length;
      const floor = raycastMeshBvhFirst(mesh, x, y, 1.8, 0, 0, -1, .01, 2);
      assert.ok(floor && Math.abs(floor.t - 1.8) < .01, `missing or raised deck at (${x}, ${y})`);
    }
  }
}

for (const id of Object.keys(corridors) as XLSite[]) {
  test(`${id}: full street network, planned path and distant mesh contact`, async () => {
    const { east, north, blockX, blockY } = corridors[id];
    const { root, object } = await loadModeledSite(id);
    const mesh = MeshBvhRegistry.getByKey('imported_' + builtInAssetId(id));
    assert.ok(mesh && object.triMeshData);
    let triangles = 0;
    root.traverse(node => {
      if (node instanceof Mesh) triangles += (node.geometry.index ?? node.geometry.attributes.position).count / 3;
    });
    assert.equal(triangles, mesh.triangleCount);
    assert.equal(triangles * 3, object.triMeshData.indices.length);
    const { defaultWaypoints: path } = WORLD_PRESET_META[id];
    assert.equal(path[0].x, -east);
    assert.equal(path.at(-1)!.x, east);
    assert.ok(path.every(p => p.y === 0));
    checkSegment(mesh, path[0], path.at(-1)!);
    // A single uninterrupted beam checks the entire axis, beyond the former
    // mesh ends. This range is a geometry probe, not a sensor range claim.
    assert.equal(raycastMeshBvhFirst(mesh, -east, 0, 1.8, 1, 0, 0, .01, 2 * east), null);
    const south = id === 'tunnel_xl' ? 0 : -north;
    for (let x = -east; x <= east; x += blockX)
      checkSegment(mesh, { x, y: south }, { x, y: north });
    for (let y = south; y <= north; y += blockY)
      if (y !== 0) checkSegment(mesh, { x: -east, y }, { x: east, y });
    for (const x of [-east, east]) {
      const loop = buildRouteTemplates(id, { x, y: 0, z: .86 }, 'vehicle').find(t => t.id === 'north_loop');
      assert.ok(loop?.closedLoop);
      const points = loop.waypoints;
      assert.ok(computeRouteLengthM(points, true) > 4 * east + 2 * north - 30);
      assert.equal(Math.max(...points.map(p => p.y)), north);
      for (let i = 0; i < points.length; i++) checkSegment(mesh, points[i], points[(i + 1) % points.length]);
    }

    // Independent renderer ray at a distant road section, and an actual
    // drive on that same deck. Never supply a backup plane to Rapier.
    const start = { x: east - 73.25, y: north, z: .86 };
    const floor = raycastMeshBvhFirst(mesh, start.x, start.y, 1.8, 0, 0, -1, .01, 3);
    const drawn = new Raycaster(new Vector3(start.x, start.y, 1.8), new Vector3(0, 0, -1), .01, 3)
      .intersectObject(root, true)[0];
    assert.ok(floor && drawn && Math.abs(floor.t - drawn.distance) < 1e-5);
    await initRapierPhysics();
    const physics = new PhysicsWorldManager({ enableGroundPlane: false, terrainPreset: id });
    try {
      physics.spawnEgo(start, Math.PI);
      physics.addStaticObject(object);
      physics.stepFixedSubsteps(180, createZeroDrivingInput());
      assert.ok(physics.getTelemetry().grounded);
      physics.stepFixedSubsteps(300, { ...createZeroDrivingInput(), throttle: 1 });
      const end = physics.getEgoBodyPose().position;
      assert.ok(physics.getTelemetry().grounded);
      assert.ok(start.x - end.x > 12 && Math.abs(end.y - north) < 1, JSON.stringify(end));
      console.log(id, { triangles, straightM: 2 * east, drivenM: start.x - end.x });
      // Removing the raised faces from collision would also yield a clean
      // drive. Require a real impact at the same end wall that LiDAR sees.
      const x = object.dimensions.x / 2 - 14;
      const wall = raycastMeshBvhFirst(mesh, x, 0, .58, 1, 0, 0, .01, 18);
      // Indoor shutters terminate at x=299.34, ahead of the 299.70 wall.
      const expected = id === 'garage_xl' || id === 'warehouse_xl' ? 13.34 : 13.60;
      assert.ok(wall && Math.abs(wall.t - expected) < 1e-4);
      physics.spawnEgo({x,y:0,z:.86});
      physics.clearCollisionCounters();
      physics.stepFixedSubsteps(180,createZeroDrivingInput());
      assert.equal(physics.getTelemetry().collisionCount, 0);
      physics.stepFixedSubsteps(360,{...createZeroDrivingInput(),throttle:1});
      const finalX = physics.getEgoBodyPose().position.x;
      assert.ok(physics.getTelemetry().collisionCount > 0);
      assert.ok(finalX > x+wall.t-4 && finalX < x+wall.t-1.5, String(finalX));
    } finally {
      physics.dispose();
    }
  });
}

test('tunnel_xl: three vaults, open yards, suspended spans and uniform central section', async () => {
  await loadModeledSite('tunnel_xl');
  const mesh = MeshBvhRegistry.getByKey('imported_' + builtInAssetId('tunnel_xl'))!;
  const upward = (x: number) => raycastMeshBvhFirst(mesh, x, 0, 1.8, 0, 0, 1, .01, 30);
  const apex = 3.3 + 5.4 * Math.cos(Math.PI / 26);
  for (const x of [-1000, 0, 1000]) {
    const roof = upward(x);
    assert.ok(roof && Math.abs(roof.t + 1.8 - apex) < 1e-5);
  }
  for (const s of [-1, 1]) {
    assert.equal(upward(s * 760), null);
    assert.equal(upward(s * 1930), null);
    const wire = upward(s * 1900);
    assert.ok(wire && Math.abs(wire.t + 1.8 - (8 - .038)) < 1e-5);
    assert.equal(upward(s * 1900.045), null);
  }
  // Point-to-plane X translation diagonal, fixed 15 m horizontal fan.
  function energy(x: number) {
    let sum = 0, hits = 0;
    for (let i = 0; i < 360; i++) {
      const a = i * Math.PI / 180;
      const hit = raycastMeshBvhFirst(mesh, x, 0, 1.8, Math.cos(a), Math.sin(a), 0, .01, 15);
      if (hit) { sum += hit.nx ** 2; hits++; }
    }
    assert.ok(hits > 200);
    return sum;
  }
  for (const x of [-245, 0, 235]) assert.ok(energy(x) <= 1e-12);
  assert.ok(energy(311) > 1);
});
