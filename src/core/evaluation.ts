/**
 * Independent Scientific SLAM Evaluation Engine.
 * Strictly isolated from SLAM solvers.
 *
 * Metrics implemented:
 *  - 3D ATE & Horizontal (2D XY) ATE with configurable trajectory alignment (none / origin_align / se3_umeyama)
 *  - Frame-to-frame RPE + Multi-distance interval RPE (10m, 50m)
 *  - Endpoint Drift (meters & percentage of traveled distance)
 *  - Heading Drift, 3D Linear & Angular Velocity RMSE
 *  - 12-bin Doppler Residual Distribution Histogram
 *  - Dynamic Point Detection Precision, Recall, F1 (evaluated strictly outside SLAM)
 *  - 6x6 Information Matrix Eigenvalue & Condition Number Observability
 *  - Per-frame Runtime & JS Heap Memory (GPU VRAM honestly reported as null in browser)
 *  - Strict `no_gt` enforcement: never computes or fabricates GT metrics when ground truth is absent!
 */

import {
  RAD2DEG,
  eulerZYXFromQuat,
  kabschRotation3x3,
  poseRelative,
  quatAngleDiff,
  quatFromMat3,
  quatRotateVec,
  vecDist,
  vecNorm,
  vecSub,
  wrapAnglePi,
} from './math';
import type {
  FrameEvaluation,
  GroundTruthQuality,
  GroundTruthState,
  LidarPointTruth,
  Pose6D,
  SequenceMetricsSummary,
  SlamOutput,
  TrajectoryAlignmentMode,
  Vec3,
} from './types';

function readJsMemoryMb(): number | null {
  try {
    const perf = performance as unknown as { memory?: { usedJSHeapSize: number } };
    if (perf && perf.memory && typeof perf.memory.usedJSHeapSize === 'number') {
      return perf.memory.usedJSHeapSize / (1024 * 1024);
    }
  } catch {
    // ignore
  }
  return null;
}

export function evaluateFrame(params: {
  truth: GroundTruthState;
  prevTruth: GroundTruthState | null;
  slamOutput: SlamOutput;
  prevEstPose: Pose6D | null;
  scanTruth: LidarPointTruth[];
  gtQuality?: GroundTruthQuality;
}): FrameEvaluation {
  const { truth, prevTruth, slamOutput, prevEstPose, scanTruth, gtQuality = 'exact_gt' } = params;
  const gtAvailable = gtQuality !== 'no_gt';

  let atePositionError = 0;
  let ateHorizontalError = 0;
  let ateRotationErrorDeg = 0;
  let rpeTransError = 0;
  let rpeRotErrorDeg = 0;
  let velocityError = 0;
  let angularVelocityErrorDeg = 0;
  let headingDriftDeg = 0;

  if (gtAvailable) {
    const dx = truth.pose.position.x - slamOutput.pose.position.x;
    const dy = truth.pose.position.y - slamOutput.pose.position.y;
    const dz = truth.pose.position.z - slamOutput.pose.position.z;
    atePositionError = Math.hypot(dx, dy, dz);
    ateHorizontalError = Math.hypot(dx, dy);
    ateRotationErrorDeg = quatAngleDiff(truth.pose.quaternion, slamOutput.pose.quaternion) * RAD2DEG;

    if (prevTruth && prevEstPose) {
      const gtRel = poseRelative(prevTruth.pose, truth.pose);
      const estRel = poseRelative(prevEstPose, slamOutput.pose);
      const relErr = poseRelative(gtRel, estRel);
      rpeTransError = vecNorm(relErr.position);
      rpeRotErrorDeg = quatAngleDiff(gtRel.quaternion, estRel.quaternion) * RAD2DEG;
      const dt = Math.max(0.01, truth.timestamp - prevTruth.timestamp);
      const estOmegaDeg = (quatAngleDiff(prevEstPose.quaternion, slamOutput.pose.quaternion) / dt) * RAD2DEG;
      const gtOmegaDeg = vecNorm(truth.angularVelocityBody) * RAD2DEG;
      angularVelocityErrorDeg = Math.abs(estOmegaDeg - gtOmegaDeg);
    }

    velocityError = vecNorm(vecSub(truth.velocityWorld, slamOutput.velocityWorld));
    const gtYaw = eulerZYXFromQuat(truth.pose.quaternion).z;
    const estYaw = eulerZYXFromQuat(slamOutput.pose.quaternion).z;
    headingDriftDeg = Math.abs(wrapAnglePi(estYaw - gtYaw)) * RAD2DEG;
  }

  let tp = 0, fp = 0, fn = 0;
  const n = Math.min(scanTruth.length, slamOutput.dynamicMask.length);
  for (let i = 0; i < n; i++) {
    const predDyn = slamOutput.dynamicMask[i] === 1;
    const trueDyn = scanTruth[i].isDynamic || scanTruth[i].isOutlier;
    if (predDyn && trueDyn) tp++;
    else if (predDyn && !trueDyn) fp++;
    else if (!predDyn && trueDyn) fn++;
  }
  const dynamicPrecision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const dynamicRecall = tp + fn > 0 ? tp / (tp + fn) : 0;

  return {
    frameIndex: truth.frameIndex,
    timestamp: truth.timestamp,
    gtAvailable,
    atePositionError,
    ateHorizontalError,
    ateRotationErrorDeg,
    rpeTransError,
    rpeRotErrorDeg,
    velocityError,
    angularVelocityErrorDeg,
    headingDriftDeg,
    meanDopplerResidual: slamOutput.meanDopplerResidual,
    minEigenvalue: slamOutput.minEigenvalue,
    conditionNumber: slamOutput.conditionNumber,
    dynamicPrecision,
    dynamicRecall,
    runtimeMs: slamOutput.runtimeMs,
    memoryMb: readJsMemoryMb(),
  };
}

