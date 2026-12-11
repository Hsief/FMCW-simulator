/** Independent closed-form plane experiment for observation-model verification.
 * This deliberately avoids the simulator's ray/pose helpers in the oracle.
 * World plane x=19.5; sensor x=4t, yaw=1.2t; beam=(1,0,0).
 * Therefore range=(19.5-4t)/cos(1.2t), Doppler=-4*cos(1.2t).
 * It validates this analytic model, not real-sensor fidelity.
 */
import { SeededRandom, quatIdentity } from './math';
import { createDefaultEgoConfig, createDefaultLidarConfig, createWallObject } from './scenes';
import { simulateFmcwScan } from './sensor';
import type { FmcwLidarConfig, GroundTruthState } from './types';

export function analyticScanCase(pointCount = 97, slices?: number) {
  const truth: GroundTruthState = {
    frameIndex: 0, timestamp: 0,
    pose: { position: { x: 0, y: 0, z: 2 }, quaternion: quatIdentity() },
    velocityWorld: { x: 4, y: 0, z: 0 }, velocityBody: { x: 4, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 1.2 }, accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 }, trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
  const lidar: FmcwLidarConfig = {
    ...createDefaultLidarConfig(), modality: 'fmcw', scanRateHz: 10,
    scanMechanism: 'custom_schedule',
    customSchedule: Array.from({ length: pointCount }, (_, i) => ({ azimuthDeg: 0, elevationDeg: 0, timeOffsetFrac: i / Math.max(1, pointCount - 1), channel: 0 })),
    enableMotionDistortion: true, enablePerPointTimestamp: true,
    enableSecondaryTofLidar: false, multiReturnMode: 'strongest',
    dopplerSignConvention: 'approaching_negative', minRange: 0.1, maxRange: 100,
    rangeNoiseStd: 0, rangeNoisePerMeter: 0, angleNoiseDeg: 0, beamDivergenceMrad: 0,
    dopplerNoiseStd: 0, dopplerBiasMps: 0, outlierRate: 0, dropoutRate: 0,
    maxUnambiguousVelMps: 0, rangeQuantizationM: 0, velocityQuantizationMps: 0,
  };
  const started = performance.now();
  const result = simulateFmcwScan({
    frameIndex: 0, frameTimestamp: 0, egoTruthAtStart: truth,
    egoConfig: createDefaultEgoConfig('large_city'),
    sceneObjects: [createWallObject('analytic_plane', 'Analytic plane', { x: 20, y: 0, z: 0 }, { x: 1, y: 100, z: 30 })],
    lidarConfig: lidar, rng: new SeededRandom(731), disableFlatGround: true,
    usePhysicsEgoKinematics: true,
    motionSampling: slices === undefined ? { mode: 'per_ray' } : { mode: 'time_slices', slices },
  });
  const elapsedMs = performance.now() - started;
  let rangeSquared = 0, dopplerSquared = 0, maxRangeErrorM = 0, maxDopplerErrorMps = 0;
  for (const point of result.scan) {
    const t = point.timeOffset;
    const rangeError = point.range - (19.5 - 4 * t) / Math.cos(1.2 * t);
    const dopplerError = point.doppler + 4 * Math.cos(1.2 * t);
    rangeSquared += rangeError * rangeError;
    dopplerSquared += dopplerError * dopplerError;
    maxRangeErrorM = Math.max(maxRangeErrorM, Math.abs(rangeError));
    maxDopplerErrorMps = Math.max(maxDopplerErrorMps, Math.abs(dopplerError));
  }
  return {
    mode: result.motionSampling!, emittedRays: pointCount, returnedPoints: result.scan.length,
    rangeRmseM: Math.sqrt(rangeSquared / Math.max(1, result.scan.length)),
    dopplerRmseMps: Math.sqrt(dopplerSquared / Math.max(1, result.scan.length)),
    maxRangeErrorM, maxDopplerErrorMps, elapsedMs,
  };
}

export function runAnalyticMeasurementValidation() {
  const exact = analyticScanCase();
  const convergence = [2, 5, 9, 17, 33, 65].map((slices) => analyticScanCase(97, slices));
  // Warm-up is excluded; timings describe this host and simple plane only.
  analyticScanCase(4096);
  const repeats = Array.from({ length: 5 }, () => analyticScanCase(4096));
  const sorted = repeats.map((sample) => sample.elapsedMs).sort((a, b) => a - b);
  return {
    schema: 'fmcw-analytic-verification-v1',
    scope: 'Closed-form plane and constant-twist model; not validation against a real sensor or photoreal scene.',
    configuration: { scanRateHz: 10, velocityMps: 4, yawRateRadPerSec: 1.2, planeXM: 19.5 },
    exact, convergence,
    performance: { emittedRays: 4096, repeats: 5, medianMs: sorted[2], minMs: sorted[0], maxMs: sorted[4] },
    passed: [exact, ...convergence, ...repeats].every((run) => run.emittedRays === run.returnedPoints)
      && exact.maxRangeErrorM < 1e-9 && exact.maxDopplerErrorMps < 1e-9
      && convergence.at(-1)!.rangeRmseM < convergence[0].rangeRmseM / 20
      && convergence.at(-1)!.dopplerRmseMps < convergence[0].dopplerRmseMps / 20,
  };
}
