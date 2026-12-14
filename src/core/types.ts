/**
 * Core domain types for FMCW LiDAR Digital Twin & SLAM Research Studio.
 * Enforces strict separation between Ground Truth physical world state and
 * noisy Sensor Observations so SLAM algorithms NEVER leak ground truth.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** 6-DOF rigid body pose in ROS REP-103 metric world frame (+X fwd/east, +Y left/north, +Z up). */
export interface Pose6D {
  position: Vec3;
  quaternion: Quat;
}

export interface Twist6D {
  linear: Vec3;
  angular: Vec3;
}

/** Authored mesh sites and kilometer-scale procedural environments. */
export type ScenePresetId =
  | 'bistro_exterior'
  | 'garage_p02'
  | 'warehouse_w01'
  | 'freight_c03'
  | 'gallery_t04'
  | 'alpine_pass'
  | 'ridge_loop'
  | 'urbanTraffic'
  | 'urban_xl'
  | 'garage_xl'
  | 'warehouse_xl'
  | 'port_xl'
  | 'tunnel_xl'
  | 'large_city'
  | 'mountain_terrain'
  | 'highway'
  | 'tunnel'
  | 'industrial_port'
  | 'forest'
  | 'airport_open'
  | 'underground_indoor'
  | 'uav_airspace';

/** 5 scientific experiment modes */
export type ExperimentMode =
  | 'real_replay'        // Mode A
  | 'real_perturbation'  // Mode B
  | 'reconstruct_rescan' // Mode C
  | 'mixed_reality'      // Mode D
  | 'synthetic_sim';     // Mode E

export type ObjectKind =
  | 'building'
  | 'wall'
  | 'pillar'
  | 'ground'
  | 'arch_segment'
  | 'tree'
  | 'vehicle'
  | 'pedestrian'
  | 'drone'
  | 'barrier'
  | 'container'
  | 'rock'
  | 'tower'
  | 'sign_gantry'
  | 'custom_mesh';

export type MotionPattern =
  | 'timed_track'
  | 'urban_route'
  | 'static'
  | 'constant_velocity'
  | 'ping_pong'
  | 'circular_orbit'
  | 'waypoints'
  | 'bezier_path';

export interface ColliderPrimitive {
  kind: 'obb' | 'cylinder' | 'sphere' | 'plane';
  offset: Vec3;
  size: Vec3; // OBB: half-extents; Cylinder: x=r, z=halfH; Sphere: x=r
  reflectivity: number;
}

/** Detailed architectural sub-part so buildings/structures produce true geometric LiDAR returns (mullions, columns, steps, parapets, guardrails) */
export interface DetailedGeometryPart {
  kind: 'box' | 'cylinder';
  offset: Vec3;
  size: Vec3; // full dims for box (lx, ly, lz); cylinder: x=radius, z=height
  color?: string;
  roughness?: number;
  metalness?: number;
}

export type AssetPresetId =
  | 'glass_skyscraper'
  | 'office_tower'
  | 'residential_brick'
  | 'industrial_hall'
  | 'sedan'
  | 'suv'
  | 'truck'
  | 'ego_av'
  | 'overpass_bridge'
  | 'hollow_tunnel'
  | 'enterable_garage'
  | 'streetlight'
  | 'traffic_light'
  | 'oak_tree'
  | 'pine_tree';

export type VisualQualityTier = 'low' | 'medium' | 'high' | 'ultra';

export type LidarMaterialClass =
  | 'asphalt'
  | 'concrete'
  | 'brick'
  | 'glass'
  | 'painted_metal'
  | 'vegetation'
  | 'retro_sign'
  | 'human_clothing';

export interface SpawnPointPreset {
  id: string;
  labelEn: string;
  labelZh: string;
  position: Vec3;
  yawRad: number;
  recommendedCarrier?: CarrierType;
}

export interface TriMeshData {
  vertices: Float32Array;
  indices: Uint32Array;
  reflectivity: number;
  materialTag?: string;
}

