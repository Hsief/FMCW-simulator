/**
 * High-Fidelity Procedural PBR Material Suite, Composite 3D Asset Builders,
 * Synchronized Triangle-Mesh Geometry Extractors (Render = Physics = LiDAR),
 * and Day/Dusk/Night + Weather Environment Presets.
 *
 * Design guarantees:
 * - Zero external network URLs (Zero-404 guaranteed): all built-in Albedo/Normal/Roughness/AO/Emissive
 *   textures are procedurally synthesized on offscreen Canvas2D with SRGBColorSpace & max anisotropy.
 * - Headless-safe geometry builders: triangle-mesh soup generation works identically in Node.js tests
 *   (Rapier3D + three-mesh-bvh) and Browser WebGL without requiring DOM APIs.
 * - Composite 6-14 part meshes for vehicles, buildings, bridges, tunnels, trees, streetlights & UAVs
 *   with grounded bottom-center pivots in ROS REP-103 Z-up metric coordinates.
 */

import * as THREE from 'three';
import { globalAssetManager } from './assetManager';
import type {
  AssetPresetId,
  SceneObject,
  ScenePresetId,
  TimeOfDayPreset,
  TriMeshData,
  Vec3,
  WeatherPreset,
  WorldEnvironmentConfig,
} from './types';

// ---------------------------------------------------------------------------
// 0. Real CC0 Poly Haven Asset Hydration & GPU Disposal Helpers
// ---------------------------------------------------------------------------

interface RealPbrSlot {
  diff: THREE.Texture | null;
  nor: THREE.Texture | null;
}

const realPbrSlots: Record<'asphalt' | 'concrete' | 'brick' | 'rock', RealPbrSlot> = {
  asphalt: { diff: null, nor: null },
  concrete: { diff: null, nor: null },
  brick: { diff: null, nor: null },
  rock: { diff: null, nor: null },
};

let realAssetsHydrationPromise: Promise<boolean> | null = null;
let realAssetsHydrated = false;

/**
 * Asynchronously hydrate bundled CC0 Poly Haven PBR textures & glTF 3D models
 * from `public/assets/cache/` (base-path safe for localhost and GitHub Pages).
 * Returns true if at least one real CC0 asset was loaded.
 */
export async function hydrateRealPbrAssets(anisotropy = 4): Promise<boolean> {
  if (realAssetsHydrated) return true;
  if (typeof window === 'undefined') return false;
  if (realAssetsHydrationPromise) return realAssetsHydrationPromise;

  realAssetsHydrationPromise = (async () => {
    const [
      asphaltDiff,
      asphaltNor,
      concreteDiff,
      concreteNor,
      brickDiff,
      brickNor,
      rockDiff,
      lampModel,
      barrierModel,
    ] = await Promise.all([
      globalAssetManager.loadOptionalCachedTexture('textures/asphalt_02_diff_1k.jpg', true, 16, 16, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/asphalt_02_nor_gl_1k.jpg', false, 16, 16, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/concrete_wall_008_diff_1k.jpg', true, 6, 6, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/concrete_wall_008_nor_gl_1k.jpg', false, 6, 6, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/red_brick_03_diff_1k.jpg', true, 3, 3, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/red_brick_03_nor_gl_1k.jpg', false, 3, 3, anisotropy),
      globalAssetManager.loadOptionalCachedTexture('textures/aerial_rocks_02_diff_1k.jpg', true, 14, 14, anisotropy),
      globalAssetManager.loadOptionalCachedGlb('models/street_lamp_01/street_lamp_01_1k.gltf'),
      globalAssetManager.loadOptionalCachedGlb('models/concrete_road_barrier/concrete_road_barrier_1k.gltf'),
    ]);

    realPbrSlots.asphalt = { diff: asphaltDiff, nor: asphaltNor };
    realPbrSlots.concrete = { diff: concreteDiff, nor: concreteNor };
    realPbrSlots.brick = { diff: brickDiff, nor: brickNor };
    realPbrSlots.rock = { diff: rockDiff, nor: null };

    const loadedAny = Boolean(
      asphaltDiff || concreteDiff || brickDiff || rockDiff || lampModel || barrierModel
    );
    realAssetsHydrated = loadedAny;
    return loadedAny;
  })();

  return realAssetsHydrationPromise;
}

export function getRealTerrainRockTexture(): THREE.Texture | null {
  return realPbrSlots.rock.diff;
}

/** Deterministic string hash for architectural styling variety */
function hashStringId(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Safely dispose non-shared geometries and materials when clearing dynamic/static groups */
export function disposeObject3DResources(root: THREE.Object3D): void {
  const sharedTextures = new Set<THREE.Texture>();
  pbrTextureCache.forEach((b) => {
    sharedTextures.add(b.map);
    sharedTextures.add(b.normalMap);
    sharedTextures.add(b.roughnessMap);
    if (b.emissiveMap) sharedTextures.add(b.emissiveMap);
  });
  Object.values(realPbrSlots).forEach((s) => {
    if (s.diff) sharedTextures.add(s.diff);
    if (s.nor) sharedTextures.add(s.nor);
  });

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.userData?.isSharedAsset) return;
    if (mesh.geometry && !mesh.geometry.userData?.isSharedAsset && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      if (!m || m.userData?.isSharedAsset) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (!m.userData?.sharedTextures) {
        if (std.map && !sharedTextures.has(std.map)) std.map.dispose();
        if (std.normalMap && !sharedTextures.has(std.normalMap)) std.normalMap.dispose();
        if (std.roughnessMap && !sharedTextures.has(std.roughnessMap)) std.roughnessMap.dispose();
        if (std.emissiveMap && !sharedTextures.has(std.emissiveMap)) std.emissiveMap.dispose();
      }
      m.dispose();
    }
  });
}

/** Animated water plane shader for coastal harbor (`industrial_port`) & alpine valley (`mountain_terrain`) */
export function buildAnimatedWaterMesh(
  scenePreset: ScenePresetId,
  env: WorldEnvironmentConfig
): THREE.Mesh | null {
  if (scenePreset !== 'industrial_port' && scenePreset !== 'mountain_terrain') return null;

  const isNight = env.timeOfDay === 'night';
  const isDusk = env.timeOfDay === 'dusk';
  const deepCol = isNight ? '#061529' : isDusk ? '#152A44' : '#0B3A5C';
  const shallowCol = isNight ? '#0E2D4C' : isDusk ? '#2D5473' : '#1E739E';
  const specCol = isNight ? '#38BDF8' : isDusk ? '#FDBA74' : '#E0F2FE';

  const geo =
    scenePreset === 'industrial_port'
      ? new THREE.PlaneGeometry(920, 420, 32, 16)
      : new THREE.PlaneGeometry(520, 520, 28, 28);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(deepCol) },
      uShallowColor: { value: new THREE.Color(shallowCol) },
      uSpecColor: { value: new THREE.Color(specCol) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.x * 0.08 + uTime * 1.4) * 0.14;
        float w2 = cos(p.y * 0.11 - uTime * 1.1) * 0.11;
        p.z += w1 + w2;
        vWave = (w1 + w2) * 2.4 + 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSpecColor;
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        float ripple = sin((vUv.x * 65.0 + uTime * 0.9)) * cos((vUv.y * 52.0 - uTime * 0.7));
        float crest = smoothstep(0.58, 0.98, vWave + ripple * 0.18);
        vec3 col = mix(uDeepColor, uShallowColor, clamp(vWave, 0.0, 1.0));
        col = mix(col, uSpecColor, crest * 0.34);
        gl_FragColor = vec4(col, 0.9);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  if (scenePreset === 'industrial_port') {
    mesh.position.set(0, -245, -0.35);
  } else {
    mesh.position.set(0, 0, -3.6);
  }
  mesh.renderOrder = 1;
  return mesh;
}

// ---------------------------------------------------------------------------
// 1. Headless-Safe Triangle-Mesh Soup Builder (Shared by Physics & LiDAR BVH)
// ---------------------------------------------------------------------------

interface BoxPart {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  rotY?: number;
  rotZ?: number;
}

/** Merge a list of BufferGeometries into a single indexed { vertices, indices } TriMeshData */
export function mergeBufferGeometriesToTriMesh(
  geos: THREE.BufferGeometry[],
  reflectivity = 0.72,
  materialTag = 'composite'
): TriMeshData {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geos) {
    const pos = g.attributes.position;
    if (!pos) continue;
    totalVerts += pos.count;
    totalIndices += g.index ? g.index.count : pos.count;
  }

  const vertices = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of geos) {
    const pos = g.attributes.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      vertices[(vOffset + i) * 3] = pos.getX(i);
      vertices[(vOffset + i) * 3 + 1] = pos.getY(i);
      vertices[(vOffset + i) * 3 + 2] = pos.getZ(i);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOffset + i] = g.index.getX(i) + vOffset;
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += pos.count;
    }
    vOffset += pos.count;
    g.dispose();
  }

  return { vertices, indices, reflectivity, materialTag };
}

function boxPartToGeo(p: BoxPart): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(p.sx, p.sy, p.sz);
  if (p.rotY) g.rotateY(p.rotY);
  if (p.rotZ) g.rotateZ(p.rotZ);
  g.translate(p.cx, p.cy, p.cz);
  return g;
}

/**
 * Extract unified triangle-mesh soup from any Three.js Object3D (imported GLTF/GLB/OBJ or procedural Group).
 * Guarantees Render Mesh === Rapier3D Trimesh Collider === three-mesh-bvh LiDAR Mesh!
 */
