/**
 * Deterministic PRNG, SE(3)/SO(3) Lie algebra utilities, and dense numerical linear algebra
 * (Gaussian elimination, 3x3 SVD, symmetric Jacobi eigendecomposition) for real SLAM math.
 */

import type { Pose6D, Quat, Vec3 } from './types';

/** Mulberry32 deterministic PRNG for exact scientific reproducibility */
export class SeededRandom {
  private state: number;
  private spareGaussian: number | null = null;

  constructor(seed: number) {
    this.state = seed >>> 0;
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  /** Uniform float in [0, 1) */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max) */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Standard normal N(0, 1) via Box-Muller */
  gaussian(mean = 0, std = 1): number {
    if (std === 0) return mean;
    if (this.spareGaussian !== null) {
      const val = this.spareGaussian;
      this.spareGaussian = null;
      return mean + val * std;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = this.next();
    v = this.next();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    const z0 = mag * Math.cos(2.0 * Math.PI * v);
    const z1 = mag * Math.sin(2.0 * Math.PI * v);
    this.spareGaussian = z1;
    return mean + z0 * std;
  }
}

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function vecAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vecSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vecScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vecNorm(a: Vec3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function vecDist(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function vecNormalize(a: Vec3): Vec3 {
  const n = vecNorm(a);
  if (n < 1e-12) return { x: 0, y: 0, z: 0 };
  return { x: a.x / n, y: a.y / n, z: a.z / n };
}

export function vecLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function quatIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (n < 1e-12) return { x: 0, y: 0, z: 0, w: 1 };
  const s = q.w < 0 ? -1 / n : 1 / n;
  return { x: q.x * s, y: q.y * s, z: q.z * s, w: q.w * s };
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatConjugate(q: Quat): Quat {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

export function quatRotateVec(q: Quat, v: Vec3): Vec3 {
  // v' = v + 2*q_v x (q_v x v + q_w * v)
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export function quatFromEulerZYX(roll: number, pitch: number, yaw: number): Quat {
  const cr = Math.cos(roll * 0.5);
  const sr = Math.sin(roll * 0.5);
  const cp = Math.cos(pitch * 0.5);
  const sp = Math.sin(pitch * 0.5);
  const cy = Math.cos(yaw * 0.5);
  const sy = Math.sin(yaw * 0.5);
  return quatNormalize({
    x: sr * cp * cy - cr * sp * sy,
    y: cr * sp * cy + sr * cp * sy,
    z: cr * cp * sy - sr * sp * cy,
    w: cr * cp * cy + sr * sp * sy,
  });
}

export function eulerZYXFromQuat(q: Quat): Vec3 {
  const sinr = 2 * (q.w * q.x + q.y * q.z);
  const cosr = 1 - 2 * (q.x * q.x + q.y * q.y);
  const roll = Math.atan2(sinr, cosr);

  const sinp = 2 * (q.w * q.y - q.z * q.x);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const siny = 2 * (q.w * q.z + q.x * q.y);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  const yaw = Math.atan2(siny, cosy);

  return { x: roll, y: pitch, z: yaw };
}

/** SO(3) exponential map: rotation vector omega [rad] -> unit quaternion */
export function quatFromRotVec(w: Vec3): Quat {
  const theta = Math.sqrt(w.x * w.x + w.y * w.y + w.z * w.z);
  if (theta < 1e-8) {
    return quatNormalize({ x: 0.5 * w.x, y: 0.5 * w.y, z: 0.5 * w.z, w: 1 });
  }
  const half = 0.5 * theta;
  const s = Math.sin(half) / theta;
  return { x: w.x * s, y: w.y * s, z: w.z * s, w: Math.cos(half) };
}

/** SO(3) logarithmic map: unit quaternion -> rotation vector [rad] */
export function rotVecFromQuat(qIn: Quat): Vec3 {
  const q = quatNormalize(qIn);
  const vNorm = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z);
  if (vNorm < 1e-8) {
    return { x: 2 * q.x, y: 2 * q.y, z: 2 * q.z };
  }
  const angle = 2 * Math.atan2(vNorm, q.w);
  const s = angle / vNorm;
  return { x: q.x * s, y: q.y * s, z: q.z * s };
}

/** Angular distance between two rotations in radians [0, pi] */
export function quatAngleDiff(a: Quat, b: Quat): number {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, dot));
}

export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let cosHalf = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (cosHalf < 0) {
    cosHalf = -cosHalf;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (cosHalf >= 0.99995) {
    return quatNormalize({
      x: a.x + t * (bx - a.x),
      y: a.y + t * (by - a.y),
      z: a.z + t * (bz - a.z),
      w: a.w + t * (bw - a.w),
    });
  }
  const halfTheta = Math.acos(Math.min(1, cosHalf));
  const sinHalf = Math.sin(halfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalf;
  const ratioB = Math.sin(t * halfTheta) / sinHalf;
  return quatNormalize({
    x: a.x * ratioA + bx * ratioB,
    y: a.y * ratioA + by * ratioB,
    z: a.z * ratioA + bz * ratioB,
    w: a.w * ratioA + bw * ratioB,
  });
}

/** 3x3 row-major rotation matrix from unit quaternion */
export function mat3FromQuat(q: Quat): Float64Array {
  const { x, y, z, w } = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  const m = new Float64Array(9);
  m[0] = 1 - 2 * (yy + zz);
  m[1] = 2 * (xy - wz);
  m[2] = 2 * (xz + wy);
  m[3] = 2 * (xy + wz);
  m[4] = 1 - 2 * (xx + zz);
  m[5] = 2 * (yz - wx);
  m[6] = 2 * (xz - wy);
  m[7] = 2 * (yz + wx);
  m[8] = 1 - 2 * (xx + yy);
  return m;
}

/** Unit quaternion from 3x3 row-major proper rotation matrix */
export function quatFromMat3(m: Float64Array): Quat {
  const tr = m[0] + m[4] + m[8];
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1.0);
    w = 0.25 / s;
    x = (m[7] - m[5]) * s;
    y = (m[2] - m[6]) * s;
    z = (m[3] - m[1]) * s;
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = 2.0 * Math.sqrt(Math.max(1e-12, 1.0 + m[0] - m[4] - m[8]));
    w = (m[7] - m[5]) / s;
    x = 0.25 * s;
    y = (m[1] + m[3]) / s;
    z = (m[2] + m[6]) / s;
  } else if (m[4] > m[8]) {
    const s = 2.0 * Math.sqrt(Math.max(1e-12, 1.0 + m[4] - m[0] - m[8]));
    w = (m[2] - m[6]) / s;
    x = (m[1] + m[3]) / s;
    y = 0.25 * s;
    z = (m[5] + m[7]) / s;
  } else {
    const s = 2.0 * Math.sqrt(Math.max(1e-12, 1.0 + m[8] - m[0] - m[4]));
    w = (m[3] - m[1]) / s;
    x = (m[2] + m[6]) / s;
    y = (m[5] + m[7]) / s;
    z = 0.25 * s;
  }
  return quatNormalize({ x, y, z, w });
}

export function poseIdentity(): Pose6D {
  return { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
}

export function poseClone(p: Pose6D): Pose6D {
  return {
    position: { ...p.position },
    quaternion: { ...p.quaternion },
  };
}

/** Compose T_ac = T_ab * T_bc */
export function poseCompose(a: Pose6D, b: Pose6D): Pose6D {
  return {
    position: vecAdd(a.position, quatRotateVec(a.quaternion, b.position)),
    quaternion: quatNormalize(quatMultiply(a.quaternion, b.quaternion)),
  };
}

/** Invert rigid transform T^-1 = (R^T, -R^T t) */
export function poseInvert(p: Pose6D): Pose6D {
  const qInv = quatConjugate(p.quaternion);
  const tInv = quatRotateVec(qInv, vecScale(p.position, -1));
  return { position: tInv, quaternion: qInv };
}

/** Relative transform T_ab = T_a^-1 * T_b */
export function poseRelative(a: Pose6D, b: Pose6D): Pose6D {
  return poseCompose(poseInvert(a), b);
}

export function poseTransformPoint(pose: Pose6D, pt: Vec3): Vec3 {
  return vecAdd(pose.position, quatRotateVec(pose.quaternion, pt));
}

export function poseInverseTransformPoint(pose: Pose6D, pt: Vec3): Vec3 {
  const qInv = quatConjugate(pose.quaternion);
  return quatRotateVec(qInv, vecSub(pt, pose.position));
}

export function poseInterpolate(a: Pose6D, b: Pose6D, t: number): Pose6D {
  return {
    position: vecLerp(a.position, b.position, t),
    quaternion: quatSlerp(a.quaternion, b.quaternion, t),
  };
}

/** Wrap angle to (-pi, pi] */
export function wrapAnglePi(a: number): number {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

/** Huber IRLS weight */
export function huberWeight(residual: number, delta: number): number {
  const a = Math.abs(residual);
  if (a <= delta) return 1.0;
  return delta / Math.max(a, 1e-12);
}

/** Cauchy (Lorentzian) robust weight */
export function cauchyWeight(residual: number, c: number): number {
  const u = residual / Math.max(c, 1e-9);
  return 1.0 / (1.0 + u * u);
}

/**
 * Dense linear system solver Ax = b using Gaussian elimination with partial pivoting.
 * A is n x n row-major Float64Array (not mutated), b is length-n Float64Array.
 */
export function solveLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  const M = new Float64Array(n * n);
  M.set(A);
  const rhs = new Float64Array(n);
  rhs.set(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col * n + col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row * n + col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-13) return null;

    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const tmp = M[col * n + k];
        M[col * n + k] = M[pivotRow * n + k];
        M[pivotRow * n + k] = tmp;
      }
      const tmpB = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tmpB;
    }

