/**
 * Spatial Voxel Hashing, Local PCA Normal Estimation, Doppler IRLS Ego-Velocity Solver,
 * Motion Deskewing, and 6x6 Information Matrix Observability Analysis.
 * Strictly operates on noisy sensor measurements only.
 */

import {
  cauchyWeight,
  huberWeight,
  jacobiEigenSymmetric,
  quatFromRotVec,
  quatRotateVec,
  solveLinearSystem,
  vecAdd,
  vecDot,
  vecNorm,
  vecScale,
} from '../math';
import type { LidarPoint, SlamAlgorithmParams, Vec3 } from '../types';

export interface IndexedPoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hasNormal: boolean;
}

/** Fast 3D Voxel Hash Grid for O(1) nearest-neighbor search and voxel downsampling */
export class VoxelHashGrid {
  private invVoxel: number;
  // Numeric keys on each axis avoid allocating 27 strings per query. There
  // is no coordinate packing or truncation, including on long routes.
  private buckets = new Map<number, Map<number, Map<number, number[]>>>();
  public points: IndexedPoint[] = [];

  constructor(voxelSize: number) {
    this.invVoxel = 1 / Math.max(0.15, voxelSize);
  }

  private coord(v: number): number {
    return Math.floor(v * this.invVoxel);
  }

  addPoint(pt: IndexedPoint): void {
    const idx = this.points.length;
    this.points.push(pt);
    const ix = this.coord(pt.x), iy = this.coord(pt.y), iz = this.coord(pt.z);
    let plane = this.buckets.get(ix);
    if (!plane) this.buckets.set(ix, plane = new Map());
    let column = plane.get(iy);
    if (!column) plane.set(iy, column = new Map());
    let arr = column.get(iz);
    if (!arr) column.set(iz, arr = []);
    if (arr.length < 16) {
      arr.push(idx);
    }
  }

  /** Build grid from a set of 3D points with optional voxel downsampling */
  static fromPoints(pts: Vec3[], voxelSize: number, maxPoints = 2500): VoxelHashGrid {
    const grid = new VoxelHashGrid(voxelSize);
    const seen = new Set<string>();
    const invDs = 1 / Math.max(0.12, voxelSize * 0.45);
    const stride = pts.length > maxPoints ? Math.ceil(pts.length / maxPoints) : 1;

    for (let i = 0; i < pts.length; i += stride) {
      const p = pts[i];
      const kx = Math.floor(p.x * invDs);
      const ky = Math.floor(p.y * invDs);
      const kz = Math.floor(p.z * invDs);
      const dsKey = `${kx},${ky},${kz}`;
      if (seen.has(dsKey)) continue;
      seen.add(dsKey);
      grid.addPoint({ x: p.x, y: p.y, z: p.z, nx: 0, ny: 0, nz: 1, hasNormal: false });
    }
    return grid;
  }

