import { DOPPLER_DISPLAY_LIMIT_MPS, dopplerDirections, hasDopplerMeasurement } from './dopplerDisplay';
import { SeededRandom } from './math';
import { isModeledSite } from './modeledSites';
import { simulateFmcwScan, type FmcwScanSimulationResult } from './sensor';
import type {
  DopplerSignConvention, EgoMotionConfig, FmcwLidarConfig, GroundTruthState,
  LidarModality, LidarPoint, LidarPointTruth, LidarPresetId, ObjectStateAtTime,
  RecordedFrame, SceneObject, ScenePresetId,
} from './types';

export interface MotionComparisonProfile {
  id: LidarPresetId;
  label: string;
  modality: LidarModality;
  configPatch: Partial<FmcwLidarConfig>;
}

/** Figure 5 order and nominal schedules retained from the V17 capture set.
 * These are configurable scanning profiles, not calibrated commercial units. */
export const MOTION_COMPARISON_PROFILES: readonly MotionComparisonProfile[] = [
  { id: 'mech_360_32', label: 'Mechanical ToF', modality: 'tof', configPatch: {
    scanMechanism: 'mechanical_spinning', scanPattern: 'mechanical_360',
    scanRateHz: 10, rings: 32, azimuthSamples: 160, horizontalFovDeg: 360,
    verticalFovMinDeg: -25, verticalFovMaxDeg: 15, maxRange: 120,
  } },
  { id: 'aeva_fmcw_style', label: 'Raster FMCW', modality: 'fmcw', configPatch: {
    scanMechanism: 'bidirectional_raster', scanPattern: 'solid_state_fov',
    scanRateHz: 10, rings: 24, azimuthSamples: 140, horizontalFovDeg: 120,
    verticalFovMinDeg: -15, verticalFovMaxDeg: 15, maxRange: 200,
  } },
  { id: 'solid_state_fmcw', label: 'MEMS FMCW', modality: 'fmcw', configPatch: {
    scanMechanism: 'mems_lissajous', scanPattern: 'oscillating_non_repetitive',
    scanRateHz: 10, rings: 20, azimuthSamples: 120, horizontalFovDeg: 110,
    verticalFovMinDeg: -16, verticalFovMaxDeg: 16, maxRange: 160,
  } },
  { id: 'long_range_fmcw', label: 'Adaptive ROI FMCW', modality: 'fmcw', configPatch: {
    scanMechanism: 'adaptive_roi', scanPattern: 'solid_state_fov',
    scanRateHz: 10, rings: 24, azimuthSamples: 150, horizontalFovDeg: 90,
    verticalFovMinDeg: -12, verticalFovMaxDeg: 10, maxRange: 260,
  } },
  { id: 'livox_avia_style', label: 'Risley ToF', modality: 'tof', configPatch: {
    scanMechanism: 'risley_prism', scanPattern: 'oscillating_non_repetitive',
    scanRateHz: 10, rings: 18, azimuthSamples: 140, horizontalFovDeg: 70.4,
    verticalFovMinDeg: -38.6, verticalFovMaxDeg: 38.6, maxRange: 190,
  } },
];

export interface MotionComparisonStats {
  points: number;
  dopplerAvailable: boolean;
  measuredPoints: number;
  unavailablePoints: number;
  minMps: number | null;
  maxMps: number | null;
  meanMps: number | null;
  meanAbsMps: number | null;
  p05Mps: number | null;
  medianMps: number | null;
  p95Mps: number | null;
  nearZeroThresholdMps: number;
  negativePoints: number;
  nearZeroPoints: number;
  positivePoints: number;
  saturatedPoints: number;
  outlierPoints: number;
  dynamicHitPoints: number;
  dynamicHitsByObjectId: Record<string, number>;
  /** Excludes injected outliers, whose rendered range need not lie on the target. */
  dynamicInlierHitsByObjectId: Record<string, number>;
}

export interface MotionComparisonScan {
  id: LidarPresetId;
  label: string;
  modality: LidarModality;
  frameIndex: number;
  timestamp: number;
  config: FmcwLidarConfig;
  scan: LidarPoint[];
  scanTruth: LidarPointTruth[];
  sampledRaysWorld: number[];
  motionSampling: FmcwScanSimulationResult['motionSampling'];
  stats: MotionComparisonStats;
}

