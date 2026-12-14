/**
 * Deterministic Batch Experiment & Scientific Ablation Runner with Locked Shared Observations.
 *
 * CRITICAL SCIENTIFIC GUARANTEE:
 * When comparing multiple SLAM algorithms under identical scene/sensor/seed settings,
 * sensor scans and IMU streams are generated ONCE into a LockedObservationSequence (with complete canonical SHA-256 dataHash)
 * and fed identically into every compared algorithm — NEVER re-sampled per algorithm.
 */

import { hashCanonicalRecords } from './observationHash';
import { evaluateFrame, summarizeSequence } from './evaluation';
import { builtInAssetId, isModeledSite } from './modeledSites';
import { SeededRandom } from './math';
import {
  EgoTrajectoryController,
  buildDynamicActorsForPreset,
  createDefaultEgoConfig,
  createDefaultImuConfig,
  createDefaultLidarConfig,
  createDefaultSlamParams,
  createVehicleObject,
} from './scenes';
import { ImuSimulator, simulateFmcwScan, type FmcwScanSimulationResult } from './sensor';
import { createSlamAlgorithm } from './slam/algorithms';
import { WORLD_PRESET_META, WorldChunkManager } from './world';
import type {
  BatchExperimentTemplateId,
  BatchRunResult,
  BatchRunSpec,
  EgoMotionConfig,
  FmcwLidarConfig,
  FrameEvaluation,
  GroundTruthState,
  ImuConfig,
  ImuSample,
  LidarPoint,
  LidarPointTruth,
  Pose6D,
  SceneObject,
  ScenePresetId,
  SensorCalibration,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  TrajectoryAlignmentMode,
  Vec3,
} from './types';

export interface LockedObservationFrame {
  frameIndex: number;
  timestamp: number;
  dt: number;
  truth: GroundTruthState;
  scan: LidarPoint[];
  scanTruth: LidarPointTruth[];
  imuSamples: ImuSample[];
  motionSampling?: FmcwScanSimulationResult['motionSampling'];
}

export interface LockedObservationSequence {
  cacheKey: string;
  dataHash: string;
  calibration: SensorCalibration;
  frames: LockedObservationFrame[];
}

