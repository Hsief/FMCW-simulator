import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { computeDistanceIntervalRpe, evaluateFrame, summarizeSequence } from './evaluation';
import { buildBatchSpecsFromTemplate } from './experimentRunner';
import { poseCompose, quatFromEulerZYX, quatIdentity, quatRotateVec, SeededRandom, vecDist } from './math';
import { canonicalObservationJson, hashCanonicalRecords, Sha256 } from './observationHash';
import { analyticScanCase } from './researchValidation';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig, createDefaultSlamParams, createWallObject } from './scenes';
import { computeScanBudget, exportSensorProfileJson, generateScanSchedule, importSensorProfileJson } from './scanEngine';
import { createSlamAlgorithm } from './slam/algorithms';
import { estimateDopplerEgoVelocity } from './slam/spatial';
import { extrapolatePhysicsEgoState, extrapolatePhysicsObjectState, ImuSimulator, simulateFmcwScan } from './sensor';
import type { FrameEvaluation, GroundTruthState, LidarPoint, LidarPointTruth, Pose6D, SlamOutput } from './types';

const zero = () => ({ x: 0, y: 0, z: 0 });
const pose = (x = 0, y = 0, yaw = 0): Pose6D => ({ position: { x, y, z: 0 }, quaternion: quatFromEulerZYX(0, 0, yaw) });
function truthAt(timestamp = 0, p = pose()): GroundTruthState {
  return { frameIndex: timestamp, timestamp, pose: p, velocityWorld: zero(), velocityBody: zero(), angularVelocityBody: zero(), accelBody: zero(), trueImuAccelBias: zero(), trueImuGyroBias: zero() };
}
function output(p = pose(), mask: number[] = []): SlamOutput {
  return { frameIndex: 0, timestamp: 0, pose: p, velocityBody: zero(), velocityWorld: zero(), pointResiduals: new Float32Array(), dynamicMask: new Uint8Array(mask), eigenvalues: [1,1,1,1,1,1], minEigenvalue: 1, conditionNumber: 1, degeneracyRatio: 1, isDegenerate: false, iterations: 1, converged: true, inlierCount: 0, dynamicRejectedCount: 0, meanDopplerResidual: 0, runtimeMs: 0 };
}
const label = (moving: boolean, outlier = false): LidarPointTruth => ({ objectId: 'test', isDynamic: moving, isOutlier: outlier, trueRange: 1, trueDoppler: 0 });
function summary(evaluations: FrameEvaluation[], gtPoses?: Pose6D[], estPoses?: Pose6D[]) {
  return summarizeSequence({ algorithmId: 'test', algorithmName: 'test', evaluations, gtPositions: gtPoses?.map((p) => p.position) ?? evaluations.map(() => zero()), estPositions: estPoses?.map((p) => p.position), gtPoses, estPoses, degenerateFlags: evaluations.map(() => false), loopClosuresCount: 0 });
}

