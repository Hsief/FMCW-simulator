/**
 * Gamified 4D LiDAR & SLAM Challenge Engine for FMCW-Sim.
 *
 * Strictly computes real physical metrics (distance traveled, spatial cell coverage %,
 * collision count, SLAM ATE RMSE, elapsed time) from live Rapier3D & FMCW LiDAR data.
 * Never fabricates arbitrary scores.
 */

import type {
  CarrierType,
  FmcwLidarConfig,
  LidarPresetId,
  Pose6D,
  SceneDisplayMode,
  ScenePresetId,
  Vec3,
} from './types';

export type ChallengeId =
  | 'blind_driving'
  | 'slam_challenge'
  | 'tunnel_escape'
  | 'drone_exploration'
  | 'mapping_challenge'
  | 'sensor_challenge';

export interface ChallengeDefinition {
  id: ChallengeId;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  objectiveEn: string;
  objectiveZh: string;
  scenePreset: ScenePresetId;
  carrierType: CarrierType;
  recommendedSceneMode: SceneDisplayMode;
  spawnPos: Vec3;
  spawnYawRad: number;
  timeLimitSec: number | null;
  targetDistanceM: number | null;
  targetCoverageCells: number | null;
  cellSizeM: number;
  checkpoints: Vec3[];
  requireLoopReturn: boolean;
  sensorPresetsToCompare?: LidarPresetId[];
}

export interface SensorChallengeRunRecord {
  presetId: LidarPresetId;
  distanceM: number;
  collisions: number;
  meanPointsPerFrame: number;
  coverageCells: number;
  ateRmseM: number | null;
  elapsedSec: number;
}

export interface ChallengeRuntimeState {
  challengeId: ChallengeId;
  status: 'active' | 'completed' | 'failed';
  startTimeSec: number;
  elapsedSec: number;
  distanceM: number;
  lastPosition: Vec3 | null;
  collisionsAtStart: number;
  collisions: number;
  checkpointIndex: number;
  visitedCells: Set<string>;
  scannedCells: Set<string>;
  ateSqSum: number;
  ateSamples: number;
  completionPct: number;
  explorationCoveragePct: number;
  ateRmseM: number | null;
  pointsSum: number;
  scanFrames: number;
  activeSensorPreset?: LidarPresetId;
  sensorComparisons: SensorChallengeRunRecord[];
  failureReason: string | null;
}