  /** Nearest neighbor within maxDist by checking 3x3x3 adjacent voxel cells */
  findNearest(x: number, y: number, z: number, maxDist: number): { point: IndexedPoint; distSq: number } | null {
    const ix = this.coord(x);
    const iy = this.coord(y);
    const iz = this.coord(z);
    let bestDistSq = maxDist * maxDist;
    let bestPt: IndexedPoint | null = null;

    for (let dx = -1; dx <= 1; dx++) {
      const plane = this.buckets.get(ix + dx);
      if (!plane) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const column = plane.get(iy + dy);
        if (!column) continue;
        for (let dz = -1; dz <= 1; dz++) {
          const arr = column.get(iz + dz);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const p = this.points[arr[i]];
            const ex = p.x - x;
            const ey = p.y - y;
            const ez = p.z - z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              bestPt = p;
            }
          }
        }
      }
    }
    return bestPt ? { point: bestPt, distSq: bestDistSq } : null;
  }

  /** Compute local surface normals via 3x3 covariance PCA on neighborhood points */
  computeNormalsPCA(sensorOrigin: Vec3, radius: number): void {
    const r2 = radius * radius;
    const cov = new Float64Array(9);
    const neighbors: IndexedPoint[] = [];

    for (let idx = 0; idx < this.points.length; idx++) {
      const p = this.points[idx];
      const ix = this.coord(p.x);
      const iy = this.coord(p.y);
      const iz = this.coord(p.z);

      neighbors.length = 0;
      for (let dx = -1; dx <= 1; dx++) {
        const plane = this.buckets.get(ix + dx);
        if (!plane) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const column = plane.get(iy + dy);
          if (!column) continue;
          for (let dz = -1; dz <= 1; dz++) {
            const arr = column.get(iz + dz);
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const q = this.points[arr[k]];
              const ex = q.x - p.x;
              const ey = q.y - p.y;
              const ez = q.z - p.z;
              if (ex * ex + ey * ey + ez * ez <= r2) {
                neighbors.push(q);
                if (neighbors.length >= 14) break;
              }
            }
            if (neighbors.length >= 14) break;
          }
          if (neighbors.length >= 14) break;
        }
        if (neighbors.length >= 14) break;
      }

      if (neighbors.length < 4) {
        p.hasNormal = false;
        continue;
      }

      let mx = 0, my = 0, mz = 0;
      for (let i = 0; i < neighbors.length; i++) {
        mx += neighbors[i].x;
        my += neighbors[i].y;
        mz += neighbors[i].z;
      }
      const invN = 1 / neighbors.length;
      mx *= invN;
      my *= invN;
      mz *= invN;

      cov.fill(0);
      for (let i = 0; i < neighbors.length; i++) {
        const dx = neighbors[i].x - mx;
        const dy = neighbors[i].y - my;
        const dz = neighbors[i].z - mz;
        cov[0] += dx * dx;
        cov[1] += dx * dy;
        cov[2] += dx * dz;
        cov[4] += dy * dy;
        cov[5] += dy * dz;
        cov[8] += dz * dz;
      }
      cov[3] = cov[1];
      cov[6] = cov[2];
      cov[7] = cov[5];

      const { eigenvalues, eigenvectors } = jacobiEigenSymmetric(cov, 3, 25);
      // Planarity check: smallest eigenvalue should be significantly smaller than middle eigenvalue
      const l0 = Math.max(0, eigenvalues[0]);
      const l1 = Math.max(1e-9, eigenvalues[1]);
      const l2 = Math.max(1e-9, eigenvalues[2]);
      if (l0 / l2 > 0.25 || l1 < 1e-4) {
        p.hasNormal = false;
        continue;
      }

      // Column 0 of eigenvectors is normal corresponding to smallest eigenvalue
      let nx = eigenvectors[0];
      let ny = eigenvectors[3];
      let nz = eigenvectors[6];
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen < 1e-6) {
        p.hasNormal = false;
        continue;
      }
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Orient normal consistently toward sensor origin
      const vx = sensorOrigin.x - p.x;
      const vy = sensorOrigin.y - p.y;
      const vz = sensorOrigin.z - p.z;
      if (nx * vx + ny * vy + nz * vz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      p.nx = nx;
      p.ny = ny;
      p.nz = nz;
      p.hasNormal = true;
    }
  }
}

export interface DopplerVelocityEstimate {
  velocityBody: Vec3;
  residuals: Float32Array;
  dynamicMask: Uint8Array;
  inlierCount: number;
  dynamicRejectedCount: number;
  meanInlierResidual: number;
  infoMatrix3x3: Float64Array;
  iterations: number;
  converged: boolean;
}

/**
 * Robust IRLS (Cauchy + Huber) Doppler Ego-Velocity Estimation.
 * Solves u_i^T * v_s = -v_{d,i} in body frame strictly from measured (x, y, z, doppler).
 * Automatically rejects moving targets (cars, pedestrians, drones) & Doppler outliers!
 */
