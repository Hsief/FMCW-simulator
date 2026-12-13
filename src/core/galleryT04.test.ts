import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { chaseView } from './carrierMesh';
import { spawnHeight } from './carriers';
import { buildBatchSpecsFromTemplate, generateLockedObservationSequence } from './experimentRunner';
import { T04, spans } from './galleryT04';
import { MeshBvhRegistry, raycastMeshBvhFirst } from './meshBvh';
import { builtInAssetId, loadModeledSite } from './modeledSites';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { buildRouteTemplates } from './routePlanner';
import { createDefaultEgoConfig, createDefaultLidarConfig, createDefaultImuConfig, createDefaultSlamParams } from './scenes';
import { SPAWN_POINTS_BY_PRESET, WORLD_PRESET_META, WorldChunkManager, computeObjectWorldAabb } from './world';
import { quatFromEulerZYX } from './math';

const id = 'gallery_t04';
const asset = loadModeledSite(id);
const bvh = () => MeshBvhRegistry.getByKey('imported_' + builtInAssetId(id))!;

test('T04 transformed BVH bounds preserve the vertex reduction and reject wrong buffers', async () => {
  const { object } = await asset;
  const p = { x: 123, y: -971, z: 42 }, mesh = object.triMeshData!;
  const other = structuredClone(mesh);
  other.vertices[0] = 950;
  for (let i = 0; i < 16; i++) {
    const q = quatFromEulerZYX(.2 * i, -.17 * i, .05 * i);
    for (const m of [mesh, other]) {
      assert.deepEqual(computeObjectWorldAabb(p, q, [], m, bvh()), computeObjectWorldAabb(p, q, [], m));
    }
  }
});
const close = (actual: number, expected: number, tolerance = 1e-5) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected} ± ${tolerance}`);

test('T04 roof transition, cable undersides, road and portals agree in render, BVH and collision triangles', async () => {
  const { root, object } = await asset;
  assert.equal(await loadModeledSite(id), await asset);
  assert.equal(object.triMeshData!.indices.length, 3 * T04.triangles);
  assert.equal(bvh().triangleCount, T04.triangles);
  let indices = 0, draws = 0;
  root.traverse(node => {
    if (node instanceof Mesh) {
      indices += node.geometry.index!.count;
      draws++;
    }
  });
  assert.equal(indices, 3 * T04.triangles);
  assert.ok(draws <= 16);
  const probe = (x: number, y: number, z: number, dz: number, expected: number | null) => {
    const hit = raycastMeshBvhFirst(bvh(), x, y, z, 0, 0, dz, .05, 20);
    const draw = new Raycaster(new Vector3(x, y, z), new Vector3(0, 0, dz), .05, 20).intersectObject(root, true)[0];
    if (expected == null) {
      assert.equal(draw, undefined);
      assert.equal(hit, null);
    } else {
      assert.ok(hit && draw);
      close(hit.t, expected);
      close(draw.distance, hit.t);
    }
  };
  for (const [i, { x, radius }] of spans.entries()) {
    probe(x, 0, 1.8, 1, [4.988, 5.376, 4.660][i]);
    probe(x + radius + .002, 0, 1.8, 1, null);
  }
  for (const x of [-40, 40]) probe(x, 0, 1.8, 1, null);
  for (const x of [-33, 0, 33]) probe(x, 0, 1.8, 1, 4.6);
  for (const { x, y, z } of WORLD_PRESET_META[id].defaultWaypoints) probe(x, y, z, -1, z);
  assert.equal(raycastMeshBvhFirst(bvh(), -69, 0, 1.8, 1, 0, 0, .05, 138), null);
});

test('T04 limited-range lateral beams lose longitudinal point-to-plane sensitivity only in the uniform section', async () => {
  await asset;
  // Translation along X has point-to-plane Jacobian n_x. Compare identical
  // beams and ranges, without nearest-neighbour matching or estimator feedback.
  function sensitivity(x: number) {
    let energy = 0, count = 0;
    for (let i = 0; i < 360; i++) {
      const a = i * Math.PI / 180;
      const hit = raycastMeshBvhFirst(bvh(), x, 0, 1.8, Math.cos(a), Math.sin(a), 0, .05, 10);
      if (hit) {
        count++;
        energy += hit.nx ** 2;
      }
    }
    assert.ok(count > 200);
    return energy;
  }
  close(sensitivity(0), 0, 1e-12);
  assert.ok(sensitivity(17) > 1);
});

test('T04 industrial perimeter, tree crown, planter and raised lettering are visible to the sensor', async () => {
  const { root } = await asset;
  const probe = (p: [number, number, number], d: [number, number, number]) => {
    const hit = raycastMeshBvhFirst(bvh(), ...p, ...d, .05, 30);
    const rendered = new Raycaster(new Vector3(...p), new Vector3(...d), .05, 30).intersectObject(root, true)[0];
    assert.ok(hit && rendered);
    close(hit.t, rendered.distance);
    return hit.t;
  };
  for (const s of [-1, 1]) {
    close(probe([69 * s, 0, 1.8], [s, 0, 0]), 9.9);
    close(probe([47 * s, -6.4, .3], [-s, 0, 0]), 2.6);
    const roof = probe([36.8 * s, 6.4, 10], [0, 0, -1]);
    assert.ok(roof > 1 && roof < 6);
    // The hole in the zero exposes the plate. The glyph itself is 55 mm proud.
    const plate = probe([54 * s, 0, 7.22], [-s, 0, 0]);
    close(plate, 17.51);
    close(plate - probe([54 * s, 0, 7.85], [-s, 0, 0]), .055);
  }
  close(probe([-29, 10.5, 20], [0, 0, -1]), 5.195);
});

test('T04 routes and batch use the complete course with no implicit ground plane', async () => {
  const { object } = await asset;
  const stream = new WorldChunkManager(id, 81, WORLD_PRESET_META[id].defaultDims);
  const altitude = spawnHeight('uav', id);
  assert.equal(altitude, 3);
  assert.ok(chaseView('uav', id, altitude).eyeZ <= 5.5);
  for (const { position } of SPAWN_POINTS_BY_PRESET[id]!) {
    assert.deepEqual(stream.getObjectsInRadius(position, 120).objects, []);
    const route = buildRouteTemplates(id, position, 'uav')[0];
    assert.equal(route.waypoints.at(-1)!.x, -position.x);
    assert.ok(route.waypoints.every(p => p.y === 0 && p.z === altitude));
  }
  const [spec] = buildBatchSpecsFromTemplate({
    templateId: 'multi_algo_compare', currentScene: id, seed: 124, frames: 2,
    selectedAlgorithms: ['p2p_icp'], egoConfig: createDefaultEgoConfig(id),
    imuConfig: createDefaultImuConfig(), slamParams: createDefaultSlamParams(),
    lidarConfig: { ...createDefaultLidarConfig(), azimuthSamples: 64, rings: 6, outlierRate: 0, dropoutRate: 0 },
  });
  assert.throws(() => generateLockedObservationSequence(spec), /requires its loaded triangle mesh/);
  const a = generateLockedObservationSequence(spec, structuredClone(object));
  const b = generateLockedObservationSequence(spec, structuredClone(object));
  assert.equal(a.dataHash, b.dataHash);
  for (const frame of a.frames) {
    assert.ok(frame.scanTruth.length > 40);
    assert.ok(frame.scanTruth.every(hit => hit.objectId === object.id));
  }
});

test('T04 Rapier settles on the deck and intercepts the end barrier', async () => {
  const { object } = await asset;
  await initRapierPhysics();
  const physics = new PhysicsWorldManager({ enableGroundPlane: false, terrainPreset: id });
  try {
    physics.spawnEgo({ x: 69, y: 0, z: .86 });
    physics.addStaticObject(object);
    physics.stepFixedSubsteps(180, createZeroDrivingInput());
    assert.ok(physics.getTelemetry().grounded);
    const drive = { ...createZeroDrivingInput(), throttle: 1 };
    const trace: number[][] = [];
    for (let i = 0; i < 16; i++) {
      physics.stepFixedSubsteps(30, drive);
      trace.push([physics.getEgoBodyPose().position.x,physics.getEgoLinearVelocityWorld().x,
        physics.getTelemetry().collisionCount, physics.getTelemetry().contactPoints.length]);
    }
    const { x } = physics.getEgoBodyPose().position;
    console.log('T04 barrier (x,vx,events,contacts) every 0.25 s', JSON.stringify(trace));
    assert.ok(x > 74 && x < 78.7, 'end barrier position: ' + x);
    assert.ok(physics.getTelemetry().collisionCount > 0);
    assert.ok(physics.getTelemetry().recentCollisions.some(c=>c.bodyB===object.id && c.normal.x>.8));
  } finally {
    physics.dispose();
  }
});
