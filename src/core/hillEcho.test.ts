import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { hillRoute, type HillSample } from './hillSites';
import { SeededRandom, quatFromEulerZYX, quatRotateVec } from './math';
import { MeshBvhRegistry } from './meshBvh';
import { builtInAssetId, loadModeledSite } from './modeledSites';
import { createDefaultEgoConfig, createDefaultLidarConfig, EgoTrajectoryController, evaluateObjectStateAtTime } from './scenes';
import { buildRayWorldAccel, intersectRayWorldAccel, simulateFmcwScan } from './sensor';
import type { GroundTruthState } from './types';
import { evaluateTerrainHeight, evaluateTerrainNormal } from './world';

const height = 1.8;
const planSpeed = 8;
const zero = { x: 0, y: 0, z: 0 };
const downward = { x: 0, y: 0, z: -1 };

test('ridge_loop: three sagging feeder conductors block a beam but gaps remain clear', async () => {
  const id = 'ridge_loop';
  const { root, object } = await loadModeledSite(id);
  const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object,0,id)], id, 0, undefined, true);
  const path = hillRoute(id);
  // Probe the midpoint of chord #3 (stations 2/6 and 3/6) in the first
  // span. The polygonal wire axis stands 17.5 mm above the parabola there.
  const t = 5/12;
  for (const offset of [-1.3, 0, 1.3]) {
    const tip = (p: HillSample) => {
      const x = p.x - p.ty*13.8, y = p.y + p.tx*13.8;
      return new Vector3(x - p.ty*offset, y + p.tx*offset, evaluateTerrainHeight(id,x,y,0) + 9.15);
    };
    const axis = tip(path[0]).lerp(tip(path[9]), t);
    axis.z -= 2.52*t*(1-t) - .0175;
    const origin = axis.clone();
    origin.z += 1;
    const hit = intersectRayWorldAccel(origin,downward,.01,2,accel);
    const drawn = new Raycaster(origin,new Vector3(0,0,-1),.01,2).intersectObject(root,true)[0];
    assert.ok(hit && drawn);
    const rise = hit.pointWorld.z - axis.z;
    assert.ok(rise > .021 && rise < .026, '25 mm radius, hexagonal section');
    assert.ok(Math.abs(drawn.distance-hit.range) < 1e-5);
    origin.y += .06;
    assert.equal(intersectRayWorldAccel(origin,downward,.01,2,accel), null);
  }
});

// An instantaneous, downward-looking optical head, yaw aligned with the road.
// These are independent metrology probes, not a vehicle motion integrator.
function probePose(p: HillSample, frameIndex: number): GroundTruthState {
  const vz = planSpeed * p.grade;
  return {
    frameIndex, timestamp: p.s / planSpeed,
    pose: {
      position: { x: p.x, y: p.y, z: p.z + height },
      quaternion: quatFromEulerZYX(0, Math.PI / 2, Math.atan2(p.ty, p.tx)),
    },
    velocityWorld: { x: planSpeed * p.tx, y: planSpeed * p.ty, z: vz },
    velocityBody: { x: -vz, y: 0, z: planSpeed },
    angularVelocityBody: zero, accelBody: zero, trueImuAccelBias: zero, trueImuGyroBias: zero,
  };
}