export function estimateDopplerEgoVelocity(
  scan: LidarPoint[],
  params: SlamAlgorithmParams,
  initialGuess?: Vec3
): DopplerVelocityEstimate {
  const n = scan.length;
  const residuals = new Float32Array(n);
  const dynamicMask = new Uint8Array(n);

  // Auxiliary ToF returns provide geometry only. Their zero-valued placeholder
  // must not act as a velocity measurement. Keep arrays indexed by raw point.
  if (scan.some((p) => p.sensorId === 'tof_aux')) {
    const result = estimateDopplerEgoVelocity(scan.filter((p) => p.sensorId !== 'tof_aux'), params, initialGuess);
    for (let i = 0, j = 0; i < n; i++) {
      if (scan[i].sensorId === 'tof_aux') continue;
      residuals[i] = result.residuals[j];
      dynamicMask[i] = result.dynamicMask[j++];
    }
    return { ...result, residuals, dynamicMask };
  }

  if (n < 6) {
    return {
      velocityBody: initialGuess ? { ...initialGuess } : { x: 0, y: 0, z: 0 },
      residuals,
      dynamicMask,
      inlierCount: 0,
      dynamicRejectedCount: 0,
      meanInlierResidual: 0,
      infoMatrix3x3: new Float64Array(9),
      iterations: 0,
      converged: false,
    };
  }

  // Precompute unit ray directions u_i in sensor frame
  const ux = new Float64Array(n);
  const uy = new Float64Array(n);
  const uz = new Float64Array(n);
  const vd = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = scan[i];
    const r = Math.max(1e-6, Math.hypot(p.x, p.y, p.z));
    ux[i] = p.x / r;
    uy[i] = p.y / r;
    uz[i] = p.z / r;
    vd[i] = p.doppler;
  }

  let vx = initialGuess ? initialGuess.x : 0;
  let vy = initialGuess ? initialGuess.y : 0;
  let vz = initialGuess ? initialGuess.z : 0;

  const A = new Float64Array(9);
  const b = new Float64Array(3);
  const cauchyScale = Math.max(0.08, params.huberDeltaDoppler);
  let iters = 0;
  let converged = false;

  // Iteratively Reweighted Least Squares (first 2 iterations broad Huber, then tight Cauchy)
  for (let iter = 0; iter < 12; iter++) {
    iters = iter + 1;
    A.fill(0);
    b.fill(0);

    for (let i = 0; i < n; i++) {
      // Static model: u_i^T * v_s + v_d = 0
      const res = ux[i] * vx + uy[i] * vy + uz[i] * vz + vd[i];
      let w = 1.0;
      if (iter === 0 && !initialGuess) {
        w = 1.0;
      } else if (iter < 3) {
        w = huberWeight(res, cauchyScale * 2.5);
      } else {
        w = cauchyWeight(res, cauchyScale);
      }

      const wux = w * ux[i];
      const wuy = w * uy[i];
      const wuz = w * uz[i];

      A[0] += wux * ux[i];
      A[1] += wux * uy[i];
      A[2] += wux * uz[i];
      A[4] += wuy * uy[i];
      A[5] += wuy * uz[i];
      A[8] += wuz * uz[i];

      const rhsVal = -vd[i];
      b[0] += wux * rhsVal;
      b[1] += wuy * rhsVal;
      b[2] += wuz * rhsVal;
    }

    A[3] = A[1];
    A[6] = A[2];
    A[7] = A[5];
    // Mild Tikhonov regularization for vertical Z if FOV is narrow
    A[0] += 1e-4;
    A[4] += 1e-4;
    A[8] += 1e-3;

    const sol = solveLinearSystem(A, b, 3);
    if (!sol) break;

    const dv = Math.hypot(sol[0] - vx, sol[1] - vy, sol[2] - vz);
    vx = sol[0];
    vy = sol[1];
    vz = sol[2];
    if (iter >= 3 && dv < 1e-4) {
      converged = true;
      break;
    }
  }

  // Classify dynamic points using physical Doppler residual threshold
  const dynThresh = Math.max(0.15, params.dynamicThreshold);
  let inlierCount = 0;
  let dynamicRejectedCount = 0;
  let sumInlierRes = 0;

  for (let i = 0; i < n; i++) {
    const absRes = Math.abs(ux[i] * vx + uy[i] * vy + uz[i] * vz + vd[i]);
    residuals[i] = absRes;
    if (absRes > dynThresh) {
      dynamicMask[i] = 1;
      dynamicRejectedCount++;
    } else {
      dynamicMask[i] = 0;
      inlierCount++;
      sumInlierRes += absRes;
    }
  }

  return {
    velocityBody: { x: vx, y: vy, z: vz },
    residuals,
    dynamicMask,
    inlierCount,
    dynamicRejectedCount,
    meanInlierResidual: inlierCount > 0 ? sumInlierRes / inlierCount : 0,
    infoMatrix3x3: A,
    iterations: iters,
    converged,
  };
}