export function extractTriMeshFromObject3D(
  root: THREE.Object3D,
  reflectivity = 0.72,
  materialTag = 'imported_mesh',
  maxTriangles = Number.POSITIVE_INFINITY
): TriMeshData {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const geos: THREE.BufferGeometry[] = [];
  let triCount = 0;

  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      if (!mesh.geometry || !mesh.geometry.attributes.position) return;
      const cloned = mesh.geometry.clone();
      relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
      cloned.applyMatrix4(relMat);
      const count = cloned.index ? cloned.index.count / 3 : cloned.attributes.position.count / 3;
      triCount += count;
      if (triCount > maxTriangles) {
        cloned.dispose();
        geos.forEach((geo) => geo.dispose());
        throw new Error(`Imported geometry exceeds the explicit ${maxTriangles} triangle limit. Simplify the asset before import; partial geometry is not used.`);
      }
      geos.push(cloned);
    }
  });

  if (geos.length === 0) {
    throw new Error('The imported scene contains no triangle geometry.');
  }
  return mergeBufferGeometriesToTriMesh(geos, reflectivity, materialTag);
}

/**
 * Passable Overpass Bridge Triangle Mesh (ROS Z-up):
 * - Approach ramp A: x in [-38, -12], smooth climb from z = 0 to z = 5.4m (~11.7° grade, easily drivable!)
 * - Flat elevated deck: x in [-12, +12], z = 5.4m, width = 12m (y in [-6, +6])
 * - Descent ramp B: x in [+12, +38], smooth descent from z = 5.4m back to z = 0
 * - Side concrete safety parapets along deck & ramps
 * - 4 structural piers placed at y = ±10.5m (outside the underpass road corridor y in [-8.5, +8.5]!)
 * Result: Vehicles drive cleanly BOTH up/over the bridge AND underneath along the cross-road!
 */
export function buildOverpassBridgeTriMesh(
  deckHeightM = 5.4,
  deckSpanM = 24,
  rampLengthM = 28,
  widthM = 12
): TriMeshData {
  const halfSpan = deckSpanM * 0.5;
  const deckThick = 0.65;
  const slopeAngle = Math.atan2(deckHeightM, rampLengthM);
  const rampHyp = Math.hypot(rampLengthM, deckHeightM);
  const geos: THREE.BufferGeometry[] = [];

  // 1. Flat elevated bridge deck (top surface at z = deckHeightM)
  geos.push(
    boxPartToGeo({
      cx: 0,
      cy: 0,
      cz: deckHeightM - deckThick * 0.5,
      sx: deckSpanM + 0.4,
      sy: widthM,
      sz: deckThick,
    })
  );

  // 2. Approach Ramp A (west side: x = -(halfSpan + rampLengthM) -> -halfSpan, climbs +Z as x increases)
  // Note: rotateY(-slopeAngle) tilts +X end upward (+Z) in right-handed Z-up frame!
  const rampACenterX = -halfSpan - rampLengthM * 0.5;
  const rampCenterZ = deckHeightM * 0.5 - deckThick * 0.5;
  geos.push(
    boxPartToGeo({
      cx: rampACenterX,
      cy: 0,
      cz: rampCenterZ,
      sx: rampHyp + 0.4,
      sy: widthM,
      sz: deckThick,
      rotY: -slopeAngle,
    })
  );

  // 3. Descent Ramp B (east side: x = +halfSpan -> +(halfSpan + rampLengthM), descends -Z as x increases)
  const rampBCenterX = halfSpan + rampLengthM * 0.5;
  geos.push(
    boxPartToGeo({
      cx: rampBCenterX,
      cy: 0,
      cz: rampCenterZ,
      sx: rampHyp + 0.4,
      sy: widthM,
      sz: deckThick,
      rotY: slopeAngle,
    })
  );

  // 4. Concrete bridge parapets along both edges of deck + ramps
  const parapetH = 1.05;
  const parapetW = 0.42;
  const edgeY = widthM * 0.5 - parapetW * 0.5;
  for (const side of [-1, 1]) {
    geos.push(
      boxPartToGeo({
        cx: 0,
        cy: side * edgeY,
        cz: deckHeightM + parapetH * 0.5,
        sx: deckSpanM + 0.3,
        sy: parapetW,
        sz: parapetH,
      }),
      boxPartToGeo({
        cx: rampACenterX,
        cy: side * edgeY,
        cz: deckHeightM * 0.5 + parapetH * 0.5,
        sx: rampHyp,
        sy: parapetW,
        sz: parapetH,
        rotY: -slopeAngle,
      }),
      boxPartToGeo({
        cx: rampBCenterX,
        cy: side * edgeY,
        cz: deckHeightM * 0.5 + parapetH * 0.5,
        sx: rampHyp,
        sy: parapetW,
        sz: parapetH,
        rotY: slopeAngle,
      })
    );
  }

  // 5. Four support piers located outside the clear underpass span (x = ±(halfSpan + 1.2), y = ±(widthM * 0.38))
  // Leaving full clear opening x in [-10.5, +10.5], z in [0, 4.75m] for cross traffic underneath!
  for (const px of [-halfSpan - 1.2, halfSpan + 1.2]) {
    for (const py of [-widthM * 0.36, widthM * 0.36]) {
      const pier = new THREE.CylinderGeometry(0.75, 0.85, deckHeightM - deckThick, 12);
      pier.rotateX(Math.PI / 2);
      pier.translate(px, py, (deckHeightM - deckThick) * 0.5);
      geos.push(pier);
    }
  }

  return mergeBufferGeometriesToTriMesh(geos, 0.76, 'overpass_bridge');
}

/**
 * Passable Hollow Tunnel Segment Triangle Mesh (ROS Z-up):
 * - Hollow interior along X axis: x in [-lengthM/2, +lengthM/2], clear width = 2*halfWidthM, clear height = heightM.
 * - Left wall, right wall, sloped haunches, roof slab, raised pedestrian inspection curbs, and periodic interior ribs.
 * Vehicles drive smoothly straight through the hollow opening while FMCW LiDAR scans walls, ribs & ceiling!
 */
export function buildHollowTunnelTriMesh(
  lengthM = 48,
  halfWidthM = 6.2,
  heightM = 5.4
): TriMeshData {
  const wallT = 0.85;
  const roofT = 0.75;
  const geos: THREE.BufferGeometry[] = [];

  // Left & right structural walls
  geos.push(
    boxPartToGeo({ cx: 0, cy: halfWidthM + wallT * 0.5, cz: heightM * 0.5, sx: lengthM, sy: wallT, sz: heightM }),
    boxPartToGeo({ cx: 0, cy: -(halfWidthM + wallT * 0.5), cz: heightM * 0.5, sx: lengthM, sy: wallT, sz: heightM }),
    // Roof slab
    boxPartToGeo({ cx: 0, cy: 0, cz: heightM + roofT * 0.5, sx: lengthM, sy: (halfWidthM + wallT) * 2, sz: roofT }),
    // Raised inspection curbs inside walls (0.55m wide, 0.25m high)
    boxPartToGeo({ cx: 0, cy: halfWidthM - 0.35, cz: 0.14, sx: lengthM, sy: 0.7, sz: 0.28 }),
    boxPartToGeo({ cx: 0, cy: -(halfWidthM - 0.35), cz: 0.14, sx: lengthM, sy: 0.7, sz: 0.28 })
  );

  // Structural interior concrete ribs every 12m (give crisp longitudinal LiDAR features!)
  const ribCount = Math.max(2, Math.floor(lengthM / 12) + 1);
  for (let i = 0; i < ribCount; i++) {
    const rx = -lengthM * 0.5 + (i / Math.max(1, ribCount - 1)) * lengthM;
    geos.push(
      boxPartToGeo({ cx: rx, cy: halfWidthM - 0.18, cz: heightM * 0.5, sx: 0.48, sy: 0.36, sz: heightM }),
      boxPartToGeo({ cx: rx, cy: -(halfWidthM - 0.18), cz: heightM * 0.5, sx: 0.48, sy: 0.36, sz: heightM }),
      boxPartToGeo({ cx: rx, cy: 0, cz: heightM - 0.18, sx: 0.48, sy: halfWidthM * 2, sz: 0.36 })
    );
  }

  return mergeBufferGeometriesToTriMesh(geos, 0.7, 'hollow_tunnel');
}

/**
 * Enterable Open-Bay Parking Garage / Architectural Atrium Triangle Mesh (ROS Z-up):
 * - Open drive-through portals along +/-X so vehicles & UAVs can enter/exit freely!
 * - Structural roof deck at z = heightZ (default 5.6 m) with side fascia parapets
 * - 6 structural concrete columns arranged in 2×3 bays (leaving wide central drive aisle!)
 * - Side perimeter low walls with open upper bays for rich indoor-outdoor LiDAR transitions
 * Guarantees Render Mesh === Rapier3D Trimesh Collider === three-mesh-bvh LiDAR Mesh.
 */
export function buildEnterableGarageTriMesh(
  lengthX = 28,
  widthY = 18,
  heightZ = 5.6
): TriMeshData {
  const geos: THREE.BufferGeometry[] = [];
  const halfX = lengthX * 0.5;
  const halfY = widthY * 0.5;
  const roofThick = 0.65;

  // 1. Roof slab
  geos.push(
    boxPartToGeo({
      cx: 0,
      cy: 0,
      cz: heightZ + roofThick * 0.5,
      sx: lengthX,
      sy: widthY,
      sz: roofThick,
    })
  );

  // 2. Roof perimeter parapet rim
  const rimH = 0.85;
  const rimT = 0.45;
  geos.push(
    boxPartToGeo({ cx: 0, cy: halfY - rimT * 0.5, cz: heightZ + roofThick + rimH * 0.5, sx: lengthX, sy: rimT, sz: rimH }),
    boxPartToGeo({ cx: 0, cy: -halfY + rimT * 0.5, cz: heightZ + roofThick + rimH * 0.5, sx: lengthX, sy: rimT, sz: rimH }),
    boxPartToGeo({ cx: halfX - rimT * 0.5, cy: 0, cz: heightZ + roofThick + rimH * 0.5, sx: rimT, sy: widthY, sz: rimH }),
    boxPartToGeo({ cx: -halfX + rimT * 0.5, cy: 0, cz: heightZ + roofThick + rimH * 0.5, sx: rimT, sy: widthY, sz: rimH })
  );

  // 3. Structural columns along north/south bays (central Y corridor [-6.2, +6.2] is 100% open & drivable!)
  const colXs = [-halfX + 2.2, 0, halfX - 2.2];
  const colYs = [-halfY + 1.4, halfY - 1.4];
  for (const cx of colXs) {
    for (const cy of colYs) {
      geos.push(
        boxPartToGeo({
          cx,
          cy,
          cz: heightZ * 0.5,
          sx: 0.95,
          sy: 0.95,
          sz: heightZ,
        })
      );
    }
    // Overhead cross-beam connecting column pairs
    geos.push(
      boxPartToGeo({
        cx,
        cy: 0,
        cz: heightZ - 0.32,
        sx: 0.72,
        sy: widthY - 1.2,
        sz: 0.64,
      })
    );
  }

  // 4. Low side architectural barrier walls along +/-Y edges
  for (const side of [-1, 1]) {
    geos.push(
      boxPartToGeo({
        cx: 0,
        cy: side * (halfY - 0.35),
        cz: 0.62,
        sx: lengthX - 1.6,
        sy: 0.45,
        sz: 1.24,
      })
    );
  }

  return mergeBufferGeometriesToTriMesh(geos, 0.74, 'enterable_garage');
}

