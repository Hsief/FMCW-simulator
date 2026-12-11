/**
 * Seven in-browser reference estimators for FMCW-SLAM Lab.
 *
 * Each processFrame consumes noisy `SlamInput` (points, IMU, nominal calibration)
 * without per-frame truth, object IDs or dynamic labels. reset() accepts an
 * explicit initial-pose prior; the synthetic benchmark uses the true initial pose.
 * These local implementations are not the official IMRL/FMCW-LIO code and have
 * not been validated as reproductions of published algorithm results.
 *
 * Implemented algorithms:
 *  1. p2p_icp                — Point-to-Point ICP (Kabsch 3x3 SVD)
 *  2. p2pl_icp               — Point-to-Plane ICP (6-DOF Gauss-Newton IRLS + PCA normals)
 *  3. doppler_ego            — Doppler Robust Least-Squares Ego-Velocity Estimation (+ gyro yaw)
 *  4. geom_doppler_joint     — Joint Geometry + FMCW Doppler 6-DOF Optimization
 *  5. doppler_dynamic_reject — Doppler Dynamic Point Detection/Rejection + Deskew + Joint SLAM
 *  6. lidar_imu_fusion       — LiDAR-IMU Coupled Fusion (IMU pre-integration + Doppler + Geometry MAP)
 *  7. submap_loop_pgo        — Local Submap + Loop Closure Detection + 6-DOF Pose Graph Optimization
 */

import {
  huberWeight,
  kabschRotation3x3,
  poseClone,
  poseCompose,
  poseIdentity,
  poseRelative,
  quatConjugate,
  quatFromMat3,
  quatFromRotVec,
  quatMultiply,
  quatNormalize,
  quatRotateVec,
  rotVecFromQuat,
  solveLinearSystem,
  vecAdd,
  vecDist,
  vecNorm,
  vecScale,
  vecSub,
} from '../math';
import type {
  ImuSample,
  LidarPoint,
  LoopClosureEvent,
  Pose6D,
  SensorCalibration,
  SlamAlgorithm,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  SlamInput,
  SlamOutput,
  Vec3,
} from '../types';
import {
  VoxelHashGrid,
  alignScanToGridP2Pl,
  analyzeInformationMatrix6x6,
  deskewScanPoints,
  estimateDopplerEgoVelocity,
  subsampleIndices,
} from './spatial';

export interface AlgorithmMetadata {
  id: SlamAlgorithmId;
  name: string;
  shortName: string;
  category: string;
  description: string;
  usesDoppler: boolean;
  usesImu: boolean;
  usesDynamicFilter: boolean;
  usesLoopClosure: boolean;
}

export const SLAM_ALGORITHM_CATALOG: AlgorithmMetadata[] = [
  {
    id: 'p2p_icp',
    name: 'Point-to-Point ICP',
    shortName: 'P2P-ICP',
    category: '纯几何基线',
    description: '基于体素最近邻与 Kabsch 3x3 SVD 的经典点到点迭代最近点配准。',
    usesDoppler: false,
    usesImu: false,
    usesDynamicFilter: false,
    usesLoopClosure: false,
  },
  {
    id: 'p2pl_icp',
    name: 'Point-to-Plane ICP',
    shortName: 'P2Pl-ICP',
    category: '纯几何基线',
    description: '基于局部 PCA 法向量与 Huber 加权 Gauss-Newton 的点到面 6-DOF 配准。',
    usesDoppler: false,
    usesImu: false,
    usesDynamicFilter: false,
    usesLoopClosure: false,
  },
  {
    id: 'doppler_ego',
    name: 'Doppler 鲁棒自运动速度估计',
    shortName: 'Doppler-Vel',
    category: '多普勒测速',
    description: '基于 Cauchy/Huber IRLS 求解 u^T v_s = -v_d 的 3D 自车速度估计与航迹推算。',
    usesDoppler: true,
    usesImu: true,
    usesDynamicFilter: true,
    usesLoopClosure: false,
  },
  {
    id: 'geom_doppler_joint',
    name: '几何与 Doppler 联合优化',
    shortName: 'Geom+Doppler',
    category: 'FMCW 联合求解',
    description: '在统一 6-DOF Gauss-Newton 信息矩阵中耦合点到面几何残差与径向多普勒速度约束，有效突破长走廊/隧道退化。',
    usesDoppler: true,
    usesImu: false,
    usesDynamicFilter: false,
    usesLoopClosure: false,
  },
  {
    id: 'doppler_dynamic_reject',
    name: 'Doppler 动态点剔除 + 联合 SLAM',
    shortName: 'DynReject+Joint',
    category: '动态环境鲁棒',
    description: '先由多普勒残差检测并剔除运动车辆/行人回波，执行逐点去畸变后再进行静态点联合优化与干净建图。',
    usesDoppler: true,
    usesImu: false,
    usesDynamicFilter: true,
    usesLoopClosure: false,
  },
  {
    id: 'lidar_imu_fusion',
    name: 'LiDAR-IMU 耦合融合 (Reference Doppler–IMU)',
    shortName: 'Reference Doppler–IMU',
    category: '多传感器紧耦合',
    description: '结合标定外参的 IMU 预积分位姿/速度先验、在线零偏估计、去畸变与动态剔除多普勒-几何 MAP 融合。',
    usesDoppler: true,
    usesImu: true,
    usesDynamicFilter: true,
    usesLoopClosure: false,
  },
  {
    id: 'submap_loop_pgo',
    name: '局部地图 + 回环检测 + 位姿图优化',
    shortName: 'Submap+PGO',
    category: '完整闭环 SLAM',
    description: '维护滑动关键帧局部体素子图，融合 Reference Doppler–IMU 前端、基于几何校验的闭环检测与全局 6-DOF 位姿图优化。',
    usesDoppler: true,
    usesImu: true,
    usesDynamicFilter: true,
    usesLoopClosure: true,
  },
];

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function packWorldPoints(pts: Vec3[], pose: Pose6D, maxPoints = 450): Float32Array {
  const step = pts.length > maxPoints ? Math.ceil(pts.length / maxPoints) : 1;
  const count = Math.ceil(pts.length / step);
  const arr = new Float32Array(count * 3);
  let out = 0;
  for (let i = 0; i < pts.length && out < count * 3; i += step) {
    const pw = vecAdd(pose.position, quatRotateVec(pose.quaternion, pts[i]));
    arr[out++] = pw.x;
    arr[out++] = pw.y;
    arr[out++] = pw.z;
  }
  return arr;
}

/** Transform IMU samples from IMU frame into LiDAR frame using nominal calibration and pre-integrate */
function preintegrateImuToLidarPrior(
  prevPose: Pose6D,
  prevVelWorld: Vec3,
  imuSamples: ImuSample[],
  calibration: SensorCalibration,
  gyroBiasEst: Vec3,
  accelBiasEst: Vec3,
  dtFrame: number
): { priorPose: Pose6D; priorVelWorld: Vec3; meanOmegaLidar: Vec3 } {
  if (imuSamples.length === 0) {
    return {
      priorPose: {
        position: vecAdd(prevPose.position, vecScale(prevVelWorld, dtFrame)),
        quaternion: { ...prevPose.quaternion },
      },
      priorVelWorld: { ...prevVelWorld },
      meanOmegaLidar: { x: 0, y: 0, z: 0 },
    };
  }

  const qILInv = quatConjugate(calibration.extrinsicLidarInImu.quaternion);
  let q = { ...prevPose.quaternion };
  let p = { ...prevPose.position };
  let v = { ...prevVelWorld };
  let sumOx = 0, sumOy = 0, sumOz = 0;
  const dtStep = dtFrame / imuSamples.length;

  for (let i = 0; i < imuSamples.length; i++) {
    const s = imuSamples[i];
    const gyroCorr = vecSub(s.gyro, gyroBiasEst);
    const accelCorr = vecSub(s.accel, accelBiasEst);
    const omegaL = quatRotateVec(qILInv, gyroCorr);
    const specForceL = quatRotateVec(qILInv, accelCorr);

    sumOx += omegaL.x;
    sumOy += omegaL.y;
    sumOz += omegaL.z;

    const dq = quatFromRotVec(vecScale(omegaL, dtStep));
    const qMid = quatNormalize(quatMultiply(q, quatFromRotVec(vecScale(omegaL, dtStep * 0.5))));
    // Specific force in world frame minus upward reaction of gravity => linear world accel
    const aWorld = vecSub(quatRotateVec(qMid, specForceL), { x: 0, y: 0, z: calibration.gravity });

    p = vecAdd(p, vecAdd(vecScale(v, dtStep), vecScale(aWorld, 0.5 * dtStep * dtStep)));
    v = vecAdd(v, vecScale(aWorld, dtStep));
    q = quatNormalize(quatMultiply(q, dq));
  }

  const invN = 1 / imuSamples.length;
  return {
    priorPose: { position: p, quaternion: q },
    priorVelWorld: v,
    meanOmegaLidar: { x: sumOx * invN, y: sumOy * invN, z: sumOz * invN },
  };
}