export interface SceneObject {
  id: string;
  name: string;
  kind: ObjectKind;
  layer?: string;
  isDynamic: boolean;
  /** Chunk tag if procedurally streamed; undefined for user-edited/persistent objects */
  chunkKey?: string;
  position: Vec3;
  rotationEuler: Vec3; // roll (X), pitch (Y), yaw (Z) [rad]
  dimensions: Vec3;    // length X, width Y, height Z [m]
  scale?: Vec3;
  color: string;
  reflectivity: number;
  motionPattern: MotionPattern;
  timedTrack?: import('./timedTrack').Track;
  urbanRoute?: import('./urbanTraffic').UrbanRoute;
  velocity: Vec3;
  acceleration?: Vec3;
  angularVelocity: Vec3;
  patrolRange?: number;
  waypoints?: Vec3[];
  /** High-detail procedural PBR asset preset */
  assetPreset?: AssetPresetId;
  /** Custom imported GLTF/OBJ mesh identifier (rendered via imported mesh cache) */
  importedAssetId?: string;
  /** Synchronized triangle-mesh soup shared by Rapier3D physics & three-mesh-bvh LiDAR */
  triMeshData?: TriMeshData;
  /** Rigid-body mass for dynamic actors [kg] */
  massKg?: number;
  /** Exact analytical ray-intersection colliders in object local frame */
  colliders: ColliderPrimitive[];
  /** Optional extra visual/geometric detail parts */
  detailParts?: DetailedGeometryPart[];
}

export interface ObjectStateAtTime {
  id: string;
  isDynamic: boolean;
  pose: Pose6D;
  linearVelocityWorld: Vec3;
  angularVelocityWorld: Vec3;
  colliders: ColliderPrimitive[];
  /** Optional asset preset or mesh key for three-mesh-bvh triangle raycasting */
  meshCacheKey?: string;
  assetPreset?: AssetPresetId;
  dimensions?: Vec3;
  triMeshData?: TriMeshData;
}

export interface WorldDimensionsConfig {
  widthM: number;   // X extent in meters (e.g. 5000, 10000, 15000)
  lengthM: number;  // Y extent in meters
  chunkSizeM: number; // Spatial streaming chunk size (default 120m)
  terrainAmplitudeM: number;
  densityScale: number; // [0.4, 2.0]
}

export type CarrierType = 'vehicle' | 'mobile_robot' | 'handheld' | 'uav' | 'quadruped' | 'backpack' | 'custom';

export type TrajectoryMode =
  | 'auto_path'
  | 'closed_loop'
  | 'manual_drive'
  | 'custom_waypoints'
  | 'pure_rotation'
  | 'stop_and_go'
  | 'round_trip'
  | 'imported_trajectory';

export interface SensorMountConfig {
  /** Sensor optical center offset in carrier body frame [m] (lever arm) */
  leverArm: Vec3;
  /** Sensor mounting attitude relative to carrier body frame [deg] */
  mountEulerDeg: Vec3;
  /** Uncalibrated mounting perturbation error [deg] */
  mountErrorDeg: Vec3;
  /** High-frequency dynamic vibration amplitude [m] and frequency [Hz] */
  vibrationAmpM: number;
  vibrationFreqHz: number;
}

export interface EgoMotionConfig {
  carrierType: CarrierType;
  mode: TrajectoryMode;
  targetSpeed: number;
  enable6DofPitchRoll: boolean;
  customWaypoints: Vec3[];
  loopClosed: boolean;
  mount: SensorMountConfig;
  /** Optional imported TUM trajectory poses for replay/following */
  importedTrajectory?: { timestamp: number; pose: Pose6D }[];
}

export type ScanPattern = 'mechanical_360' | 'solid_state_fov' | 'oscillating_non_repetitive';

/** 11 physically distinct LiDAR scanning mechanisms */
export type ScanMechanismId =
  | 'mechanical_spinning'
  | 'raster'
  | 'bidirectional_raster'
  | 'mems_lissajous'
  | 'risley_prism'
  | 'oscillating_mirror'
  | 'rotating_polygon'
  | 'conical_palmer'
  | 'flash_array'
  | 'adaptive_roi'
  | 'custom_schedule';

/** 14 built-in LiDAR presets (commercial-inspired presets explicitly labeled Approximate Model) */
export type LidarPresetId =
  | 'mech_360_16'
  | 'mech_360_32'
  | 'mech_360_64'
  | 'mech_360_128'
  | 'ouster_style'
  | 'hesai_style'
  | 'livox_avia_style'
  | 'livox_mid360_style'
  | 'aeva_fmcw_style'
  | 'solid_state_fmcw'
  | 'long_range_fmcw'
  | 'uav_mapping'
  | 'indoor_robot'
  | 'custom';

