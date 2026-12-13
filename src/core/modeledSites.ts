import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BISTRO_ASSET_ID, loadBistroAsset } from './bistroAsset';
import { MeshBvhRegistry } from './meshBvh';
import { isXLSite, XL_SITES } from './xlSites';
import { HILL_SITES, hillRoute, isHillSite, type HillId } from './hillSites';
import { createHillMesh } from './hillMesh';
import { createHillScenery } from './hillScenery';
import { createDistrict } from './xlDistrict';
import { T04, createGalleryT04 } from './galleryT04';
import type { SceneObject, ScenePresetId } from './types';

// Files in the scene pack are metric Z-up GLBs. Their aisle coincides with
// the X axis. Bistro has a separate Y-up transform and source attribution.
export const SITE_MODELS = {
  garage_p02: {
    file: 'P02_Garage.glb', name: 'P02 · 地下停车场', indoor: true, halfRoute: 17,
    width: 48.4, length: 18, triangles: 48130, color: '#427d7b',
  },
  warehouse_w01: {
    file: 'W01_Logistics.glb', name: 'W01 · 物流仓库', indoor: true, halfRoute: 17,
    width: 48, length: 26, triangles: 162977, color: '#b77841',
  },
  freight_c03: {
    file: 'C03_Freight.glb', name: 'C03 · 集装箱货场', indoor: false, halfRoute: 20,
    width: 58, length: 36, triangles: 63912, color: '#966052',
  },
} as const satisfies Partial<Record<ScenePresetId, object>>;

// Keep GLB-specific import validation separate from generated metric geometry.
export const AISLE_SITES = { ...SITE_MODELS, gallery_t04: T04, ...XL_SITES } as const;
type SiteId = keyof typeof AISLE_SITES;
type LoadedSite = { root: THREE.Object3D; object: SceneObject };

export function isPackagedSite(id: ScenePresetId): id is SiteId {
  return Object.hasOwn(AISLE_SITES, id);
}

export function isModeledSite(id: ScenePresetId): id is SiteId | HillId | 'bistro_exterior' {
  return id === 'bistro_exterior' || isPackagedSite(id) || isHillSite(id);
}

export function isIndoorSite(id?: ScenePresetId | null): boolean {
  return !!id && isPackagedSite(id) && AISLE_SITES[id].indoor;
}

export function builtInAssetId(id: ScenePresetId): string | undefined {
  if (id === 'bistro_exterior') return BISTRO_ASSET_ID;
  return isPackagedSite(id) || isHillSite(id) ? `${id}_web_v1` : undefined;
}

/** Use the same indexed geometry for Rapier and the LiDAR BVH. A wrong or
 * partial file must fail visibly, never fall back to a different experiment. */
export function registerSiteModel(id: SiteId | HillId, model: THREE.Object3D): LoadedSite {
  const site = isHillSite(id) ? HILL_SITES[id] : AISLE_SITES[id];
  const assetId = builtInAssetId(id)!;
  const root = new THREE.Group();
  root.name = assetId;
  root.add(model);

  let triangles = 0;
  model.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    triangles += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3;
  });
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const d = bounds.getSize(new THREE.Vector3());
  const mismatch = isHillSite(id)
    ? triangles !== (id === 'alpine_pass' ? 337008 : 292824) || d.z < 80
      || !model.getObjectByName('hill-road') || !model.getObjectByName('hill-terrain')
      || hillRoute(id).some(p => !bounds.containsPoint(new THREE.Vector3(p.x,p.y,p.z)))
    : triangles !== AISLE_SITES[id].triangles
      || Math.abs(d.x - AISLE_SITES[id].width) > 1 || Math.abs(d.y - AISLE_SITES[id].length) > 1
      || Math.abs(bounds.min.z) > 0.5 || bounds.max.z < 4;
  if (mismatch || !d.toArray().every(Number.isFinite)) {
    throw new Error(`${site.name} 模型尺寸或网格不匹配 (${d.toArray().join(' × ')} m, ${triangles} triangles)`);
  }

  // Display-only aisle lighting. The supplied GLBs contain emissive fixtures,
  // but Blender's preview lights are intentionally excluded from the files.
  if (isIndoorSite(id) && !isXLSite(id)) {
    const garage = id === 'garage_p02';
    for (const x of [-18, -6, 6, 18]) {
      const light = new THREE.PointLight(garage ? 0xe0f2ff : 0xffefdc, garage ? 22 : 95, garage ? 11 : 17);
      light.position.set(x, 0, garage ? 3.1 : 7.5);
      root.add(light);
    }
  }

  // Uniform synthetic return coefficient, independent of RGB and lights.
  const reflectivity = 0.56;
  const { triMesh } = MeshBvhRegistry.registerImportedObject3D(assetId, root, reflectivity);
  const object: SceneObject = {
    id: assetId, name: site.name, kind: 'custom_mesh', layer: 'structures',
    importedAssetId: assetId, triMeshData: triMesh, colliders: [],
    dimensions: { x: d.x, y: d.y, z: d.z }, color: site.color, reflectivity,
    isDynamic: false, motionPattern: 'static',
    position: { x: 0, y: 0, z: 0 }, rotationEuler: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 },
  };
  return { root, object };
}

const pending = new Map<SiteId | HillId, Promise<LoadedSite>>();

export async function loadModeledSite(id: ScenePresetId, onProgress?: (label: string) => void): Promise<LoadedSite> {
  if (id === 'bistro_exterior') return loadBistroAsset(onProgress);
  if (!isPackagedSite(id) && !isHillSite(id)) throw new Error(`No authored mesh for ${id}`);
  const cached = pending.get(id);
  if (cached) return cached;
  const request = (async () => {
    if (isHillSite(id)) {
      onProgress?.(HILL_SITES[id].name + ' · 铺设带坡度的曲面道路');
      if (typeof window !== 'undefined') await new Promise(resolve => setTimeout(resolve, 30));
      const surface = createHillMesh(id);
      surface.add(createHillScenery(id));
      onProgress?.('建立扫描索引与碰撞网格');
      if (typeof window !== 'undefined') await new Promise(resolve => setTimeout(resolve, 30));
      return registerSiteModel(id, surface);
    }
    if (isXLSite(id)) {
      onProgress?.(XL_SITES[id].name + ' · 构建路网、扫描与碰撞网格');
      if (typeof window !== 'undefined') await new Promise(resolve => setTimeout(resolve, 20));
      return registerSiteModel(id, createDistrict(id));
    }
    if (id === 'gallery_t04') {
      onProgress?.('T04 · 构建廊道、架空线与测距网格');
      return registerSiteModel(id, createGalleryT04());
    }
    const site = SITE_MODELS[id];
    const manager = new THREE.LoadingManager();
    const missing: string[] = [];
    manager.onError = url => missing.push(url);
    onProgress?.(`${site.name} · 载入模型与材质`);
    const url = `${import.meta.env.BASE_URL}assets/sites/${site.file}`;
    const gltf = await new GLTFLoader(manager).loadAsync(url);
    if (missing.length) throw new Error(`${site.name} 资源缺失 · ${missing[0]}`);
    onProgress?.(`${site.name} · 构建测距与碰撞网格`);
    return registerSiteModel(id, gltf.scene);
  })();
  pending.set(id, request);
  try {
    return await request;
  } catch (error) {
    pending.delete(id);
    throw error;
  }
}