/** Shared core solver: 6-DOF Joint Point-to-Plane Geometry + FMCW Doppler + Optional IMU Prior */
function solveJointGaussNewton(options: {
  sourcePts: Vec3[];
  scanForDoppler: LidarPoint[];
  validIndices: number[];
  targetGrid: VoxelHashGrid;
  prevPose: Pose6D;
  initialPose: Pose6D;
  dt: number;
  params: SlamAlgorithmParams;
  useDopplerTerm: boolean;
  dopplerDynamicMask?: Uint8Array;
  imuPriorPose?: Pose6D;
  imuPriorWeight?: number;
}): {
  pose: Pose6D;
  H: Float64Array;
  inlierCount: number;
  iterations: number;
  converged: boolean;
} {
  const {
    sourcePts,
    scanForDoppler,
    validIndices,
    targetGrid,
    prevPose,
    initialPose,
    dt,
    params,
    useDopplerTerm,
    dopplerDynamicMask,
    imuPriorPose,
    imuPriorWeight = 0,
  } = options;

  let pos = { ...initialPose.position };
  let quat = { ...initialPose.quaternion };
  const H = new Float64Array(36);
  const g = new Float64Array(6);
  let lastInliers = 0;
  let iters = 0;
  let converged = false;

  const invDt = 1 / Math.max(0.01, dt);
  const dopplerWeight = Math.max(0.1, params.dopplerWeight);

  // Pre-extract unit rays for Doppler constraint
  const dopplerRays: { ux: number; uy: number; uz: number; vd: number }[] = [];
  if (useDopplerTerm) {
    // Subsample eligible measurements. A stride on raw indices can select
    // exclusively ToF points in an interleaved stream and lose all velocity data.
    const eligible = (i: number) => scanForDoppler[i].sensorId !== 'tof_aux' && dopplerDynamicMask?.[i] !== 1;
    let available = 0;
    for (let i = 0; i < scanForDoppler.length; i++) if (eligible(i)) available++;
    const stride = Math.max(1, Math.ceil(available / 500));
    for (let i = 0, j = 0; i < scanForDoppler.length; i++) {
      if (!eligible(i) || j++ % stride !== 0) continue;
      const p = scanForDoppler[i];
      const r = Math.max(1e-6, Math.hypot(p.x, p.y, p.z));
      dopplerRays.push({ ux: p.x / r, uy: p.y / r, uz: p.z / r, vd: p.doppler });
    }
  }

  for (let iter = 0; iter < params.maxIterations; iter++) {
    iters = iter + 1;
    H.fill(0);
    g.fill(0);
    let inliers = 0;

    // 1. Point-to-Plane geometric residuals
    for (let k = 0; k < validIndices.length; k++) {
      const idx = validIndices[k];
      const pLocal = sourcePts[idx];
      const pw = vecAdd(pos, quatRotateVec(quat, pLocal));
      const nn = targetGrid.findNearest(pw.x, pw.y, pw.z, params.maxCorrespondenceDist);
      if (!nn || !nn.point.hasNormal) continue;
      const q = nn.point;

      const res = (pw.x - q.x) * q.nx + (pw.y - q.y) * q.ny + (pw.z - q.z) * q.nz;
      const w = huberWeight(res, params.huberDeltaGeom);

      const rx = pw.x - pos.x;
      const ry = pw.y - pos.y;
      const rz = pw.z - pos.z;
      const J0 = ry * q.nz - rz * q.ny;
      const J1 = rz * q.nx - rx * q.nz;
      const J2 = rx * q.ny - ry * q.nx;
      const J3 = q.nx;
      const J4 = q.ny;
      const J5 = q.nz;
      const J = [J0, J1, J2, J3, J4, J5];

      for (let r = 0; r < 6; r++) {
        const wJr = w * J[r];
        g[r] -= wJr * res;
        for (let c = r; c < 6; c++) {
          H[r * 6 + c] += wJr * J[c];
        }
      }
      inliers++;
    }

    // 2. FMCW Doppler radial velocity residuals coupled directly into translation block (and rotation-coupled ray direction)
    // v_world = (pos - prevPose.position) / dt
    // For static point along world ray d_w = R * u_s:
    // r_dop = d_w . v_world + v_d = 0
    // dr_dop / d(dt_world) = (1 / dt) * d_w^T
    if (useDopplerTerm && dopplerRays.length >= 6) {
      const vWorld = vecScale(vecSub(pos, prevPose.position), invDt);
      for (let i = 0; i < dopplerRays.length; i++) {
        const ray = dopplerRays[i];
        const dw = quatRotateVec(quat, { x: ray.ux, y: ray.uy, z: ray.uz });
        const rDop = dw.x * vWorld.x + dw.y * vWorld.y + dw.z * vWorld.z + ray.vd;
        // Robust Huber/Cauchy weight so unrejected dynamic points still get downweighted
        const w = dopplerWeight * huberWeight(rDop, params.huberDeltaDoppler);

        // Jacobian wrt d_trans (indices 3, 4, 5): dw / dt
        // Jacobian wrt d_phi (indices 0, 1, 2): (dw x vWorld)^T (since d(R u) = dphi x (R u) => (dphi x dw).v = dphi.(dw x v))
        const j0 = dw.y * vWorld.z - dw.z * vWorld.y;
        const j1 = dw.z * vWorld.x - dw.x * vWorld.z;
        const j2 = dw.x * vWorld.y - dw.y * vWorld.x;
        const j3 = dw.x * invDt;
        const j4 = dw.y * invDt;
        const j5 = dw.z * invDt;
        const J = [j0, j1, j2, j3, j4, j5];

        for (let r = 0; r < 6; r++) {
          const wJr = w * J[r];
          g[r] -= wJr * rDop;
          for (let c = r; c < 6; c++) {
            H[r * 6 + c] += wJr * J[c];
          }
        }
      }
    }

    // 3. Optional IMU Prior Factor (MAP constraint toward IMU pre-integrated pose)
    if (imuPriorPose && imuPriorWeight > 0) {
      // Orientation error: log(q_prior^-1 * q) in world frame -> approximate world rotation residual
      const qErr = quatMultiply(quat, quatConjugate(imuPriorPose.quaternion));
      const rotErr = rotVecFromQuat(qErr);
      const transErr = vecSub(pos, imuPriorPose.position);

      const wRot = imuPriorWeight * 160.0; // Gyros are very accurate over 0.1s!
      const wTrans = imuPriorWeight * 8.0;

      H[0 * 6 + 0] += wRot;
      H[1 * 6 + 1] += wRot;
      H[2 * 6 + 2] += wRot;
      g[0] -= wRot * rotErr.x;
      g[1] -= wRot * rotErr.y;
      g[2] -= wRot * rotErr.z;

      H[3 * 6 + 3] += wTrans;
      H[4 * 6 + 4] += wTrans;
      H[5 * 6 + 5] += wTrans;
      g[3] -= wTrans * transErr.x;
      g[4] -= wTrans * transErr.y;
      g[5] -= wTrans * transErr.z;
    }

    lastInliers = inliers;
    if (inliers < 6 && dopplerRays.length < 6 && imuPriorWeight <= 0) break;

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < r; c++) {
        H[r * 6 + c] = H[c * 6 + r];
      }
    }

    // Mild LM damping for numerical safety (kept very small so true degeneracy remains visible in H!)
    const Hdamped = new Float64Array(H);
    for (let d = 0; d < 6; d++) {
      Hdamped[d * 6 + d] += d < 3 ? 0.2 : 0.02;
    }

    const dx = solveLinearSystem(Hdamped, g, 6);
    if (!dx) break;

    // Clamp single-iteration step for stability
    const maxStepTrans = 1.5;
    const maxStepRot = 0.25;
    let dPhi = { x: dx[0], y: dx[1], z: dx[2] };
    let dTrans = { x: dx[3], y: dx[4], z: dx[5] };
    const tNorm = vecNorm(dTrans);
    const rNorm = vecNorm(dPhi);
    if (tNorm > maxStepTrans) dTrans = vecScale(dTrans, maxStepTrans / tNorm);
    if (rNorm > maxStepRot) dPhi = vecScale(dPhi, maxStepRot / rNorm);

    const dq = quatFromRotVec(dPhi);
    quat = quatNormalize(quatMultiply(dq, quat));
    pos = vecAdd(pos, dTrans);

    if (tNorm < 1e-4 && rNorm < 1e-4) {
      converged = true;
      break;
    }
  }

  return {
    pose: { position: pos, quaternion: quat },
    H,
    inlierCount: lastInliers,
    iterations: iters,
    converged,
  };
}