export type LidarModality = 'fmcw' | 'tof';
export type FiringOrder = 'sequential' | 'simultaneous' | 'interleaved' | 'dual_block';
export type MultiReturnMode = 'strongest' | 'last' | 'dual';
export type DopplerSignConvention = 'approaching_negative' | 'approaching_positive';

export interface CustomScanSample {
  azimuthDeg: number;
  elevationDeg: number;
  timeOffsetFrac: number; // [0, 1] fraction of scan period
  channel?: number;
}

export interface ScanRaySpec {
  azimuthRad: number;
  elevationRad: number;
  timeOffsetSec: number;
  channel: number;
  /** Beam divergence weighting / FOV edge attenuation [0..1] */
  fovAttenuation: number;
}

export interface ScanBudgetReport {
  frameRateHz: number;
  pointsPerFrame: number;
  pointsPerSecond: number;
  realtimeBudgetMaxPtsPerSec: number;
  exceedsRealtimeBudget: boolean;
  warningMessage: string | null;
}

export interface FmcwSignalConfig {
  enabled: boolean;
  wavelengthNm: number;       // e.g. 1550 nm
  chirpBandwidthGHz: number;  // e.g. 1.5 GHz
  chirpDurationUs: number;    // e.g. 20 us
  adcSampleRateMHz: number;   // e.g. 50 MHz
  fftSize: number;            // power of 2, e.g. 256 or 512
  snrDb: number;              // baseband echo SNR [dB]
}

export interface FmcwLidarConfig {
  enabled: boolean;
  enableSecondaryTofLidar: boolean; // Optional ToF LiDAR without Doppler
  /** Active preset identifier (optional for backward compatibility) */
  presetId?: LidarPresetId;
  /** Physical sensing modality: 'fmcw' measures Doppler, 'tof' outputs NO Doppler */
  modality?: LidarModality;
  /** Physical scanning mechanism (11 supported mechanisms) */
  scanMechanism?: ScanMechanismId;
  scanRateHz: number;
  rings: number;
  azimuthSamples: number;
  horizontalFovDeg: number;
  verticalFovMinDeg: number;
  verticalFovMaxDeg: number;
  /** Optional non-uniform elevation angle table [deg] overriding uniform spacing */
  nonUniformElevationsDeg?: number[];
  /** Firing order & inter-channel microsecond offset */
  firingOrder?: FiringOrder;
  interChannelOffsetUs?: number;
  /** Laser beam divergence [mrad] and multi-return strategy */
  beamDivergenceMrad?: number;
  multiReturnMode?: MultiReturnMode;
  /** Range & velocity quantization step [m], [m/s] (0 = continuous float) */
  rangeQuantizationM?: number;
  velocityQuantizationMps?: number;
  /** FOV edge roll-off factor [0..1] */
  fovEdgeRolloff?: number;
  /** Non-repetitive / phase offset parameters */
  phaseOffsetRad?: number;
  /** Adaptive ROI center [deg] and boost factor (for adaptive_roi mechanism) */
  roiCenterAzDeg?: number;
  roiCenterElDeg?: number;
  roiHalfWidthDeg?: number;
  roiBoostFactor?: number;
  /** Custom angle-time samples (for custom_schedule mechanism) */
  customSchedule?: CustomScanSample[];
  minRange: number;
  maxRange: number;
  scanPattern: ScanPattern;
  rangeNoiseStd: number;            // base range std [m]
  rangeNoisePerMeter: number;       // distance-dependent range noise [m/m]
  angleNoiseDeg: number;            // beam angular jitter [deg]
  dopplerNoiseStd: number;          // radial velocity white noise [m/s]
  dopplerBiasMps: number;           // systematic Doppler velocity bias [m/s]
  maxUnambiguousVelMps: number;     // 0 = disabled; >0 folds velocity modulo [-vmax, vmax]
  dopplerSignConvention: DopplerSignConvention;
  incidenceAngleDropoutDeg: number; // grazing angle threshold [deg]
  outlierRate: number;
  dropoutRate: number;
  enablePerPointTimestamp: boolean;
  enableMotionDistortion: boolean;
  /** Signal-level single/selected-echo FMCW baseband model */
  signalModelSpec?: FmcwSignalConfig;
}

