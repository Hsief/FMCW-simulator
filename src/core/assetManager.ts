/**
 * Modular 3D Asset Manager & Visual Quality Tier System for FMCW-Sim.
 *
 * Design guarantees:
 * 1. Decoupled Visual Quality Tiers (`low`, `medium`, `high`, `ultra`) affect ONLY
 *    WebGL rendering cost (pixel ratio, shadow map resolution, texture anisotropy, env lighting)
 *    and NEVER alter deterministic 3D LiDAR physical raycasting or Rapier3D physics.
 * 2. Zero-404 Offline Resilience: Supports loading cached open-licensed CC0 GLB/HDRI/PBR
 *    assets (downloaded via `scripts/fetch_assets.mjs` from Poly Haven / ambientCG), and
 *    transparently falls back to procedural PBR when offline or uncached.
 * 3. Separate LiDAR-wavelength reflectivity lookup table (1550nm FMCW & 905nm ToF) decoupled
 *    from visual sRGB albedo color.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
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

/**
 * Physical LiDAR-wavelength reflectivity table decoupled from visual sRGB PBR albedo.
 * Values represent effective Lambertian/retro-reflective return coefficients at 1550 nm (FMCW)
 * and 905 nm (ToF), plus grazing-angle specular sensitivity.
 */
export interface LidarMaterialPhysics {
  materialClass: LidarMaterialClass;
  reflectivity1550nm: number;
  reflectivity905nm: number;
  /** Retro-reflective gain factor for road markings/signs (1.0 = Lambertian) */
  retroGain: number;
  /** Surface micro-roughness broadening return pulse [0..1] */
  surfaceDiffusion: number;
  /** Glass/wet-asphalt dropout probability at steep grazing angles */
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
    reflectivity905nm: 0.54, // Near-IR chlorophyll red-edge is stronger at 905nm than 1550nm!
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

/** Infer physical LiDAR material class from scene object metadata (decoupled from sRGB color!) */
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
  category: 'hdri' | 'texture_pbr' | 'model_glb';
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
    id: 'pbr_asphalt_02',
    name: 'Weathered Urban Asphalt PBR',
    category: 'texture_pbr',
    file: 'textures/asphalt_02_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [4, 4, 0],
  },
  {
    id: 'pbr_concrete_wall_008',
    name: 'Architectural Cast Concrete PBR',
    category: 'texture_pbr',
    file: 'textures/concrete_wall_008_diff_1k.jpg',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_008/concrete_wall_008_diff_1k.jpg',
    license: 'CC0-1.0',
    dimensionsM: [3, 3, 0],
  },
  {
    id: 'model_street_lamp_01',
    name: 'Urban Street Lamp Post (GLB)',
    category: 'model_glb',
    file: 'models/street_lamp_01_1k.glb',
    source: 'Poly Haven',
    url: 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/street_lamp_01/street_lamp_01_1k.glb',
    license: 'CC0-1.0',
    dimensionsM: [0.8, 0.8, 6.4],
  },
];

/**
 * Runtime AssetManager supporting local cached CC0 HDRI/GLB/Textures with safe offline fallback.
 * Never triggers unhandled 404 console errors when optional cache files are absent.
 */
export class AssetManager {
  private gltfLoader = new GLTFLoader();
  private rgbeLoader = new RGBELoader();
  private textureLoader = new THREE.TextureLoader();
  private glbCache = new Map<string, THREE.Group>();
  private textureCache = new Map<string, THREE.Texture>();
  private hdriCache = new Map<string, THREE.Texture>();

  async loadOptionalCachedGlb(relativeFile: string): Promise<THREE.Group | null> {
    if (this.glbCache.has(relativeFile)) {
      return this.glbCache.get(relativeFile)!.clone(true);
    }
    const url = `/assets/cache/${relativeFile}`;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) return null;
      const gltf = await this.gltfLoader.loadAsync(url);
      gltf.scene.rotation.x = Math.PI / 2; // Convert glTF Y-up to ROS Z-up
      this.glbCache.set(relativeFile, gltf.scene);
      return gltf.scene.clone(true);
    } catch {
      return null;
    }
  }

  async loadOptionalCachedHdri(relativeFile: string, renderer: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
    if (this.hdriCache.has(relativeFile)) {
      return this.hdriCache.get(relativeFile)!;
    }
    const url = `/assets/cache/${relativeFile}`;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) return null;
      const raw = await this.rgbeLoader.loadAsync(url);
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envTex = pmrem.fromEquirectangular(raw).texture;
      raw.dispose();
      pmrem.dispose();
      this.hdriCache.set(relativeFile, envTex);
      return envTex;
    } catch {
      return null;
    }
  }

  async loadOptionalCachedTexture(relativeFile: string, srgb = true): Promise<THREE.Texture | null> {
    if (this.textureCache.has(relativeFile)) {
      return this.textureCache.get(relativeFile)!;
    }
    const url = `/assets/cache/${relativeFile}`;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) return null;
      const tex = await this.textureLoader.loadAsync(url);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      this.textureCache.set(relativeFile, tex);
      return tex;
    } catch {
      return null;
    }
  }

  dispose(): void {
    this.textureCache.forEach((t) => t.dispose());
    this.hdriCache.forEach((t) => t.dispose());
    this.textureCache.clear();
    this.hdriCache.clear();
    this.glbCache.clear();
  }
}

export const globalAssetManager = new AssetManager();
