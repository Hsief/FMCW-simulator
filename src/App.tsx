import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  BookOpen,
  Car,
  Columns2,
  Cpu,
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
import {
  checkAlgorithmDatasetCompatibility,
  DEFAULT_ALGORITHM_PLUGINS,
  getBuiltinPluginById,
} from './core/algorithmRegistry';
import { globalAssetManager, type LoadedAssetStats } from './core/assetManager';
import { LocalBridgeClient, type BridgeConnectionState } from './core/bridgeClient';
import {
  CHALLENGE_DEFINITIONS,
  createChallengeState,
  stepChallengeState,
  type ChallengeId,
  type ChallengeRuntimeState,
} from './core/challenges';
import { computeDataHash, inspectDatasetIntegrity } from './core/dataset';
import { evaluateFrame, summarizeSequence } from './core/evaluation';
import {
  buildShareableProjectUrl,
  decodeShareableProjectHash,
  exportAccumulatedMapToPcd,
  exportImuToCsv,
  exportProjectSnapshotJson,
  exportRecordedSequenceJson,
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
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './core/physics';
import { computeRouteAutopilotInput } from './core/routePlanner';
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
import { evaluateTerrainHeight, SPAWN_POINTS_BY_PRESET, WORLD_PRESET_META, WorldChunkManager } from './core/world';
import { t, type Locale } from './i18n';

type TopViewId = 'workbench' | 'sensors' | 'datasets' | 'algorithms' | 'experiments' | 'export' | 'docs';
type AppMode = 'play' | 'research';

const INITIAL_PRESET: ScenePresetId = 'large_city';

function resolveInitialAppMode(): AppMode {
  if (typeof window === 'undefined') return 'play';
  const shared = decodeShareableProjectHash(window.location.hash);
  if (shared?.mode === 'research' || shared?.mode === 'play') return shared.mode;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'research') return 'research';
  return 'play';
}

