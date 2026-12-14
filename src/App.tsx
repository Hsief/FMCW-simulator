import { SceneLibrary } from './components/SceneLibrary';
import type { ProjectSnapshotFile } from './core/export';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { StudioTools, ResizeGrip } from './components/StudioTools';
import { scanSubsteps } from './core/carrierDynamics';
import {
  BookOpen,
  Car,
  Columns2,
  Cpu,
  Circle,
  Database,
  FlaskConical,
  Gamepad2,
  HardDriveDownload,
  Languages,
  Layers3,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Share2,
  StepForward,
  Square,
} from 'lucide-react';
import { AlgorithmHubView } from './components/AlgorithmHubView';
import { AuxPointCloudViewport } from './components/AuxPointCloudViewport';
import { BatchExperimentView } from './components/BatchExperimentView';
import { BottomTelemetryDock } from './components/BottomTelemetryDock';
import { DatasetCenterView } from './components/DatasetCenterView';
import { DocsView } from './components/DocsView';
import { DrivingHudOverlay } from './components/DrivingHudOverlay';
import { DualLidarComparePanel } from './components/DualLidarComparePanel';
import { ExportAndAdapterView } from './components/ExportAndAdapterView';
import { LeftConfigPanel } from './components/LeftConfigPanel';
import { PlayModeHud } from './components/PlayModeHud';
import { RightSlamPanel } from './components/RightSlamPanel';
import { SensorDesignerView } from './components/SensorDesignerView';
import { Viewport3D } from './components/Viewport3D';
import { MotionCapturePanel } from './components/MotionCapturePanel';
import { buildMotionComparison, type MotionComparisonBundle } from './core/motionComparison';
import {
  checkAlgorithmDatasetCompatibility,
  DEFAULT_ALGORITHM_PLUGINS,
  getBuiltinPluginById,
} from './core/algorithmRegistry';
import { globalAssetManager, type LoadedAssetStats } from './core/assetManager';
import { builtInAssetId, isModeledSite, isPackagedSite, loadModeledSite } from './core/modeledSites';
import { CARRIER_PRESETS, spawnHeight, switchCarrier } from './core/carriers';
import { LocalBridgeClient, type BridgeConnectionState } from './core/bridgeClient';
import { associateExternalTrajectory, type ExternalDatasetRun, type ExternalTrajectoryPoint } from './core/externalAlgorithm';
import {
  CHALLENGE_DEFINITIONS,
  createChallengeState,
  stepChallengeState,
  type ChallengeId,
  type ChallengeRuntimeState,
} from './core/challenges';
import { replayReference, makeZeroTruth } from './core/replayReference';
import { inspectDatasetIntegrity } from './core/dataset';
import {
  appendRecordingFrames, beginRecording, deleteDataset, finalizeRecording,
  loadPersistedDataset, loadPersistedDatasets, persistDataset,
  type StoredDatasetMetadata,
} from './core/datasetStorage';
import { computeDatasetSha256, createRecordedDataset, downloadDatasetArchive } from './core/sequenceArchive';
import { evaluateFrame, summarizeSequence } from './core/evaluation';
import {
  buildShareableProjectUrl,
  decodeShareableProjectHash,
  exportAccumulatedMapToPcd,
  exportImuToCsv,
  exportProjectSnapshotJson,
  exportScanToCsv,
  exportScanToPcd,
  exportTrajectoryToTum,
  parseProjectSnapshotJson,
  triggerTextDownload,
} from './core/export';
import { eulerZYXFromQuat, quatIdentity, quatRotateVec, SeededRandom } from './core/math';
import { MeshBvhRegistry } from './core/meshBvh';
import {
  probeWebGpuComputeSupport,
  readJsHeapMb,
  ScanAnalyticsWorkerClient,
  type RuntimePerformanceSnapshot,
  type WebGpuBackendCapability,
} from './core/performance';
import { stepDriveWindow } from './core/driveView';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './core/physics';
import { buildRouteTemplates, computeRouteAutopilotInput } from './core/routePlanner';
import { applyLidarPreset } from './core/scanEngine';
import {
  buildDynamicActorsForPreset,
  createDefaultEgoConfig,
  createDefaultImuConfig,
  createDefaultLidarConfig,
  createDefaultSlamParams,
  EgoTrajectoryController,
  evaluateObjectStateAtTime,
  nextObjectId,
  rebuildCollidersForObject,
} from './core/scenes';
import { ImuSimulator, simulateFmcwScan } from './core/sensor';
import { createSlamAlgorithm } from './core/slam/algorithms';
import type {
  AlgorithmPluginEntry,
  CameraMode,
  CarrierType,
  ConsoleLogEntry,
  DatasetSequenceFrame,
  DrivingInputState,
  EgoMotionConfig,
  ExperimentMode,
  FmcwLidarConfig,
  GroundTruthQuality,
  GroundTruthState,
  ImuConfig,
  LidarPoint,
  LidarPresetId,
  ManagedDataset,
  PhysicsColliderDebugItem,
  PhysicsTelemetry,
  Pose6D,
  ReconstructedWorldSummary,
  RecordedFrame,
  SceneObject,
  ScenePresetId,
  SlamAlgorithm,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  SpawnPointPreset,
  TimeOfDayPreset,
  UavCollisionMode,
  Vec3,
  ViewportLayers,
  WorldBackendId,
  WorldDimensionsConfig,
  WorldEnvironmentConfig,
} from './core/types';
import { isHillSite, hillRoute, type HillId } from './core/hillSites';
import { isXLSite } from './core/xlSites';
import { evaluateTerrainHeight, SPAWN_POINTS_BY_PRESET, WORLD_PRESET_META, WorldChunkManager } from './core/world';
import { t, type Locale } from './i18n';

type TopViewId = 'workbench' | 'sensors' | 'datasets' | 'algorithms' | 'experiments' | 'export' | 'docs';
type AppMode = 'play' | 'research';

const launchParams = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
const motionCaptureMode = ['1', 'motion'].includes(launchParams.get('capture') ?? '');
const MOTION_TRIAL_THROTTLE = 0.35;
const requestedSite = launchParams.get('scene') as ScenePresetId | null;
const INITIAL_PRESET: ScenePresetId = requestedSite && Object.hasOwn(WORLD_PRESET_META, requestedSite)
  ? requestedSite : 'bistro_exterior';

function hillPin(id: HillId, fraction: number): SpawnPointPreset {
  const route = hillRoute(id);
  const p = route[Math.round(fraction*route.length)%route.length];
  return { id:id+'_'+p.s, position:{x:p.x,y:p.y,z:p.z+.86}, yawRad:Math.atan2(p.ty,p.tx),
    labelZh:'环线位置', labelEn:'Loop station' };
}