export const CHALLENGE_DEFINITIONS: Record<ChallengeId, ChallengeDefinition> = {
  blind_driving: {
    id: 'blind_driving',
    titleEn: 'Blind Driving',
    titleZh: '纯点云盲驾',
    subtitleEn: 'Real 3D geometry hidden — navigate solely by live 4D Doppler LiDAR returns.',
    subtitleZh: '隐藏真实环境网格，完全依靠实时 4D 多普勒激光雷达点云驾驶。',
    objectiveEn: 'Drive 150 m through the city using only live LiDAR point clouds (keep collisions ≤ 3).',
    objectiveZh: '在纯点云视图下安全行驶 150 米（碰撞次数 ≤ 3 次）。',
    scenePreset: 'large_city',
    carrierType: 'vehicle',
    recommendedSceneMode: 'hidden',
    spawnPos: { x: 0, y: -4.0, z: 0.9 },
    spawnYawRad: 0,
    timeLimitSec: 120,
    targetDistanceM: 150,
    targetCoverageCells: null,
    cellSizeM: 12,
    checkpoints: [],
    requireLoopReturn: false,
  },
  slam_challenge: {
    id: 'slam_challenge',
    titleEn: 'SLAM Loop Challenge',
    titleZh: 'SLAM 闭环定位挑战',
    subtitleEn: 'Drive a closed urban block loop and minimize real ATE localization drift.',
    subtitleZh: '完成城市街区闭环行驶，真实评估 SLAM 定位漂移与轨迹误差。',
    objectiveEn: 'Pass all 3 urban waypoints and return within 20 m of the starting point.',
    objectiveZh: '依次通过 3 个街区检查点并返回起点 20 米范围内完成闭环。',
    scenePreset: 'large_city',
    carrierType: 'vehicle',
    recommendedSceneMode: 'solid',
    spawnPos: { x: 0, y: -4.0, z: 0.9 },
    spawnYawRad: 0,
    timeLimitSec: 180,
    targetDistanceM: null,
    targetCoverageCells: null,
    cellSizeM: 12,
    checkpoints: [
      { x: 115, y: -4, z: 0 },
      { x: 115, y: 115, z: 0 },
      { x: 0, y: 115, z: 0 },
    ],
    requireLoopReturn: true,
  },
  tunnel_escape: {
    id: 'tunnel_escape',
    titleEn: 'Tunnel Escape',
    titleZh: '退化隧道穿越',
    subtitleEn: 'Traverse a geometrically degenerate tunnel using coherent FMCW Doppler velocity.',
    subtitleZh: '穿越几何特征重复退化的长距离隧道，体验 FMCW 多普勒抗退化优势。',
    objectiveEn: 'Travel 240 m down the tunnel corridor without getting trapped (collisions ≤ 5).',
    objectiveZh: '在长隧道内推进 240 米（碰撞次数 ≤ 5 次）。',
    scenePreset: 'tunnel',
    carrierType: 'vehicle',
    recommendedSceneMode: 'solid',
    spawnPos: { x: 0, y: -2.0, z: 0.9 },
    spawnYawRad: 0,
    timeLimitSec: 120,
    targetDistanceM: 240,
    targetCoverageCells: null,
    cellSizeM: 15,
    checkpoints: [],
    requireLoopReturn: false,
  },
  drone_exploration: {
    id: 'drone_exploration',
    titleEn: 'Drone Exploration',
    titleZh: '无人机空域探索',
    subtitleEn: 'Pilot a 6-DOF UAV across skyscrapers and roofs to explore uncharted airspace.',
    subtitleZh: '操控六自由度无人机在城市高楼空域自由飞行并探索未知网格。',
    objectiveEn: 'Explore 30 unique 20 m × 20 m urban sectors via 6-DOF flight & aerial LiDAR.',
    objectiveZh: '通过 6-DOF 飞行与激光扫描覆盖 30 个独立 20×20 m 城市空域网格。',
    scenePreset: 'large_city',
    carrierType: 'uav',
    recommendedSceneMode: 'solid',
    spawnPos: { x: 12, y: -12, z: 22.0 },
    spawnYawRad: 0.3,
    timeLimitSec: 150,
    targetDistanceM: null,
    targetCoverageCells: 30,
    cellSizeM: 20,
    checkpoints: [],
    requireLoopReturn: false,
  },
  mapping_challenge: {
    id: 'mapping_challenge',
    titleEn: 'Mapping Challenge',
    titleZh: '限时环境建图挑战',
    subtitleEn: 'Scan as much urban infrastructure as possible before the 90-second timer ends.',
    subtitleZh: '在 90 秒倒计时内驾驶扫描，尽可能提高真实环境激光建图覆盖率。',
    objectiveEn: 'Map 45 unique 12 m × 12 m world cells within 90 seconds.',
    objectiveZh: '90 秒内通过实时激光回波覆盖 45 个 12×12 m 环境建图网格。',
    scenePreset: 'large_city',
    carrierType: 'vehicle',
    recommendedSceneMode: 'solid',
    spawnPos: { x: 0, y: -4.0, z: 0.9 },
    spawnYawRad: 0,
    timeLimitSec: 90,
    targetDistanceM: null,
    targetCoverageCells: 45,
    cellSizeM: 12,
    checkpoints: [],
    requireLoopReturn: false,
  },
  sensor_challenge: {
    id: 'sensor_challenge',
    titleEn: 'Sensor Challenge',
    titleZh: '多传感器配置对比挑战',
    subtitleEn: 'Drive the same 100 m urban course under different scan rates, FOVs, and scan patterns.',
    subtitleZh: '使用不同点频、视场角与扫描方式完成相同路段，对比真实建图与定位表现。',
    objectiveEn: 'Complete 100 m while switching presets to record real side-by-side sensor metrics.',
    objectiveZh: '行驶 100 米并切换雷达预设，对比不同扫描方式的真实覆盖率与定位误差。',
    scenePreset: 'large_city',
    carrierType: 'vehicle',
    recommendedSceneMode: 'solid',
    spawnPos: { x: 0, y: -4.0, z: 0.9 },
    spawnYawRad: 0,
    timeLimitSec: 150,
    targetDistanceM: 100,
    targetCoverageCells: null,
    cellSizeM: 12,
    checkpoints: [],
    requireLoopReturn: false,
    sensorPresetsToCompare: ['mech_360_32', 'solid_state_fmcw', 'livox_avia_style'],
  },
};