/**
 * Motion distortion deskewing: transforms each point captured at t_0 + timeOffset
 * back into the frame-start coordinate frame using constant-twist motion (vBody, omegaBody).
 */
export function deskewScanPoints(
  scan: LidarPoint[],
  vBody: Vec3,
  omegaBody: Vec3,
  enabled: boolean
): Vec3[] {
  const out: Vec3[] = new Array(scan.length);
  if (!enabled) {
    for (let i = 0; i < scan.length; i++) {
      out[i] = { x: scan[i].x, y: scan[i].y, z: scan[i].z };
    }
    return out;
  }

  for (let i = 0; i < scan.length; i++) {
    const p = scan[i];
    const dt = p.timeOffset;
    if (Math.abs(dt) < 1e-6) {
      out[i] = { x: p.x, y: p.y, z: p.z };
      continue;
    }
    const dq = quatFromRotVec(vecScale(omegaBody, dt));
    const rotated = quatRotateVec(dq, { x: p.x, y: p.y, z: p.z });
    out[i] = vecAdd(rotated, vecScale(vBody, dt));
  }
  return out;
}

/**
 * Exact 6x6 Information Matrix observability & degeneracy analysis.
 * Eigenvalues are sorted ascending: lambda_0 (weakest direction) ... lambda_5 (strongest direction).
 */
export function analyzeInformationMatrix6x6(H: Float64Array): {
  eigenvalues: [number, number, number, number, number, number];
  minEigenvalue: number;
  conditionNumber: number;
  degeneracyRatio: number;
  isDegenerate: boolean;
} {
  // Symmetrize H
  const sym = new Float64Array(36);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      sym[i * 6 + j] = 0.5 * (H[i * 6 + j] + H[j * 6 + i]);
    }
  }
  const { eigenvalues } = jacobiEigenSymmetric(sym, 6, 45);
  const clamped: [number, number, number, number, number, number] = [
    Math.max(0, eigenvalues[0]),
    Math.max(0, eigenvalues[1]),
    Math.max(0, eigenvalues[2]),
    Math.max(0, eigenvalues[3]),
    Math.max(0, eigenvalues[4]),
    Math.max(0, eigenvalues[5]),
  ];
  const minEig = clamped[0];
  const maxEig = Math.max(1e-6, clamped[5]);
  const cond = maxEig / Math.max(1e-4, minEig);
  const ratio = minEig / maxEig;
  // Geometric degeneracy flag: either minimum eigenvalue collapses or extreme ill-conditioning
  const isDegenerate = minEig < 18.0 || ratio < 0.0025;
  return {
    eigenvalues: clamped,
    minEigenvalue: minEig,
    conditionNumber: Math.min(1e6, cond),
    degeneracyRatio: ratio,
    isDegenerate,
  };
}

/** Subsample scan points uniformly for fast interactive/batch registration while preserving geometric diversity */
export function subsampleIndices(count: number, maxSamples: number, dynamicMask?: Uint8Array): number[] {
  const valid: number[] = [];
  for (let i = 0; i < count; i++) {
    if (dynamicMask && dynamicMask[i] === 1) continue;
    valid.push(i);
  }
  if (valid.length <= maxSamples) return valid;
  const out: number[] = [];
  const step = valid.length / maxSamples;
  for (let k = 0; k < maxSamples; k++) {
    out.push(valid[Math.floor(k * step)]);
  }
  return out;
}