export interface ImuConfig {
  enabled: boolean;
  enableSecondaryImu: boolean;
  rateHz: number;
  accelNoiseStd: number;
  gyroNoiseStd: number;
  accelBiasInit: Vec3;
  gyroBiasInit: Vec3;
  accelBiasWalkStd: number;
  gyroBiasWalkStd: number;
  accelScaleErrorPpm: number; // e.g. 500 ppm
  gyroScaleErrorPpm: number;  // e.g. 300 ppm
  extrinsicTranslation: Vec3;
  extrinsicRotationDeg: Vec3;
  timeOffsetSec: number;
}

export interface SensorCalibration {
  extrinsicLidarInImu: Pose6D;
  nominalTimeOffsetSec: number;
  scanPeriodSec: number;
  gravity: number;
  dopplerSignConvention: DopplerSignConvention;
}

/** Pure sensor measurement point passed to SLAM algorithms (zero ground-truth fields!) */
export interface LidarPoint {
  x: number;
  y: number;
  z: number;
  /** Optional motion-compensated coordinate when deskewed */
  xComp?: number;
  yComp?: number;
  zComp?: number;
  range: number;
  intensity: number;
  doppler: number;
  timestamp: number;
  /** Integer nanosecond timestamp string to prevent IEEE-754 precision loss */
  timestampNs?: string;
  timeOffset: number;
  ring: number;
  rangeStd?: number;
  dopplerStd?: number;
  sensorId?: 'fmcw_main' | 'tof_aux';
}

/** Ground-truth label metadata strictly for independent evaluation & visualization ONLY */
export interface LidarPointTruth {
  objectId: string;
  isDynamic: boolean;
  trueRange: number;
  trueDoppler: number;
  isOutlier: boolean;
  sourceRegion?: 'synthetic' | 'observed' | 'inferred' | 'completed';
}

export interface ImuSample {
  timestamp: number;
  timestampNs?: string;
  accel: Vec3;
  gyro: Vec3;
  sensorId?: 'imu_main' | 'imu_aux';
}

export interface GroundTruthState {
  /** Recorded actor states at the scan timestamp, never passed to estimators. */
  dynamicObjectsSnapshot?: Pick<ObjectStateAtTime,'id'|'pose'|'linearVelocityWorld'|'angularVelocityWorld'>[];
  frameIndex: number;
  timestamp: number;
  pose: Pose6D;           // World-frame LiDAR optical center pose T_WL
  carrierPose?: Pose6D;   // Carrier body center pose T_WB
  velocityWorld: Vec3;    // Optical center world linear velocity (includes lever arm omega x r!)
  velocityBody: Vec3;
  angularVelocityBody: Vec3;
  accelBody: Vec3;
  trueImuAccelBias: Vec3;
  trueImuGyroBias: Vec3;
}

export type SlamAlgorithmId =
  | 'p2p_icp'
  | 'p2pl_icp'
  | 'doppler_ego'
  | 'geom_doppler_joint'
  | 'doppler_dynamic_reject'
  | 'lidar_imu_fusion'
  | 'submap_loop_pgo';

export type AlgorithmRuntimeKind =
  | 'builtin_ts'
  | 'python_local'
  | 'cpp_local'
  | 'ros_docker'
  | 'wasm_reserved';

export interface AlgorithmCapabilities {
  usesDoppler: boolean;
  usesImu: boolean;
  outputsMap: boolean;
  outputsVelocity: boolean;
  outputsDynamicMask: boolean;
  supportsLoopClosure: boolean;
}

export interface AlgorithmPluginEntry {
  id: string;
  builtinId?: SlamAlgorithmId;
  name: string;
  shortName: string;
  version: string;
  runtime: AlgorithmRuntimeKind;
  description: string;
  command?: string;
  workingDir?: string;
  outputDir?: string;
  capabilities: AlgorithmCapabilities;
  status: 'ready' | 'requires_bridge' | 'requires_offline' | 'unimplemented';
  customParamsJson?: string;
}

export interface SlamAlgorithmParams {
  maxIterations: number;
  maxCorrespondenceDist: number;
  voxelSize: number;
  dopplerWeight: number;
  huberDeltaGeom: number;
  huberDeltaDoppler: number;
  dynamicThreshold: number;
  enableDeskew: boolean;
  imuPriorWeight: number;
  submapKeyframes: number;
  loopClosureRadius: number;
  loopMinFrameGap: number;
}

