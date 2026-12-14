import assert from 'node:assert/strict';
import test from 'node:test';
import { SeededRandom } from './math';
import {
  buildDynamicActorsForPreset, createDefaultEgoConfig, createDefaultLidarConfig,
  evaluateObjectStateAtTime,
} from './scenes';
import { simulateFmcwScan } from './sensor';
import { WORLD_PRESET_META } from './world';
import { loadModeledSite } from './modeledSites';
import type { SceneObject } from './types';

const preset = 'urbanTraffic';
const dims = WORLD_PRESET_META[preset].defaultDims;
const actors = () => buildDynamicActorsForPreset(preset, dims).filter(o => o.isDynamic);
const state = (o: SceneObject, t: number) =>
  evaluateObjectStateAtTime(o, t, preset, dims.terrainAmplitudeM);

test('urban traffic: repeatable identities, moving vehicles and pedestrians, bounded tracks', () => {
  const objects = actors();
  assert.ok(objects.filter(o => o.kind === 'vehicle').length >= 48);
  assert.ok(objects.filter(o => o.kind === 'pedestrian').length >= 60);
  const ids = new Set(objects.map(o => o.id));
  assert.equal(ids.size, objects.length);
  assert.ok(!ids.has(''));
  const replay = actors();
  for (const t of [0, 0.1, 2.75, 11, 30, 60]) {
    const states = objects.map(o => state(o, t));
    assert.deepEqual(states, replay.map(o => state(o, t)));
    const centers = new Set<string>();
    states.forEach((s, i) => {
      assert.equal(s.id, objects[i].id);
      assert.ok(s.isDynamic && s.colliders.length > 0, s.id);
      const { x, y, z } = s.pose.position;
      assert.ok([x, y, z, ...Object.values(s.linearVelocityWorld),
        ...Object.values(s.pose.quaternion)].every(Number.isFinite), s.id);
      assert.ok(Math.abs(x) <= dims.widthM / 2 && Math.abs(y) <= dims.lengthM / 2, s.id);
      const key = [x,y,z].map(v => v.toFixed(3)).join(',');
      assert.ok(!centers.has(key), `coincident origins at ${t}s: ${s.id}`);
      centers.add(key);
    });
  }
  // Differentiate the trajectory independently of the recorded velocity.
  const t = 0.37, h = 1e-4;
  for (const kind of ['vehicle', 'pedestrian']) {
    const moving = objects.filter(o => {
      if (o.kind !== kind) return false;
      const v = state(o, t).linearVelocityWorld;
      return Math.hypot(v.x, v.y) > 0.05;
    });
    assert.ok(moving.length > 0, kind);
    for (const o of moving) {
      const a = state(o, t-h).pose.position, b = state(o, t+h).pose.position;
      const v = state(o, t).linearVelocityWorld;
      assert.ok(Math.hypot((b.x-a.x)/(2*h)-v.x, (b.y-a.y)/(2*h)-v.y) < 0.01, o.id);
    }
  }
});

test('urban traffic: the street mesh and moving actors contribute to one scan', async () => {
  const { object } = await loadModeledSite(preset);
  assert.ok(object.triMeshData && object.triMeshData.indices.length > 0);
  assert.ok(!object.isDynamic);
  const traffic = actors();
  const p = state(traffic.find(o => o.kind === 'vehicle')!, 0).pose.position;
  const pose = { position: {x: p.x - 14, y: p.y, z: p.z + 1.65},
    quaternion: { x: 0, y: 0, z: 0, w: 1 } };
  const zero = {x: 0, y: 0, z: 0};
  const {scan, truth, dynamicStatesAtFrame} = simulateFmcwScan({
    frameIndex: 0, frameTimestamp: 0, sceneObjects: [object, ...traffic],
    lidarConfig: {...createDefaultLidarConfig(), rings: 6, azimuthSamples: 180},
    egoConfig: createDefaultEgoConfig(preset), rng: new SeededRandom(917),
    disableFlatGround: true, terrainPreset: preset, terrainAmpM: dims.terrainAmplitudeM,
    egoTruthAtStart: {frameIndex: 0, timestamp: 0, pose, velocityWorld: zero, velocityBody: zero,
      angularVelocityBody: zero, accelBody: zero, trueImuAccelBias: zero, trueImuGyroBias: zero},
  });
  assert.equal(scan.length, truth.length);
  const ids = new Set(dynamicStatesAtFrame.map(s => s.id));
  assert.equal(ids.size, traffic.length);
  assert.ok(truth.some(label => !label.isDynamic && label.objectId === object.id));
  assert.ok(truth.some(label => label.isDynamic && ids.has(label.objectId)));
});

// Isolate one real preset actor per class from background clutter. A stationary
// sensor sees the same instance in two scans. Never pass labels to estimators.
test('urban traffic: point labels join dynamic snapshots without leaking into observations', () => {
  const zero = {x: 0, y: 0, z: 0};
  const lidarConfig = { ...createDefaultLidarConfig(), rings: 5, azimuthSamples: 360,
    verticalFovMinDeg: -5, verticalFovMaxDeg: 5, rangeNoiseStd: 0, rangeNoisePerMeter: 0,
    dopplerNoiseStd: 0, angleNoiseDeg: 0, outlierRate: 0, dropoutRate: 0 };
  const objects = actors();
  for (const kind of ['vehicle', 'pedestrian']) {
    const actor = objects.find(o => o.kind === kind)!;
    const p = state(actor, 0).pose.position;
    const pose = { position: { x: p.x - 9, y: p.y, z: p.z + 0.85 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 } };
    for (const frameIndex of [0, 1]) {
      const timestamp = frameIndex / lidarConfig.scanRateHz;
      const {scan, truth, dynamicStatesAtFrame} = simulateFmcwScan({
        frameIndex, frameTimestamp: timestamp, sceneObjects: [actor], lidarConfig,
        egoConfig: createDefaultEgoConfig(preset), rng: new SeededRandom(71 + frameIndex),
        disableFlatGround: true, terrainPreset: preset, terrainAmpM: dims.terrainAmplitudeM,
        egoTruthAtStart: { frameIndex, timestamp, pose, velocityWorld: zero, velocityBody: zero,
          angularVelocityBody: zero, accelBody: zero, trueImuAccelBias: zero, trueImuGyroBias: zero },
      });
      assert.equal(scan.length, truth.length);
      assert.deepEqual(dynamicStatesAtFrame, [state(actor, timestamp)]);
      let hits = 0;
      scan.forEach((point, i) => {
        for (const key of ['objectId', 'isDynamic', 'trueRange', 'trueDoppler', 'isOutlier']) {
          assert.ok(!(key in point), key);
        }
        if (!truth[i].isDynamic) return;
        hits++;
        assert.equal(truth[i].objectId, dynamicStatesAtFrame[0].id);
        assert.ok(Math.abs(point.range - truth[i].trueRange) < 1e-5);
        assert.ok(Math.abs(point.doppler - truth[i].trueDoppler) < 1e-5);
      });
      assert.ok(hits > 0, `${kind}: no returns in frame ${frameIndex}`);
    }
  }
});