/** Actor pose/velocity and geometry references are retained; large mesh buffers
 * remain in the saved project/site asset rather than being copied into each bundle. */
export type MotionComparisonActor = Omit<ObjectStateAtTime, 'triMeshData'>;

export interface MotionComparisonBundle {
  schemaVersion: 'fmcw-motion-comparison/1';
  frameIndex: number;
  timestamp: number;
  scenePreset: ScenePresetId;
  terrainAmpM: number;
  seed: number;
  rngSeedUint32: number;
  rngPolicy: 'same_seed_fresh_generator_per_profile';
  measurementMode: 'noise_free_doppler';
  truth: GroundTruthState;
  actors: MotionComparisonActor[];
  opticalSpeedMps: number;
  signConvention: DopplerSignConvention;
  display: {
    quantity: 'measured_radial_velocity';
    unit: 'm/s';
    rangeMps: [number, number];
    saturation: 'clip_color_only';
    negative: 'approaching' | 'receding';
    positive: 'approaching' | 'receding';
    unavailable: 'single_neutral_color_no_doppler_measurement';
  };
  scans: MotionComparisonScan[];
}

export interface BuildMotionComparisonInput {
  frame: RecordedFrame;
  sceneObjects: SceneObject[];
  egoConfig: EgoMotionConfig;
  terrainPreset: ScenePresetId;
  terrainAmpM?: number;
  baseLidarConfig: FmcwLidarConfig;
  seed: number;
}

function quantile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function summarize(scan: LidarPoint[], truth: LidarPointTruth[], modality: LidarModality): MotionComparisonStats {
  const nearZeroThresholdMps = 0.05;
  const values: number[] = [];
  let negativePoints = 0, nearZeroPoints = 0, positivePoints = 0;
  let saturatedPoints = 0, outlierPoints = 0, dynamicHitPoints = 0;
  let sum = 0, sumAbs = 0;
  const hits = new Map<string, number>(), inlierHits = new Map<string, number>();
  for (let i = 0; i < scan.length; i++) {
    const point = scan[i], label = truth[i];
    if (label?.isOutlier) outlierPoints++;
    if (label?.isDynamic) {
      dynamicHitPoints++;
      hits.set(label.objectId, (hits.get(label.objectId) ?? 0) + 1);
      if (!label.isOutlier) inlierHits.set(label.objectId, (inlierHits.get(label.objectId) ?? 0) + 1);
    }
    if (modality !== 'fmcw' || !hasDopplerMeasurement(point, modality)) continue;
    const value = point.doppler;
    values.push(value);
    sum += value;
    sumAbs += Math.abs(value);
    if (value < -nearZeroThresholdMps) negativePoints++;
    else if (value > nearZeroThresholdMps) positivePoints++;
    else nearZeroPoints++;
    if (Math.abs(value) > DOPPLER_DISPLAY_LIMIT_MPS) saturatedPoints++;
  }
  values.sort((a, b) => a - b);
  return {
    points: scan.length, dopplerAvailable: modality === 'fmcw',
    measuredPoints: values.length, unavailablePoints: scan.length - values.length,
    minMps: values.at(0) ?? null, maxMps: values.at(-1) ?? null,
    meanMps: values.length ? sum / values.length : null,
    meanAbsMps: values.length ? sumAbs / values.length : null,
    p05Mps: quantile(values, .05), medianMps: quantile(values, .5), p95Mps: quantile(values, .95),
    nearZeroThresholdMps, negativePoints, nearZeroPoints, positivePoints,
    saturatedPoints, outlierPoints, dynamicHitPoints,
    dynamicHitsByObjectId: Object.fromEntries(hits),
    dynamicInlierHitsByObjectId: Object.fromEntries(inlierHits),
  };
}

/** Rescan five sensor schedules at one already-solved frame boundary. This
 * function never advances physics, edits actor velocities or recolours labels.
 * Within each 0.1 s scan, the existing per-ray constant-twist model is used.
 * Equal RNG seeds lock each profile independently; they do not imply matching
 * random samples between different ray schedules. */