export interface SlamInput {
  frameIndex: number;
  timestamp: number;
  timestampNs?: string;
  dt: number;
  scan: LidarPoint[];
  imuSamples: ImuSample[];
  calibration: SensorCalibration;
}

export interface LoopClosureEvent {
  fromFrame: number;
  toFrame: number;
  fitnessError: number;
  inlierRatio: number;
}

export interface SlamOutput {
  frameIndex: number;
  timestamp: number;
  pose: Pose6D;
  velocityBody: Vec3;
  velocityWorld: Vec3;
  pointResiduals: Float32Array;
  dynamicMask: Uint8Array;
  eigenvalues: [number, number, number, number, number, number];
  minEigenvalue: number;
  conditionNumber: number;
  degeneracyRatio: number;
  isDegenerate: boolean;
  iterations: number;
  converged: boolean;
  inlierCount: number;
  dynamicRejectedCount: number;
  meanDopplerResidual: number;
  runtimeMs: number;
  loopClosure?: LoopClosureEvent;
  correctedTrajectory?: Pose6D[];
  mapPointsWorld?: Float32Array;
}

export interface SlamAlgorithm {
  readonly id: SlamAlgorithmId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly status: 'implemented' | 'experimental';
  readonly capabilities?: AlgorithmCapabilities;
  initialize?(calibration: SensorCalibration, params: SlamAlgorithmParams): void;
  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void;
  processFrame(input: SlamInput): SlamOutput;
  finish?(): void;
}

export type TrajectoryAlignmentMode = 'none' | 'se3_umeyama' | 'origin_align';
export type GroundTruthQuality = 'exact_gt' | 'reference_traj' | 'no_gt';

export interface FrameEvaluation {
  frameIndex: number;
  timestamp: number;
  gtAvailable: boolean;
  atePositionError: number;      // 3D Euclidean error [m]
  ateHorizontalError: number;    // 2D XY horizontal error [m]
  ateRotationErrorDeg: number;
  rpeTransError: number;
  rpeRotErrorDeg: number;
  velocityError: number;
  angularVelocityErrorDeg: number;
  /** Legacy numeric field above is 0 when unavailable; use this nullable vector error for research. */
  angularVelocityVectorErrorDegPerSec?: number | null;
  velocityGtAvailable?: boolean;
  /** Preserve directions so a later SE(3) alignment also rotates estimated velocities. */
  velocityPairWorld?: { truth: Vec3; estimate: Vec3 };
  headingDriftDeg: number;
  meanDopplerResidual: number;
  minEigenvalue: number;
  conditionNumber: number;
  dynamicPrecision: number;
  dynamicRecall: number;
  /** Motion labels only (isDynamic); injected outliers are recorded separately. */
  dynamicConfusion?: { tp: number; fp: number; fn: number; tn: number };
  outlierTruthCount?: number;
  rejectedOutlierCount?: number;
  dynamicEvaluationAvailable?: boolean;
  runtimeMs: number;
  memoryMb: number | null;
}

export interface SequenceMetricsSummary {
  algorithmId: string;
  algorithmName: string;
  gtQuality: GroundTruthQuality;
  alignmentMode: TrajectoryAlignmentMode;
  dataHash: string;
  frameCount: number;
  ateRmse: number | null;
  ateHorizontalRmse: number | null;
  ateMean: number | null;
  ateMax: number | null;
  ateRotRmseDeg: number | null;
  rpeTransRmse: number | null;
  rpeRotRmseDeg: number | null;
  rpe10mTransRmse: number | null;
  rpe50mTransRmse: number | null;
  rpe10mRotRmseDeg?: number | null;
  rpe50mRotRmseDeg?: number | null;
  rpe10mPairs?: number;
  rpe50mPairs?: number;
  endpointDriftM: number | null;
  endpointDriftPct: number | null;
  velocityRmse: number | null;
  angularVelocityVectorRmseDegPerSec?: number | null;
  finalHeadingDriftDeg: number | null;
  meanDopplerResidual: number;
  dopplerHistogramBins: number[]; // 12 bins of residual magnitude across [0, 3] m/s
  mapGeomErrorM: number | null;
  minEigenvalueMean: number;
  conditionNumberMean: number;
  degenerateFrameRatio: number;
  dynamicPrecisionMean: number | null;
  dynamicRecallMean: number | null;
  dynamicF1: number | null;
  /** The legacy *Mean names now contain micro-averages from summed confusion counts. */
  dynamicConfusion?: { tp: number; fp: number; fn: number; tn: number };
  dynamicEvaluatedFrames?: number;
  dynamicEvaluatedPoints?: number;
  dynamicMetricDefinition?: string;
  outlierTruthCount?: number;
  rejectedOutlierCount?: number;
  outlierRejectionRecall?: number | null;
  meanRuntimeMs: number;
  peakMemoryMb: number | null;
  gpuVramMb: number | null; // null in browser unless local bridge reports it
  totalDistanceM: number;
  loopClosuresCount: number;
}

