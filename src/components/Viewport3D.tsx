import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  Eye,
  Maximize2,
  Minimize2,
  Ruler,
  X,
} from 'lucide-react';
import { evaluateTerrainHeight, WORLD_PRESET_META } from '../core/world';
import type {
  CameraMode,
  GroundTruthState,
  LidarPoint,
  ObjectStateAtTime,
  PointColorMode,
  Pose6D,
  ReconstructedSurfel,
  SceneObject,
  ScenePresetId,
  SlamOutput,
  Vec3,
  ViewportLayers,
  WorldDimensionsConfig,
} from '../core/types';
import { t, type Locale } from '../i18n';

interface Viewport3DProps {
  locale: Locale;
  scenePreset: ScenePresetId;
  worldDims: WorldDimensionsConfig;
  staticObjects: SceneObject[];
  dynamicObjects: SceneObject[];
  dynamicStates: ObjectStateAtTime[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  egoTruth: GroundTruthState;
  latestScan: LidarPoint[];
  latestSlamOutput: SlamOutput | null;
  sampledRaysWorld: Float32Array;
  accumulatedMapPoints: Float32Array;
  reconstructedSurfels: ReconstructedSurfel[];
  gtTrajectory: Pose6D[];
  estTrajectory: Pose6D[];
  plannedWaypoints: Vec3[];
  layers: ViewportLayers;
  onUpdateLayers: (patch: Partial<ViewportLayers>) => void;
  importedMeshes: Record<string, THREE.Object3D>;
  zenMode: boolean;
  onToggleZenMode: () => void;
  simRunning: boolean;
  hideTerrain?: boolean;
}

/** Scientific perceptual colormap helpers */
function colorTurbo(val01: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, val01));
  const r = Math.max(0, Math.min(1, 0.135 + x * (4.615 + x * (-42.66 + x * (132.13 + x * (-152.94 + x * 59.28))))));
  const g = Math.max(0, Math.min(1, 0.091 + x * (2.264 + x * (14.02 + x * (-32.21 + x * (18.92 - x * 3.16))))));
  const b = Math.max(0, Math.min(1, 0.106 + x * (12.75 + x * (-60.58 + x * (110.36 + x * (-89.9 + x * 27.34))))));
  return [r, g, b];
}

function colorDivergingDoppler(vMps: number, maxAbs = 14): [number, number, number] {
  const s = Math.max(-1, Math.min(1, vMps / maxAbs));
  if (s < 0) {
    const k = -s;
    return [0.95 * (1 - k) + 0.08 * k, 0.96 * (1 - k) + 0.62 * k, 0.98 * (1 - k) + 0.98 * k];
  }
  const k = s;
  return [0.95 * (1 - k) + 0.96 * k, 0.96 * (1 - k) + 0.28 * k, 0.98 * (1 - k) + 0.16 * k];
}