/** Generate shared observations; full canonical records are hashed without numeric rounding. */
export function generateLockedObservationSequence(spec: BatchRunSpec, sceneObject?: SceneObject): LockedObservationSequence {
  const meta = WORLD_PRESET_META[spec.scenePreset];
  const modeled = isModeledSite(spec.scenePreset);
  if (modeled) {
    const mesh = sceneObject?.triMeshData;
    if (!mesh || mesh.vertices.length < 9 || mesh.indices.length < 3) {
      throw new Error(`${meta.nameEn} batch execution requires its loaded triangle mesh.`);
    }
    if (sceneObject?.importedAssetId && sceneObject.importedAssetId !== builtInAssetId(spec.scenePreset)) {
      throw new Error(`${meta.nameEn} received the wrong scene mesh (${sceneObject.importedAssetId}).`);
    }
  }
  const dims = { ...meta.defaultDims, ...(spec.worldDims ?? {}) };
  const chunkMgr = new WorldChunkManager(spec.scenePreset, spec.seed, dims);
  const dynamicActors = buildDynamicActorsForPreset(spec.scenePreset, dims);

  if (spec.extraDynamicVehicles && spec.extraDynamicVehicles > 0) {
    for (let i = 0; i < spec.extraDynamicVehicles; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      dynamicActors.push(
        createVehicleObject(
          `stress_v_${i}`,
          `压测动态车 ${i + 1}`,
          { x: 12 + i * 16, y: sign * (2.6 + (i % 3) * 1.4), z: 0 },
          sign > 0 ? 0 : Math.PI,
          { x: sign * (8.5 + i * 1.3), y: 0, z: 0 },
          'ping_pong',
          45,
          '#F59E0B'
        )
      );
    }
  }

  const waypoints =
    spec.egoConfig.customWaypoints.length >= 2 ? spec.egoConfig.customWaypoints : meta.defaultWaypoints;
  const controller = new EgoTrajectoryController(
    waypoints,
    spec.egoConfig.loopClosed,
    spec.scenePreset,
    dims.terrainAmplitudeM
  );
  const imuSim = new ImuSimulator(spec.imuConfig);
  const calibration = imuSim.getNominalCalibration(spec.lidarConfig.scanRateHz, spec.lidarConfig.dopplerSignConvention);
  const rng = new SeededRandom(spec.seed);
  const dt = 1 / Math.max(1, spec.lidarConfig.scanRateHz);

  const frames: LockedObservationFrame[] = [];

  for (let f = 0; f < spec.totalFrames; f++) {
    const t = f * dt;
    const truth = controller.evaluateState(t, f, spec.egoConfig);
    const { objects: chunkStatic } = chunkMgr.getObjectsInRadius(
      truth.pose.position,
      spec.lidarConfig.maxRange + dims.chunkSizeM * 0.6
    );
    const { scan, truth: scanTruth, motionSampling } = simulateFmcwScan({
      frameIndex: f,
      frameTimestamp: t,
      egoTruthAtStart: truth,
      trajectoryController: controller,
      egoConfig: spec.egoConfig,
      sceneObjects: modeled ? [sceneObject!, ...dynamicActors] : [...chunkStatic, ...dynamicActors],
      disableFlatGround: modeled,
      lidarConfig: spec.lidarConfig,
      rng,
      terrainPreset: spec.scenePreset,
      terrainAmpM: dims.terrainAmplitudeM,
    });
    const imuSamples = f === 0 ? [] : imuSim.generateSamples(t - dt, t, f, controller, spec.egoConfig, rng);
    frames.push({ frameIndex: f, timestamp: t, dt, truth, scan, scanTruth, imuSamples, motionSampling });
  }

  return {
    cacheKey: `${spec.scenePreset}_${spec.seed}_${spec.totalFrames}`,
    dataHash: hashCanonicalRecords({
      schema: 'fmcw-locked-observation-v2',
      calibration,
      scenePreset: spec.scenePreset,
      seed: spec.seed,
      lidarConfig: spec.lidarConfig,
      imuConfig: spec.imuConfig,
      egoConfig: spec.egoConfig,
      worldDims: dims,
      extraDynamicVehicles: spec.extraDynamicVehicles ?? 0,
    }, frames),
    calibration,
    frames,
  };
}