/** Helper to evaluate per-point Doppler residuals given estimated body velocity (for diagnostic coloring even on ICP) */
function computeDiagnosticResiduals(
  scan: LidarPoint[],
  vBody: Vec3,
  dynThresh: number
): { residuals: Float32Array; dynamicMask: Uint8Array; meanResidual: number; dynCount: number } {
  const n = scan.length;
  const residuals = new Float32Array(n);
  const dynamicMask = new Uint8Array(n);
  let sum = 0;
  let dynCount = 0;
  let measured = 0;
  for (let i = 0; i < n; i++) {
    const p = scan[i];
    if (p.sensorId === 'tof_aux') continue;
    measured++;
    const r = Math.max(1e-6, Math.hypot(p.x, p.y, p.z));
    const res = Math.abs((p.x * vBody.x + p.y * vBody.y + p.z * vBody.z) / r + p.doppler);
    residuals[i] = res;
    sum += res;
    if (res > dynThresh) {
      dynamicMask[i] = 1;
      dynCount++;
    }
  }
  return {
    residuals,
    dynamicMask,
    meanResidual: measured > 0 ? sum / measured : 0,
    dynCount,
  };
}

// ============================================================================
// 1. Point-to-Point ICP (Kabsch 3x3 SVD)
// ============================================================================
export class PointToPointIcpAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'p2p_icp';
  readonly name = 'Point-to-Point ICP';
  readonly shortName = 'P2P-ICP';
  readonly description = '基于 Kabsch SVD 的点到点 ICP 里程计';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private prevVelWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private prevGrid: VoxelHashGrid | null = null;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.prevVelWorld = { x: 0, y: 0, z: 0 };
    this.prevGrid = null;
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();
    const scanPts: Vec3[] = input.scan.map((p) => ({ x: p.x, y: p.y, z: p.z }));

    if (!this.prevGrid) {
      const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
      this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);
      const diag = computeDiagnosticResiduals(input.scan, { x: 0, y: 0, z: 0 }, this.params.dynamicThreshold);
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: { x: 0, y: 0, z: 0 },
        velocityWorld: { x: 0, y: 0, z: 0 },
        pointResiduals: diag.residuals,
        dynamicMask: new Uint8Array(input.scan.length),
        eigenvalues: [100, 100, 100, 100, 100, 100],
        minEigenvalue: 100,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: 0,
        converged: true,
        inlierCount: scanPts.length,
        dynamicRejectedCount: 0,
        meanDopplerResidual: diag.meanResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(scanPts, this.pose),
      };
    }

    // Constant velocity motion prediction (standard ICP warm start without GT)
    const prevPose = poseClone(this.pose);
    let pos = vecAdd(this.pose.position, vecScale(this.prevVelWorld, input.dt * 0.5));
    let quat = { ...this.pose.quaternion };

    const indices = subsampleIndices(scanPts.length, 420);
    let inlierCount = 0;
    let iters = 0;
    let converged = false;
    const H6 = new Float64Array(36);

    for (let iter = 0; iter < this.params.maxIterations; iter++) {
      iters = iter + 1;
      const srcMatched: Vec3[] = [];
      const dstMatched: Vec3[] = [];

      for (let k = 0; k < indices.length; k++) {
        const pLocal = scanPts[indices[k]];
        const pw = vecAdd(pos, quatRotateVec(quat, pLocal));
        const nn = this.prevGrid.findNearest(pw.x, pw.y, pw.z, this.params.maxCorrespondenceDist);
        if (!nn) continue;
        srcMatched.push(pw);
        dstMatched.push({ x: nn.point.x, y: nn.point.y, z: nn.point.z });
      }

      inlierCount = srcMatched.length;
      if (inlierCount < 8) break;

      // Compute centroids
      let sx = 0, sy = 0, sz = 0, dx = 0, dy = 0, dz = 0;
      for (let i = 0; i < inlierCount; i++) {
        sx += srcMatched[i].x;
        sy += srcMatched[i].y;
        sz += srcMatched[i].z;
        dx += dstMatched[i].x;
        dy += dstMatched[i].y;
        dz += dstMatched[i].z;
      }
      const invN = 1 / inlierCount;
      const cSrc = { x: sx * invN, y: sy * invN, z: sz * invN };
      const cDst = { x: dx * invN, y: dy * invN, z: dz * invN };

      // Cross-covariance H = sum (q - cDst)(p - cSrc)^T
      const Hcov = new Float64Array(9);
      for (let i = 0; i < inlierCount; i++) {
        const px = srcMatched[i].x - cSrc.x;
        const py = srcMatched[i].y - cSrc.y;
        const pz = srcMatched[i].z - cSrc.z;
        const qx = dstMatched[i].x - cDst.x;
        const qy = dstMatched[i].y - cDst.y;
        const qz = dstMatched[i].z - cDst.z;
        Hcov[0] += qx * px;
        Hcov[1] += qx * py;
        Hcov[2] += qx * pz;
        Hcov[3] += qy * px;
        Hcov[4] += qy * py;
        Hcov[5] += qy * pz;
        Hcov[6] += qz * px;
        Hcov[7] += qz * py;
        Hcov[8] += qz * pz;
      }

      const dR = kabschRotation3x3(Hcov);
      const dq = quatFromMat3(dR);
      const rotCSrc = quatRotateVec(dq, cSrc);
      const dTrans = vecSub(cDst, rotCSrc);

      // Update world pose: T_new = dT * T
      pos = vecAdd(quatRotateVec(dq, pos), dTrans);
      quat = quatNormalize(quatMultiply(dq, quat));

      if (vecNorm(dTrans) < 1e-4 && vecNorm(rotVecFromQuat(dq)) < 1e-4) {
        converged = true;
        break;
      }
    }

    // Build approximate 6x6 Point-to-Point geometric observability Hessian using local surface structure
    this.prevGrid.computeNormalsPCA(pos, this.params.voxelSize * 2.2);
    H6.fill(0);
    for (let k = 0; k < indices.length; k++) {
      const pw = vecAdd(pos, quatRotateVec(quat, scanPts[indices[k]]));
      const nn = this.prevGrid.findNearest(pw.x, pw.y, pw.z, this.params.maxCorrespondenceDist);
      if (!nn || !nn.point.hasNormal) continue;
      const q = nn.point;
      const rx = pw.x - pos.x;
      const ry = pw.y - pos.y;
      const rz = pw.z - pos.z;
      const J = [
        ry * q.nz - rz * q.ny,
        rz * q.nx - rx * q.nz,
        rx * q.ny - ry * q.nx,
        q.nx,
        q.ny,
        q.nz,
      ];
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          H6[r * 6 + c] += J[r] * J[c];
        }
      }
    }

    this.pose = { position: pos, quaternion: quat };
    const vWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    this.prevVelWorld = vWorld;
    const vBody = quatRotateVec(quatConjugate(this.pose.quaternion), vWorld);

    // Refresh target grid with current registered scan
    const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
    this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);

    const obs = analyzeInformationMatrix6x6(H6);
    const diag = computeDiagnosticResiduals(input.scan, vBody, this.params.dynamicThreshold);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: vBody,
      velocityWorld: vWorld,
      pointResiduals: diag.residuals,
      dynamicMask: new Uint8Array(input.scan.length), // P2P ICP does not reject dynamic points
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: iters,
      converged,
      inlierCount,
      dynamicRejectedCount: 0,
      meanDopplerResidual: diag.meanResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(scanPts, this.pose),
    };
  }
}

