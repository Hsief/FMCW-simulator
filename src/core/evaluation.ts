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
  jacobiEigenSymmetric,
  poseRelative,
  quatAngleDiff,
  quatNormalize,
  quatMultiply,
  quatRotateVec,
  rotVecFromQuat,
  vecDist,
  vecNorm,
  vecScale,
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

function intervalAngularVelocityError(gtPrev: Pose6D, gtNow: Pose6D, estPrev: Pose6D, estNow: Pose6D, dt: number, worldAlignment = { x: 0, y: 0, z: 0, w: 1 }): number | null {
  if (!(dt > 0) || !Number.isFinite(dt)) return null;
  const gtRelative = poseRelative(gtPrev, gtNow);
  const estRelative = poseRelative(estPrev, estNow);
  const gtWorld = quatRotateVec(gtPrev.quaternion, vecScale(rotVecFromQuat(gtRelative.quaternion), 1 / dt));
  const estWorld = quatRotateVec(quatMultiply(worldAlignment, estPrev.quaternion), vecScale(rotVecFromQuat(estRelative.quaternion), 1 / dt));
  return vecNorm(vecSub(estWorld, gtWorld)) * RAD2DEG;
}

export function evaluateFrame(params: {
  truth: GroundTruthState;
  prevTruth: GroundTruthState | null;
  slamOutput: SlamOutput;
  prevEstPose: Pose6D | null;
  scanTruth: LidarPointTruth[];
  gtQuality?: GroundTruthQuality;
  /** Reference trajectories alone do not establish a measured linear velocity. */
  velocityGroundTruthAvailable?: boolean;
}): FrameEvaluation {
  const { truth, prevTruth, slamOutput, prevEstPose, scanTruth, gtQuality = 'exact_gt' } = params;
  const gtAvailable = gtQuality !== 'no_gt';
  const velocityGtAvailable = gtAvailable && (params.velocityGroundTruthAvailable ?? gtQuality === 'exact_gt');

  let atePositionError = 0;
  let ateHorizontalError = 0;
  let ateRotationErrorDeg = 0;
  let rpeTransError = 0;
  let rpeRotErrorDeg = 0;
  let velocityError = 0;
  let angularVelocityErrorDeg = 0;
  let angularVelocityVectorErrorDegPerSec: number | null = null;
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
      const dt = truth.timestamp - prevTruth.timestamp;
      // Taking only magnitudes would miss equal-speed opposite rotations.
      angularVelocityVectorErrorDegPerSec = intervalAngularVelocityError(prevTruth.pose, truth.pose, prevEstPose, slamOutput.pose, dt);
      angularVelocityErrorDeg = angularVelocityVectorErrorDegPerSec ?? 0;
    }

    if (velocityGtAvailable) velocityError = vecNorm(vecSub(truth.velocityWorld, slamOutput.velocityWorld));
    const gtYaw = eulerZYXFromQuat(truth.pose.quaternion).z;
    const estYaw = eulerZYXFromQuat(slamOutput.pose.quaternion).z;
    headingDriftDeg = Math.abs(wrapAnglePi(estYaw - gtYaw)) * RAD2DEG;
  }

  let tp = 0, fp = 0, fn = 0, tn = 0;
  let outlierTruthCount = 0, rejectedOutlierCount = 0;
  // Missing/misaligned prediction masks are unavailable, rather than silently
  // scoring only the overlapping prefix of the point cloud.
  const dynamicEvaluationAvailable = scanTruth.length > 0 && scanTruth.length === slamOutput.dynamicMask.length;
  const n = dynamicEvaluationAvailable ? scanTruth.length : 0;
  for (let i = 0; i < n; i++) {
    const predDyn = slamOutput.dynamicMask[i] === 1;
    const trueDyn = scanTruth[i].isDynamic;
    if (predDyn && trueDyn) tp++;
    else if (predDyn && !trueDyn) fp++;
    else if (!predDyn && trueDyn) fn++;
    else tn++;
    if (scanTruth[i].isOutlier) {
      outlierTruthCount++;
      if (predDyn) rejectedOutlierCount++;
    }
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
    angularVelocityVectorErrorDegPerSec,
    velocityGtAvailable,
    velocityPairWorld: velocityGtAvailable ? { truth: { ...truth.velocityWorld }, estimate: { ...slamOutput.velocityWorld } } : undefined,
    headingDriftDeg,
    meanDopplerResidual: slamOutput.meanDopplerResidual,
    minEigenvalue: slamOutput.minEigenvalue,
    conditionNumber: slamOutput.conditionNumber,
    dynamicPrecision,
    dynamicRecall,
    dynamicConfusion: dynamicEvaluationAvailable ? { tp, fp, fn, tn } : undefined,
    outlierTruthCount: dynamicEvaluationAvailable ? outlierTruthCount : undefined,
    rejectedOutlierCount: dynamicEvaluationAvailable ? rejectedOutlierCount : undefined,
    dynamicEvaluationAvailable,
    runtimeMs: slamOutput.runtimeMs,
    memoryMb: readJsMemoryMb(),
  };
}