    const pivot = M[col * n + col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row * n + col] / pivot;
      if (Math.abs(factor) < 1e-15) continue;
      for (let k = col + 1; k < n; k++) {
        M[row * n + k] -= factor * M[col * n + k];
      }
      rhs[row] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = rhs[row];
    for (let k = row + 1; k < n; k++) {
      sum -= M[row * n + k] * x[k];
    }
    x[row] = sum / M[row * n + row];
  }
  return x;
}

/**
 * Exact Jacobi eigenvalue decomposition for an n x n real symmetric matrix.
 * Returns eigenvalues sorted ascending and corresponding column eigenvectors (row-major n x n).
 */
export function jacobiEigenSymmetric(
  symmetricA: Float64Array,
  n: number,
  maxSweeps = 40
): { eigenvalues: Float64Array; eigenvectors: Float64Array } {
  const A = new Float64Array(n * n);
  A.set(symmetricA);
  const V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOffDiag = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(A[i * n + j]);
        if (val > maxOffDiag) {
          maxOffDiag = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOffDiag < 1e-11) break;

    const app = A[p * n + p];
    const aqq = A[q * n + q];
    const apq = A[p * n + q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p * n + p] = app - t * apq;
    A[q * n + q] = aqq + t * apq;
    A[p * n + q] = 0;
    A[q * n + p] = 0;

    for (let k = 0; k < n; k++) {
      if (k !== p && k !== q) {
        const akp = A[k * n + p];
        const akq = A[k * n + q];
        const newAkp = c * akp - s * akq;
        const newAkq = s * akp + c * akq;
        A[k * n + p] = newAkp;
        A[p * n + k] = newAkp;
        A[k * n + q] = newAkq;
        A[q * n + k] = newAkq;
      }
    }

    for (let k = 0; k < n; k++) {
      const vkp = V[k * n + p];
      const vkq = V[k * n + q];
      V[k * n + p] = c * vkp - s * vkq;
      V[k * n + q] = s * vkp + c * vkq;
    }
  }

  // Sort eigenvalues ascending and reorder eigenvector columns
  const idx = Array.from({ length: n }, (_, i) => i);
  idx.sort((i, j) => A[i * n + i] - A[j * n + j]);

  const eigenvalues = new Float64Array(n);
  const eigenvectors = new Float64Array(n * n);
  for (let col = 0; col < n; col++) {
    const srcCol = idx[col];
    eigenvalues[col] = A[srcCol * n + srcCol];
    for (let row = 0; row < n; row++) {
      eigenvectors[row * n + col] = V[row * n + srcCol];
    }
  }
  return { eigenvalues, eigenvectors };
}