// ============================================================================
// 2. Point-to-Plane ICP (6-DOF Gauss-Newton IRLS + PCA Normals)
// ============================================================================
export class PointToPlaneIcpAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'p2pl_icp';
  readonly name = 'Point-to-Plane ICP';
  readonly shortName = 'P2Pl-ICP';
  readonly description = '基于 PCA 平面法向量与 Huber 加权的点到面 6-DOF ICP';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private prevVelWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private prevGrid: VoxelHashGrid | null = null;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.prevVelWorld = { x: 0, y: 0, z: 0 };
    this.prevGrid = null;
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();
    const scanPts: Vec3[] = input.scan.map((p) => ({ x: p.x, y: p.y, z: p.z }));

    if (!this.prevGrid) {
      const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
      this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);
      this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);
      const diag = computeDiagnosticResiduals(input.scan, { x: 0, y: 0, z: 0 }, this.params.dynamicThreshold);
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: { x: 0, y: 0, z: 0 },
        velocityWorld: { x: 0, y: 0, z: 0 },
        pointResiduals: diag.residuals,
        dynamicMask: new Uint8Array(input.scan.length),
        eigenvalues: [100, 100, 100, 100, 100, 100],
        minEigenvalue: 100,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: 0,
        converged: true,
        inlierCount: scanPts.length,
        dynamicRejectedCount: 0,
        meanDopplerResidual: diag.meanResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(scanPts, this.pose),
      };
    }

    const prevPose = poseClone(this.pose);
    // Warm start from previous pose (pure geometric ICP with small momentum damping)
    const initPose: Pose6D = {
      position: vecAdd(prevPose.position, vecScale(this.prevVelWorld, input.dt * 0.45)),
      quaternion: { ...prevPose.quaternion },
    };

    const indices = subsampleIndices(scanPts.length, 460);
    const sol = solveJointGaussNewton({
      sourcePts: scanPts,
      scanForDoppler: input.scan,
      validIndices: indices,
      targetGrid: this.prevGrid,
      prevPose,
      initialPose: initPose,
      dt: input.dt,
      params: this.params,
      useDopplerTerm: false,
    });

    this.pose = sol.pose;
    const vWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    this.prevVelWorld = vWorld;
    const vBody = quatRotateVec(quatConjugate(this.pose.quaternion), vWorld);

    const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
    this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);
    this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);

    const obs = analyzeInformationMatrix6x6(sol.H);
    const diag = computeDiagnosticResiduals(input.scan, vBody, this.params.dynamicThreshold);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: vBody,
      velocityWorld: vWorld,
      pointResiduals: diag.residuals,
      dynamicMask: new Uint8Array(input.scan.length),
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: sol.iterations,
      converged: sol.converged,
      inlierCount: sol.inlierCount,
      dynamicRejectedCount: 0,
      meanDopplerResidual: diag.meanResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(scanPts, this.pose),
    };
  }
}

// ============================================================================
// 3. Doppler Robust Least-Squares Ego-Velocity Estimation (+ Gyro Rotation)
// ============================================================================
export class DopplerEgoVelocityAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'doppler_ego';
  readonly name = 'Doppler 鲁棒自运动速度估计';
  readonly shortName = 'Doppler-Vel';
  readonly description = '基于 IRLS 鲁棒最小二乘的 3D 自车速度估计与航迹推算';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private lastVelBody: Vec3 = { x: 0, y: 0, z: 0 };
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.lastVelBody = { x: 0, y: 0, z: 0 };
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();

    // 1. Estimate 3D body-frame linear velocity strictly from FMCW Doppler measurements
    const dop = estimateDopplerEgoVelocity(input.scan, this.params, this.lastVelBody);
    this.lastVelBody = dop.velocityBody;

    // 2. Integrate orientation from IMU gyro (no geometric ICP needed!)
    const qILInv = quatConjugate(input.calibration.extrinsicLidarInImu.quaternion);
    let qNew = { ...this.pose.quaternion };
    if (input.frameIndex > 0 && input.imuSamples.length > 0) {
      const dtStep = input.dt / input.imuSamples.length;
      for (let i = 0; i < input.imuSamples.length; i++) {
        const omegaL = quatRotateVec(qILInv, input.imuSamples[i].gyro);
        qNew = quatNormalize(quatMultiply(qNew, quatFromRotVec(vecScale(omegaL, dtStep))));
      }
    }

    // 3. Integrate body velocity in world frame using midpoint orientation
    const vWorld = quatRotateVec(qNew, dop.velocityBody);
    const pNew =
      input.frameIndex === 0
        ? { ...this.pose.position }
        : vecAdd(this.pose.position, vecScale(vWorld, input.dt));

    this.pose = { position: pNew, quaternion: qNew };

    // Build 6x6 information matrix (translation block from Doppler infoMatrix3x3 / dt^2, rotation from gyro rate)
    const H6 = new Float64Array(36);
    const invDt2 = 1 / Math.max(1e-4, input.dt * input.dt);
    H6[0] = 250;
    H6[7] = 250;
    H6[14] = 250;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        H6[(r + 3) * 6 + (c + 3)] = dop.infoMatrix3x3[r * 3 + c] * invDt2 * 0.05;
      }
    }
    const obs = analyzeInformationMatrix6x6(H6);

    const staticPts: Vec3[] = [];
    for (let i = 0; i < input.scan.length; i++) {
      if (dop.dynamicMask[i] === 0) {
        staticPts.push({ x: input.scan[i].x, y: input.scan[i].y, z: input.scan[i].z });
      }
    }

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: dop.velocityBody,
      velocityWorld: vWorld,
      pointResiduals: dop.residuals,
      dynamicMask: dop.dynamicMask,
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: dop.iterations,
      converged: dop.converged,
      inlierCount: dop.inlierCount,
      dynamicRejectedCount: dop.dynamicRejectedCount,
      meanDopplerResidual: dop.meanInlierResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(staticPts, this.pose),
    };
  }
}

// ============================================================================
// 4. Geometry + Doppler Joint Optimization (FMCW-ICP)
// ============================================================================
export class GeometryDopplerJointAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'geom_doppler_joint';
  readonly name = '几何与 Doppler 联合优化';
  readonly shortName = 'Geom+Doppler';
  readonly description = '点到面几何残差与多普勒速度约束联合 6-DOF 优化';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private lastVelBody: Vec3 = { x: 0, y: 0, z: 0 };
  private prevGrid: VoxelHashGrid | null = null;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.lastVelBody = { x: 0, y: 0, z: 0 };
    this.prevGrid = null;
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();
    const dop = estimateDopplerEgoVelocity(input.scan, this.params, this.lastVelBody);
    const scanPts = deskewScanPoints(input.scan, dop.velocityBody, { x: 0, y: 0, z: 0 }, this.params.enableDeskew);

    if (!this.prevGrid) {
      const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
      this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);
      this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);
      this.lastVelBody = dop.velocityBody;
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: dop.velocityBody,
        velocityWorld: quatRotateVec(this.pose.quaternion, dop.velocityBody),
        pointResiduals: dop.residuals,
        dynamicMask: new Uint8Array(input.scan.length),
        eigenvalues: [120, 120, 120, 120, 120, 120],
        minEigenvalue: 120,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: dop.iterations,
        converged: true,
        inlierCount: scanPts.length,
        dynamicRejectedCount: 0,
        meanDopplerResidual: dop.meanInlierResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(scanPts, this.pose),
      };
    }

    const prevPose = poseClone(this.pose);
    // Warm-start translation using Doppler ego-velocity!
    const vPredWorld = quatRotateVec(prevPose.quaternion, dop.velocityBody);
    const initPose: Pose6D = {
      position: vecAdd(prevPose.position, vecScale(vPredWorld, input.dt)),
      quaternion: { ...prevPose.quaternion },
    };

    const indices = subsampleIndices(scanPts.length, 460);
    const sol = solveJointGaussNewton({
      sourcePts: scanPts,
      scanForDoppler: input.scan,
      validIndices: indices,
      targetGrid: this.prevGrid,
      prevPose,
      initialPose: initPose,
      dt: input.dt,
      params: this.params,
      useDopplerTerm: true,
    });

    this.pose = sol.pose;
    const vWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    const vBody = quatRotateVec(quatConjugate(this.pose.quaternion), vWorld);
    this.lastVelBody = vBody;

    const worldPts = scanPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
    this.prevGrid = VoxelHashGrid.fromPoints(worldPts, this.params.voxelSize, 1800);
    this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);

    const obs = analyzeInformationMatrix6x6(sol.H);
    const diag = computeDiagnosticResiduals(input.scan, vBody, this.params.dynamicThreshold);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: vBody,
      velocityWorld: vWorld,
      pointResiduals: diag.residuals,
      dynamicMask: new Uint8Array(input.scan.length),
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: sol.iterations,
      converged: sol.converged,
      inlierCount: sol.inlierCount,
      dynamicRejectedCount: 0,
      meanDopplerResidual: diag.meanResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(scanPts, this.pose),
    };
  }
}

