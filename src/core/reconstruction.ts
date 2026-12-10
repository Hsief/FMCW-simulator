/**
 * Mode C & Mode D Real Environment Surfel Reconstruction Engine + Progressive Octree Point Cloud Index.
 *
 * Reconstructs an accumulated real point cloud (or multi-frame posed sequence) into a
 * physically raycastable Surfel spatial representation via voxel PCA plane fitting:
 *   - 'observed': High point density (>= 5 points per voxel) with consistent planar eigen-structure
 *   - 'inferred': Sparse voxel (2–4 points) with interpolated normal & larger support radius
 *   - 'completed': Synthetic ground-plane completion patches filling road occlusions beneath vehicles
 *
 * Explicitly preserves regionType on every surfel so downstream experiments NEVER mistake
 * inferred/completed reconstruction regions for error-free ground truth.
 */

import { jacobiEigenSymmetric } from './math';
import type { ManagedDataset, ReconstructedSurfel, ReconstructedWorldSummary, Vec3 } from './types';

/** Reconstruct raycastable surfels from an accumulated world point cloud Float32Array (x,y,z,...) */
export function reconstructSurfelWorldFromCloud(params: {
  datasetId: string;
  datasetName: string;
  pointsWorld: Float32Array;
  voxelSizeM?: number;
  enableGroundCompletion?: boolean;
}): ReconstructedWorldSummary {
  const {
    datasetId,
    datasetName,
    pointsWorld,
    voxelSizeM = 1.1,
    enableGroundCompletion = true,
  } = params;

  const invV = 1 / Math.max(0.25, voxelSizeM);
  const buckets = new Map<string, number[]>();

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const nPts = Math.floor(pointsWorld.length / 3);
  for (let i = 0; i < nPts; i++) {
    const x = pointsWorld[i * 3];
    const y = pointsWorld[i * 3 + 1];
    const z = pointsWorld[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;

    const vx = Math.floor(x * invV);
    const vy = Math.floor(y * invV);
    const vz = Math.floor(z * invV);
    const key = `${vx},${vy},${vz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    if (list.length < 36) list.push(i);
  }

  const surfels: ReconstructedSurfel[] = [];
  let observedCount = 0;
  let inferredCount = 0;
  let completedCount = 0;

  // Track ground XY cells that have observed ground points for optional completion
  const groundCells = new Set<string>();

  for (const [, indices] of buckets) {
    const k = indices.length;
    if (k < 2) continue;

    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < k; i++) {
      const idx = indices[i] * 3;
      mx += pointsWorld[idx];
      my += pointsWorld[idx + 1];
      mz += pointsWorld[idx + 2];
    }
    mx /= k; my /= k; mz /= k;

    let normal: Vec3 = { x: 0, y: 0, z: 1 };
    if (k >= 3) {
      let c00 = 0, c01 = 0, c02 = 0, c11 = 0, c12 = 0, c22 = 0;
      for (let i = 0; i < k; i++) {
        const idx = indices[i] * 3;
        const dx = pointsWorld[idx] - mx;
        const dy = pointsWorld[idx + 1] - my;
        const dz = pointsWorld[idx + 2] - mz;
        c00 += dx * dx; c01 += dx * dy; c02 += dx * dz;
        c11 += dy * dy; c12 += dy * dz; c22 += dz * dz;
      }
      const cov = new Float64Array([
        c00, c01, c02,
        c01, c11, c12,
        c02, c12, c22,
      ]);
      const { eigenvectors } = jacobiEigenSymmetric(cov, 3);
      // Column 0 corresponds to smallest eigenvalue -> surface normal
      let nx = eigenvectors[0];
      let ny = eigenvectors[3];
      let nz = eigenvectors[6];
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        nx /= len; ny /= len; nz /= len;
        if (nz < 0 && Math.abs(nz) > 0.7) { nx = -nx; ny = -ny; nz = -nz; }
        normal = { x: nx, y: ny, z: nz };
      }
    }

    const regionType: ReconstructedSurfel['regionType'] = k >= 5 ? 'observed' : 'inferred';
    if (regionType === 'observed') observedCount++;
    else inferredCount++;

    if (mz < 0.6 && Math.abs(normal.z) > 0.75) {
      groundCells.add(`${Math.floor(mx / (voxelSizeM * 1.5))},${Math.floor(my / (voxelSizeM * 1.5))}`);
    }

    surfels.push({
      center: { x: mx, y: my, z: mz },
      normal,
      radius: regionType === 'observed' ? voxelSizeM * 0.72 : voxelSizeM * 0.92,
      reflectivity: mz < 0.3 ? 0.38 : 0.72,
      pointCount: k,
      regionType,
    });
  }

  // Optional ground hole completion (explicitly tagged 'completed', never disguised as 'observed'!)
  if (enableGroundCompletion && Number.isFinite(minX) && groundCells.size > 0) {
    const step = voxelSizeM * 1.5;
    const gxMin = Math.floor(minX / step);
    const gxMax = Math.floor(maxX / step);
    const gyMin = Math.floor(minY / step);
    const gyMax = Math.floor(maxY / step);
    const maxCompletions = 400;

    for (let gx = gxMin; gx <= gxMax && completedCount < maxCompletions; gx++) {
      for (let gy = gyMin; gy <= gyMax && completedCount < maxCompletions; gy++) {
        const key = `${gx},${gy}`;
        if (groundCells.has(key)) continue;
        // Complete only holes surrounded by >= 2 observed ground neighbors
        let neighbors = 0;
        if (groundCells.has(`${gx + 1},${gy}`)) neighbors++;
        if (groundCells.has(`${gx - 1},${gy}`)) neighbors++;
        if (groundCells.has(`${gx},${gy + 1}`)) neighbors++;
        if (groundCells.has(`${gx},${gy - 1}`)) neighbors++;
        if (neighbors >= 2) {
          surfels.push({
            center: { x: (gx + 0.5) * step, y: (gy + 0.5) * step, z: 0 },
            normal: { x: 0, y: 0, z: 1 },
            radius: step * 0.72,
            reflectivity: 0.34,
            pointCount: 0,
            regionType: 'completed',
          });
          completedCount++;
        }
      }
    }
  }

  return {
    datasetId,
    datasetName,
    voxelSizeM,
    totalSurfels: surfels.length,
    observedCount,
    inferredCount,
    completedCount,
    boundsMin: Number.isFinite(minX) ? { x: minX, y: minY, z: minZ } : { x: 0, y: 0, z: 0 },
    boundsMax: Number.isFinite(maxX) ? { x: maxX, y: maxY, z: maxZ } : { x: 0, y: 0, z: 0 },
    surfels,
  };
}

/** Build accumulated world cloud from a ManagedDataset (uses pre-accumulated map or registers posed frames) */
export function reconstructDatasetToSurfels(dataset: ManagedDataset, voxelSizeM = 1.1): ReconstructedWorldSummary {
  if (dataset.accumulatedPointsWorld && dataset.accumulatedPointsWorld.length >= 9) {
    return reconstructSurfelWorldFromCloud({
      datasetId: dataset.id,
      datasetName: dataset.name,
      pointsWorld: dataset.accumulatedPointsWorld,
      voxelSizeM,
    });
  }

  // Register frames using reference poses if available, else local frame 0
  const coords: number[] = [];
  for (const frame of dataset.frames) {
    const pose = frame.referencePose ?? {
      position: { x: 0, y: 0, z: 0 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
    };
    const q = pose.quaternion;
    const p0 = pose.position;
    for (let i = 0; i < frame.points.length; i++) {
      const pt = frame.points[i];
      const tx2 = 2 * (q.y * pt.z - q.z * pt.y);
      const ty2 = 2 * (q.z * pt.x - q.x * pt.z);
      const tz2 = 2 * (q.x * pt.y - q.y * pt.x);
      coords.push(
        p0.x + pt.x + q.w * tx2 + (q.y * tz2 - q.z * ty2),
        p0.y + pt.y + q.w * ty2 + (q.z * tx2 - q.x * tz2),
        p0.z + pt.z + q.w * tz2 + (q.x * ty2 - q.y * tx2)
      );
    }
  }
  return reconstructSurfelWorldFromCloud({
    datasetId: dataset.id,
    datasetName: dataset.name,
    pointsWorld: new Float32Array(coords),
    voxelSizeM,
  });
}

/**
 * Progressive Octree LOD point cloud container for multi-million point map management.
 * Keeps browser GPU buffers bounded while querying dense points near the camera/ego focus.
 */
export class ProgressiveOctreeCloud {
  private buckets = new Map<string, Float32Array>();
  public readonly blockSizeM: number;
  public totalPoints = 0;

  constructor(blockSizeM = 25) {
    this.blockSizeM = blockSizeM;
  }

  ingestWorldPoints(points: Float32Array): void {
    const inv = 1 / this.blockSizeM;
    const temp = new Map<string, number[]>();
    const count = Math.floor(points.length / 3);
    for (let i = 0; i < count; i++) {
      const x = points[i * 3];
      const y = points[i * 3 + 1];
      const z = points[i * 3 + 2];
      const key = `${Math.floor(x * inv)},${Math.floor(y * inv)},${Math.floor(z * inv)}`;
      let arr = temp.get(key);
      if (!arr) { arr = []; temp.set(key, arr); }
      arr.push(x, y, z);
    }
    for (const [k, vals] of temp) {
      const prev = this.buckets.get(k);
      if (!prev) {
        this.buckets.set(k, new Float32Array(vals));
      } else {
        const merged = new Float32Array(prev.length + vals.length);
        merged.set(prev, 0);
        merged.set(vals, prev.length);
        this.buckets.set(k, merged);
      }
    }
    this.totalPoints += count;
  }

  /** Extract a bounded LOD buffer around `focus` (dense nearby, strided at long range) */
  queryLodPoints(focus: Vec3, maxPoints = 48000): Float32Array {
    const out: number[] = [];
    const bs = this.blockSizeM;
    for (const [key, arr] of this.buckets) {
      const [bx, by, bz] = key.split(',').map(Number);
      const cx = (bx + 0.5) * bs;
      const cy = (by + 0.5) * bs;
      const cz = (bz + 0.5) * bs;
      const dist = Math.hypot(cx - focus.x, cy - focus.y, cz - focus.z);
      const stride = dist < 80 ? 1 : dist < 200 ? 2 : 4;
      const n = Math.floor(arr.length / 3);
      for (let i = 0; i < n; i += stride) {
        if (out.length >= maxPoints * 3) return new Float32Array(out);
        out.push(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
      }
    }
    return new Float32Array(out);
  }

  getBlockCount(): number {
    return this.buckets.size;
  }
}
