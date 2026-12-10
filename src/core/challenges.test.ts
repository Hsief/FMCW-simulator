import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_DEFINITIONS,
  CHALLENGE_LIST,
  createChallengeState,
  stepChallengeState,
} from './challenges';
import { computeDopplerSpectrumSync, probeWebGpuComputeSupport } from './performance';
import { quatIdentity } from './math';

test('All 6 gamified challenges are registered with valid spawn & objectives', () => {
  assert.equal(CHALLENGE_LIST.length, 6);
  const ids = CHALLENGE_LIST.map((c) => c.id);
  assert.deepEqual(ids, [
    'blind_driving',
    'slam_challenge',
    'tunnel_escape',
    'drone_exploration',
    'mapping_challenge',
    'sensor_challenge',
  ]);
  assert.equal(CHALLENGE_DEFINITIONS.blind_driving.recommendedSceneMode, 'hidden');
  assert.equal(CHALLENGE_DEFINITIONS.drone_exploration.carrierType, 'uav');
});

test('Blind Driving challenge computes real distance, fails on >3 collisions, and completes at 150m', () => {
  let state = createChallengeState('blind_driving', 0, 0);
  // Move smoothly in 15m increments across 11 steps (165m > 150m target)
  for (let i = 0; i <= 11; i++) {
    state = stepChallengeState(state, {
      nowSec: i * 2,
      egoPose: { position: { x: i * 15, y: -4, z: 0.9 }, quaternion: quatIdentity() },
      totalCollisions: 1,
      ateErrorM: 0.4,
      scanPointCount: 640,
    });
  }
  assert.equal(state.status, 'completed');
  assert.equal(state.completionPct, 100);
  assert.ok(state.distanceM >= 150);
  assert.equal(state.collisions, 1);

  // Failure path when collisions exceed 3
  let failState = createChallengeState('blind_driving', 0, 2);
  failState = stepChallengeState(failState, {
    nowSec: 5,
    egoPose: { position: { x: 10, y: -4, z: 0.9 }, quaternion: quatIdentity() },
    totalCollisions: 6, // 4 new collisions > 3
    ateErrorM: 0.8,
    scanPointCount: 640,
  });
  assert.equal(failState.status, 'failed');
  assert.equal(failState.collisions, 4);
});

test('SLAM Challenge tracks checkpoints and loop closure return with real ATE RMSE', () => {
  let state = createChallengeState('slam_challenge', 0, 0);
  const path = [
    { x: 0, y: -4, z: 0.9 },
    { x: 115, y: -4, z: 0.9 },
    { x: 115, y: 115, z: 0.9 },
    { x: 0, y: 115, z: 0.9 },
    { x: 2, y: -4, z: 0.9 },
  ];
  for (let i = 0; i < path.length; i++) {
    state = stepChallengeState(state, {
      nowSec: i * 10,
      egoPose: { position: path[i], quaternion: quatIdentity() },
      totalCollisions: 0,
      ateErrorM: 1.5,
      scanPointCount: 800,
    });
  }
  assert.equal(state.checkpointIndex, 3);
  assert.equal(state.status, 'completed');
  assert.ok(state.ateRmseM !== null && Math.abs(state.ateRmseM - 1.5) < 1e-6);
});

test('Drone Exploration computes genuine spatial cell coverage from LiDAR hits', () => {
  let state = createChallengeState('drone_exploration', 0, 0);
  const scanPts: { x: number; y: number }[] = [];
  for (let gx = 0; gx < 6; gx++) {
    for (let gy = 0; gy < 6; gy++) {
      scanPts.push({ x: gx * 22, y: gy * 22 }); // 36 unique 20m cells (> 30 target)
    }
  }
  state = stepChallengeState(state, {
    nowSec: 12,
    egoPose: { position: { x: 20, y: 20, z: 22 }, quaternion: quatIdentity() },
    totalCollisions: 0,
    ateErrorM: 0.6,
    worldScanPoints: scanPts,
    scanPointCount: scanPts.length,
  });
  assert.equal(state.status, 'completed');
  assert.ok(state.scannedCells.size >= 30);
  assert.equal(state.explorationCoveragePct, 100);
});

test('Doppler spectrum analyzer and WebGPU probe execute cleanly in headless Node', async () => {
  const dopplers = new Float32Array([-12, -6, 0, 0, 4, 10]);
  const spec = computeDopplerSpectrumSync(dopplers);
  assert.equal(spec.bins.length, 24);
  assert.equal(spec.bins.reduce((a, b) => a + b, 0), 6);
  assert.equal(spec.maxAbs, 12);

  const gpu = await probeWebGpuComputeSupport();
  assert.equal(gpu.available, false);
  assert.equal(gpu.recommendedBackend, 'worker_mesh_bvh');
});