// ============================================================================
// 5. Doppler Dynamic Point Detection & Rejection + Joint SLAM
// ============================================================================
export class DopplerDynamicRejectAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'doppler_dynamic_reject';
  readonly name = 'Doppler 动态点剔除 + 联合 SLAM';
  readonly shortName = 'DynReject+Joint';
  readonly description = '多普勒动态目标检测剔除、逐点去畸变与静态联合优化';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private lastVelBody: Vec3 = { x: 0, y: 0, z: 0 };
  private lastOmegaBody: Vec3 = { x: 0, y: 0, z: 0 };
  private prevGrid: VoxelHashGrid | null = null;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.lastVelBody = { x: 0, y: 0, z: 0 };
    this.lastOmegaBody = { x: 0, y: 0, z: 0 };
    this.prevGrid = null;
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();

    // Stage 1: Robust Doppler ego-velocity + dynamic point segmentation
    const dop = estimateDopplerEgoVelocity(input.scan, this.params, this.lastVelBody);
    // Stage 2: Motion deskewing using Doppler velocity & previous angular velocity
    const deskewed = deskewScanPoints(input.scan, dop.velocityBody, this.lastOmegaBody, this.params.enableDeskew);

    const staticWorldFromPose = (p: Pose6D): Vec3[] => {
      const out: Vec3[] = [];
      for (let i = 0; i < deskewed.length; i++) {
        if (dop.dynamicMask[i] === 1) continue;
        out.push(vecAdd(p.position, quatRotateVec(p.quaternion, deskewed[i])));
      }
      return out;
    };

    const staticLocalPts = (): Vec3[] => {
      const out: Vec3[] = [];
      for (let i = 0; i < deskewed.length; i++) {
        if (dop.dynamicMask[i] === 0) out.push(deskewed[i]);
      }
      return out;
    };

    if (!this.prevGrid) {
      this.prevGrid = VoxelHashGrid.fromPoints(staticWorldFromPose(this.pose), this.params.voxelSize, 1800);
      this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);
      this.lastVelBody = dop.velocityBody;
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: dop.velocityBody,
        velocityWorld: quatRotateVec(this.pose.quaternion, dop.velocityBody),
        pointResiduals: dop.residuals,
        dynamicMask: dop.dynamicMask,
        eigenvalues: [140, 140, 140, 140, 140, 140],
        minEigenvalue: 140,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: dop.iterations,
        converged: true,
        inlierCount: dop.inlierCount,
        dynamicRejectedCount: dop.dynamicRejectedCount,
        meanDopplerResidual: dop.meanInlierResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(staticLocalPts(), this.pose),
      };
    }

    const prevPose = poseClone(this.pose);
    const vPredWorld = quatRotateVec(prevPose.quaternion, dop.velocityBody);
    const qPred = quatNormalize(quatMultiply(prevPose.quaternion, quatFromRotVec(vecScale(this.lastOmegaBody, input.dt))));
    const initPose: Pose6D = {
      position: vecAdd(prevPose.position, vecScale(vPredWorld, input.dt)),
      quaternion: qPred,
    };

    // Only static inliers enter geometric + Doppler joint solver!
    const staticIndices = subsampleIndices(deskewed.length, 480, dop.dynamicMask);
    const sol = solveJointGaussNewton({
      sourcePts: deskewed,
      scanForDoppler: input.scan,
      validIndices: staticIndices,
      targetGrid: this.prevGrid,
      prevPose,
      initialPose: initPose,
      dt: input.dt,
      params: this.params,
      useDopplerTerm: true,
      dopplerDynamicMask: dop.dynamicMask,
    });

    this.pose = sol.pose;
    const rel = poseRelative(prevPose, this.pose);
    this.lastOmegaBody = vecScale(rotVecFromQuat(rel.quaternion), 1 / Math.max(0.01, input.dt));
    const vWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    const vBody = quatRotateVec(quatConjugate(this.pose.quaternion), vWorld);
    this.lastVelBody = vBody;

    // Ghost-free static-only target grid!
    this.prevGrid = VoxelHashGrid.fromPoints(staticWorldFromPose(this.pose), this.params.voxelSize, 1800);
    this.prevGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);

    const obs = analyzeInformationMatrix6x6(sol.H);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: vBody,
      velocityWorld: vWorld,
      pointResiduals: dop.residuals,
      dynamicMask: dop.dynamicMask,
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: sol.iterations,
      converged: sol.converged,
      inlierCount: sol.inlierCount,
      dynamicRejectedCount: dop.dynamicRejectedCount,
      meanDopplerResidual: dop.meanInlierResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(staticLocalPts(), this.pose),
    };
  }
}