test('SHA-256 matches independent Node crypto across empty, padding, multiblock and streaming inputs', () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 127, 128, 1024, 65537]) {
    const input = Uint8Array.from({ length }, (_, i) => (i * 73 + 19) % 256);
    const hash = new Sha256();
    for (let offset = 0; offset < input.length; offset += 17) hash.update(input.subarray(offset, offset + 17));
    assert.equal(hash.hex(), createHash('sha256').update(input).digest('hex'));
  }
  assert.equal(new Sha256().update('abc').hex(), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('Complete observation hash covers later points, exact timestamps, IMU and calibration without rounding', () => {
  const frames = [{ scan: Array.from({ length: 30 }, (_, i) => ({ x: i + 0.123456789, ring: 3, timestampNs: '1735689600123456789' })), imu: [{ gyro: { x: 0, y: 1, z: 2 } }] }];
  const header = { calibration: { offset: 0 }, schema: 1 };
  const original = hashCanonicalRecords(header, frames);
  assert.equal(original, hashCanonicalRecords({ schema: 1, calibration: { offset: 0 } }, frames));
  for (const mutate of [
    (copy: typeof frames) => { copy[0].scan[29].x += 1e-8; },
    (copy: typeof frames) => { copy[0].scan[29].ring = 4; },
    (copy: typeof frames) => { copy[0].scan[29].timestampNs = '1735689600123456790'; },
    (copy: typeof frames) => { copy[0].imu[0].gyro.z = 2.001; },
  ]) {
    const copy = structuredClone(frames); mutate(copy);
    assert.notEqual(hashCanonicalRecords(header, copy), original);
  }
  assert.notEqual(hashCanonicalRecords({ ...header, calibration: { offset: 0.001 } }, frames), original);
  assert.throws(() => canonicalObservationJson({ x: Number.NaN }), /Non-finite/);
});

test('SE(3) distance RPE is invariant to an arbitrary fixed world transform', () => {
  const gt = Array.from({ length: 8 }, (_, i) => pose(i, 0.2 * i * i, 0.1 * i));
  const transform = { position: { x: 4, y: -3, z: 2 }, quaternion: quatFromEulerZYX(0.3, -0.2, 1.1) };
  const est = gt.map((p) => poseCompose(transform, p));
  const result = computeDistanceIntervalRpe(gt, est, 2);
  assert.ok(result.pairs > 0);
  assert.ok(result.translationRmse! < 1e-10);
  assert.ok(result.rotationRmseDeg! < 1e-8);
});

test('SE(3) distance RPE detects inconsistent orientation even when positions match exactly', () => {
  const gt = [pose(0), pose(1), pose(2), pose(3)];
  const est = [pose(0, 0, Math.PI / 2), pose(1, 0, Math.PI / 2), pose(2, 0, Math.PI / 2), pose(3, 0, Math.PI / 2)];
  const result = computeDistanceIntervalRpe(gt, est, 2);
  assert.ok(Math.abs(result.translationRmse! - Math.sqrt(8)) < 1e-10);
  assert.equal(result.pairs, 2);
});

test('Dynamic metrics use summed TP/FP/FN and retain completely missed frames; outliers stay separate', () => {
  const first = evaluateFrame({ truth: truthAt(), prevTruth: null, prevEstPose: null, slamOutput: output(pose(), [1]), scanTruth: [label(true)] });
  const missed = evaluateFrame({ truth: truthAt(1), prevTruth: null, prevEstPose: null, slamOutput: output(pose(), new Array(9).fill(0)), scanTruth: new Array(9).fill(label(true)) });
  const result = summary([first, missed]);
  assert.equal(result.dynamicPrecisionMean, 1);
  assert.equal(result.dynamicRecallMean, 0.1);
  assert.equal(result.dynamicF1, 2 / 11);
  assert.deepEqual(result.dynamicConfusion, { tp: 1, fp: 0, fn: 9, tn: 0 });
  const outlierOnly = evaluateFrame({ truth: truthAt(), prevTruth: null, prevEstPose: null, slamOutput: output(pose(), [1]), scanTruth: [label(false, true)] });
  assert.deepEqual(outlierOnly.dynamicConfusion, { tp: 0, fp: 1, fn: 0, tn: 0 });
  assert.equal(summary([outlierOnly]).outlierRejectionRecall, 1);
  const missingMask = evaluateFrame({ truth: truthAt(), prevTruth: null, prevEstPose: null, slamOutput: output(), scanTruth: [label(true)] });
  assert.equal(summary([missingMask]).dynamicF1, null);
});

test('Unmeasured map accuracy and pose-free segment RPE stay null', () => {
  const evaluation = evaluateFrame({ truth: truthAt(), prevTruth: null, prevEstPose: null, slamOutput: output(pose(3)), scanTruth: [] });
  const result = summary([evaluation]);
  assert.equal(result.ateRmse, 3);
  assert.equal(result.mapGeomErrorM, null);
  assert.equal(result.rpe10mTransRmse, null);
  assert.equal(result.rpeTransRmse, null);
});

test('Angular velocity error keeps direction and reference-only poses do not imply measured linear velocity', () => {
  const previous = truthAt(0);
  const current = truthAt(1, pose(0, 0, 0.1));
  const evaluation = evaluateFrame({ truth: current, prevTruth: previous, prevEstPose: pose(), slamOutput: output(pose(0, 0, -0.1)), scanTruth: [], gtQuality: 'reference_traj' });
  assert.ok(Math.abs(evaluation.angularVelocityVectorErrorDegPerSec! - 0.2 * 180 / Math.PI) < 1e-10);
  const result = summarizeSequence({ algorithmId: 'x', algorithmName: 'x', evaluations: [evaluation], gtPositions: [zero()], degenerateFlags: [false], loopClosuresCount: 0, gtQuality: 'reference_traj' });
  assert.equal(result.velocityRmse, null);
});

test('Batch templates preserve the requested scan resolution', () => {
  const lidarConfig = { ...createDefaultLidarConfig(), rings: 64, azimuthSamples: 900 };
  const specs = buildBatchSpecsFromTemplate({ templateId: 'multi_algo_compare', currentScene: 'large_city', seed: 1, frames: 2, selectedAlgorithms: ['p2p_icp'], lidarConfig, imuConfig: createDefaultImuConfig(), egoConfig: createDefaultEgoConfig('large_city'), slamParams: createDefaultSlamParams() });
  assert.equal(specs[0].lidarConfig.rings, 64);
  assert.equal(specs[0].lidarConfig.azimuthSamples, 900);
  const imported = importSensorProfileJson(exportSensorProfileJson(specs[0].lidarConfig), createDefaultLidarConfig());
  assert.equal(computeScanBudget(imported).pointsPerFrame, 64 * 900);
  assert.equal(generateScanSchedule(imported, 0).length, 64 * 900);
});

test('Per-ray rotating/translating sensor measurements match an independent closed-form plane', () => {
  const exact = analyticScanCase();
  assert.equal(exact.returnedPoints, exact.emittedRays);
  assert.ok(exact.maxRangeErrorM < 1e-9);
  assert.ok(exact.maxDopplerErrorMps < 1e-9);
  assert.equal(exact.mode.mode, 'per_ray');
  const coarse = analyticScanCase(97, 2);
  const fine = analyticScanCase(97, 65);
  assert.ok(fine.rangeRmseM < coarse.rangeRmseM / 20);
  assert.equal(coarse.mode.maxTimeQuantizationSec, 0.05);
});

test('Physics interpolation rotates target geometry and preserves optical-center lever-arm kinematics', () => {
  const initial = truthAt(0, pose(2));
  initial.carrierPose = pose();
  initial.angularVelocityBody = { x: 0, y: 0, z: 1 };
  initial.velocityWorld = { x: 0, y: 2, z: 0 };
  const t = 0.2;
  const state = extrapolatePhysicsEgoState(initial, t);
  assert.ok(vecDist(state.pose.position, { x: 2 * Math.cos(t), y: 2 * Math.sin(t), z: 0 }) < 1e-12);
  assert.ok(vecDist(state.velocityWorld, { x: -2 * Math.sin(t), y: 2 * Math.cos(t), z: 0 }) < 1e-12);
  const h = 1e-5;
  const before = extrapolatePhysicsEgoState(initial, t - h).pose.position;
  const after = extrapolatePhysicsEgoState(initial, t + h).pose.position;
  assert.ok(vecDist(state.velocityWorld, { x: (after.x - before.x) / (2 * h), y: (after.y - before.y) / (2 * h), z: 0 }) < 1e-9);
  const target = extrapolatePhysicsObjectState({ id: 'turning', isDynamic: true, pose: { position: zero(), quaternion: quatIdentity() }, linearVelocityWorld: zero(), angularVelocityWorld: { x: 0, y: 0, z: 1 }, colliders: [] }, t);
  assert.ok(Math.abs(target.pose.quaternion.z - Math.sin(t / 2)) < 1e-12);
});

test('Endpoint drift uses actual distance for short motion and stays undefined in percent at rest', () => {
  const evaluations = [0, 1].map((i) => evaluateFrame({
    truth: truthAt(i), prevTruth: null, prevEstPose: null, slamOutput: output(), scanTruth: [],
  }));
  const stationary = summary(evaluations, [pose(), pose()], [pose(), pose(0.04)]);
  assert.equal(stationary.endpointDriftM, 0.04);
  assert.equal(stationary.endpointDriftPct, null);
  const short = summary(evaluations, [pose(), pose(0.04)], [pose(), pose(0.05)]);
  assert.ok(Math.abs(short.endpointDriftPct! - 25) < 1e-10);
});

test('Rigid alignment rotates pose and velocity into the same world frame even for short trajectories', () => {
  const transform = { position: { x: 6, y: -2, z: 1 }, quaternion: quatFromEulerZYX(0.5, -0.3, 1.7) };
  for (const gt of [
    [pose(), pose(1), pose(1, 1), { ...pose(), position: { x: 2, y: 1, z: 4 } }],
    [pose(), pose(1)],
    [pose()],
  ]) {
    const change = gt.length > 2 ? transform : pose(45, -2);
    const est = gt.map((p) => poseCompose(change, p));
    const evaluations = gt.map((p, i) => {
      const truth = truthAt(i, p);
      truth.velocityWorld = { x: 2, y: 4, z: -3 };
      const estimate = output(est[i]);
      estimate.velocityWorld = quatRotateVec(change.quaternion, truth.velocityWorld);
      return evaluateFrame({ truth, prevTruth: null, prevEstPose: null, slamOutput: estimate, scanTruth: [] });
    });
    const aligned = summarizeSequence({
      algorithmId: 'test', algorithmName: 'test', alignmentMode: 'se3_umeyama',
      evaluations, gtPositions: gt.map((p) => p.position), estPositions: est.map((p) => p.position),
      gtPoses: gt, estPoses: est, degenerateFlags: gt.map(() => false), loopClosuresCount: 0,
    });
    assert.ok(aligned.ateRmse !== null && aligned.ateRmse < 1e-8);
    assert.ok(aligned.ateRotRmseDeg !== null && aligned.ateRotRmseDeg < 1e-5);
    assert.ok(aligned.velocityRmse !== null && aligned.velocityRmse < 1e-8);
  }
});

test('Interleaving ToF measurements preserves FMCW velocity, inlier count and original mask indices', () => {
  const scan: LidarPoint[] = Array.from({ length: 60 }, (_, i) => {
    const x = +(i % 3 === 0), y = +(i % 3 === 1), z = +(i % 3 === 2);
    return { x, y, z, range: 1, intensity: 1, timestamp: 0, timeOffset: 0, ring: 0,
      doppler: i === 8 ? 30 : -2 * x + y - 3 * z, sensorId: 'fmcw_main' };
  });
  const tof = scan.map((p) => ({ ...p, doppler: 0, sensorId: 'tof_aux' as const }));
  const params = createDefaultSlamParams();
  const pure = estimateDopplerEgoVelocity(scan, params);
  const mixed = estimateDopplerEgoVelocity(scan.flatMap((p, i) => [tof[i], p]), params);
  assert.ok(vecDist(pure.velocityBody, { x: 2, y: -1, z: 3 }) < 0.02);
  assert.equal(pure.dynamicMask[8], 1);
  assert.deepEqual(mixed.velocityBody, pure.velocityBody);
  assert.equal(mixed.inlierCount, pure.inlierCount);
  assert.deepEqual(mixed.dynamicMask.filter((_, i) => i % 2 === 1), pure.dynamicMask);
  assert.deepEqual(mixed.residuals.filter((_, i) => i % 2 === 1), pure.residuals);
  const onlyTof = estimateDopplerEgoVelocity(tof, params);
  assert.equal(onlyTof.inlierCount, 0);
  assert.equal(onlyTof.converged, false);
});

test('A glass panel and backing wall share one firing time and measurement model for both returns', () => {
  const truth = truthAt();
  truth.pose.position.z = 2;
  truth.velocityWorld.x = truth.velocityBody.x = 4;
  const wall = (id: string, x: number) => createWallObject(id, id, { x, y: 0, z: 0 }, { x: 0.2, y: 20, z: 5 });
  for (const modality of ['fmcw', 'tof'] as const) {
    const result = simulateFmcwScan({
      frameIndex: 0, frameTimestamp: 0, egoTruthAtStart: truth, egoConfig: createDefaultEgoConfig('large_city'),
      sceneObjects: [wall('glass', 10), wall('back', 20)], rng: new SeededRandom(123),
      disableFlatGround: true, usePhysicsEgoKinematics: true,
      lidarConfig: {
        ...createDefaultLidarConfig(), modality, scanMechanism: 'custom_schedule', multiReturnMode: 'dual',
        customSchedule: [{ azimuthDeg: 0, elevationDeg: 0, timeOffsetFrac: 0, channel: 0 }],
        enableSecondaryTofLidar: false, minRange: 0.1, maxRange: 100, dopplerSignConvention: 'approaching_negative',
        rangeNoiseStd: 0, rangeNoisePerMeter: 0, angleNoiseDeg: 0, beamDivergenceMrad: 0,
        dopplerNoiseStd: 0, dopplerBiasMps: 0.63, outlierRate: 0, dropoutRate: 0,
        maxUnambiguousVelMps: 3, rangeQuantizationM: 0.5, velocityQuantizationMps: 0.25,
      },
    });
    assert.deepEqual(result.truth.map((t) => t.objectId), ['glass', 'back']);
    assert.deepEqual(result.scan.map((p) => p.range), [10, 20]);
    assert.deepEqual(result.scanClean.map((p) => p.range), [9.9, 19.9]);
    assert.equal(result.scan[0].timestampNs, result.scan[1].timestampNs);
    // -4 + 0.63 wraps to +2.63, rounded to the nearest 0.25 m/s.
    assert.deepEqual(result.scan.map((p) => p.doppler), modality === 'fmcw' ? [2.75, 2.75] : [0, 0]);
    assert.deepEqual(result.scanClean.map((p) => p.doppler), modality === 'fmcw' ? [-4, -4] : [0, 0]);
  }
});

test('Live history omits only the optional clean array, including dual and auxiliary returns', () => {
  const initial = truthAt();
  initial.pose.position.z = 2;
  initial.velocityWorld.x = initial.velocityBody.x = 4;
  const walls = [10, 20].map((x, i) => createWallObject(i ? 'back' : 'glass', i ? 'back' : 'glass',
    { x, y: 0, z: 0 }, { x: 0.2, y: 20, z: 5 }));
  const run = (includeCleanScan?: boolean) => {
    const rng = new SeededRandom(712);
    const result = simulateFmcwScan({
      frameIndex: 0, frameTimestamp: 0, egoTruthAtStart: initial, egoConfig: createDefaultEgoConfig('large_city'),
      sceneObjects: walls, rng, usePhysicsEgoKinematics: true, includeCleanScan,
      lidarConfig: {
        ...createDefaultLidarConfig(), modality: 'fmcw', scanMechanism: 'custom_schedule', multiReturnMode: 'dual',
        customSchedule: [{ azimuthDeg: 0, elevationDeg: 0, timeOffsetFrac: 0.1, channel: 0 }],
        enableSecondaryTofLidar: true, minRange: 0.1, maxRange: 100, rangeNoiseStd: 0.02,
        dopplerNoiseStd: 0.03, outlierRate: 0, dropoutRate: 0,
      },
    });
    return { ...result, followingNoise: [rng.gaussian(0, 1), rng.next()] };
  };
  const full = run();
  assert.deepEqual(full.truth.slice(0, 2).map(t => t.objectId), ['glass', 'back']);
  assert.ok(full.scan.some(p => p.sensorId === 'tof_aux'));
  assert.equal(full.scanClean.length, full.scan.length);
  assert.deepEqual(run(true), full);
  assert.deepEqual(run(false), { ...full, scanClean: [] });
});

test('Interleaved auxiliary points cannot displace every Doppler ray during joint subsampling', () => {
  // Three distinct positions cannot yield a local plane. Any information beyond
  // the initial frame must come from measured Doppler velocities.
  const main: LidarPoint[] = Array.from({ length: 300 }, (_, i) => ({
    x: +(i % 3 === 0), y: +(i % 3 === 1), z: +(i % 3 === 2), doppler: -1,
    range: 1, intensity: 1, timestamp: 0, timeOffset: 0, ring: 0, sensorId: 'fmcw_main',
  }));
  const run = (scan: LidarPoint[]) => {
    const solver = createSlamAlgorithm('geom_doppler_joint');
    solver.reset(pose(), createDefaultSlamParams());
    const calibration = new ImuSimulator(createDefaultImuConfig()).getNominalCalibration(10);
    const frame = { frameIndex: 0, timestamp: 0, dt: 0.1, scan, imuSamples: [], calibration };
    solver.processFrame(frame);
    return solver.processFrame({ ...frame, frameIndex: 1, timestamp: 0.1 }).eigenvalues;
  };
  const pure = run(main);
  assert.ok(Math.max(...pure) > 0);
  assert.deepEqual(run(main.flatMap((p) => [{ ...p, sensorId: 'tof_aux' as const, doppler: 0 }, p])), pure);
});