/** Rigid SE(3) Umeyama/Kabsch alignment of estimated positions onto GT positions */
function estimateAlignmentSE3(gt: Vec3[], est: Vec3[]): Pose6D {
  const n = Math.min(gt.length, est.length);
  if (n === 0) return { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };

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
  // Horn's equivalent unit-quaternion solution for rigid least squares.
  // For collinear trajectories the optimum is not unique. Projecting identity
  // onto the maximum eigenspace selects the smallest rotation, so an identical
  // straight trajectory cannot acquire an arbitrary 180° rotation.
  const scale = Math.max(...H.map(Math.abs));
  if (scale > 0) for (let k = 0; k < 9; k++) H[k] /= scale;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = H;
  const { eigenvectors: V, eigenvalues: D } = jacobiEigenSymmetric(new Float64Array([
    xx + yy + zz, zy - yz, xz - zx, yx - xy,
    zy - yz, xx - yy - zz, xy + yx, xz + zx,
    xz - zx, xy + yx, yy - xx - zz, yz + zy,
    yx - xy, xz + zx, yz + zy, zz - xx - yy,
  ]), 4, 64);
  const v = new Float64Array(4);
  for (let col = 3; col >= 0 && D[3] - D[col] < 1e-10; col--) {
    for (let row = 0; row < 4; row++) v[row] += V[col] * V[row * 4 + col];
  }
  // For a required half-turn the identity projection is zero.
  if (Math.hypot(...v) < 1e-10) for (let row = 0; row < 4; row++) v[row] = V[row * 4 + 3];
  const q = quatNormalize({ w: v[0], x: v[1], y: v[2], z: v[3] });
  const rotatedCentroid = quatRotateVec(q, { x: ex, y: ey, z: ez });
  return { position: { x: gx - rotatedCentroid.x, y: gy - rotatedCentroid.y, z: gz - rotatedCentroid.z }, quaternion: q };
}

export function alignPositionsSE3(gt: Vec3[], est: Vec3[]): Vec3[] {
  return applyAlignment(est, estimateAlignmentSE3(gt, est));
}

function applyAlignment(est: Vec3[], alignment: Pose6D): Vec3[] {
  return est.map((p) => {
    const rot = quatRotateVec(alignment.quaternion, p);
    return { x: rot.x + alignment.position.x, y: rot.y + alignment.position.y, z: rot.z + alignment.position.z };
  });
}

/** Scoring and SVG plots must apply the same translation and rotation. */
export function alignTrajectoryPositions(gt: Vec3[], est: Vec3[] | undefined, mode: TrajectoryAlignmentMode) {
  const identity = { x: 0, y: 0, z: 0, w: 1 };
  if (!est?.length || est.length !== gt.length || mode === 'none') return { positions: est, rotation: identity };
  const alignment = mode === 'se3_umeyama'
    ? estimateAlignmentSE3(gt, est)
    : { position: vecSub(gt[0], est[0]), quaternion: identity };
  return { positions: applyAlignment(est, alignment), rotation: alignment.quaternion };
}

export interface DistanceIntervalRpe {
  translationRmse: number | null;
  rotationRmseDeg: number | null;
  pairs: number;
}

/**
 * SE(3) relative-pose error: E_ij = (T_gt_i^-1 T_gt_j)^-1
 *                                      (T_est_i^-1 T_est_j).
 * For each start frame, choose the first endpoint whose GT arc length is at
 * least intervalM. Report meters/degrees (not a percentage); no interpolation.
 * A fixed world-frame change cancels without trajectory alignment.
 */
export function computeDistanceIntervalRpe(gt: Pose6D[], est: Pose6D[], intervalM: number): DistanceIntervalRpe {
  const unavailable = { translationRmse: null, rotationRmseDeg: null, pairs: 0 };
  const n = gt.length;
  if (n < 2 || est.length !== n || !Number.isFinite(intervalM) || intervalM <= 0) return unavailable;
  const cum: number[] = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + vecDist(gt[i - 1].position, gt[i].position));
  if (cum[n - 1] < intervalM) return unavailable;

  let sqSum = 0, rotSqSum = 0;
  let count = 0;
  let j = 1;
  for (let i = 0; i < n; i++) {
    while (j < n && cum[j] - cum[i] < intervalM) j++;
    if (j >= n) break;
    j = Math.max(j, i + 1);
    const gtDelta = poseRelative(gt[i], gt[j]);
    const estDelta = poseRelative(est[i], est[j]);
    const error = poseRelative(gtDelta, estDelta);
    const err = vecNorm(error.position);
    const rotErr = vecNorm(rotVecFromQuat(error.quaternion)) * RAD2DEG;
    sqSum += err * err;
    rotSqSum += rotErr * rotErr;
    count++;
  }
  return count > 0 ? { translationRmse: Math.sqrt(sqSum / count), rotationRmseDeg: Math.sqrt(rotSqSum / count), pairs: count } : unavailable;
}