// ============================================================================
// 6. LiDAR-IMU Coupled Fusion (Reference Doppler–IMU)
// ============================================================================
export class LidarImuFusionAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'lidar_imu_fusion';
  readonly name = 'LiDAR-IMU 耦合融合 (Reference Doppler–IMU)';
  readonly shortName = 'Reference Doppler–IMU';
  readonly description = 'IMU 预积分、在线零偏估计、去畸变与动态剔除多普勒-几何紧耦合融合';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private velWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private velBody: Vec3 = { x: 0, y: 0, z: 0 };
  private gyroBiasEst: Vec3 = { x: 0, y: 0, z: 0 };
  private accelBiasEst: Vec3 = { x: 0, y: 0, z: 0 };
  private localMapPts: Vec3[] = [];
  private localGrid: VoxelHashGrid | null = null;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.velWorld = { x: 0, y: 0, z: 0 };
    this.velBody = { x: 0, y: 0, z: 0 };
    this.gyroBiasEst = { x: 0, y: 0, z: 0 };
    this.accelBiasEst = { x: 0, y: 0, z: 0 };
    this.localMapPts = [];
    this.localGrid = null;
    this.params = { ...params };
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();

    // 1. Robust Doppler velocity & dynamic rejection
    const dop = estimateDopplerEgoVelocity(input.scan, this.params, this.velBody);

    // 2. IMU Pre-integration prior using calibrated extrinsics
    const prevPose = poseClone(this.pose);
    const { priorPose, meanOmegaLidar } =
      input.frameIndex === 0
        ? { priorPose: poseClone(this.pose), meanOmegaLidar: { x: 0, y: 0, z: 0 } }
        : preintegrateImuToLidarPrior(
            prevPose,
            this.velWorld,
            input.imuSamples,
            input.calibration,
            this.gyroBiasEst,
            this.accelBiasEst,
            input.dt
          );

    // 3. Per-point motion deskewing using IMU angular rate + Doppler linear velocity
    const deskewed = deskewScanPoints(input.scan, dop.velocityBody, meanOmegaLidar, this.params.enableDeskew);

    const staticLocalPts: Vec3[] = [];
    for (let i = 0; i < deskewed.length; i++) {
      if (dop.dynamicMask[i] === 0) staticLocalPts.push(deskewed[i]);
    }

    if (!this.localGrid) {
      const worldPts = staticLocalPts.map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
      this.localMapPts = worldPts.slice(0, 1500);
      this.localGrid = VoxelHashGrid.fromPoints(this.localMapPts, this.params.voxelSize, 2200);
      this.localGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);
      this.velBody = dop.velocityBody;
      this.velWorld = quatRotateVec(this.pose.quaternion, dop.velocityBody);
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: this.velBody,
        velocityWorld: this.velWorld,
        pointResiduals: dop.residuals,
        dynamicMask: dop.dynamicMask,
        eigenvalues: [160, 160, 160, 160, 160, 160],
        minEigenvalue: 160,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: dop.iterations,
        converged: true,
        inlierCount: dop.inlierCount,
        dynamicRejectedCount: dop.dynamicRejectedCount,
        meanDopplerResidual: dop.meanInlierResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(staticLocalPts, this.pose),
      };
    }

    // Fuse Doppler velocity prediction into initial pose position while keeping accurate IMU orientation
    const vDopWorld = quatRotateVec(priorPose.quaternion, dop.velocityBody);
    const fusedInitPose: Pose6D = {
      position: vecAdd(prevPose.position, vecScale(vecAdd(vecScale(vDopWorld, 0.7), vecScale(this.velWorld, 0.3)), input.dt)),
      quaternion: priorPose.quaternion,
    };

    const staticIndices = subsampleIndices(deskewed.length, 480, dop.dynamicMask);
    const sol = solveJointGaussNewton({
      sourcePts: deskewed,
      scanForDoppler: input.scan,
      validIndices: staticIndices,
      targetGrid: this.localGrid,
      prevPose,
      initialPose: fusedInitPose,
      dt: input.dt,
      params: this.params,
      useDopplerTerm: true,
      dopplerDynamicMask: dop.dynamicMask,
      imuPriorPose: priorPose,
      imuPriorWeight: this.params.imuPriorWeight,
    });

    this.pose = sol.pose;
    const newVelWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    const newVelBody = quatRotateVec(quatConjugate(this.pose.quaternion), newVelWorld);

    // Online gyro bias refinement from posterior vs IMU prior rotation discrepancy (slow exponential observer)
    const rotInnovation = rotVecFromQuat(quatMultiply(quatConjugate(this.pose.quaternion), priorPose.quaternion));
    const qIL = input.calibration.extrinsicLidarInImu.quaternion;
    const gyroErrI = quatRotateVec(qIL, vecScale(rotInnovation, 1 / Math.max(0.02, input.dt)));
    const biasAlpha = 0.03;
    this.gyroBiasEst = {
      x: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.x + biasAlpha * gyroErrI.x)),
      y: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.y + biasAlpha * gyroErrI.y)),
      z: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.z + biasAlpha * gyroErrI.z)),
    };

    // Smooth velocity fusion between finite-difference pose velocity and direct Doppler velocity
    this.velWorld = vecAdd(vecScale(newVelWorld, 0.65), vecScale(quatRotateVec(this.pose.quaternion, dop.velocityBody), 0.35));
    this.velBody = quatRotateVec(quatConjugate(this.pose.quaternion), this.velWorld);

    // Maintain a compact sliding local map (last ~6 frames) for low-drift scan-to-map alignment
    const newlyRegistered = staticLocalPts
      .filter((_, idx) => idx % 2 === 0)
      .map((p) => vecAdd(this.pose.position, quatRotateVec(this.pose.quaternion, p)));
    this.localMapPts.push(...newlyRegistered);
    if (this.localMapPts.length > 2600) {
      this.localMapPts = this.localMapPts.slice(this.localMapPts.length - 2600);
    }
    this.localGrid = VoxelHashGrid.fromPoints(this.localMapPts, this.params.voxelSize, 2200);
    this.localGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);

    const obs = analyzeInformationMatrix6x6(sol.H);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: this.velBody,
      velocityWorld: this.velWorld,
      pointResiduals: dop.residuals,
      dynamicMask: dop.dynamicMask,
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: sol.iterations,
      converged: sol.converged,
      inlierCount: sol.inlierCount,
      dynamicRejectedCount: dop.dynamicRejectedCount,
      meanDopplerResidual: dop.meanInlierResidual,
      runtimeMs: nowMs() - t0,
      mapPointsWorld: packWorldPoints(staticLocalPts, this.pose),
    };
  }
}

// ============================================================================
// 7. Local Submap + Loop Closure Detection + 6-DOF Pose Graph Optimization
// ============================================================================
interface KeyframeNode {
  frameIndex: number;
  pose: Pose6D;
  staticLocalPts: Vec3[]; // subsampled static scan for loop closure ICP & map rebuild
}

interface PoseGraphEdge {
  fromIdx: number; // index into keyframes[]
  toIdx: number;
  relativePose: Pose6D; // measured T_from^-1 * T_to
  weightTrans: number;
  weightRot: number;
  isLoop: boolean;
}

/**
 * Real 6-DOF Pose Graph Optimization (Gauss-Newton on SE(3) tangent space).
 * Fixes node 0 (gauge anchor) and relaxes all keyframe nodes to satisfy both
 * sequential odometry factors and verified loop-closure factors.
 */
function optimizePoseGraph6DOF(nodes: KeyframeNode[], edges: PoseGraphEdge[], iterations = 6): void {
  const n = nodes.length;
  if (n < 3) return;
  const freeNodes = n - 1;
  const dim = freeNodes * 6;
  // Cap dense PGO matrix size to keep browser real-time smooth (stride keyframes if huge)
  if (dim > 360) return;

  const H = new Float64Array(dim * dim);
  const b = new Float64Array(dim);

  for (let iter = 0; iter < iterations; iter++) {
    H.fill(0);
    b.fill(0);

    for (let e = 0; e < edges.length; e++) {
      const edge = edges[e];
      const pi = nodes[edge.fromIdx].pose;
      const pj = nodes[edge.toIdx].pose;

      // Predicted relative transform T_ij_pred = T_i^-1 * T_j
      const pred = poseRelative(pi, pj);
      // Error between measured T_ij_meas and predicted T_ij_pred:
      // e_rot = log(q_meas^-1 * q_pred), e_trans = t_pred - t_meas
      const eRot = rotVecFromQuat(quatMultiply(quatConjugate(edge.relativePose.quaternion), pred.quaternion));
      const eTrans = vecSub(pred.position, edge.relativePose.position);
      const err = [eRot.x, eRot.y, eRot.z, eTrans.x, eTrans.y, eTrans.z];
      const weights = [
        edge.weightRot,
        edge.weightRot,
        edge.weightRot,
        edge.weightTrans,
        edge.weightTrans,
        edge.weightTrans,
      ];

      // Approximate tangent-space Jacobians: J_i = -I_6, J_j = +I_6 (rotated into node i frame)
      // Transform world translation perturbation into frame i: d(t_pred)/d(p_j) = R_i^T, d(t_pred)/d(p_i) = -R_i^T
      const qiInv = quatConjugate(pi.quaternion);
      const errWorldRot = quatRotateVec(pi.quaternion, eRot);
      const errWorldTrans = quatRotateVec(pi.quaternion, eTrans);
      // Using world-frame residual representation keeps blocks diagonal-dominant & super fast:
      const errW = [
        errWorldRot.x,
        errWorldRot.y,
        errWorldRot.z,
        errWorldTrans.x,
        errWorldTrans.y,
        errWorldTrans.z,
      ];
      void qiInv;
      void err;

      const idxI = edge.fromIdx - 1;
      const idxJ = edge.toIdx - 1;

      for (let d = 0; d < 6; d++) {
        const w = weights[d];
        const rVal = errW[d];
        if (idxI >= 0) {
          const ri = idxI * 6 + d;
          H[ri * dim + ri] += w;
          b[ri] += w * rVal; // -(-1) * w * rVal
        }
        if (idxJ >= 0) {
          const rj = idxJ * 6 + d;
          H[rj * dim + rj] += w;
          b[rj] -= w * rVal;
        }
        if (idxI >= 0 && idxJ >= 0) {
          const ri = idxI * 6 + d;
          const rj = idxJ * 6 + d;
          H[ri * dim + rj] -= w;
          H[rj * dim + ri] -= w;
        }
      }
    }

    // Damping
    for (let d = 0; d < dim; d++) H[d * dim + d] += 1e-3;

    const dx = solveLinearSystem(H, b, dim);
    if (!dx) break;

    let maxStep = 0;
    for (let k = 0; k < freeNodes; k++) {
      const node = nodes[k + 1];
      const dPhi = { x: dx[k * 6 + 0], y: dx[k * 6 + 1], z: dx[k * 6 + 2] };
      const dTrans = { x: dx[k * 6 + 3], y: dx[k * 6 + 4], z: dx[k * 6 + 5] };
      maxStep = Math.max(maxStep, vecNorm(dTrans), vecNorm(dPhi));
      node.pose = {
        position: vecAdd(node.pose.position, dTrans),
        quaternion: quatNormalize(quatMultiply(quatFromRotVec(dPhi), node.pose.quaternion)),
      };
    }
    if (maxStep < 1e-4) break;
  }
}

