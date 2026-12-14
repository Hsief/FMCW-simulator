import { DriveView, ChaseAngles } from '../core/driveView';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { SoftwareViewport } from './SoftwareViewport';
import { DopplerLegend } from './DopplerLegend';
import { dopplerRangeRate, hasDopplerMeasurement, pointDopplerDisplayColor } from '../core/dopplerDisplay';
import { isHillSite } from '../core/hillSites';
import { MeshBvhRegistry } from '../core/meshBvh';
import { meshRelief } from '../core/meshRelief';
import { builtInAssetId, isPackagedSite, isIndoorSite } from '../core/modeledSites';
import { chaseView, contactShadow, loadCarrier, type CarrierRig } from '../core/carrierMesh';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  Camera,
  Columns3,
  Eye,
  Maximize2,
  Minimize2,
  Ruler,
  X,
} from 'lucide-react';
import { globalAssetManager, QUALITY_TIER_SPECS } from '../core/assetManager';
import {
  buildAnimatedWaterMesh,
  buildHighFidelityObjectMesh,
  buildUrbanRoadNetworkMesh,
  createSkyDomeMesh,
  disposeObject3DResources,
  getEnvironmentLightingSpec,
  getRealTerrainRockTexture,
  hydrateRealPbrAssets,
} from '../core/pbrAssets';
import { evaluateTerrainHeight, WORLD_PRESET_META } from '../core/world';
import type {
  CameraMode,
  CarrierType,
  DopplerSignConvention,
  GroundTruthState,
  LidarModality,
  LidarPoint,
  ObjectStateAtTime,
  PhysicsColliderDebugItem,
  PointColorMode,
  Pose6D,
  ReconstructedSurfel,
  SceneObject,
  ScenePresetId,
  SlamOutput,
  Vec3,
  ViewportLayers,
  VisualQualityTier,
  WorldDimensionsConfig,
  WorldEnvironmentConfig,
} from '../core/types';
import { t, type Locale } from '../i18n';

export interface Viewport3DProps {
  locale: Locale;
  scenePreset: ScenePresetId;
  worldDims: WorldDimensionsConfig;
  environment: WorldEnvironmentConfig;
  carrierType: CarrierType;
  carrierRig?: CarrierRig;
  drivingMode: boolean;
  staticObjects: SceneObject[];
  dynamicObjects: SceneObject[];
  dynamicStates: ObjectStateAtTime[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  egoTruth: GroundTruthState;
  latestScan: LidarPoint[];
  dopplerSignConvention?: DopplerSignConvention;
  lidarModality?: LidarModality;
  showDopplerLegend?: boolean;
  latestSlamOutput: SlamOutput | null;
  sampledRaysWorld: Float32Array;
  accumulatedMapPoints: Float32Array;
  reconstructedSurfels: ReconstructedSurfel[];
  gtTrajectory: Pose6D[];
  estTrajectory: Pose6D[];
  externalTrajectory?: Pose6D[];
  plannedWaypoints: Vec3[];
  physicsDebugColliders?: PhysicsColliderDebugItem[];
  physicsContactPoints?: Vec3[];
  layers: ViewportLayers;
  onUpdateLayers: (patch: Partial<ViewportLayers>) => void;
  importedMeshes: Record<string, THREE.Object3D>;
  zenMode: boolean;
  onToggleZenMode: () => void;
  simRunning: boolean;
  driveSamples?: readonly GroundTruthState[];
  scanPeriodMs?: number;
  hideTerrain?: boolean;
  playMode?: boolean;
  onRenderFps?: (fps: number) => void;
  onAssetsHydrated?: () => void;
  customRouteWaypoints?: Vec3[];
  customRouteClosed?: boolean;
  activeRouteWaypointIndex?: number;
  routePickMode?: boolean;
  routeDefaultAltM?: number;
  onPickRoutePoint?: (pt: Vec3) => void;
}

/** Scientific perceptual colormap helpers */
function colorTurbo(val01: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, val01));
  const r = Math.max(0, Math.min(1, 0.135 + x * (4.615 + x * (-42.66 + x * (132.13 + x * (-152.94 + x * 59.28))))));
  const g = Math.max(0, Math.min(1, 0.091 + x * (2.264 + x * (14.02 + x * (-32.21 + x * (18.92 - x * 3.16))))));
  const b = Math.max(0, Math.min(1, 0.106 + x * (12.75 + x * (-60.58 + x * (110.36 + x * (-89.9 + x * 27.34))))));
  return [r, g, b];
}

function colorPoint(
  pt: LidarPoint,
  residual: number,
  isDynamic: boolean,
  mode: PointColorMode,
  scanPeriod: number,
  modality?: LidarModality,
): [number, number, number] {
  if (mode === 'doppler') {
    return pointDopplerDisplayColor(pt, modality);
  }
  if (mode === 'height') {
    return colorTurbo((pt.z + 2.5) / 18.0);
  }
  if (mode === 'range') {
    return colorTurbo(1 - Math.min(1, pt.range / 110));
  }
  if (mode === 'intensity') {
    const v = Math.max(0.15, Math.min(1, pt.intensity * 1.15));
    return [v * 0.65, v * 0.92, v];
  }
  if (mode === 'time') {
    return colorTurbo(scanPeriod > 1e-4 ? pt.timeOffset / scanPeriod : 0);
  }
  if (isDynamic) return [1.0, 0.25, 0.35];
  return colorTurbo(Math.min(1, residual / 1.5));
}

/** Build a lightweight 3D rain streak overlay centered on Ego */
function buildRainStreaks(): THREE.LineSegments {
  const count = 420;
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const rx = (Math.random() - 0.5) * 90;
    const ry = (Math.random() - 0.5) * 90;
    const rz = 1 + Math.random() * 28;
    positions[i * 6] = rx;
    positions[i * 6 + 1] = ry;
    positions[i * 6 + 2] = rz;
    positions[i * 6 + 3] = rx - 0.18;
    positions[i * 6 + 4] = ry - 0.08;
    positions[i * 6 + 5] = rz - 1.45;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#BAE6FD', transparent: true, opacity: 0.42 });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  return lines;
}

// Keep recording, physics, and dataset workflows usable on machines with no WebGL 2.
export function Viewport3D(props: Viewport3DProps) {
  const [backend] = useState(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'canvas';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu) ? 'software' : 'gpu';
    } catch { return 'canvas'; }
  });
  // Dense hill meshes are exceptionally slow in emulated WebGL. The
  // dedicated CPU rasterizer uses the same textured mesh in play mode.
  const useCpuHill = backend === 'software' && props.playMode && isHillSite(props.scenePreset)
    && props.layers.cameraMode === 'third_person' && props.layers.sceneMode === 'solid'
    && new URLSearchParams(window.location.search).get('renderer') !== 'webgl';
  const webgl = backend !== 'canvas' && !useCpuHill;
  const [rig, setRig] = useState<CarrierRig>();
  const [failed, setFailed] = useState<CarrierType>();
  const type = props.carrierType;
  useEffect(() => {
    let active = true;
    setFailed(undefined);
    loadCarrier(type).then(next => { if (active) setRig(next); })
      .catch(error => {
        if (!active) return;
        setFailed(type);
        console.error('Carrier GLB load failed', type, error);
      });
    return () => { active = false; };
  }, [type]);
  const carrierRig = rig?.type === type ? rig : undefined;
  const id = builtInAssetId(props.scenePreset);
  const street = id && props.staticObjects.some(obj => obj.importedAssetId === id)
    && props.importedMeshes[id];
  return <div className="relative h-full w-full">
    {webgl
      ? <WebglViewport {...props} carrierRig={carrierRig} softwareGl={backend === 'software'} />
      : <SoftwareViewport {...props} street={street || undefined} carrierRig={carrierRig} colorPoint={colorPoint} />}
    {props.showDopplerLegend !== false && (props.layers.colorMode === 'doppler' || props.layers.showDopplerField)
      && (props.layers.showLiveScan || props.layers.showDopplerField) && <DopplerLegend
        locale={props.locale} points={props.latestScan} modality={props.lidarModality}
        signConvention={props.dopplerSignConvention}
        className={'pointer-events-none absolute right-3 z-20 w-64 max-w-[calc(100%-1.5rem)] '
          + (props.playMode || props.drivingMode ? 'top-16 max-[1341px]:top-[100px] max-[841px]:top-[156px]' : 'top-14')}
      />}
    {!carrierRig && failed !== type && <span role="status" className="pointer-events-none absolute inset-x-0 bottom-28 text-center text-xs text-cyan-50">
      <span className="rounded bg-slate-950/80 px-3 py-1.5">{props.locale === 'zh' ? '正在载入载体模型…' : 'Loading carrier…'}</span>
    </span>}
    {failed === type && <span role="alert" className="absolute left-3 top-16 bg-amber-950 px-2 py-1 text-xs text-amber-200">
      {props.locale === 'zh' ? '载体模型加载失败，请检查模型文件' : 'Carrier model unavailable. Check the GLB file.'}
    </span>}
  </div>;

}