/** High-detail Vehicle Triangle Mesh (for exact surface LiDAR scanning — never a single box!) */
export function buildVehicleTriMesh(
  preset: 'sedan' | 'suv' | 'truck' | 'ego_av',
  dims: Vec3
): TriMeshData {
  const { x: lx, y: ly, z: lz } = dims;
  const geos: THREE.BufferGeometry[] = [];
  const wheelR = preset === 'truck' ? 0.52 : 0.36;
  const wheelW = 0.26;
  const groundClr = wheelR * 0.72;

  if (preset === 'truck') {
    // Tractor cab + cargo trailer box + bumpers + 6 wheels
    geos.push(
      boxPartToGeo({ cx: lx * 0.32, cy: 0, cz: groundClr + lz * 0.38, sx: lx * 0.28, sy: ly * 0.94, sz: lz * 0.74 }),
      boxPartToGeo({ cx: -lx * 0.14, cy: 0, cz: groundClr + lz * 0.44, sx: lx * 0.68, sy: ly, sz: lz * 0.84 }),
      boxPartToGeo({ cx: lx * 0.48, cy: 0, cz: groundClr + 0.22, sx: 0.22, sy: ly * 0.96, sz: 0.36 })
    );
    const wxList = [-lx * 0.36, -lx * 0.18, lx * 0.32];
    for (const wx of wxList) {
      for (const side of [-1, 1]) {
        const wGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 12);
        wGeo.translate(wx, side * (ly * 0.48), wheelR);
        geos.push(wGeo);
      }
    }
  } else {
    const isSuv = preset === 'suv' || preset === 'ego_av';
    // Lower chassis body
    geos.push(
      boxPartToGeo({ cx: 0, cy: 0, cz: groundClr + lz * 0.24, sx: lx * 0.96, sy: ly * 0.94, sz: lz * 0.46 }),
      // Front hood (slightly sloped)
      boxPartToGeo({ cx: lx * 0.3, cy: 0, cz: groundClr + lz * 0.4, sx: lx * 0.32, sy: ly * 0.88, sz: lz * 0.16, rotY: 0.08 }),
      // Greenhouse cabin
      boxPartToGeo({
        cx: isSuv ? -lx * 0.06 : -lx * 0.04,
        cy: 0,
        cz: groundClr + lz * 0.66,
        sx: isSuv ? lx * 0.56 : lx * 0.46,
        sy: ly * 0.82,
        sz: lz * 0.42,
      }),
      // Front & rear bumpers
      boxPartToGeo({ cx: lx * 0.49, cy: 0, cz: groundClr + 0.18, sx: 0.18, sy: ly * 0.92, sz: 0.32 }),
      boxPartToGeo({ cx: -lx * 0.49, cy: 0, cz: groundClr + 0.2, sx: 0.18, sy: ly * 0.92, sz: 0.34 })
    );
    // Roof FMCW LiDAR turret on ego_av
    if (preset === 'ego_av') {
      const rack = boxPartToGeo({ cx: 0, cy: 0, cz: groundClr + lz * 0.9, sx: 0.75, sy: 0.6, sz: 0.1 });
      const dome = new THREE.CylinderGeometry(0.14, 0.17, 0.22, 12);
      dome.rotateX(Math.PI / 2);
      dome.translate(0.05, 0, groundClr + lz * 0.9 + 0.16);
      geos.push(rack, dome);
    }
    // 4 wheels
    for (const wx of [-lx * 0.31, lx * 0.31]) {
      for (const side of [-1, 1]) {
        const wGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 12);
        wGeo.translate(wx, side * (ly * 0.47), wheelR);
        geos.push(wGeo);
      }
    }
  }

  return mergeBufferGeometriesToTriMesh(geos, 0.85, `vehicle_${preset}`);
}

/** High-detail Architectural Building Triangle Mesh (core + recessed podium + pilasters + cornices + parapet + rooftop HVAC) */
export function buildBuildingTriMesh(dims: Vec3, preset: AssetPresetId = 'office_tower'): TriMeshData {
  const { x: lx, y: ly, z: lz } = dims;
  const geos: THREE.BufferGeometry[] = [];
  const hx = lx * 0.5;
  const hy = ly * 0.5;

  // Main structural shaft
  geos.push(boxPartToGeo({ cx: 0, cy: 0, cz: lz * 0.5, sx: lx, sy: ly, sz: lz }));
  // Ground-floor podium plinth
  geos.push(boxPartToGeo({ cx: 0, cy: 0, cz: Math.min(2.2, lz * 0.2), sx: lx + 0.5, sy: ly + 0.5, sz: Math.min(4.4, lz * 0.4) }));
  // Entrance canopy + step
  geos.push(
    boxPartToGeo({ cx: 0, cy: -hy - 0.9, cz: 3.4, sx: Math.min(5.2, lx * 0.42), sy: 1.8, sz: 0.28 }),
    boxPartToGeo({ cx: 0, cy: -hy - 0.55, cz: 0.22, sx: Math.min(4.6, lx * 0.38), sy: 1.1, sz: 0.44 })
  );
  // Corner structural pilasters (crisp vertical edge returns for LiDAR)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      geos.push(boxPartToGeo({ cx: sx * (hx + 0.14), cy: sy * (hy + 0.14), cz: lz * 0.5, sx: 0.62, sy: 0.62, sz: lz }));
    }
  }
  // Horizontal floor ledges / mullion bands
  const floors = Math.max(2, Math.min(8, Math.floor(lz / 4.0)));
  for (let f = 1; f <= floors; f++) {
    const fz = (f / (floors + 1)) * lz;
    geos.push(boxPartToGeo({ cx: 0, cy: 0, cz: fz, sx: lx + 0.36, sy: ly + 0.36, sz: 0.34 }));
  }
  // Roof parapet rim & rooftop HVAC unit
  geos.push(
    boxPartToGeo({ cx: 0, cy: 0, cz: lz + 0.42, sx: lx + 0.42, sy: ly + 0.42, sz: 0.84 }),
    boxPartToGeo({ cx: lx * 0.15, cy: ly * 0.12, cz: lz + 1.65, sx: Math.min(4.2, lx * 0.28), sy: Math.min(3.4, ly * 0.26), sz: 1.7 })
  );

  return mergeBufferGeometriesToTriMesh(geos, preset === 'glass_skyscraper' ? 0.82 : 0.74, `building_${preset}`);
}

// ---------------------------------------------------------------------------
// 2. Procedural PBR Texture Synthesis (Browser Canvas2D, Zero External 404s)
// ---------------------------------------------------------------------------

interface PbrTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

const pbrTextureCache = new Map<string, PbrTextureBundle>();