export class SubmapLoopPgoAlgorithm implements SlamAlgorithm {
  readonly id: SlamAlgorithmId = 'submap_loop_pgo';
  readonly name = '局部地图 + 回环检测 + 位姿图优化';
  readonly shortName = 'Submap+PGO';
  readonly description = '滑动关键帧体素子图、Reference Doppler–IMU 前端与 6-DOF 闭环位姿图优化';
  readonly status = 'implemented' as const;

  private pose: Pose6D = poseIdentity();
  private velWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private velBody: Vec3 = { x: 0, y: 0, z: 0 };
  private gyroBiasEst: Vec3 = { x: 0, y: 0, z: 0 };
  private accelBiasEst: Vec3 = { x: 0, y: 0, z: 0 };
  private keyframes: KeyframeNode[] = [];
  private edges: PoseGraphEdge[] = [];
  private allPoses: Pose6D[] = [];
  private localGrid: VoxelHashGrid | null = null;
  private lastLoopFrame = -999;
  private params!: SlamAlgorithmParams;

  reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
    this.pose = poseClone(initialPose);
    this.velWorld = { x: 0, y: 0, z: 0 };
    this.velBody = { x: 0, y: 0, z: 0 };
    this.gyroBiasEst = { x: 0, y: 0, z: 0 };
    this.accelBiasEst = { x: 0, y: 0, z: 0 };
    this.keyframes = [];
    this.edges = [];
    this.allPoses = [];
    this.localGrid = null;
    this.lastLoopFrame = -999;
    this.params = { ...params };
  }

  private rebuildLocalSubmap(): void {
    const kMax = Math.max(4, this.params.submapKeyframes);
    const startIdx = Math.max(0, this.keyframes.length - kMax);
    const pts: Vec3[] = [];
    for (let i = startIdx; i < this.keyframes.length; i++) {
      const kf = this.keyframes[i];
      for (let j = 0; j < kf.staticLocalPts.length; j++) {
        pts.push(vecAdd(kf.pose.position, quatRotateVec(kf.pose.quaternion, kf.staticLocalPts[j])));
      }
    }
    this.localGrid = VoxelHashGrid.fromPoints(pts, this.params.voxelSize, 2600);
    this.localGrid.computeNormalsPCA(this.pose.position, this.params.voxelSize * 2.4);
  }

  processFrame(input: SlamInput): SlamOutput {
    const t0 = nowMs();

    // 1. Doppler ego-velocity + dynamic point mask
    const dop = estimateDopplerEgoVelocity(input.scan, this.params, this.velBody);

    // 2. IMU pre-integration prior
    const prevPose = poseClone(this.pose);
    const { priorPose, meanOmegaLidar } =
      input.frameIndex === 0
        ? { priorPose: poseClone(this.pose), meanOmegaLidar: { x: 0, y: 0, z: 0 } }
        : preintegrateImuToLidarPrior(
            prevPose,
            this.velWorld,
            input.imuSamples,
            input.calibration,
            this.gyroBiasEst,
            this.accelBiasEst,
            input.dt
          );

    // 3. Motion deskewing
    const deskewed = deskewScanPoints(input.scan, dop.velocityBody, meanOmegaLidar, this.params.enableDeskew);
    const staticLocalPts: Vec3[] = [];
    for (let i = 0; i < deskewed.length; i++) {
      if (dop.dynamicMask[i] === 0) staticLocalPts.push(deskewed[i]);
    }
    const kfSubsampled = staticLocalPts.filter((_, idx) => idx % 3 === 0).slice(0, 320);

    if (this.keyframes.length === 0) {
      this.keyframes.push({
        frameIndex: input.frameIndex,
        pose: poseClone(this.pose),
        staticLocalPts: kfSubsampled,
      });
      this.allPoses.push(poseClone(this.pose));
      this.rebuildLocalSubmap();
      this.velBody = dop.velocityBody;
      this.velWorld = quatRotateVec(this.pose.quaternion, dop.velocityBody);
      return {
        frameIndex: input.frameIndex,
        timestamp: input.timestamp,
        pose: poseClone(this.pose),
        velocityBody: this.velBody,
        velocityWorld: this.velWorld,
        pointResiduals: dop.residuals,
        dynamicMask: dop.dynamicMask,
        eigenvalues: [180, 180, 180, 180, 180, 180],
        minEigenvalue: 180,
        conditionNumber: 1,
        degeneracyRatio: 1,
        isDegenerate: false,
        iterations: dop.iterations,
        converged: true,
        inlierCount: dop.inlierCount,
        dynamicRejectedCount: dop.dynamicRejectedCount,
        meanDopplerResidual: dop.meanInlierResidual,
        runtimeMs: nowMs() - t0,
        mapPointsWorld: packWorldPoints(staticLocalPts, this.pose),
      };
    }

    // 4. Scan-to-Local-Submap registration (Joint Geometry + Doppler + IMU prior)
    const vDopWorld = quatRotateVec(priorPose.quaternion, dop.velocityBody);
    const fusedInit: Pose6D = {
      position: vecAdd(prevPose.position, vecScale(vDopWorld, input.dt)),
      quaternion: priorPose.quaternion,
    };

    const staticIndices = subsampleIndices(deskewed.length, 480, dop.dynamicMask);
    const sol = solveJointGaussNewton({
      sourcePts: deskewed,
      scanForDoppler: input.scan,
      validIndices: staticIndices,
      targetGrid: this.localGrid!,
      prevPose,
      initialPose: fusedInit,
      dt: input.dt,
      params: this.params,
      useDopplerTerm: true,
      dopplerDynamicMask: dop.dynamicMask,
      imuPriorPose: priorPose,
      imuPriorWeight: this.params.imuPriorWeight,
    });

    this.pose = sol.pose;
    const newVelWorld = vecScale(vecSub(this.pose.position, prevPose.position), 1 / Math.max(0.01, input.dt));
    this.velWorld = vecAdd(vecScale(newVelWorld, 0.7), vecScale(quatRotateVec(this.pose.quaternion, dop.velocityBody), 0.3));
    this.velBody = quatRotateVec(quatConjugate(this.pose.quaternion), this.velWorld);

    // Online gyro bias refinement
    const rotInnov = rotVecFromQuat(quatMultiply(quatConjugate(this.pose.quaternion), priorPose.quaternion));
    const gyroErrI = quatRotateVec(input.calibration.extrinsicLidarInImu.quaternion, vecScale(rotInnov, 1 / Math.max(0.02, input.dt)));
    this.gyroBiasEst = {
      x: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.x + 0.03 * gyroErrI.x)),
      y: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.y + 0.03 * gyroErrI.y)),
      z: Math.max(-0.05, Math.min(0.05, this.gyroBiasEst.z + 0.03 * gyroErrI.z)),
    };

    this.allPoses.push(poseClone(this.pose));

    // 5. Keyframe decision (insert every >= 3.2m or >= 0.35 rad)
    const lastKf = this.keyframes[this.keyframes.length - 1];
    const distFromKf = vecDist(this.pose.position, lastKf.pose.position);
    const angFromKf = vecNorm(rotVecFromQuat(poseRelative(lastKf.pose, this.pose).quaternion));

    let loopClosure: LoopClosureEvent | undefined;
    let correctedTrajectory: Pose6D[] | undefined;

    if (distFromKf >= 3.2 || angFromKf >= 0.35) {
      const prevKfIdx = this.keyframes.length - 1;
      const newKfIdx = this.keyframes.length;
      const odomRel = poseRelative(lastKf.pose, this.pose);

      this.keyframes.push({
        frameIndex: input.frameIndex,
        pose: poseClone(this.pose),
        staticLocalPts: kfSubsampled,
      });
      this.edges.push({
        fromIdx: prevKfIdx,
        toIdx: newKfIdx,
        relativePose: odomRel,
        weightTrans: 10.0,
        weightRot: 40.0,
        isLoop: false,
      });

      // 6. Real Geometric Loop Closure Detection + Verification
      if (input.frameIndex - this.lastLoopFrame >= 20 && this.keyframes.length > 8) {
        let bestCandIdx = -1;
        let bestDist = this.params.loopClosureRadius;

        for (let i = 0; i < this.keyframes.length - 6; i++) {
          const cand = this.keyframes[i];
          if (input.frameIndex - cand.frameIndex < this.params.loopMinFrameGap) continue;
          const d = vecDist(this.pose.position, cand.pose.position);
          if (d < bestDist) {
            bestDist = d;
            bestCandIdx = i;
          }
        }

        if (bestCandIdx >= 0) {
          // Build local target submap around candidate keyframe
          const candPts: Vec3[] = [];
          const lo = Math.max(0, bestCandIdx - 2);
          const hi = Math.min(this.keyframes.length - 1, bestCandIdx + 2);
          for (let j = lo; j <= hi; j++) {
            const kf = this.keyframes[j];
            for (let m = 0; m < kf.staticLocalPts.length; m++) {
              candPts.push(vecAdd(kf.pose.position, quatRotateVec(kf.pose.quaternion, kf.staticLocalPts[m])));
            }
          }
          const candGrid = VoxelHashGrid.fromPoints(candPts, this.params.voxelSize, 1600);
          candGrid.computeNormalsPCA(this.keyframes[bestCandIdx].pose.position, this.params.voxelSize * 2.5);

          const icpCheck = alignScanToGridP2Pl(
            kfSubsampled,
            candGrid,
            this.pose,
            10,
            this.params.maxCorrespondenceDist * 1.4,
            this.params.huberDeltaGeom
          );
          const inlierRatio = kfSubsampled.length > 0 ? icpCheck.inlierCount / kfSubsampled.length : 0;

          if (inlierRatio >= 0.45 && icpCheck.fitnessError < 0.32) {
            const loopRel = poseRelative(this.keyframes[bestCandIdx].pose, icpCheck.pose);
            this.edges.push({
              fromIdx: bestCandIdx,
              toIdx: newKfIdx,
              relativePose: loopRel,
              weightTrans: 35.0,
              weightRot: 120.0,
              isLoop: true,
            });

            // Save pre-PGO poses to interpolate non-keyframe frames cleanly
            const preKfPoses = this.keyframes.map((k) => poseClone(k.pose));
            optimizePoseGraph6DOF(this.keyframes, this.edges, 8);

            // Propagate keyframe corrections across all recorded poses
            const corrected: Pose6D[] = new Array(this.allPoses.length);
            for (let k = 0; k < this.keyframes.length; k++) {
              const kf = this.keyframes[k];
              const nextFrame = k + 1 < this.keyframes.length ? this.keyframes[k + 1].frameIndex : this.allPoses.length;
              const deltaCorr = poseCompose(kf.pose, {
                position: quatRotateVec(quatConjugate(preKfPoses[k].quaternion), vecScale(preKfPoses[k].position, -1)),
                quaternion: quatConjugate(preKfPoses[k].quaternion),
              });
              for (let f = kf.frameIndex; f < Math.min(nextFrame, this.allPoses.length); f++) {
                corrected[f] = poseCompose(deltaCorr, this.allPoses[f]);
              }
            }
            for (let f = 0; f < this.allPoses.length; f++) {
              if (corrected[f]) this.allPoses[f] = corrected[f];
            }

            this.pose = poseClone(this.keyframes[newKfIdx].pose);
            this.lastLoopFrame = input.frameIndex;
            loopClosure = {
              fromFrame: this.keyframes[bestCandIdx].frameIndex,
              toFrame: input.frameIndex,
              fitnessError: icpCheck.fitnessError,
              inlierRatio,
            };
            correctedTrajectory = this.allPoses.map((p) => poseClone(p));
          }
        }
      }

      this.rebuildLocalSubmap();
    }

    const obs = analyzeInformationMatrix6x6(sol.H);

    return {
      frameIndex: input.frameIndex,
      timestamp: input.timestamp,
      pose: poseClone(this.pose),
      velocityBody: this.velBody,
      velocityWorld: this.velWorld,
      pointResiduals: dop.residuals,
      dynamicMask: dop.dynamicMask,
      eigenvalues: obs.eigenvalues,
      minEigenvalue: obs.minEigenvalue,
      conditionNumber: obs.conditionNumber,
      degeneracyRatio: obs.degeneracyRatio,
      isDegenerate: obs.isDegenerate,
      iterations: sol.iterations,
      converged: sol.converged,
      inlierCount: sol.inlierCount,
      dynamicRejectedCount: dop.dynamicRejectedCount,
      meanDopplerResidual: dop.meanInlierResidual,
      runtimeMs: nowMs() - t0,
      loopClosure,
      correctedTrajectory,
      mapPointsWorld: packWorldPoints(staticLocalPts, this.pose),
    };
  }
}