const WebglViewport: React.FC<Viewport3DProps & {softwareGl: boolean}> = ({
  softwareGl: isSoftwareGl,
  locale,
  scenePreset,
  worldDims,
  environment,
  carrierType,
  carrierRig,
  drivingMode,
  staticObjects,
  dynamicObjects,
  dynamicStates,
  selectedObjectId,
  onSelectObject,
  egoTruth,
  latestScan,
  dopplerSignConvention = 'approaching_negative',
  lidarModality,
  latestSlamOutput,
  sampledRaysWorld,
  accumulatedMapPoints,
  reconstructedSurfels,
  gtTrajectory,
  estTrajectory,
  externalTrajectory = [],
  plannedWaypoints,
  physicsDebugColliders = [],
  physicsContactPoints = [],
  layers,
  onUpdateLayers,
  importedMeshes,
  zenMode,
  onToggleZenMode,
  hideTerrain = false,
  simRunning,
  driveSamples,
  scanPeriodMs = 100,
  playMode = false,
  onRenderFps,
  onAssetsHydrated,
  customRouteWaypoints = [],
  customRouteClosed = false,
  activeRouteWaypointIndex = 0,
  routePickMode = false,
  routeDefaultAltM = 14,
  onPickRoutePoint,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const anisotropyRef = useRef<number>(4);
  const requestRenderRef = useRef<() => void>(() => {});
  const [view] = useState(() => new DriveView());
  const [angles] = useState(() => new ChaseAngles());
  const chaseRunningRef = useRef(false);
  const chaseDrawRef = useRef<((now: number) => boolean) | null>(null);
  const afterDrawRef = useRef<() => void>(() => {});

  // Lighting & Sky refs
  const skyDomeRef = useRef<THREE.Mesh | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rainLinesRef = useRef<THREE.LineSegments | null>(null);

  // Scene sub-groups
  const worldRootRef = useRef<THREE.Group | null>(null);
  const staticGroupRef = useRef<THREE.Group | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const dynamicMeshMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const terrainMeshRef = useRef<THREE.Mesh | null>(null);
  const waterMeshRef = useRef<THREE.Mesh | null>(null);
  const blindRadarGroupRef = useRef<THREE.Group | null>(null);
  const groundGridRef = useRef<THREE.Group | null>(null);
  const roadNetworkRef = useRef<THREE.Group | null>(null);
  const [cc0AssetVersion, setCc0AssetVersion] = useState(0);
  const onRenderFpsRef = useRef(onRenderFps);
  onRenderFpsRef.current = onRenderFps;
  const onAssetsHydratedRef = useRef(onAssetsHydrated);
  onAssetsHydratedRef.current = onAssetsHydrated;
  const egoGroupRef = useRef<THREE.Group | null>(null);
  const scanPointsRef = useRef<THREE.Points | null>(null);
  const mapPointsRef = useRef<THREE.Points | null>(null);
  const surfelMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const raysLineRef = useRef<THREE.LineSegments | null>(null);
  const dopplerFieldRef = useRef<THREE.LineSegments | null>(null);
  const dynVelLineRef = useRef<THREE.LineSegments | null>(null);
  const gtLineRef = useRef<THREE.Line | null>(null);
  const estLineRef = useRef<THREE.Line | null>(null);
  const externalLineRef = useRef<THREE.Line | null>(null);
  const planLineRef = useRef<THREE.Line | null>(null);
  const measureLineRef = useRef<THREE.Line | null>(null);
  const selectionBoxRef = useRef<THREE.BoxHelper | null>(null);
  const physicsDebugGroupRef = useRef<THREE.Group | null>(null);
  const customRouteGroupRef = useRef<THREE.Group | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Independent mouse free-look offset (decoupled from vehicle steering in driving mode!)
  const freeLookRef = useRef<{ active: boolean; yaw: number; pitch: number; lastX: number; lastY: number }>({
    active: false,
    yaw: 0,
    pitch: 0,
    lastX: 0,
    lastY: 0,
  });

  // Floating-origin quantized offset (keeps float32 precision crisp at 10–30 km!)
  const originRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const prevTerrainKeyRef = useRef<string>('');
  const prevCameraModeRef = useRef<CameraMode>('god');
  const prevFrameContextRef = useRef<string>('');

  // Interactive 3D measurement tool state
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<Vec3[]>([]);

  // Initialize Three.js WebGLRenderer, RoomEnvironment, Sky Dome, Lights, OrbitControls
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.domElement.dataset.softwareGl = isSoftwareGl ? '1' : '0';

    anisotropyRef.current = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 900, el.clientHeight || 600);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    el.innerHTML = '';
    el.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#B6CEE3');
    scene.fog = new THREE.FogExp2('#B6CEE3', 0.0014);
    sceneRef.current = scene;

    // RoomEnvironment IBL for realistic clearcoat paint, glass & brushed metal reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // Procedural Atmospheric Sky Dome (Z-up)
    const skyDome = createSkyDomeMesh('#3B74B8', '#BFD7EC');
    scene.add(skyDome);
    skyDomeRef.current = skyDome;

    // Key Sun + Hemisphere + Rim lighting (Z-up)
    const hemi = new THREE.HemisphereLight('#C7E2FA', '#46505C', 0.92);
    hemi.position.set(0, 0, 120);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const dirLight = new THREE.DirectionalLight('#FFF6E3', 2.1);
    dirLight.position.set(140, -95, 165);
    if (!isSoftwareGl) {
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(1024, 1024);
      dirLight.shadow.camera.near = 10;
      dirLight.shadow.camera.far = 480;
      dirLight.shadow.camera.left = -140;
      dirLight.shadow.camera.right = 140;
      dirLight.shadow.camera.top = 140;
      dirLight.shadow.camera.bottom = -140;
      dirLight.shadow.bias = -0.0005;
    }
    scene.add(dirLight, dirLight.target);
    sunLightRef.current = dirLight;

    const rimLight = new THREE.DirectionalLight('#93C5FD', 0.35);
    rimLight.position.set(-110, 90, 75);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const camera = new THREE.PerspectiveCamera(56, (el.clientWidth || 900) / Math.max(1, el.clientHeight || 600), 0.2, 2400);
    camera.up.set(0, 0, 1);
    camera.position.set(-34, -26, 22);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 850;
    controls.minDistance = .4;
    controls.target.set(10, 0, 2);
    controls.update();
    controlsRef.current = controls;

    // Root groups
    const worldRoot = new THREE.Group();
    scene.add(worldRoot);
    worldRootRef.current = worldRoot;

    // Fallback metric ground plane + grid (used for non-city flat scenes like airport/garage)
    const groundGroup = new THREE.Group();
    const groundGeo = new THREE.PlaneGeometry(1400, 1400);
    const groundMat = new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.92, metalness: 0.05 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.set(0, 0, -0.03);
    groundMesh.receiveShadow = true;
    groundGroup.add(groundMesh);

    const grid = new THREE.GridHelper(600, 60, '#334155', '#1E293B');
    grid.rotation.x = Math.PI / 2;
    grid.position.set(0, 0, 0.01);
    groundGroup.add(grid);
    worldRoot.add(groundGroup);
    groundGridRef.current = groundGroup;

    // Blind Driving concentric metric radar rings (10m, 25m, 50m, 80m) centered on Ego
    const blindGroup = new THREE.Group();
    for (const r of [10, 25, 50, 80]) {
      const segs = 64;
      const pts: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(Math.cos(a) * r, Math.sin(a) * r, 0.05);
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const ring = new THREE.Line(
        rg,
        new THREE.LineBasicMaterial({ color: r === 25 ? '#0EA5E9' : '#1E3A5F', transparent: true, opacity: 0.55 })
      );
      blindGroup.add(ring);
    }
    blindGroup.visible = false;
    worldRoot.add(blindGroup);
    blindRadarGroupRef.current = blindGroup;

    const staticGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    const physDebugGroup = new THREE.Group();
    const customRouteGroup = new THREE.Group();
    worldRoot.add(staticGroup, dynamicGroup, physDebugGroup, customRouteGroup);
    staticGroupRef.current = staticGroup;
    dynamicGroupRef.current = dynamicGroup;
    physicsDebugGroupRef.current = physDebugGroup;
    customRouteGroupRef.current = customRouteGroup;

    // Render-only carrier root, outside the environment mesh hierarchy.
    const egoGroup = new THREE.Group();
    worldRoot.add(egoGroup);
    egoGroupRef.current = egoGroup;

    // 3D rain streaks
    const rainLines = buildRainStreaks();
    worldRoot.add(rainLines);
    rainLinesRef.current = rainLines;

    // Live scan point cloud
    const scanGeo = new THREE.BufferGeometry();
    const scanMat = new THREE.PointsMaterial({ size: 0.28, vertexColors: true, sizeAttenuation: true, toneMapped: false, fog: false });
    const scanPoints = new THREE.Points(scanGeo, scanMat);
    scanPoints.frustumCulled = false;
    worldRoot.add(scanPoints);
    scanPointsRef.current = scanPoints;

    // Accumulated map point cloud
    const mapGeo = new THREE.BufferGeometry();
    const mapMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.72, sizeAttenuation: true });
    const mapPoints = new THREE.Points(mapGeo, mapMat);
    mapPoints.frustumCulled = false;
    worldRoot.add(mapPoints);
    mapPointsRef.current = mapPoints;

    // Scan rays overlay
    const raysGeo = new THREE.BufferGeometry();
    const raysMat = new THREE.LineBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.34 });
    const raysLine = new THREE.LineSegments(raysGeo, raysMat);
    raysLine.frustumCulled = false;
    worldRoot.add(raysLine);
    raysLineRef.current = raysLine;

    // Doppler velocity vector field overlay
    const dopGeo = new THREE.BufferGeometry();
    const dopMat = new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
    const dopLine = new THREE.LineSegments(dopGeo, dopMat);
    dopLine.frustumCulled = false;
    worldRoot.add(dopLine);
    dopplerFieldRef.current = dopLine;

    // Dynamic object velocity arrows
    const dynGeo = new THREE.BufferGeometry();
    const dynMat = new THREE.LineBasicMaterial({ color: '#F59E0B' });
    const dynLine = new THREE.LineSegments(dynGeo, dynMat);
    dynLine.frustumCulled = false;
    worldRoot.add(dynLine);
    dynVelLineRef.current = dynLine;

    // Trajectories
    const gtLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#10B981' }));
    gtLine.frustumCulled = false;
    const estLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#F43F5E' }));
    estLine.frustumCulled = false;
    const externalLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#C084FC' }));
    externalLine.frustumCulled = false;
    const planLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.42 })
    );
    planLine.frustumCulled = false;
    const measureLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#FACC15' }));
    measureLine.frustumCulled = false;

    worldRoot.add(gtLine, estLine, externalLine, planLine, measureLine);
    gtLineRef.current = gtLine;
    estLineRef.current = estLine;
    externalLineRef.current = externalLine;
    planLineRef.current = planLine;
    measureLineRef.current = measureLine;

    // Coalesced demand-driven renderer with WebGL2 fenceSync pacing on software WebGL (never starves main thread)
    let rafId = 0;
    let timeoutId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (gl2 && typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          const state = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
          if (state === gl2.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl2.deleteSync(sync);
            if (chaseDrawRef.current) cb();
            else timeoutId = window.setTimeout(cb, 85);
          }
        };
        timeoutId = window.setTimeout(poll, 8);
      } else {
        timeoutId = window.setTimeout(cb, chaseDrawRef.current ? 16 : 90);
      }
    };

    const draw = () => {
      rafId = 0;
      if (disposed) return;
      renderDirty = false;
      const chase = chaseDrawRef.current;
      if (chase) renderDirty = chase(performance.now());
      else controls.update();
      if (isSoftwareGl) {
        // Limit fill cost on software WebGL only. Pause restores full resolution.
        const ratio = chase && chaseRunningRef.current
          ? Math.min(1, Math.sqrt(260000 / Math.max(1, el.clientWidth * el.clientHeight))) : 1;
        if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      }
      if (waterMeshRef.current && waterMeshRef.current.visible) {
        const wMat = waterMeshRef.current.material as THREE.ShaderMaterial;
        if (wMat.uniforms?.uTime) {
          wMat.uniforms.uTime.value = performance.now() * 0.001;
        }
      }
      renderer.render(scene, camera);
      fpsFrames += 1;
      const now = performance.now();
      if (now - fpsWindowStart >= 500) {
        const measuredFps = (fpsFrames * 1000) / Math.max(1, now - fpsWindowStart);
        onRenderFpsRef.current?.(Math.min(120, Math.round(measuredFps * 10) / 10));
        fpsFrames = 0;
        fpsWindowStart = now;
      }
      const done = () => {
        renderBusy = false;
        if (!disposed && renderDirty) requestRender();
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = requestAnimationFrame(draw);
    };
    requestRenderRef.current = requestRender;
    afterDrawRef.current = () => {
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    // Hydrate bundled CC0 Poly Haven PBR textures & glTF 3D models asynchronously (zero blocking, zero 404s)
    let cancelled = false;
    void hydrateRealPbrAssets(anisotropyRef.current).then((hydrated) => {
      if (!cancelled && hydrated) {
        setCc0AssetVersion((v) => v + 1);
        onAssetsHydratedRef.current?.();
      }
    });

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const w = el.clientWidth || 900;
      const h = el.clientHeight || 600;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(el);
    requestRender();

    return () => {
      cancelled = true;
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (timeoutId) window.clearTimeout(timeoutId);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  // Load real CC0 Poly Haven HDRI environment map when timeOfDay switches (instant RoomEnvironment fallback)
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;
    let active = true;
    const hdriFile =
      environment.timeOfDay === 'night'
        ? 'hdri/dikhololo_night_1k.hdr'
        : 'hdri/kloppenheim_06_puresky_1k.hdr';
    void globalAssetManager.loadOptionalCachedHdri(hdriFile, renderer).then((tex) => {
      if (active && tex && sceneRef.current) {
        sceneRef.current.environment = tex;
        onAssetsHydratedRef.current?.();
        requestRenderRef.current();
      }
    });
    return () => {
      active = false;
    };
  }, [environment.timeOfDay]);

  useEffect(() => {
    const ego = egoGroupRef.current;
    if (!ego || !carrierRig) return;
    const shadow = contactShadow(carrierRig.type);
    if (shadow) carrierRig.group.add(shadow);
    ego.add(carrierRig.group);
    requestRenderRef.current();
    return () => {
      ego.remove(carrierRig.group);
      if (shadow) {
        carrierRig.group.remove(shadow);
        disposeObject3DResources(shadow);
      }
    };
  }, [carrierRig]);

  // Quantized floating origin (keeps float32 crisp at 10–30 km)
  const ox = Math.round(egoTruth.pose.position.x / 256) * 256;
  const oy = Math.round(egoTruth.pose.position.y / 256) * 256;
  originRef.current = { x: ox, y: oy, z: 0 };

  // Update Day/Dusk/Night sky, sun, fog, rain, textured urban road network & analytical terrain heightfield
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const worldRoot = worldRootRef.current;
    const groundGrid = groundGridRef.current;
    if (!scene || !worldRoot) return;

    const meta = WORLD_PRESET_META[scenePreset];
    const isBlindHidden = layers.sceneMode === 'hidden';
    const lightSpec = getEnvironmentLightingSpec(environment, meta.isEnclosed);

    scene.background = new THREE.Color(isBlindHidden ? '#040812' : lightSpec.fogHex);
    scene.fog = new THREE.FogExp2(isBlindHidden ? '#040812' : lightSpec.fogHex, isBlindHidden ? 0.0022 : lightSpec.fogDensity);
    // An outdoor HDRI on the close, light stone facades can wash out the street.
    // Keep the night lighting and all sensor reflectivity parameters independent.
    const streetDay = scenePreset === 'bistro_exterior' && environment.timeOfDay !== 'night';
    const hillDay = isHillSite(scenePreset) && environment.timeOfDay !== 'night';
    scene.environmentIntensity = hillDay ? .44 : streetDay ? 0.32 : isIndoorSite(scenePreset) ? 0.44 : scenePreset === 'freight_c03' ? 0.62 : 1;
    if (renderer) renderer.toneMappingExposure = lightSpec.exposure * (hillDay ? .88 : streetDay ? 0.8 : 1);

    if (skyDomeRef.current) {
      const mat = skyDomeRef.current.material as THREE.ShaderMaterial;
      mat.uniforms.uTopColor.value.set(lightSpec.skyTopHex);
      mat.uniforms.uHorizonColor.value.set(lightSpec.skyHorizonHex);
      skyDomeRef.current.visible = !meta.isEnclosed && !isBlindHidden;
    }
    if (blindRadarGroupRef.current) {
      blindRadarGroupRef.current.visible = isBlindHidden;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(lightSpec.hemiSkyHex);
      hemiLightRef.current.groundColor.set(lightSpec.hemiGroundHex);
      hemiLightRef.current.intensity = lightSpec.hemiIntensity;
    }
    if (sunLightRef.current) {
      sunLightRef.current.color.set(lightSpec.sunColorHex);
      sunLightRef.current.intensity = lightSpec.sunIntensity;
      sunLightRef.current.target.position.set(0,0,0);
      sunLightRef.current.position.set(...lightSpec.sunPosition);
      sunLightRef.current.userData.direction = lightSpec.sunPosition;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.set(lightSpec.rimColorHex);
      rimLightRef.current.intensity = lightSpec.rimIntensity;
    }
    if (rainLinesRef.current) {
      rainLinesRef.current.visible = lightSpec.rainActive && !meta.isEnclosed && !isBlindHidden;
    }

    const hasTerrain = !hideTerrain && meta.hasTerrain && worldDims.terrainAmplitudeM > 0.1;
    const useUrbanRoadNet = !hideTerrain && !hasTerrain && scenePreset === 'large_city' && !isBlindHidden;
    if (groundGrid) {
      groundGrid.visible = !hideTerrain && !hasTerrain && !useUrbanRoadNet && !isBlindHidden;
    }

    const terrainKey = `${scenePreset}_${worldDims.terrainAmplitudeM}_${worldDims.chunkSizeM}_${ox}_${oy}_${layers.sceneMode}_${hideTerrain}_${environment.timeOfDay}_${environment.weather}_${cc0AssetVersion}`;
    if (terrainKey !== prevTerrainKeyRef.current) {
      prevTerrainKeyRef.current = terrainKey;

      if (roadNetworkRef.current) {
        worldRoot.remove(roadNetworkRef.current);
        disposeObject3DResources(roadNetworkRef.current);
        roadNetworkRef.current = null;
      }
      if (useUrbanRoadNet) {
        const roadNet = buildUrbanRoadNetworkMesh(ox, oy, worldDims.chunkSizeM, environment, anisotropyRef.current);
        worldRoot.add(roadNet);
        roadNetworkRef.current = roadNet;
      }

      if (waterMeshRef.current) {
        worldRoot.remove(waterMeshRef.current);
        waterMeshRef.current.geometry.dispose();
        (waterMeshRef.current.material as THREE.Material).dispose();
        waterMeshRef.current = null;
      }
      if (!hideTerrain && !isBlindHidden) {
        const water = buildAnimatedWaterMesh(scenePreset, environment);
        if (water) {
          worldRoot.add(water);
          waterMeshRef.current = water;
        }
      }

      if (terrainMeshRef.current) {
        worldRoot.remove(terrainMeshRef.current);
        terrainMeshRef.current.geometry.dispose();
        (terrainMeshRef.current.material as THREE.Material).dispose();
        terrainMeshRef.current = null;
      }

      if (hasTerrain && !isBlindHidden) {
        const size = 480;
        const segs = 72;
        const geo = new THREE.PlaneGeometry(size, size, segs, segs);
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        const colors = new Float32Array(posAttr.count * 3);
        const c = new THREE.Color();

        for (let i = 0; i < posAttr.count; i++) {
          const lx = posAttr.getX(i);
          const ly = posAttr.getY(i);
          const wx = ox + lx;
          const wy = oy + ly;
          const wz = evaluateTerrainHeight(scenePreset, wx, wy, worldDims.terrainAmplitudeM);
          posAttr.setZ(i, wz);

          const hNorm = Math.max(0, Math.min(1, (wz + worldDims.terrainAmplitudeM * 0.4) / (worldDims.terrainAmplitudeM * 1.4 + 1)));
          const contour = Math.abs(((wz % 5) + 5) % 5) < 0.2 ? 0.04 : 0;
          if (scenePreset === 'forest') {
            c.setRGB(0.14 + hNorm * 0.14 + contour, 0.25 + hNorm * 0.18 + contour, 0.14 + hNorm * 0.1);
          } else {
            // Mountain rock & alpine grass shading
            c.setRGB(0.28 + hNorm * 0.26 + contour, 0.3 + hNorm * 0.22 + contour, 0.28 + hNorm * 0.2);
          }
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.computeVertexNormals();

        const rockTex = scenePreset === 'mountain_terrain' ? getRealTerrainRockTexture() : null;
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          ...(rockTex ? { map: rockTex } : {}),
          roughness: 0.92 * lightSpec.roadRoughnessScale,
          metalness: 0.04,
          wireframe: layers.sceneMode === 'wireframe',
          transparent: layers.sceneMode === 'translucent',
          opacity: layers.sceneMode === 'translucent' ? 0.45 : 1.0,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        worldRoot.add(mesh);
        terrainMeshRef.current = mesh;
      }
    }

    requestRenderRef.current();
  }, [scenePreset, worldDims.terrainAmplitudeM, worldDims.chunkSizeM, ox, oy, layers.sceneMode, hideTerrain, environment, cc0AssetVersion]);

  // Move the complete scene as one on floating-origin shifts. Rebuilding
  // all imported materials and meshes here stalls the first draw in a cell.
  useEffect(() => {
    staticGroupRef.current?.position.set(-ox, -oy, 0);
    requestRenderRef.current();
  }, [ox, oy]);

  // Rebuild static scene objects using high-fidelity PBR composite builders + real CC0 glTFs
  useEffect(() => {
    const group = staticGroupRef.current;
    if (!group) return;
    disposeObject3DResources(group);
    while (group.children.length > 0) {
      group.remove(group.children.pop()!);
    }
    group.visible = layers.sceneMode !== 'hidden';
    if (layers.sceneMode === 'hidden') {
      requestRenderRef.current();
      return;
    }

    const opts = {
      wireframe: layers.sceneMode === 'wireframe',
      translucent: layers.sceneMode === 'translucent',
      env: environment,
      anisotropy: anisotropyRef.current,
    };

    for (const obj of staticObjects) {
      const m = buildHighFidelityObjectMesh(obj, importedMeshes, opts);
      m.position.set(obj.position.x, obj.position.y, obj.position.z);
      m.rotation.set(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z, 'ZYX');
      // Soft contact shading from the same ground plan as the route map.
      // Generated after mesh registration and isolated from all raycasts.
      if (layers.sceneMode === 'solid' && isPackagedSite(scenePreset) && obj.triMeshData
          && obj.importedAssetId === builtInAssetId(scenePreset)) {
        const plan = meshRelief(obj.triMeshData, { x: 0, y: 0, z: 0 }, true);
        if (plan?.footprint) {
          const shadow = document.createElement('canvas');
          shadow.width = plan.footprint.width;
          shadow.height = plan.footprint.height;
          const ctx = shadow.getContext('2d')!;
          for (const [radius, strength] of [[.56, .46], [.14, .55]]) {
            ctx.globalAlpha = strength;
            ctx.filter = `blur(${radius * shadow.width / plan.width}px)`;
            ctx.drawImage(plan.footprint, 0, 0);
          }
          const overlay = new THREE.Mesh(new THREE.PlaneGeometry(plan.width, plan.height),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadow), transparent: true, depthWrite: false }));
          overlay.position.set(plan.minX + plan.width / 2, plan.maxY - plan.height / 2, .009);
          overlay.raycast = () => {};
          m.add(overlay);
        }
      }
      group.add(m);
    }
    requestRenderRef.current();
  }, [scenePreset, staticObjects, layers.sceneMode, importedMeshes, environment, cc0AssetVersion]);

  // Build / cache dynamic object meshes ONLY when actor list, sceneMode, or assets change (zero per-frame rebuilds!)
  useEffect(() => {
    const group = dynamicGroupRef.current;
    if (!group) return;

    disposeObject3DResources(group);
    while (group.children.length > 0) {
      group.remove(group.children.pop()!);
    }
    dynamicMeshMapRef.current.clear();
    group.visible = layers.sceneMode !== 'hidden';

    if (layers.sceneMode === 'hidden') {
      requestRenderRef.current();
      return;
    }

    const opts = {
      wireframe: layers.sceneMode === 'wireframe',
      translucent: layers.sceneMode === 'translucent',
      env: environment,
      anisotropy: anisotropyRef.current,
    };

    for (const obj of dynamicObjects) {
      const m = buildHighFidelityObjectMesh(obj, importedMeshes, opts);
      m.position.set(obj.position.x - ox, obj.position.y - oy, obj.position.z);
      m.rotation.set(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z, 'ZYX');
      group.add(m);
      dynamicMeshMapRef.current.set(obj.id, m);
    }
    requestRenderRef.current();
  }, [dynamicObjects, layers.sceneMode, importedMeshes, environment, cc0AssetVersion]);

  // Fast O(N) per-frame dynamic object pose updates + velocity vectors + selection highlight (zero GPU churn)
  useEffect(() => {
    const group = dynamicGroupRef.current;
    const dynLine = dynVelLineRef.current;
    if (!group) return;

    const stateMap = new Map(dynamicStates.map((s) => [s.id, s]));
    const velCoords: number[] = [];

    for (const obj of dynamicObjects) {
      const m = dynamicMeshMapRef.current.get(obj.id);
      const st = stateMap.get(obj.id);
      if (m) {
        if (st) {
          m.position.set(st.pose.position.x - ox, st.pose.position.y - oy, st.pose.position.z);
          m.quaternion.set(st.pose.quaternion.x, st.pose.quaternion.y, st.pose.quaternion.z, st.pose.quaternion.w);
        } else {
          m.position.set(obj.position.x - ox, obj.position.y - oy, obj.position.z);
          m.rotation.set(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z, 'ZYX');
        }
      }
      if (st) {
        const spd = Math.hypot(st.linearVelocityWorld.x, st.linearVelocityWorld.y, st.linearVelocityWorld.z);
        if (layers.showDynamicVectors && spd > 0.25) {
          const sx = st.pose.position.x - ox;
          const sy = st.pose.position.y - oy;
          const sz = st.pose.position.z + obj.dimensions.z * 0.85;
          velCoords.push(sx, sy, sz, sx + st.linearVelocityWorld.x * 0.65, sy + st.linearVelocityWorld.y * 0.65, sz + st.linearVelocityWorld.z * 0.65);
        }
      }
    }

    if (dynLine) {
      dynLine.visible = layers.showDynamicVectors && velCoords.length > 0;
      dynLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(velCoords, 3));
    }

    // Selection wireframe highlight
    const worldRoot = worldRootRef.current;
    if (worldRoot) {
      if (selectionBoxRef.current) {
        worldRoot.remove(selectionBoxRef.current);
        selectionBoxRef.current.dispose();
        selectionBoxRef.current = null;
      }
      if (selectedObjectId) {
        const target =
          dynamicMeshMapRef.current.get(selectedObjectId) ??
          staticGroupRef.current?.children.find((c) => c.userData.objectId === selectedObjectId);
        if (target) {
          const bh = new THREE.BoxHelper(target, 0x38bdf8);
          worldRoot.add(bh);
          selectionBoxRef.current = bh;
        }
      }
    }

    requestRenderRef.current();
  }, [dynamicObjects, dynamicStates, selectedObjectId, layers.showDynamicVectors, ox, oy]);

  // Physics Debug Overlay (Collider wireframes & collision contact points)
  useEffect(() => {
    const group = physicsDebugGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children.pop()!);
    }

    if (layers.showPhysicsColliders && physicsDebugColliders.length > 0) {
      const egoMat = new THREE.LineBasicMaterial({ color: '#22D3EE' });
      const dynMat = new THREE.LineBasicMaterial({ color: '#F59E0B' });
      const statMat = new THREE.LineBasicMaterial({ color: '#4ADE80' });
      const triMat = new THREE.LineBasicMaterial({ color: '#34D399' });
      for (const item of physicsDebugColliders) {
        if (item.isTrimesh && item.triMeshData && item.triMeshData.vertices.length >= 9) {
          const triGeo = new THREE.BufferGeometry();
          triGeo.setAttribute('position', new THREE.BufferAttribute(item.triMeshData.vertices, 3));
          triGeo.setIndex(new THREE.BufferAttribute(item.triMeshData.indices, 1));
          const edges = new THREE.EdgesGeometry(triGeo, 14);
          triGeo.dispose();
          const wire = new THREE.LineSegments(edges, triMat);
          wire.position.set(item.position.x - ox, item.position.y - oy, item.position.z);
          wire.quaternion.set(item.quaternion.x, item.quaternion.y, item.quaternion.z, item.quaternion.w);
          group.add(wire);
          continue;
        }
        const boxGeo = new THREE.BoxGeometry(
          Math.max(0.08, item.halfExtents.x * 2),
          Math.max(0.08, item.halfExtents.y * 2),
          Math.max(0.08, item.halfExtents.z * 2)
        );
        const edges = new THREE.EdgesGeometry(boxGeo);
        boxGeo.dispose();
        const mat = item.kind === 'ego' ? egoMat : item.kind === 'dynamic' ? dynMat : statMat;
        const wire = new THREE.LineSegments(edges, mat);
        wire.position.set(item.position.x - ox, item.position.y - oy, item.position.z);
        wire.quaternion.set(item.quaternion.x, item.quaternion.y, item.quaternion.z, item.quaternion.w);
        group.add(wire);
      }
    }

    if (layers.showContactPoints && physicsContactPoints.length > 0) {
      const spGeo = new THREE.SphereGeometry(0.28, 10, 10);
      const spMat = new THREE.MeshBasicMaterial({ color: '#FB7185' });
      const haloGeo = new THREE.RingGeometry(0.32, 0.48, 16);
      const haloMat = new THREE.MeshBasicMaterial({ color: '#FDA4AF', side: THREE.DoubleSide });
      for (const pt of physicsContactPoints) {
        const m = new THREE.Mesh(spGeo, spMat);
        m.position.set(pt.x - ox, pt.y - oy, pt.z);
        group.add(m);
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(pt.x - ox, pt.y - oy, pt.z);
        group.add(halo);
      }
    }

    requestRenderRef.current();
  }, [physicsDebugColliders, physicsContactPoints, layers.showPhysicsColliders, layers.showContactPoints, ox, oy]);

  // Render Mode C/D Reconstructed Surfels
  useEffect(() => {
    const worldRoot = worldRootRef.current;
    if (!worldRoot) return;

    if (surfelMeshRef.current) {
      worldRoot.remove(surfelMeshRef.current);
      surfelMeshRef.current.geometry.dispose();
      (surfelMeshRef.current.material as THREE.Material).dispose();
      surfelMeshRef.current = null;
    }

    if (!layers.showReconstructedSurfels || reconstructedSurfels.length === 0) {
      requestRenderRef.current();
      return;
    }

    const n = Math.min(reconstructedSurfels.length, 14000);
    const diskGeo = new THREE.CircleGeometry(1, 8);
    const diskMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
    const inst = new THREE.InstancedMesh(diskGeo, diskMat, n);

    const dummy = new THREE.Object3D();
    const upZ = new THREE.Vector3(0, 0, 1);
    const nVec = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const cObs = new THREE.Color('#22D3EE');
    const cInf = new THREE.Color('#F59E0B');
    const cCmp = new THREE.Color('#A78BFA');

    for (let i = 0; i < n; i++) {
      const sf = reconstructedSurfels[i];
      dummy.position.set(sf.center.x - ox, sf.center.y - oy, sf.center.z);
      nVec.set(sf.normal.x, sf.normal.y, sf.normal.z).normalize();
      q.setFromUnitVectors(upZ, nVec);
      dummy.quaternion.copy(q);
      dummy.scale.setScalar(sf.radius * 0.92);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, sf.regionType === 'observed' ? cObs : sf.regionType === 'inferred' ? cInf : cCmp);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    worldRoot.add(inst);
    surfelMeshRef.current = inst;
    requestRenderRef.current();
  }, [reconstructedSurfels, layers.showReconstructedSurfels, ox, oy]);

  // Update Ego pose, wheel/turret rotation, rain position, 4D scan cloud, map, trajectories & Camera (with free-look!)
  useEffect(() => {
    const egoGroup = egoGroupRef.current;
    const scanPoints = scanPointsRef.current;
    const mapPoints = mapPointsRef.current;
    const raysLine = raysLineRef.current;
    const dopLine = dopplerFieldRef.current;
    const gtLine = gtLineRef.current;
    const estLine = estLineRef.current;
    const externalLine = externalLineRef.current;
    const planLine = planLineRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;

    const ex = egoTruth.pose.position.x - ox;
    const ey = egoTruth.pose.position.y - oy;
    const ez = egoTruth.pose.position.z;
    const q = egoTruth.pose.quaternion;

    const chaseEnabled = drivingMode && layers.cameraMode === 'third_person';
    chaseDrawRef.current = null;
    chaseRunningRef.current = simRunning;
    view.update(egoTruth, performance.now(), chaseEnabled && simRunning,
      chaseEnabled ? [scenePreset, carrierType, scanPeriodMs].join('/') : '',
      scanPeriodMs, driveSamples, chaseEnabled ? dynamicStates : undefined);
    if (egoGroup) {
      egoGroup.visible = layers.cameraMode !== 'first_person';
      if (!chaseEnabled) carrierRig?.pose(egoTruth, ox, oy);
    }

    const moveEnvironment = (ex: number, ey: number, ez: number) => {
      // Keep rain streaks, sky dome & blind-driving radar rings centered on Ego
      if (skyDomeRef.current) {
        skyDomeRef.current.position.set(ex, ey, isHillSite(scenePreset) ? ez : 0);
      }
      // Keep the shadow frustum on the vehicle as both the floating origin
      // and the height of the road change. Preserve the world sun direction.
      const sun = sunLightRef.current;
      if (isHillSite(scenePreset) && sun?.userData.direction) {
        const [a,b,c] = sun.userData.direction;
        sun.target.position.set(ex,ey,ez);
        sun.position.set(ex+a,ey+b,ez+c);
      }
      if (blindRadarGroupRef.current && blindRadarGroupRef.current.visible) {
        blindRadarGroupRef.current.position.set(ex, ey, isHillSite(scenePreset) ? ez - 1.5 : Math.max(0, ez - 1.5));
      }
      if (rainLinesRef.current && rainLinesRef.current.visible) {
        rainLinesRef.current.position.set(ex, ey, (isHillSite(scenePreset) ? ez - 2 : Math.max(0, ez - 2)) - ((egoTruth.frameIndex * 1.1) % 6));
      }
    };
    if (!chaseEnabled) moveEnvironment(ex, ey, ez);

    // Live FMCW point cloud + Doppler velocity vector field
    if (scanPoints) {
      scanPoints.visible = layers.showLiveScan && latestScan.length > 0;
      (scanPoints.material as THREE.PointsMaterial).size = layers.pointSize;

      if (dopLine) dopLine.visible = false;
      if (latestScan.length > 0 && (layers.showLiveScan || layers.showDopplerField)) {
        const n = latestScan.length;
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        const dopPos: number[] = [];
        const dopCol: number[] = [];

        const qThree = new THREE.Quaternion(q.x, q.y, q.z, q.w);
        const vTmp = new THREE.Vector3();
        const displayColor = new THREE.Color();
        const residuals = latestSlamOutput?.pointResiduals;
        const dynMask = latestSlamOutput?.dynamicMask;

        for (let i = 0; i < n; i++) {
          const pt = latestScan[i];
          vTmp.set(pt.x, pt.y, pt.z).applyQuaternion(qThree);
          const wx = ex + vTmp.x;
          const wy = ey + vTmp.y;
          const wz = ez + vTmp.z;
          pos[i * 3] = wx;
          pos[i * 3 + 1] = wy;
          pos[i * 3 + 2] = wz;

          const res = residuals && i < residuals.length ? residuals[i] : 0;
          const isDyn = dynMask && i < dynMask.length ? dynMask[i] === 1 : false;
          const [r, g, b] = colorPoint(pt, res, isDyn, layers.colorMode, 0.1, lidarModality);
          if (layers.colorMode === 'doppler') {
            displayColor.setRGB(r, g, b, THREE.SRGBColorSpace);
            col[i * 3] = displayColor.r;
            col[i * 3 + 1] = displayColor.g;
            col[i * 3 + 2] = displayColor.b;
          } else {
            col[i * 3] = r;
            col[i * 3 + 1] = g;
            col[i * 3 + 2] = b;
          }

          if (layers.showDopplerField && i % 4 === 0 && hasDopplerMeasurement(pt, lidarModality) && Math.abs(pt.doppler) > 0.35) {
            const len = Math.max(0.01, Math.hypot(vTmp.x, vTmp.y, vTmp.z));
            const scale = Math.max(-4.5, Math.min(4.5, dopplerRangeRate(pt.doppler, dopplerSignConvention) * 0.25));
            dopPos.push(wx, wy, wz, wx + (vTmp.x / len) * scale, wy + (vTmp.y / len) * scale, wz + (vTmp.z / len) * scale);
            displayColor.setRGB(...pointDopplerDisplayColor(pt, lidarModality), THREE.SRGBColorSpace);
            dopCol.push(displayColor.r, displayColor.g, displayColor.b, displayColor.r, displayColor.g, displayColor.b);
          }
        }
        scanPoints.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        scanPoints.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));

        if (dopLine) {
          dopLine.visible = layers.showDopplerField && dopPos.length > 0;
          dopLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(dopPos, 3));
          dopLine.geometry.setAttribute('color', new THREE.Float32BufferAttribute(dopCol, 3));
        }
      }
    }

    // Physical scan rays overlay
    if (raysLine) {
      raysLine.visible = layers.showScanRays && sampledRaysWorld.length >= 6;
      if (layers.showScanRays && sampledRaysWorld.length >= 6) {
        const shifted = new Float32Array(sampledRaysWorld.length);
        for (let i = 0; i < sampledRaysWorld.length; i += 3) {
          shifted[i] = sampledRaysWorld[i] - ox;
          shifted[i + 1] = sampledRaysWorld[i + 1] - oy;
          shifted[i + 2] = sampledRaysWorld[i + 2];
        }
        raysLine.geometry.setAttribute('position', new THREE.BufferAttribute(shifted, 3));
      }
    }

    // Accumulated SLAM map point cloud
    if (mapPoints) {
      mapPoints.visible = layers.showAccumulatedMap && accumulatedMapPoints.length >= 3;
      if (layers.showAccumulatedMap && accumulatedMapPoints.length >= 3) {
        const count = Math.floor(accumulatedMapPoints.length / 3);
        const pos = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const mx = accumulatedMapPoints[i * 3] - ox;
          const my = accumulatedMapPoints[i * 3 + 1] - oy;
          const mz = accumulatedMapPoints[i * 3 + 2];
          pos[i * 3] = mx;
          pos[i * 3 + 1] = my;
          pos[i * 3 + 2] = mz;
          const [r, g, b] = colorTurbo((mz + 2) / 18);
          col[i * 3] = r * 0.82;
          col[i * 3 + 1] = g * 0.88;
          col[i * 3 + 2] = b * 0.95;
        }
        mapPoints.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        mapPoints.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
    }

    // Trajectories
    const clearWindscreen = playMode && isHillSite(scenePreset) &&
      (layers.cameraMode === 'third_person' || layers.cameraMode === 'first_person');
    if (gtLine) {
      gtLine.visible = !clearWindscreen && layers.showGtTrajectory && gtTrajectory.length >= 2;
      if (gtLine.visible) {
        const arr = new Float32Array(gtTrajectory.length * 3);
        for (let i = 0; i < gtTrajectory.length; i++) {
          arr[i * 3] = gtTrajectory[i].position.x - ox;
          arr[i * 3 + 1] = gtTrajectory[i].position.y - oy;
          arr[i * 3 + 2] = gtTrajectory[i].position.z + 0.14;
        }
        gtLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }
    if (estLine) {
      estLine.visible = !clearWindscreen && layers.showEstTrajectory && estTrajectory.length >= 2;
      if (estLine.visible) {
        const arr = new Float32Array(estTrajectory.length * 3);
        for (let i = 0; i < estTrajectory.length; i++) {
          arr[i * 3] = estTrajectory[i].position.x - ox;
          arr[i * 3 + 1] = estTrajectory[i].position.y - oy;
          arr[i * 3 + 2] = estTrajectory[i].position.z + 0.2;
        }
        estLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }
    if (externalLine) {
      externalLine.visible = layers.showEstTrajectory && externalTrajectory.length >= 2;
      if (externalLine.visible) {
        const arr = new Float32Array(externalTrajectory.length * 3);
        externalTrajectory.forEach((pose, i) => {
          arr[i * 3] = pose.position.x - ox;
          arr[i * 3 + 1] = pose.position.y - oy;
          arr[i * 3 + 2] = pose.position.z + 0.24;
        });
        externalLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }
    if (planLine) {
      planLine.visible = plannedWaypoints.length >= 2 && !drivingMode;
      if (planLine.visible) {
        const arr = new Float32Array(plannedWaypoints.length * 3);
        for (let i = 0; i < plannedWaypoints.length; i++) {
          arr[i * 3] = plannedWaypoints[i].x - ox;
          arr[i * 3 + 1] = plannedWaypoints[i].y - oy;
          arr[i * 3 + 2] = plannedWaypoints[i].z + 0.08;
        }
        planLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }

    // Camera modes (6 perspectives + decoupled mouse free-look during Driving Mode!)
    if (camera && controls) {
      const qEgo = new THREE.Quaternion(q.x, q.y, q.z, q.w);
      const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(qEgo);
      const camMode = layers.cameraMode;
      const modeChanged = prevCameraModeRef.current !== camMode;
      const frameCtx = `${carrierType}_${scenePreset}_${ox}_${oy}_${hideTerrain}`;
      const ctxChanged = prevFrameContextRef.current !== frameCtx;
      prevCameraModeRef.current = camMode;
      prevFrameContextRef.current = frameCtx;

      // Disable OrbitControls drag when driving in chase/cockpit/lidar views so pointer drag performs smooth free-look!
      const isFollowCam = camMode === 'third_person' || camMode === 'first_person' || camMode === 'lidar_view';
      controls.enabled = !(drivingMode && isFollowCam);

      const lookYaw = drivingMode ? freeLookRef.current.yaw : 0;
      const lookPitch = drivingMode ? freeLookRef.current.pitch : 0;
      const qLook = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lookYaw);
      const lookFwd = fwd.clone().applyQuaternion(qLook);

      if (camMode === 'first_person') {
        // Driver's cockpit / hood view just behind windshield
        const eyeX = ex + fwd.x * 0.55;
        const eyeY = ey + fwd.y * 0.55;
        const eyeZ = ez - 0.18;
        camera.position.set(eyeX, eyeY, eyeZ);
        controls.target.set(
          eyeX + lookFwd.x * 26,
          eyeY + lookFwd.y * 26,
          eyeZ + lookFwd.z * 26 + lookPitch * 14
        );
      } else if (camMode === 'third_person') {
        const hill = isHillSite(scenePreset);
        const orient = new THREE.Quaternion();
        const forward = new THREE.Vector3();
        const updateBoom = (x: number, y: number, z: number, yaw: number, slope: number) => {
          const look = yaw + (drivingMode ? freeLookRef.current.yaw : 0);
          const chase = chaseView(carrierType, scenePreset, z, drivingMode ? freeLookRef.current.pitch : 0);
          const dx = Math.cos(look) * Math.cos(slope);
          const dy = Math.sin(look) * Math.cos(slope);
          const dz = Math.sin(slope);
          camera.position.set(x - dx * chase.distance, y - dy * chase.distance, chase.eyeZ - dz * chase.distance);
          controls.target.set(x + dx * chase.ahead, y + dy * chase.ahead, chase.targetZ + dz * chase.ahead);
          if (hill) {
            const floor = evaluateTerrainHeight(scenePreset, camera.position.x + ox, camera.position.y + oy, 0);
            if (Number.isFinite(floor)) camera.position.z = Math.max(camera.position.z, floor + .45);
          }
        };
        if (chaseEnabled) {
          // A single visual clock owns car, traffic, camera and shadows.
          // Lidar/SLAM overlays above retain their acquisition coordinates.
          chaseDrawRef.current = (now) => {
            const visual = view.sample(now);
            carrierRig?.pose(visual, ox, oy);
            const p = visual.pose.position;
            const r = (visual.carrierPose ?? visual.pose).quaternion;
            forward.set(1, 0, 0).applyQuaternion(orient.set(r.x, r.y, r.z, r.w));
            angles.update(now, view.generation, Math.atan2(forward.y, forward.x),
              hill ? Math.atan2(forward.z, Math.hypot(forward.x, forward.y)) : 0);
            updateBoom(p.x - ox, p.y - oy, p.z, angles.yaw, angles.slope);
            camera.lookAt(controls.target);
            moveEnvironment(p.x - ox, p.y - oy, p.z);
            view.actorsAtCursor((id, from, to, t) => {
              const m = dynamicMeshMapRef.current.get(id);
              if (!m) return;
              const a = from.pose.position, b = to.pose.position;
              m.position.set(a.x + t*(b.x-a.x) - ox, a.y + t*(b.y-a.y) - oy, a.z + t*(b.z-a.z));
              const u = from.pose.quaternion, v = to.pose.quaternion;
              m.quaternion.set(u.x,u.y,u.z,u.w).slerp(orient.set(v.x,v.y,v.z,v.w),t);
            });
            return view.active;
          };
        } else {
          updateBoom(ex, ey, ez, Math.atan2(fwd.y, fwd.x), hill ? Math.atan2(fwd.z, Math.hypot(fwd.x, fwd.y)) : 0);
        }
      } else if (camMode === 'lidar_view') {
        const chase = chaseView(carrierType, scenePreset, ez, lookPitch, true);
        camera.position.set(ex - lookFwd.x * chase.distance, ey - lookFwd.y * chase.distance, chase.eyeZ);
        controls.target.set(ex + lookFwd.x * 20, ey + lookFwd.y * 20, ez + 0.1);
      } else if (camMode === 'top_down') {
        camera.position.set(ex, ey - 0.1, ez + 135);
        controls.target.set(ex, ey, ez);
      } else if (camMode === 'god' && (modeChanged || ctxChanged)) {
        camera.position.set(ex - 28, ey - 22, ez + 20);
        controls.target.set(ex + 16, ey, ez + 1.5);
      }
    }

    afterDrawRef.current();
  }, [
    egoTruth,
    simRunning,
    driveSamples,
    scanPeriodMs,
    dynamicStates,
    view,
    angles,
    latestScan,
    dopplerSignConvention,
    lidarModality,
    latestSlamOutput,
    sampledRaysWorld,
    accumulatedMapPoints,
    gtTrajectory,
    estTrajectory,
    externalTrajectory,
    plannedWaypoints,
    layers,
    ox,
    oy,
    scenePreset,
    hideTerrain,
    drivingMode,
    playMode,
    carrierType,
    carrierRig,
  ]);

  // Update custom route 3D path ribbon & glowing waypoint beacons
  useEffect(() => {
    const grp = customRouteGroupRef.current;
    if (!grp) return;
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
      disposeObject3DResources(child);
    }

    // The hill HUD traces the full route. Keep close 3-D navigation markers
    // out of the windscreen when the controller advances every few metres.
    if (customRouteWaypoints.length === 0 ||
        (isHillSite(scenePreset) && customRouteWaypoints.length > 40 && drivingMode && !routePickMode)) {
      requestRenderRef.current();
      return;
    }

    // Hundreds of navigational samples on a closed circuit describe a
    // continuous path. Only highlight the current target on these paths.
    const dense = customRouteWaypoints.length > 40;
    const lift = dense ? .025 : .45;
    // Glowing route polyline connecting all user waypoints
    if (customRouteWaypoints.length >= 2) {
      const pts: number[] = [];
      for (let i = 0; i < customRouteWaypoints.length; i++) {
        const wp = customRouteWaypoints[i];
        pts.push(wp.x - ox, wp.y - oy, wp.z + lift);
      }
      if (customRouteClosed && customRouteWaypoints.length >= 3) {
        const first = customRouteWaypoints[0];
        pts.push(first.x - ox, first.y - oy, first.z + lift);
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lineMat = new THREE.LineBasicMaterial({ color: '#22D3EE', transparent: true, opacity: 0.95 });
      const routeLine = new THREE.Line(lineGeo, lineMat);
      routeLine.frustumCulled = false;
      grp.add(routeLine);
    }

    // 3D Waypoint Beacon Rings + Poles (emerald = visited, amber = active, cyan = upcoming)
    const ringGeo = new THREE.TorusGeometry(1.65, 0.16, 10, 28);
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 4.4, 10);
    poleGeo.rotateX(Math.PI / 2);
    const tipGeo = new THREE.SphereGeometry(0.42, 12, 12);

    for (let i = 0; i < customRouteWaypoints.length; i++) {
      if (dense && i !== activeRouteWaypointIndex) continue;
      const wp = customRouteWaypoints[i];
      const wx = wp.x - ox;
      const wy = wp.y - oy;
      const wz = wp.z;

      const colorHex =
        i < activeRouteWaypointIndex
          ? '#10B981'
          : i === activeRouteWaypointIndex
          ? '#F59E0B'
          : '#22D3EE';

      const beaconMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: i === activeRouteWaypointIndex ? 0.96 : 0.82,
      });

      const ring = new THREE.Mesh(ringGeo.clone(), beaconMat);
      ring.position.set(wx, wy, wz + 0.22);
      grp.add(ring);

      if (dense) continue;
      const pole = new THREE.Mesh(poleGeo.clone(), beaconMat.clone());
      pole.position.set(wx, wy, wz + 2.35);
      grp.add(pole);

      const tip = new THREE.Mesh(tipGeo.clone(), beaconMat.clone());
      tip.position.set(wx, wy, wz + 4.75);
      grp.add(tip);

      // Vertical altitude drop line for elevated UAV waypoints
      const floorZ = isHillSite(scenePreset) ? evaluateTerrainHeight(scenePreset,wp.x,wp.y,0) : 0;
      if (carrierType === 'uav' && wz > floorZ + 2) {
        const dropGeo = new THREE.BufferGeometry();
        dropGeo.setAttribute('position', new THREE.Float32BufferAttribute([wx, wy, floorZ + 0.1, wx, wy, wz], 3));
        const dropLine = new THREE.Line(
          dropGeo,
          new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.45 })
        );
        grp.add(dropLine);
      }
    }

    ringGeo.dispose();
    poleGeo.dispose();
    tipGeo.dispose();
    requestRenderRef.current();
  }, [customRouteWaypoints, customRouteClosed, activeRouteWaypointIndex, ox, oy, carrierType, scenePreset, drivingMode, routePickMode]);

  // Update measurement line overlay
  useEffect(() => {
    const line = measureLineRef.current;
    if (!line) return;
    line.visible = measurePts.length === 2;
    if (measurePts.length === 2) {
      const arr = new Float32Array([
        measurePts[0].x - ox, measurePts[0].y - oy, measurePts[0].z,
        measurePts[1].x - ox, measurePts[1].y - oy, measurePts[1].z,
      ]);
      line.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    }
    requestRenderRef.current();
  }, [measurePts, ox, oy]);

  // Pointer handlers for independent free-look during Driving Mode
  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    pointerDownPosRef.current = { x: ev.clientX, y: ev.clientY };
    if (routePickMode) return;
    const isFollowCam =
      layers.cameraMode === 'third_person' ||
      layers.cameraMode === 'first_person' ||
      layers.cameraMode === 'lidar_view';
    if (drivingMode && isFollowCam && ev.button === 0) {
      freeLookRef.current.active = true;
      freeLookRef.current.lastX = ev.clientX;
      freeLookRef.current.lastY = ev.clientY;
    }
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!freeLookRef.current.active) return;
    const dx = ev.clientX - freeLookRef.current.lastX;
    const dy = ev.clientY - freeLookRef.current.lastY;
    freeLookRef.current.lastX = ev.clientX;
    freeLookRef.current.lastY = ev.clientY;
    freeLookRef.current.yaw -= dx * 0.0055;
    freeLookRef.current.pitch = Math.max(-0.55, Math.min(0.65, freeLookRef.current.pitch + dy * 0.004));
    requestRenderRef.current();
  };

  const handlePointerUp = () => {
    freeLookRef.current.active = false;
  };

  const handleDoubleClick = () => {
    freeLookRef.current.yaw = 0;
    freeLookRef.current.pitch = 0;
    requestRenderRef.current();
  };

  // Click handler for 3D custom route picking, object selection, OR 3D measurement tool
  const handleCanvasClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    if (!renderer || !camera) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.params.Points.threshold = 0.85;
    raycaster.setFromCamera(ndc, camera);

    if (routePickMode && onPickRoutePoint) {
      const dragDist = Math.hypot(
        ev.clientX - pointerDownPosRef.current.x,
        ev.clientY - pointerDownPosRef.current.y
      );
      if (dragDist > 7) return;
      if (isHillSite(scenePreset)) {
        const entry = MeshBvhRegistry.getByKey('imported_' + builtInAssetId(scenePreset));
        if (!entry) return;
        const ray = raycaster.ray;
        ray.origin.x += ox;
        ray.origin.y += oy;
        const hit = entry.bvh.raycastFirst(ray, THREE.DoubleSide, 0, camera.far);
        if (!hit) return;
        const {x,y,z} = hit.point;
        const floor = evaluateTerrainHeight(scenePreset,x,y,0);
        // Clicking foliage, roofs and overhead beams must not place a
        // driving waypoint on invisible pavement underneath.
        if (Number.isFinite(floor) && Math.abs(z-floor) < .02) {
          onPickRoutePoint({x,y,z:floor+(carrierType === 'uav' ? routeDefaultAltM : .2)});
        }
        return;
      }
      const planeZ =
        carrierType === 'uav'
          ? Math.max(0, egoTruth.pose.position.z - 12)
          : Math.max(0, egoTruth.pose.position.z - 1.56);
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ);
      const hitPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
        let worldX = hitPt.x + ox;
        let worldY = hitPt.y + oy;
        const dx = worldX - egoTruth.pose.position.x;
        const dy = worldY - egoTruth.pose.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 260) {
          const k = 260 / dist;
          worldX = egoTruth.pose.position.x + dx * k;
          worldY = egoTruth.pose.position.y + dy * k;
        }
        const z =
          carrierType === 'uav'
            ? routeDefaultAltM
            : evaluateTerrainHeight(scenePreset, worldX, worldY, worldDims.terrainAmplitudeM) + 0.25;
        onPickRoutePoint({
          x: Math.round(worldX * 10) / 10,
          y: Math.round(worldY * 10) / 10,
          z: Math.round(z * 100) / 100,
        });
      }
      return;
    }

    if (drivingMode) return;

    if (measureMode) {
      const targets: THREE.Object3D[] = [];
      if (scanPointsRef.current?.visible) targets.push(scanPointsRef.current);
      if (staticGroupRef.current?.visible) targets.push(staticGroupRef.current);
      if (terrainMeshRef.current) targets.push(terrainMeshRef.current);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const worldPt: Vec3 = { x: pt.x + ox, y: pt.y + oy, z: pt.z };
        setMeasurePts((prev) => (prev.length >= 2 ? [worldPt] : [...prev, worldPt]));
      }
      return;
    }

    const selectable: THREE.Object3D[] = [];
    if (dynamicGroupRef.current) selectable.push(...dynamicGroupRef.current.children);
    if (staticGroupRef.current) selectable.push(...staticGroupRef.current.children);
    const hits = raycaster.intersectObjects(selectable, true);
    if (hits.length > 0) {
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur && !cur.userData.objectId) cur = cur.parent;
      if (cur?.userData.objectId) {
        onSelectObject(cur.userData.objectId as string);
        return;
      }
    }
    onSelectObject(null);
  };

  // High-res PNG Screenshot Capture
  const handleScreenshot = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `fmcw_studio_${scenePreset}_f${egoTruth.frameIndex}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const measuredDist =
    measurePts.length === 2
      ? {
          d3: Math.hypot(
            measurePts[1].x - measurePts[0].x,
            measurePts[1].y - measurePts[0].y,
            measurePts[1].z - measurePts[0].z
          ),
          dx: measurePts[1].x - measurePts[0].x,
          dy: measurePts[1].y - measurePts[0].y,
          dz: measurePts[1].z - measurePts[0].z,
        }
      : null;

  const camModes: { id: CameraMode; label: string }[] = [
    { id: 'god', label: t(locale, 'camGod') },
    { id: 'third_person', label: t(locale, 'camThird') },
    { id: 'first_person', label: t(locale, 'camFirst') },
    { id: 'lidar_view', label: t(locale, 'camLidar') },
    { id: 'top_down', label: t(locale, 'camTop') },
    { id: 'free_fly', label: t(locale, 'camFree') },
  ];

  const colorModes: { id: PointColorMode; label: string }[] = [
    { id: 'doppler', label: 'Doppler' },
    { id: 'height', label: locale === 'zh' ? '高度 Z' : 'Height' },
    { id: 'range', label: locale === 'zh' ? '距离 R' : 'Range' },
    { id: 'intensity', label: locale === 'zh' ? '强度 I' : 'Intensity' },
    { id: 'time', label: locale === 'zh' ? '时间 Δt' : 'Time' },
    { id: 'residual', label: locale === 'zh' ? '残差' : 'Residual' },
  ];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#080B12] select-none">
      {/* Three.js WebGL Mount */}
      <div
        ref={containerRef}
        onClick={handleCanvasClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`h-full w-full ${
          routePickMode
            ? 'cursor-crosshair'
            : drivingMode
            ? 'cursor-grab active:cursor-grabbing'
            : 'cursor-crosshair'
        }`}
      />

      {/* Unified Non-Overlapping Single-Row Top Viewport Toolbar (hidden in Play Mode where PlayModeHud owns top controls) */}
      {!playMode && (
      <div className="pointer-events-none absolute top-2 left-2 right-2 z-20 flex items-center justify-between gap-1 overflow-x-auto">
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded border border-slate-800/90 bg-[#0D131F]/95 px-1.5 py-0.5 text-[10px] text-slate-200 shadow-lg">
          <div className="flex items-center gap-1 pr-1 border-r border-slate-800">
            <Eye className="h-3 w-3 text-cyan-400" />
            <select
              aria-label="Camera Mode"
              value={layers.cameraMode}
              onChange={(e) => onUpdateLayers({ cameraMode: e.target.value as CameraMode })}
              className="bg-slate-900 text-slate-100 rounded border border-slate-700 px-1 py-0.5 text-[10px] focus:outline-none focus:border-cyan-500"
            >
              {camModes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Scene Display Mode"
            value={layers.sceneMode}
            onChange={(e) => onUpdateLayers({ sceneMode: e.target.value as ViewportLayers['sceneMode'] })}
            className="bg-slate-900 text-slate-200 rounded border border-slate-700 px-1 py-0.5 text-[10px]"
          >
            <option value="solid">PBR</option>
            <option value="translucent">X-Ray</option>
            <option value="wireframe">Wire</option>
            <option value="hidden">Off</option>
          </select>

          <select
            aria-label="Visual Quality Tier"
            value={layers.qualityTier ?? 'high'}
            onChange={(e) => {
              const tier = e.target.value as VisualQualityTier;
              onUpdateLayers({ qualityTier: tier });
              const renderer = rendererRef.current;
              const sun = sunLightRef.current;
              const spec = QUALITY_TIER_SPECS[tier];
              if (renderer) {
                const isSw = renderer.domElement.dataset.softwareGl === '1';
                renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, spec.maxPixelRatio));
                renderer.shadowMap.enabled = !isSw && spec.shadowsEnabled;
                if (sun && !isSw) {
                  sun.castShadow = spec.shadowsEnabled;
                  if (sun.shadow.mapSize.x !== spec.shadowMapSize) {
                    sun.shadow.mapSize.set(spec.shadowMapSize, spec.shadowMapSize);
                    sun.shadow.map?.dispose();
                    sun.shadow.map = null;
                  }
                }
                anisotropyRef.current = Math.min(spec.anisotropyCap, renderer.capabilities.getMaxAnisotropy() || 1);
                requestRenderRef.current();
              }
            }}
            className="bg-slate-900 text-amber-300 rounded border border-slate-700 px-1 py-0.5 text-[10px]"
            title={locale === 'zh' ? '画质分级（不影响 LiDAR 物理射线计算）' : 'Visual Quality Tier (Zero impact on LiDAR physics)'}
          >
            <option value="low">{locale === 'zh' ? '低画质' : 'Low'}</option>
            <option value="medium">{locale === 'zh' ? '中画质' : 'Med'}</option>
            <option value="high">{locale === 'zh' ? '高画质' : 'High'}</option>
            <option value="ultra">{locale === 'zh' ? '极致' : 'Ultra'}</option>
          </select>

          <select
            aria-label="Point Color Mode"
            value={layers.colorMode}
            onChange={(e) => onUpdateLayers({ colorMode: e.target.value as PointColorMode })}
            className="bg-slate-900 text-cyan-300 rounded border border-slate-700 px-1 py-0.5 text-[10px]"
          >
            {colorModes.map((cm) => (
              <option key={cm.id} value={cm.id}>
                {cm.label}
              </option>
            ))}
          </select>

          {[
            { key: 'showLiveScan' as const, label: locale === 'zh' ? '点云' : 'Scan' },
            { key: 'showAccumulatedMap' as const, label: locale === 'zh' ? '地图' : 'Map' },
            { key: 'showScanRays' as const, label: locale === 'zh' ? '射线' : 'Rays' },
            { key: 'showDopplerField' as const, label: locale === 'zh' ? '多普勒' : 'Dop' },
            { key: 'showGtTrajectory' as const, label: 'GT' },
            { key: 'showEstTrajectory' as const, label: 'EST' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onUpdateLayers({ [item.key]: !layers[item.key] })}
              className={`whitespace-nowrap px-1.5 py-0.5 rounded border text-[10px] transition-colors ${
                layers[item.key]
                  ? 'border-cyan-500/70 bg-cyan-950/80 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded border border-slate-800/90 bg-[#0D131F]/95 px-1.5 py-0.5 text-[10px] shadow-lg">
          <button
            type="button"
            onClick={() => onUpdateLayers({ showPhysicsColliders: !layers.showPhysicsColliders })}
            className={`flex items-center gap-0.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] ${
              layers.showPhysicsColliders
                ? 'border-emerald-500 bg-emerald-950/80 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
            title={locale === 'zh' ? '显示 Rapier3D 物理碰撞体调试线框' : 'Toggle Rapier3D Physics Colliders'}
          >
            <Box className="h-3 w-3" />
            <span>Phys</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateLayers({
                multiViewportMode: layers.multiViewportMode === 'triple_split' ? 'single' : 'triple_split',
              })
            }
            className={`flex items-center gap-0.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] ${
              layers.multiViewportMode === 'triple_split'
                ? 'border-cyan-500 bg-cyan-950/80 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
            title={locale === 'zh' ? '切换多视口分屏 (3D世界 + 4D点云 + SLAM地图)' : 'Toggle Triple-Viewport Split'}
          >
            <Columns3 className="h-3 w-3" />
            <span>3-View</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMeasureMode((v) => !v);
              setMeasurePts([]);
            }}
            className={`flex items-center gap-0.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] ${
              measureMode
                ? 'border-amber-400 bg-amber-950/80 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
            title={t(locale, 'measureTool')}
          >
            <Ruler className="h-3 w-3" />
            <span>{locale === 'zh' ? '测距' : 'Dist'}</span>
          </button>

          <button
            type="button"
            onClick={handleScreenshot}
            className="flex items-center gap-0.5 whitespace-nowrap rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
            title={t(locale, 'screenshotBtn')}
          >
            <Camera className="h-3 w-3" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={onToggleZenMode}
            className="flex items-center gap-0.5 whitespace-nowrap rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
            title={zenMode ? t(locale, 'exitZen') : t(locale, 'zenMode')}
          >
            {zenMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            <span>{zenMode ? (locale === 'zh' ? '退出' : 'Exit') : locale === 'zh' ? '全屏' : 'Zen'}</span>
          </button>
        </div>
      </div>
      )}

      {/* Measurement Result Banner */}
      {measureMode && (
        <div className="pointer-events-auto absolute top-20 right-2.5 rounded border border-amber-500/70 bg-[#14110A]/95 px-3 py-1.5 font-mono text-[11px] text-amber-200 shadow-lg">
          <div className="flex items-center justify-between gap-4">
            <span>
              {measurePts.length === 0
                ? locale === 'zh'
                  ? '点击 3D 点云/场景选择起点 A'
                  : 'Click point A in 3D view'
                : measurePts.length === 1
                ? locale === 'zh'
                  ? '已选起点 A，请点击终点 B'
                  : 'Point A set — click point B'
                : `Δ3D = ${measuredDist!.d3.toFixed(3)} m  (ΔX ${measuredDist!.dx.toFixed(2)}, ΔY ${measuredDist!.dy.toFixed(2)}, ΔZ ${measuredDist!.dz.toFixed(2)})`}
            </span>
            <button
              type="button"
              onClick={() => {
                setMeasureMode(false);
                setMeasurePts([]);
              }}
              className="text-amber-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unified Non-Overlapping Bottom HUD Bar (hidden during Driving Mode or Play Mode) */}
      {!drivingMode && !playMode && (
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-2.5 rounded border border-slate-800/80 bg-[#0B101A]/95 px-2.5 py-1 font-mono text-[10px] tabular-nums text-slate-300">
            <span>
              EGO <strong className="text-cyan-300">{egoTruth.pose.position.x.toFixed(1)}</strong>,{' '}
              <strong className="text-cyan-300">{egoTruth.pose.position.y.toFixed(1)}</strong>,{' '}
              <strong className="text-cyan-300">{egoTruth.pose.position.z.toFixed(2)}</strong>m
            </span>
            <span className="text-slate-600">|</span>
            <span>
              |v| <strong className="text-emerald-300">{Math.hypot(egoTruth.velocityWorld.x, egoTruth.velocityWorld.y, egoTruth.velocityWorld.z).toFixed(2)}</strong> m/s
            </span>
            <span className="text-slate-600">|</span>
            <span>
              PTS <strong className="text-slate-100">{latestScan.length}</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              {(worldDims.widthM / 1000).toFixed(1)}×{(worldDims.lengthM / 1000).toFixed(1)} km
            </span>
          </div>

          {(layers.colorMode !== 'doppler' || (layers.showReconstructedSurfels && reconstructedSurfels.length > 0)) && <div className="flex items-center gap-2 rounded border border-slate-800/80 bg-[#0B101A]/95 px-2.5 py-1 font-mono text-[10px] text-slate-300">
            {layers.colorMode !== 'doppler' && (
              <>
                <span>LOW</span>
                <div className="h-2 w-20 rounded-sm bg-gradient-to-r from-[#30123B] via-[#1AE4B6] to-[#7A0403]" />
                <span>{layers.colorMode.toUpperCase()}</span>
              </>
            )}
            {layers.showReconstructedSurfels && reconstructedSurfels.length > 0 && (
              <span className="ml-1 border-l border-slate-700 pl-2 text-[10px]">
                <span className="text-cyan-300">■观测</span> <span className="text-amber-400">■推估</span>{' '}
                <span className="text-violet-400">■补全</span>
              </span>
            )}
          </div>}
        </div>
      )}
    </div>
  );
};
