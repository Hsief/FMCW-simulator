/**
 * Modular 3D Asset Manager & Visual Quality Tier System for FMCW-Sim.
 *
 * Design guarantees:
 * 1. Decoupled Visual Quality Tiers (`low`, `medium`, `high`, `ultra`) affect ONLY
 *    WebGL rendering cost (pixel ratio, shadow map resolution, texture anisotropy, env lighting)
 *    and NEVER alter deterministic 3D LiDAR physical raycasting or Rapier3D physics.
 * 2. Base-Path Safe Loading: Resolves `public/assets/cache/*` through Vite's `import.meta.env.BASE_URL`
 *    so cached CC0 Poly Haven HDRIs, PBR textures, and glTF models work both on localhost
 *    and under GitHub Pages subpaths (e.g. `/FMCW-simulator/`).
 * 3. Zero-404 Offline Resilience: Transparently falls back to procedural PBR when offline
 *    or when a file is absent.
 * 4. Separate LiDAR-wavelength reflectivity lookup table (1550nm FMCW & 905nm ToF) decoupled
 *    from visual sRGB albedo color.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { LidarMaterialClass, VisualQualityTier } from './types';

export interface QualityTierSpec {
  id: VisualQualityTier;
  labelEn: string;
  labelZh: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  anisotropyCap: number;
  envIntensity: number;
  fogScale: number;
  rainParticleScale: number;
}

export const QUALITY_TIER_SPECS: Record<VisualQualityTier, QualityTierSpec> = {
  low: {
    id: 'low',
    labelEn: 'Low',
    labelZh: '低画质',
    maxPixelRatio: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    anisotropyCap: 1,
    envIntensity: 0.7,
    fogScale: 1.1,
    rainParticleScale: 0.35,
  },
  medium: {
    id: 'medium',
    labelEn: 'Medium',
    labelZh: '中画质',
    maxPixelRatio: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    anisotropyCap: 4,
    envIntensity: 0.9,
    fogScale: 1.0,
    rainParticleScale: 0.7,
  },
  high: {
    id: 'high',
    labelEn: 'High',
    labelZh: '高画质',
    maxPixelRatio: 1.75,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    anisotropyCap: 8,
    envIntensity: 1.0,
    fogScale: 1.0,
    rainParticleScale: 1.0,
  },
  ultra: {
    id: 'ultra',
    labelEn: 'Ultra',
    labelZh: '极致画质',
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    anisotropyCap: 16,
    envIntensity: 1.15,
    fogScale: 0.95,
    rainParticleScale: 1.0,
  },
};

export interface LidarMaterialPhysics {
  materialClass: LidarMaterialClass;
  reflectivity1550nm: number;
  reflectivity905nm: number;
  retroGain: number;
  surfaceDiffusion: number;
  grazingLossFactor: number;
}

export const LIDAR_MATERIAL_TABLE: Record<LidarMaterialClass, LidarMaterialPhysics> = {
  asphalt: {
    materialClass: 'asphalt',
    reflectivity1550nm: 0.22,
    reflectivity905nm: 0.18,
    retroGain: 1.0,
    surfaceDiffusion: 0.78,
    grazingLossFactor: 1.25,
  },
  concrete: {
    materialClass: 'concrete',
    reflectivity1550nm: 0.56,
    reflectivity905nm: 0.52,
    retroGain: 1.0,
    surfaceDiffusion: 0.85,
    grazingLossFactor: 0.95,
  },
  brick: {
    materialClass: 'brick',
    reflectivity1550nm: 0.52,
    reflectivity905nm: 0.48,
    retroGain: 1.0,
    surfaceDiffusion: 0.9,
    grazingLossFactor: 0.9,
  },
  glass: {
    materialClass: 'glass',
    reflectivity1550nm: 0.12,
    reflectivity905nm: 0.14,
    retroGain: 0.5,
    surfaceDiffusion: 0.12,
    grazingLossFactor: 2.4,
  },
  painted_metal: {
    materialClass: 'painted_metal',
    reflectivity1550nm: 0.74,
    reflectivity905nm: 0.78,
    retroGain: 1.2,
    surfaceDiffusion: 0.42,
    grazingLossFactor: 1.15,
  },
  vegetation: {
    materialClass: 'vegetation',
    reflectivity1550nm: 0.34,
    reflectivity905nm: 0.54,
    retroGain: 1.0,
    surfaceDiffusion: 0.96,
    grazingLossFactor: 0.6,
  },
  retro_sign: {
    materialClass: 'retro_sign',
    reflectivity1550nm: 0.96,
    reflectivity905nm: 0.98,
    retroGain: 2.4,
    surfaceDiffusion: 0.2,
    grazingLossFactor: 0.4,
  },
  human_clothing: {
    materialClass: 'human_clothing',
    reflectivity1550nm: 0.42,
    reflectivity905nm: 0.46,
    retroGain: 1.0,
    surfaceDiffusion: 0.92,
    grazingLossFactor: 0.8,
  },
};

export function resolveLidarMaterialClass(objectId: string, baseReflectivity: number): LidarMaterialClass {
  const id = objectId.toLowerCase();
  if (id.includes('ground') || id.includes('road')) return 'asphalt';
  if (id.includes('tree') || id.includes('pine') || id.includes('oak')) return 'vegetation';
  if (id.includes('sky') || id.includes('glass')) return 'glass';
  if (id.includes('veh') || id.includes('sedan') || id.includes('suv') || id.includes('truck') || id.includes('cnt') || id.includes('lamp')) {
    return 'painted_metal';
  }
  if (id.includes('sign') || id.includes('gantry')) return 'retro_sign';
  if (id.includes('ped')) return 'human_clothing';
  if (id.includes('res') || id.includes('brick')) return 'brick';
  if (baseReflectivity > 0.85) return 'painted_metal';
  return 'concrete';
}

export interface OpenAssetManifestEntry {
  id: string;
  name: string;
  category: 'hdri' | 'texture_pbr' | 'model_gltf';
  file: string;
  source: 'Poly Haven' | 'ambientCG' | 'Built-in Procedural';
  url: string;
  license: 'CC0-1.0';
  dimensionsM: [number, number, number] | null;
}

export const OPEN_ASSET_CATALOG: OpenAssetManifestEntry[] = [
  {
    id: 'hdri_kloppenheim_06_puresky',
    name: 'Clear Sky Daytime HDRI (1K)',
    category: 'hdri',
    file: 'hdri/kloppenheim_06_puresky_1k.hdr',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr',
    license: 'CC0-1.0',
    dimensionsM: null,
  },
  {
    id: 'hdri_dikhololo_night',
    name: 'Urban Night Sky HDRI (1K)',
    category: 'hdri',
    file: 'hdri/dikhololo_night_1k.hdr',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/dikhololo_night_1k.hdr',
    license: 'CC0-1.0',
    dimensionsM: null,
  },
  {
    id: 'pbr_asphalt_02_diff',
    name: 'Weathered Urban Asphalt PBR (Albedo + Normal)',
    category: 'texture_pbr',
    file: 'textures/asphalt_02_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [4, 4, 0],
  },
  {
    id: 'pbr_concrete_wall_008_diff',
    name: 'Architectural Cast Concrete PBR (Albedo + Normal)',
    category: 'texture_pbr',
    file: 'textures/concrete_wall_008_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_008/concrete_wall_008_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [3, 3, 0],
  },
  {
    id: 'pbr_red_brick_03_diff',
    name: 'Residential Masonry Brick PBR (Albedo + Normal)',
    category: 'texture_pbr',
    file: 'textures/red_brick_03_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/red_brick_03/red_brick_03_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [2.5, 2.5, 0],
  },
  {
    id: 'pbr_aerial_rocks_02_diff',
    name: 'Mountain & Coastal Rock Terrain PBR',
    category: 'texture_pbr',
    file: 'textures/aerial_rocks_02_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/aerial_rocks_02/aerial_rocks_02_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [12, 12, 0],
  },
  {
    id: 'model_street_lamp_01',
    name: 'Urban Street Lamp Post (CC0 glTF)',
    category: 'model_gltf',
    file: 'models/street_lamp_01/street_lamp_01_1k.gltf',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/street_lamp_01/street_lamp_01_1k.gltf',
    license: 'CC0-1.0',
    dimensionsM: [0.8, 0.8, 6.4],
  },
  {
    id: 'model_concrete_road_barrier',
    name: 'Jersey Concrete Road Barrier (CC0 glTF)',
    category: 'model_gltf',
    file: 'models/concrete_road_barrier/concrete_road_barrier_1k.gltf',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/concrete_road_barrier/concrete_road_barrier_1k.gltf',
    license: 'CC0-1.0',
    dimensionsM: [2.4, 0.65, 1.05],
  },
];

/**
 * Resolve a path under `public/assets/cache/` safely under both `/` and GitHub Pages `/FMCW-simulator/`.
 */