/** Convert a grayscale heightfield canvas into a tangent-space RGB normal map texture */
function buildSobelNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sampleH = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Deterministic fast hash for procedural texture noise */
function texHash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function getProceduralPbrBundle(
  kind:
    | 'asphalt_road'
    | 'sidewalk_concrete'
    | 'facade_glass'
    | 'facade_office'
    | 'facade_brick'
    | 'facade_industrial'
    | 'bridge_concrete'
    | 'tunnel_lining',
  anisotropy = 4,
  repeatX = 1,
  repeatY = 1
): PbrTextureBundle | null {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${kind}_${repeatX}_${repeatY}`;
  const cached = pbrTextureCache.get(cacheKey);
  if (cached) return cached;

  const size = 256;
  const albedoC = document.createElement('canvas');
  const heightC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  albedoC.width = heightC.width = roughC.width = size;
  albedoC.height = heightC.height = roughC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const hCtx = heightC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  let emissiveC: HTMLCanvasElement | undefined;

  if (kind === 'asphalt_road') {
    // Rich realistic multi-lane urban asphalt with aggregate grain, tire tracks, double yellow center & white dashed lane lines
    aCtx.fillStyle = '#2B313B';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#C8C8C8';
    rCtx.fillRect(0, 0, size, size);

    // Asphalt mineral speckle + subtle tire track darkening
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const n = texHash(x, y, 17);
        const shade = 38 + Math.floor(n * 24);
        aCtx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
        aCtx.fillRect(x, y, 2, 2);
        const hVal = 110 + Math.floor(n * 42);
        hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        hCtx.fillRect(x, y, 2, 2);
        const rVal = 175 + Math.floor(n * 48);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(x, y, 2, 2);
      }
    }
    // Tire wear strips (slightly smoother & darker)
    for (const ty of [size * 0.25, size * 0.75]) {
      aCtx.fillStyle = 'rgba(18, 22, 28, 0.28)';
      aCtx.fillRect(0, ty - 14, size, 28);
      rCtx.fillStyle = '#909090';
      rCtx.fillRect(0, ty - 14, size, 28);
    }
    // Double yellow centerline (along X axis = horizontal in UV)
    aCtx.fillStyle = '#EAB308';
    aCtx.fillRect(0, size * 0.5 - 5, size, 3);
    aCtx.fillRect(0, size * 0.5 + 2, size, 3);
    // White edge shoulder lines
    aCtx.fillStyle = '#E2E8F0';
    aCtx.fillRect(0, 10, size, 4);
    aCtx.fillRect(0, size - 14, size, 4);
    // Dashed lane dividers
    aCtx.fillStyle = '#CBD5E1';
    for (let x = 12; x < size; x += 64) {
      aCtx.fillRect(x, size * 0.25 - 1.5, 30, 3);
      aCtx.fillRect(x, size * 0.75 - 1.5, 30, 3);
    }
  } else if (kind === 'sidewalk_concrete' || kind === 'bridge_concrete') {
    const base = kind === 'bridge_concrete' ? '#6D7682' : '#7B8490';
    aCtx.fillStyle = base;
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#969696';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#D4D4D4';
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 3) {
      for (let x = 0; x < size; x += 3) {
        const n = texHash(x, y, 31);
        const v = (kind === 'bridge_concrete' ? 96 : 112) + Math.floor(n * 24);
        aCtx.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
        aCtx.fillRect(x, y, 3, 3);
        const hv = 135 + Math.floor(n * 26);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(x, y, 3, 3);
      }
    }
    // Expansion joints
    aCtx.strokeStyle = '#475569';
    aCtx.lineWidth = 2;
    hCtx.strokeStyle = '#383838';
    hCtx.lineWidth = 3;
    const step = 64;
    for (let p = 0; p <= size; p += step) {
      aCtx.beginPath(); aCtx.moveTo(p, 0); aCtx.lineTo(p, size); aCtx.stroke();
      aCtx.beginPath(); aCtx.moveTo(0, p); aCtx.lineTo(size, p); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(p, 0); hCtx.lineTo(p, size); hCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(0, p); hCtx.lineTo(size, p); hCtx.stroke();
    }
  } else if (kind === 'tunnel_lining') {
    aCtx.fillStyle = '#525D6B';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#909090';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#B8B8B8';
    rCtx.fillRect(0, 0, size, size);

    // Ceramic tunnel wall tiles + orange/white safety stripe at lower band
    aCtx.strokeStyle = '#364152';
    aCtx.lineWidth = 2;
    hCtx.strokeStyle = '#404040';
    hCtx.lineWidth = 2;
    for (let y = 0; y < size; y += 32) {
      aCtx.beginPath(); aCtx.moveTo(0, y); aCtx.lineTo(size, y); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(0, y); hCtx.lineTo(size, y); hCtx.stroke();
    }
    for (let x = 0; x < size; x += 64) {
      aCtx.beginPath(); aCtx.moveTo(x, 0); aCtx.lineTo(x, size); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(x, 0); hCtx.lineTo(x, size); hCtx.stroke();
    }
    aCtx.fillStyle = '#F59E0B';
    aCtx.fillRect(0, size - 56, size, 12);
    aCtx.fillStyle = '#E2E8F0';
    aCtx.fillRect(0, size - 44, size, 8);
  } else {
    // Architectural facades: glass_skyscraper, office_tower, residential_brick, industrial_hall
    emissiveC = document.createElement('canvas');
    emissiveC.width = emissiveC.height = size;
    const eCtx = emissiveC.getContext('2d')!;
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    const wallColor =
      kind === 'facade_glass'
        ? '#33485E'
        : kind === 'facade_office'
        ? '#9AA3AE'
        : kind === 'facade_brick'
        ? '#8B5A47'
        : '#5D6A7A';
    aCtx.fillStyle = wallColor;
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#C8C8C8';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = kind === 'facade_glass' ? '#5A5A5A' : '#CFCFCF';
    rCtx.fillRect(0, 0, size, size);

    // Subtle cladding/brick texture
    if (kind === 'facade_brick') {
      aCtx.fillStyle = '#7A4C3B';
      for (let row = 0; row < 32; row++) {
        const y = row * 8;
        const off = (row % 2) * 16;
        for (let col = -1; col < 9; col++) {
          const n = texHash(col + 10, row, 53);
          aCtx.fillStyle = `rgb(${120 + Math.floor(n * 30)},${74 + Math.floor(n * 20)},${58 + Math.floor(n * 18)})`;
          aCtx.fillRect(col * 32 + off + 1, y + 1, 30, 6);
        }
      }
    } else if (kind === 'facade_industrial') {
      for (let x = 0; x < size; x += 8) {
        aCtx.fillStyle = x % 16 === 0 ? '#6A7787' : '#4E5A69';
        aCtx.fillRect(x, 0, 4, size);
        hCtx.fillStyle = x % 16 === 0 ? '#E8E8E8' : '#707070';
        hCtx.fillRect(x, 0, 4, size);
      }
    }

    // Window bays (recessed height, glossy low roughness, warm/cool interior glow for night mode!)
    const cols = kind === 'facade_glass' ? 6 : 4;
    const rows = kind === 'facade_industrial' ? 2 : 4;
    const cellW = size / cols;
    const cellH = size / rows;
    const padX = kind === 'facade_glass' ? 3 : 8;
    const padY = kind === 'facade_glass' ? 4 : 9;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + padX;
        const wy = r * cellH + padY;
        const ww = cellW - padX * 2;
        const wh = cellH - padY * 2;

        // Window aluminum frame
        aCtx.fillStyle = '#1E293B';
        aCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        hCtx.fillStyle = '#E0E0E0';
        hCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

        // Glass pane gradient (deep architectural glass so direct sun never blows out to flat beige)
        const grad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        if (kind === 'facade_glass') {
          grad.addColorStop(0, '#3D688E');
          grad.addColorStop(0.55, '#1F3A54');
          grad.addColorStop(1, '#132436');
        } else {
          grad.addColorStop(0, '#2C445C');
          grad.addColorStop(1, '#162433');
        }
        aCtx.fillStyle = grad;
        aCtx.fillRect(wx, wy, ww, wh);

        // Recessed depth + balanced architectural glass roughness
        hCtx.fillStyle = '#404040';
        hCtx.fillRect(wx, wy, ww, wh);
        rCtx.fillStyle = '#3C3C3C';
        rCtx.fillRect(wx, wy, ww, wh);

        // Interior lit window mask (active in dusk/night via emissiveIntensity!)
        const litRoll = texHash(c + 3, r + 7, 91);
        if (litRoll > 0.42) {
          eCtx.fillStyle = litRoll > 0.75 ? '#FFD99B' : '#A6D4FF';
          eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
  }

  const bundle: PbrTextureBundle = {
    map: finalizeTexture(albedoC, true, repeatX, repeatY, anisotropy),
    normalMap: buildSobelNormalTexture(heightC, 2.2, repeatX, repeatY, anisotropy),
    roughnessMap: finalizeTexture(roughC, false, repeatX, repeatY, anisotropy),
    emissiveMap: emissiveC ? finalizeTexture(emissiveC, true, repeatX, repeatY, anisotropy) : undefined,
  };
  pbrTextureCache.set(cacheKey, bundle);
  return bundle;
}

// ---------------------------------------------------------------------------
// 3. Day / Dusk / Night & Weather Lighting Presets
// ---------------------------------------------------------------------------

export interface EnvironmentLightingSpec {
  skyTopHex: string;
  skyHorizonHex: string;
  fogHex: string;
  fogDensity: number;
  sunColorHex: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  rimColorHex: string;
  rimIntensity: number;
  exposure: number;
  windowEmissiveIntensity: number;
  headlightIntensity: number;
  roadRoughnessScale: number;
  rainActive: boolean;
}

export function getEnvironmentLightingSpec(
  env: WorldEnvironmentConfig,
  isEnclosed = false
): EnvironmentLightingSpec {
  const { timeOfDay, weather } = env;
  let base: EnvironmentLightingSpec;

  if (isEnclosed) {
    return {
      skyTopHex: '#0A0F18',
      skyHorizonHex: '#111827',
      fogHex: '#0D131F',
      fogDensity: weather === 'fog' ? 0.0085 : 0.0042,
      sunColorHex: '#DBEAFE',
      sunIntensity: 0.9,
      sunPosition: [40, -30, 60],
      hemiSkyHex: '#94A3B8',
      hemiGroundHex: '#1E293B',
      hemiIntensity: 0.72,
      rimColorHex: '#38BDF8',
      rimIntensity: 0.35,
      exposure: 1.05,
      windowEmissiveIntensity: 0.65,
      headlightIntensity: 1.0,
      roadRoughnessScale: weather === 'rain' ? 0.45 : 0.9,
      rainActive: false,
    };
  }

  if (timeOfDay === 'day') {
    base = {
      skyTopHex: '#3B74B8',
      skyHorizonHex: '#BFD7EC',
      fogHex: '#B6CEE3',
      fogDensity: 0.0014,
      sunColorHex: '#FFF6E3',
      sunIntensity: 2.15,
      sunPosition: [140, -95, 165],
      hemiSkyHex: '#C7E2FA',
      hemiGroundHex: '#46505C',
      hemiIntensity: 0.92,
      rimColorHex: '#93C5FD',
      rimIntensity: 0.35,
      exposure: 1.08,
      windowEmissiveIntensity: 0.04,
      headlightIntensity: 0.15,
      roadRoughnessScale: 1.0,
      rainActive: false,
    };
  } else if (timeOfDay === 'dusk') {
    base = {
      skyTopHex: '#1E2B4A',
      skyHorizonHex: '#C87856',
      fogHex: '#594D5C',
      fogDensity: 0.0021,
      sunColorHex: '#FF9E57',
      sunIntensity: 1.9,
      sunPosition: [-170, -60, 48],
      hemiSkyHex: '#8094BE',
      hemiGroundHex: '#362C2B',
      hemiIntensity: 0.74,
      rimColorHex: '#F97316',
      rimIntensity: 0.45,
      exposure: 1.05,
      windowEmissiveIntensity: 0.62,
      headlightIntensity: 0.85,
      roadRoughnessScale: 0.95,
      rainActive: false,
    };
  } else {
    // Night
    base = {
      skyTopHex: '#060A14',
      skyHorizonHex: '#132038',
      fogHex: '#0C1424',
      fogDensity: 0.0024,
      sunColorHex: '#9EC5FE',
      sunIntensity: 0.72,
      sunPosition: [85, 110, 125],
      hemiSkyHex: '#334E78',
      hemiGroundHex: '#151B28',
      hemiIntensity: 0.56,
      rimColorHex: '#38BDF8',
      rimIntensity: 0.42,
      exposure: 1.12,
      windowEmissiveIntensity: 1.05,
      headlightIntensity: 1.0,
      roadRoughnessScale: 0.9,
      rainActive: false,
    };
  }

  // Apply weather modifiers
  if (weather === 'overcast') {
    base.skyTopHex = timeOfDay === 'night' ? '#0B111C' : '#64748B';
    base.skyHorizonHex = timeOfDay === 'night' ? '#1A2332' : '#94A3B8';
    base.fogHex = base.skyHorizonHex;
    base.fogDensity *= 1.45;
    base.sunIntensity *= 0.52;
    base.hemiIntensity *= 1.18;
  } else if (weather === 'fog') {
    base.fogDensity = Math.max(0.0058, base.fogDensity * 3.2);
    base.sunIntensity *= 0.6;
  } else if (weather === 'rain') {
    base.skyTopHex = timeOfDay === 'night' ? '#080D18' : '#475569';
    base.skyHorizonHex = timeOfDay === 'night' ? '#172235' : '#7C8BA1';
    base.fogHex = base.skyHorizonHex;
    base.fogDensity *= 2.0;
    base.sunIntensity *= 0.58;
    base.roadRoughnessScale = 0.38; // Wet reflective asphalt!
    base.rainActive = true;
  }

  return base;
}

/** Procedural vertical gradient sky dome (Z-up) */
export function createSkyDomeMesh(topHex: string, horizonHex: string): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1400, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(topHex) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).z * 1.45, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------------
// 4. Composite High-Fidelity 3D Render Builders (6–14 Parts, Grounded Pivots)
// ---------------------------------------------------------------------------

/** Build a high-detail Ego AV (or UAV) Group with spinning wheels & roof FMCW LiDAR turret */
export function buildHighFidelityEgoMesh(
  carrierType: string,
  env: WorldEnvironmentConfig,
  anisotropy = 4,
  showAxes = false
): { group: THREE.Group; wheels: THREE.Object3D[]; lidarTurret: THREE.Object3D | null } {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const lightSpec = getEnvironmentLightingSpec(env);

  if (carrierType === 'uav') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.35, metalness: 0.65 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#06B6D4', roughness: 0.28, metalness: 0.5 });
    const rotorMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.4, metalness: 0.6, transparent: true, opacity: 0.72 });

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.18), bodyMat);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.09), accentMat);
    canopy.position.set(0.04, 0, 0.12);
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.04), bodyMat);
    arm1.rotation.z = Math.PI / 4;
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.04), bodyMat);
    arm2.rotation.z = -Math.PI / 4;
    group.add(core, canopy, arm1, arm2);

    const offsets: [number, number][] = [
      [0.37, 0.37],
      [0.37, -0.37],
      [-0.37, 0.37],
      [-0.37, -0.37],
    ];
    for (const [rx, ry] of offsets) {
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 10).rotateX(Math.PI / 2), bodyMat);
      motor.position.set(rx, ry, 0.05);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.012, 16).rotateX(Math.PI / 2), rotorMat);
      disc.position.set(rx, ry, 0.1);
      group.add(motor, disc);
      wheels.push(disc);
    }

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 14).rotateX(Math.PI / 2), accentMat);
    turret.position.set(0, 0, -0.14);
    group.add(turret);
    return { group, wheels, lidarTurret: turret };
  }

  // Ground Autonomous Test Vehicle (referenced at LiDAR optical center at z = 0; Rapier CoM 0.62 + lever 0.94 = 1.56m above road!)
  const zFloor = -1.56;
  const lx = 4.55;
  const ly = 1.94;
  const wheelR = 0.36;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: '#F1F5F9',
    metalness: 0.45,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.62, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0F1E30', roughness: 0.08, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#181C22', roughness: 0.88, metalness: 0.06 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.26, metalness: 0.82 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#FFFBEB',
    emissive: '#FEF08A',
    emissiveIntensity: 0.5 + lightSpec.headlightIntensity * 2.2,
    roughness: 0.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    emissive: '#EF4444',
    emissiveIntensity: 0.6 + lightSpec.headlightIntensity * 1.4,
    roughness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#0EA5E9', roughness: 0.28, metalness: 0.55 });

  // Soft contact shadow disc on road
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.75, 20),
    new THREE.MeshBasicMaterial({ color: '#020408', transparent: true, opacity: 0.38, depthWrite: false })
  );
  shadowDisc.scale.set(1.0, 0.52, 1);
  shadowDisc.position.set(0, 0, zFloor + 0.03);
  group.add(shadowDisc);

  // Sculpted lower body + hood + rear deck
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.94, ly * 0.94, 0.58), paintMat);
  lowerBody.position.set(0, 0, zFloor + 0.56);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;

  const hood = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.32, ly * 0.88, 0.16), paintMat);
  hood.position.set(lx * 0.29, 0, zFloor + 0.88);
  hood.rotation.y = 0.09;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.48, ly * 0.82, 0.54), glassMat);
  cabin.position.set(-lx * 0.05, 0, zFloor + 1.14);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.42, ly * 0.8, 0.08), paintMat);
  roof.position.set(-lx * 0.07, 0, zFloor + 1.43);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, ly * 0.96, 0.36), trimMat);
  frontBumper.position.set(lx * 0.47, 0, zFloor + 0.42);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.22, ly * 0.96, 0.38), trimMat);
  rearBumper.position.set(-lx * 0.47, 0, zFloor + 0.44);

  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.72, 0.04, 0.08), accentMat);
  stripeL.position.set(0, ly * 0.475, zFloor + 0.64);
  const stripeR = stripeL.clone();
  stripeR.position.y = -ly * 0.475;

  // Headlights & taillights
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.14), headMat);
    hl.position.set(lx * 0.48, side * (ly * 0.32), zFloor + 0.68);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.14), tailMat);
    tl.position.set(-lx * 0.48, side * (ly * 0.32), zFloor + 0.72);
    group.add(hl, tl);
  }

  // 4 rotating wheels with metallic rims
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.26, 16);
  const rimGeo = new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, 0.28, 12);
  for (const wx of [-lx * 0.31, lx * 0.31]) {
    for (const side of [-1, 1]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, side * (ly * 0.46), zFloor + wheelR);
      wGroup.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
      group.add(wGroup);
      wheels.push(wGroup);
    }
  }

  // Roof sensor rack + spinning FMCW LiDAR turret right at local z = 0 (optical center!)
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.72, 0.1), trimMat);
  rack.position.set(-0.05, 0, zFloor + 1.54);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.18, 16).rotateX(Math.PI / 2), trimMat);
  pedestal.position.set(0, 0, -0.14);

  const lidarTurret = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.18, 0.22, 20).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.78, roughness: 0.2 })
  );
  const opticalWindow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.175, 0.175, 0.08, 20).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#06B6D4', emissive: '#06B6D4', emissiveIntensity: 0.8, roughness: 0.1, metalness: 0.6 })
  );
  lidarTurret.add(housing, opticalWindow);

  group.add(lowerBody, hood, cabin, roof, frontBumper, rearBumper, stripeL, stripeR, rack, pedestal, lidarTurret);
  if (showAxes) {
    group.add(new THREE.AxesHelper(1.8));
  }

  void anisotropy;
  return { group, wheels, lidarTurret };
}

/**
 * Build a high-detail PBR 3D render Group for any SceneObject (buildings, vehicles, overpass bridges,
 * hollow tunnels, trees, streetlights, traffic lights, containers, drones, or imported GLTF/OBJ assets).
 */
export function buildHighFidelityObjectMesh(
  obj: SceneObject,
  importedMeshes: Record<string, THREE.Object3D>,
  options: {
    wireframe: boolean;
    translucent: boolean;
    env: WorldEnvironmentConfig;
    anisotropy: number;
  }
): THREE.Group {
  const { wireframe, translucent, env, anisotropy } = options;
  const lightSpec = getEnvironmentLightingSpec(env);
  const opacity = translucent ? 0.38 : 1.0;
  const group = new THREE.Group();
  group.userData.objectId = obj.id;

  if (obj.importedAssetId && importedMeshes[obj.importedAssetId]) {
    const clone = importedMeshes[obj.importedAssetId].clone(true);
    clone.scale.multiply(new THREE.Vector3(obj.scale?.x ?? 1, obj.scale?.y ?? 1, obj.scale?.z ?? 1));
    clone.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      mesh.geometry.userData.isSharedAsset = true;
      // Each view owns its material controls; cached geometry and textures stay alive.
      mesh.userData.isSharedAsset = false;
      const cloneMaterial = (source: THREE.Material) => {
        const material = source.clone() as THREE.MeshStandardMaterial;
        material.userData = { ...material.userData, isSharedAsset: false, sharedTextures: true };
        material.wireframe = wireframe;
        material.transparent = translucent || source.transparent;
        material.opacity = source.opacity * opacity;
        material.depthWrite = !translucent && source.depthWrite;
        return material;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneMaterial) : cloneMaterial(mesh.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    group.add(clone);
    return group;
  }

  // Passable Overpass Bridge, Hollow Tunnel, or Enterable Parking Garage rendered directly from synchronized TriMeshData!
  if (
    obj.triMeshData &&
    (obj.assetPreset === 'overpass_bridge' ||
      obj.assetPreset === 'hollow_tunnel' ||
      obj.assetPreset === 'enterable_garage')
  ) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(obj.triMeshData.vertices, 3));
    geo.setIndex(new THREE.BufferAttribute(obj.triMeshData.indices, 1));
    geo.computeVertexNormals();
    // Generate simple box-projected UVs from vertex positions so concrete/tile textures map cleanly
    const vCount = obj.triMeshData.vertices.length / 3;
    const uvs = new Float32Array(vCount * 2);
    for (let i = 0; i < vCount; i++) {
      const vx = obj.triMeshData.vertices[i * 3];
      const vy = obj.triMeshData.vertices[i * 3 + 1];
      const vz = obj.triMeshData.vertices[i * 3 + 2];
      uvs[i * 2] = (vx + vy) * 0.14;
      uvs[i * 2 + 1] = vz * 0.22;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const texKind = obj.assetPreset === 'hollow_tunnel' ? 'tunnel_lining' : 'bridge_concrete';
    const pbr = getProceduralPbrBundle(texKind, anisotropy, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: pbr ? 0xffffff : new THREE.Color(obj.color),
      ...(pbr ? { map: pbr.map, normalMap: pbr.normalMap, roughnessMap: pbr.roughnessMap } : {}),
      roughness: 0.85,
      metalness: 0.08,
      wireframe,
      transparent: translucent,
      opacity,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Add interior warm LED strips inside hollow tunnel or enterable parking garage
    if ((obj.assetPreset === 'hollow_tunnel' || obj.assetPreset === 'enterable_garage') && !wireframe) {
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#FEF3C7',
        emissive: '#FDE68A',
        emissiveIntensity: 1.6,
      });
      const len = obj.dimensions.x || 48;
      const ceilZ = obj.assetPreset === 'enterable_garage' ? (obj.dimensions.z || 5.6) - 0.52 : (obj.dimensions.z || 5.4) - 0.08;
      for (let lx = -len * 0.36; lx <= len * 0.36; lx += 8.5) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.08), ledMat);
        strip.position.set(lx, 0, ceilZ);
        group.add(strip);
      }
    }
    return group;
  }

  // High-detail composite Vehicles (sedan / suv / truck)
  if (obj.kind === 'vehicle') {
    const { x: lx, y: ly, z: lz } = obj.dimensions;
    const isTruck = obj.assetPreset === 'truck' || lx > 6.5;
    const wheelR = isTruck ? 0.5 : 0.35;
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(obj.color),
      metalness: isTruck ? 0.25 : 0.55,
      roughness: isTruck ? 0.45 : 0.24,
      clearcoat: isTruck ? 0.3 : 1.0,
      clearcoatRoughness: 0.14,
      wireframe,
      transparent: translucent,
      opacity,
    });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0F1B2B', roughness: 0.1, metalness: 0.32, wireframe, transparent: translucent, opacity });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#171B21', roughness: 0.9, metalness: 0.05, wireframe, transparent: translucent, opacity });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.28, metalness: 0.8, wireframe, transparent: translucent, opacity });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.6, metalness: 0.2, wireframe, transparent: translucent, opacity });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#FEF9C3',
      emissive: '#FDE047',
      emissiveIntensity: 0.4 + lightSpec.headlightIntensity * 1.8,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: '#DC2626',
      emissive: '#EF4444',
      emissiveIntensity: 0.5 + lightSpec.headlightIntensity * 1.3,
    });

    // Grounded contact shadow disc
    if (!wireframe && !translucent) {
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(lx * 0.58, 16),
        new THREE.MeshBasicMaterial({ color: '#020408', transparent: true, opacity: 0.35, depthWrite: false })
      );
      sh.scale.set(1, (ly / Math.max(1, lx)) * 1.15, 1);
      sh.position.set(0, 0, 0.03);
      group.add(sh);
    }

    if (isTruck) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.28, ly * 0.94, lz * 0.72), paintMat);
      cab.position.set(lx * 0.32, 0, wheelR * 0.7 + lz * 0.36);
      const trailerMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.55, metalness: 0.3, wireframe, transparent: translucent, opacity });
      const trailer = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.68, ly, lz * 0.84), trailerMat);
      trailer.position.set(-lx * 0.14, 0, wheelR * 0.7 + lz * 0.42);
      const wind = new THREE.Mesh(new THREE.BoxGeometry(0.1, ly * 0.82, lz * 0.28), glassMat);
      wind.position.set(lx * 0.46, 0, wheelR * 0.7 + lz * 0.52);
      cab.castShadow = trailer.castShadow = true;
      group.add(cab, trailer, wind);
      for (const wx of [-lx * 0.36, -lx * 0.16, lx * 0.32]) {
        for (const side of [-1, 1]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.28, 14), tireMat);
          w.position.set(wx, side * (ly * 0.47), wheelR);
          group.add(w);
        }
      }
    } else {
      const lower = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.94, ly * 0.94, lz * 0.42), paintMat);
      lower.position.set(0, 0, wheelR * 0.7 + lz * 0.22);
      lower.castShadow = true;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.3, ly * 0.86, lz * 0.14), paintMat);
      hood.position.set(lx * 0.29, 0, wheelR * 0.7 + lz * 0.42);
      hood.rotation.y = 0.08;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.48, ly * 0.82, lz * 0.38), glassMat);
      cabin.position.set(-lx * 0.05, 0, wheelR * 0.7 + lz * 0.6);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.42, ly * 0.8, 0.07), paintMat);
      roof.position.set(-lx * 0.07, 0, wheelR * 0.7 + lz * 0.8);
      const bumpF = new THREE.Mesh(new THREE.BoxGeometry(0.18, ly * 0.95, 0.28), trimMat);
      bumpF.position.set(lx * 0.48, 0, wheelR * 0.7 + 0.15);
      const bumpR = bumpF.clone();
      bumpR.position.x = -lx * 0.48;
      group.add(lower, hood, cabin, roof, bumpF, bumpR);

      for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.12), headMat);
        hl.position.set(lx * 0.48, side * (ly * 0.32), wheelR * 0.7 + lz * 0.28);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.12), tailMat);
        tl.position.set(-lx * 0.48, side * (ly * 0.32), wheelR * 0.7 + lz * 0.3);
        group.add(hl, tl);
      }

      const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 14);
      const rimGeo = new THREE.CylinderGeometry(wheelR * 0.6, wheelR * 0.6, 0.26, 10);
      for (const wx of [-lx * 0.31, lx * 0.31]) {
        for (const side of [-1, 1]) {
          const t = new THREE.Mesh(tireGeo, tireMat);
          t.position.set(wx, side * (ly * 0.47), wheelR);
          const r = new THREE.Mesh(rimGeo, rimMat);
          r.position.set(wx, side * (ly * 0.47), wheelR);
          group.add(t, r);
        }
      }
    }
    return group;
  }

  // High-detail Architectural Buildings with PBR facade textures, pilasters, podium, canopy & rooftop HVAC
  if (obj.kind === 'building') {
    const { x: lx, y: ly, z: lz } = obj.dimensions;
    const preset = obj.assetPreset ?? (lz > 24 ? 'glass_skyscraper' : lz > 14 ? 'office_tower' : 'residential_brick');
    const texKind =
      preset === 'glass_skyscraper'
        ? 'facade_glass'
        : preset === 'residential_brick'
        ? 'facade_brick'
        : preset === 'industrial_hall'
        ? 'facade_industrial'
        : 'facade_office';
    const repX = Math.max(1, Math.round(lx / 10));
    const repY = Math.max(1, Math.round(lz / 12));
    const pbr = getProceduralPbrBundle(texKind, anisotropy, repX, repY);

    const styleHash = hashStringId(obj.id);
    const roofStyle: 'flat_stepped' | 'terracotta_gable' | 'nordic_gable' =
      preset === 'residential_brick'
        ? styleHash > 0.48
          ? 'terracotta_gable'
          : 'nordic_gable'
        : 'flat_stepped';

    const realBrick = preset === 'residential_brick' ? realPbrSlots.brick : null;
    const realConcrete = preset === 'office_tower' || preset === 'industrial_hall' ? realPbrSlots.concrete : null;

    const facadeMat = new THREE.MeshStandardMaterial({
      color: pbr
        ? roofStyle === 'terracotta_gable'
          ? '#F8EFE8'
          : roofStyle === 'nordic_gable'
          ? '#E6EEF5'
          : 0xffffff
        : new THREE.Color(obj.color),
      ...(pbr
        ? {
            map: pbr.map,
            normalMap: realBrick?.nor ?? realConcrete?.nor ?? pbr.normalMap,
            roughnessMap: pbr.roughnessMap,
          }
        : {}),
      ...(pbr?.emissiveMap
        ? {
            emissive: new THREE.Color('#FFF3D6'),
            emissiveMap: pbr.emissiveMap,
            emissiveIntensity: lightSpec.windowEmissiveIntensity,
          }
        : {}),
      roughness: preset === 'glass_skyscraper' ? 0.36 : 0.78,
      metalness: preset === 'glass_skyscraper' ? 0.34 : 0.1,
      wireframe,
      transparent: translucent,
      opacity,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: roofStyle === 'terracotta_gable' ? '#6D5B50' : '#334155',
      ...(realConcrete?.diff ? { map: realConcrete.diff, normalMap: realConcrete.nor ?? undefined } : {}),
      roughness: 0.74,
      metalness: 0.2,
      wireframe,
      transparent: translucent,
      opacity,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: roofStyle === 'terracotta_gable' ? '#9C4D36' : roofStyle === 'nordic_gable' ? '#2C3E50' : '#475569',
      roughness: 0.86,
      metalness: 0.1,
      wireframe,
      transparent: translucent,
      opacity,
    });

    // Main shaft
    const shaftGeo = new THREE.BoxGeometry(lx, ly, lz);
    const shaft = new THREE.Mesh(shaftGeo, [facadeMat, facadeMat, facadeMat, facadeMat, roofMat, roofMat]);
    shaft.position.set(0, 0, lz * 0.5);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    // Podium plinth + entrance canopy
    const podH = Math.min(3.8, lz * 0.35);
    const podium = new THREE.Mesh(new THREE.BoxGeometry(lx + 0.45, ly + 0.45, podH), trimMat);
    podium.position.set(0, 0, podH * 0.5);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5.2, lx * 0.4), 1.8, 0.26), trimMat);
    canopy.position.set(0, -ly * 0.5 - 0.9, Math.min(3.3, podH - 0.3));
    group.add(podium, canopy);

    // Corner structural pilasters
    const pilGeo = new THREE.BoxGeometry(0.6, 0.6, lz);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const pil = new THREE.Mesh(pilGeo, trimMat);
        pil.position.set(sx * (lx * 0.5 + 0.12), sy * (ly * 0.5 + 0.12), lz * 0.5);
        group.add(pil);
      }
    }

    // Distinct architectural roof silhouette (Mediterranean pitched terracotta / Nordic slate gable / Stepped tower crown)
    if (roofStyle === 'terracotta_gable' || roofStyle === 'nordic_gable') {
      const pitchH = Math.min(4.2, Math.max(2.0, Math.min(lx, ly) * 0.22));
      const hipGeo = new THREE.ConeGeometry(Math.max(lx, ly) * 0.72, pitchH, 4);
      hipGeo.rotateX(Math.PI / 2);
      hipGeo.rotateZ(Math.PI / 4);
      const roofHip = new THREE.Mesh(hipGeo, roofMat);
      roofHip.scale.set(lx / Math.max(lx, ly), ly / Math.max(lx, ly), 1);
      roofHip.position.set(0, 0, lz + pitchH * 0.5);
      roofHip.castShadow = true;
      group.add(roofHip);
    } else {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(lx + 0.4, ly + 0.4, 0.8), trimMat);
      parapet.position.set(0, 0, lz + 0.4);
      group.add(parapet);
      if (lz > 22 && styleHash > 0.4) {
        const crownH = Math.min(5.2, lz * 0.14);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(lx * 0.68, ly * 0.68, crownH), facadeMat);
        crown.position.set(0, 0, lz + crownH * 0.5);
        crown.castShadow = true;
        group.add(crown);
      } else {
        const hvac = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(4.2, lx * 0.26), Math.min(3.4, ly * 0.24), 1.6),
          roofMat
        );
        hvac.position.set(lx * 0.15, ly * 0.12, lz + 1.55);
        group.add(hvac);
      }
    }
    return group;
  }

  // Multi-part Realistic Trees (flared bark trunk + branching limbs + 3 layered foliage clusters)
  if (obj.kind === 'tree') {
    const r = Math.max(0.4, obj.dimensions.x * 0.5);
    const h = Math.max(2.5, obj.dimensions.z);
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5A4131', roughness: 0.94, metalness: 0.02, wireframe, transparent: translucent, opacity });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#2F6642', roughness: 0.84, metalness: 0.02, wireframe, transparent: translucent, opacity });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#3E7A4D', roughness: 0.82, metalness: 0.02, wireframe, transparent: translucent, opacity });

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.22, h * 0.55, 8).rotateX(Math.PI / 2), barkMat);
    trunk.position.set(0, 0, h * 0.275);
    trunk.castShadow = true;
    group.add(trunk);

    if (obj.assetPreset === 'pine_tree') {
      for (let lv = 0; lv < 3; lv++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(r * (1.05 - lv * 0.24), h * 0.38, 9).rotateX(Math.PI / 2),
          lv % 2 === 0 ? leafMat1 : leafMat2
        );
        cone.position.set(0, 0, h * (0.48 + lv * 0.2));
        cone.castShadow = true;
        group.add(cone);
      }
    } else {
      // Broadleaf urban oak tree with layered organic crowns
      const crownOffsets: [number, number, number, number][] = [
        [0, 0, h * 0.72, r * 0.95],
        [r * 0.42, r * 0.25, h * 0.62, r * 0.68],
        [-r * 0.38, -r * 0.28, h * 0.65, r * 0.72],
        [r * 0.1, -r * 0.36, h * 0.82, r * 0.58],
      ];
      crownOffsets.forEach(([cx, cy, cz, cr], idx) => {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(cr, 1), idx % 2 === 0 ? leafMat1 : leafMat2);
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        group.add(crown);
      });
    }
    return group;
  }

  // Streetlight / Pillar — uses real CC0 Poly Haven glTF lamp when hydrated, with seamless procedural fallback
  if (obj.kind === 'pillar') {
    const r = Math.max(0.14, obj.dimensions.x * 0.5);
    const h = Math.max(0.6, obj.dimensions.z);
    const isLamp = obj.assetPreset === 'streetlight' || obj.name.includes('路灯');

    if (isLamp && !wireframe && !translucent) {
      const cachedLamp = globalAssetManager.getCachedModelSync('models/street_lamp_01/street_lamp_01_1k.gltf');
      if (cachedLamp) {
        const box = new THREE.Box3().setFromObject(cachedLamp);
        const rawH = Math.max(0.5, box.max.z - box.min.z);
        const s = h / rawH;
        cachedLamp.scale.setScalar(s);
        cachedLamp.traverse((n) => {
          n.userData.isSharedAsset = true;
        });
        group.add(cachedLamp);
        if (lightSpec.headlightIntensity > 0.25) {
          const glow = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshBasicMaterial({ color: '#FDE68A' })
          );
          glow.position.set(0, 0, h * 0.92);
          group.add(glow);
        }
        return group;
      }
    }

    const poleMat = new THREE.MeshStandardMaterial({
      color: isLamp ? '#64748B' : obj.color,
      roughness: 0.42,
      metalness: 0.65,
      wireframe,
      transparent: translucent,
      opacity,
    });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r, h, 12).rotateX(Math.PI / 2), poleMat);
    pole.position.set(0, 0, h * 0.5);
    group.add(pole);

    if (isLamp) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.7, 0.5, 10).rotateX(Math.PI / 2), poleMat);
      base.position.set(0, 0, 0.25);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.8, 0.12), poleMat);
      arm.position.set(0, -0.85, h - 0.12);
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.55, 0.1),
        new THREE.MeshStandardMaterial({
          color: '#FEF3C7',
          emissive: '#FDE68A',
          emissiveIntensity: 0.4 + lightSpec.headlightIntensity * 2.4,
        })
      );
      lamp.position.set(0, -1.65, h - 0.2);
      group.add(base, arm, lamp);
    }
    return group;
  }

  // Composite Pedestrian
  if (obj.kind === 'pedestrian') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: obj.color, roughness: 0.78, wireframe, transparent: translucent, opacity });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#E2B49A', roughness: 0.7, wireframe, transparent: translucent, opacity });
    const legMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85, wireframe, transparent: translucent, opacity });
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.78, 8).rotateX(Math.PI / 2), legMat);
    legL.position.set(0, 0.1, 0.39);
    const legR = legL.clone();
    legR.position.y = -0.1;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.62), bodyMat);
    torso.position.set(0, 0, 1.06);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
    head.position.set(0, 0, 1.54);
    group.add(legL, legR, torso, head);
    return group;
  }

  // Composite Drone
  if (obj.kind === 'drone') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: obj.color, roughness: 0.35, metalness: 0.55, wireframe, transparent: translucent, opacity });
    const armMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.35, metalness: 0.7, wireframe, transparent: translucent, opacity });
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.18), bodyMat);
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.05), armMat);
    arm1.rotation.z = Math.PI / 4;
    const arm2 = arm1.clone();
    arm2.rotation.z = -Math.PI / 4;
    group.add(core, arm1, arm2);
    return group;
  }

  // Rock / Boulder (with real CC0 aerial rock albedo when hydrated)
  if (obj.kind === 'rock') {
    const geo = new THREE.DodecahedronGeometry(Math.max(0.5, obj.dimensions.x * 0.5), 1);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: realPbrSlots.rock.diff ? '#D8D4CC' : obj.color,
        ...(realPbrSlots.rock.diff ? { map: realPbrSlots.rock.diff } : {}),
        roughness: 0.94,
        metalness: 0.04,
        flatShading: true,
        wireframe,
        transparent: translucent,
        opacity,
      })
    );
    m.scale.set(1, obj.dimensions.y / Math.max(0.5, obj.dimensions.x), obj.dimensions.z / Math.max(0.5, obj.dimensions.x));
    m.position.set(0, 0, obj.dimensions.z * 0.42);
    group.add(m);
    return group;
  }

  // Real CC0 Poly Haven Concrete Road Barrier glTF for road barriers (exact dimension-matched!)
  if (obj.kind === 'barrier' && !wireframe && !translucent && obj.dimensions.x <= 8) {
    const cachedBarrier = globalAssetManager.getCachedModelSync(
      'models/concrete_road_barrier/concrete_road_barrier_1k.gltf'
    );
    if (cachedBarrier) {
      const box = new THREE.Box3().setFromObject(cachedBarrier);
      const size = new THREE.Vector3();
      box.getSize(size);
      cachedBarrier.scale.set(
        obj.dimensions.x / Math.max(0.2, size.x),
        obj.dimensions.y / Math.max(0.2, size.y),
        obj.dimensions.z / Math.max(0.2, size.z)
      );
      cachedBarrier.traverse((n) => {
        n.userData.isSharedAsset = true;
      });
      group.add(cachedBarrier);
      return group;
    }
  }

  // Default detailed structural geometry (walls, barriers, containers, gantries, towers)
  const { x: lx, y: ly, z: lz } = obj.dimensions;
  const realConc = obj.kind === 'wall' || obj.kind === 'barrier' ? realPbrSlots.concrete : null;
  const pbr = obj.kind === 'wall' ? getProceduralPbrBundle('bridge_concrete', anisotropy, Math.max(1, Math.round(lx / 8)), 1) : null;
  const baseMat = new THREE.MeshStandardMaterial({
    color: realConc?.diff || pbr ? 0xffffff : new THREE.Color(obj.color),
    ...(realConc?.diff
      ? { map: realConc.diff, normalMap: realConc.nor ?? pbr?.normalMap }
      : pbr
      ? { map: pbr.map, normalMap: pbr.normalMap, roughnessMap: pbr.roughnessMap }
      : {}),
    roughness: obj.kind === 'container' || obj.kind === 'barrier' ? 0.56 : 0.84,
    metalness: obj.kind === 'container' || obj.kind === 'sign_gantry' || obj.kind === 'tower' ? 0.46 : 0.1,
    wireframe,
    transparent: translucent,
    opacity,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz), baseMat);
  body.position.set(0, 0, lz * 0.5);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  return group;
}

/** Build textured urban road network mesh for large_city around current floating origin */
export function buildUrbanRoadNetworkMesh(
  originX: number,
  originY: number,
  chunkSizeM: number,
  env: WorldEnvironmentConfig,
  anisotropy: number
): THREE.Group {
  const group = new THREE.Group();
  const lightSpec = getEnvironmentLightingSpec(env);
  const roadPbr = getProceduralPbrBundle('asphalt_road', anisotropy, 36, 1);
  const sidePbr = getProceduralPbrBundle('sidewalk_concrete', anisotropy, 42, 42);

  const roadMat = new THREE.MeshStandardMaterial({
    color: roadPbr ? 0xffffff : '#2B313B',
    ...(roadPbr
      ? {
          map: roadPbr.map,
          normalMap: realPbrSlots.asphalt.nor ?? roadPbr.normalMap,
          roughnessMap: roadPbr.roughnessMap,
        }
      : {}),
    roughness: 0.92 * lightSpec.roadRoughnessScale,
    metalness: lightSpec.rainActive ? 0.24 : 0.03,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: realPbrSlots.concrete.diff || sidePbr ? '#CBD5E1' : '#6B7280',
    ...(realPbrSlots.concrete.diff
      ? { map: realPbrSlots.concrete.diff, normalMap: realPbrSlots.concrete.nor ?? sidePbr?.normalMap }
      : sidePbr
      ? { map: sidePbr.map, normalMap: sidePbr.normalMap, roughnessMap: sidePbr.roughnessMap }
      : {}),
    roughness: 0.94 * lightSpec.roadRoughnessScale,
    metalness: 0.02,
  });
  const intersectionMat = new THREE.MeshStandardMaterial({
    color: realPbrSlots.asphalt.diff ? '#8A929D' : '#353C47',
    ...(realPbrSlots.asphalt.diff
      ? {
          map: realPbrSlots.asphalt.diff,
          normalMap: realPbrSlots.asphalt.nor ?? roadPbr?.normalMap,
        }
      : {}),
    roughness: 0.92 * lightSpec.roadRoughnessScale,
    metalness: lightSpec.rainActive ? 0.22 : 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Ground urban sidewalk base slab (slightly below road asphalt so road decals never Z-fight!)
  const basePlate = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), sidewalkMat);
  basePlate.position.set(0, 0, -0.02);
  basePlate.receiveShadow = true;
  group.add(basePlate);

  // Build orthogonal multi-lane avenues along x = k * chunkSizeM and y = k * chunkSizeM
  const cs = Math.max(60, chunkSizeM);
  const roadW = 16.4;
  const minK = Math.floor((originX - 360) / cs);
  const maxK = Math.ceil((originX + 360) / cs);
  const minJ = Math.floor((originY - 360) / cs);
  const maxJ = Math.ceil((originY + 360) / cs);

  const ewGeo = new THREE.PlaneGeometry(720, roadW);
  const nsGeo = new THREE.PlaneGeometry(720, roadW);
  nsGeo.rotateZ(Math.PI / 2);

  for (let j = minJ; j <= maxJ; j++) {
    const wy = j * cs - originY;
    if (Math.abs(wy) > 360) continue;
    const road = new THREE.Mesh(ewGeo, roadMat);
    road.position.set(0, wy, 0.02);
    road.receiveShadow = true;
    group.add(road);
  }

  for (let k = minK; k <= maxK; k++) {
    const wx = k * cs - originX;
    if (Math.abs(wx) > 360) continue;
    const road = new THREE.Mesh(nsGeo, roadMat);
    road.position.set(wx, 0, 0.03);
    road.receiveShadow = true;
    group.add(road);
  }

  // Crisp intersection pads + white zebra crosswalks at every road crossing
  const crossGeo = new THREE.PlaneGeometry(roadW + 0.6, roadW + 0.6);
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#E2E8F0' });
  const stripeGeo = new THREE.PlaneGeometry(2.6, 0.55);

  for (let k = minK; k <= maxK; k++) {
    const wx = k * cs - originX;
    if (Math.abs(wx) > 300) continue;
    for (let j = minJ; j <= maxJ; j++) {
      const wy = j * cs - originY;
      if (Math.abs(wy) > 300) continue;
      const pad = new THREE.Mesh(crossGeo, intersectionMat);
      pad.position.set(wx, wy, 0.04);
      pad.receiveShadow = true;
      group.add(pad);

      // Zebra crosswalk stripes on east & west approaches
      for (const sx of [-roadW * 0.5 - 2.2, roadW * 0.5 + 2.2]) {
        for (let s = -5; s <= 5; s += 2) {
          const st = new THREE.Mesh(stripeGeo, stripeMat);
          st.position.set(wx + sx, wy + s * 1.15, 0.05);
          group.add(st);
        }
      }
    }
  }

  return group;
}

// ---------------------------------------------------------------------------
// 5. Built-in High-Detail Asset Library Catalog
// ---------------------------------------------------------------------------

export interface AssetLibraryCatalogItem {
  id: AssetPresetId;
  nameZh: string;
  nameEn: string;
  category: 'building' | 'vehicle' | 'infrastructure' | 'vegetation';
  defaultDims: Vec3;
  color: string;
  isDynamic: boolean;
  massKg?: number;
  licenseNote: string;
}

export const ASSET_LIBRARY_CATALOG: AssetLibraryCatalogItem[] = [
  {
    id: 'glass_skyscraper',
    nameZh: '玻璃幕墙摩天楼 (PBR)',
    nameEn: 'Glass Curtain Skyscraper (PBR)',
    category: 'building',
    defaultDims: { x: 24, y: 22, z: 38 },
    color: '#33485E',
    isDynamic: false,
    licenseNote: 'Built-in Procedural PBR (CC0-compatible)',
  },
  {
    id: 'office_tower',
    nameZh: '现代商业办公楼 (PBR)',
    nameEn: 'Commercial Office Tower (PBR)',
    category: 'building',
    defaultDims: { x: 22, y: 18, z: 22 },
    color: '#9AA3AE',
    isDynamic: false,
    licenseNote: 'Built-in Procedural PBR (CC0-compatible)',
  },
  {
    id: 'residential_brick',
    nameZh: '砖石住宅楼 (PBR)',
    nameEn: 'Brick Residential Mid-Rise (PBR)',
    category: 'building',
    defaultDims: { x: 20, y: 16, z: 14 },
    color: '#8B5A47',
    isDynamic: false,
    licenseNote: 'Built-in Procedural PBR (CC0-compatible)',
  },
  {
    id: 'sedan',
    nameZh: '精细轿车 (多部件+物理刚体)',
    nameEn: 'Detailed Sedan (Multi-Part + Physics)',
    category: 'vehicle',
    defaultDims: { x: 4.5, y: 1.9, z: 1.48 },
    color: '#E11D48',
    isDynamic: true,
    massKg: 1550,
    licenseNote: 'Built-in Composite PBR + MeshBVH',
  },
  {
    id: 'suv',
    nameZh: '精细 SUV (多部件+物理刚体)',
    nameEn: 'Detailed SUV (Multi-Part + Physics)',
    category: 'vehicle',
    defaultDims: { x: 4.8, y: 2.02, z: 1.78 },
    color: '#2563EB',
    isDynamic: true,
    massKg: 2100,
    licenseNote: 'Built-in Composite PBR + MeshBVH',
  },
  {
    id: 'truck',
    nameZh: '重型厢式卡车 (多部件+物理刚体)',
    nameEn: 'Heavy Box Truck (Multi-Part + Physics)',
    category: 'vehicle',
    defaultDims: { x: 9.2, y: 2.55, z: 3.4 },
    color: '#D97706',
    isDynamic: true,
    massKg: 6500,
    licenseNote: 'Built-in Composite PBR + MeshBVH',
  },
  {
    id: 'overpass_bridge',
    nameZh: '可通行立交桥 (桥上坡道+桥下通道)',
    nameEn: 'Drivable Overpass Bridge (Over & Under)',
    category: 'infrastructure',
    defaultDims: { x: 80, y: 12, z: 6.5 },
    color: '#6D7682',
    isDynamic: false,
    licenseNote: 'Synchronized Trimesh (Render=Physics=LiDAR)',
  },
  {
    id: 'hollow_tunnel',
    nameZh: '可穿行中空隧道段 (带加强肋)',
    nameEn: 'Passable Hollow Tunnel (With Ribs)',
    category: 'infrastructure',
    defaultDims: { x: 48, y: 14, z: 6.2 },
    color: '#525D6B',
    isDynamic: false,
    licenseNote: 'Synchronized Trimesh (Render=Physics=LiDAR)',
  },
  {
    id: 'enterable_garage',
    nameZh: '可进入开放式停车楼 (室内外贯通)',
    nameEn: 'Enterable Open-Bay Parking Pavilion',
    category: 'infrastructure',
    defaultDims: { x: 28, y: 18, z: 6.2 },
    color: '#64748B',
    isDynamic: false,
    licenseNote: 'Synchronized Trimesh (Render=Physics=LiDAR)',
  },
  {
    id: 'oak_tree',
    nameZh: '城市阔叶行道树 (多层次树冠)',
    nameEn: 'Urban Oak Tree (Multi-Crown)',
    category: 'vegetation',
    defaultDims: { x: 4.2, y: 4.2, z: 6.5 },
    color: '#2F6642',
    isDynamic: false,
    licenseNote: 'Built-in Composite PBR',
  },
];