export function buildMotionComparison(input: BuildMotionComparisonInput): MotionComparisonBundle {
  const { frame, sceneObjects, egoConfig, terrainPreset, baseLidarConfig, seed } = input;
  const terrainAmpM = input.terrainAmpM ?? 0;
  if (!Number.isSafeInteger(frame.frameIndex) || frame.frameIndex < 0 || !Number.isFinite(frame.timestamp)
      || frame.timestamp < 0 || !Number.isFinite(frame.truth.timestamp) || frame.truth.frameIndex !== frame.frameIndex
      || Math.abs(frame.truth.timestamp - frame.timestamp) > 1e-9) {
    throw new RangeError('Motion comparison requires one consistent frame index and timestamp.');
  }
  if (frame.gtQuality && frame.gtQuality !== 'exact_gt') {
    throw new Error('Motion comparison requires a solved simulation ground-truth frame.');
  }
  if (!Number.isSafeInteger(seed) || !Number.isFinite(terrainAmpM)) {
    throw new RangeError('Motion comparison seed and terrain amplitude must be finite.');
  }
  const truth = structuredClone(frame.truth);
  const dynamicStates = structuredClone(frame.dynamicObjectsSnapshot);
  const velocities = [truth.velocityWorld, truth.angularVelocityBody,
    ...dynamicStates.flatMap(actor => [actor.linearVelocityWorld, actor.angularVelocityWorld])];
  if (velocities.some(v => ![v.x, v.y, v.z].every(Number.isFinite))) {
    throw new RangeError('Motion comparison requires finite solved velocities.');
  }
  const opticalSpeedMps = Math.hypot(truth.velocityWorld.x, truth.velocityWorld.y, truth.velocityWorld.z);
  if (opticalSpeedMps < 0.5) {
    throw new Error('Drive the carrier first: solved optical-centre speed must be at least 0.5 m/s.');
  }
  const signConvention = baseLidarConfig.dopplerSignConvention;
  const base = structuredClone(baseLidarConfig);
  const scans = MOTION_COMPARISON_PROFILES.map(profile => {
    const config: FmcwLidarConfig = {
      ...base, ...profile.configPatch, presetId: profile.id, modality: profile.modality,
      enabled: true, enableSecondaryTofLidar: false,
      // Each comparison panel is one nominal schedule, not a mixed sensor cloud.
      nonUniformElevationsDeg: undefined, customSchedule: undefined,
      enablePerPointTimestamp: true, enableMotionDistortion: true,
      // The figure demonstrates motion-induced Doppler, not velocity noise or
      // injected outliers. Preserve actual signed velocities before colouring.
      dopplerNoiseStd: 0, dopplerBiasMps: 0, outlierRate: 0,
      maxUnambiguousVelMps: 0, velocityQuantizationMps: 0,
    };
    const result = simulateFmcwScan({
      frameIndex: frame.frameIndex, frameTimestamp: frame.timestamp,
      egoTruthAtStart: truth, physicsDynamicStates: dynamicStates,
      usePhysicsEgoKinematics: true, egoConfig, sceneObjects, lidarConfig: config,
      rng: new SeededRandom(seed), terrainPreset, terrainAmpM,
      disableFlatGround: isModeledSite(terrainPreset),
      includeCleanScan: false, motionSampling: { mode: 'per_ray' },
    });
    return {
      id: profile.id, label: profile.label, modality: profile.modality,
      frameIndex: frame.frameIndex, timestamp: frame.timestamp, config,
      scan: result.scan, scanTruth: result.truth,
      sampledRaysWorld: Array.from(result.sampledRaysWorld),
      motionSampling: result.motionSampling,
      stats: summarize(result.scan, result.truth, profile.modality),
    };
  });
  return {
    schemaVersion: 'fmcw-motion-comparison/1', frameIndex: frame.frameIndex,
    timestamp: frame.timestamp, scenePreset: terrainPreset, terrainAmpM,
    seed, rngSeedUint32: (seed >>> 0) || 0x9e3779b9, rngPolicy: 'same_seed_fresh_generator_per_profile',
    measurementMode: 'noise_free_doppler',
    truth,
    actors: dynamicStates.map(({ triMeshData: _mesh, ...actor }) => actor),
    opticalSpeedMps,
    signConvention,
    display: {
      quantity: 'measured_radial_velocity', unit: 'm/s',
      rangeMps: [-DOPPLER_DISPLAY_LIMIT_MPS, DOPPLER_DISPLAY_LIMIT_MPS],
      saturation: 'clip_color_only', ...dopplerDirections(signConvention),
      unavailable: 'single_neutral_color_no_doppler_measurement',
    },
    scans,
  };
}