/** Run one SLAM algorithm spec against an optionally shared locked observation sequence */
export function runSingleBatchSpec(
  spec: BatchRunSpec,
  onFrameProgress?: (frame: number, total: number) => void,
  lockedSeq?: LockedObservationSequence
): BatchRunResult {
  try {
    const seq = lockedSeq ?? generateLockedObservationSequence(spec);
    const algo = createSlamAlgorithm(spec.algorithmId);
    if (algo.initialize) algo.initialize(seq.calibration, spec.slamParams);
    // Declared benchmark prior: all solvers receive the same exact initial pose.
    // No subsequent pose/velocity/point labels are passed into processFrame.
    algo.reset(seq.frames[0].truth.pose, spec.slamParams);

    const evaluations: FrameEvaluation[] = [];
    const gtPositions: Vec3[] = [];
    const estPositions: Vec3[] = [];
    const gtPoses: Pose6D[] = [];
    const estPoses: Pose6D[] = [];
    const degenerateFlags: boolean[] = [];
    let prevTruth: GroundTruthState | null = null;
    let prevEstPose: Pose6D | null = null;
    let loopClosuresCount = 0;
    let lastResiduals: Float32Array | undefined;

    for (let f = 0; f < seq.frames.length; f++) {
      const fr = seq.frames[f];
      const out = algo.processFrame({
        frameIndex: fr.frameIndex,
        timestamp: fr.timestamp,
        dt: fr.dt,
        scan: fr.scan,
        imuSamples: fr.imuSamples,
        calibration: seq.calibration,
      });

      if (out.loopClosure) loopClosuresCount++;
      lastResiduals = out.pointResiduals;

      const ev = evaluateFrame({
        truth: fr.truth,
        prevTruth,
        slamOutput: out,
        prevEstPose,
        scanTruth: fr.scanTruth,
        gtQuality: 'exact_gt',
      });

      evaluations.push(ev);
      gtPositions.push({ ...fr.truth.pose.position });
      estPositions.push({ ...out.pose.position });
      gtPoses.push(structuredClone(fr.truth.pose));
      estPoses.push(structuredClone(out.pose));
      degenerateFlags.push(out.isDegenerate);

      if (out.correctedTrajectory && out.correctedTrajectory.length === estPositions.length) {
        for (let i = 0; i < estPositions.length; i++) {
          estPositions[i] = { ...out.correctedTrajectory[i].position };
          estPoses[i] = structuredClone(out.correctedTrajectory[i]);
          const dx = gtPositions[i].x - estPositions[i].x;
          const dy = gtPositions[i].y - estPositions[i].y;
          const dz = gtPositions[i].z - estPositions[i].z;
          evaluations[i].atePositionError = Math.hypot(dx, dy, dz);
          evaluations[i].ateHorizontalError = Math.hypot(dx, dy);
        }
      }

      prevTruth = fr.truth;
      prevEstPose = out.pose;

      if (onFrameProgress && (f % 4 === 0 || f === seq.frames.length - 1)) {
        onFrameProgress(f + 1, seq.frames.length);
      }
    }

    if (algo.finish) algo.finish();

    const summary = summarizeSequence({
      algorithmId: spec.algorithmId,
      algorithmName: spec.label,
      evaluations,
      gtPositions,
      estPositions,
      gtPoses,
      estPoses,
      degenerateFlags,
      loopClosuresCount,
      gtQuality: 'exact_gt',
      alignmentMode: spec.alignmentMode ?? 'none',
      dataHash: seq.dataHash,
      lastDopplerResiduals: lastResiduals,
    });

    return {
      specId: spec.id,
      label: spec.label,
      algorithmId: spec.algorithmId,
      status: 'completed',
      dataHash: seq.dataHash,
      summary,
      evaluations,
      gtPositions,
      estPositions,
    };
  } catch (err) {
    const emptySummary = summarizeSequence({
      algorithmId: spec.algorithmId,
      algorithmName: spec.label,
      evaluations: [],
      gtPositions: [],
      degenerateFlags: [],
      loopClosuresCount: 0,
    });
    return {
      specId: spec.id,
      label: spec.label,
      algorithmId: spec.algorithmId,
      status: 'failed',
      errorMessage: err instanceof Error ? err.message : String(err),
      dataHash: 'error',
      summary: emptySummary,
      evaluations: [],
      gtPositions: [],
      estPositions: [],
    };
  }
}

/** Run a full batch queue sharing LockedObservationSequence across specs with identical observation signatures! */
export function runLockedBatchSuite(
  specs: BatchRunSpec[],
  onProgress?: (runIdx: number, totalRuns: number, label: string, frame: number, totalFrames: number) => void,
  sceneObject?: SceneObject,
): BatchRunResult[] {
  const lockedCache = new Map<string, LockedObservationSequence>();
  const results: BatchRunResult[] = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const obsKey = JSON.stringify({
      scenePreset: spec.scenePreset,
      seed: spec.seed,
      totalFrames: spec.totalFrames,
      lidarConfig: spec.lidarConfig,
      imuConfig: spec.imuConfig,
      egoConfig: spec.egoConfig,
      worldDims: spec.worldDims,
      extraDynamicVehicles: spec.extraDynamicVehicles ?? 0,
    });
    let seq = lockedCache.get(obsKey);
    if (!seq) {
      seq = generateLockedObservationSequence(spec, sceneObject);
      lockedCache.set(obsKey, seq);
    }
    const res = runSingleBatchSpec(
      spec,
      (frame, total) => onProgress?.(i, specs.length, spec.label, frame, total),
      seq
    );
    results.push(res);
  }
  return results;
}