export function summarizeSequence(params: {
  algorithmId: string;
  algorithmName: string;
  evaluations: FrameEvaluation[];
  gtPositions: Vec3[];
  estPositions?: Vec3[];
  /** Full poses are required for standard SE(3) segment RPE. */
  gtPoses?: Pose6D[];
  estPoses?: Pose6D[];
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
    gtPoses,
    estPoses,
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
      const val = Math.min(2.999, Math.abs(lastDopplerResiduals[i]));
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
      rpe10mRotRmseDeg: null,
      rpe50mRotRmseDeg: null,
      rpe10mPairs: 0,
      rpe50mPairs: 0,
      endpointDriftM: null,
      endpointDriftPct: null,
      velocityRmse: null,
      angularVelocityVectorRmseDegPerSec: null,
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
      dynamicEvaluatedFrames: 0,
      dynamicEvaluatedPoints: 0,
      outlierRejectionRecall: null,
      meanRuntimeMs: 0,
      peakMemoryMb: null,
      gpuVramMb: null,
      totalDistanceM: 0,
      loopClosuresCount: 0,
    };
  }

  const hasGt = gtQuality !== 'no_gt' && evaluations.every((e) => e.gtAvailable);
  const posesAvailable = hasGt && gtPoses?.length === n && estPoses?.length === n;

  const { positions: alignedEst, rotation: alignmentRotation } = alignTrajectoryPositions(
    gtPositions, estPositions, hasGt ? alignmentMode : 'none'
  );

  let ateSqSum = 0, ateHorizSqSum = 0, ateSum = 0, ateMax = 0, ateRotSqSum = 0;
  let rpeTransSqSum = 0, rpeRotSqSum = 0, velSqSum = 0, velCount = 0;
  let omegaSqSum = 0, omegaCount = 0;
  let dopResSum = 0, minEigSum = 0, condSum = 0, runtimeSum = 0;
  const dynamicConfusion = { tp: 0, fp: 0, fn: 0, tn: 0 };
  let dynValidFrames = 0, degCount = 0, outlierTruthCount = 0, rejectedOutlierCount = 0;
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
      const rotationError = posesAvailable
        ? quatAngleDiff(gtPoses![i].quaternion, quatMultiply(alignmentRotation, estPoses![i].quaternion)) * RAD2DEG
        : e.ateRotationErrorDeg;
      ateRotSqSum += rotationError * rotationError;
      if (i > 0) {
        // Recompute from the supplied poses so loop-corrected trajectories do not
        // retain stale pre-correction frame errors.
        const error = posesAvailable ? poseRelative(poseRelative(gtPoses![i - 1], gtPoses![i]), poseRelative(estPoses![i - 1], estPoses![i])) : null;
        const translation = error ? vecNorm(error.position) : e.rpeTransError;
        const rotation = error ? vecNorm(rotVecFromQuat(error.quaternion)) * RAD2DEG : e.rpeRotErrorDeg;
        rpeTransSqSum += translation * translation;
        rpeRotSqSum += rotation * rotation;
      }
      if (e.velocityGtAvailable ?? gtQuality === 'exact_gt') {
        const pair = e.velocityPairWorld;
        const error = alignmentMode === 'se3_umeyama'
          ? pair ? vecDist(pair.truth, quatRotateVec(alignmentRotation, pair.estimate)) : null
          : e.velocityError;
        if (error !== null) {
          velSqSum += error * error;
          velCount++;
        }
      }
      const omegaError = posesAvailable
        ? i > 0 ? intervalAngularVelocityError(gtPoses![i - 1], gtPoses![i], estPoses![i - 1], estPoses![i], e.timestamp - evaluations[i - 1].timestamp, alignmentRotation) : null
        : e.angularVelocityVectorErrorDegPerSec;
      if (omegaError != null) {
        omegaSqSum += omegaError ** 2;
        omegaCount++;
      }
    }

    dopResSum += e.meanDopplerResidual;
    minEigSum += e.minEigenvalue;
    condSum += Math.min(1e6, e.conditionNumber);
    runtimeSum += e.runtimeMs;
    if (e.memoryMb !== null && (peakMem === null || e.memoryMb > peakMem)) peakMem = e.memoryMb;
    if (e.dynamicConfusion) {
      dynamicConfusion.tp += e.dynamicConfusion.tp;
      dynamicConfusion.fp += e.dynamicConfusion.fp;
      dynamicConfusion.fn += e.dynamicConfusion.fn;
      dynamicConfusion.tn += e.dynamicConfusion.tn;
      dynValidFrames++;
      outlierTruthCount += e.outlierTruthCount ?? 0;
      rejectedOutlierCount += e.rejectedOutlierCount ?? 0;
    }
    if (degenerateFlags[i]) degCount++;
  }

  let totalDistanceM = 0;
  const distSource = hasGt ? gtPositions : estPositions ?? [];
  for (let i = 1; i < distSource.length; i++) {
    totalDistanceM += vecDist(distSource[i - 1], distSource[i]);
  }

  const rpeDenom = Math.max(1, n - 1);
  const { tp, fp, fn, tn } = dynamicConfusion;
  // Zero-denominator convention is 0 when labels exist; missing labels/masks
  // produce null. Complete misses remain in the summed FN count.
  const avgPrec = dynValidFrames > 0 ? (tp + fp > 0 ? tp / (tp + fp) : 0) : null;
  const avgRec = dynValidFrames > 0 ? (tp + fn > 0 ? tp / (tp + fn) : 0) : null;
  const dynamicF1 = dynValidFrames > 0 ? (2 * tp + fp + fn > 0 ? 2 * tp / (2 * tp + fp + fn) : 0) : null;

  let endpointDriftM: number | null = null;
  let endpointDriftPct: number | null = null;
  if (hasGt && alignedEst && alignedEst.length === n && gtPositions.length === n) {
    endpointDriftM = vecDist(gtPositions[n - 1], alignedEst[n - 1]);
  } else if (hasGt) {
    endpointDriftM = evaluations[n - 1].atePositionError;
  }

  if (endpointDriftM !== null && totalDistanceM > 0) endpointDriftPct = (endpointDriftM / totalDistanceM) * 100;

  const rpe10m = posesAvailable ? computeDistanceIntervalRpe(gtPoses!, estPoses!, 10) : null;
  const rpe50m = posesAvailable ? computeDistanceIntervalRpe(gtPoses!, estPoses!, 50) : null;
  const finalHeadingDriftDeg = posesAvailable
    ? Math.abs(wrapAnglePi(eulerZYXFromQuat(gtPoses![n - 1].quaternion).z - eulerZYXFromQuat(quatMultiply(alignmentRotation, estPoses![n - 1].quaternion)).z)) * RAD2DEG
    : evaluations[n - 1].headingDriftDeg;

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
    rpeTransRmse: hasGt && n > 1 ? Math.sqrt(rpeTransSqSum / rpeDenom) : null,
    rpeRotRmseDeg: hasGt && n > 1 ? Math.sqrt(rpeRotSqSum / rpeDenom) : null,
    rpe10mTransRmse: rpe10m?.translationRmse ?? null,
    rpe50mTransRmse: rpe50m?.translationRmse ?? null,
    rpe10mRotRmseDeg: rpe10m?.rotationRmseDeg ?? null,
    rpe50mRotRmseDeg: rpe50m?.rotationRmseDeg ?? null,
    rpe10mPairs: rpe10m?.pairs ?? 0,
    rpe50mPairs: rpe50m?.pairs ?? 0,
    endpointDriftM,
    endpointDriftPct,
    velocityRmse: hasGt && velCount > 0 ? Math.sqrt(velSqSum / velCount) : null,
    angularVelocityVectorRmseDegPerSec: hasGt && omegaCount > 0 ? Math.sqrt(omegaSqSum / omegaCount) : null,
    finalHeadingDriftDeg: hasGt ? finalHeadingDriftDeg : null,
    meanDopplerResidual: dopResSum / n,
    dopplerHistogramBins: histBins,
    // No surface/map comparison is performed here. ATE is not a map metric.
    mapGeomErrorM: null,
    minEigenvalueMean: minEigSum / n,
    conditionNumberMean: condSum / n,
    degenerateFrameRatio: degCount / n,
    dynamicPrecisionMean: avgPrec,
    dynamicRecallMean: avgRec,
    dynamicF1,
    dynamicConfusion: dynValidFrames > 0 ? dynamicConfusion : undefined,
    dynamicEvaluatedFrames: dynValidFrames,
    dynamicEvaluatedPoints: tp + fp + fn + tn,
    dynamicMetricDefinition: 'micro; positive=isDynamic; outliers are not relabelled as moving; zero denominators=0; absent labels or masks=null',
    outlierTruthCount,
    rejectedOutlierCount,
    outlierRejectionRecall: outlierTruthCount > 0 ? rejectedOutlierCount / outlierTruthCount : null,
    meanRuntimeMs: runtimeSum / n,
    peakMemoryMb: peakMem,
    gpuVramMb: null, // Browser sandbox cannot read host GPU VRAM; local bridge supplies it when connected
    totalDistanceM,
    loopClosuresCount,
  };
}