export interface RecordedFrame {
  frameIndex: number;
  timestamp: number;
  truth: GroundTruthState;
  scan: LidarPoint[];
  scanClean?: LidarPoint[];
  scanTruth: LidarPointTruth[];
  imuSamples: ImuSample[];
  slamOutput: SlamOutput;
  evaluation: FrameEvaluation;
  dynamicObjectsSnapshot: ObjectStateAtTime[];
  gtQuality?: GroundTruthQuality;
}

export type PointColorMode = 'height' | 'range' | 'intensity' | 'doppler' | 'time' | 'residual';
export type CameraMode = 'god' | 'first_person' | 'third_person' | 'lidar_view' | 'free_fly' | 'top_down';
export type SceneDisplayMode = 'solid' | 'translucent' | 'wireframe' | 'hidden';

export type TimeOfDayPreset = 'day' | 'dusk' | 'night';
export type WeatherPreset = 'clear' | 'overcast' | 'rain' | 'fog';

export interface WorldEnvironmentConfig {
  timeOfDay: TimeOfDayPreset;
  weather: WeatherPreset;
}

export type UavCollisionMode = 'stop' | 'bounce' | 'crash_fall' | 'abort_experiment';

export type WorldBackendId =
  | 'local_three_rapier'
  | 'custom_mesh_world'
  | 'surfel_world'
  | 'carla_bridge'
  | 'isaac_sim_bridge';

export interface DrivingInputState {
  throttle: number;  // [0, 1]
  brake: number;     // [0, 1]
  reverse: number;   // [0, 1]
  steer: number;     // [-1, 1] (+1 left, -1 right in ROS Z-up)
  handbrake: boolean;
  ascend: number;    // [0, 1] UAV E
  descend: number;   // [0, 1] UAV Q
}

export interface PhysicsCollisionEvent {
  id: number;
  timestamp: number;
  bodyA: string;
  bodyB: string;
  contactPoint: Vec3;
  normal: Vec3;
  impulse: number;
  penetrationDepth: number;
}

export interface PhysicsColliderDebugItem {
  id: string;
  kind: 'static' | 'dynamic' | 'ego';
  position: Vec3;
  quaternion: Quat;
  halfExtents: Vec3;
  isTrimesh?: boolean;
  triMeshData?: TriMeshData;
}

export interface PhysicsTelemetry {
  initialized: boolean;
  stepHz: number;
  stepTimeMs: number;
  activeStaticBodies: number;
  activeDynamicBodies: number;
  loadedChunks: number;
  collisionCount: number;
  maxPenetrationM: number;
  lastCollision: PhysicsCollisionEvent | null;
  recentCollisions: PhysicsCollisionEvent[];
  grounded: boolean;
  speedMps: number;
  steeringAngleRad: number;
  uavCrashed: boolean;
  uavAborted: boolean;
  contactPoints: Vec3[];
}

export interface ViewportLayers {
  sceneMode: SceneDisplayMode;
  showLiveScan: boolean;
  showAccumulatedMap: boolean;
  showReconstructedSurfels: boolean;
  showScanRays: boolean;
  showDopplerField: boolean;
  showDynamicVectors: boolean;
  showGtTrajectory: boolean;
  showEstTrajectory: boolean;
  showSensorFrustum: boolean;
  showPhysicsColliders: boolean;
  showContactPoints: boolean;
  multiViewportMode: 'single' | 'triple_split';
  pointSize: number;
  colorMode: PointColorMode;
  cameraMode: CameraMode;
  qualityTier?: VisualQualityTier;
}

