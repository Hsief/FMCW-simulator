/**
 * Scientific Physics, Kilometer-Scale World, Dataset Integrity, Reconstruction,
 * Binary Protocol, Locked-Observation Experiment, and 7-Algorithm SLAM Verification Suite.
 *
 * Run via: npx --yes tsx --test src/core/core.test.ts
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAlgorithmDatasetCompatibility, DEFAULT_ALGORITHM_PLUGINS } from './algorithmRegistry';
import { encodeLidarFrameBinary } from './bridgeClient';
import {
  buildBuiltInSampleDataset,
  createDefaultCsvMapping,
  createDefaultPerturbationConfig,
  createPerturbedDataset,
  inspectDatasetIntegrity,
  parseBinaryLidar,
  parseCsvPointCloud,
  parseImuCsv,
  parsePcdAscii,
  parsePlyAscii,
  parseTumTrajectory,
} from './dataset';
import { alignPositionsSE3, evaluateFrame, summarizeSequence } from './evaluation';
import { runLockedBatchSuite } from './experimentRunner';
import { exportBatchResultsCsv, exportProjectSnapshotJson, exportScanToPcd, exportScanToPly, parseProjectSnapshotJson } from './export';
import { SeededRandom, quatFromEulerZYX, quatIdentity } from './math';
import { isModeledSite } from './modeledSites';
import { ProgressiveOctreeCloud, reconstructDatasetToSurfels, reconstructSurfelWorldFromCloud } from './reconstruction';
import {
  EgoTrajectoryController,
  createDefaultEgoConfig,
  createDefaultImuConfig,
  createDefaultLidarConfig,
  createDefaultSlamParams,
  createVehicleObject,
  createWallObject,
} from './scenes';
import { ImuSimulator, simulateFmcwScan } from './sensor';
import { createSlamAlgorithm } from './slam/algorithms';
import type { GroundTruthState, SlamAlgorithmId } from './types';
import { WORLD_PRESET_META, WorldChunkManager, evaluateTerrainHeight, evaluateTerrainNormal } from './world';

test('1. Stationary sensor + static wall produces exactly zero radial Doppler velocity', () => {
  const wall = createWallObject('w1', 'Front Wall', { x: 20, y: 0, z: 0 }, { x: 1, y: 30, z: 10 });
  const egoCfg = createDefaultEgoConfig('large_city');
  egoCfg.targetSpeed = 0;
  egoCfg.enable6DofPitchRoll = false;
  egoCfg.mount.vibrationAmpM = 0;

  const ctrl = new EgoTrajectoryController([{ x: 0, y: 0, z: 1.8 }, { x: 20, y: 0, z: 1.8 }], false);
  const truth: GroundTruthState = {
    frameIndex: 0,
    timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 1.8 }, quaternion: quatIdentity() },
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
  const lidar = {
    ...createDefaultLidarConfig(),
    rings: 8,
    azimuthSamples: 48,
    rangeNoiseStd: 0,
    rangeNoisePerMeter: 0,
    angleNoiseDeg: 0,
    dopplerNoiseStd: 0,
    dopplerBiasMps: 0,
    outlierRate: 0,
    dropoutRate: 0,
    enableMotionDistortion: false,
  };
  const res = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: egoCfg,
    sceneObjects: [wall],
    lidarConfig: lidar,
    rng: new SeededRandom(101),
  });
  assert.ok(res.scan.length > 20, 'Should hit wall and ground');
  for (const pt of res.scan) {
    assert.ok(Math.abs(pt.doppler) < 1e-6, `Expected 0 Doppler when stationary, got ${pt.doppler}`);
  }
});

test('2. Known translation Doppler physics & sign convention flip (approaching_negative vs approaching_positive)', () => {
  const wall = createWallObject('w_front', 'Front Wall', { x: 25, y: 0, z: 0 }, { x: 1, y: 40, z: 12 });
  const egoCfg = createDefaultEgoConfig('large_city');
  egoCfg.enable6DofPitchRoll = false;
  const ctrl = new EgoTrajectoryController([{ x: 0, y: 0, z: 2 }, { x: 50, y: 0, z: 2 }], false);
  const truth: GroundTruthState = {
    frameIndex: 0,
    timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 2 }, quaternion: quatIdentity() },
    velocityWorld: { x: 10, y: 0, z: 0 },
    velocityBody: { x: 10, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
  const baseLidar = {
    ...createDefaultLidarConfig(),
    scanPattern: 'solid_state_fov' as const,
    horizontalFovDeg: 20,
    verticalFovMinDeg: -2,
    verticalFovMaxDeg: 2,
    rings: 4,
    azimuthSamples: 24,
    rangeNoiseStd: 0,
    rangeNoisePerMeter: 0,
    angleNoiseDeg: 0,
    dopplerNoiseStd: 0,
    dopplerBiasMps: 0,
    outlierRate: 0,
    dropoutRate: 0,
    enableMotionDistortion: false,
  };

  const negScan = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: egoCfg,
    sceneObjects: [wall],
    lidarConfig: { ...baseLidar, dopplerSignConvention: 'approaching_negative' },
    rng: new SeededRandom(7),
  });
  const posScan = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: egoCfg,
    sceneObjects: [wall],
    lidarConfig: { ...baseLidar, dopplerSignConvention: 'approaching_positive' },
    rng: new SeededRandom(7),
  });

  assert.ok(negScan.scan.length > 10);
  // Looking straight ahead (+X) toward static wall while moving +10 m/s => approaching => ~ -10 m/s
  const centerNeg = negScan.scan.find((p) => Math.abs(p.y) < 1.5 && p.x > 20);
  const centerPos = posScan.scan.find((p) => Math.abs(p.y) < 1.5 && p.x > 20);
  assert.ok(centerNeg && centerPos);
  assert.ok(Math.abs(centerNeg.doppler - -10.0) < 0.25, `Expected ~ -10 m/s, got ${centerNeg.doppler}`);
  assert.ok(Math.abs(centerPos.doppler - 10.0) < 0.25, `Expected ~ +10 m/s, got ${centerPos.doppler}`);
});

test('3. Pure rotation with non-zero lever arm produces v_sensor = omega x r optical center velocity', () => {
  const egoCfg = createDefaultEgoConfig('large_city');
  egoCfg.mode = 'pure_rotation';
  egoCfg.targetSpeed = 12.5; // yawRate = 1.0 rad/s
  egoCfg.mount.leverArm = { x: 1.5, y: 0, z: 0 }; // 1.5m forward of rotation axis
  egoCfg.mount.vibrationAmpM = 0;

  const ctrl = new EgoTrajectoryController([{ x: 0, y: 0, z: 1.8 }, { x: 10, y: 0, z: 1.8 }], false);
  const st = ctrl.evaluateState(0, 0, egoCfg);
  // omega = (0, 0, 1.0), r = (1.5, 0, 0) => omega x r = (0, +1.5, 0) m/s!
  assert.ok(Math.abs(st.velocityWorld.y - 1.5) < 1e-4, `Expected lever-arm vy=1.5, got ${st.velocityWorld.y}`);
  assert.ok(Math.abs(st.velocityWorld.x) < 1e-4);
});

test('4. Moving & self-rotating target produces exact radial Doppler shift + velocity ambiguity folding', () => {
  const dynCar = createVehicleObject(
    'v_fast',
    'Fast Car',
    { x: 25, y: 0, z: 0 },
    0,
    { x: 14, y: 0, z: 0 },
    'constant_velocity',
    100
  );
  dynCar.angularVelocity = { x: 0, y: 0, z: 1.5 }; // spinning target adds omega x r_hit!

  const egoCfg = createDefaultEgoConfig('large_city');
  egoCfg.enable6DofPitchRoll = false;
  const ctrl = new EgoTrajectoryController([{ x: 0, y: 0, z: 1.5 }, { x: 10, y: 0, z: 1.5 }], false);
  const truth: GroundTruthState = {
    frameIndex: 0,
    timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 1.2 }, quaternion: quatIdentity() },
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };

  const baseLidar = {
    ...createDefaultLidarConfig(),
    scanPattern: 'solid_state_fov' as const,
    horizontalFovDeg: 25,
    verticalFovMinDeg: -4,
    verticalFovMaxDeg: 4,
    rings: 8,
    azimuthSamples: 32,
    rangeNoiseStd: 0,
    rangeNoisePerMeter: 0,
    angleNoiseDeg: 0,
    dopplerNoiseStd: 0,
    outlierRate: 0,
    dropoutRate: 0,
    enableMotionDistortion: false,
  };

  const unfolded = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: egoCfg,
    sceneObjects: [dynCar],
    lidarConfig: { ...baseLidar, maxUnambiguousVelMps: 0 },
    rng: new SeededRandom(9),
  });
  const dynHits = unfolded.scan.filter((_, i) => unfolded.truth[i].isDynamic);
  assert.ok(dynHits.length > 0, 'Should hit moving vehicle');
  // Receding car at +14 m/s -> positive radial Doppler (~ +12..+16 m/s with spin)
  assert.ok(dynHits.some((p) => p.doppler > 11.5), `Expected receding Doppler > 11.5 m/s`);

  // Enable velocity ambiguity folding at +/-10 m/s -> +14 m/s folds to -6 m/s!
  const folded = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: egoCfg,
    sceneObjects: [dynCar],
    lidarConfig: { ...baseLidar, maxUnambiguousVelMps: 10.0 },
    rng: new SeededRandom(9),
  });
  for (const pt of folded.scan) {
    assert.ok(Math.abs(pt.doppler) <= 10.0001, `Folded Doppler must stay in [-10, 10], got ${pt.doppler}`);
  }
});

test('5. Kilometer-scale WorldChunkManager (9 presets) + 10km continuous terrain heightfield raycasting', () => {
  const presets = Object.keys(WORLD_PRESET_META) as (keyof typeof WORLD_PRESET_META)[];
  assert.equal(presets.filter(id => !isModeledSite(id)).length, 9, 'Keep all 9 kilometer-scale research worlds');
  assert.deepEqual(presets.filter(isModeledSite).sort(), ['alpine_pass', 'bistro_exterior', 'freight_c03', 'gallery_t04', 'garage_p02', 'garage_xl', 'port_xl', 'ridge_loop', 'tunnel_xl', 'urbanTraffic', 'urban_xl', 'warehouse_w01', 'warehouse_xl']);
  const street = new WorldChunkManager('bistro_exterior', 1337, WORLD_PRESET_META.bistro_exterior.defaultDims);
  assert.deepEqual(street.getObjectsInRadius({ x: 0, y: 0, z: 0 }, 120).objects, [], 'No unrelated procedural geometry over the authored street');

  const mtMeta = WORLD_PRESET_META.mountain_terrain;
  assert.equal(mtMeta.defaultDims.widthM, 10000);
  const h1 = evaluateTerrainHeight('mountain_terrain', 1250, -840, mtMeta.defaultDims.terrainAmplitudeM);
  const h2 = evaluateTerrainHeight('mountain_terrain', 1250.01, -840, mtMeta.defaultDims.terrainAmplitudeM);
  assert.ok(Math.abs(h1 - h2) < 0.05, 'Terrain heightfield must be C1 continuous');
  const nrm = evaluateTerrainNormal('mountain_terrain', 1250, -840, mtMeta.defaultDims.terrainAmplitudeM);
  assert.ok(nrm.z > 0.5 && Math.abs(Math.hypot(nrm.x, nrm.y, nrm.z) - 1) < 1e-4);

  const mgr = new WorldChunkManager('large_city', 1337, WORLD_PRESET_META.large_city.defaultDims);
  const resNear = mgr.getObjectsInRadius({ x: 1850, y: -1200, z: 2 }, 120);
  assert.ok(resNear.objects.length > 5, 'Should deterministically stream detailed buildings at 1.85km from origin');
  assert.ok(
    resNear.objects.some((o) => o.colliders.length > 1),
    'Buildings must include physical architectural detail colliders (pilasters/cornices/steps)'
  );
});

test('6. Dataset parsers (PCD/PLY/CSV/BIN/TUM/IMU) & strict missing-field honesty (never fabricate)', () => {
  const pcdNoDoppler = [
    'VERSION 0.7',
    'FIELDS x y z intensity',
    'DATA ascii',
    '10.0 2.0 1.5 0.8',
    '11.0 -1.0 0.5 0.6',
  ].join('\n');
  const parsedPcd = parsePcdAscii(pcdNoDoppler);
  assert.equal(parsedPcd.points.length, 2);
  assert.equal(parsedPcd.hasDoppler, false, 'Must honestly report missing Doppler');
  assert.equal(parsedPcd.hasTimestamp, false);

  const integrity = inspectDatasetIntegrity({
    frames: [{ frameIndex: 0, timestamp: 0, points: parsedPcd.points, imuSamples: [] }],
    hasIntensity: parsedPcd.hasIntensity,
    hasDoppler: parsedPcd.hasDoppler,
    hasPerPointTimestamp: parsedPcd.hasTimestamp,
    hasRing: parsedPcd.hasRing,
  });
  assert.equal(integrity.gtQuality, 'no_gt');
  assert.ok(integrity.warnings.length >= 3, 'Should warn about missing Doppler, Timestamp, IMU, GT');

  const dopplerPlugin = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.builtinId === 'doppler_ego')!;
  const compat = checkAlgorithmDatasetCompatibility(dopplerPlugin, integrity);
  assert.equal(compat.compatible, false, 'Doppler-only ego solver must flag incompatibility when Doppler is absent');

  const plyText = exportScanToPly([
    { x: 1, y: 2, z: 3, range: 3.74, intensity: 0.7, doppler: -2.5, timestamp: 1.25, timeOffset: 0, ring: 0 },
  ]);
  const parsedPly = parsePlyAscii(plyText);
  assert.equal(parsedPly.points.length, 1);
  assert.equal(parsedPly.hasDoppler, true);
  assert.ok(Math.abs(parsedPly.points[0].doppler - -2.5) < 1e-4);

  const csvParsed = parseCsvPointCloud('x,y,z,intensity,doppler,timestamp\n5,1,0,0.9,-3.2,1000\n', {
    ...createDefaultCsvMapping(),
    timeUnitScale: 1e-3,
  });
  assert.equal(csvParsed.points.length, 1);
  assert.ok(Math.abs(csvParsed.points[0].timestamp - 1.0) < 1e-6);

  const f32 = new Float32Array([4, 5, 6, 0.5, -1.2, 0.123]);
  const binParsed = parseBinaryLidar(f32.buffer, 6);
  assert.equal(binParsed.points.length, 1);
  assert.ok(Math.abs(binParsed.points[0].doppler - -1.2) < 1e-5);

  const tum = parseTumTrajectory('# header\n1.0 10 20 1.5 0 0 0 1\n2.0 15 20 1.5 0 0 0 1\n');
  assert.equal(tum.length, 2);
  const imu = parseImuCsv('0.01,0.1,0.2,9.81,0.01,-0.02,0.03\n');
  assert.equal(imu.length, 1);
});

test('7. Mode B perturbation (non-destructive) & Mode C/D Surfel reconstruction + virtual occlusion', () => {
  const sample = buildBuiltInSampleDataset('fmcw_lio_sample');
  assert.equal(sample.frameCount, 45);
  assert.equal(sample.integrity.hasDoppler, true);

  const pertCfg = createDefaultPerturbationConfig();
  pertCfg.blackoutStartFrame = 10;
  pertCfg.blackoutEndFrame = 12;
  const perturbed = createPerturbedDataset(sample, pertCfg);
  assert.notEqual(perturbed.dataHash, sample.dataHash);
  assert.equal(perturbed.frames[11].points.length, 0, 'Blackout frame must drop all points');
  assert.ok(sample.frames[11].points.length > 0, 'Original read-only dataset must never be mutated');

  const surfelWorld = reconstructDatasetToSurfels(sample, 1.2);
  assert.ok(surfelWorld.totalSurfels > 20, 'Should reconstruct surfels from accumulated cloud');
  assert.ok(surfelWorld.observedCount > 0, 'Should classify dense voxels as observed');

  // Verify Mode D occlusion: a virtual vehicle placed in front of reconstructed surfels occludes rays!
  const wallCloud: number[] = [];
  for (let y = -4; y <= 4; y += 0.3) {
    for (let z = 0; z <= 4; z += 0.3) {
      wallCloud.push(25, y, z);
    }
  }
  const backWallSurfels = reconstructSurfelWorldFromCloud({
    datasetId: 'test',
    datasetName: 'Back Wall',
    pointsWorld: new Float32Array(wallCloud),
    voxelSizeM: 1.0,
    enableGroundCompletion: false,
  });
  const virtualBlocker = createVehicleObject(
    'v_occ',
    'Virtual Occluder',
    { x: 10, y: 0, z: 0 },
    0,
    { x: -5, y: 0, z: 0 },
    'constant_velocity',
    50
  );
  const ctrl = new EgoTrajectoryController([{ x: 0, y: 0, z: 1.2 }, { x: 20, y: 0, z: 1.2 }], false);
  const truth: GroundTruthState = {
    frameIndex: 0,
    timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 1.2 }, quaternion: quatIdentity() },
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
  const mixedScan = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truth,
    trajectoryController: ctrl,
    egoConfig: createDefaultEgoConfig('large_city'),
    sceneObjects: [virtualBlocker],
    lidarConfig: {
      ...createDefaultLidarConfig(),
      scanPattern: 'solid_state_fov',
      horizontalFovDeg: 35,
      rings: 6,
      azimuthSamples: 32,
      rangeNoiseStd: 0,
      dopplerNoiseStd: 0,
      outlierRate: 0,
      dropoutRate: 0,
      enableMotionDistortion: false,
    },
    rng: new SeededRandom(5),
    reconstructedSurfels: backWallSurfels.surfels,
    disableFlatGround: true,
  });
  assert.ok(mixedScan.truth.some((t) => t.isDynamic), 'Virtual dynamic blocker must be hit');
  assert.ok(
    mixedScan.truth.some((t) => t.sourceRegion === 'observed'),
    'Unoccluded reconstructed surfels behind/beside blocker must be hit and tagged observed'
  );

  // Progressive Octree LOD test
  const octree = new ProgressiveOctreeCloud(20);
  octree.ingestWorldPoints(sample.accumulatedPointsWorld!);
  const lod = octree.queryLodPoints({ x: 0, y: 0, z: 0 }, 2000);
  assert.ok(lod.length > 0 && lod.length <= 6000);
});

test('8. Binary ArrayBuffer protocol preserves BigInt64 nanosecond timestamps & Project Snapshot round-trip', () => {
  const nsStr = '1735689600123456789';
  const buf = encodeLidarFrameBinary(42, [
    { x: 1.5, y: -2.25, z: 0.75, range: 2.8, intensity: 0.8, doppler: -3.5, timestamp: 1735689600.1234567, timestampNs: nsStr, timeOffset: 0.01, ring: 7 },
  ]);
  assert.equal(buf.byteLength, 16 + 40);
  const view = new DataView(buf);
  assert.equal(view.getUint32(0, true), 0x464d4357);
  assert.equal(view.getUint32(4, true), 42);
  assert.equal(view.getBigInt64(16 + 32, true), BigInt(nsStr), 'Exact int64 ns timestamp must survive binary encoding');

  const pcd = exportScanToPcd([
    { x: 1, y: 2, z: 3, range: 3.74, intensity: 0.5, doppler: 0.25, timestamp: 0.5, timeOffset: 0, ring: 2 },
  ]);
  assert.ok(pcd.includes('FIELDS x y z intensity doppler timestamp ring'));

  const snapText = exportProjectSnapshotJson({
    schemaVersion: '2.0',
    savedAt: new Date().toISOString(),
    experimentMode: 'synthetic_sim',
    scenePreset: 'tunnel',
    seed: 2026,
    worldDims: WORLD_PRESET_META.tunnel.defaultDims,
    customSceneObjects: [],
    egoConfig: createDefaultEgoConfig('tunnel'),
    lidarConfig: createDefaultLidarConfig(),
    imuConfig: createDefaultImuConfig(),
    algorithmId: 'lidar_imu_fusion',
    slamParams: createDefaultSlamParams(),
  });
  const restored = parseProjectSnapshotJson(snapText);
  assert.equal(restored.scenePreset, 'tunnel');
  assert.equal(restored.seed, 2026);
});

test('9. SE(3) Umeyama alignment, no_gt strict null guard, and Locked-Observation Batch Suite across all 7 SLAM algorithms', () => {
  // SE(3) alignment test: rotate & translate GT trajectory, verify alignPositionsSE3 recovers ~0 error
  const gt = [
    { x: 0, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 },
    { x: 20, y: 8, z: 1 },
    { x: 20, y: 18, z: 2 },
  ];
  const offsetEst = gt.map((p) => ({ x: -p.y + 5, y: p.x - 3, z: p.z + 2 })); // 90 deg yaw + translation
  const aligned = alignPositionsSE3(gt, offsetEst);
  for (let i = 0; i < gt.length; i++) {
    assert.ok(Math.hypot(gt[i].x - aligned[i].x, gt[i].y - aligned[i].y, gt[i].z - aligned[i].z) < 1e-4);
  }

  // Strict no_gt guard test
  const dummyTruth: GroundTruthState = {
    frameIndex: 0,
    timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 0 }, quaternion: quatIdentity() },
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
  const noGtEval = evaluateFrame({
    truth: dummyTruth,
    prevTruth: null,
    slamOutput: {
      frameIndex: 0,
      timestamp: 0,
      pose: dummyTruth.pose,
      velocityBody: { x: 0, y: 0, z: 0 },
      velocityWorld: { x: 0, y: 0, z: 0 },
      pointResiduals: new Float32Array(0),
      dynamicMask: new Uint8Array(0),
      eigenvalues: [1, 1, 1, 1, 1, 1],
      minEigenvalue: 1,
      conditionNumber: 1,
      degeneracyRatio: 1,
      isDegenerate: false,
      iterations: 1,
      converged: true,
      inlierCount: 0,
      dynamicRejectedCount: 0,
      meanDopplerResidual: 0.05,
      runtimeMs: 1.0,
    },
    prevEstPose: null,
    scanTruth: [],
    gtQuality: 'no_gt',
  });
  const noGtSummary = summarizeSequence({
    algorithmId: 'p2pl_icp',
    algorithmName: 'P2Pl-ICP',
    evaluations: [noGtEval],
    gtPositions: [],
    estPositions: [{ x: 0, y: 0, z: 0 }],
    degenerateFlags: [false],
    loopClosuresCount: 0,
    gtQuality: 'no_gt',
  });
  assert.equal(noGtSummary.ateRmse, null, 'no_gt must strictly return null for ATE, never fabricate 0');
  assert.equal(noGtSummary.velocityRmse, null);
  assert.equal(noGtSummary.gpuVramMb, null);

  // Locked-observation suite across ALL 7 built-in SLAM algorithms
  const allAlgos: SlamAlgorithmId[] = [
    'p2p_icp',
    'p2pl_icp',
    'doppler_ego',
    'geom_doppler_joint',
    'doppler_dynamic_reject',
    'lidar_imu_fusion',
    'submap_loop_pgo',
  ];
  const baseLidar = { ...createDefaultLidarConfig(), rings: 8, azimuthSamples: 60 };
  const baseImu = createDefaultImuConfig();
  const baseEgo = createDefaultEgoConfig('tunnel');
  const baseParams = createDefaultSlamParams();

  const results = runLockedBatchSuite(
    allAlgos.map((id) => ({
      id: `test_${id}`,
      label: createSlamAlgorithm(id).shortName,
      scenePreset: 'tunnel',
      seed: 2026,
      totalFrames: 12,
      algorithmId: id,
      lidarConfig: baseLidar,
      imuConfig: baseImu,
      egoConfig: baseEgo,
      slamParams: baseParams,
      alignmentMode: 'none',
    }))
  );

  assert.equal(results.length, 7);
  const firstHash = results[0].dataHash;
  for (const r of results) {
    assert.equal(r.status, 'completed', `${r.algorithmId} failed: ${r.errorMessage}`);
    assert.equal(r.dataHash, firstHash, 'All compared algorithms MUST share identical locked observation hash!');
    assert.ok(r.summary.ateRmse !== null && Number.isFinite(r.summary.ateRmse));
    assert.equal(r.summary.frameCount, 12);
  }

  // Sanity bound for this project's reference solver on the synthetic tunnel.
  const p2p = results.find((r) => r.algorithmId === 'p2p_icp')!;
  const lio = results.find((r) => r.algorithmId === 'lidar_imu_fusion')!;
  assert.ok(lio.summary.ateRmse! < p2p.summary.ateRmse! + 1.5, 'Reference solver should remain bounded in tunnel');

  const csv = exportBatchResultsCsv(results);
  assert.ok(csv.includes(firstHash));
  const [header, row] = csv.trim().split('\n').map(l => l.split(','));
  assert.equal(header.length, row.length);
  assert.equal(row[header.indexOf('alignment_mode')], results[0].summary.alignmentMode);
  assert.equal(row[header.indexOf('rpe_10m_pairs')], String(results[0].summary.rpe10mPairs));
  const failed = exportBatchResultsCsv([{...results[0], status: 'failed', errorMessage: 'solver "failed"'}]);
  const cells = failed.trim().split('\n')[1].split(',');
  assert.equal(cells[header.indexOf('mean_runtime_ms')], 'N/A');
  assert.equal(cells.at(-1), '"solver ""failed"""');
});

test('10. Multi-IMU scale-factor error & dual-IMU stream generation', () => {
  const imuCfg = createDefaultImuConfig();
  imuCfg.enableSecondaryImu = true;
  imuCfg.accelScaleErrorPpm = 800;
  const imuSim = new ImuSimulator(imuCfg);
  const egoCfg = createDefaultEgoConfig('large_city');
  const ctrl = new EgoTrajectoryController(egoCfg.customWaypoints, true);
  const samples = imuSim.generateSamples(0, 0.1, 1, ctrl, egoCfg, new SeededRandom(3));
  assert.ok(samples.some((s) => s.sensorId === 'imu_main'));
  assert.ok(samples.some((s) => s.sensorId === 'imu_aux'));
  assert.ok(samples[0].timestampNs && samples[0].timestampNs.length > 0);
});
