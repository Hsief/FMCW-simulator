/**
 * Triangle-Mesh BVH Accelerator powered by `three-mesh-bvh`.
 *
 * Guarantees that FMCW LiDAR rays intersect exact 3D triangle surfaces (vehicle hoods/cabins/wheels,
 * building pilasters/cornices/podiums, overpass bridge ramps/decks/piers, hollow tunnel walls/ribs,
 * and imported GLTF/GLB/OBJ meshes) rather than defaulting to a single outer bounding box!
 *
 * Works identically in Node.js headless unit tests and in the Browser.
 */

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  buildBuildingTriMesh,
  buildVehicleTriMesh,
  extractTriMeshFromObject3D,
} from './pbrAssets';
import type { AssetPresetId, TriMeshData, Vec3 } from './types';

export interface CachedMeshBvhEntry {
  key: string;
  geometry: THREE.BufferGeometry;
  bvh: MeshBVH;
  reflectivity: number;
  triangleCount: number;
  boundsMin: Vec3;
  boundsMax: Vec3;
}

const _ray = new THREE.Ray();
const _hitNormal = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

class MeshBvhRegistryImpl {
  private cache = new Map<string, CachedMeshBvhEntry>();

  /** Build or retrieve a MeshBVH from explicit TriMeshData */
  getOrBuildFromTriMesh(key: string, mesh: TriMeshData): CachedMeshBvhEntry {
    const existing = this.cache.get(key);
    if (existing) return existing;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(mesh.vertices, 3));
    geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geo.computeBoundingBox();

    const bvh = new MeshBVH(geo);
    const bb = geo.boundingBox ?? new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));

    const entry: CachedMeshBvhEntry = {
      key,
      geometry: geo,
      bvh,
      reflectivity: mesh.reflectivity,
      triangleCount: Math.floor(mesh.indices.length / 3),
      boundsMin: { x: bb.min.x, y: bb.min.y, z: bb.min.z },
      boundsMax: { x: bb.max.x, y: bb.max.y, z: bb.max.z },
    };
    this.cache.set(key, entry);
    return entry;
  }

  /** Register an imported GLTF / GLB / OBJ Object3D so LiDAR rays scan its exact triangles */
  registerImportedObject3D(assetId: string, root: THREE.Object3D, reflectivity = 0.78): {
    triMesh: TriMeshData;
    bvhEntry: CachedMeshBvhEntry;
  } {
    const triMesh = extractTriMeshFromObject3D(root, reflectivity, `imported_${assetId}`);
    const bvhEntry = this.getOrBuildFromTriMesh(`imported_${assetId}`, triMesh);
    return { triMesh, bvhEntry };
  }

  /** Retrieve or procedurally build MeshBVH for high-detail buildings and vehicles */
  getForPreset(preset: AssetPresetId, dims: Vec3): CachedMeshBvhEntry | null {
    const qx = Math.round(dims.x * 10);
    const qy = Math.round(dims.y * 10);
    const qz = Math.round(dims.z * 10);
    const key = `preset_${preset}_${qx}_${qy}_${qz}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    if (preset === 'sedan' || preset === 'suv' || preset === 'truck' || preset === 'ego_av') {
      const mesh = buildVehicleTriMesh(preset, dims);
      return this.getOrBuildFromTriMesh(key, mesh);
    }
    if (
      preset === 'glass_skyscraper' ||
      preset === 'office_tower' ||
      preset === 'residential_brick' ||
      preset === 'industrial_hall'
    ) {
      const mesh = buildBuildingTriMesh(dims, preset);
      return this.getOrBuildFromTriMesh(key, mesh);
    }
    return null;
  }

  getByKey(key: string): CachedMeshBvhEntry | undefined {
    return this.cache.get(key);
  }

  getStats(): { cachedMeshes: number; totalTriangles: number } {
    let totalTriangles = 0;
    for (const e of this.cache.values()) totalTriangles += e.triangleCount;
    return { cachedMeshes: this.cache.size, totalTriangles };
  }
}

export const MeshBvhRegistry = new MeshBvhRegistryImpl();

/**
 * Exact triangle-surface raycast in object-local coordinates using `three-mesh-bvh`.
 * Returns exact hit distance `t` and unit triangle face normal oriented against incoming ray.
 */
export function raycastMeshBvhFirst(
  entry: CachedMeshBvhEntry,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minT: number,
  maxT: number
): { t: number; nx: number; ny: number; nz: number; reflectivity: number } | null {
  _ray.origin.set(ox, oy, oz);
  _ray.direction.set(dx, dy, dz);

  const hit = entry.bvh.raycastFirst(_ray, THREE.DoubleSide, minT, maxT);
  if (!hit || hit.distance < minT || hit.distance > maxT) return null;

  // Compute exact unit triangle face normal from geometry attributes
  const pos = entry.geometry.attributes.position;
  const idx = entry.geometry.index;
  const fIdx = hit.faceIndex ?? 0;

  let i0: number, i1: number, i2: number;
  if (idx) {
    i0 = idx.getX(fIdx * 3);
    i1 = idx.getX(fIdx * 3 + 1);
    i2 = idx.getX(fIdx * 3 + 2);
  } else {
    i0 = fIdx * 3;
    i1 = fIdx * 3 + 1;
    i2 = fIdx * 3 + 2;
  }

  _vA.fromBufferAttribute(pos, i0);
  _vB.fromBufferAttribute(pos, i1);
  _vC.fromBufferAttribute(pos, i2);
  _e1.subVectors(_vB, _vA);
  _e2.subVectors(_vC, _vA);
  _hitNormal.crossVectors(_e1, _e2);
  const len = _hitNormal.length();
  if (len > 1e-8) {
    _hitNormal.multiplyScalar(1 / len);
  } else {
    _hitNormal.set(0, 0, 1);
  }

  // Orient normal to face the incoming LiDAR beam
  if (_hitNormal.x * dx + _hitNormal.y * dy + _hitNormal.z * dz > 0) {
    _hitNormal.negate();
  }

  return {
    t: hit.distance,
    nx: _hitNormal.x,
    ny: _hitNormal.y,
    nz: _hitNormal.z,
    reflectivity: entry.reflectivity,
  };
}