/** Real Dataset Management & Mode A/B/C/D structures */
export interface DatasetFieldIntegrity {
  hasXyz: boolean;
  hasIntensity: boolean;
  hasDoppler: boolean;
  hasPerPointTimestamp: boolean;
  hasRing: boolean;
  hasImu: boolean;
  hasGroundTruth: boolean;
  gtQuality: GroundTruthQuality;
  dopplerSignHint: string;
  warnings: string[];
}

export interface DatasetSequenceFrame {
  frameIndex: number;
  timestamp: number;
  points: LidarPoint[];
  imuSamples: ImuSample[];
  referencePose?: Pose6D;
  referenceVelocityWorld?: Vec3;
  estimatedPose?: Pose6D;
  groundTruthState?: GroundTruthState;
  truthLabels?: LidarPointTruth[];
  gtQuality?: GroundTruthQuality;
  timestampNs?: string;
}

export interface ManagedDataset {
  id: string;
  name: string;
  sourceFormat: 'pcd' | 'ply' | 'csv' | 'bin' | 'tum' | 'boreas_rt_sample' | 'fmcw_lio_sample' | 'recorded_drive' | 'fmcw4d' | 'fmcwbin';
  createdAt: string;
  readOnly: boolean;
  dataHash: string;
  frameCount: number;
  totalPoints: number;
  durationSec: number;
  integrity: DatasetFieldIntegrity;
  frames: DatasetSequenceFrame[];
  /** Optional accumulated map cloud (for Mode C reconstruction) */
  accumulatedPointsWorld?: Float32Array;
  calibration?: Partial<SensorCalibration>;
  provenance?: 'synthetic' | 'imported' | 'recorded_simulation' | 'derived';
  recordingConfig?: {
    timedActors?: Pick<SceneObject, 'id' | 'name' | 'kind' | 'timedTrack'>[];
    scenePreset?: ScenePresetId;
    seed?: number;
    lidarConfig?: FmcwLidarConfig;
    imuConfig?: ImuConfig;
    egoConfig?: EgoMotionConfig;
  };
}

/** Mode B Perturbation Configuration */
export interface PerturbationConfig {
  versionTag: string;
  seed: number;
  addRangeNoiseStd: number;
  addDopplerNoiseStd: number;
  addDopplerBiasMps: number;
  addTimeOffsetSec: number;
  extraDropoutRate: number;
  extraOutlierRate: number;
  addImuAccelBias: number;
  addImuGyroBias: number;
  blackoutStartFrame: number;
  blackoutEndFrame: number;
}

/** Mode C/D Reconstructed Surfel Representation */
export interface ReconstructedSurfel {
  center: Vec3;
  normal: Vec3;
  radius: number;
  reflectivity: number;
  pointCount: number;
  regionType: 'observed' | 'inferred' | 'completed';
}

export interface ReconstructedWorldSummary {
  datasetId: string;
  datasetName: string;
  voxelSizeM: number;
  totalSurfels: number;
  observedCount: number;
  inferredCount: number;
  completedCount: number;
  boundsMin: Vec3;
  boundsMax: Vec3;
  surfels: ReconstructedSurfel[];
}

export type BatchExperimentTemplateId =
  | 'multi_algo_compare'
  | 'noise_sensitivity'
  | 'geometric_degeneracy'
  | 'dynamic_environment'
  | 'long_drift_loop'
  | 'ablation_study';

export interface BatchRunSpec {
  id: string;
  label: string;
  scenePreset: ScenePresetId;
  seed: number;
  totalFrames: number;
  algorithmId: SlamAlgorithmId;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  slamParams: SlamAlgorithmParams;
  worldDims?: Partial<WorldDimensionsConfig>;
  alignmentMode?: TrajectoryAlignmentMode;
  extraDynamicVehicles?: number;
}

export interface BatchRunResult {
  specId: string;
  label: string;
  algorithmId: SlamAlgorithmId;
  status: 'completed' | 'failed' | 'timeout';
  errorMessage?: string;
  dataHash: string;
  summary: SequenceMetricsSummary;
  evaluations: FrameEvaluation[];
  gtPositions: Vec3[];
  estPositions: Vec3[];
}

export interface ConsoleLogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'metric' | 'loop' | 'error';
  message: string;
}