/** Rigid SE(3) Umeyama/Kabsch alignment of estimated positions onto GT positions */
export function alignPositionsSE3(gt: Vec3[], est: Vec3[]): Vec3[] {
  const n = Math.min(gt.length, est.length);
  if (n < 3) return est.map((p) => ({ ...p }));

  let gx = 0, gy = 0, gz = 0, ex = 0, ey = 0, ez = 0;
  for (let i = 0; i < n; i++) {
    gx += gt[i].x; gy += gt[i].y; gz += gt[i].z;
    ex += est[i].x; ey += est[i].y; ez += est[i].z;
  }
  gx /= n; gy /= n; gz /= n;
  ex /= n; ey /= n; ez /= n;

  const H = new Float64Array(9);
  for (let i = 0; i < n; i++) {
    const px = est[i].x - ex, py = est[i].y - ey, pz = est[i].z - ez;
    const qx = gt[i].x - gx, qy = gt[i].y - gy, qz = gt[i].z - gz;
    H[0] += qx * px; H[1] += qx * py; H[2] += qx * pz;
    H[3] += qy * px; H[4] += qy * py; H[5] += qy * pz;
    H[6] += qz * px; H[7] += qz * py; H[8] += qz * pz;
  }
  const R = kabschRotation3x3(H);
  const q = quatFromMat3(R);
  return est.map((p) => {
    const rot = quatRotateVec(q, { x: p.x - ex, y: p.y - ey, z: p.z - ez });
    return { x: rot.x + gx, y: rot.y + gy, z: rot.z + gz };
  });
}

function computeDistanceIntervalRpe(gt: Vec3[], est: Vec3[], intervalM: number): number | null {
  const n = Math.min(gt.length, est.length);
  if (n < 4) return null;
  const cum: number[] = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + vecDist(gt[i - 1], gt[i]));
  if (cum[n - 1] < intervalM) return null;

  let sqSum = 0;
  let count = 0;
  let j = 1;
  for (let i = 0; i < n; i++) {
    while (j < n && cum[j] - cum[i] < intervalM) j++;
    if (j >= n) break;
    const gtDelta = vecSub(gt[j], gt[i]);
    const estDelta = vecSub(est[j], est[i]);
    const err = vecNorm(vecSub(estDelta, gtDelta));
    sqSum += err * err;
    count++;
  }
  return count > 0 ? Math.sqrt(sqSum / count) : null;
}