export interface ExperimentTemplateInfo {
  id: BatchExperimentTemplateId;
  name: string;
  description: string;
}

export const EXPERIMENT_TEMPLATES: ExperimentTemplateInfo[] = [
  {
    id: 'multi_algo_compare',
    name: '同场景多算法锁定数据公平对比',
    description: '生成并锁定唯一观测数据集(哈希校验)，将完全相同的点云与 IMU 流输入各 SLAM 算法进行公平对比。',
  },
  {
    id: 'geometric_degeneracy',
    name: '长隧道几何退化对比实验 (3 km 隧道)',
    description: '在长距离隧道退化场景下对比纯几何 ICP 与 FMCW Doppler 联合优化的轨迹漂移与 6×6 最小特征值。',
  },
  {
    id: 'noise_sensitivity',
    name: '测距 / Doppler 噪声与零偏敏感性扫描',
    description: '系统扫描不同测距噪声、多普勒噪声与速度零偏对 Reference Doppler–IMU 精度的影响。',
  },
  {
    id: 'dynamic_environment',
    name: '高动态都市交通鲁棒性实验',
    description: '在密集动态车辆环境下验证多普勒动态点检测与剔除模块对建图与 ATE 的提升。',
  },
  {
    id: 'long_drift_loop',
    name: '地下车库闭环漂移与 PGO 回环验证',
    description: '在地下车库闭环路线中测试长序列累积漂移与 6-DOF 位姿图优化(PGO)的回环修正能力。',
  },
  {
    id: 'ablation_study',
    name: '模块消融实验 (去畸变 / Doppler / 动态剔除 / IMU)',
    description: '锁定观测序列与随机种子，逐项消融核心模块并输出完整对比报表。',
  },
];