/**
 * Exact 3x3 optimal proper rotation R (det=+1) maximizing trace(R * H^T)
 * for Kabsch / Point-to-Point ICP using polar decomposition via Jacobi eigendecomposition of H^T H.
 * H = sum (q_i - q_bar) (p_i - p_bar)^T  (3x3 row-major)
 * Returns proper rotation matrix R (3x3 row-major) mapping p -> q.
 */
export function kabschRotation3x3(H: Float64Array): Float64Array {
  // Compute symmetric S = H^T * H
  const S = new Float64Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      S[i * 3 + j] = H[0 * 3 + i] * H[0 * 3 + j] + H[1 * 3 + i] * H[1 * 3 + j] + H[2 * 3 + i] * H[2 * 3 + j];
    }
  }
  const { eigenvalues, eigenvectors: V } = jacobiEigenSymmetric(S, 3, 40);
  // Eigenvalues are ascending; reverse to descending order [sigma0 >= sigma1 >= sigma2]
  const sigmas = [
    Math.sqrt(Math.max(0, eigenvalues[2])),
    Math.sqrt(Math.max(0, eigenvalues[1])),
    Math.sqrt(Math.max(0, eigenvalues[0])),
  ];
  const Vdesc = new Float64Array(9);
  for (let row = 0; row < 3; row++) {
    Vdesc[row * 3 + 0] = V[row * 3 + 2];
    Vdesc[row * 3 + 1] = V[row * 3 + 1];
    Vdesc[row * 3 + 2] = V[row * 3 + 0];
  }

  // Ensure Vdesc has det = +1
  const detV =
    Vdesc[0] * (Vdesc[4] * Vdesc[8] - Vdesc[5] * Vdesc[7]) -
    Vdesc[1] * (Vdesc[3] * Vdesc[8] - Vdesc[5] * Vdesc[6]) +
    Vdesc[2] * (Vdesc[3] * Vdesc[7] - Vdesc[4] * Vdesc[6]);
  if (detV < 0) {
    Vdesc[2] = -Vdesc[2];
    Vdesc[5] = -Vdesc[5];
    Vdesc[8] = -Vdesc[8];
  }

  // Compute U columns: u_k = (H * v_k) / sigma_k
  const U = new Float64Array(9);
  const getCol = (M: Float64Array, c: number): Vec3 => ({ x: M[c], y: M[3 + c], z: M[6 + c] });
  const setCol = (M: Float64Array, c: number, v: Vec3) => {
    M[c] = v.x;
    M[3 + c] = v.y;
    M[6 + c] = v.z;
  };
  const mulH = (v: Vec3): Vec3 => ({
    x: H[0] * v.x + H[1] * v.y + H[2] * v.z,
    y: H[3] * v.x + H[4] * v.y + H[5] * v.z,
    z: H[6] * v.x + H[7] * v.y + H[8] * v.z,
  });

  if (sigmas[0] < 1e-10) {
    return new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  }

  const u0 = vecNormalize(mulH(getCol(Vdesc, 0)));
  setCol(U, 0, u0);

  let u1: Vec3;
  if (sigmas[1] > 1e-9) {
    const raw = mulH(getCol(Vdesc, 1));
    // Gram-Schmidt orthogonalize against u0
    const proj = vecDot(raw, u0);
    u1 = vecNormalize(vecSub(raw, vecScale(u0, proj)));
  } else {
    const ref = Math.abs(u0.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    u1 = vecNormalize(vecCross(u0, ref));
  }
  setCol(U, 1, u1);

  let u2 = vecCross(u0, u1);
  // Check orientation vs H * v2 when non-degenerate
  if (sigmas[2] > 1e-9) {
    const raw2 = mulH(getCol(Vdesc, 2));
    if (vecDot(u2, raw2) < 0) {
      // Reflection occurred; flip sign on smallest singular value to enforce det(R) = +1
      // Keeping u2 = u0 x u1 ensures det(U) = +1 and det(Vdesc) = +1 => det(U * Vdesc^T) = +1!
    }
  }
  setCol(U, 2, u2);

  // R = U * Vdesc^T
  const R = new Float64Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      R[i * 3 + j] =
        U[i * 3 + 0] * Vdesc[j * 3 + 0] +
        U[i * 3 + 1] * Vdesc[j * 3 + 1] +
        U[i * 3 + 2] * Vdesc[j * 3 + 2];
    }
  }
  return R;
}

/** Compute 3D ROS (X fwd, Y left, Z up) -> Three.js (x=X, y=Z, z=-Y) conversion */
export function rosToThreePos(p: Vec3): [number, number, number] {
  return [p.x, p.z, -p.y];
}

export function rosToThreeQuat(q: Quat): [number, number, number, number] {
  // Basis change P: [X, Y, Z]_ros -> [X, Z, -Y]_three (proper rotation by -90 deg around X)
  // q_three = q_P * q_ros * q_P^-1 where q_P rotates by -90 deg around X: (sin(-pi/4), 0, 0, cos(-pi/4))
  const s = Math.SQRT1_2;
  const qP: Quat = { x: -s, y: 0, z: 0, w: s };
  const qPinv: Quat = { x: s, y: 0, z: 0, w: s };
  const res = quatMultiply(quatMultiply(qP, q), qPinv);
  return [res.x, res.y, res.z, res.w];
}