export function resolveCachedAssetUrl(relativeFile: string): string {
  const cleanRel = relativeFile.replace(/^\/+/, '');
  const baseRaw =
    (typeof import.meta !== 'undefined' && (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) || './';
  const normalizedBase = baseRaw.endsWith('/') ? baseRaw : `${baseRaw}/`;
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      const baseUrl = new URL(normalizedBase, window.location.href);
      return new URL(`assets/cache/${cleanRel}`, baseUrl).toString();
    } catch {
      // fall through
    }
  }
  return `${normalizedBase}assets/cache/${cleanRel}`;
}

export interface LoadedAssetStats {
  hdriLoaded: number;
  texturesLoaded: number;
  modelsLoaded: number;
  activeHdriId: string | null;
  activeModelIds: string[];
}

/**
 * Runtime AssetManager supporting bundled CC0 HDRI/glTF/PBR assets with safe offline fallback.
 * Never triggers unhandled 404 console errors when optional cache files are absent.
 */
export class AssetManager {
  private gltfLoader = new GLTFLoader();
  private hdrLoader = new HDRLoader();
  private textureLoader = new THREE.TextureLoader();
  private modelCache = new Map<string, THREE.Group>();
  private modelPending = new Map<string, Promise<THREE.Group | null>>();
  private textureCache = new Map<string, THREE.Texture>();
  private texturePending = new Map<string, Promise<THREE.Texture | null>>();
  private hdriCache = new Map<string, THREE.Texture>();
  private hdriPending = new Map<string, Promise<THREE.Texture | null>>();
  private missingSet = new Set<string>();
  private activeHdriId: string | null = null;