export const CHALLENGE_LIST: ChallengeDefinition[] = Object.values(CHALLENGE_DEFINITIONS);

function cellKey(x: number, y: number, cellSizeM: number): string {
  return `${Math.floor(x / cellSizeM)},${Math.floor(y / cellSizeM)}`;
}

export function createChallengeState(
  challengeId: ChallengeId,
  nowSec: number,
  currentCollisions: number,
  activeSensorPreset?: LidarPresetId
): ChallengeRuntimeState {
  return {
    challengeId,
    status: 'active',
    startTimeSec: nowSec,
    elapsedSec: 0,
    distanceM: 0,
    lastPosition: null,
    collisionsAtStart: currentCollisions,
    collisions: 0,
    checkpointIndex: 0,
    visitedCells: new Set<string>(),
    scannedCells: new Set<string>(),
    ateSqSum: 0,
    ateSamples: 0,
    completionPct: 0,
    explorationCoveragePct: 0,
    ateRmseM: null,
    pointsSum: 0,
    scanFrames: 0,
    activeSensorPreset,
    sensorComparisons: [],
    failureReason: null,
  };
}

export interface ChallengeStepInput {
  nowSec: number;
  egoPose: Pose6D;
  totalCollisions: number;
  ateErrorM: number | null;
  worldScanPoints?: { x: number; y: number }[];
  scanPointCount: number;
}

/**
 * Pure deterministic update function for all 6 gamified challenges.
 * Returns a new ChallengeRuntimeState snapshot with real computed metrics.
 */