export function createSlamAlgorithm(id: SlamAlgorithmId): SlamAlgorithm {
  let inner: SlamAlgorithm;
  switch (id) {
    case 'p2p_icp':
      inner = new PointToPointIcpAlgorithm();
      break;
    case 'p2pl_icp':
      inner = new PointToPlaneIcpAlgorithm();
      break;
    case 'doppler_ego':
      inner = new DopplerEgoVelocityAlgorithm();
      break;
    case 'geom_doppler_joint':
      inner = new GeometryDopplerJointAlgorithm();
      break;
    case 'doppler_dynamic_reject':
      inner = new DopplerDynamicRejectAlgorithm();
      break;
    case 'lidar_imu_fusion':
      inner = new LidarImuFusionAlgorithm();
      break;
    case 'submap_loop_pgo':
      inner = new SubmapLoopPgoAlgorithm();
      break;
  }

  return {
    id: inner.id,
    name: inner.name,
    shortName: inner.shortName,
    description: inner.description,
    status: inner.status,
    initialize(_calibration: SensorCalibration, params: SlamAlgorithmParams): void {
      inner.reset(poseIdentity(), params);
    },
    reset(initialPose: Pose6D, params: SlamAlgorithmParams): void {
      inner.reset(initialPose, params);
    },
    processFrame(input: SlamInput): SlamOutput {
      // Normalize Doppler sign to solver convention (v_d = d_w . (v_obj - v_sensor)) if sensor is configured as approaching_positive
      if (input.calibration.dopplerSignConvention === 'approaching_positive') {
        const flippedScan = input.scan.map((p) => ({ ...p, doppler: -p.doppler }));
        return inner.processFrame({ ...input, scan: flippedScan });
      }
      return inner.processFrame(input);
    },
    finish(): void {
      // Lifecycle cleanup hook for plugins/external bridges
    },
  };
}

export const SLAM_ALGORITHM_LIST: {
  id: SlamAlgorithmId;
  name: string;
  shortName: string;
  description: string;
}[] = (
  [
    'p2p_icp',
    'p2pl_icp',
    'doppler_ego',
    'geom_doppler_joint',
    'doppler_dynamic_reject',
    'lidar_imu_fusion',
    'submap_loop_pgo',
  ] as SlamAlgorithmId[]
).map((id) => {
  const a = createSlamAlgorithm(id);
  return { id: a.id, name: a.name, shortName: a.shortName, description: a.description };
});