for (const id of ['alpine_pass', 'ridge_loop'] as const) {
  const path = hillRoute(id);
  test(id + ': research route follows the mesh normal and slope with the original sensor mount', () => {
    const ego = createDefaultEgoConfig(id);
    const controller = new EgoTrajectoryController(ego.customWaypoints,true,id,0);
    let minZ = Infinity, maxZ = -Infinity;
    for (let t=.5; t<path.at(-1)!.s/ego.targetSpeed; t+=.5) {
      const state = controller.evaluateState(2*t,t,ego);
      const body = state.carrierPose!;
      const {x,y,z} = body.position;
      const up = quatRotateVec(body.quaternion,{x:0,y:0,z:1});
      const n = evaluateTerrainNormal(id,x,y,0);
      assert.ok(Math.hypot(up.x-n.x,up.y-n.y,up.z-n.z) < 1e-10);
      const lift = state.pose.position.z - evaluateTerrainHeight(id,x,y,0);
      assert.ok(lift > 1.6 && lift < 2, 'vertical laser mount at t=' + t + ' measured ' + lift);
      minZ = Math.min(minZ,z);
      maxZ = Math.max(maxZ,z);
    }
    assert.ok(maxZ-minZ > 70);
  });

  test(id + ': full lane has continuous clearance with two overhead galleries in the pass', async () => {
    const {object} = await loadModeledSite(id);
    const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object,0,id)], id, 0, undefined, true);
    let covered = false, portals = 0, probes = 0, lowest = Infinity;
    for (const [i,p] of path.entries()) {
      const q = path[(i+1)%path.length];
      for (let j=0; j<3; ++j) for (let offset=-5.5; offset<=5.5; offset+=.5) {
        const u = j/3;
        const x = (1-u)*(p.x-offset*p.ty) + u*(q.x-offset*q.ty);
        const y = (1-u)*(p.y+offset*p.tx) + u*(q.y+offset*q.tx);
        const z = evaluateTerrainHeight(id,x,y,0);
        assert.ok(Number.isFinite(z));
        const hit = intersectRayWorldAccel({x,y,z:z+.01},{x:0,y:0,z:1},.01,15,accel);
        if (hit) lowest = Math.min(lowest,hit.range+.01);
        if (offset===0 && j===0 && !!hit!==covered) {
          covered = !!hit;
          portals++;
        }
        ++probes;
      }
    }
    console.log(id,{probes,portals,lowest});
    assert.equal(portals,id === 'alpine_pass' ? 4 : 0);
    assert.ok(lowest > 6.5);
  });

  test(id + ': geometric relief, opposing bends and continuous grade around the seam', () => {
    let left = 0, right = 0, length = 0, ascent = 0, reversals = 0;
    const elevations = path.map(p => p.z);
    const relief = Math.max(...elevations) - Math.min(...elevations);
    for (const [i, p] of path.entries()) {
      const q = path[(i + 1) % path.length];
      const ds = Math.hypot(q.x - p.x, q.y - p.y);
      const dz = q.z - p.z;
      const turn = Math.atan2(p.tx*q.ty - p.ty*q.tx, p.tx*q.tx + p.ty*q.ty);
      left += Math.max(0, turn);
      right += Math.max(0, -turn);
      ascent += Math.max(0, dz);
      if (p.grade*q.grade < 0) reversals++;
      length += Math.hypot(ds, dz);
      assert.ok(ds > 2.9 && ds < 3.1, 'station gap at ' + p.s);
      assert.ok(Math.abs(dz/ds - .5*(p.grade + q.grade)) < .0001);
      assert.ok(Math.abs(p.grade) <= .12 && Math.abs(p.bank) <= .055);
      assert.ok(p.bank * p.curvature <= 0, 'outside edge should rise');
    }
    assert.ok(length > (id === 'alpine_pass' ? 6800 : 4200));
    assert.ok(relief > (id === 'alpine_pass' ? 120 : 60));
    assert.ok(reversals >= 6 && ascent > relief + 4, 'require multiple distinct crests and dips');
    assert.ok(Math.min(left,right) > 3*Math.PI, 'both left and right turns must accumulate over 540 degrees');
    console.log(id, { length, relief, ascent, reversals, leftRad: left, rightRad: right });
  });

  test(id + ': FMCW ranges and signed Doppler across every sampled road cross section', async () => {
    const { root, object } = await loadModeledSite(id);
    const mesh = MeshBvhRegistry.getByKey('imported_' + builtInAssetId(id));
    assert.ok(mesh && object.triMeshData);
    let triangles = 0;
    root.traverse(node => {
      if (node instanceof Mesh) triangles += (node.geometry.index ?? node.geometry.attributes.position).count / 3;
    });
    assert.equal(triangles, mesh.triangleCount);
    assert.equal(3 * triangles, object.triMeshData.indices.length);
    const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object, 0, id)], id, 0, undefined, true);
    const egoConfig = createDefaultEgoConfig(id), rng = new SeededRandom(343);
    const angles = [-60, 0, 60];
    const lidarConfig = {
      ...createDefaultLidarConfig(), scanMechanism: 'custom_schedule' as const,
      customSchedule: angles.map((azimuthDeg, channel) => ({ azimuthDeg, channel, elevationDeg: 0, timeOffsetFrac: 0 })),
      dropoutRate: 0, outlierRate: 0, rangeNoiseStd: 0, rangeNoisePerMeter: 0,
      angleNoiseDeg: 0, dopplerNoiseStd: 0, beamDivergenceMrad: 0,
    };
    let maxRangeError = 0, maxDopplerError = 0, maxDeckError = 0;
    for (const [i, p] of path.entries()) {
      const egoTruthAtStart = probePose(p,i);
      const { scan, truth } = simulateFmcwScan({
        frameIndex: i, frameTimestamp: egoTruthAtStart.timestamp, egoTruthAtStart,
        egoConfig, sceneObjects: [object], lidarConfig, rng, terrainPreset: id, disableFlatGround: true,
      });
      assert.equal(scan.length, angles.length, 'missing cross-section beam at ' + p.s);
      for (const [j, a] of angles.entries()) {
        // Direction = sin(a) * left - cos(a) * up. A static hit on the
        // crossfall z(d) = z(0) + bank*d leaves only the vertical Doppler.
        const angle = a * Math.PI / 180, c = Math.cos(angle);
        const expected = height / (c + p.bank * Math.sin(angle));
        assert.equal(truth[j].objectId, object.id);
        assert.equal(scan[j].ring, j);
        maxRangeError = Math.max(maxRangeError, Math.abs(scan[j].range - expected));
        maxDopplerError = Math.max(maxDopplerError, Math.abs(scan[j].doppler - planSpeed * p.grade * c));
      }
      for (const d of [-4.5, 0, 4.5]) {
        const x = p.x - p.ty*d, y = p.y + p.tx*d;
        const hit = intersectRayWorldAccel({x,y,z:p.z+height}, downward, .01, 3, accel);
        assert.ok(hit && hit.objectId === object.id, 'missing lane floor at ' + p.s);
        maxDeckError = Math.max(maxDeckError, Math.abs(hit.pointWorld.z - p.z - d*p.bank));
        assert.ok(Math.abs(hit.pointWorld.z - evaluateTerrainHeight(id,x,y,0)) < .0001);
      }
    }
    console.log(id, { sections: path.length, triangles, maxRangeError, maxDopplerError, maxDeckError });
    // Float32 vertex coordinates over kilometre-scale meshes. These bounds
    // are numerical consistency checks, not real sensor accuracy claims.
    assert.ok(maxRangeError < .0001);
    assert.ok(maxDeckError < .0001);
    assert.ok(maxDopplerError < 1e-10);
  });

  test(id + ': convex grade hides a low sightline while clearing a high one', async () => {
    // Fixed pairs of road stations, each chord entirely over the pavement.
    // The low line starts uphill (!), so a horizontal plane cannot pass.
    // Geometry probes may exceed the default LiDAR maximum range.
    const [i,j] = id === 'alpine_pass' ? [1896,1939] : [1305,1344];
    const a = path[i], b = path[j];
    const { root, object } = await loadModeledSite(id);
    const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object,0,id)], id, 0, undefined, true);
    const from = new Vector3(a.x,a.y,a.z+height);
    for (const offset of [.15, 2]) {
      const dir = new Vector3(b.x,b.y,b.z+offset).sub(from);
      const distance = dir.length();
      dir.normalize();
      assert.ok(dir.z > 0);
      const hit = intersectRayWorldAccel(from, dir, .01, distance, accel);
      const drawn = new Raycaster(from, dir, .01, distance).intersectObject(root,true)[0];
      if (offset === 2) {
        assert.equal(hit, null);
        assert.equal(drawn, undefined);
      } else {
        assert.ok(hit && drawn && hit.normalWorld.z > .99);
        assert.ok(hit.range > 50 && hit.range < distance - 25);
        assert.ok(Math.abs(drawn.distance - hit.range) < 1e-5);
        const { x, y, z } = hit.pointWorld;
        assert.ok(Math.abs(z - evaluateTerrainHeight(id,x,y,0)) < .0001);
        console.log(id, { targetM: distance, blockedAtM: hit.range });
      }
    }
  });

  test(id + ': both directions of banking block a low horizontal ray only on the uphill side', async () => {
    const { root, object } = await loadModeledSite(id);
    const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object,0,id)], id, 0, undefined, true);
    for (const sign of [-1, 1]) {
      const p = path.reduce((a,b) => sign*a.bank > sign*b.bank ? a : b);
      assert.ok(sign*p.bank > .05);
      const origin = { x:p.x, y:p.y, z:p.z+.125 };
      const up = { x:-sign*p.ty, y:sign*p.tx, z:0 };
      const hit = intersectRayWorldAccel(origin, up, .01, 4.5, accel);
      const rendered = new Raycaster(new Vector3(p.x,p.y,origin.z), new Vector3(up.x,up.y,0), .01, 4.5)
        .intersectObject(root,true)[0];
      assert.ok(hit && rendered);
      assert.ok(Math.abs(hit.range - .125 / Math.abs(p.bank)) < .001);
      assert.ok(Math.abs(rendered.distance - hit.range) < 1e-5);
      assert.equal(intersectRayWorldAccel(origin, {x:-up.x,y:-up.y,z:0}, .01, 4.5, accel), null);
    }
  });
}