export function stepChallengeState(
  prev: ChallengeRuntimeState,
  input: ChallengeStepInput
): ChallengeRuntimeState {
  if (prev.status !== 'active') return prev;
  const def = CHALLENGE_DEFINITIONS[prev.challengeId];
  const pos = input.egoPose.position;

  const elapsedSec = Math.max(0, input.nowSec - prev.startTimeSec);
  let distanceM = prev.distanceM;
  if (prev.lastPosition) {
    const stepD = Math.hypot(
      pos.x - prev.lastPosition.x,
      pos.y - prev.lastPosition.y,
      pos.z - prev.lastPosition.z
    );
    // Guard against sudden teleports (> 25m in a single tick)
    if (stepD < 25) distanceM += stepD;
  }

  const collisions = Math.max(0, input.totalCollisions - prev.collisionsAtStart);
  const visitedCells = new Set(prev.visitedCells);
  visitedCells.add(cellKey(pos.x, pos.y, def.cellSizeM));

  const scannedCells = new Set(prev.scannedCells);
  if (input.worldScanPoints && input.worldScanPoints.length > 0) {
    // Subsample stride for O(N) speed without losing spatial cell coverage
    const stride = Math.max(1, Math.floor(input.worldScanPoints.length / 220));
    for (let i = 0; i < input.worldScanPoints.length; i += stride) {
      const p = input.worldScanPoints[i];
      scannedCells.add(cellKey(p.x, p.y, def.cellSizeM));
    }
  } else {
    scannedCells.add(cellKey(pos.x, pos.y, def.cellSizeM));
  }

  let ateSqSum = prev.ateSqSum;
  let ateSamples = prev.ateSamples;
  if (input.ateErrorM !== null && Number.isFinite(input.ateErrorM)) {
    ateSqSum += input.ateErrorM * input.ateErrorM;
    ateSamples += 1;
  }
  const ateRmseM = ateSamples > 0 ? Math.sqrt(ateSqSum / ateSamples) : null;

  let checkpointIndex = prev.checkpointIndex;
  if (def.checkpoints.length > 0 && checkpointIndex < def.checkpoints.length) {
    const target = def.checkpoints[checkpointIndex];
    const distToCp = Math.hypot(pos.x - target.x, pos.y - target.y);
    if (distToCp <= 22) {
      checkpointIndex += 1;
    }
  }

  // Compute genuine completion percentage & coverage percentage
  const targetCells = def.targetCoverageCells ?? 40;
  const explorationCoveragePct = Math.min(100, (scannedCells.size / targetCells) * 100);

  let completionPct = 0;
  let status: ChallengeRuntimeState['status'] = 'active';
  let failureReason: string | null = null;

  if (def.id === 'blind_driving') {
    const goal = def.targetDistanceM ?? 150;
    completionPct = Math.min(100, (distanceM / goal) * 100);
    if (collisions > 3) {
      status = 'failed';
      failureReason = 'Exceeded 3 collisions during Blind Driving';
    } else if (distanceM >= goal) {
      status = 'completed';
      completionPct = 100;
    }
  } else if (def.id === 'tunnel_escape') {
    const goal = def.targetDistanceM ?? 240;
    const progressX = Math.max(0, pos.x - def.spawnPos.x);
    completionPct = Math.min(100, (progressX / goal) * 100);
    if (collisions > 5) {
      status = 'failed';
      failureReason = 'Exceeded 5 tunnel wall collisions';
    } else if (progressX >= goal) {
      status = 'completed';
      completionPct = 100;
    }
  } else if (def.id === 'slam_challenge') {
    const totalStages = def.checkpoints.length + (def.requireLoopReturn ? 1 : 0);
    const allCheckpointsHit = checkpointIndex >= def.checkpoints.length;
    const distToOrigin = Math.hypot(pos.x - def.spawnPos.x, pos.y - def.spawnPos.y);
    if (allCheckpointsHit && def.requireLoopReturn && distToOrigin <= 20) {
      status = 'completed';
      completionPct = 100;
    } else {
      completionPct = Math.min(99, (checkpointIndex / Math.max(1, totalStages)) * 100);
    }
  } else if (def.id === 'drone_exploration' || def.id === 'mapping_challenge') {
    completionPct = explorationCoveragePct;
    if (scannedCells.size >= targetCells) {
      status = 'completed';
      completionPct = 100;
    }
  } else if (def.id === 'sensor_challenge') {
    const goal = def.targetDistanceM ?? 100;
    completionPct = Math.min(100, (distanceM / goal) * 100);
    if (distanceM >= goal) {
      status = 'completed';
      completionPct = 100;
    }
  }

  // Time limit enforcement
  if (status === 'active' && def.timeLimitSec !== null && elapsedSec >= def.timeLimitSec) {
    if (def.id === 'mapping_challenge' && scannedCells.size > 0) {
      status = 'completed';
    } else {
      status = 'failed';
      failureReason = `Time limit (${def.timeLimitSec}s) expired`;
    }
  }

  const pointsSum = prev.pointsSum + input.scanPointCount;
  const scanFrames = prev.scanFrames + (input.scanPointCount > 0 ? 1 : 0);

  // Record finished Sensor Challenge run into comparison table
  let sensorComparisons = prev.sensorComparisons;
  if (def.id === 'sensor_challenge' && status === 'completed' && prev.activeSensorPreset) {
    const entry: SensorChallengeRunRecord = {
      presetId: prev.activeSensorPreset,
      distanceM,
      collisions,
      meanPointsPerFrame: scanFrames > 0 ? pointsSum / scanFrames : 0,
      coverageCells: scannedCells.size,
      ateRmseM,
      elapsedSec,
    };
    sensorComparisons = [
      ...prev.sensorComparisons.filter((r) => r.presetId !== prev.activeSensorPreset),
      entry,
    ];
  }

  return {
    ...prev,
    status,
    elapsedSec,
    distanceM,
    lastPosition: { ...pos },
    collisions,
    checkpointIndex,
    visitedCells,
    scannedCells,
    ateSqSum,
    ateSamples,
    completionPct,
    explorationCoveragePct,
    ateRmseM,
    pointsSum,
    scanFrames,
    sensorComparisons,
    failureReason,
  };
}

/** Build a summary string for sensor comparison runs */
export function describeActiveSensorSummary(cfg: FmcwLidarConfig): string {
  const pts = cfg.rings * cfg.azimuthSamples;
  const rate = Math.round(pts * cfg.scanRateHz);
  return `${cfg.scanMechanism ?? 'spinning'} · ${cfg.rings}×${cfg.azimuthSamples} (${pts} pts/f @ ${cfg.scanRateHz}Hz = ${(rate / 1000).toFixed(1)}k pts/s)`;
}