  getLoadedStats(): LoadedAssetStats {
    return {
      hdriLoaded: this.hdriCache.size,
      texturesLoaded: this.textureCache.size,
      modelsLoaded: this.modelCache.size,
      activeHdriId: this.activeHdriId,
      activeModelIds: Array.from(this.modelCache.keys()),
    };
  }

  /** Synchronously return a cloned cached glTF/GLB model if already hydrated (zero latency inside render loop) */
  getCachedModelSync(relativeFile: string): THREE.Group | null {
    const cached = this.modelCache.get(relativeFile);
    return cached ? cached.clone(true) : null;
  }

  /** Load and normalize a CC0 glTF/GLB model (Y-up -> ROS Z-up, bottom-center grounded pivot) */
  async loadOptionalCachedGlb(relativeFile: string): Promise<THREE.Group | null> {
    if (this.modelCache.has(relativeFile)) {
      return this.modelCache.get(relativeFile)!.clone(true);
    }
    if (this.missingSet.has(relativeFile)) return null;
    if (this.modelPending.has(relativeFile)) {
      const pending = await this.modelPending.get(relativeFile)!;
      return pending ? pending.clone(true) : null;
    }

    const promise = (async (): Promise<THREE.Group | null> => {
      const url = resolveCachedAssetUrl(relativeFile);
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok) {
          this.missingSet.add(relativeFile);
          return null;
        }
        const gltf = await this.gltfLoader.loadAsync(url);
        const wrapper = new THREE.Group();
        const inner = gltf.scene;
        // Convert glTF Y-up to ROS Z-up and ground bottom-center at z=0
        inner.rotation.x = Math.PI / 2;
        inner.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(inner);
        const center = new THREE.Vector3();
        box.getCenter(center);
        inner.position.set(-center.x, -center.y, -box.min.z);
        inner.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        wrapper.add(inner);
        this.modelCache.set(relativeFile, wrapper);
        return wrapper;
      } catch {
        this.missingSet.add(relativeFile);
        return null;
      } finally {
        this.modelPending.delete(relativeFile);
      }
    })();

    this.modelPending.set(relativeFile, promise);
    const loaded = await promise;
    return loaded ? loaded.clone(true) : null;
  }

  async loadOptionalCachedHdri(relativeFile: string, renderer: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
    if (this.hdriCache.has(relativeFile)) {
      this.activeHdriId = relativeFile;
      return this.hdriCache.get(relativeFile)!;
    }
    if (this.missingSet.has(relativeFile)) return null;
    if (this.hdriPending.has(relativeFile)) {
      return this.hdriPending.get(relativeFile)!;
    }

    const promise = (async (): Promise<THREE.Texture | null> => {
      const url = resolveCachedAssetUrl(relativeFile);
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok) {
          this.missingSet.add(relativeFile);
          return null;
        }
        const raw = await this.hdrLoader.loadAsync(url);
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envTex = pmrem.fromEquirectangular(raw).texture;
        raw.dispose();
        pmrem.dispose();
        this.hdriCache.set(relativeFile, envTex);
        this.activeHdriId = relativeFile;
        return envTex;
      } catch {
        this.missingSet.add(relativeFile);
        return null;
      } finally {
        this.hdriPending.delete(relativeFile);
      }
    })();

    this.hdriPending.set(relativeFile, promise);
    return promise;
  }

  async loadOptionalCachedTexture(
    relativeFile: string,
    srgb = true,
    repeatX = 1,
    repeatY = 1,
    anisotropy = 4
  ): Promise<THREE.Texture | null> {
    const cacheKey = `${relativeFile}|${srgb ? 'srgb' : 'lin'}|${repeatX}x${repeatY}`;
    if (this.textureCache.has(cacheKey)) {
      return this.textureCache.get(cacheKey)!;
    }
    if (this.missingSet.has(relativeFile)) return null;
    if (this.texturePending.has(cacheKey)) {
      return this.texturePending.get(cacheKey)!;
    }

    const promise = (async (): Promise<THREE.Texture | null> => {
      const url = resolveCachedAssetUrl(relativeFile);
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok) {
          this.missingSet.add(relativeFile);
          return null;
        }
        const tex = await this.textureLoader.loadAsync(url);
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = Math.max(1, anisotropy);
        tex.needsUpdate = true;
        this.textureCache.set(cacheKey, tex);
        return tex;
      } catch {
        this.missingSet.add(relativeFile);
        return null;
      } finally {
        this.texturePending.delete(cacheKey);
      }
    })();

    this.texturePending.set(cacheKey, promise);
    return promise;
  }

  dispose(): void {
    this.textureCache.forEach((t) => t.dispose());
    this.hdriCache.forEach((t) => t.dispose());
    this.textureCache.clear();
    this.hdriCache.clear();
    this.modelCache.clear();
  }
}

export const globalAssetManager = new AssetManager();