function makeZeroTruth(frameIndex: number, timestamp: number, pose: Pose6D): GroundTruthState {
  return {
    frameIndex,
    timestamp,
    pose,
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
}

export default function App() {
  const [locale, setLocale] = useState<Locale>('en');
  const [appMode, setAppMode] = useState<AppMode>(() => resolveInitialAppMode());
  const [activeView, setActiveView] = useState<TopViewId>('workbench');
  const [experimentMode, setExperimentMode] = useState<ExperimentMode>('synthetic_sim');

  // World & Sensor configurations
  const [scenePreset, setScenePreset] = useState<ScenePresetId>(INITIAL_PRESET);
  const [worldDims, setWorldDims] = useState<WorldDimensionsConfig>({ ...WORLD_PRESET_META[INITIAL_PRESET].defaultDims });
  const [seed, setSeed] = useState<number>(2026);
  const [customObjects, setCustomObjects] = useState<SceneObject[]>(() =>
    buildDynamicActorsForPreset(INITIAL_PRESET, WORLD_PRESET_META[INITIAL_PRESET].defaultDims)
  );
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [importedMeshes, setImportedMeshes] = useState<Record<string, THREE.Object3D>>({});

  const [egoConfig, setEgoConfig] = useState<EgoMotionConfig>(() => createDefaultEgoConfig(INITIAL_PRESET));
  const [lidarConfig, setLidarConfig] = useState<FmcwLidarConfig>(() => createDefaultLidarConfig());
  const [imuConfig, setImuConfig] = useState<ImuConfig>(() => createDefaultImuConfig());
  const [algorithmId, setAlgorithmId] = useState<SlamAlgorithmId>('lidar_imu_fusion');
  const [slamParams, setSlamParams] = useState<SlamAlgorithmParams>(() => createDefaultSlamParams());

  // Datasets, Mode C/D Reconstruction, Algorithm Plugins, Local Bridge
  const [datasets, setDatasets] = useState<ManagedDataset[]>([]);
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

  // Workbench UI Layout & Viewport Layers
  const [showLeftDock, setShowLeftDock] = useState(true);
  const [showRightDock, setShowRightDock] = useState(true);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [zenMode, setZenMode] = useState(false);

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
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [recordedFrames, setRecordedFrames] = useState<RecordedFrame[]>([]);
  const [viewFrameIndex, setViewFrameIndex] = useState(0);
  const [sampledRaysWorld, setSampledRaysWorld] = useState<Float32Array>(() => new Float32Array(0));
  const [accumulatedMapPoints, setAccumulatedMapPoints] = useState<Float32Array>(() => new Float32Array(0));
  const [streamedStaticObjects, setStreamedStaticObjects] = useState<SceneObject[]>([]);
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([]);

  // Mutable simulation engine refs (never stale inside setInterval/step callbacks)
  const chunkMgrRef = useRef<WorldChunkManager>(new WorldChunkManager(INITIAL_PRESET, 2026, WORLD_PRESET_META[INITIAL_PRESET].defaultDims));
  const controllerRef = useRef<EgoTrajectoryController>(
    new EgoTrajectoryController(WORLD_PRESET_META[INITIAL_PRESET].defaultWaypoints, true, INITIAL_PRESET, 0)
  );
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
        enableGroundPlane: !(meta.hasTerrain && useDims.terrainAmplitudeM > 0.1),
      });

      const sp = opts?.spawnPose ?? prevTruthRef.current?.pose ?? { position: { x: 0, y: 0, z: 1.78 }, quaternion: quatIdentity() };
      const yaw = eulerZYXFromQuat(sp.quaternion).z;
      const groundZ = evaluateTerrainHeight(usePreset, sp.position.x, sp.position.y, meta.hasTerrain ? useDims.terrainAmplitudeM : 0);
      const bodyZ = useCarrier === 'uav' ? Math.max(6.0, sp.position.z) : groundZ + 0.86;
      phys.spawnEgo({ x: sp.position.x, y: sp.position.y, z: bodyZ }, yaw);
      phys.syncStaticWorld(
        chunkMgrRef.current,
        useObjects.filter((o) => !o.isDynamic),
        Math.max(lidarConfig.maxRange + 40, 140),
        1.6
      );
      phys.syncDynamicActors(useObjects.filter((o) => o.isDynamic));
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
      algo?: SlamAlgorithmId;
      params?: SlamAlgorithmParams;
      mode?: ExperimentMode;
      objects?: SceneObject[];
    }) => {
      setIsRunning(false);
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
      imuSimRef.current = new ImuSimulator(imuConfig);
      rngRef.current = new SeededRandom(useSeed);

      const initTruth = controllerRef.current.evaluateState(0, 0, useEgo);
      const { objects: chunkStatic } =
        useMode === 'reconstruct_rescan' || useMode === 'mixed_reality'
          ? { objects: [] as SceneObject[] }
          : chunkMgrRef.current.getObjectsInRadius(initTruth.pose.position, Math.max(lidarConfig.maxRange + 40, 140));
      lastStaticSigRef.current =
        chunkStatic.length === 0
          ? '0'
          : `${chunkStatic.length}:${chunkStatic[0].id}:${chunkStatic[chunkStatic.length - 1].id}`;
      setStreamedStaticObjects(chunkStatic);

      const solver = createSlamAlgorithm(useAlgo);
      const cal = imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention);
      if (solver.initialize) solver.initialize(cal, useParams);
      solver.reset(initTruth.pose, useParams);
      slamRef.current = solver;

      frameCounterRef.current = 0;
      prevTruthRef.current = null;
      prevEstPoseRef.current = null;

      // Immediately compute frame 0 so the 3D studio always renders live point clouds & geometry!
      const dt = 1 / Math.max(1, lidarConfig.scanRateHz);
      if ((useMode === 'real_replay' || useMode === 'real_perturbation') && activeDataset && activeDataset.frames.length > 0) {
        const df0 = activeDataset.frames[0];
        const pose0 = df0.referencePose ?? { position: { x: 0, y: 0, z: 1.5 }, quaternion: quatIdentity() };
        solver.reset(pose0, useParams);
        const truth0 = makeZeroTruth(0, df0.timestamp, pose0);
        if (df0.referenceVelocityWorld) truth0.velocityWorld = df0.referenceVelocityWorld;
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
          scanTruth: [],
          gtQuality: activeDataset.integrity.gtQuality,
        });
        setRecordedFrames([
          {
            frameIndex: 0,
            timestamp: df0.timestamp,
            truth: truth0,
            scan: df0.points,
            scanTruth: [],
            imuSamples: df0.imuSamples,
            slamOutput: out0,
            evaluation: ev0,
            dynamicObjectsSnapshot: [],
            gtQuality: activeDataset.integrity.gtQuality,
          },
        ]);
        setSampledRaysWorld(new Float32Array(0));
        setAccumulatedMapPoints(out0.mapPointsWorld ?? new Float32Array(0));
        frameCounterRef.current = 1;
        prevTruthRef.current = truth0;
        prevEstPoseRef.current = out0.pose;
        setViewFrameIndex(0);
        appendLog('info', `已重置并进入 ${useMode}（数据集：${activeDataset.name}，GT=${activeDataset.integrity.gtQuality}）`);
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
        trajectoryController: controllerRef.current,
        egoConfig: useEgo,
        sceneObjects: simSceneObjs,
        lidarConfig,
        rng: rngRef.current,
        terrainPreset: usePreset,
        terrainAmpM: useDims.terrainAmplitudeM,
        reconstructedSurfels:
          useMode === 'reconstruct_rescan' || useMode === 'mixed_reality' ? reconstructedWorld?.surfels : undefined,
        disableFlatGround: useMode === 'reconstruct_rescan' || useMode === 'mixed_reality',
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

  // Initial boot frame 0 + URL `#share=...` restore + auto-activate Play Mode Rapier3D driving
  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    const shared = typeof window !== 'undefined' ? decodeShareableProjectHash(window.location.hash) : null;
    if (shared) {
      const meta = WORLD_PRESET_META[shared.scene] ?? WORLD_PRESET_META[INITIAL_PRESET];
      const dims = { ...meta.defaultDims };
      const actors = buildDynamicActorsForPreset(shared.scene, dims);
      const restoredEgo: EgoMotionConfig = {
        ...createDefaultEgoConfig(shared.scene),
        carrierType: shared.carrier,
        mode: shared.trajMode,
        targetSpeed: shared.speed,
      };
      const restoredLidar: FmcwLidarConfig = {
        ...createDefaultLidarConfig(),
        ...shared.lidar,
      };
      setScenePreset(shared.scene);
      setWorldDims(dims);
      setSeed(shared.seed);
      setCustomObjects(actors);
      setEnvironment({ timeOfDay: shared.tod, weather: shared.weather });
      setEgoConfig(restoredEgo);
      setLidarConfig(restoredLidar);
      setAlgorithmId(shared.alg);
      setAppMode(shared.mode);
      if (shared.blindDriving) {
        setLayers((prev) => ({ ...prev, sceneMode: 'hidden', showLiveScan: true, colorMode: 'doppler', pointSize: 0.42 }));
      }
      resetSimulation({
        preset: shared.scene,
        dims,
        seedVal: shared.seed,
        ego: restoredEgo,
        algo: shared.alg,
        objects: actors,
        mode: 'synthetic_sim',
      });
      if (shared.mode === 'play') {
        void syncPhysicsWorldFromCurrentScene({
          preset: shared.scene,
          dims,
          carrier: shared.carrier,
          objects: actors,
        }).then(() => {
          setDrivingMode(true);
          setIsRunning(true);
          setLayers((prev) => ({
            ...prev,
            cameraMode: 'third_person',
            sceneMode: shared.blindDriving ? 'hidden' : prev.sceneMode,
          }));
        });
      }
      appendLog('info', `Restored shared simulation from URL (#share) · scene=${shared.scene}`);
      return;
    }

    resetSimulation();
    if (appModeRef.current === 'play') {
      void syncPhysicsWorldFromCurrentScene().then(() => {
        setDrivingMode(true);
        setIsRunning(true);
        setLayers((prev) => ({ ...prev, cameraMode: 'third_person' }));
      });
    }
  }, [resetSimulation, syncPhysicsWorldFromCurrentScene, appendLog]);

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
        `已进入 Rapier3D 120Hz 刚体物理驾驶模式 (${egoConfig.carrierType === 'uav' ? '6-DOF UAV' : '自动驾驶车辆'}) · W/S/A/D 驾驶 · C 切视角 · R 重置 · Esc 退出`
      );
    } catch (err) {
      appendLog('error', `无法进入驾驶模式：${err instanceof Error ? err.message : String(err)}`);
    }
  }, [syncPhysicsWorldFromCurrentScene, egoConfig.carrierType, appendLog]);

  const handleResetCarrierPose = useCallback(async () => {
    setRouteAutopilotActive(false);
    routeAutopilotActiveRef.current = false;
    setRouteActiveIdx(0);
    routeActiveIdxRef.current = 0;
    setRouteCompleted(false);
    const phys = physicsMgrRef.current;
    if (phys) {
      const meta = WORLD_PRESET_META[scenePreset];
      const gz = evaluateTerrainHeight(scenePreset, 0, 0, meta.hasTerrain ? worldDims.terrainAmplitudeM : 0);
      phys.spawnEgo({ x: 0, y: 0, z: egoConfig.carrierType === 'uav' ? 8.0 : gz + 0.86 }, 0);
      phys.clearCollisionCounters();
      setPhysicsTelemetry(phys.getTelemetry());
      setPhysicsDebugColliders(phys.getColliderDebugItems(120));
      appendLog('info', 'Carrier rigid-body pose reset to origin (0, 0)');
    } else {
      resetSimulation();
    }
  }, [scenePreset, worldDims.terrainAmplitudeM, egoConfig.carrierType, resetSimulation, appendLog]);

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
    [syncRouteToEgoConfig, appendLog]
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
      try {
        const nextCarrier = sp.recommendedCarrier ?? egoConfig.carrierType;
        if (nextCarrier !== egoConfig.carrierType) {
          setEgoConfig((prev) => ({ ...prev, carrierType: nextCarrier }));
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
    [egoConfig.carrierType, syncPhysicsWorldFromCurrentScene, appendLog]
  );

  // Drive-to-Dataset Recording (locks raw scans, IMU, physics GT + FNV-1a hash into Dataset Center!)
  const handleToggleRecordDrive = useCallback(async () => {
    if (!isRecordingDriveRef.current) {
      recordedDriveBufferRef.current = [];
      setRecordedDriveFramesCount(0);
      setIsRecordingDrive(true);
      if (!drivingModeRef.current) {
        await handleToggleDrivingMode();
      } else if (!isRunning) {
        setIsRunning(true);
      }
      appendLog('info', '开始录制实时驾驶数据集（记录原始 4D FMCW 点云 + IMU + Rapier3D 物理真值）');
      return;
    }

    // Stop recording & lock immutable ManagedDataset into Dataset Center
    setIsRecordingDrive(false);
    const frames = recordedDriveBufferRef.current;
    if (frames.length < 2) {
      appendLog('warn', '录制帧数不足（至少需要 2 帧），未保存数据集');
      return;
    }

    const worldCoords: number[] = [];
    let totalPoints = 0;
    for (const f of frames) {
      totalPoints += f.points.length;
      const p0 = f.referencePose?.position ?? { x: 0, y: 0, z: 0 };
      const q = f.referencePose?.quaternion ?? quatIdentity();
      for (let i = 0; i < f.points.length; i += 2) {
        const pt = f.points[i];
        const w = quatRotateVec(q, pt);
        worldCoords.push(p0.x + w.x, p0.y + w.y, p0.z + w.z);
      }
    }
    const accumArr = new Float32Array(worldCoords);
    const dataHash = computeDataHash(accumArr);
    const integrity = inspectDatasetIntegrity({
      frames,
      hasIntensity: true,
      hasDoppler: true,
      hasPerPointTimestamp: true,
      hasRing: true,
    });
    const durationSec = Math.max(0.1, frames[frames.length - 1].timestamp - frames[0].timestamp);
    const tsTag = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
    const newDs: ManagedDataset = {
      id: `ds_drive_${scenePreset}_${Date.now()}`,
      name: `驾驶录制_${WORLD_PRESET_META[scenePreset].nameZh}_${frames.length}帧_${tsTag}`,
      sourceFormat: 'recorded_drive',
      createdAt: new Date().toISOString(),
      readOnly: true,
      dataHash,
      frameCount: frames.length,
      totalPoints,
      durationSec,
      integrity,
      frames,
      accumulatedPointsWorld: accumArr,
      calibration: imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention),
    };

    setDatasets((prev) => [newDs, ...prev]);
    setActiveDatasetId(newDs.id);
    recordedDriveBufferRef.current = [];
    setRecordedDriveFramesCount(0);
    appendLog(
      'info',
      `驾驶数据集已锁定并保存至【数据中心】：${newDs.name} (${frames.length} 帧，${totalPoints} 点，Hash=${dataHash})`
    );
  }, [handleToggleDrivingMode, isRunning, scenePreset, lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention, appendLog]);

  // Clean Keyboard Input & Focus Isolation (never hijacks inputs; clears held keys on blur/visibilitychange!)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const camCycleOrder: CameraMode[] = ['third_person', 'first_person', 'lidar_view', 'top_down', 'god'];

    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' && drivingModeRef.current && appModeRef.current === 'research') {
        e.preventDefault();
        setDrivingMode(false);
        setIsRunning(false);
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
    const cal = imuSimRef.current.getNominalCalibration(lidarConfig.scanRateHz, lidarConfig.dopplerSignConvention);

    // Mode A / Mode B: Stream real or perturbed dataset frames directly
    if ((experimentMode === 'real_replay' || experimentMode === 'real_perturbation') && activeDataset) {
      if (fIdx >= activeDataset.frames.length) {
        setIsRunning(false);
        appendLog('info', `真实数据集回放完毕（共 ${activeDataset.frames.length} 帧）`);
        return;
      }
      const df = activeDataset.frames[fIdx];
      const pose = df.referencePose ?? prevEstPoseRef.current ?? { position: { x: 0, y: 0, z: 1.5 }, quaternion: quatIdentity() };
      const truth = makeZeroTruth(fIdx, df.timestamp, pose);
      if (df.referenceVelocityWorld) truth.velocityWorld = df.referenceVelocityWorld;

      const out = slamRef.current.processFrame({
        frameIndex: fIdx,
        timestamp: df.timestamp,
        dt: Math.max(0.02, fIdx > 0 ? df.timestamp - activeDataset.frames[fIdx - 1].timestamp : dt),
        scan: df.points,
        imuSamples: df.imuSamples,
        calibration: cal,
      });

      const ev = evaluateFrame({
        truth,
        prevTruth: prevTruthRef.current,
        slamOutput: out,
        prevEstPose: prevEstPoseRef.current,
        scanTruth: [],
        gtQuality: activeDataset.integrity.gtQuality,
      });

      const rec: RecordedFrame = {
        frameIndex: fIdx,
        timestamp: df.timestamp,
        truth,
        scan: df.points,
        scanTruth: [],
        imuSamples: df.imuSamples,
        slamOutput: out,
        evaluation: ev,
        dynamicObjectsSnapshot: [],
        gtQuality: activeDataset.integrity.gtQuality,
      };
      setRecordedFrames((prev) => [...prev, rec]);
      setViewFrameIndex(fIdx);
      setSampledRaysWorld(new Float32Array(0));
      if (out.mapPointsWorld) setAccumulatedMapPoints(out.mapPointsWorld);
      frameCounterRef.current = fIdx + 1;
      prevTruthRef.current = truth;
      prevEstPoseRef.current = out.pose;
      return;
    }

    // Interactive Rapier3D 120Hz Rigid-Body Physics Driving Mode (true forces, CCD, real collisions, live SLAM & recording!)
    if (drivingModeRef.current && physicsMgrRef.current) {
      const phys = physicsMgrRef.current;
      const k = keysPressedRef.current;
      const vBody = phys.getEgoGroundTruthState(fIdx, fIdx * dt).velocityBody;
      const fwdVel = vBody.x;

      const wantAccel = k.has('w') || k.has('arrowup');
      const wantDecelOrRev = k.has('s') || k.has('arrowdown');
      let throttleVal = wantAccel ? 1 : 0;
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
          egoTruth: preTruth,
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
      const substeps = Math.max(1, Math.round(dt / phys.fixedDt));
      phys.stepFixedSubsteps(substeps, driveInput);

      const truth = phys.getEgoGroundTruthState(fIdx, tSec, true);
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
        physicsDynamicStates: dynStates,
        usePhysicsEgoKinematics: true,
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
          physicsDynamicStates: dynStates,
          usePhysicsEgoKinematics: true,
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
        scanClean: scanRes.scanClean,
        scanTruth: scanRes.truth,
        imuSamples,
        slamOutput: out,
        evaluation: ev,
        dynamicObjectsSnapshot: dynStates,
        gtQuality: 'exact_gt',
      };

      if (isRecordingDriveRef.current) {
        recordedDriveBufferRef.current.push({
          frameIndex: recordedDriveBufferRef.current.length,
          timestamp: tSec,
          points: scanRes.scan,
          imuSamples,
          referencePose: truth.pose,
          referenceVelocityWorld: truth.velocityWorld,
        });
        setRecordedDriveFramesCount(recordedDriveBufferRef.current.length);
      }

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
      disableFlatGround: experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality',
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

    setRecordedFrames((prev) => [...prev, rec]);
    setViewFrameIndex(fIdx);
    setSampledRaysWorld(scanRes.sampledRaysWorld);
    if (out.mapPointsWorld) setAccumulatedMapPoints(out.mapPointsWorld);

    frameCounterRef.current = fIdx + 1;
    prevTruthRef.current = truth;
    prevEstPoseRef.current = out.pose;
  }, [lidarConfig, experimentMode, activeDataset, egoConfig, customObjects, scenePreset, worldDims.terrainAmplitudeM, reconstructedWorld, appendLog]);

  // Non-overlapping simulation scheduler (never stacks ticks on software WebGL or heavy scenes; zero ray decimation)
  useEffect(() => {
    if (!isRunning) return;
    let cancelled = false;
    let timerId = 0;
    const baseMs = 1000 / Math.max(1, lidarConfig.scanRateHz);
    const targetMs = Math.max(22, Math.round(baseMs / Math.max(0.25, playbackSpeed)));
    const isSwGl =
      typeof document !== 'undefined' &&
      document.querySelector('canvas[data-software-gl="1"]') !== null;

    const tick = () => {
      if (cancelled) return;
      const t0 = performance.now();
      stepOneFrame();
      const elapsed = performance.now() - t0;
      const minYield = isSwGl ? 160 : 12;
      const nextDelay = Math.max(minYield, Math.round(targetMs - elapsed));
      if (!cancelled) {
        timerId = window.setTimeout(tick, nextDelay);
      }
    };
    timerId = window.setTimeout(tick, isSwGl ? 180 : Math.min(40, targetMs));
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isRunning, playbackSpeed, lidarConfig.scanRateHz, stepOneFrame]);

  // Handlers for scene preset switch, Dual Mode, Challenges, Project Share, object CRUD, local bridge
  const handleSelectScenePreset = (preset: ScenePresetId) => {
    const meta = WORLD_PRESET_META[preset];
    const dims = { ...meta.defaultDims };
    const newActors = buildDynamicActorsForPreset(preset, dims);
    const newEgo = createDefaultEgoConfig(preset);
    setScenePreset(preset);
    setWorldDims(dims);
    setCustomObjects(newActors);
    setSelectedObjectId(null);
    setEgoConfig(newEgo);
    setExperimentMode('synthetic_sim');
    setActiveChallenge(null);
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
        spawnPose: { position: { x: 0, y: 0, z: newEgo.carrierType === 'uav' ? 12 : 1.78 }, quaternion: quatIdentity() },
      }).then(() => {
        setDrivingMode(true);
        setIsRunning(true);
      });
    }
  };

  const handleSwitchAppMode = useCallback(
    async (nextMode: AppMode) => {
      setAppMode(nextMode);
      if (nextMode === 'play') {
        setActiveView('workbench');
        setExperimentMode('synthetic_sim');
        if (!physicsMgrRef.current) {
          await syncPhysicsWorldFromCurrentScene();
        }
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
        keysPressedRef.current.clear();
      }
    },
    [syncPhysicsWorldFromCurrentScene]
  );

  const handleStartChallenge = useCallback(
    async (id: ChallengeId) => {
      const def = CHALLENGE_DEFINITIONS[id];
      const meta = WORLD_PRESET_META[def.scenePreset];
      const dims = { ...meta.defaultDims };
      const actors = buildDynamicActorsForPreset(def.scenePreset, dims);
      const nextEgo: EgoMotionConfig = {
        ...createDefaultEgoConfig(def.scenePreset),
        carrierType: def.carrierType,
      };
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
      ...orig,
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

  const handleSaveProject = () => {
    const json = exportProjectSnapshotJson({
      schemaVersion: '2.1',
      savedAt: new Date().toISOString(),
      experimentMode,
      appMode,
      scenePreset,
      seed,
      worldDims,
      environment,
      customSceneObjects: customObjects,
      egoConfig,
      lidarConfig,
      secondaryLidarConfig,
      imuConfig,
      algorithmId,
      slamParams,
    });
    triggerTextDownload(`fmcw_studio_${scenePreset}_seed${seed}.fmcwproj.json`, json, 'application/json');
    appendLog('info', `已导出工程快照 .fmcwproj.json (v2.1)`);
  };

  const handleLoadProjectFile = async (file: File) => {
    try {
      const snap = parseProjectSnapshotJson(await file.text());
      setExperimentMode(snap.experimentMode);
      setScenePreset(snap.scenePreset);
      setSeed(snap.seed);
      setWorldDims(snap.worldDims);
      if (snap.environment) setEnvironment(snap.environment);
      if (snap.secondaryLidarConfig) setSecondaryLidarConfig(snap.secondaryLidarConfig);
      setCustomObjects(snap.customSceneObjects ?? []);
      setEgoConfig(snap.egoConfig);
      setLidarConfig(snap.lidarConfig);
      setImuConfig(snap.imuConfig);
      setAlgorithmId(snap.algorithmId);
      setSlamParams(snap.slamParams);
      resetSimulation({
        preset: snap.scenePreset,
        dims: snap.worldDims,
        seedVal: snap.seed,
        objects: snap.customSceneObjects ?? [],
        ego: snap.egoConfig,
        algo: snap.algorithmId,
        params: snap.slamParams,
        mode: snap.experimentMode,
      });
      appendLog('info', `已恢复工程快照 ${file.name}`);
    } catch (err) {
      appendLog('error', `恢复项目失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCheckBridge = async () => {
    setBridgeState((prev) => ({ ...prev, checking: true }));
    const client = new LocalBridgeClient(bridgeState.url, bridgeToken);
    const res = await client.checkHealth(2000);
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
  const gtTrajectory = useMemo(() => recordedFrames.map((f) => f.truth.pose), [recordedFrames]);
  const estTrajectory = useMemo(() => recordedFrames.map((f) => f.slamOutput.pose), [recordedFrames]);

  const gtQuality: GroundTruthQuality = activeFrame?.gtQuality ?? 'exact_gt';
  const summary = useMemo(
    () =>
      summarizeSequence({
        algorithmId,
        algorithmName: algorithmId,
        evaluations,
        gtPositions,
        estPositions,
        degenerateFlags: recordedFrames.map((f) => f.slamOutput.isDegenerate),
        loopClosuresCount: recordedFrames.filter((f) => !!f.slamOutput.loopClosure).length,
        gtQuality,
        alignmentMode: 'none',
        dataHash: activeDataset?.dataHash ?? `seed_${seed}`,
        lastDopplerResiduals: activeFrame?.slamOutput.pointResiduals,
      }),
    [algorithmId, evaluations, gtPositions, estPositions, recordedFrames, gtQuality, activeDataset, seed, activeFrame]
  );

  const staticObjectsForViewport = useMemo(() => {
    if (experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality') return [];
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

  // PLAY MODE: Clean Full-Screen Interactive 4D LiDAR Driving & Challenge Sandbox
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
          dynamicStates={fallbackDynStates}
          selectedObjectId={selectedObjectId}
          onSelectObject={setSelectedObjectId}
          egoTruth={fallbackTruth}
          latestScan={activeFrame?.scan ?? []}
          latestSlamOutput={activeFrame?.slamOutput ?? null}
          sampledRaysWorld={sampledRaysWorld}
          accumulatedMapPoints={accumulatedMapPoints}
          reconstructedSurfels={reconstructedWorld?.surfels ?? []}
          gtTrajectory={gtTrajectory}
          estTrajectory={estTrajectory}
          plannedWaypoints={controllerRef.current.getPreviewPath()}
          physicsDebugColliders={physicsDebugColliders}
          physicsContactPoints={physicsTelemetry?.contactPoints ?? []}
          layers={layers}
          onUpdateLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
          importedMeshes={importedMeshes}
          zenMode={true}
          onToggleZenMode={() => {}}
          simRunning={isRunning}
          playMode={true}
          onRenderFps={setRenderFps}
          onAssetsHydrated={() => setAssetStats(globalAssetManager.getLoadedStats())}
          customRouteWaypoints={routeWaypoints}
          customRouteClosed={routeClosedLoop}
          activeRouteWaypointIndex={routeActiveIdx}
          routePickMode={routePickMode}
          routeDefaultAltM={routeDefaultAltM}
          onPickRoutePoint={handleAddRouteWaypoint}
        />

        <PlayModeHud
          locale={locale}
          onToggleLocale={() => setLocale((l) => (l === 'zh' ? 'en' : 'zh'))}
          onSwitchToResearch={() => {
            void handleSwitchAppMode('research');
          }}
          scenePreset={scenePreset}
          onSelectScene={handleSelectScenePreset}
          carrierType={egoConfig.carrierType}
          onSelectCarrier={(nextType) => {
            const nextEgo = { ...egoConfig, carrierType: nextType };
            setEgoConfig(nextEgo);
            if (physicsMgrRef.current) {
              physicsMgrRef.current.setCarrierType(nextType, uavCollisionMode);
              setPhysicsTelemetry(physicsMgrRef.current.getTelemetry());
              setPhysicsDebugColliders(physicsMgrRef.current.getColliderDebugItems(120));
            }
          }}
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
          sessionFramesCount={recordedFrames.length}
          mapPointCount={Math.floor(accumulatedMapPoints.length / 3)}
          onToggleRecordDrive={() => {
            void handleToggleRecordDrive();
          }}
          onExportRecordedDataset={() => {
            const payload = exportRecordedSequenceJson({
              scenePreset,
              seed,
              lidarConfig,
              imuConfig,
              egoConfig,
              frames: recordedFrames,
            });
            triggerTextDownload(
              `fmcw_sim_${scenePreset}_${recordedFrames.length}frames.fmcw4d.json`,
              payload,
              'application/json'
            );
            appendLog('info', `已导出 4D 采集序列数据集 (${recordedFrames.length} 帧)`);
          }}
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
            const gtTum = exportTrajectoryToTum(
              recordedFrames.map((f) => ({ timestamp: f.timestamp, pose: f.truth.pose })),
              `FMCW-Sim Ground-Truth Trajectory (${scenePreset})`
            );
            const estTum = exportTrajectoryToTum(
              recordedFrames.map((f) => ({ timestamp: f.timestamp, pose: f.slamOutput.pose })),
              `FMCW-Sim SLAM Estimated Trajectory (${algorithmId})`
            );
            triggerTextDownload(`fmcw_gt_${scenePreset}.tum`, gtTum, 'text/plain');
            triggerTextDownload(`fmcw_slam_${scenePreset}.tum`, estTum, 'text/plain');
            appendLog('info', `已导出 GT 与 SLAM 轨迹 .TUM (${recordedFrames.length} 位姿)`);
          }}
          onExportImuCsv={() => {
            const allImu = recordedFrames.flatMap((f) => f.imuSamples);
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
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#080B12] text-slate-100">
      {/* Clean Single-Line 3-Zone Research Top Bar */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0A0E17] px-3 select-none">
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

          {activeView === 'workbench' && !zenMode && (
            <div className="ml-1 flex items-center gap-1 border-l border-slate-800 pl-2">
              <button
                type="button"
                onClick={() => setShowLeftDock((v) => !v)}
                className={`rounded p-1 ${showLeftDock ? 'bg-slate-800 text-cyan-300' : 'text-slate-500 hover:text-slate-200'}`}
                title="切换左侧配置面板"
              >
                <PanelLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowRightDock((v) => !v)}
                className={`rounded p-1 ${showRightDock ? 'bg-slate-800 text-cyan-300' : 'text-slate-500 hover:text-slate-200'}`}
                title="切换右侧评估面板"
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
                onClick={() => setActiveView(item.id)}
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

      {/* Main Content Workspace */}
      <main className="flex flex-1 overflow-hidden">
        {activeView === 'workbench' && (
          <div className="flex h-full w-full flex-col overflow-hidden">
            <div className="flex flex-1 overflow-hidden">
              {showLeftDock && !zenMode && (
                <LeftConfigPanel
                  locale={locale}
                  experimentMode={experimentMode}
                  onChangeExperimentMode={(mode) => {
                    setExperimentMode(mode);
                    resetSimulation({ mode });
                  }}
                  scenePreset={scenePreset}
                  onSelectScenePreset={handleSelectScenePreset}
                  worldDims={worldDims}
                  onChangeWorldDims={(dims) => {
                    setWorldDims(dims);
                    resetSimulation({ dims });
                  }}
                  seed={seed}
                  onChangeSeed={(s) => {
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
                  onChangeLidarConfig={setLidarConfig}
                  imuConfig={imuConfig}
                  onChangeImuConfig={setImuConfig}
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
              )}

              <div className="relative flex flex-1 overflow-hidden">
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
                    latestSlamOutput={activeFrame?.slamOutput ?? null}
                    sampledRaysWorld={sampledRaysWorld}
                    accumulatedMapPoints={accumulatedMapPoints}
                    reconstructedSurfels={reconstructedWorld?.surfels ?? []}
                    gtTrajectory={gtTrajectory}
                    estTrajectory={estTrajectory}
                    plannedWaypoints={controllerRef.current.getPreviewPath()}
                    physicsDebugColliders={physicsDebugColliders}
                    physicsContactPoints={physicsTelemetry?.contactPoints ?? []}
                    layers={layers}
                    onUpdateLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
                    importedMeshes={importedMeshes}
                    zenMode={zenMode}
                    onToggleZenMode={() => setZenMode((v) => !v)}
                    simRunning={isRunning}
                    hideTerrain={experimentMode === 'reconstruct_rescan' || experimentMode === 'mixed_reality'}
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
                    onToggleCarrierType={(nextType) => {
                      const nextEgo = { ...egoConfig, carrierType: nextType };
                      setEgoConfig(nextEgo);
                      if (physicsMgrRef.current) {
                        physicsMgrRef.current.setCarrierType(nextType, uavCollisionMode);
                        setPhysicsTelemetry(physicsMgrRef.current.getTelemetry());
                        setPhysicsDebugColliders(physicsMgrRef.current.getColliderDebugItems(120));
                      }
                      appendLog('info', `载体物理模型已切换为 ${nextType === 'uav' ? '6-DOF UAV 无人机' : '地面自动驾驶车辆'}`);
                    }}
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
                />
              )}
            </div>

            {!zenMode && (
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
              />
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
            onAddDataset={(ds) => setDatasets((prev) => [ds, ...prev.filter((d) => d.id !== ds.id)])}
            onSelectDataset={setActiveDatasetId}
            onSetReconstructedWorld={setReconstructedWorld}
            onLaunchExperimentMode={(mode, dsId) => {
              setActiveDatasetId(dsId);
              setExperimentMode(mode);
              setActiveView('workbench');
              setTimeout(() => resetSimulation({ mode }), 10);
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
            onActivateBuiltin={(id) => {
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
            onChangeBridgeUrl={(url) => setBridgeState((prev) => ({ ...prev, url }))}
            onCheckBridge={handleCheckBridge}
            onSaveProject={handleSaveProject}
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