function colorPoint(
  pt: LidarPoint,
  residual: number,
  isDynamic: boolean,
  mode: PointColorMode,
  scanPeriod: number
): [number, number, number] {
  if (mode === 'doppler') {
    if (isDynamic && Math.abs(pt.doppler) > 0.6) return [1.0, 0.36, 0.22];
    return colorDivergingDoppler(pt.doppler, 12);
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
  // residual
  if (isDynamic) return [1.0, 0.25, 0.35];
  return colorTurbo(Math.min(1, residual / 1.5));
}

/** Build a Three.js Group for a SceneObject with real architectural detailParts */
function buildObjectMesh(obj: SceneObject, importedMeshes: Record<string, THREE.Object3D>, wireframe: boolean, translucent: boolean): THREE.Group {
  const group = new THREE.Group();
  group.userData.objectId = obj.id;

  const opacity = translucent ? 0.38 : 1.0;

  if (obj.importedAssetId && importedMeshes[obj.importedAssetId]) {
    const clone = importedMeshes[obj.importedAssetId].clone(true);
    const sx = obj.scale?.x ?? 1;
    const sy = obj.scale?.y ?? 1;
    const sz = obj.scale?.z ?? 1;
    clone.scale.set(sx, sy, sz);
    group.add(clone);
    return group;
  }

  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(obj.color),
    roughness: obj.kind === 'vehicle' || obj.kind === 'container' ? 0.42 : 0.78,
    metalness: obj.kind === 'vehicle' || obj.kind === 'tower' || obj.kind === 'sign_gantry' ? 0.45 : 0.14,
    wireframe,
    transparent: translucent,
    opacity,
  });

  if (obj.kind === 'pillar' || obj.kind === 'tree') {
    const r = Math.max(0.15, obj.dimensions.x * 0.5);
    const h = Math.max(0.5, obj.dimensions.z);
    if (obj.kind === 'tree') {
      const trunkGeo = new THREE.CylinderGeometry(r * 0.18, r * 0.24, h * 0.55, 8);
      trunkGeo.rotateX(Math.PI / 2);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#4A3628', roughness: 0.92, wireframe, transparent: translucent, opacity });
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(0, 0, h * 0.275);
      group.add(trunk);

      const canopyGeo = new THREE.ConeGeometry(r, h * 0.65, 9);
      canopyGeo.rotateX(Math.PI / 2);
      const canopy = new THREE.Mesh(canopyGeo, baseMat);
      canopy.position.set(0, 0, h * 0.68);
      group.add(canopy);
    } else {
      const geo = new THREE.CylinderGeometry(r, r, h, 14);
      geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, baseMat);
      m.position.set(0, 0, h * 0.5);
      group.add(m);
    }
  } else if (obj.kind === 'pedestrian') {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.35, 10).rotateX(Math.PI / 2), baseMat);
    torso.position.set(0, 0, 0.72);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), baseMat);
    head.position.set(0, 0, 1.56);
    group.add(torso, head);
  } else if (obj.kind === 'drone') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.2), baseMat);
    const armMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.6, roughness: 0.35, wireframe, transparent: translucent, opacity });
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.06), armMat);
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.06), armMat);
    group.add(body, arm1, arm2);
  } else if (obj.kind === 'vehicle') {
    const { x: lx, y: ly, z: lz } = obj.dimensions;
    const body = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz * 0.58), baseMat);
    body.position.set(0, 0, lz * 0.38);
    const cabinMat = new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.6, roughness: 0.22, wireframe, transparent: translucent, opacity });
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.55, ly * 0.86, lz * 0.4), cabinMat);
    cabin.position.set(-lx * 0.05, 0, lz * 0.78);
    group.add(body, cabin);
  } else if (obj.kind === 'rock') {
    const geo = new THREE.DodecahedronGeometry(Math.max(0.5, obj.dimensions.x * 0.5), 0);
    const m = new THREE.Mesh(geo, baseMat);
    m.scale.set(1, obj.dimensions.y / Math.max(0.5, obj.dimensions.x), obj.dimensions.z / Math.max(0.5, obj.dimensions.x));
    m.position.set(0, 0, obj.dimensions.z * 0.45);
    group.add(m);
  } else {
    // Building, wall, container, barrier, tower, arch_segment, sign_gantry
    const { x: lx, y: ly, z: lz } = obj.dimensions;
    const body = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz), baseMat);
    body.position.set(0, 0, lz * 0.5);
    group.add(body);

    // Render physical architectural detailParts (pilasters, window mullions, cornices, steps)
    if (obj.detailParts && obj.detailParts.length > 0) {
      for (const part of obj.detailParts) {
        const pMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(part.color ?? '#475569'),
          roughness: part.roughness ?? 0.62,
          metalness: part.metalness ?? 0.25,
          wireframe,
          transparent: translucent,
          opacity,
        });
        let pGeo: THREE.BufferGeometry;
        if (part.kind === 'cylinder') {
          pGeo = new THREE.CylinderGeometry(part.size.x, part.size.x, part.size.z, 10);
          pGeo.rotateX(Math.PI / 2);
        } else {
          pGeo = new THREE.BoxGeometry(part.size.x, part.size.y, part.size.z);
        }
        const pm = new THREE.Mesh(pGeo, pMat);
        pm.position.set(part.offset.x, part.offset.y, part.offset.z);
        group.add(pm);
      }
    }
  }

  return group;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  locale,
  scenePreset,
  worldDims,
  staticObjects,
  dynamicObjects,
  dynamicStates,
  selectedObjectId,
  onSelectObject,
  egoTruth,
  latestScan,
  latestSlamOutput,
  sampledRaysWorld,
  accumulatedMapPoints,
  reconstructedSurfels,
  gtTrajectory,
  estTrajectory,
  plannedWaypoints,
  layers,
  onUpdateLayers,
  importedMeshes,
  zenMode,
  onToggleZenMode,
  hideTerrain = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const afterDrawRef = useRef<() => void>(() => {});

  // Scene sub-groups
  const worldRootRef = useRef<THREE.Group | null>(null);
  const staticGroupRef = useRef<THREE.Group | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const terrainMeshRef = useRef<THREE.Mesh | null>(null);
  const groundGridRef = useRef<THREE.Group | null>(null);
  const egoGroupRef = useRef<THREE.Group | null>(null);
  const scanPointsRef = useRef<THREE.Points | null>(null);
  const mapPointsRef = useRef<THREE.Points | null>(null);
  const surfelMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const raysLineRef = useRef<THREE.LineSegments | null>(null);
  const dopplerFieldRef = useRef<THREE.LineSegments | null>(null);
  const dynVelLineRef = useRef<THREE.LineSegments | null>(null);
  const gtLineRef = useRef<THREE.Line | null>(null);
  const estLineRef = useRef<THREE.Line | null>(null);
  const planLineRef = useRef<THREE.Line | null>(null);
  const measureLineRef = useRef<THREE.Line | null>(null);
  const selectionBoxRef = useRef<THREE.BoxHelper | null>(null);

  // Floating-origin quantized offset (keeps float32 precision crisp at 10–30 km!)
  const originRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const prevTerrainKeyRef = useRef<string>('');
  const prevCameraModeRef = useRef<CameraMode>('god');
  const prevFrameContextRef = useRef<string>('');

  // Interactive 3D measurement tool state
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<Vec3[]>([]);

  // Initialize Three.js WebGLRenderer, RoomEnvironment, OrbitControls, and coalesced render scheduler
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true, // enables instant PNG screenshot capture
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glRendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(glRendererStr);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(el.clientWidth || 900, el.clientHeight || 600);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080B12');
    scene.fog = new THREE.FogExp2('#080B12', 0.0018);
    sceneRef.current = scene;

    // RoomEnvironment IBL for realistic metallic/dielectric vehicle & building materials
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // Key + fill + hemisphere lighting (Z-up)
    const hemi = new THREE.HemisphereLight('#CBD5E1', '#1E293B', 0.72);
    hemi.position.set(0, 0, 100);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#F8FAFC', 1.35);
    dirLight.position.set(85, -65, 130);
    if (!isSoftwareGl) {
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.42);
    rimLight.position.set(-90, 80, 60);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(54, (el.clientWidth || 900) / Math.max(1, el.clientHeight || 600), 0.2, 2200);
    camera.up.set(0, 0, 1);
    camera.position.set(-34, -26, 24);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 850;
    controls.minDistance = 2.0;
    controls.target.set(8, 0, 2);
    controls.update();
    controlsRef.current = controls;

    // Root groups
    const worldRoot = new THREE.Group();
    scene.add(worldRoot);
    worldRootRef.current = worldRoot;

    // Ground plane + crisp metric reference grid (Z-up)
    const groundGroup = new THREE.Group();
    const groundGeo = new THREE.PlaneGeometry(1400, 1400);
    const groundMat = new THREE.MeshStandardMaterial({ color: '#0C121E', roughness: 0.94, metalness: 0.05 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.set(0, 0, -0.02);
    groundGroup.add(groundMesh);

    const grid = new THREE.GridHelper(600, 60, '#1E3A5F', '#142033');
    grid.rotation.x = Math.PI / 2;
    grid.position.set(0, 0, 0.01);
    groundGroup.add(grid);
    worldRoot.add(groundGroup);
    groundGridRef.current = groundGroup;

    const staticGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    worldRoot.add(staticGroup, dynamicGroup);
    staticGroupRef.current = staticGroup;
    dynamicGroupRef.current = dynamicGroup;

    // Ego carrier + LiDAR optical head + RGB axes triad
    const egoGroup = new THREE.Group();
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.9, 1.35),
      new THREE.MeshStandardMaterial({ color: '#0EA5E9', metalness: 0.52, roughness: 0.32 })
    );
    chassis.position.set(0, 0, -0.85);
    const lidarHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.26, 16).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', metalness: 0.8, roughness: 0.18 })
    );
    const lidarBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.20, 0.07, 16).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#22D3EE' })
    );
    const axes = new THREE.AxesHelper(2.6);
    egoGroup.add(chassis, lidarHead, lidarBand, axes);
    worldRoot.add(egoGroup);
    egoGroupRef.current = egoGroup;

    // Live scan point cloud
    const scanGeo = new THREE.BufferGeometry();
    const scanMat = new THREE.PointsMaterial({ size: 0.22, vertexColors: true, sizeAttenuation: true });
    const scanPoints = new THREE.Points(scanGeo, scanMat);
    scanPoints.frustumCulled = false;
    worldRoot.add(scanPoints);
    scanPointsRef.current = scanPoints;

    // Accumulated map point cloud
    const mapGeo = new THREE.BufferGeometry();
    const mapMat = new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, opacity: 0.72, sizeAttenuation: true });
    const mapPoints = new THREE.Points(mapGeo, mapMat);
    mapPoints.frustumCulled = false;
    worldRoot.add(mapPoints);
    mapPointsRef.current = mapPoints;

    // Scan rays overlay
    const raysGeo = new THREE.BufferGeometry();
    const raysMat = new THREE.LineBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.28 });
    const raysLine = new THREE.LineSegments(raysGeo, raysMat);
    raysLine.frustumCulled = false;
    worldRoot.add(raysLine);
    raysLineRef.current = raysLine;

    // Doppler velocity vector field overlay
    const dopGeo = new THREE.BufferGeometry();
    const dopMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 });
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

    // Trajectories: GT (emerald), Est (rose/amber), Planned path (muted cyan)
    const gtLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#10B981' }));
    gtLine.frustumCulled = false;
    const estLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#F43F5E' }));
    estLine.frustumCulled = false;
    const planLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.35 })
    );
    planLine.frustumCulled = false;
    const measureLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#FACC15' }));
    measureLine.frustumCulled = false;

    worldRoot.add(gtLine, estLine, planLine, measureLine);
    gtLineRef.current = gtLine;
    estLineRef.current = estLine;
    planLineRef.current = planLine;
    measureLineRef.current = measureLine;

    // Coalesced demand-driven renderer (never spins a continuous rAF on SwiftShader!)
    let rafId = 0;
    let dirty = false;
    const draw = () => {
      rafId = 0;
      if (!dirty) return;
      dirty = false;
      controls.update();
      renderer.render(scene, camera);
    };
    const requestRender = () => {
      dirty = true;
      if (!rafId) rafId = requestAnimationFrame(draw);
    };
    requestRenderRef.current = requestRender;
    afterDrawRef.current = () => {
      requestRender();
    };

    controls.addEventListener('change', requestRender);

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
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  // Update floating origin with Math.round so near-zero negative coordinates stay centered at [0, 0]
  const ox = Math.round(egoTruth.pose.position.x / 256) * 256;
  const oy = Math.round(egoTruth.pose.position.y / 256) * 256;
  originRef.current = { x: ox, y: oy, z: 0 };

  // Update sky/fog + continuous analytical terrain heightfield mesh
  useEffect(() => {
    const scene = sceneRef.current;
    const worldRoot = worldRootRef.current;
    const groundGrid = groundGridRef.current;
    if (!scene || !worldRoot) return;

    const meta = WORLD_PRESET_META[scenePreset];
    scene.background = new THREE.Color(meta.skyColorHex);
    scene.fog = new THREE.FogExp2(meta.skyColorHex, meta.fogDensity);

    const hasTerrain = !hideTerrain && meta.hasTerrain && worldDims.terrainAmplitudeM > 0.1;
    if (groundGrid) groundGrid.visible = !hideTerrain && !hasTerrain && layers.sceneMode !== 'hidden';

    const terrainKey = `${scenePreset}_${worldDims.terrainAmplitudeM}_${ox}_${oy}_${layers.sceneMode}_${hideTerrain}`;
    if (terrainKey !== prevTerrainKeyRef.current) {
      prevTerrainKeyRef.current = terrainKey;
      if (terrainMeshRef.current) {
        worldRoot.remove(terrainMeshRef.current);
        terrainMeshRef.current.geometry.dispose();
        (terrainMeshRef.current.material as THREE.Material).dispose();
        terrainMeshRef.current = null;
      }

      if (hasTerrain && layers.sceneMode !== 'hidden') {
        const size = 480;
        const segs = 68;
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

          // High-contrast dark topographic elevation bands + contour cue so bright Doppler points pop cleanly
          const hNorm = Math.max(0, Math.min(1, (wz + worldDims.terrainAmplitudeM * 0.4) / (worldDims.terrainAmplitudeM * 1.4 + 1)));
          const contour = Math.abs((wz % 4 + 4) % 4) < 0.22 ? 0.035 : 0;
          if (scenePreset === 'forest') {
            c.setRGB(0.03 + hNorm * 0.04 + contour, 0.06 + hNorm * 0.08 + contour, 0.04 + hNorm * 0.04 + contour);
          } else {
            c.setRGB(0.04 + hNorm * 0.08 + contour, 0.05 + hNorm * 0.09 + contour, 0.08 + hNorm * 0.11 + contour);
          }
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.computeVertexNormals();

        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.96,
          metalness: 0.02,
          envMapIntensity: 0.18,
          wireframe: layers.sceneMode === 'wireframe',
          transparent: layers.sceneMode === 'translucent',
          opacity: layers.sceneMode === 'translucent' ? 0.45 : 1.0,
        });
        const mesh = new THREE.Mesh(geo, mat);
        worldRoot.add(mesh);
        terrainMeshRef.current = mesh;
      }
    }

    requestRenderRef.current();
  }, [scenePreset, worldDims.terrainAmplitudeM, ox, oy, layers.sceneMode, hideTerrain]);

  // Rebuild static scene objects (chunked + detailed architectural sub-parts)
  useEffect(() => {
    const group = staticGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      const ch = group.children.pop()!;
      group.remove(ch);
    }
    group.visible = layers.sceneMode !== 'hidden';
    if (layers.sceneMode === 'hidden') {
      requestRenderRef.current();
      return;
    }

    const wireframe = layers.sceneMode === 'wireframe';
    const translucent = layers.sceneMode === 'translucent';

    for (const obj of staticObjects) {
      const m = buildObjectMesh(obj, importedMeshes, wireframe, translucent);
      m.position.set(obj.position.x - ox, obj.position.y - oy, obj.position.z);
      m.rotation.set(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z, 'ZYX');
      group.add(m);
    }
    requestRenderRef.current();
  }, [staticObjects, layers.sceneMode, ox, oy, importedMeshes]);

  // Rebuild dynamic object meshes & update real-time transforms + velocity vectors
  useEffect(() => {
    const group = dynamicGroupRef.current;
    const dynLine = dynVelLineRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      group.remove(group.children.pop()!);
    }

    const wireframe = layers.sceneMode === 'wireframe';
    const translucent = layers.sceneMode === 'translucent';
    const stateMap = new Map(dynamicStates.map((s) => [s.id, s]));
    const velCoords: number[] = [];

    for (const obj of dynamicObjects) {
      const m = buildObjectMesh(obj, importedMeshes, wireframe, translucent);
      const st = stateMap.get(obj.id);
      if (st) {
        m.position.set(st.pose.position.x - ox, st.pose.position.y - oy, st.pose.position.z);
        m.quaternion.set(st.pose.quaternion.x, st.pose.quaternion.y, st.pose.quaternion.z, st.pose.quaternion.w);
        const spd = Math.hypot(st.linearVelocityWorld.x, st.linearVelocityWorld.y, st.linearVelocityWorld.z);
        if (layers.showDynamicVectors && spd > 0.25) {
          const sx = st.pose.position.x - ox;
          const sy = st.pose.position.y - oy;
          const sz = st.pose.position.z + obj.dimensions.z * 0.75;
          velCoords.push(sx, sy, sz, sx + st.linearVelocityWorld.x * 0.65, sy + st.linearVelocityWorld.y * 0.65, sz + st.linearVelocityWorld.z * 0.65);
        }
      } else {
        m.position.set(obj.position.x - ox, obj.position.y - oy, obj.position.z);
        m.rotation.set(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z, 'ZYX');
      }
      group.add(m);
    }

    if (dynLine) {
      dynLine.visible = layers.showDynamicVectors && velCoords.length > 0;
      dynLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(velCoords, 3));
    }

    // Highlight selected object with wireframe BoxHelper
    const worldRoot = worldRootRef.current;
    if (worldRoot) {
      if (selectionBoxRef.current) {
        worldRoot.remove(selectionBoxRef.current);
        selectionBoxRef.current.dispose();
        selectionBoxRef.current = null;
      }
      if (selectedObjectId) {
        const target =
          dynamicGroupRef.current?.children.find((c) => c.userData.objectId === selectedObjectId) ??
          staticGroupRef.current?.children.find((c) => c.userData.objectId === selectedObjectId);
        if (target) {
          const bh = new THREE.BoxHelper(target, 0x38bdf8);
          worldRoot.add(bh);
          selectionBoxRef.current = bh;
        }
      }
    }

    requestRenderRef.current();
  }, [dynamicObjects, dynamicStates, selectedObjectId, layers.sceneMode, layers.showDynamicVectors, ox, oy, importedMeshes]);

  // Render Mode C/D Reconstructed Surfels (explicitly color-coded by observed / inferred / completed)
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

  // Update Ego pose, Live Scan Points, Scan Rays, Doppler Vector Field, Accumulated Map, Trajectories & Camera
  useEffect(() => {
    const egoGroup = egoGroupRef.current;
    const scanPoints = scanPointsRef.current;
    const mapPoints = mapPointsRef.current;
    const raysLine = raysLineRef.current;
    const dopLine = dopplerFieldRef.current;
    const gtLine = gtLineRef.current;
    const estLine = estLineRef.current;
    const planLine = planLineRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;

    const ex = egoTruth.pose.position.x - ox;
    const ey = egoTruth.pose.position.y - oy;
    const ez = egoTruth.pose.position.z;
    const q = egoTruth.pose.quaternion;

    if (egoGroup) {
      egoGroup.position.set(ex, ey, ez);
      egoGroup.quaternion.set(q.x, q.y, q.z, q.w);
    }

    // Live FMCW point cloud + Doppler velocity vector field
    if (scanPoints) {
      scanPoints.visible = layers.showLiveScan && latestScan.length > 0;
      (scanPoints.material as THREE.PointsMaterial).size = layers.pointSize;

      if (latestScan.length > 0) {
        const n = latestScan.length;
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        const dopPos: number[] = [];
        const dopCol: number[] = [];

        const qThree = new THREE.Quaternion(q.x, q.y, q.z, q.w);
        const vTmp = new THREE.Vector3();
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
          const [r, g, b] = colorPoint(pt, res, isDyn, layers.colorMode, 0.1);
          col[i * 3] = r;
          col[i * 3 + 1] = g;
          col[i * 3 + 2] = b;

          if (layers.showDopplerField && i % 4 === 0 && Math.abs(pt.doppler) > 0.35) {
            const len = Math.max(0.01, Math.hypot(vTmp.x, vTmp.y, vTmp.z));
            const scale = Math.max(-4.5, Math.min(4.5, pt.doppler * 0.25));
            dopPos.push(wx, wy, wz, wx + (vTmp.x / len) * scale, wy + (vTmp.y / len) * scale, wz + (vTmp.z / len) * scale);
            const [dr, dg, db] = colorDivergingDoppler(pt.doppler, 10);
            dopCol.push(dr, dg, db, dr, dg, db);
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
    if (gtLine) {
      gtLine.visible = layers.showGtTrajectory && gtTrajectory.length >= 2;
      if (gtLine.visible) {
        const arr = new Float32Array(gtTrajectory.length * 3);
        for (let i = 0; i < gtTrajectory.length; i++) {
          arr[i * 3] = gtTrajectory[i].position.x - ox;
          arr[i * 3 + 1] = gtTrajectory[i].position.y - oy;
          arr[i * 3 + 2] = gtTrajectory[i].position.z + 0.12;
        }
        gtLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }
    if (estLine) {
      estLine.visible = layers.showEstTrajectory && estTrajectory.length >= 2;
      if (estLine.visible) {
        const arr = new Float32Array(estTrajectory.length * 3);
        for (let i = 0; i < estTrajectory.length; i++) {
          arr[i * 3] = estTrajectory[i].position.x - ox;
          arr[i * 3 + 1] = estTrajectory[i].position.y - oy;
          arr[i * 3 + 2] = estTrajectory[i].position.z + 0.18;
        }
        estLine.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
    }
    if (planLine) {
      planLine.visible = plannedWaypoints.length >= 2;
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

    // Camera modes (6 research perspectives)
    if (camera && controls) {
      const qEgo = new THREE.Quaternion(q.x, q.y, q.z, q.w);
      const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(qEgo);
      const camMode = layers.cameraMode;
      const modeChanged = prevCameraModeRef.current !== camMode;
      const frameCtx = `${scenePreset}_${ox}_${oy}_${hideTerrain}`;
      const ctxChanged = prevFrameContextRef.current !== frameCtx;
      prevCameraModeRef.current = camMode;
      prevFrameContextRef.current = frameCtx;

      if (camMode === 'first_person') {
        camera.position.set(ex + fwd.x * 0.4, ey + fwd.y * 0.4, ez + 0.35);
        controls.target.set(ex + fwd.x * 24, ey + fwd.y * 24, ez + fwd.z * 24);
      } else if (camMode === 'third_person') {
        camera.position.set(ex - fwd.x * 16, ey - fwd.y * 16, ez + 8.5);
        controls.target.set(ex + fwd.x * 10, ey + fwd.y * 10, ez + 0.5);
      } else if (camMode === 'lidar_view') {
        camera.position.set(ex - fwd.x * 2.8, ey - fwd.y * 2.8, ez + 1.6);
        controls.target.set(ex + fwd.x * 18, ey + fwd.y * 18, ez);
      } else if (camMode === 'top_down') {
        camera.position.set(ex, ey - 0.1, ez + 140);
        controls.target.set(ex, ey, ez);
      } else if (camMode === 'god' && (modeChanged || ctxChanged)) {
        camera.position.set(ex - 28, ey - 22, ez + 20);
        controls.target.set(ex + 14, ey, ez + 1.5);
      }
      // free_fly: user owns full OrbitControls freely!
    }

    afterDrawRef.current();
  }, [egoTruth, latestScan, latestSlamOutput, sampledRaysWorld, accumulatedMapPoints, gtTrajectory, estTrajectory, plannedWaypoints, layers, ox, oy, scenePreset, hideTerrain]);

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

  // Click handler for object selection OR 3D measurement tool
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
      <div ref={containerRef} onClick={handleCanvasClick} className="h-full w-full cursor-crosshair" />

      {/* Unified Non-Overlapping Top Viewport Toolbar */}
      <div className="pointer-events-none absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded border border-slate-800/90 bg-[#0D131F]/95 px-2 py-1 text-[11px] text-slate-200 shadow-lg">
          <div className="flex items-center gap-1 pr-1 border-r border-slate-800">
            <Eye className="h-3.5 w-3.5 text-cyan-400" />
            <select
              aria-label="Camera Mode"
              value={layers.cameraMode}
              onChange={(e) => onUpdateLayers({ cameraMode: e.target.value as CameraMode })}
              className="bg-slate-900 text-slate-100 rounded border border-slate-700 px-1 py-0.5 text-[11px] focus:outline-none focus:border-cyan-500"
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
            className="bg-slate-900 text-slate-200 rounded border border-slate-700 px-1 py-0.5 text-[11px]"
          >
            <option value="solid">Solid</option>
            <option value="translucent">X-Ray</option>
            <option value="wireframe">Wire</option>
            <option value="hidden">Off</option>
          </select>

          <select
            aria-label="Point Color Mode"
            value={layers.colorMode}
            onChange={(e) => onUpdateLayers({ colorMode: e.target.value as PointColorMode })}
            className="bg-slate-900 text-cyan-300 rounded border border-slate-700 px-1 py-0.5 text-[11px]"
          >
            {colorModes.map((cm) => (
              <option key={cm.id} value={cm.id}>
                {cm.label}
              </option>
            ))}
          </select>

          {[
            { key: 'showLiveScan' as const, label: t(locale, 'layerScan') },
            { key: 'showAccumulatedMap' as const, label: t(locale, 'layerMap') },
            { key: 'showReconstructedSurfels' as const, label: t(locale, 'layerSurfels') },
            { key: 'showScanRays' as const, label: t(locale, 'layerRays') },
            { key: 'showDopplerField' as const, label: t(locale, 'layerDoppler') },
            { key: 'showGtTrajectory' as const, label: t(locale, 'layerGt') },
            { key: 'showEstTrajectory' as const, label: t(locale, 'layerEst') },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onUpdateLayers({ [item.key]: !layers[item.key] })}
              className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors ${
                layers[item.key]
                  ? 'border-cyan-500/70 bg-cyan-950/80 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded border border-slate-800/90 bg-[#0D131F]/95 px-1.5 py-1 text-[11px] shadow-lg">
          <button
            type="button"
            onClick={() => {
              setMeasureMode((v) => !v);
              setMeasurePts([]);
            }}
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
              measureMode
                ? 'border-amber-400 bg-amber-950/80 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
            title={t(locale, 'measureTool')}
          >
            <Ruler className="h-3 w-3" />
            <span>{t(locale, 'measureTool')}</span>
          </button>

          <button
            type="button"
            onClick={handleScreenshot}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
            title={t(locale, 'screenshotBtn')}
          >
            <Camera className="h-3 w-3" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={onToggleZenMode}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
            title={zenMode ? t(locale, 'exitZen') : t(locale, 'zenMode')}
          >
            {zenMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            <span>{zenMode ? t(locale, 'exitZen') : t(locale, 'zenMode')}</span>
          </button>
        </div>
      </div>

      {/* Measurement Result Banner */}
      {measureMode && (
        <div className="pointer-events-auto absolute top-16 right-2.5 rounded border border-amber-500/70 bg-[#14110A]/95 px-3 py-1.5 font-mono text-[11px] text-amber-200 shadow-lg">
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

      {/* Unified Non-Overlapping Bottom HUD Bar */}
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

        <div className="flex items-center gap-2 rounded border border-slate-800/80 bg-[#0B101A]/95 px-2.5 py-1 font-mono text-[10px] text-slate-300">
          {layers.colorMode === 'doppler' ? (
            <>
              <span className="text-cyan-300">-12</span>
              <div className="h-2 w-20 rounded-sm bg-gradient-to-r from-[#149EF8] via-[#F1F5F9] to-[#F44729]" />
              <span className="text-rose-400">+12 m/s</span>
            </>
          ) : (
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
        </div>
      </div>
    </div>
  );
};