function resolveInitialAppMode(): AppMode {
  if (typeof window === 'undefined') return 'play';
  const shared = decodeShareableProjectHash(window.location.hash);
  if (shared?.mode === 'research' || shared?.mode === 'play') return shared.mode;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'research') return 'research';
  return 'play';
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(launchParams.get('lang') === 'en' ? 'en' : 'zh');
  const [appMode, setAppMode] = useState<AppMode>(() => resolveInitialAppMode());
  const [activeView, setActiveView] = useState<TopViewId>('workbench');
  const [experimentMode, setExperimentMode] = useState<ExperimentMode>('synthetic_sim');

  // World & Sensor configurations
  const [sceneName,setSceneName] = useState('');
  const [scenePreset, setScenePreset] = useState<ScenePresetId>(INITIAL_PRESET);
  const [worldDims, setWorldDims] = useState<WorldDimensionsConfig>({ ...WORLD_PRESET_META[INITIAL_PRESET].defaultDims });
  const [seed, setSeed] = useState<number>(2026);
  const [customObjects, setCustomObjects] = useState<SceneObject[]>(() =>
    buildDynamicActorsForPreset(INITIAL_PRESET, WORLD_PRESET_META[INITIAL_PRESET].defaultDims)
  );
  const [loadingPreset, setLoadingPreset] = useState<ScenePresetId>(INITIAL_PRESET);
  const [sceneLoading, setSceneLoading] = useState<string | null>('正在准备场景…');
  const [sceneLoadError, setSceneLoadError] = useState<string | null>(null);
  const sceneRequestRef = useRef(0);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [importedMeshes, setImportedMeshes] = useState<Record<string, THREE.Object3D>>({});

  const [egoConfig, setEgoConfig] = useState<EgoMotionConfig>(() => createDefaultEgoConfig(INITIAL_PRESET));
  const [lidarConfig, setLidarConfig] = useState<FmcwLidarConfig>(() => createDefaultLidarConfig());
  const [imuConfig, setImuConfig] = useState<ImuConfig>(() => createDefaultImuConfig());
  const [algorithmId, setAlgorithmId] = useState<SlamAlgorithmId>('lidar_imu_fusion');
  const [slamParams, setSlamParams] = useState<SlamAlgorithmParams>(() => createDefaultSlamParams());

  // Datasets, Mode C/D Reconstruction, Algorithm Plugins, Local Bridge
  const [datasets, setDatasets] = useState<ManagedDataset[]>([]);
  const [persistedDatasets, setPersistedDatasets] = useState<StoredDatasetMetadata[]>([]);
  const [storageNotice, setStorageNotice] = useState('正在读取本地数据记录…');
  const [lastRecordingDataset, setLastRecordingDataset] = useState<ManagedDataset | null>(null);
  const [recordingSaving, setRecordingSaving] = useState(false);
  const [activeExternalPluginId, setActiveExternalPluginId] = useState<string | null>(null);
  const [externalComparison, setExternalComparison] = useState<{
    name: string; datasetId: string; poses: Pose6D[]; matched: number; unmatched: number;
  } | null>(null);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [reconstructedWorld, setReconstructedWorld] = useState<ReconstructedWorldSummary | null>(null);
  const [algorithmPlugins, setAlgorithmPlugins] = useState<AlgorithmPluginEntry[]>(DEFAULT_ALGORITHM_PLUGINS);
  const [bridgeState, setBridgeState] = useState<BridgeConnectionState>({
    url: 'http://127.0.0.1:8765',
    connected: false,
    checking: false,
    health: null,
    lastError: null,
    lastCheckedAt: null,
  });
  // Ephemeral in-memory bridge bearer token ONLY (never persisted in localStorage)
  const [bridgeToken, setBridgeToken] = useState<string>('');
  const bridgeCheckId = useRef(0);

  // Workbench UI Layout & Viewport Layers
  const [showLeftDock, setShowLeftDock] = useState(() => window.innerWidth >= 1380);
  const [showRightDock, setShowRightDock] = useState(true);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  useEffect(() => {
    const small = window.matchMedia('(max-width:1379px)');
    const adapt = () => setShowLeftDock(!small.matches);
    small.addEventListener('change', adapt);
    return () => small.removeEventListener('change', adapt);
  }, []);

  // PBR Environment, World Backend, Driving Mode & Rapier3D Rigid-Body Physics state
  const [environment, setEnvironment] = useState<WorldEnvironmentConfig>({ timeOfDay: 'day', weather: 'clear' });
  const [worldBackendId, setWorldBackendId] = useState<WorldBackendId>('local_three_rapier');
  const [uavCollisionMode, setUavCollisionMode] = useState<UavCollisionMode>('stop');
  const [drivingMode, setDrivingMode] = useState(false);
  const [physicsTelemetry, setPhysicsTelemetry] = useState<PhysicsTelemetry | null>(null);
  const [physicsDebugColliders, setPhysicsDebugColliders] = useState<PhysicsColliderDebugItem[]>([]);
  const [isRecordingDrive, setIsRecordingDrive] = useState(false);
  const [recordedDriveFramesCount, setRecordedDriveFramesCount] = useState(0);

  const [layers, setLayers] = useState<ViewportLayers>({
    sceneMode: 'solid',
    showLiveScan: true,
    showAccumulatedMap: true,
    showReconstructedSurfels: true,
    showScanRays: false,
    showDopplerField: false,
    showDynamicVectors: true,
    showGtTrajectory: true,
    showEstTrajectory: true,
    showSensorFrustum: true,
    showPhysicsColliders: false,
    showContactPoints: true,
    multiViewportMode: 'single',
    qualityTier: 'high',
    pointSize: 0.36,
    colorMode: 'doppler',
    cameraMode: 'god',
  });

  // Simulation runtime state
  const [isRunning, setIsRunning] = useState(false);
  const [motionComparison, setMotionComparison] = useState<MotionComparisonBundle | null>(null);
  const [motionComparisonIndex, setMotionComparisonIndex] = useState(-1);
  const [motionCaptureBusy, setMotionCaptureBusy] = useState(false);
  const [motionCaptureError, setMotionCaptureError] = useState<string | null>(null);
  const [motionReplayIndex, setMotionReplayIndex] = useState<number | null>(null);
  const [motionReplayActive, setMotionReplayActive] = useState(false);
  const motionDriveRemainingRef = useRef(0);
  const motionEvidenceRef = useRef<RecordedFrame[]>([]);
  useEffect(() => {
    if (!motionReplayActive) return;
    const timer = window.setInterval(() => setMotionReplayIndex(previous => {
      const next = (previous ?? -1) + 1;
      if (next >= motionEvidenceRef.current.length) return 0;
      return next;
    }), 200);
    return () => window.clearInterval(timer);
  }, [motionReplayActive]);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [recordedFrames, setRecordedFrames] = useState<RecordedFrame[]>([]);
  const [viewFrameIndex, setViewFrameIndex] = useState(0);
  const [sampledRaysWorld, setSampledRaysWorld] = useState<Float32Array>(() => new Float32Array(0));
  const [accumulatedMapPoints, setAccumulatedMapPoints] = useState<Float32Array>(() => new Float32Array(0));
  const [streamedStaticObjects, setStreamedStaticObjects] = useState<SceneObject[]>([]);
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([]);

  // Mutable simulation engine refs (never stale inside setInterval/step callbacks)
  const chunkMgrRef = useRef<WorldChunkManager>(new WorldChunkManager(INITIAL_PRESET, 2026, WORLD_PRESET_META[INITIAL_PRESET].defaultDims));
  // Construct the long route spline only once, not on every HUD refresh.
  const [controllerRef] = useState(() => ({
    current: new EgoTrajectoryController(WORLD_PRESET_META[INITIAL_PRESET].defaultWaypoints, true, INITIAL_PRESET, 0)
  }));
  const driveSamplesRef = useRef<GroundTruthState[]>([]);
  const chaseEnabledRef = useRef(false);
  chaseEnabledRef.current = layers.cameraMode === 'third_person';
  const physicsMgrRef = useRef<PhysicsWorldManager | null>(null);
  const imuSimRef = useRef<ImuSimulator>(new ImuSimulator(createDefaultImuConfig()));
  const slamRef = useRef<SlamAlgorithm>(createSlamAlgorithm('lidar_imu_fusion'));
  const rngRef = useRef<SeededRandom>(new SeededRandom(2026));
  const frameCounterRef = useRef<number>(0);
  const prevTruthRef = useRef<GroundTruthState | null>(null);
  const prevEstPoseRef = useRef<Pose6D | null>(null);
  const logIdRef = useRef<number>(1);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const drivingModeRef = useRef<boolean>(false);
  const isRecordingDriveRef = useRef<boolean>(false);
  const recordedDriveBufferRef = useRef<DatasetSequenceFrame[]>([]);
  const recordingTemplateRef = useRef<ManagedDataset | null>(null);
  const recordingPersistentRef = useRef(false);
  const recordingCommittedFramesRef = useRef(0);
  const recordingTransitionRef = useRef(false);
  const lastStaticSigRef = useRef<string>('');

  // Gamified Challenges, Dual-LiDAR Live Comparison, Web Worker Analytics & Decoupled Performance
  const [activeChallenge, setActiveChallenge] = useState<ChallengeRuntimeState | null>(null);
  const [dualLidarOpen, setDualLidarOpen] = useState(false);
  const [secondaryLidarConfig, setSecondaryLidarConfig] = useState<FmcwLidarConfig>(() => ({
    ...applyLidarPreset(createDefaultLidarConfig(), 'mech_360_32'),
    modality: 'tof',
  }));
  const [secondaryScan, setSecondaryScan] = useState<LidarPoint[]>([]);
  const [assetStats, setAssetStats] = useState<LoadedAssetStats>(() => globalAssetManager.getLoadedStats());
  const [webGpuCap, setWebGpuCap] = useState<WebGpuBackendCapability>({
    available: false,
    status: 'unavailable_fallback_worker_bvh',
    adapterName: null,
    maxComputeWorkgroupSizeX: 0,
    recommendedBackend: 'worker_mesh_bvh',
  });
  const [renderFps, setRenderFps] = useState(0);
  const [lastLidarMs, setLastLidarMs] = useState(0);
  const [lastSlamMs, setLastSlamMs] = useState(0);
  const [dopplerBins, setDopplerBins] = useState<number[]>(() => new Array<number>(24).fill(0));
  const [dopplerStats, setDopplerStats] = useState<{ meanAbs: number; maxAbs: number }>({ meanAbs: 0, maxAbs: 0 });
  const [copiedUrlToast, setCopiedUrlToast] = useState(false);

  // User-defined custom route waypoints & physics-driven autonomous cruise state
  const [routeWaypoints, setRouteWaypoints] = useState<Vec3[]>([]);
  const generatedHillRoute = useRef(false);
  const [routeClosedLoop, setRouteClosedLoop] = useState(false);
  const [routeAutopilotActive, setRouteAutopilotActive] = useState(false);
  const [routeCompleted, setRouteCompleted] = useState(false);
  const [routeActiveIdx, setRouteActiveIdx] = useState(0);
  const [routeTargetSpeedMps, setRouteTargetSpeedMps] = useState(11);
  const [routeDefaultAltM, setRouteDefaultAltM] = useState(14);
  const [routePickMode, setRoutePickMode] = useState(false);

  const workerClientRef = useRef<ScanAnalyticsWorkerClient | null>(null);
  const activeChallengeRef = useRef<ChallengeRuntimeState | null>(null);
  const dualLidarOpenRef = useRef<boolean>(false);
  const secondaryLidarConfigRef = useRef<FmcwLidarConfig>(secondaryLidarConfig);
  const appModeRef = useRef<AppMode>(appMode);
  const routeWaypointsRef = useRef<Vec3[]>(routeWaypoints);
  const routeClosedLoopRef = useRef<boolean>(routeClosedLoop);
  const routeAutopilotActiveRef = useRef<boolean>(routeAutopilotActive);
  const routeActiveIdxRef = useRef<number>(routeActiveIdx);
  const routeTargetSpeedMpsRef = useRef<number>(routeTargetSpeedMps);

  drivingModeRef.current = drivingMode;
  isRecordingDriveRef.current = isRecordingDrive;
  activeChallengeRef.current = activeChallenge;
  dualLidarOpenRef.current = dualLidarOpen;
  secondaryLidarConfigRef.current = secondaryLidarConfig;
  appModeRef.current = appMode;
  routeWaypointsRef.current = routeWaypoints;
  routeClosedLoopRef.current = routeClosedLoop;
  routeAutopilotActiveRef.current = routeAutopilotActive;
  routeActiveIdxRef.current = routeActiveIdx;
  routeTargetSpeedMpsRef.current = routeTargetSpeedMps;

  const appendLog = useCallback((level: ConsoleLogEntry['level'], message: string) => {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setLogs((prev) => [...prev.slice(-120), { id: logIdRef.current++, timestamp: ts, level, message }]);
  }, []);

  const refreshStoredDatasets = useCallback(async () => {
    const records = await loadPersistedDatasets();
    setPersistedDatasets(records);
    return records;
  }, []);

  useEffect(() => {
    let alive = true;
    void loadPersistedDatasets().then((records) => {
      if (!alive) return;
      setPersistedDatasets(records);
      setStorageNotice(records.length ? `本机已保存 ${records.length} 个数据集，可在数据中心重新打开。` : '数据保存在当前浏览器；导出文件可用于备份和跨设备使用。');
    }).catch((err) => {
      if (alive) setStorageNotice(`本地存储暂不可用，请导出文件保存：${err instanceof Error ? err.message : String(err)}`);
    });
    return () => { alive = false; };
  }, []);

  const handlePersistDataset = useCallback(async (dataset: ManagedDataset) => {
    setStorageNotice(`正在保存 ${dataset.name}…`);
    try {
      const saved = await persistDataset(dataset);
      dataset.dataHash = saved.dataHash;
      await refreshStoredDatasets();
      setStorageNotice(`已保存 ${dataset.frameCount} 帧到本机浏览器：${dataset.name}`);
    } catch (err) {
      setStorageNotice(`保存失败，内存中的数据仍可导出：${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  }, [refreshStoredDatasets]);

  const handleAddDataset = useCallback((dataset: ManagedDataset) => {
    setDatasets((prev) => [dataset, ...prev.filter((d) => d.id !== dataset.id)]);
    setActiveDatasetId(dataset.id);
    void handlePersistDataset(dataset).catch((err) => appendLog('error', `数据未持久化：${String(err)}`));
  }, [handlePersistDataset, appendLog]);

  const handleLoadPersistedDataset = useCallback(async (id: string) => {
    setStorageNotice('正在打开并校验数据集…');
    try {
      const dataset = await loadPersistedDataset(id);
      if (!dataset) throw new Error('该数据集已不存在。');
      setDatasets((prev) => [dataset, ...prev.filter((d) => d.id !== dataset.id)]);
      setActiveDatasetId(dataset.id);
      setStorageNotice(`已恢复 ${dataset.frameCount} 帧：${dataset.name}`);
    } catch (err) {
      setStorageNotice(`无法恢复数据：${err instanceof Error ? err.message : String(err)}`);
    }
  }, []);

  const handleDeleteDataset = useCallback(async (id: string) => {
    if ((isRecordingDriveRef.current || recordingTransitionRef.current) && recordingTemplateRef.current?.id === id) {
      setStorageNotice('请先停止并保存本次录制，再删除数据集。');
      return;
    }
    try {
      await deleteDataset(id);
      setDatasets((prev) => prev.filter((d) => d.id !== id));
      setActiveDatasetId((prev) => prev === id ? null : prev);
      setLastRecordingDataset((prev) => {
        if (prev?.id !== id) return prev;
        return null;
      });
      await refreshStoredDatasets();
      setStorageNotice('数据集已从本机浏览器删除。已下载的文件不受影响。');
    } catch (err) {
      setStorageNotice(`删除失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }, [refreshStoredDatasets]);

  const captureRecordedFrame = useCallback((frame: RecordedFrame, sourceFrame?: DatasetSequenceFrame) => {
    if (!isRecordingDriveRef.current || !recordingTemplateRef.current) return;
    const record: DatasetSequenceFrame = {
      frameIndex: recordedDriveBufferRef.current.length,
      timestamp: frame.timestamp,
      timestampNs: sourceFrame?.timestampNs ?? String(Math.round(frame.timestamp * 1e9)),
      points: frame.scan,
      imuSamples: frame.imuSamples,
      referencePose: sourceFrame ? sourceFrame.referencePose : frame.gtQuality === 'no_gt' ? undefined : frame.truth.pose,
      referenceVelocityWorld: sourceFrame ? sourceFrame.referenceVelocityWorld : frame.gtQuality === 'no_gt' ? undefined : frame.truth.velocityWorld,
      estimatedPose: frame.slamOutput.pose,
      gtQuality: frame.gtQuality,
      groundTruthState: sourceFrame ? sourceFrame.groundTruthState : frame.gtQuality === 'exact_gt' ? {
        ...frame.truth,
        dynamicObjectsSnapshot: frame.dynamicObjectsSnapshot.map(({id,pose,linearVelocityWorld,angularVelocityWorld}) =>
          ({id,pose,linearVelocityWorld,angularVelocityWorld})),
      } : undefined,
      truthLabels: sourceFrame ? sourceFrame.truthLabels : frame.gtQuality === 'exact_gt' ? frame.scanTruth : undefined,
    };
    const buffer = recordedDriveBufferRef.current;
    buffer.push(record);
    setRecordedDriveFramesCount(buffer.length);
    if (recordingPersistentRef.current && buffer.length % 16 === 0) {
      const id = recordingTemplateRef.current.id;
      const batch = buffer.slice(-16);
      void appendRecordingFrames(id, batch).then((meta) => {
        if (recordingTemplateRef.current?.id !== id) return;
        recordingCommittedFramesRef.current = meta.frameCount;
        setStorageNotice(`录制中：${meta.frameCount} 帧已保存到本机浏览器。`);
      }).catch((err) => {
        recordingPersistentRef.current = false;
        setStorageNotice(`自动保存失败；请停止录制并导出备份：${err instanceof Error ? err.message : String(err)}`);
        appendLog('error', '自动保存已暂停；已录制数据仍在内存，停止后可导出完整序列。');
      });
    }
  }, [appendLog]);

  useEffect(() => {
    const protectRecording = (event: BeforeUnloadEvent) => {
      if (!isRecordingDriveRef.current && !recordingSaving) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protectRecording);
    return () => window.removeEventListener('beforeunload', protectRecording);
  }, [recordingSaving]);

  // Pre-initialize Rapier3D WASM, Web Worker analytics client, and WebGPU compute capability probe on mount
  useEffect(() => {
    initRapierPhysics().catch((err) => {
      appendLog('error', `Rapier3D 物理引擎初始化失败: ${err instanceof Error ? err.message : String(err)}`);
    });
    const client = new ScanAnalyticsWorkerClient();
    workerClientRef.current = client;
    void probeWebGpuComputeSupport().then((cap) => setWebGpuCap(cap));
    return () => {
      client.dispose();
      workerClientRef.current = null;
    };
  }, [appendLog]);

  // Helper to instantiate or rebuild the Rapier3D PhysicsWorldManager synchronized with the active 3D world
  const syncPhysicsWorldFromCurrentScene = useCallback(
    async (opts?: {
      preset?: ScenePresetId;
      dims?: WorldDimensionsConfig;
      carrier?: CarrierType;
      uavMode?: UavCollisionMode;
      objects?: SceneObject[];
      spawnPose?: Pose6D;
    }) => {
      await initRapierPhysics();
      const usePreset = opts?.preset ?? scenePreset;
      const useDims = opts?.dims ?? worldDims;
      const useCarrier = opts?.carrier ?? egoConfig.carrierType;
      const useUavMode = opts?.uavMode ?? uavCollisionMode;
      const useObjects = opts?.objects ?? customObjects;

      const meta = WORLD_PRESET_META[usePreset];
      const phys = new PhysicsWorldManager({
        fixedDt: 1 / 120,
        carrierType: useCarrier,
        uavCollisionMode: useUavMode,
        terrainPreset: usePreset,
        terrainAmpM: meta.hasTerrain ? useDims.terrainAmplitudeM : 0,
        enableGroundPlane: !isModeledSite(usePreset) && !(meta.hasTerrain && useDims.terrainAmplitudeM > 0.1),
      });

      const sp = opts?.spawnPose ?? prevTruthRef.current?.carrierPose ?? prevTruthRef.current?.pose ?? { position: { x: 0, y: 0, z: 1.78 }, quaternion: quatIdentity() };
      const yaw = eulerZYXFromQuat(sp.quaternion).z;
      const groundZ = evaluateTerrainHeight(usePreset, sp.position.x, sp.position.y, meta.hasTerrain ? useDims.terrainAmplitudeM : 0);
      if (!Number.isFinite(groundZ)) {
        phys.dispose();
        throw new Error('出发位置已超出地形网格，请选择场景内的出发点。');
      }
      const bodyZ = groundZ + spawnHeight(useCarrier, usePreset, sp.position.z - groundZ);
      phys.spawnEgo({ x: sp.position.x, y: sp.position.y, z: bodyZ }, yaw);
      phys.syncStaticWorld(
        chunkMgrRef.current,
        useObjects.filter((o) => !o.isDynamic),
        Math.max(lidarConfig.maxRange + 40, 140),
        1.6
      );
      phys.syncDynamicActors(useObjects.filter((o) => o.isDynamic));
      physicsMgrRef.current?.dispose();
      physicsMgrRef.current = phys;
      setPhysicsTelemetry(phys.getTelemetry());
      setPhysicsDebugColliders(phys.getColliderDebugItems(120));
      return phys;
    },
    [scenePreset, worldDims, egoConfig.carrierType, uavCollisionMode, customObjects, lidarConfig.maxRange]
  );

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeDatasetId) ?? datasets[0] ?? null,
    [datasets, activeDatasetId]
  );

  // Reset and initialize simulation engine cleanly
  const resetSimulation = useCallback(
    (overrides?: {
      preset?: ScenePresetId;
      dims?: WorldDimensionsConfig;
      seedVal?: number;
      ego?: EgoMotionConfig;
      drivingTruth?: GroundTruthState;
      algo?: SlamAlgorithmId;
      params?: SlamAlgorithmParams;
      mode?: ExperimentMode;
      objects?: SceneObject[];
      dataset?: ManagedDataset;
      lidar?: FmcwLidarConfig;
      imu?: ImuConfig;
    }) => {
      if (isRecordingDriveRef.current || recordingTransitionRef.current) {
        appendLog('warn', '请先停止并保存当前录制，再重置场景。');
        return;
      }
      setIsRunning(false);
      setExternalComparison(null);
      setLastRecordingDataset(null);
      const useDataset = overrides?.dataset ?? activeDataset;
      const useLidar = overrides?.lidar ?? lidarConfig;
      const useImu = overrides?.imu ?? imuConfig;
      const usePreset = overrides?.preset ?? scenePreset;
      const useDims = overrides?.dims ?? worldDims;
      const useSeed = overrides?.seedVal ?? seed;
      const useEgo = overrides?.ego ?? egoConfig;
      const useAlgo = overrides?.algo ?? algorithmId;
      const useParams = overrides?.params ?? slamParams;
      const useMode = overrides?.mode ?? experimentMode;
      const useObjects = overrides?.objects ?? customObjects;

      const meta = WORLD_PRESET_META[usePreset];
      const wps = useEgo.customWaypoints.length >= 2 ? useEgo.customWaypoints : meta.defaultWaypoints;

      chunkMgrRef.current = new WorldChunkManager(usePreset, useSeed, useDims);
      controllerRef.current = new EgoTrajectoryController(wps, useEgo.loopClosed, usePreset, useDims.terrainAmplitudeM);
      imuSimRef.current = new ImuSimulator(useImu);
      rngRef.current = new SeededRandom(useSeed);

      const initTruth = overrides?.drivingTruth ?? controllerRef.current.evaluateState(0, 0, useEgo);
      const { objects: chunkStatic } =
        useMode === 'reconstruct_rescan' || useMode === 'mixed_reality'
          ? { objects: [] as SceneObject[] }
          : chunkMgrRef.current.getObjectsInRadius(initTruth.pose.position, Math.max(useLidar.maxRange + 40, 140));
      lastStaticSigRef.current =
        chunkStatic.length === 0
          ? '0'
          : `${chunkStatic.length}:${chunkStatic[0].id}:${chunkStatic[chunkStatic.length - 1].id}`;
      setStreamedStaticObjects(chunkStatic);

      const solver = createSlamAlgorithm(useAlgo);
      const cal = { ...imuSimRef.current.getNominalCalibration(useLidar.scanRateHz, useLidar.dopplerSignConvention), ...((useMode === 'real_replay' || useMode === 'real_perturbation') ? useDataset?.calibration : {}) };
      if (solver.initialize) solver.initialize(cal, useParams);
      solver.reset(initTruth.pose, useParams);
      slamRef.current = solver;

      frameCounterRef.current = 0;
      prevTruthRef.current = null;
      prevEstPoseRef.current = null;

      // Immediately compute frame 0 so the 3D studio always renders live point clouds & geometry!
      const dt = 1 / Math.max(1, useLidar.scanRateHz);
      if ((useMode === 'real_replay' || useMode === 'real_perturbation') && useDataset && useDataset.frames.length > 0) {
        const df0 = useDataset.frames[0];
        const pose0 = df0.referencePose ?? { position: { x: 0, y: 0, z: 1.5 }, quaternion: quatIdentity() };
        solver.reset(pose0, useParams);
        const { truth: truth0, scanTruth, gtQuality, velocityGroundTruthAvailable } =
          replayReference(df0, 0, pose0, useDataset.integrity.gtQuality);
        const out0 = solver.processFrame({
          frameIndex: 0,
          timestamp: df0.timestamp,
          dt,
          scan: df0.points,
          imuSamples: df0.imuSamples,
          calibration: cal,
        });
        const ev0 = evaluateFrame({
          truth: truth0,
          prevTruth: null,
          slamOutput: out0,
          prevEstPose: null,
          scanTruth,
          gtQuality,
          velocityGroundTruthAvailable,
        });
        setRecordedFrames([
          {
            frameIndex: 0,
            timestamp: df0.timestamp,
            truth: truth0,
            scan: df0.points,
            scanTruth,
            imuSamples: df0.imuSamples,
            slamOutput: out0,
            evaluation: ev0,
            dynamicObjectsSnapshot: [],
            gtQuality,
          },
        ]);
        setSampledRaysWorld(new Float32Array(0));
        setAccumulatedMapPoints(out0.mapPointsWorld ?? new Float32Array(0));
        frameCounterRef.current = 1;
        prevTruthRef.current = gtQuality === 'no_gt' ? null : truth0;
        prevEstPoseRef.current = out0.pose;
        setViewFrameIndex(0);
        appendLog('info', `已重置并进入 ${useMode}（数据集：${useDataset.name}，GT=${useDataset.integrity.gtQuality}）`);
        return;
      }

      const simSceneObjs =
        useMode === 'reconstruct_rescan'
          ? []
          : useMode === 'mixed_reality'
          ? useObjects.filter((o) => o.isDynamic)
          : [...chunkStatic, ...useObjects];

      const scanRes0 = simulateFmcwScan({
        frameIndex: 0,
        frameTimestamp: 0,
        egoTruthAtStart: initTruth,
        usePhysicsEgoKinematics: !!overrides?.drivingTruth,
        trajectoryController: controllerRef.current,
        egoConfig: useEgo,
        sceneObjects: simSceneObjs,
        lidarConfig: useLidar,
        rng: rngRef.current,
        terrainPreset: usePreset,
        terrainAmpM: useDims.terrainAmplitudeM,
        reconstructedSurfels:
          useMode === 'reconstruct_rescan' || useMode === 'mixed_reality' ? reconstructedWorld?.surfels : undefined,
        disableFlatGround: isModeledSite(usePreset) || useMode === 'reconstruct_rescan' || useMode === 'mixed_reality',
      });

      const out0 = solver.processFrame({
        frameIndex: 0,
        timestamp: 0,
        dt,
        scan: scanRes0.scan,
        imuSamples: [],
        calibration: cal,
      });

      const ev0 = evaluateFrame({
        truth: initTruth,
        prevTruth: null,
        slamOutput: out0,
        prevEstPose: null,
        scanTruth: scanRes0.truth,
        gtQuality: 'exact_gt',
      });

      setRecordedFrames([
        {
          frameIndex: 0,
          timestamp: 0,
          truth: initTruth,
          scan: scanRes0.scan,
          scanClean: scanRes0.scanClean,
          scanTruth: scanRes0.truth,
          imuSamples: [],
          slamOutput: out0,
          evaluation: ev0,
          dynamicObjectsSnapshot: scanRes0.dynamicStatesAtFrame,
          gtQuality: 'exact_gt',
        },
      ]);
      setSampledRaysWorld(scanRes0.sampledRaysWorld);
      setAccumulatedMapPoints(out0.mapPointsWorld ?? new Float32Array(0));
      frameCounterRef.current = 1;
      prevTruthRef.current = initTruth;
      prevEstPoseRef.current = out0.pose;
      setViewFrameIndex(0);
      appendLog('info', `初始化世界 [${meta.nameZh}] · 模式=${useMode} · 算法=${solver.shortName} · Seed=${useSeed}`);
    },
    [scenePreset, worldDims, seed, egoConfig, algorithmId, slamParams, experimentMode, customObjects, imuConfig, lidarConfig, activeDataset, reconstructedWorld, appendLog]
  );

  const showExternalTrajectory = useCallback((trajectory: ExternalTrajectoryPoint[], name: string, dataset: ManagedDataset) => {
    if (isRecordingDriveRef.current) throw new Error('请先停止录制，再查看外部算法结果。');
    const association = associateExternalTrajectory(trajectory, dataset, 0.02);
    if (!association.matched.length) throw new Error('轨迹与所选数据集没有 20 ms 内的时间匹配，请检查时间单位、时钟偏移与数据集。');
    setActiveDatasetId(dataset.id);
    setExperimentMode('real_replay');
    setDrivingMode(false);
    resetSimulation({ mode: 'real_replay', dataset });
    setExternalComparison({ name, datasetId: dataset.id, poses: association.matched.map((point) => point.pose),
      matched: association.matched.length, unmatched: association.unmatchedCount });
    setLayers((prev) => ({ ...prev, cameraMode: 'god', showEstTrajectory: true, showGtTrajectory: true }));
    setActiveView('workbench');
    appendLog('info', `外部轨迹 ${name}：${association.matched.length} 个时间匹配点，${association.unmatchedCount} 个未匹配；紫色曲线使用原始坐标，不作为真值。`);
  }, [resetSimulation, appendLog]);

  const handleExternalRunComplete = useCallback((run: ExternalDatasetRun) => {
    const dataset = datasets.find((item) => item.id === run.datasetId);
    if (!dataset || dataset.dataHash !== run.datasetHash) throw new Error('原始数据集已变更，请重新选择并运行。');
    showExternalTrajectory(run.trajectory, `${run.pluginName}${run.status === 'cancelled' ? '（部分结果）' : ''}`, dataset);
  }, [datasets, showExternalTrajectory]);

  const handleImportExternalTrajectory = useCallback((trajectory: ExternalTrajectoryPoint[], name: string) => {
    if (!activeDataset) throw new Error('请先在数据中心打开对应数据集，再导入估计轨迹。');
    showExternalTrajectory(trajectory, name, activeDataset);
  }, [activeDataset, showExternalTrajectory]);

  // Load authored geometry before the first scan, physics body or visual object is created.
  const prepareSceneObjects = useCallback(async (preset: ScenePresetId, actors: SceneObject[]) => {
    const request = ++sceneRequestRef.current;
    setIsRunning(false);
    setLoadingPreset(preset);
    setSceneLoadError(null);
    if (!isModeledSite(preset)) {
      setSceneLoading(null);
      return actors;
    }
    setSceneLoading(`正在载入 ${WORLD_PRESET_META[preset].nameZh} 的模型与材质…`);
    try {
      const id = builtInAssetId(preset)!;
      const asset = await loadModeledSite(preset, (label) => {
        if (request === sceneRequestRef.current) setSceneLoading(label);
      });
      if (request !== sceneRequestRef.current) return null;
      setImportedMeshes((prev) => ({ ...prev, [id]: asset.root }));
      setSceneLoading(null);
      return [asset.object, ...actors.filter((o) => o.importedAssetId !== id)];
    } catch (err) {
      if (request === sceneRequestRef.current) {
        const message = err instanceof Error ? err.message : String(err);
        setSceneLoading(null);
        setSceneLoadError(message);
        appendLog('error', `场景加载失败：${message}`);
      }
      return null;
    }
  }, [appendLog]);

  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void (async () => {
      const shared = typeof window !== 'undefined' ? decodeShareableProjectHash(window.location.hash) : null;
      const demo = motionCaptureMode
        ? parseProjectSnapshotJson(await (await fetch(`${import.meta.env.BASE_URL}motion-demo.fmcwproj.json`)).text()) : null;
      const preset = demo?.scenePreset ?? (shared && Object.hasOwn(WORLD_PRESET_META, shared.scene) ? shared.scene : INITIAL_PRESET);
      const dims = { ...WORLD_PRESET_META[preset].defaultDims };
      const actors = await prepareSceneObjects(preset, demo?.customSceneObjects ?? buildDynamicActorsForPreset(preset, dims));
      if (!actors) return;
      const requested = shared?.carrier ?? (launchParams.get('carrier') as CarrierType | null);
      const defaults = createDefaultEgoConfig(preset);
      const initial = requested && Object.hasOwn(CARRIER_PRESETS, requested) && requested !== defaults.carrierType
        ? switchCarrier(defaults, requested, preset) : defaults;
      const ego: EgoMotionConfig = demo?.egoConfig ?? (shared ? {
        ...initial, mode: shared.trajMode, targetSpeed: shared.speed,
      } : initial);
      setRouteDefaultAltM((isPackagedSite(preset) || isHillSite(preset)) ? spawnHeight('uav', preset) : 14);
      setRouteTargetSpeedMps(ego.targetSpeed);
      const lidar = { ...createDefaultLidarConfig(), ...shared?.lidar, ...demo?.lidarConfig,
        ...(motionCaptureMode ? { dopplerNoiseStd: 0, dopplerBiasMps: 0, outlierRate: 0,
          maxUnambiguousVelMps: 0, velocityQuantizationMps: 0 } : {}) };
      const mode = shared?.mode ?? appModeRef.current;
      setScenePreset(preset);
      setWorldDims(dims);
      setCustomObjects(actors);
      setEgoConfig(ego);
      setLidarConfig(lidar);
      if (shared) {
        setSeed(shared.seed);
        setEnvironment({ timeOfDay: shared.tod, weather: shared.weather });
        setAlgorithmId(shared.alg);
        setAppMode(mode);
        appendLog('info', `已恢复分享的模拟配置 · ${preset}`);
      }
      resetSimulation({ preset, dims, seedVal: shared?.seed, ego, algo: shared?.alg, objects: actors, lidar, mode: 'synthetic_sim' });
      if (mode === 'play') {
        const hills = !shared && isHillSite(preset);
        const fraction = Number(launchParams.get('fraction'));
        const pin = hills && fraction > 0 && fraction < 1 ? hillPin(preset, fraction) : null;
        const spawnPose = pin ? {position:pin.position,quaternion:{
          x:0,y:0,z:Math.sin(pin.yawRad*.5),w:Math.cos(pin.yawRad*.5),
        }} : undefined;
        const phys = await syncPhysicsWorldFromCurrentScene({
          preset, dims, carrier: ego.carrierType, objects: actors, spawnPose,
        });
        if (motionCaptureMode) resetSimulation({ preset, dims, ego, objects: actors, lidar,
          mode: 'synthetic_sim', drivingTruth: phys.getEgoGroundTruthState(0, 0) });
        if (pin) resetSimulation({ preset, dims, ego, objects:actors, lidar, mode:'synthetic_sim',
          drivingTruth:phys.getEgoGroundTruthState(0,0) });
        if (hills && launchParams.get('cruise') === '1') {
          const loop = buildRouteTemplates(preset,phys.getEgoBodyPose().position,ego.carrierType)[0];
          handleApplyRouteTemplate(loop.waypoints,true);
          setRouteAutopilotActive(true);
          routeAutopilotActiveRef.current = true;
        }
        setDrivingMode(true);
        setIsRunning(!motionCaptureMode);
      }
      setLayers((prev) => ({ ...prev,
        cameraMode: mode === 'play' || (isPackagedSite(preset) || isHillSite(preset)) ? 'third_person' : prev.cameraMode,
        sceneMode: shared?.blindDriving ? 'hidden' : prev.sceneMode,
        showLiveScan: shared?.blindDriving || mode !== 'play' || !isModeledSite(preset),
        showAccumulatedMap: mode !== 'play' || !isModeledSite(preset),
        ...(motionCaptureMode ? { cameraMode: 'lidar_view', showLiveScan: true,
          showAccumulatedMap: false, showGtTrajectory: false, showEstTrajectory: false,
          showSensorFrustum: false, showContactPoints: false, showDynamicVectors: false,
          colorMode: 'doppler', pointSize: 0.52 } as Partial<ViewportLayers> : {}),
      }));
    })().catch((err) => {
      setSceneLoading(null);
      setSceneLoadError(err instanceof Error ? err.message : String(err));
    });
  }, [resetSimulation, syncPhysicsWorldFromCurrentScene, appendLog, prepareSceneObjects]);

  // Enter / Exit Interactive Open-World Rapier3D Driving Mode
  const handleToggleDrivingMode = useCallback(async () => {
    if (drivingModeRef.current) {
      setDrivingMode(false);
      setIsRunning(false);
      keysPressedRef.current.clear();
      appendLog('info', '已退出交互式驾驶模式，返回科研工作台视角');
      return;
    }
    try {
      setExperimentMode('synthetic_sim');
      await syncPhysicsWorldFromCurrentScene();
      setDrivingMode(true);
      setIsRunning(true);
      setLayers((prev) => ({
        ...prev,
        cameraMode:
          prev.cameraMode === 'god' || prev.cameraMode === 'free_fly' ? 'third_person' : prev.cameraMode,
      }));
      appendLog(
        'info',
        `已进入 Rapier3D 120Hz 刚体物理驾驶模式 (${CARRIER_PRESETS[egoConfig.carrierType].nameZh}) · W/S/A/D 驾驶 · C 切视角 · R 重置 · Esc 退出`
      );
    } catch (err) {
      appendLog('error', `无法进入驾驶模式：${err instanceof Error ? err.message : String(err)}`);
    }
  }, [syncPhysicsWorldFromCurrentScene, egoConfig.carrierType, appendLog]);

  const handleResetCarrierPose = useCallback(async () => {
    if (isRecordingDriveRef.current || recordingTransitionRef.current) {
      appendLog('warn', '请先结束录制，再重置车辆位置。');
      return;
    }
    setRouteAutopilotActive(false);
    routeAutopilotActiveRef.current = false;
    setRouteActiveIdx(0);
    routeActiveIdxRef.current = 0;
    setRouteCompleted(false);
    const phys = physicsMgrRef.current;
    if (phys && drivingModeRef.current) {
      const meta = WORLD_PRESET_META[scenePreset];
      const spawn = SPAWN_POINTS_BY_PRESET[scenePreset]?.[0];
      const x = spawn?.position.x ?? 0;
      const y = spawn?.position.y ?? 0;
      const gz = evaluateTerrainHeight(scenePreset, x, y, meta.hasTerrain ? worldDims.terrainAmplitudeM : 0);
      phys.spawnEgo({ x, y, z: gz + spawnHeight(egoConfig.carrierType, scenePreset) }, spawn?.yawRad ?? 0);
      phys.clearCollisionCounters();
      if (!isRunning) resetSimulation({ drivingTruth: phys.getEgoGroundTruthState(0, 0) });
      setPhysicsTelemetry(phys.getTelemetry());
      setPhysicsDebugColliders(phys.getColliderDebugItems(120));
      appendLog('info', '已返回场景出发点。');
    } else {
      resetSimulation();
    }
  }, [scenePreset, worldDims.terrainAmplitudeM, egoConfig.carrierType, isRunning, resetSimulation, appendLog]);

  // Custom Route Editing & Physics-Driven Autopilot Handlers
  const syncRouteToEgoConfig = useCallback((nextWaypoints: Vec3[], nextClosed: boolean) => {
    setEgoConfig((prev) => ({
      ...prev,
      customWaypoints: nextWaypoints,
      loopClosed: nextClosed,
    }));
  }, []);

  const handleAddRouteWaypoint = useCallback(
    (pt: Vec3) => {
      setRouteCompleted(false);
      generatedHillRoute.current = false;
      setRouteWaypoints((prev) => {
        const next = [...prev, pt];
        routeWaypointsRef.current = next;
        syncRouteToEgoConfig(next, routeClosedLoopRef.current);
        return next;
      });
    },
    [syncRouteToEgoConfig]
  );

  const handleUndoRouteWaypoint = useCallback(() => {
    generatedHillRoute.current = false;
    setRouteWaypoints((prev) => {
      const next = prev.slice(0, -1);
      routeWaypointsRef.current = next;
      syncRouteToEgoConfig(next, routeClosedLoopRef.current);
      if (next.length === 0) {
        setRouteAutopilotActive(false);
        routeAutopilotActiveRef.current = false;
        setRouteActiveIdx(0);
        routeActiveIdxRef.current = 0;
      } else if (routeActiveIdxRef.current >= next.length) {
        const clamped = next.length - 1;
        setRouteActiveIdx(clamped);
        routeActiveIdxRef.current = clamped;
      }
      return next;
    });
  }, [syncRouteToEgoConfig]);

  const handleClearRoute = useCallback(() => {
    generatedHillRoute.current = false;
    setRouteWaypoints([]);
    routeWaypointsRef.current = [];
    setRouteAutopilotActive(false);
    routeAutopilotActiveRef.current = false;
    setRouteActiveIdx(0);
    routeActiveIdxRef.current = 0;
    setRouteCompleted(false);
    setRoutePickMode(false);
    syncRouteToEgoConfig([], routeClosedLoopRef.current);
  }, [syncRouteToEgoConfig]);

  const handleApplyRouteTemplate = useCallback(
    (waypoints: Vec3[], closedLoop: boolean) => {
      generatedHillRoute.current = isHillSite(scenePreset) && closedLoop;
      setRouteWaypoints(waypoints);
      routeWaypointsRef.current = waypoints;
      setRouteClosedLoop(closedLoop);
      routeClosedLoopRef.current = closedLoop;
      setRouteActiveIdx(0);
      routeActiveIdxRef.current = 0;
      setRouteCompleted(false);
      setRoutePickMode(false);
      syncRouteToEgoConfig(waypoints, closedLoop);
      appendLog('info', `已加载预设路线 (${waypoints.length} 个路径点)`);
    },
    [syncRouteToEgoConfig, appendLog, scenePreset]
  );

  const handleToggleRouteAutopilot = useCallback(() => {
    if (routeAutopilotActiveRef.current) {
      setRouteAutopilotActive(false);
      routeAutopilotActiveRef.current = false;
      appendLog('info', '已停止自定义路线自动驾驶');
      return;
    }
    if (routeWaypointsRef.current.length === 0) return;
    setRoutePickMode(false);
    setRouteCompleted(false);
    if (routeActiveIdxRef.current >= routeWaypointsRef.current.length) {
      setRouteActiveIdx(0);
      routeActiveIdxRef.current = 0;
    }
    setRouteAutopilotActive(true);
    routeAutopilotActiveRef.current = true;
    setIsRunning(true);
    appendLog('info', `已启动自定义路线物理自动驾驶 (${routeWaypointsRef.current.length} 个路径点，目标速度 ${routeTargetSpeedMpsRef.current} m/s)`);
  }, [appendLog]);

  const handleTeleportToSpawn = useCallback(
    async (sp: SpawnPointPreset) => {
      if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
      try {
        if (isHillSite(scenePreset)) {
          setRouteAutopilotActive(false);
          routeAutopilotActiveRef.current = false;
          if (generatedHillRoute.current) handleClearRoute();
        }
        const nextCarrier = sp.recommendedCarrier ?? egoConfig.carrierType;
        if (nextCarrier !== egoConfig.carrierType) {
          setEgoConfig((prev) => switchCarrier(prev, nextCarrier, scenePreset));
        }
        setExperimentMode('synthetic_sim');
        const phys = await syncPhysicsWorldFromCurrentScene({
          carrier: nextCarrier,
          spawnPose: {
            position: { ...sp.position },
            quaternion: {
              x: 0,
              y: 0,
              z: Math.sin(sp.yawRad * 0.5),
              w: Math.cos(sp.yawRad * 0.5),
            },
          },
        });
        phys.clearCollisionCounters();
        if (isHillSite(scenePreset)) {
          // Never integrate the teleport as an odometry step or IMU impulse.
          resetSimulation({mode:'synthetic_sim',drivingTruth:phys.getEgoGroundTruthState(0,0)});
        }
        setPhysicsTelemetry(phys.getTelemetry());
        setPhysicsDebugColliders(phys.getColliderDebugItems(120));
        setDrivingMode(true);
        setIsRunning(true);
        setLayers((prev) => ({
          ...prev,
          cameraMode: nextCarrier === 'uav' ? 'third_person' : prev.cameraMode === 'god' ? 'third_person' : prev.cameraMode,
        }));
        appendLog('info', `Teleported to spawn point: ${sp.labelEn} (${sp.position.x.toFixed(1)}, ${sp.position.y.toFixed(1)}, ${sp.position.z.toFixed(1)}m)`);
      } catch (err) {
        appendLog('error', `Spawn teleport failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [scenePreset, egoConfig.carrierType, syncPhysicsWorldFromCurrentScene, appendLog, handleClearRoute, resetSimulation]
  );

  // Recording is independent of the bounded live display cache.
  const buildRecordingSnapshot = useCallback((): ManagedDataset | null => {
    const template = recordingTemplateRef.current;
    const frames = recordedDriveBufferRef.current.slice();
    if (!template || frames.length === 0) return null;
    const integrity = inspectDatasetIntegrity({ frames, hasIntensity: template.integrity.hasIntensity,
      hasDoppler: template.integrity.hasDoppler, hasPerPointTimestamp: template.integrity.hasPerPointTimestamp,
      hasRing: template.integrity.hasRing });
    if (template.provenance === 'recorded_simulation' && frames.every((frame) => frame.referencePose && frame.gtQuality === 'exact_gt')) {
      integrity.gtQuality = 'exact_gt';
    } else if (template.provenance === 'derived' && integrity.hasGroundTruth) {
      integrity.gtQuality = template.integrity.gtQuality;
    }
    return {
      ...template,
      frames,
      frameCount: frames.length,
      totalPoints: frames.reduce((n, frame) => n + frame.points.length, 0),
      durationSec: Math.max(0, frames[frames.length - 1].timestamp - frames[0].timestamp),
      integrity,
    };
  }, []);

  const handleToggleRecordDrive = useCallback(async () => {
    if (recordingSaving || recordingTransitionRef.current) return;
    recordingTransitionRef.current = true;
    setRecordingSaving(true);
    try {
    if (!isRecordingDriveRef.current) {
      const now = new Date();
      const source = experimentMode === 'real_replay' || experimentMode === 'real_perturbation' ? activeDataset : null;
      const template: ManagedDataset = {
        id: `recording_${now.getTime()}`,
        name: `${WORLD_PRESET_META[scenePreset].nameZh}_${now.toISOString().replace(/[:.]/g, '-')}`,
        sourceFormat: 'recorded_drive', provenance: experimentMode === 'real_replay' || experimentMode === 'real_perturbation' ? 'derived' : 'recorded_simulation',
        createdAt: now.toISOString(), readOnly: true, dataHash: 'pending',
        frames: [], frameCount: 0, totalPoints: 0, durationSec: 0,
        integrity: source?.integrity ?? inspectDatasetIntegrity({ frames: [], hasIntensity: true,
          hasDoppler: lidarConfig.modality !== 'tof', hasPerPointTimestamp: lidarConfig.enablePerPointTimestamp, hasRing: true }),
        calibration: source?.calibration ?? imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention),
        recordingConfig: source ? source.recordingConfig : { scenePreset, seed, lidarConfig: { ...lidarConfig },
          timedActors: customObjects.filter(o=>o.motionPattern==='timed_track')
            .map(({id,name,kind,timedTrack})=>({id,name,kind,timedTrack})),
          imuConfig: { ...imuConfig }, egoConfig: { ...egoConfig } },
      };
      recordedDriveBufferRef.current = [];
      recordingTemplateRef.current = template;
      recordingCommittedFramesRef.current = 0;
      setLastRecordingDataset(null);
      setRecordedDriveFramesCount(0);
      try {
        await beginRecording(template);
        recordingPersistentRef.current = true;
        setStorageNotice('录制中，每 16 帧自动保存一次；停止后保存全部剩余帧。');
      } catch (err) {
        recordingPersistentRef.current = false;
        setStorageNotice(`自动保存不可用，录制完成后请导出文件：${String(err)}`);
      }
      isRecordingDriveRef.current = true;
      setIsRecordingDrive(true);
      if (appModeRef.current === 'play' && !drivingModeRef.current) await handleToggleDrivingMode();
      else setIsRunning(true);
      appendLog('info', '开始全量录制：点云、逐点时间、IMU、真值和估计轨迹。');
      return;
    }

    isRecordingDriveRef.current = false;
    setIsRecordingDrive(false);
    setIsRunning(false);
    const dataset = buildRecordingSnapshot();
    if (!dataset) {
      if (recordingTemplateRef.current) await deleteDataset(recordingTemplateRef.current.id).catch(() => undefined);
      recordingTemplateRef.current = null;
      await refreshStoredDatasets().catch(() => undefined);
      setStorageNotice('本次录制没有帧。');
      return;
    }
    setRecordingSaving(true);
    setLastRecordingDataset(dataset);
    setDatasets((prev) => [dataset, ...prev.filter((d) => d.id !== dataset.id)]);
    setActiveDatasetId(dataset.id);
    setStorageNotice(locale === 'en' ? `Saving the complete recording (${dataset.frameCount} frames)…` : `正在保存完整录制，共 ${dataset.frameCount} 帧…`);
    try {
      const meta = await finalizeRecording(dataset);
      const completed = { ...dataset, dataHash: meta.dataHash };
      setLastRecordingDataset(completed);
      setDatasets((prev) => [completed, ...prev.filter((d) => d.id !== completed.id)]);
      await refreshStoredDatasets();
      recordingCommittedFramesRef.current = dataset.frameCount;
      setStorageNotice(locale === 'en' ? `Saved ${dataset.frameCount} frames and ${dataset.totalPoints.toLocaleString()} points. Reopen in Datasets or export a file.` : `已完整保存 ${dataset.frameCount} 帧、${dataset.totalPoints.toLocaleString()} 点。可在数据中心恢复，或导出文件。`);
      appendLog('info', `录制已保存：${dataset.frameCount} 帧，SHA-256 完整性校验已生成。`);
    } catch (err) {
      setStorageNotice(`本地保存失败，完整数据仍可导出：${err instanceof Error ? err.message : String(err)}`);
      appendLog('error', '录制尚未完整持久化，请使用“导出完整序列”保存文件。');
    } finally {
      recordingTemplateRef.current = null;
      recordedDriveBufferRef.current = [];
    }
    } finally {
      recordingTransitionRef.current = false;
      setRecordingSaving(false);
    }
  }, [recordingSaving, customObjects, scenePreset, seed, lidarConfig, imuConfig, egoConfig, experimentMode, activeDataset,
    handleToggleDrivingMode, buildRecordingSnapshot, refreshStoredDatasets, appendLog, locale]);

  const getExportDataset = useCallback((): ManagedDataset => {
    const captured = isRecordingDriveRef.current ? buildRecordingSnapshot() : null;
    if (captured) return captured;
    if (lastRecordingDataset) return lastRecordingDataset;
    return createRecordedDataset({ frames: recordedFrames, scenePreset, seed, lidarConfig, imuConfig, egoConfig });
  }, [buildRecordingSnapshot, lastRecordingDataset, recordedFrames, scenePreset, seed, lidarConfig, imuConfig, egoConfig]);

  const handleExportFullDataset = useCallback(async () => {
    const dataset = getExportDataset();
    if (!dataset.frameCount) throw new Error('没有可导出的数据。');
    downloadDatasetArchive({ ...dataset, dataHash: await computeDatasetSha256(dataset) });
    appendLog('info', `已发起完整序列下载：${dataset.frameCount} 帧。保存位置由浏览器下载设置决定。`);
  }, [getExportDataset, appendLog]);

  // Clean Keyboard Input & Focus Isolation (never hijacks inputs; clears held keys on blur/visibilitychange!)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const camCycleOrder: CameraMode[] = ['third_person', 'first_person', 'lidar_view', 'top_down', 'god'];

    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' && drivingModeRef.current && appModeRef.current === 'research') {
        e.preventDefault();
        setDrivingMode(false);
        setIsRunning(false);
        setLayers((prev) => ({ ...prev, showLiveScan: true, showAccumulatedMap: true }));
        keysPressedRef.current.clear();
        appendLog('info', 'Esc 已退出驾驶模式');
        return;
      }
      if (drivingModeRef.current && k === 'c' && !e.repeat) {
        e.preventDefault();
        setLayers((prev) => {
          const idx = camCycleOrder.indexOf(prev.cameraMode);
          return { ...prev, cameraMode: camCycleOrder[(idx + 1) % camCycleOrder.length] };
        });
        return;
      }
      if (drivingModeRef.current && k === 'r' && !e.repeat) {
        e.preventDefault();
        void handleResetCarrierPose();
        return;
      }
      if (drivingModeRef.current && (k === ' ' || k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright')) {
        e.preventDefault();
      }
      keysPressedRef.current.add(k);
    };

    const up = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };

    const clearKeys = () => {
      keysPressedRef.current.clear();
    };

    const onVisibility = () => {
      if (document.hidden) keysPressedRef.current.clear();
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [appendLog, handleResetCarrierPose]);

  // Step exactly one simulation / replay frame
  const stepOneFrame = useCallback(() => {
    const fIdx = frameCounterRef.current;
    const dt = 1 / Math.max(1, lidarConfig.scanRateHz);
    const cal = { ...imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention),
      ...((experimentMode === 'real_replay' || experimentMode === 'real_perturbation') ? activeDataset?.calibration : {}) };

    // Mode A / Mode B: Stream real or perturbed dataset frames directly
    if ((experimentMode === 'real_replay' || experimentMode === 'real_perturbation') && activeDataset) {
      if (fIdx >= activeDataset.frames.length) {
        setIsRunning(false);
        appendLog('info', `真实数据集回放完毕（共 ${activeDataset.frames.length} 帧）`);
        return;
      }
      const df = activeDataset.frames[fIdx];
      const pose = df.referencePose ?? prevEstPoseRef.current ?? { position: { x: 0, y: 0, z: 1.5 }, quaternion: quatIdentity() };
      const { truth, scanTruth, gtQuality, velocityGroundTruthAvailable } =
        replayReference(df, fIdx, pose, activeDataset.integrity.gtQuality);

      const out = slamRef.current.processFrame({
        frameIndex: fIdx,
        timestamp: df.timestamp,
        dt: fIdx > 0 ? df.timestamp - activeDataset.frames[fIdx - 1].timestamp : dt,
        scan: df.points,
        imuSamples: df.imuSamples,
        calibration: cal,
      });

      const ev = evaluateFrame({
        truth,
        prevTruth: prevTruthRef.current,
        slamOutput: out,
        prevEstPose: prevEstPoseRef.current,
        scanTruth,
        gtQuality,
        velocityGroundTruthAvailable,
      });

      const rec: RecordedFrame = {
        frameIndex: fIdx,
        timestamp: df.timestamp,
        truth,
        scan: df.points,
        scanTruth,
        imuSamples: df.imuSamples,
        slamOutput: out,
        evaluation: ev,
        dynamicObjectsSnapshot: [],
        gtQuality,
      };
      captureRecordedFrame(rec, df);
      setRecordedFrames((prev) => [...prev, rec]);
      setViewFrameIndex(fIdx);
      setSampledRaysWorld(new Float32Array(0));
      if (out.mapPointsWorld) setAccumulatedMapPoints(out.mapPointsWorld);
      frameCounterRef.current = fIdx + 1;
      prevTruthRef.current = gtQuality === 'no_gt' ? null : truth;
      prevEstPoseRef.current = out.pose;
      return;
    }

    // Interactive Rapier3D 120Hz Rigid-Body Physics Driving Mode (true forces, CCD, real collisions, live SLAM & recording!)
    if (drivingModeRef.current && physicsMgrRef.current) {
      const phys = physicsMgrRef.current;
      const k = keysPressedRef.current;
      const vBody = phys.getEgoGroundTruthState(fIdx, fIdx * dt).velocityBody;
      const fwdVel = vBody.x;

      const wantAccel = k.has('w') || k.has('arrowup') || motionDriveRemainingRef.current > 0;
      const wantDecelOrRev = k.has('s') || k.has('arrowdown');
      let throttleVal = wantAccel ? (motionDriveRemainingRef.current > 0 ? MOTION_TRIAL_THROTTLE : 1) : 0;
      let brakeVal = wantDecelOrRev && fwdVel > 0.6 ? 1 : 0;
      let reverseVal = wantDecelOrRev && fwdVel <= 0.6 ? 1 : 0;
      let steerVal = (k.has('a') || k.has('arrowleft') ? 1 : 0) - (k.has('d') || k.has('arrowright') ? 1 : 0);
      let handbrakeVal = k.has(' ');
      let ascendVal = k.has('e') ? 1 : 0;
      let descendVal = k.has('q') ? 1 : 0;

      // Poll HTML5 Gamepad API seamlessly merged with keyboard controls
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        const pad = pads?.[0];
        if (pad) {
          const deadzone = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
          const lx = deadzone(pad.axes[0] ?? 0);
          const ry = deadzone(pad.axes[3] ?? 0);
          const rt = pad.buttons[7]?.value ?? 0;
          const lt = pad.buttons[6]?.value ?? 0;
          if (Math.abs(lx) > 0) steerVal = Math.max(-1, Math.min(1, steerVal - lx));
          if (rt > 0.08) throttleVal = Math.max(throttleVal, rt);
          if (lt > 0.08) {
            if (fwdVel > 0.6) brakeVal = Math.max(brakeVal, lt);
            else reverseVal = Math.max(reverseVal, lt);
          }
          if (pad.buttons[0]?.pressed || pad.buttons[1]?.pressed) handbrakeVal = true;
          if (ry < -0.15) ascendVal = Math.max(ascendVal, -ry);
          if (ry > 0.15) descendVal = Math.max(descendVal, ry);
        }
      }

      let driveInput: DrivingInputState = {
        ...createZeroDrivingInput(),
        throttle: throttleVal,
        brake: brakeVal,
        reverse: reverseVal,
        steer: steerVal,
        handbrake: handbrakeVal,
        ascend: ascendVal,
        descend: descendVal,
      };

      const manualOverride =
        throttleVal > 0 ||
        brakeVal > 0 ||
        reverseVal > 0 ||
        Math.abs(steerVal) > 0.05 ||
        handbrakeVal ||
        ascendVal > 0 ||
        descendVal > 0;

      // Physics-consistent Autonomous Route Following (drives Rapier3D forces/steering directly; manual WASD overrides anytime)
      if (routeAutopilotActiveRef.current && routeWaypointsRef.current.length > 0 && !manualOverride) {
        const preTruth = phys.getEgoGroundTruthState(fIdx, fIdx * dt);
        const autoOut = computeRouteAutopilotInput({
          scenePreset, egoTruth: preTruth,
          carrierType: egoConfig.carrierType,
          waypoints: routeWaypointsRef.current,
          closedLoop: routeClosedLoopRef.current,
          currentWaypointIndex: routeActiveIdxRef.current,
          targetSpeedMps: routeTargetSpeedMpsRef.current,
        });
        driveInput = autoOut.driveInput;
        if (autoOut.nextWaypointIndex !== routeActiveIdxRef.current) {
          routeActiveIdxRef.current = autoOut.nextWaypointIndex;
          setRouteActiveIdx(autoOut.nextWaypointIndex);
        }
        if (autoOut.completed) {
          routeAutopilotActiveRef.current = false;
          setRouteAutopilotActive(false);
          setRouteCompleted(true);
          appendLog('info', '已安全到达自定义路线终点，自动驾驶自动驻停');
        }
      }

      const tSec = fIdx * dt;
      const loadedStatic = phys.syncStaticWorld(
        chunkMgrRef.current,
        customObjects.filter((o) => !o.isDynamic),
        Math.max(lidarConfig.maxRange + 40, 140),
        1.6
      );
      phys.syncDynamicActors(customObjects.filter((o) => o.isDynamic));
      const staticSig =
        loadedStatic.length === 0
          ? '0'
          : `${loadedStatic.length}:${loadedStatic[0].id}:${loadedStatic[loadedStatic.length - 1].id}`;
      if (staticSig !== lastStaticSigRef.current) {
        lastStaticSigRef.current = staticSig;
        setStreamedStaticObjects(loadedStatic);
      }

      phys.beginFrameWindow();
      const substeps = scanSubsteps(fIdx, dt, phys.fixedDt);
      const {truth, samples} = stepDriveWindow(phys, substeps, driveInput, fIdx, tSec, dt, chaseEnabledRef.current);
      driveSamplesRef.current = samples;
      const dynStates = phys.getDynamicObjectStates();
      const telemetry = phys.getTelemetry();
      setPhysicsTelemetry(telemetry);
      setPhysicsDebugColliders(phys.getColliderDebugItems(120));

      const simObjs = [...loadedStatic, ...customObjects];
      const lidarT0 = performance.now();
      const scanRes = simulateFmcwScan({
        frameIndex: fIdx,
        frameTimestamp: tSec,
        egoTruthAtStart: truth,
        trajectoryController: controllerRef.current,
        egoConfig,
        sceneObjects: simObjs,
        lidarConfig,
        rng: rngRef.current,
        terrainPreset: scenePreset,
        terrainAmpM: worldDims.terrainAmplitudeM,
        disableFlatGround: isModeledSite(scenePreset),
        physicsDynamicStates: dynStates,
        usePhysicsEgoKinematics: true,
        // The live window and v2 recordings use measured points plus labels.
        includeCleanScan: false,
      });
      setLastLidarMs(performance.now() - lidarT0);

      // Optional live Dual-LiDAR comparison (real physical raycast for Sensor B!)
      if (dualLidarOpenRef.current) {
        const scanResB = simulateFmcwScan({
          frameIndex: fIdx,
          frameTimestamp: tSec,
          egoTruthAtStart: truth,
          trajectoryController: controllerRef.current,
          egoConfig,
          sceneObjects: simObjs,
          lidarConfig: secondaryLidarConfigRef.current,
          rng: rngRef.current,
          terrainPreset: scenePreset,
          terrainAmpM: worldDims.terrainAmplitudeM,
          disableFlatGround: isModeledSite(scenePreset),
          physicsDynamicStates: dynStates,
          usePhysicsEgoKinematics: true,
          includeCleanScan: false,
        });
        setSecondaryScan(scanResB.scan);
      }

      // Offload Doppler spectrum & spatial coverage analytics to Web Worker
      if (workerClientRef.current && scanRes.scan.length > 0) {
        const dArr = new Float32Array(scanRes.scan.length);
        const xyArr = new Float32Array(scanRes.scan.length * 2);
        for (let i = 0; i < scanRes.scan.length; i++) {
          const p = scanRes.scan[i];
          dArr[i] = p.doppler;
          const wp = quatRotateVec(truth.pose.quaternion, p);
          xyArr[i * 2] = truth.pose.position.x + wp.x;
          xyArr[i * 2 + 1] = truth.pose.position.y + wp.y;
        }
        workerClientRef.current.submitScan(dArr, xyArr, 12);
        const lastW = workerClientRef.current.lastResult;
        if (lastW) {
          setDopplerBins(lastW.dopplerSpectrumBins);
          setDopplerStats({ meanAbs: lastW.meanAbsDoppler, maxAbs: lastW.maxAbsDoppler });
        }
      }

      const imuSamples = imuSimRef.current.generateSamplesFromPhysicsState(
        Math.max(0, tSec - dt),
        tSec,
        truth,
        rngRef.current
      );

      const out = slamRef.current.processFrame({
        frameIndex: fIdx,
        timestamp: tSec,
        dt,
        scan: scanRes.scan,
        imuSamples,
        calibration: cal,
      });
      setLastSlamMs(out.runtimeMs);

      const ev = evaluateFrame({
        truth,
        prevTruth: prevTruthRef.current,
        slamOutput: out,
        prevEstPose: prevEstPoseRef.current,
        scanTruth: scanRes.truth,
        gtQuality: 'exact_gt',
      });

      // Update active Gamified Challenge state with real physical metrics
      if (activeChallengeRef.current && activeChallengeRef.current.status === 'active') {
        const worldPts: { x: number; y: number }[] = [];
        const stride = Math.max(1, Math.floor(scanRes.scan.length / 220));
        for (let i = 0; i < scanRes.scan.length; i += stride) {
          const wp = quatRotateVec(truth.pose.quaternion, scanRes.scan[i]);
          worldPts.push({ x: truth.pose.position.x + wp.x, y: truth.pose.position.y + wp.y });
        }
        const nextCh = stepChallengeState(activeChallengeRef.current, {
          nowSec: tSec,
          egoPose: truth.pose,
          totalCollisions: telemetry.collisionCount,
          ateErrorM: ev.atePositionError,
          worldScanPoints: worldPts,
          scanPointCount: scanRes.scan.length,
        });
        activeChallengeRef.current = nextCh;
        setActiveChallenge(nextCh);
      }

      const rec: RecordedFrame = {
        frameIndex: fIdx,
        timestamp: tSec,
        truth,
        scan: scanRes.scan,
        scanTruth: scanRes.truth,
        imuSamples,
        slamOutput: out,
        evaluation: ev,
        dynamicObjectsSnapshot: scanRes.dynamicStatesAtFrame,
        gtQuality: 'exact_gt',
      };

      if (motionCaptureMode && motionDriveRemainingRef.current > 0) {
        motionEvidenceRef.current.push(rec);
        motionDriveRemainingRef.current -= 1;
        if (motionDriveRemainingRef.current === 0) setIsRunning(false);
      }

      captureRecordedFrame(rec);

      if (telemetry.uavAborted) {
        setIsRunning(false);
        appendLog('error', `UAV 碰撞触发中止策略 (abort_experiment)，实验已自动暂停！`);
      }

      setRecordedFrames((prev) => [...prev.slice(-360), rec]);
      setViewFrameIndex((prev) => Math.min(360, prev + 1));
      setSampledRaysWorld(scanRes.sampledRaysWorld);
      if (out.mapPointsWorld) setAccumulatedMapPoints(out.mapPointsWorld);
      frameCounterRef.current = fIdx + 1;
      prevTruthRef.current = truth;
      prevEstPoseRef.current = out.pose;
      return;
    }

    // Mode C / Mode D / Mode E: Continuous 6-DOF kinematics + BVH/Terrain/Surfel physical raycasting
    // (All manual driving is strictly routed through Rapier3D rigid-body physics above — no kinematic collision bypass.)

    const tSec = fIdx * dt;
    const truth = controllerRef.current.evaluateState(tSec, fIdx, egoConfig);
    const { objects: chunkStatic } =
      experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality'
        ? { objects: [] as SceneObject[] }
        : chunkMgrRef.current.getObjectsInRadius(truth.pose.position, Math.max(lidarConfig.maxRange + 40, 140));
    const staticSig2 =
      chunkStatic.length === 0
        ? '0'
        : `${chunkStatic.length}:${chunkStatic[0].id}:${chunkStatic[chunkStatic.length - 1].id}`;
    if (staticSig2 !== lastStaticSigRef.current) {
      lastStaticSigRef.current = staticSig2;
      setStreamedStaticObjects(chunkStatic);
    }

    const simObjs =
      experimentMode === 'reconstruct_rescan'
        ? []
        : experimentMode === 'mixed_reality'
        ? customObjects.filter((o) => o.isDynamic)
        : [...chunkStatic, ...customObjects];

    const scanRes = simulateFmcwScan({
      frameIndex: fIdx,
      frameTimestamp: tSec,
      egoTruthAtStart: truth,
      trajectoryController: controllerRef.current,
      egoConfig,
      sceneObjects: simObjs,
      lidarConfig,
      rng: rngRef.current,
      terrainPreset: scenePreset,
      terrainAmpM: worldDims.terrainAmplitudeM,
      reconstructedSurfels:
        experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality'
          ? reconstructedWorld?.surfels
          : undefined,
      disableFlatGround: isModeledSite(scenePreset) || experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality',
    });

    const imuSamples = imuSimRef.current.generateSamples(tSec - dt, tSec, fIdx, controllerRef.current, egoConfig, rngRef.current);

    const out = slamRef.current.processFrame({
      frameIndex: fIdx,
      timestamp: tSec,
      dt,
      scan: scanRes.scan,
      imuSamples,
      calibration: cal,
    });

    if (out.loopClosure) {
      appendLog(
        'loop',
        `回环检测触发 F${out.loopClosure.fromFrame} ↔ F${out.loopClosure.toFrame} (误差 ${out.loopClosure.fitnessError.toFixed(3)}m)，已执行全局 PGO`
      );
    } else if (fIdx % 15 === 0) {
      appendLog(
        'metric',
        `F${fIdx} | PTS=${scanRes.scan.length} | λ_min=${out.minEigenvalue.toFixed(1)} | v_res=${out.meanDopplerResidual.toFixed(3)} m/s | ${out.runtimeMs.toFixed(1)} ms`
      );
    }

    const ev = evaluateFrame({
      truth,
      prevTruth: prevTruthRef.current,
      slamOutput: out,
      prevEstPose: prevEstPoseRef.current,
      scanTruth: scanRes.truth,
      gtQuality: 'exact_gt',
    });

    const rec: RecordedFrame = {
      frameIndex: fIdx,
      timestamp: tSec,
      truth,
      scan: scanRes.scan,
      scanClean: scanRes.scanClean,
      scanTruth: scanRes.truth,
      imuSamples,
      slamOutput: out,
      evaluation: ev,
      dynamicObjectsSnapshot: scanRes.dynamicStatesAtFrame,
      gtQuality: 'exact_gt',
    };

    captureRecordedFrame(rec);
    setRecordedFrames((prev) => [...prev, rec]);
    setViewFrameIndex(fIdx);
    setSampledRaysWorld(scanRes.sampledRaysWorld);
    if (out.mapPointsWorld) setAccumulatedMapPoints(out.mapPointsWorld);

    frameCounterRef.current = fIdx + 1;
    prevTruthRef.current = truth;
    prevEstPoseRef.current = out.pose;
  }, [lidarConfig, experimentMode, activeDataset, egoConfig, customObjects, scenePreset, worldDims.terrainAmplitudeM, reconstructedWorld, appendLog, captureRecordedFrame]);

  const baseMs = 1000 / Math.max(1, lidarConfig.scanRateHz);
  const targetMs = Math.max(22, Math.round(baseMs / Math.max(0.25, playbackSpeed)));
  // Non-overlapping simulation scheduler (never stacks ticks on software WebGL or heavy scenes; zero ray decimation)
  useEffect(() => {
    if (!isRunning) return;
    let cancelled = false;
    let timerId = 0;
    const isSwGl =
      typeof document !== 'undefined' &&
      document.querySelector('canvas[data-software-gl="1"]') !== null;

    const startup = isSwGl ? 180 : Math.min(40, targetMs);
    let deadline = performance.now() + startup;
    const tick = () => {
      if (cancelled) return;
      stepOneFrame();
      const now = performance.now();
      const minYield = isSwGl ? (chaseEnabledRef.current ? 32 : 160) : 12;
      // Compensate for normal timer jitter, never queue a burst of late scans.
      deadline = Math.max(now + minYield, deadline + targetMs);
      const nextDelay = Math.round(deadline - now);
      if (!cancelled) {
        timerId = window.setTimeout(tick, nextDelay);
      }
    };
    timerId = window.setTimeout(tick, startup);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isRunning, targetMs, stepOneFrame]);

  // Handlers for scene preset switch, Dual Mode, Challenges, Project Share, object CRUD, local bridge
  // A model change also changes the LiDAR origin and the motion profile.
  // Start a fresh observation sequence instead of splicing two calibrations.
  const handleSelectCarrier = (next: CarrierType, config?: EgoMotionConfig) => {
    if (isRecordingDriveRef.current || recordingTransitionRef.current) {
      appendLog('warn', '请先停止录制，再切换载体。');
      return;
    }
    const phys = physicsMgrRef.current;
    if (next === egoConfig.carrierType) return;
    const ego = config ?? switchCarrier(egoConfig, next, scenePreset);
    if (isHillSite(scenePreset) && generatedHillRoute.current) {
      handleClearRoute();
      ego.customWaypoints = switchCarrier(createDefaultEgoConfig(scenePreset), next, scenePreset).customWaypoints;
    } else if (isHillSite(scenePreset) && routeWaypointsRef.current.length) {
      // Ground markers and aircraft waypoints have different clearances.
      // Keep the user's XY alignment, re-anchor it to the actual mesh.
      const changed = routeWaypointsRef.current.map(({x,y})=>({
        x,y,z:evaluateTerrainHeight(scenePreset,x,y,0) + (next === 'uav' ? routeDefaultAltM : .2),
      }));
      routeWaypointsRef.current = changed;
      setRouteWaypoints(changed);
      ego.customWaypoints = changed;
      setRouteCompleted(false);
    }
    setEgoConfig(ego);
    setRouteTargetSpeedMps(ego.targetSpeed);
    setRouteAutopilotActive(false);
    routeAutopilotActiveRef.current = false;
    if (!phys || !drivingModeRef.current) {
      setLayers(prev => ({ ...prev, cameraMode: 'third_person' }));
      resetSimulation({ ego });
      return;
    }
    phys.setCarrierType(next, uavCollisionMode);
    phys.clearCollisionCounters();
    setPhysicsTelemetry(phys.getTelemetry());
    setPhysicsDebugColliders(phys.getColliderDebugItems(120));
    resetSimulation({ ego, mode: 'synthetic_sim', drivingTruth: phys.getEgoGroundTruthState(0, 0) });
    if (isRunning) setIsRunning(true);
    appendLog('info', `载体模型已切换为${CARRIER_PRESETS[next].nameZh}`);
  };

  const handleSelectScenePreset = async (preset: ScenePresetId) => {
    if (isRecordingDriveRef.current || recordingTransitionRef.current) {
      appendLog('warn', '请先停止并保存当前录制，再切换场景。');
      return;
    }
    const meta = WORLD_PRESET_META[preset];
    const dims = { ...meta.defaultDims };
    const newActors = await prepareSceneObjects(preset, buildDynamicActorsForPreset(preset, dims));
    if (!newActors) return;
    const defaults = createDefaultEgoConfig(preset);
    const newEgo = isModeledSite(preset) && defaults.carrierType !== egoConfig.carrierType
      ? switchCarrier(defaults, egoConfig.carrierType, preset) : defaults;
    setRouteDefaultAltM((isPackagedSite(preset) || isHillSite(preset)) ? spawnHeight('uav', preset) : 14);
    setRouteTargetSpeedMps(newEgo.targetSpeed);
    setLayers(prev => ({
      ...prev, cameraMode: (isPackagedSite(preset) || isHillSite(preset)) ? 'third_person' : prev.cameraMode,
      showLiveScan: prev.sceneMode === 'hidden' || appModeRef.current !== 'play' || !isModeledSite(preset),
      showAccumulatedMap: appModeRef.current !== 'play' || !isModeledSite(preset),
    }));
    setScenePreset(preset);
    setSceneName('');
    setWorldDims(dims);
    setCustomObjects(newActors);
    setSelectedObjectId(null);
    setEgoConfig(newEgo);
    setExperimentMode('synthetic_sim');
    setActiveChallenge(null);
    generatedHillRoute.current = false;
    setRouteWaypoints([]);
    routeWaypointsRef.current = [];
    setRouteAutopilotActive(false);
    routeAutopilotActiveRef.current = false;
    setRouteActiveIdx(0);
    routeActiveIdxRef.current = 0;
    setRouteCompleted(false);
    setRoutePickMode(false);
    resetSimulation({ preset, dims, objects: newActors, ego: newEgo, mode: 'synthetic_sim' });
    if (appModeRef.current === 'play' || drivingModeRef.current) {
      void syncPhysicsWorldFromCurrentScene({
        preset,
        dims,
        carrier: newEgo.carrierType,
        objects: newActors,
        spawnPose: prevTruthRef.current?.carrierPose ?? prevTruthRef.current?.pose,
      }).then(() => {
        setDrivingMode(true);
        setIsRunning(true);
      }).catch(err => {
        setSceneLoadError(err instanceof Error ? err.message : String(err));
      });
    }
  };

  const handleSwitchAppMode = useCallback(
    async (nextMode: AppMode) => {
      if (recordingTransitionRef.current) return;
      if (isRecordingDriveRef.current) await handleToggleRecordDrive();
      setAppMode(nextMode);
      if (nextMode === 'play') {
        setActiveView('workbench');
        setExperimentMode('synthetic_sim');
        // A research scene or mount may have changed since the last drive.
        await syncPhysicsWorldFromCurrentScene();
        setDrivingMode(true);
        setIsRunning(true);
        setLayers((prev) => ({
          ...prev,
          cameraMode: prev.cameraMode === 'god' ? 'third_person' : prev.cameraMode,
        }));
      } else {
        setActiveChallenge(null);
        setDrivingMode(false);
        setIsRunning(false);
        setLayers((prev) => ({ ...prev, showLiveScan: true, showAccumulatedMap: true }));
        keysPressedRef.current.clear();
      }
    },
    [syncPhysicsWorldFromCurrentScene, handleToggleRecordDrive]
  );

  const handleStartChallenge = useCallback(
    async (id: ChallengeId) => {
      if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
      const def = CHALLENGE_DEFINITIONS[id];
      const meta = WORLD_PRESET_META[def.scenePreset];
      const dims = { ...meta.defaultDims };
      const actors = buildDynamicActorsForPreset(def.scenePreset, dims);
      const nextEgo = switchCarrier(createDefaultEgoConfig(def.scenePreset), def.carrierType, def.scenePreset);
      setSceneName('');
      setScenePreset(def.scenePreset);
      setWorldDims(dims);
      setCustomObjects(actors);
      setEgoConfig(nextEgo);
      setExperimentMode('synthetic_sim');
      resetSimulation({ preset: def.scenePreset, dims, objects: actors, ego: nextEgo, mode: 'synthetic_sim' });

      const spawnQuat = {
        x: 0,
        y: 0,
        z: Math.sin(def.spawnYawRad * 0.5),
        w: Math.cos(def.spawnYawRad * 0.5),
      };
      const phys = await syncPhysicsWorldFromCurrentScene({
        preset: def.scenePreset,
        dims,
        carrier: def.carrierType,
        objects: actors,
        spawnPose: { position: { ...def.spawnPos }, quaternion: spawnQuat },
      });
      phys.clearCollisionCounters();
      setPhysicsTelemetry(phys.getTelemetry());
      setPhysicsDebugColliders(phys.getColliderDebugItems(120));

      const initCh = createChallengeState(id, 0, 0, lidarConfig.presetId ?? 'mech_360_32');
      activeChallengeRef.current = initCh;
      setActiveChallenge(initCh);
      setDrivingMode(true);
      setIsRunning(true);
      setLayers((prev) => ({
        ...prev,
        sceneMode: def.recommendedSceneMode,
        showLiveScan: true,
        colorMode: 'doppler',
        pointSize: def.recommendedSceneMode === 'hidden' ? 0.44 : 0.32,
        cameraMode: def.carrierType === 'uav' ? 'third_person' : 'third_person',
      }));
      appendLog('info', `Started Challenge: ${def.titleEn} (${def.scenePreset})`);
    },
    [lidarConfig.presetId, resetSimulation, syncPhysicsWorldFromCurrentScene, appendLog]
  );

  const handleSelectChallengeSensorPreset = useCallback(
    (presetId: LidarPresetId) => {
      const nextLidar = applyLidarPreset(lidarConfig, presetId);
      setLidarConfig(nextLidar);
      if (activeChallengeRef.current && activeChallengeRef.current.challengeId === 'sensor_challenge') {
        const preserved = activeChallengeRef.current.sensorComparisons;
        const restarted = {
          ...createChallengeState('sensor_challenge', frameCounterRef.current / Math.max(1, nextLidar.scanRateHz), physicsTelemetry?.collisionCount ?? 0, presetId),
          sensorComparisons: preserved,
        };
        activeChallengeRef.current = restarted;
        setActiveChallenge(restarted);
      }
    },
    [lidarConfig, physicsTelemetry?.collisionCount]
  );

  const handleCopyShareUrl = useCallback(async (): Promise<boolean> => {
    const url = buildShareableProjectUrl({
      v: 1,
      mode: appMode,
      scene: scenePreset,
      seed,
      tod: environment.timeOfDay,
      weather: environment.weather,
      carrier: egoConfig.carrierType,
      trajMode: egoConfig.mode,
      speed: egoConfig.targetSpeed,
      alg: algorithmId,
      lidar: {
        presetId: lidarConfig.presetId,
        modality: lidarConfig.modality,
        scanMechanism: lidarConfig.scanMechanism,
        scanPattern: lidarConfig.scanPattern,
        scanRateHz: lidarConfig.scanRateHz,
        rings: lidarConfig.rings,
        azimuthSamples: lidarConfig.azimuthSamples,
        horizontalFovDeg: lidarConfig.horizontalFovDeg,
        verticalFovMinDeg: lidarConfig.verticalFovMinDeg,
        verticalFovMaxDeg: lidarConfig.verticalFovMaxDeg,
        maxRange: lidarConfig.maxRange,
      },
      blindDriving: layers.sceneMode === 'hidden',
    });
    try {
      const hashIdx = url.indexOf('#');
      if (hashIdx >= 0 && typeof window !== 'undefined') {
        window.history.replaceState(null, '', url.slice(hashIdx));
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      }
      setCopiedUrlToast(true);
      setTimeout(() => setCopiedUrlToast(false), 2000);
      appendLog('info', `Copied shareable URL (${url.length} chars)`);
      return true;
    } catch {
      return false;
    }
  }, [appMode, scenePreset, seed, environment, egoConfig, algorithmId, lidarConfig, layers.sceneMode, appendLog]);

  const handleSelectSecondaryPreset = useCallback((presetId: LidarPresetId, forceTof?: boolean) => {
    const base = applyLidarPreset(createDefaultLidarConfig(), presetId);
    setSecondaryLidarConfig({
      ...base,
      modality: forceTof ? 'tof' : base.modality ?? 'fmcw',
    });
  }, []);

  const handleSelectAlgorithm = (id: SlamAlgorithmId) => {
    if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
    setAlgorithmId(id);
    resetSimulation({ algo: id });
  };

  const handleUpdateObject = (id: string, patch: Partial<SceneObject>) => {
    setCustomObjects((prev) =>
      prev.map((o) => {
        if (o.id !== id) return o;
        const merged = { ...o, ...patch };
        return patch.dimensions || patch.scale ? rebuildCollidersForObject(merged) : merged;
      })
    );
  };

  const handleDuplicateObject = (id: string) => {
    const orig = customObjects.find((o) => o.id === id);
    if (!orig) return;
    const dup: SceneObject = {
      // Keep copied tracks independent and displace every key, not only the initial pose.
      ...orig,
      timedTrack: orig.timedTrack?.map(p=>({...p,x:p.x+5,y:p.y+4})),
      id: nextObjectId(orig.kind),
      name: `${orig.name} (副本)`,
      position: { x: orig.position.x + 5, y: orig.position.y + 4, z: orig.position.z },
    };
    setCustomObjects((prev) => [...prev, dup]);
    setSelectedObjectId(dup.id);
  };

  const handleDeleteObject = (id: string) => {
    setCustomObjects((prev) => prev.filter((o) => o.id !== id));
    if (selectedObjectId === id) setSelectedObjectId(null);
  };

  const projectSnapshot = (): ProjectSnapshotFile => ({
      sceneName,
      driveRoute: {waypoints:routeWaypoints, closed:routeClosedLoop, speed:routeTargetSpeedMps},
      schemaVersion: '2.1',
      savedAt: new Date().toISOString(),
      experimentMode,
      appMode,
      scenePreset,
      seed,
      worldDims,
      environment,
      customSceneObjects: customObjects.filter((obj) => !obj.importedAssetId || obj.importedAssetId !== builtInAssetId(scenePreset)),
      egoConfig,
      lidarConfig,
      secondaryLidarConfig,
      imuConfig,
      algorithmId,
      slamParams,
    });
  const handleSaveProject = () => {
    const json = exportProjectSnapshotJson(projectSnapshot());
    triggerTextDownload(`fmcw_studio_${scenePreset}_seed${seed}.fmcwproj.json`, json, 'application/json');
    appendLog('info', `已导出工程快照 .fmcwproj.json (v2.1)`);
  };

  const applyProject = async (snap: ProjectSnapshotFile) => {
      if (isRecordingDriveRef.current || recordingTransitionRef.current) throw new Error('请先完成当前录制。');
      const restoredObjects = await prepareSceneObjects(snap.scenePreset, snap.customSceneObjects ?? []);
      if (!restoredObjects) return;
      setSelectedObjectId(null);
      setActiveChallenge(null);
      setActiveView('workbench');
      setSceneName(snap.sceneName ?? '');
      generatedHillRoute.current = false;
      setRouteWaypoints(snap.driveRoute?.waypoints ?? []);
      setRouteClosedLoop(snap.driveRoute?.closed ?? false);
      setRoutePickMode(false);
      setRouteAutopilotActive(false);
      setRouteActiveIdx(0);
      setRouteCompleted(false);
      setExperimentMode(snap.experimentMode);
      setScenePreset(snap.scenePreset);
      if ((isPackagedSite(snap.scenePreset) || isHillSite(snap.scenePreset))) setLayers(prev => ({ ...prev, cameraMode: 'third_person' }));
      setRouteDefaultAltM((isPackagedSite(snap.scenePreset) || isHillSite(snap.scenePreset)) ? spawnHeight('uav', snap.scenePreset) : 14);
      setRouteTargetSpeedMps(snap.driveRoute?.speed ?? snap.egoConfig.targetSpeed);
      setSeed(snap.seed);
      setWorldDims(snap.worldDims);
      if (snap.environment) setEnvironment(snap.environment);
      if (snap.secondaryLidarConfig) setSecondaryLidarConfig(snap.secondaryLidarConfig);
      setCustomObjects(restoredObjects);
      setEgoConfig(snap.egoConfig);
      setLidarConfig(snap.lidarConfig);
      setImuConfig(snap.imuConfig);
      setAlgorithmId(snap.algorithmId);
      setSlamParams(snap.slamParams);
      resetSimulation({
        preset: snap.scenePreset,
        dims: snap.worldDims,
        seedVal: snap.seed,
        objects: restoredObjects,
        lidar: snap.lidarConfig,
        imu: snap.imuConfig,
        ego: snap.egoConfig,
        algo: snap.algorithmId,
        params: snap.slamParams,
        mode: snap.experimentMode,
      });
      if (appModeRef.current === 'play' || drivingModeRef.current) {
        await syncPhysicsWorldFromCurrentScene({ preset: snap.scenePreset, dims: snap.worldDims, objects: restoredObjects, carrier: snap.egoConfig.carrierType });
      }
      appendLog('info', `已应用场景 ${snap.sceneName || snap.scenePreset}`);
  };

  const handleLoadProjectFile = async (file: File) => {
    try {
      await applyProject(parseProjectSnapshotJson(await file.text()));
      appendLog('info', `已恢复工程快照 ${file.name}`);
    } catch (err) {
      appendLog('error', `恢复项目失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCheckBridge = async () => {
    const requestId = ++bridgeCheckId.current;
    setBridgeState((prev) => ({ ...prev, checking: true }));
    const client = new LocalBridgeClient(bridgeState.url, bridgeToken);
    const res = await client.checkHealth(2000);
    if (requestId !== bridgeCheckId.current) return;
    if (res.ok) {
      setBridgeState((prev) => ({
        ...prev,
        connected: true,
        checking: false,
        health: res.health,
        lastError: null,
        lastCheckedAt: new Date().toISOString(),
      }));
      appendLog('info', `Local bridge connected (${bridgeState.url}) · ${res.health.platform}`);
    } else {
      setBridgeState((prev) => ({
        ...prev,
        connected: false,
        checking: false,
        health: null,
        lastError: res.error,
        lastCheckedAt: new Date().toISOString(),
      }));
      appendLog('warn', res.error);
    }
  };

  const handlePushPluginToBridge = async (plugin: AlgorithmPluginEntry): Promise<string> => {
    const client = new LocalBridgeClient(bridgeState.url, bridgeToken);
    const res = await client.registerAlgorithm(plugin);
    return res.ok
      ? `Registered on local bridge: ${res.message}`
      : `Bridge unreachable or unauthorized: ${res.message} (start python3 bridge/bridge_server.py and enter the startup Bearer token)`;
  };

  // Derive active frame, summary, trajectories, and compatibility warnings
  const safeIdx = Math.min(viewFrameIndex, Math.max(0, recordedFrames.length - 1));
  const activeFrame = recordedFrames[safeIdx] ?? null;

  const gtPositions = useMemo(() => recordedFrames.map((f) => f.truth.pose.position), [recordedFrames]);
  const estPositions = useMemo(() => recordedFrames.map((f) => f.slamOutput.pose.position), [recordedFrames]);
  const evaluations = useMemo(() => recordedFrames.map((f) => f.evaluation), [recordedFrames]);
  const gtTrajectory = useMemo(() => recordedFrames.some((f) => !f.evaluation.gtAvailable) ? [] : recordedFrames.map((f) => f.truth.pose), [recordedFrames]);
  const estTrajectory = useMemo(() => recordedFrames.map((f) => f.slamOutput.pose), [recordedFrames]);

  const gtQuality: GroundTruthQuality = !gtTrajectory.length ? 'no_gt' : activeFrame?.gtQuality ?? 'exact_gt';
  const summary = useMemo(
    () =>
      summarizeSequence({
        algorithmId,
        algorithmName: algorithmId,
        evaluations,
        gtPositions,
        estPositions,
        gtPoses: gtTrajectory,
        estPoses: estTrajectory,
        degenerateFlags: recordedFrames.map((f) => f.slamOutput.isDegenerate),
        loopClosuresCount: recordedFrames.filter((f) => !!f.slamOutput.loopClosure).length,
        gtQuality,
        alignmentMode: 'none',
        dataHash: (experimentMode === 'real_replay' || experimentMode === 'real_perturbation') ? activeDataset?.dataHash ?? 'unverified' : `live_seed_${seed}`,
        lastDopplerResiduals: activeFrame?.slamOutput.pointResiduals,
      }),
    [algorithmId, evaluations, gtPositions, estPositions, gtTrajectory, estTrajectory, recordedFrames, gtQuality, activeDataset, seed, activeFrame, experimentMode]
  );

  const staticObjectsForViewport = useMemo(() => {
    if (experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality' || experimentMode === 'real_replay' || experimentMode === 'real_perturbation') return [];
    return [...streamedStaticObjects, ...customObjects.filter((o) => !o.isDynamic)];
  }, [experimentMode, streamedStaticObjects, customObjects]);

  const dynamicObjectsForViewport = useMemo(() => {
    if (experimentMode === 'reconstruct_rescan' || experimentMode === 'real_replay' || experimentMode === 'real_perturbation') {
      return [];
    }
    return customObjects.filter((o) => o.isDynamic);
  }, [experimentMode, customObjects]);

  const selectedObject = useMemo(
    () => customObjects.find((o) => o.id === selectedObjectId) ?? streamedStaticObjects.find((o) => o.id === selectedObjectId) ?? null,
    [customObjects, streamedStaticObjects, selectedObjectId]
  );

  const compatWarnings = useMemo(() => {
    if ((experimentMode === 'real_replay' || experimentMode === 'real_perturbation') && activeDataset) {
      const plugin = getBuiltinPluginById(algorithmId);
      return checkAlgorithmDatasetCompatibility(plugin, activeDataset.integrity).warnings;
    }
    return [];
  }, [experimentMode, activeDataset, algorithmId]);

  const navItems: { id: TopViewId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'workbench', label: t(locale, 'navWorkbench'), icon: Layers3 },
    { id: 'sensors', label: t(locale, 'navSensorDesigner'), icon: Radar },
    { id: 'datasets', label: t(locale, 'navDataset'), icon: Database },
    { id: 'algorithms', label: t(locale, 'navAlgorithms'), icon: Cpu },
    { id: 'experiments', label: t(locale, 'navExperiments'), icon: FlaskConical },
    { id: 'export', label: t(locale, 'navBridgeExport'), icon: HardDriveDownload },
    { id: 'docs', label: t(locale, 'navDocs'), icon: BookOpen },
  ];

  const fallbackTruth = activeFrame?.truth ?? makeZeroTruth(0, 0, { position: { x: 0, y: 0, z: 1.8 }, quaternion: quatIdentity() });
  const fallbackDynStates =
    activeFrame?.dynamicObjectsSnapshot ??
    dynamicObjectsForViewport.map((o) => evaluateObjectStateAtTime(o, 0, scenePreset, worldDims.terrainAmplitudeM));

  const selectedComparisonScan = motionComparison?.scans[motionComparisonIndex];
  const replayFrame = motionReplayIndex === null ? null : motionEvidenceRef.current[motionReplayIndex];
  const shownTruth = replayFrame?.truth ?? motionComparison?.truth ?? fallbackTruth;
  const shownActors = replayFrame?.dynamicObjectsSnapshot ?? motionComparison?.actors ?? fallbackDynStates;
  const shownScan = replayFrame?.scan ?? selectedComparisonScan?.scan ?? activeFrame?.scan ?? [];
  const shownLidar = replayFrame ? lidarConfig : selectedComparisonScan?.config ?? lidarConfig;

  const startMotionTrial = () => {
    if (!drivingModeRef.current || !physicsMgrRef.current || motionCaptureBusy) return;
    setMotionComparison(null);
    setMotionReplayActive(false);
    setMotionReplayIndex(null);
    setMotionComparisonIndex(-1);
    setMotionCaptureError(null);
    keysPressedRef.current.clear();
    motionEvidenceRef.current = activeFrame ? [activeFrame] : [];
    motionDriveRemainingRef.current = Math.round(2 * lidarConfig.scanRateHz);
    setLayers(prev => ({ ...prev, sceneMode: 'solid', showLiveScan: true,
      showAccumulatedMap: false, colorMode: 'doppler', cameraMode: 'lidar_view' }));
    setIsRunning(true);
  };

  const freezeMotionComparison = () => {
    if (!activeFrame || motionCaptureBusy) return;
    const source = replayFrame ?? activeFrame;
    setIsRunning(false);
    setMotionReplayActive(false);
    setMotionReplayIndex(null);
    motionDriveRemainingRef.current = 0;
    keysPressedRef.current.clear();
    setMotionCaptureBusy(true);
    setMotionCaptureError(null);
    window.setTimeout(() => {
      try {
        if (motionEvidenceRef.current.length < 2) throw new Error('Run the moving carrier first.');
        const bundle = buildMotionComparison({ frame: source,
          sceneObjects: [...new Map([...streamedStaticObjects, ...customObjects].map(object => [object.id, object])).values()], egoConfig,
          terrainPreset: scenePreset, terrainAmpM: worldDims.terrainAmplitudeM,
          baseLidarConfig: lidarConfig, seed });
        setMotionComparison(bundle);
        setMotionComparisonIndex(-1);
        setLayers(prev => ({ ...prev, sceneMode: 'solid', showLiveScan: false,
          showAccumulatedMap: false, showDynamicVectors: false, colorMode: 'doppler' }));
      } catch (error) {
        setMotionCaptureError(error instanceof Error ? error.message : String(error));
      } finally { setMotionCaptureBusy(false); }
    }, 50);
  };

  const selectMotionPanel = (index: number) => {
    setMotionReplayActive(false);
    setMotionReplayIndex(null);
    setMotionComparisonIndex(index);
    setLayers(prev => ({ ...prev, sceneMode: index < 0 ? 'solid' : 'hidden',
      showLiveScan: index >= 0, showAccumulatedMap: false, colorMode: 'doppler' }));
  };

  const exportMotionEvidence = () => {
    if (!motionComparison) return;
    const evidence = { ...motionComparison, scene: scenePreset,
      motionFrames: motionEvidenceRef.current.map(frame => ({
        frameIndex: frame.frameIndex, timestamp: frame.timestamp,
        truth: frame.truth, actors: frame.dynamicObjectsSnapshot.map(({ triMeshData, ...actor }) => actor),
        scan: frame.scan, scanTruth: frame.scanTruth,
      })),
      capture: { mode: 'actual_physics_drive_then_matched_frame_rescan',
        noise: 'doppler noise, bias, ambiguity, quantization and injected outliers disabled',
        physicsHz: 120, cameraMode: layers.cameraMode,
        requestedThrottle: MOTION_TRIAL_THROTTLE, driveDurationSec: 2,
        note: 'Per-ray constant-twist propagation from the same physics snapshot for every sensor.' },
    };
    triggerTextDownload(`FMCW-Sim-motion-f${motionComparison.frameIndex}.json`, JSON.stringify(evidence), 'application/json');
  };

  const bvhStats = MeshBvhRegistry.getStats();
  const perfSnapshot: RuntimePerformanceSnapshot = {
    renderFps,
    physicsHz: 120,
    lidarHz: lidarConfig.scanRateHz,
    slamHz: lidarConfig.scanRateHz,
    lidarComputeMs: lastLidarMs,
    slamComputeMs: lastSlamMs,
    workerActive: workerClientRef.current?.workerActive ?? false,
    workerLastMs: workerClientRef.current?.lastResult?.computeMs ?? 0,
    jsHeapUsedMb: readJsHeapMb(),
    bvhCachedMeshes: bvhStats.cachedMeshes,
    bvhTotalTriangles: bvhStats.totalTriangles,
    webGpu: webGpuCap,
    dopplerSpectrumBins: dopplerBins,
    meanAbsDoppler: dopplerStats.meanAbs,
    maxAbsDoppler: dopplerStats.maxAbs,
  };

  const studio = <>
    <SceneLibrary locale={locale} locked={isRecordingDrive || recordingSaving}
      snapshot={() => {setIsRunning(false); keysPressedRef.current.clear(); return projectSnapshot();}}
      apply={applyProject}/>
    <StudioTools locale={locale} frame={activeFrame?.frameIndex ?? 0} lidar={lidarConfig}
    seed={seed} scene={scenePreset} locked={isRecordingDrive || recordingSaving}
    pause={() => { setIsRunning(false); keysPressedRef.current.clear(); }}
    step={() => { setIsRunning(false); stepOneFrame(); }}
    display={patch => { setLayers(prev=>({...prev,...patch})); setActiveView('workbench'); }}
    project={handleSaveProject}
    select={id=>{setActiveView('workbench'); void handleSelectScenePreset(id);}}
    go={id=>{ if (!recordingTransitionRef.current && !isRecordingDriveRef.current) {
      if (appMode === 'play') void handleSwitchAppMode('research').then(()=>setActiveView(id));
      else setActiveView(id);
    }}} /></>;

  // PLAY MODE: Clean Full-Screen Interactive 4D LiDAR Driving & Challenge Sandbox
  if (sceneLoading || sceneLoadError) {
    return <main className="flex min-h-screen items-center justify-center bg-[#06101c] p-6 text-slate-100">
      <section className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900/90 p-7 shadow-2xl">
        <div className="mb-5 flex items-center gap-3 text-cyan-300"><Radar className="h-7 w-7" /><span className="font-semibold tracking-wide">FMCW-Sim</span></div>
        <h1 className="text-2xl font-semibold">{sceneLoadError ? (loadingPreset === 'bistro_exterior' ? '街区未能加载' : '场景未能加载') : WORLD_PRESET_META[loadingPreset].nameZh}</h1>
        <p role={sceneLoadError ? 'alert' : 'status'} className="my-4 break-words text-sm leading-6 text-slate-300">{sceneLoadError || sceneLoading}</p>
        {!sceneLoadError && <div aria-hidden="true" className="mb-5 h-1 animate-pulse rounded bg-cyan-500" />}
        <p className="mb-5 text-xs leading-5 text-slate-400">{loadingPreset === 'bistro_exterior' && '街区首次加载约需 56 MiB。'}{isXLSite(loadingPreset) ? '激光扫描完整网格。碰撞保留实体障碍物，平路忽略约 2 mm 的标线厚度。' : '碰撞检测和激光扫描使用同一份三角网格。'}</p>
        <div className="flex flex-wrap gap-3">
          {sceneLoadError && <button className="rounded bg-cyan-400 px-4 py-2 text-sm font-medium text-slate-950" onClick={() => void handleSelectScenePreset(loadingPreset)}>重新加载</button>}
          <button className="rounded border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800" onClick={() => void handleSelectScenePreset('large_city')}>打开轻量城市场景</button>
        </div>
        {isHillSite(loadingPreset) ? <a href={import.meta.env.BASE_URL + 'assets/hills/NOTICE.txt'} className="mt-4 block text-xs text-slate-300 underline" target="_blank" rel="noreferrer">路线改编 · Tomislav Bacinger · MIT · 合成高程与地形</a> : isXLSite(loadingPreset) ? <p className="mt-4 text-xs text-slate-400">XL · FMCW-Sim · MIT</p> : loadingPreset === 'gallery_t04' ? <p className="mt-4 text-xs text-slate-400">T04 · FMCW-Sim · MIT</p> : <a href={`${import.meta.env.BASE_URL}assets/${loadingPreset === 'bistro_exterior' ? 'bistro' : 'sites'}/ATTRIBUTION.md`} target="_blank" rel="noreferrer" className="mt-6 block text-xs text-slate-400 underline">{loadingPreset === 'bistro_exterior' ? 'Amazon Lumberyard Bistro · CC BY 4.0 · 合成街区模型' : 'FMCW-Sim · 合成场景与材质来源'}</a>}
      </section>
    </main>;
  }

  if (appMode === 'play') {
    const todOrder: TimeOfDayPreset[] = ['day', 'dusk', 'night'];
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-[#040812] text-slate-100">
        <Viewport3D
          locale={locale}
          scenePreset={scenePreset}
          worldDims={worldDims}
          environment={environment}
          carrierType={egoConfig.carrierType}
          drivingMode={true}
          staticObjects={staticObjectsForViewport}
          dynamicObjects={dynamicObjectsForViewport}
          dynamicStates={shownActors}
          selectedObjectId={selectedObjectId}
          onSelectObject={setSelectedObjectId}
          egoTruth={shownTruth}
          latestScan={shownScan}
          dopplerSignConvention={shownLidar.dopplerSignConvention}
          lidarModality={shownLidar.modality}
          showDopplerLegend={!motionCaptureMode}
          latestSlamOutput={motionComparison ? null : activeFrame?.slamOutput ?? null}
          sampledRaysWorld={sampledRaysWorld}
          accumulatedMapPoints={accumulatedMapPoints}
          reconstructedSurfels={reconstructedWorld?.surfels ?? []}
          gtTrajectory={gtTrajectory}
          estTrajectory={estTrajectory}
          externalTrajectory={externalComparison?.poses}
          plannedWaypoints={controllerRef.current.getPreviewPath()}
          physicsDebugColliders={physicsDebugColliders}
          physicsContactPoints={physicsTelemetry?.contactPoints ?? []}
          layers={layers}
          onUpdateLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
          importedMeshes={importedMeshes}
          zenMode={true}
          onToggleZenMode={() => {}}
          simRunning={isRunning}
          driveSamples={driveSamplesRef.current}
          scanPeriodMs={targetMs}
          playMode={true}
          hideTerrain={isModeledSite(scenePreset)}
          onRenderFps={setRenderFps}
          onAssetsHydrated={() => setAssetStats(globalAssetManager.getLoadedStats())}
          customRouteWaypoints={routeWaypoints}
          customRouteClosed={routeClosedLoop}
          activeRouteWaypointIndex={routeActiveIdx}
          routePickMode={routePickMode}
          routeDefaultAltM={routeDefaultAltM}
          onPickRoutePoint={handleAddRouteWaypoint}
        />

        {motionCaptureMode && <MotionCapturePanel
          truth={shownTruth} scan={shownScan} config={shownLidar}
          running={isRunning} busy={motionCaptureBusy} bundle={motionComparison}
          replaying={motionReplayActive} replayIndex={motionReplayIndex}
          replayCount={motionEvidenceRef.current.length}
          selected={motionComparisonIndex} error={motionCaptureError}
          onDrive={startMotionTrial} onFreeze={freezeMotionComparison}
          onSelect={selectMotionPanel} onExport={exportMotionEvidence}
          onLiveCloud={() => setLayers(prev => ({ ...prev, sceneMode: 'hidden', showLiveScan: true }))}
          onStop={() => { motionDriveRemainingRef.current = 0; setIsRunning(false); setMotionReplayActive(false); }}
          onReplay={() => { setMotionReplayIndex(0); setMotionReplayActive(true);
            setLayers(prev => ({ ...prev, sceneMode: 'solid', showLiveScan: true })); }}
          onReplayFrame={index => { setMotionReplayActive(false); setMotionReplayIndex(index);
            setLayers(prev => ({ ...prev, sceneMode: 'solid', showLiveScan: true })); }}
        />}

        {!motionCaptureMode && <PlayModeHud
          onHillJump={isHillSite(scenePreset) && !sceneLoading && !recordingSaving
            ? fraction=>void handleTeleportToSpawn(hillPin(scenePreset, fraction)) : undefined}
          studio={studio}
          locale={locale}
          onToggleLocale={() => setLocale((l) => (l === 'zh' ? 'en' : 'zh'))}
          onSwitchToResearch={() => {
            void handleSwitchAppMode('research');
          }}
          scenePreset={scenePreset}
          onSelectScene={handleSelectScenePreset}
          carrierType={egoConfig.carrierType}
          onSelectCarrier={(next) => handleSelectCarrier(next)}
          environment={environment}
          onCycleTimeOfDay={() =>
            setEnvironment((prev) => ({
              ...prev,
              timeOfDay: todOrder[(todOrder.indexOf(prev.timeOfDay) + 1) % todOrder.length],
            }))
          }
          layers={layers}
          onUpdateLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
          simRunning={isRunning}
          onToggleSim={() => setIsRunning((v) => !v)}
          onResetPose={() => {
            void handleResetCarrierPose();
          }}
          egoTruth={fallbackTruth}
          latestScan={activeFrame?.scan ?? []}
          staticObjects={staticObjectsForViewport}
          dynamicStates={fallbackDynStates}
          gtTrajectory={gtTrajectory}
          estTrajectory={estTrajectory}
          collisionAlert={Boolean(physicsTelemetry && physicsTelemetry.contactPoints.length > 0)}
          collisionCount={physicsTelemetry?.collisionCount ?? 0}
          lastCollisionImpulseNs={physicsTelemetry?.lastCollision?.impulse ?? 0}
          activeChallenge={activeChallenge}
          onStartChallenge={(id) => {
            void handleStartChallenge(id);
          }}
          onExitChallenge={() => {
            activeChallengeRef.current = null;
            setActiveChallenge(null);
            setLayers((prev) => ({ ...prev, sceneMode: 'solid' }));
          }}
          onSelectChallengeSensorPreset={handleSelectChallengeSensorPreset}
          dualLidarOpen={dualLidarOpen}
          onToggleDualLidar={() => setDualLidarOpen((v) => !v)}
          perfSnapshot={perfSnapshot}
          assetStats={assetStats}
          onCopyShareUrl={handleCopyShareUrl}
          onExportProjectJson={handleSaveProject}
          onImportProjectJson={(file) => {
            void handleLoadProjectFile(file);
          }}
          isRecordingDrive={isRecordingDrive}
          recordedDriveFramesCount={recordedDriveFramesCount}
          sessionFramesCount={isRecordingDrive ? recordedDriveFramesCount : lastRecordingDataset?.frameCount ?? recordedFrames.length}
          mapPointCount={Math.floor(accumulatedMapPoints.length / 3)}
          onToggleRecordDrive={() => {
            void handleToggleRecordDrive();
          }}
          onExportRecordedDataset={handleExportFullDataset}
          recordingSaving={recordingSaving}
          storageNotice={storageNotice}
          onExportScanPcd={() => {
            const scan = activeFrame?.scan ?? [];
            triggerTextDownload(
              `fmcw_scan_${scenePreset}_f${activeFrame?.frameIndex ?? 0}.pcd`,
              exportScanToPcd(scan),
              'text/plain'
            );
            appendLog('info', `已导出当前扫描点云 .PCD (${scan.length} pts)`);
          }}
          onExportScanCsv={() => {
            const scan = activeFrame?.scan ?? [];
            triggerTextDownload(
              `fmcw_scan_${scenePreset}_f${activeFrame?.frameIndex ?? 0}.csv`,
              exportScanToCsv(scan),
              'text/csv'
            );
            appendLog('info', `已导出当前扫描点云 .CSV (${scan.length} pts)`);
          }}
          onExportMapPcd={() => {
            triggerTextDownload(
              `fmcw_map_${scenePreset}_${Math.floor(accumulatedMapPoints.length / 3)}pts.pcd`,
              exportAccumulatedMapToPcd(accumulatedMapPoints),
              'text/plain'
            );
            appendLog('info', `已导出累积 3D 建图点云 .PCD (${Math.floor(accumulatedMapPoints.length / 3)} pts)`);
          }}
          onExportTrajectoryTum={() => {
            const exportDataset = getExportDataset();
            const gtTum = exportTrajectoryToTum(
              exportDataset.frames.filter((f) => f.referencePose).map((f) => ({ timestamp: f.timestamp, pose: f.referencePose! })),
              `FMCW-Sim Ground-Truth Trajectory (${scenePreset})`
            );
            const estTum = exportTrajectoryToTum(
              exportDataset.frames.filter((f) => f.estimatedPose).map((f) => ({ timestamp: f.timestamp, pose: f.estimatedPose! })),
              `FMCW-Sim SLAM Estimated Trajectory (${algorithmId})`
            );
            triggerTextDownload(`fmcw_gt_${scenePreset}.tum`, gtTum, 'text/plain');
            triggerTextDownload(`fmcw_slam_${scenePreset}.tum`, estTum, 'text/plain');
            appendLog('info', `已导出 GT 与 SLAM 轨迹 .TUM (${recordedFrames.length} 位姿)`);
          }}
          onExportImuCsv={() => {
            const allImu = getExportDataset().frames.flatMap((f) => f.imuSamples);
            triggerTextDownload(`fmcw_imu_${scenePreset}.csv`, exportImuToCsv(allImu), 'text/csv');
            appendLog('info', `已导出 IMU 惯导数据 .CSV (${allImu.length} 样本)`);
          }}
          onOpenDatasetCenter={() => {
            void handleSwitchAppMode('research').then(() => {
              setActiveView('datasets');
            });
          }}
          terrainAmplitudeM={WORLD_PRESET_META[scenePreset].hasTerrain ? worldDims.terrainAmplitudeM : 0}
          routeWaypoints={routeWaypoints}
          routeClosedLoop={routeClosedLoop}
          routeAutopilotActive={routeAutopilotActive}
          routeCompleted={routeCompleted}
          routeActiveIdx={routeActiveIdx}
          routeTargetSpeedMps={routeTargetSpeedMps}
          routeDefaultAltM={routeDefaultAltM}
          routePickMode={routePickMode}
          onAddRouteWaypoint={handleAddRouteWaypoint}
          onUndoRouteWaypoint={handleUndoRouteWaypoint}
          onClearRoute={handleClearRoute}
          onSetRouteClosedLoop={(closed) => {
            generatedHillRoute.current = false;
            setRouteClosedLoop(closed);
            routeClosedLoopRef.current = closed;
            syncRouteToEgoConfig(routeWaypointsRef.current, closed);
          }}
          onSetRouteTargetSpeed={(spd) => {
            setRouteTargetSpeedMps(spd);
            routeTargetSpeedMpsRef.current = spd;
          }}
          onSetRouteDefaultAlt={(alt) => setRouteDefaultAltM(alt)}
          onToggleRoutePickMode={() => setRoutePickMode((v) => !v)}
          onApplyRouteTemplate={handleApplyRouteTemplate}
          onToggleRouteAutopilot={handleToggleRouteAutopilot}
        />}

        {dualLidarOpen && (
          <DualLidarComparePanel
            locale={locale}
            primaryConfig={lidarConfig}
            secondaryConfig={secondaryLidarConfig}
            primaryScan={activeFrame?.scan ?? []}
            secondaryScan={secondaryScan}
            onSelectSecondaryPreset={handleSelectSecondaryPreset}
            onClose={() => setDualLidarOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#080B12] text-slate-100">
      {/* Clean Single-Line 3-Zone Research Top Bar */}
      <header className="studio-research flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0A0E17] px-3 select-none">
        {/* Left: Brand + Mode Switch + Dock Toggles */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded border border-cyan-500/70 bg-cyan-950/70 font-mono text-[11px] font-bold text-cyan-300">
              4D
            </div>
            <span className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap">
              {t(locale, 'brand')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              void handleSwitchAppMode('play');
            }}
            className="flex items-center gap-1 whitespace-nowrap rounded border border-cyan-500/60 bg-cyan-950/70 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900"
            title={locale === 'zh' ? '切换回全屏交互驾驶体验模式' : 'Switch to Full-Screen Play Mode Sandbox'}
          >
            <Gamepad2 className="h-3 w-3" />
            <span>{locale === 'zh' ? '体验模式' : 'Play Mode'}</span>
          </button>

          {studio}
          {activeView === 'workbench' && !zenMode && (
            <div className="ml-1 flex items-center gap-1 border-l border-slate-800 pl-2">
              <button
                type="button"
                onClick={() => {
                  if (!showLeftDock && window.innerWidth < 1380) setShowRightDock(false);
                  setShowLeftDock(v=>!v);
                }}
                className={`rounded p-1 ${showLeftDock ? 'bg-slate-800 text-cyan-300' : 'text-slate-500 hover:text-slate-200'}`}
                title={locale === 'zh' ? '切换左侧配置面板' : 'Toggle settings'}
              >
                <PanelLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!showRightDock && window.innerWidth < 1380) setShowLeftDock(false);
                  setShowRightDock(v=>!v);
                }}
                className={`rounded p-1 ${showRightDock ? 'bg-slate-800 text-cyan-300' : 'text-slate-500 hover:text-slate-200'}`}
                title={locale === 'zh' ? '切换右侧评估面板' : 'Toggle metrics'}
              >
                <PanelRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center: 5 Primary Scientific Navigation Views */}
        <nav className="flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'workbench') return setActiveView(item.id);
                  if (recordingTransitionRef.current) return;
                  if (isRecordingDriveRef.current) {
                    void handleToggleRecordDrive().then(() => setActiveView(item.id));
                  } else {
                    setIsRunning(false);
                    setActiveView(item.id);
                  }
                }}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-700/70'
                    : 'text-slate-400 border border-transparent hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Interactive Driving Mode + Quick Run Controls + Bilingual Switch */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activeView === 'workbench' && (
            <>
              <button
                type="button"
                disabled={isRecordingDrive || recordingSaving}
                onClick={handleToggleDrivingMode}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  drivingMode
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow'
                    : 'border-emerald-600/80 bg-emerald-950/80 text-emerald-200 hover:bg-emerald-900'
                }`}
                title={locale === 'zh' ? '进入/退出 Rapier3D 开放世界自由驾驶模式' : 'Enter / Exit Rapier3D Free Driving Mode'}
              >
                <Car className="h-3.5 w-3.5" />
                <span>
                  {drivingMode
                    ? locale === 'zh'
                      ? '退出驾驶'
                      : 'Exit Drive'
                    : locale === 'zh'
                    ? '进入驾驶模式'
                    : 'Drive Mode'}
                </span>
              </button>

              <button type="button" disabled={recordingSaving}
                onClick={() => { void handleToggleRecordDrive(); }}
                className={`flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold disabled:opacity-50 ${isRecordingDrive ? 'border-rose-400 bg-rose-600 text-white' : 'border-rose-700 bg-rose-950 text-rose-200'}`}
                title={storageNotice}>
                {isRecordingDrive ? <Square className="h-3 w-3 fill-current" /> : <Circle className="h-3 w-3" />}
                {locale === 'en' ? (recordingSaving ? 'Saving…' : isRecordingDrive ? 'Stop · ' + recordedDriveFramesCount : 'Record') : recordingSaving ? '保存中…' : isRecordingDrive ? `停止录制 · ${recordedDriveFramesCount}` : '录制序列'}
              </button>
              <button
                type="button"
                onClick={() => setIsRunning((v) => !v)}
                className={`flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold ${
                  isRunning ? 'bg-amber-500 text-slate-950' : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                }`}
              >
                {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isRunning ? t(locale, 'pauseSim') : t(locale, 'runSim')}</span>
              </button>
              <button
                type="button"
                onClick={stepOneFrame}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:border-cyan-500"
                title={t(locale, 'stepFrame')}
              >
                <StepForward className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrivingMode(false);
                  resetSimulation();
                }}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:border-cyan-500"
                title={t(locale, 'resetSim')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDualLidarOpen((v) => !v)}
                className={`flex items-center gap-1 whitespace-nowrap rounded border px-2 py-1 text-xs ${
                  dualLidarOpen
                    ? 'border-amber-400 bg-amber-950/80 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500'
                }`}
                title={locale === 'zh' ? '双雷达同步对比' : 'Toggle Live Dual-LiDAR Comparison'}
              >
                <Columns2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              void handleCopyShareUrl();
            }}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-500"
            title={locale === 'zh' ? '复制当前仿真配置分享链接' : 'Copy Shareable Simulation URL'}
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{copiedUrlToast ? (locale === 'zh' ? '已复制' : 'Copied') : locale === 'zh' ? '分享' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLocale((l) => (l === 'zh' ? 'en' : 'zh'))}
            className="ml-1 flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-300 hover:border-cyan-500"
            title="Switch Language / 切换语言"
          >
            <Languages className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t(locale, 'langSwitch')}</span>
          </button>
        </div>
      </header>
      {externalComparison && activeView === 'workbench' && (
        <div className="flex items-center justify-between gap-3 border-b border-purple-800 bg-purple-950/60 px-3 py-2 text-xs text-purple-200">
          <span>紫色：{externalComparison.name} · {externalComparison.matched} 个时间匹配点 · {externalComparison.unmatched} 个未匹配。未做坐标对齐；右侧指标属于当前内置回放算法。</span>
          <button className="shrink-0 underline" onClick={() => setExternalComparison(null)}>关闭对比</button>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex flex-1 overflow-hidden">
        {activeView === 'workbench' && (
          <div className="flex h-full w-full flex-col overflow-hidden">
            <div className="flex flex-1 overflow-hidden">
              {showLeftDock && !zenMode && (
                <><LeftConfigPanel
                  locale={locale}
                  experimentMode={experimentMode}
                  onChangeExperimentMode={(mode) => {
                    if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
                    if ((mode === 'real_replay' || mode === 'real_perturbation') && !activeDataset?.frames.length) {
                      setActiveView('datasets');
                      setIsRunning(false);
                      setStorageNotice('请先打开或导入一段观测序列。');
                      return;
                    }
                    setDrivingMode(false);
                    setExperimentMode(mode);
                    resetSimulation({ mode });
                  }}
                  scenePreset={scenePreset}
                  onSelectScenePreset={handleSelectScenePreset}
                  worldDims={worldDims}
                  onChangeWorldDims={(dims) => {
                    if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
                    setWorldDims(dims);
                    resetSimulation({ dims });
                  }}
                  seed={seed}
                  onChangeSeed={(s) => {
                    if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
                    setSeed(s);
                    resetSimulation({ seedVal: s });
                  }}
                  customObjects={customObjects}
                  selectedObjectId={selectedObjectId}
                  onSelectObject={setSelectedObjectId}
                  onAddObject={(obj) => setCustomObjects((prev) => [...prev, obj])}
                  onDeleteObject={handleDeleteObject}
                  onDuplicateObject={handleDuplicateObject}
                  onRegisterImportedMesh={(assetId, mesh) =>
                    setImportedMeshes((prev) => ({ ...prev, [assetId]: mesh }))
                  }
                  egoConfig={egoConfig}
                  onChangeEgoConfig={(cfg) => {
                    if (isRecordingDriveRef.current || recordingTransitionRef.current) return;
                    if (cfg.carrierType !== egoConfig.carrierType) {
                      handleSelectCarrier(cfg.carrierType, cfg);
                      return;
                    }
                    setEgoConfig(cfg);
                    if (cfg.mode === 'manual_drive') {
                      if (!drivingModeRef.current) {
                        void handleToggleDrivingMode();
                      }
                    } else {
                      if (drivingModeRef.current) setDrivingMode(false);
                      resetSimulation({ ego: cfg });
                    }
                  }}
                  lidarConfig={lidarConfig}
                  onChangeLidarConfig={(cfg) => { if (!isRecordingDrive && !recordingSaving) setLidarConfig(cfg); }}
                  imuConfig={imuConfig}
                  onChangeImuConfig={(cfg) => { if (!isRecordingDrive && !recordingSaving) setImuConfig(cfg); }}
                  onSaveProject={handleSaveProject}
                  onLoadProjectFile={handleLoadProjectFile}
                  onLog={(lvl, msg) => appendLog(lvl, msg)}
                  worldBackendId={worldBackendId}
                  onChangeWorldBackendId={(id) => {
                    setWorldBackendId(id);
                    appendLog('info', `已切换世界后端配置：${id}`);
                  }}
                  bridgeConnected={bridgeState.connected}
                  uavCollisionMode={uavCollisionMode}
                  onChangeUavCollisionMode={(m) => {
                    setUavCollisionMode(m);
                    physicsMgrRef.current?.setUavCollisionMode(m);
                    appendLog('info', `已更新 UAV 碰撞策略为 ${m}`);
                  }}
                />
                <ResizeGrip edge="left" label={locale === 'zh' ? '调整配置栏宽度' : 'Resize settings'} /></>
              )}

              <div className="relative flex min-w-0 flex-1 overflow-hidden">
                <div className="relative flex-1 overflow-hidden">
                  <Viewport3D
                    locale={locale}
                    scenePreset={scenePreset}
                    worldDims={worldDims}
                    environment={environment}
                    carrierType={egoConfig.carrierType}
                    drivingMode={drivingMode}
                    staticObjects={staticObjectsForViewport}
                    dynamicObjects={dynamicObjectsForViewport}
                    dynamicStates={fallbackDynStates}
                    selectedObjectId={selectedObjectId}
                    onSelectObject={setSelectedObjectId}
                    egoTruth={fallbackTruth}
                    latestScan={activeFrame?.scan ?? []}
                    dopplerSignConvention={lidarConfig.dopplerSignConvention}
                    lidarModality={lidarConfig.modality}
                    latestSlamOutput={activeFrame?.slamOutput ?? null}
                    sampledRaysWorld={sampledRaysWorld}
                    accumulatedMapPoints={accumulatedMapPoints}
                    reconstructedSurfels={reconstructedWorld?.surfels ?? []}
                    gtTrajectory={gtTrajectory}
                    estTrajectory={estTrajectory}
                    externalTrajectory={externalComparison?.poses}
                    plannedWaypoints={controllerRef.current.getPreviewPath()}
                    physicsDebugColliders={physicsDebugColliders}
                    physicsContactPoints={physicsTelemetry?.contactPoints ?? []}
                    layers={layers}
                    onUpdateLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
                    importedMeshes={importedMeshes}
                    zenMode={zenMode}
                    onToggleZenMode={() => setZenMode((v) => !v)}
                    simRunning={isRunning}
                    driveSamples={driveSamplesRef.current}
                    scanPeriodMs={targetMs}
                    hideTerrain={isModeledSite(scenePreset) || experimentMode !== 'synthetic_sim'}
                    onRenderFps={setRenderFps}
                    onAssetsHydrated={() => setAssetStats(globalAssetManager.getLoadedStats())}
                    customRouteWaypoints={routeWaypoints}
                    customRouteClosed={routeClosedLoop}
                    activeRouteWaypointIndex={routeActiveIdx}
                    routePickMode={routePickMode}
                    routeDefaultAltM={routeDefaultAltM}
                    onPickRoutePoint={handleAddRouteWaypoint}
                  />

                  {dualLidarOpen && (
                    <DualLidarComparePanel
                      locale={locale}
                      primaryConfig={lidarConfig}
                      secondaryConfig={secondaryLidarConfig}
                      primaryScan={activeFrame?.scan ?? []}
                      secondaryScan={secondaryScan}
                      onSelectSecondaryPreset={handleSelectSecondaryPreset}
                      onClose={() => setDualLidarOpen(false)}
                    />
                  )}

                  <DrivingHudOverlay
                    locale={locale}
                    drivingMode={drivingMode}
                    onExitDrivingMode={() => {
                      setDrivingMode(false);
                      setIsRunning(false);
                      keysPressedRef.current.clear();
                    }}
                    onResetCarrier={() => {
                      void handleResetCarrierPose();
                    }}
                    carrierType={egoConfig.carrierType}
                    onToggleCarrierType={(next) => handleSelectCarrier(next)}
                    egoTruth={fallbackTruth}
                    physicsTelemetry={physicsTelemetry}
                    latestSlamOutput={activeFrame?.slamOutput ?? null}
                    latestEval={activeFrame?.evaluation ?? null}
                    totalDistanceM={summary.totalDistanceM}
                    lidarRateHz={lidarConfig.scanRateHz}
                    staticObjects={staticObjectsForViewport}
                    dynamicStates={fallbackDynStates}
                    gtTrajectory={gtTrajectory}
                    estTrajectory={estTrajectory}
                    environment={environment}
                    onChangeEnvironment={(patch) => setEnvironment((prev) => ({ ...prev, ...patch }))}
                    isRecordingDrive={isRecordingDrive}
                    recordedDriveFramesCount={recordedDriveFramesCount}
                    onToggleRecordDrive={() => {
                      void handleToggleRecordDrive();
                    }}
                    hideMinimap={layers.multiViewportMode === 'triple_split'}
                    spawnPoints={SPAWN_POINTS_BY_PRESET[scenePreset] ?? []}
                    onTeleportToSpawn={(sp) => {
                      void handleTeleportToSpawn(sp);
                    }}
                  />
                </div>

                {layers.multiViewportMode === 'triple_split' && (
                  <AuxPointCloudViewport
                    layers={layers}
                    externalTrajectory={externalComparison?.poses}
                    dopplerSignConvention={lidarConfig.dopplerSignConvention}
                    lidarModality={lidarConfig.modality}
                    locale={locale}
                    egoTruth={fallbackTruth}
                    latestScan={activeFrame?.scan ?? []}
                    latestSlamOutput={activeFrame?.slamOutput ?? null}
                    latestEval={activeFrame?.evaluation ?? null}
                    accumulatedMapPoints={accumulatedMapPoints}
                    gtTrajectory={gtTrajectory}
                    estTrajectory={estTrajectory}
                    colorMode={layers.colorMode}
                  />
                )}
              </div>

              {showRightDock && !zenMode && (
                <><ResizeGrip edge="right" label={locale === 'zh' ? '调整评价栏宽度' : 'Resize metrics'} />
                <RightSlamPanel
                  locale={locale}
                  algorithmId={algorithmId}
                  onSelectAlgorithm={handleSelectAlgorithm}
                  slamParams={slamParams}
                  onChangeSlamParams={setSlamParams}
                  latestSlamOutput={activeFrame?.slamOutput ?? null}
                  latestEval={activeFrame?.evaluation ?? null}
                  summary={summary}
                  selectedObject={selectedObject}
                  onUpdateObject={handleUpdateObject}
                  onDuplicateObject={handleDuplicateObject}
                  onDeleteObject={handleDeleteObject}
                  compatibilityWarnings={compatWarnings}
                /></>
              )}
            </div>

            {!zenMode && (
              <>{!bottomCollapsed && <ResizeGrip edge="bottom" label={locale === 'zh' ? '调整时间轴高度' : 'Resize timeline'} />}
              <BottomTelemetryDock
                locale={locale}
                isRunning={isRunning}
                onToggleRun={() => setIsRunning((v) => !v)}
                onStepFrame={stepOneFrame}
                onReset={() => resetSimulation()}
                playbackSpeed={playbackSpeed}
                onChangePlaybackSpeed={setPlaybackSpeed}
                totalFrames={recordedFrames.length}
                viewFrameIndex={safeIdx}
                onScrubFrame={(idx) => {
                  setIsRunning(false);
                  setViewFrameIndex(idx);
                }}
                evaluations={evaluations}
                logs={logs}
                collapsed={bottomCollapsed}
                onToggleCollapsed={() => setBottomCollapsed((v) => !v)}
              /></>
            )}
          </div>
        )}

        {activeView === 'sensors' && (
          <SensorDesignerView
            locale={locale}
            lidarConfig={lidarConfig}
            onChangeLidarConfig={(nextCfg) => {
              setLidarConfig(nextCfg);
            }}
            onApplyAndGoToWorkbench={() => {
              setActiveView('workbench');
              resetSimulation();
            }}
            onCopyShareUrl={handleCopyShareUrl}
          />
        )}

        {activeView === 'datasets' && (
          <DatasetCenterView
            locale={locale}
            datasets={datasets}
            activeDatasetId={activeDatasetId}
            reconstructedWorld={reconstructedWorld}
            onAddDataset={handleAddDataset}
            persistedDatasets={persistedDatasets}
            recordingDatasetId={isRecordingDrive || recordingSaving ? recordingTemplateRef.current?.id : undefined}
            onLoadPersistedDataset={handleLoadPersistedDataset}
            onDeleteDataset={handleDeleteDataset}
            onPersistDataset={handlePersistDataset}
            storageNotice={storageNotice}
            onSelectDataset={setActiveDatasetId}
            onSetReconstructedWorld={setReconstructedWorld}
            onLaunchExperimentMode={(mode, dsId) => {
              const dataset = datasets.find((item) => item.id === dsId);
              if (!dataset?.frames.length) return;
              setDrivingMode(false);
              setActiveDatasetId(dsId);
              setExperimentMode(mode);
              setActiveView('workbench');
              resetSimulation({ mode, dataset });
            }}
          />
        )}

        {activeView === 'algorithms' && (
          <AlgorithmHubView
            locale={locale}
            plugins={algorithmPlugins}
            activeAlgorithmId={algorithmId}
            activeDatasetIntegrity={activeDataset?.integrity}
            bridgeConnected={bridgeState.connected}
            activeExternalPluginId={activeExternalPluginId}
            onActivateExternal={(plugin) => {
              setActiveExternalPluginId(plugin.id);
              setActiveView('export');
            }}
            onActivateBuiltin={(id) => {
              setActiveExternalPluginId(null);
              handleSelectAlgorithm(id);
              setActiveView('workbench');
            }}
            onAddPlugin={(p) => setAlgorithmPlugins((prev) => [...prev, p])}
            onDeletePlugin={(id) => setAlgorithmPlugins((prev) => prev.filter((p) => p.id !== id))}
            onPushPluginToBridge={handlePushPluginToBridge}
          />
        )}

        {activeView === 'experiments' && (
          <BatchExperimentView
            locale={locale}
            currentScene={scenePreset}
            seed={seed}
            lidarConfig={lidarConfig}
            imuConfig={imuConfig}
            egoConfig={egoConfig}
            slamParams={slamParams}
          />
        )}

        {activeView === 'export' && (
          <ExportAndAdapterView
            locale={locale}
            scenePreset={scenePreset}
            seed={seed}
            algorithmId={algorithmId}
            lidarConfig={lidarConfig}
            imuConfig={imuConfig}
            egoConfig={egoConfig}
            slamParams={slamParams}
            recordedFrames={recordedFrames}
            activeFrame={activeFrame}
            summary={summary}
            bridgeState={bridgeState}
            bridgeToken={bridgeToken}
            onChangeBridgeToken={setBridgeToken}
            onChangeBridgeUrl={(url) => {
              ++bridgeCheckId.current;
              setBridgeToken('');
              setBridgeState({ url, connected: false, checking: false, health: null, lastError: null, lastCheckedAt: null });
            }}
            onCheckBridge={handleCheckBridge}
            onSaveProject={handleSaveProject}
            selectedDataset={activeDataset ?? undefined}
            externalPlugins={algorithmPlugins.filter((plugin) => plugin.runtime !== 'builtin_ts')}
            selectedExternalPluginId={activeExternalPluginId}
            onExternalRunComplete={handleExternalRunComplete}
            onImportExternalTrajectory={handleImportExternalTrajectory}
            calibration={imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention)}
          />
        )}

        {activeView === 'docs' && (
          <DocsView
            locale={locale}
            onStartDrivingQuick={() => {
              setActiveView('workbench');
              if (!drivingModeRef.current) void handleToggleDrivingMode();
            }}
            onOpenSensorDesigner={() => setActiveView('sensors')}
          />
        )}
      </main>
    </div>
  );
}