/** Helper to compute quick Point-to-Plane registration between two clouds (used by Loop Closure verification) */
export function alignScanToGridP2Pl(
  sourceLocalPts: Vec3[],
  targetGrid: VoxelHashGrid,
  initialPose: { position: Vec3; quaternion: { x: number; y: number; z: number; w: number } },
  maxIterations: number,
  maxDist: number,
  huberDelta: number
): {
  pose: { position: Vec3; quaternion: { x: number; y: number; z: number; w: number } };
  inlierCount: number;
  fitnessError: number;
  H: Float64Array;
  iterations: number;
  converged: boolean;
} {
  let pos = { ...initialPose.position };
  let quat = { ...initialPose.quaternion };
  const H = new Float64Array(36);
  const g = new Float64Array(6);
  let lastInliers = 0;
  let lastError = 999;
  let iters = 0;
  let converged = false;

  for (let iter = 0; iter < maxIterations; iter++) {
    iters = iter + 1;
    H.fill(0);
    g.fill(0);
    let inliers = 0;
    let errSum = 0;

    for (let i = 0; i < sourceLocalPts.length; i++) {
      const pLocal = sourceLocalPts[i];
      const pw = vecAdd(pos, quatRotateVec(quat, pLocal));
      const nn = targetGrid.findNearest(pw.x, pw.y, pw.z, maxDist);
      if (!nn || !nn.point.hasNormal) continue;
      const q = nn.point;

      const ex = pw.x - q.x;
      const ey = pw.y - q.y;
      const ez = pw.z - q.z;
      const res = ex * q.nx + ey * q.ny + ez * q.nz;
      const w = huberWeight(res, huberDelta);

      // Left-perturbation SE(3): pw' = (I + [dphi]_x) pw + dt
      // d(res)/d(dphi) = n^T (-[pw]_x) = (pw x n)^T
      // d(res)/d(dt) = n^T
      const rx = pw.x - pos.x;
      const ry = pw.y - pos.y;
      const rz = pw.z - pos.z;
      const j0 = ry * q.nz - rz * q.ny;
      const j1 = rz * q.nx - rx * q.nz;
      const j2 = rx * q.ny - ry * q.nx;
      const j3 = q.nx;
      const j4 = q.ny;
      const j5 = q.nz;
      const J = [j0, j1, j2, j3, j4, j5];

      for (let r = 0; r < 6; r++) {
        const wJr = w * J[r];
        g[r] -= wJr * res;
        for (let c = r; c < 6; c++) {
          H[r * 6 + c] += wJr * J[c];
        }
      }
      inliers++;
      errSum += Math.abs(res);
    }

    lastInliers = inliers;
    lastError = inliers > 0 ? errSum / inliers : 999;
    if (inliers < 10) break;

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < r; c++) {
        H[r * 6 + c] = H[c * 6 + r];
      }
    }

    // Damped Gauss-Newton (Levenberg-Marquardt damping for numerical stability)
    const Hdamped = new Float64Array(H);
    for (let d = 0; d < 6; d++) {
      Hdamped[d * 6 + d] += d < 3 ? 0.5 : 0.05;
    }

    const dx = solveLinearSystem(Hdamped, g, 6);
    if (!dx) break;

    const dPhi = { x: dx[0], y: dx[1], z: dx[2] };
    const dTrans = { x: dx[3], y: dx[4], z: dx[5] };
    const dq = quatFromRotVec(dPhi);
    // Apply world-frame rotation perturbation around current position: q_new = dq * q
    const qNew = {
      x: dq.w * quat.x + dq.x * quat.w + dq.y * quat.z - dq.z * quat.y,
      y: dq.w * quat.y - dq.x * quat.z + dq.y * quat.w + dq.z * quat.x,
      z: dq.w * quat.z + dq.x * quat.y - dq.y * quat.x + dq.z * quat.w,
      w: dq.w * quat.w - dq.x * quat.x - dq.y * quat.y - dq.z * quat.z,
    };
    const qn = Math.hypot(qNew.x, qNew.y, qNew.z, qNew.w);
    quat = { x: qNew.x / qn, y: qNew.y / qn, z: qNew.z / qn, w: qNew.w / qn };
    pos = vecAdd(pos, dTrans);

    if (vecNorm(dTrans) < 1e-4 && vecNorm(dPhi) < 1e-4) {
      converged = true;
      break;
    }
  }

  return {
    pose: { position: pos, quaternion: quat },
    inlierCount: lastInliers,
    fitnessError: lastError,
    H,
    iterations: iters,
    converged,
  };
}