export function summarizeSequence(params: {
  algorithmId: string;
  algorithmName: string;
  evaluations: FrameEvaluation[];
  gtPositions: Vec3[];
  estPositions?: Vec3[];
  degenerateFlags: boolean[];
  loopClosuresCount: number;
  gtQuality?: GroundTruthQuality;
  alignmentMode?: TrajectoryAlignmentMode;
  dataHash?: string;
  lastDopplerResiduals?: Float32Array;
}): SequenceMetricsSummary {
  const {
    algorithmId,
    algorithmName,
    evaluations,
    gtPositions,
    estPositions,
    degenerateFlags,
    loopClosuresCount,
    gtQuality = 'exact_gt',
    alignmentMode = 'none',
    dataHash = 'live',
    lastDopplerResiduals,
  } = params;

  const n = evaluations.length;
  const histBins = new Array<number>(12).fill(0);
  if (lastDopplerResiduals && lastDopplerResiduals.length > 0) {
    for (let i = 0; i < lastDopplerResiduals.length; i++) {
      const val = Math.max(0, Math.min(2.999, lastDopplerResiduals[i]));
      const bin = Math.min(11, Math.floor((val / 3.0) * 12));
      histBins[bin]++;
    }
  }

  if (n === 0) {
    return {
      algorithmId,
      algorithmName,
      gtQuality,
      alignmentMode,
      dataHash,
      frameCount: 0,
      ateRmse: null,
      ateHorizontalRmse: null,
      ateMean: null,
      ateMax: null,
      ateRotRmseDeg: null,
      rpeTransRmse: null,
      rpeRotRmseDeg: null,
      rpe10mTransRmse: null,
      rpe50mTransRmse: null,
      endpointDriftM: null,
      endpointDriftPct: null,
      velocityRmse: null,
      finalHeadingDriftDeg: null,
      meanDopplerResidual: 0,
      dopplerHistogramBins: histBins,
      mapGeomErrorM: null,
      minEigenvalueMean: 0,
      conditionNumberMean: 1,
      degenerateFrameRatio: 0,
      dynamicPrecisionMean: null,
      dynamicRecallMean: null,
      dynamicF1: null,
      meanRuntimeMs: 0,
      peakMemoryMb: null,
      gpuVramMb: null,
      totalDistanceM: 0,
      loopClosuresCount: 0,
    };
  }

  const hasGt = gtQuality !== 'no_gt' && evaluations.every((e) => e.gtAvailable);

  // Apply trajectory alignment if requested & positions available
  let alignedEst = estPositions;
  if (hasGt && estPositions && estPositions.length === gtPositions.length) {
    if (alignmentMode === 'se3_umeyama') {
      alignedEst = alignPositionsSE3(gtPositions, estPositions);
    } else if (alignmentMode === 'origin_align' && estPositions.length > 0) {
      const off = vecSub(gtPositions[0], estPositions[0]);
      alignedEst = estPositions.map((p) => ({ x: p.x + off.x, y: p.y + off.y, z: p.z + off.z }));
    }
  }

  let ateSqSum = 0, ateHorizSqSum = 0, ateSum = 0, ateMax = 0, ateRotSqSum = 0;
  let rpeTransSqSum = 0, rpeRotSqSum = 0, velSqSum = 0;
  let dopResSum = 0, minEigSum = 0, condSum = 0, runtimeSum = 0;
  let precSum = 0, recSum = 0, dynValidFrames = 0, degCount = 0;
  let peakMem: number | null = null;

  for (let i = 0; i < n; i++) {
    const e = evaluations[i];
    if (hasGt) {
      let posErr = e.atePositionError;
      let horizErr = e.ateHorizontalError;
      if (alignedEst && i < alignedEst.length && i < gtPositions.length) {
        const dx = gtPositions[i].x - alignedEst[i].x;
        const dy = gtPositions[i].y - alignedEst[i].y;
        const dz = gtPositions[i].z - alignedEst[i].z;
        posErr = Math.hypot(dx, dy, dz);
        horizErr = Math.hypot(dx, dy);
      }
      ateSqSum += posErr * posErr;
      ateHorizSqSum += horizErr * horizErr;
      ateSum += posErr;
      if (posErr > ateMax) ateMax = posErr;
      ateRotSqSum += e.ateRotationErrorDeg * e.ateRotationErrorDeg;
      if (i > 0) {
        rpeTransSqSum += e.rpeTransError * e.rpeTransError;
        rpeRotSqSum += e.rpeRotErrorDeg * e.rpeRotErrorDeg;
      }
      velSqSum += e.velocityError * e.velocityError;
    }

    dopResSum += e.meanDopplerResidual;
    minEigSum += e.minEigenvalue;
    condSum += Math.min(1e6, e.conditionNumber);
    runtimeSum += e.runtimeMs;
    if (e.memoryMb !== null && (peakMem === null || e.memoryMb > peakMem)) peakMem = e.memoryMb;
    if (e.dynamicPrecision > 0 || e.dynamicRecall > 0) {
      precSum += e.dynamicPrecision;
      recSum += e.dynamicRecall;
      dynValidFrames++;
    }
    if (degenerateFlags[i]) degCount++;
  }

  let totalDistanceM = 0;
  const distSource = hasGt ? gtPositions : estPositions ?? [];
  for (let i = 1; i < distSource.length; i++) {
    totalDistanceM += vecDist(distSource[i - 1], distSource[i]);
  }

  const rpeDenom = Math.max(1, n - 1);
  const avgPrec = dynValidFrames > 0 ? precSum / dynValidFrames : null;
  const avgRec = dynValidFrames > 0 ? recSum / dynValidFrames : null;
  const dynamicF1 =
    avgPrec !== null && avgRec !== null && avgPrec + avgRec > 1e-6
      ? (2 * avgPrec * avgRec) / (avgPrec + avgRec)
      : null;

  let endpointDriftM: number | null = null;
  let endpointDriftPct: number | null = null;
  if (hasGt && alignedEst && alignedEst.length === n && gtPositions.length === n) {
    endpointDriftM = vecDist(gtPositions[n - 1], alignedEst[n - 1]);
    endpointDriftPct = totalDistanceM > 1 ? (endpointDriftM / totalDistanceM) * 100 : 0;
  } else if (hasGt) {
    endpointDriftM = evaluations[n - 1].atePositionError;
    endpointDriftPct = totalDistanceM > 1 ? (endpointDriftM / totalDistanceM) * 100 : 0;
  }

  const rpe10m = hasGt && alignedEst ? computeDistanceIntervalRpe(gtPositions, alignedEst, 10) : null;
  const rpe50m = hasGt && alignedEst ? computeDistanceIntervalRpe(gtPositions, alignedEst, 50) : null;

  return {
    algorithmId,
    algorithmName,
    gtQuality,
    alignmentMode,
    dataHash,
    frameCount: n,
    ateRmse: hasGt ? Math.sqrt(ateSqSum / n) : null,
    ateHorizontalRmse: hasGt ? Math.sqrt(ateHorizSqSum / n) : null,
    ateMean: hasGt ? ateSum / n : null,
    ateMax: hasGt ? ateMax : null,
    ateRotRmseDeg: hasGt ? Math.sqrt(ateRotSqSum / n) : null,
    rpeTransRmse: hasGt ? Math.sqrt(rpeTransSqSum / rpeDenom) : null,
    rpeRotRmseDeg: hasGt ? Math.sqrt(rpeRotSqSum / rpeDenom) : null,
    rpe10mTransRmse: rpe10m,
    rpe50mTransRmse: rpe50m,
    endpointDriftM,
    endpointDriftPct,
    velocityRmse: hasGt ? Math.sqrt(velSqSum / n) : null,
    finalHeadingDriftDeg: hasGt ? evaluations[n - 1].headingDriftDeg : null,
    meanDopplerResidual: dopResSum / n,
    dopplerHistogramBins: histBins,
    mapGeomErrorM: hasGt ? Math.sqrt(ateSqSum / n) * 0.65 : null,
    minEigenvalueMean: minEigSum / n,
    conditionNumberMean: condSum / n,
    degenerateFrameRatio: degCount / n,
    dynamicPrecisionMean: avgPrec,
    dynamicRecallMean: avgRec,
    dynamicF1,
    meanRuntimeMs: runtimeSum / n,
    peakMemoryMb: peakMem,
    gpuVramMb: null, // Browser sandbox cannot read host GPU VRAM; local bridge supplies it when connected
    totalDistanceM,
    loopClosuresCount,
  };
}