export function buildBatchSpecsFromTemplate(params: {
  templateId: BatchExperimentTemplateId;
  currentScene: ScenePresetId;
  seed: number;
  frames: number;
  selectedAlgorithms: SlamAlgorithmId[];
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  slamParams: SlamAlgorithmParams;
  alignmentMode?: TrajectoryAlignmentMode;
}): BatchRunSpec[] {
  const {
    templateId,
    currentScene,
    seed,
    frames,
    selectedAlgorithms,
    lidarConfig,
    imuConfig,
    egoConfig,
    slamParams,
    alignmentMode = 'none',
  } = params;

  const batchLidar: FmcwLidarConfig = {
    ...lidarConfig,
  };

  if (templateId === 'multi_algo_compare') {
    const algos: SlamAlgorithmId[] =
      selectedAlgorithms.length > 0
        ? selectedAlgorithms
        : ['p2p_icp', 'p2pl_icp', 'geom_doppler_joint', 'doppler_dynamic_reject', 'lidar_imu_fusion'];
    return algos.map((id, i) => ({
      id: `cmp_${id}_${i}`,
      label: createSlamAlgorithm(id).shortName,
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: id,
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig,
      slamParams,
      alignmentMode,
    }));
  }

  if (templateId === 'geometric_degeneracy') {
    const degEgo = createDefaultEgoConfig('tunnel');
    const algos: SlamAlgorithmId[] = ['p2p_icp', 'p2pl_icp', 'geom_doppler_joint', 'lidar_imu_fusion'];
    return algos.map((id) => ({
      id: `deg_${id}`,
      label: `${createSlamAlgorithm(id).shortName} (长隧道)`,
      scenePreset: 'tunnel',
      seed,
      totalFrames: frames,
      algorithmId: id,
      lidarConfig: batchLidar,
      imuConfig: createDefaultImuConfig(),
      egoConfig: degEgo,
      slamParams,
      alignmentMode,
    }));
  }

  if (templateId === 'noise_sensitivity') {
    const levels = [
      { label: '低噪声 (σr=1cm, σv=0.02)', r: 0.01, v: 0.02, bias: 0 },
      { label: '标准噪声 (σr=3cm, σv=0.05)', r: 0.03, v: 0.05, bias: 0 },
      { label: '高噪声 (σr=10cm, σv=0.20)', r: 0.1, v: 0.2, bias: 0 },
      { label: '多普勒零偏 (+0.35 m/s)', r: 0.03, v: 0.05, bias: 0.35 },
    ];
    return levels.map((lv, idx) => ({
      id: `noise_${idx}`,
      label: lv.label,
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: 'lidar_imu_fusion',
      lidarConfig: { ...batchLidar, rangeNoiseStd: lv.r, dopplerNoiseStd: lv.v, dopplerBiasMps: lv.bias },
      imuConfig,
      egoConfig,
      slamParams,
      alignmentMode,
    }));
  }

  if (templateId === 'dynamic_environment') {
    const dynEgo = createDefaultEgoConfig('large_city');
    const algos: SlamAlgorithmId[] = ['p2pl_icp', 'geom_doppler_joint', 'doppler_dynamic_reject', 'lidar_imu_fusion'];
    return algos.map((id) => ({
      id: `dyn_${id}`,
      label: `${createSlamAlgorithm(id).shortName} (高动态都市)`,
      scenePreset: 'large_city',
      seed,
      totalFrames: frames,
      algorithmId: id,
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig: dynEgo,
      slamParams,
      alignmentMode,
      extraDynamicVehicles: 5,
    }));
  }

  if (templateId === 'long_drift_loop') {
    const loopEgo = createDefaultEgoConfig('underground_indoor');
    loopEgo.targetSpeed = 6.5;
    const longFrames = Math.max(frames, 110);
    const algos: SlamAlgorithmId[] = ['p2pl_icp', 'lidar_imu_fusion', 'submap_loop_pgo'];
    return algos.map((id) => ({
      id: `loop_${id}`,
      label: `${createSlamAlgorithm(id).shortName} (地库闭环)`,
      scenePreset: 'underground_indoor',
      seed,
      totalFrames: longFrames,
      algorithmId: id,
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig: loopEgo,
      slamParams: { ...createDefaultSlamParams(), loopMinFrameGap: 30, loopClosureRadius: 7.0 },
      alignmentMode,
    }));
  }

  // ablation_study (all share identical locked observation sequence!)
  return [
    {
      id: 'abl_base_icp',
      label: 'A0: 纯几何 P2Pl-ICP (无 Doppler/IMU)',
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: 'p2pl_icp',
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig,
      slamParams: { ...slamParams, enableDeskew: false },
      alignmentMode,
    },
    {
      id: 'abl_no_deskew',
      label: 'A1: +Doppler 联合 (关闭去畸变)',
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: 'geom_doppler_joint',
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig,
      slamParams: { ...slamParams, enableDeskew: false },
      alignmentMode,
    },
    {
      id: 'abl_with_deskew',
      label: 'A2: +Doppler +去畸变 +动态剔除',
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: 'doppler_dynamic_reject',
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig,
      slamParams: { ...slamParams, enableDeskew: true },
      alignmentMode,
    },
    {
      id: 'abl_full_lio',
      label: 'A3: 完整 Reference Doppler–IMU (+IMU 融合)',
      scenePreset: currentScene,
      seed,
      totalFrames: frames,
      algorithmId: 'lidar_imu_fusion',
      lidarConfig: batchLidar,
      imuConfig,
      egoConfig,
      slamParams: { ...slamParams, enableDeskew: true },
      alignmentMode,
    },
  ];
}
