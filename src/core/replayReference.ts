import type { DatasetSequenceFrame, GroundTruthQuality, GroundTruthState, Pose6D } from './types';

export function makeZeroTruth(frameIndex: number, timestamp: number, pose: Pose6D): GroundTruthState {
  return {
    frameIndex,
    timestamp,
    pose,
    velocityWorld: { x: 0, y: 0, z: 0 },
    velocityBody: { x: 0, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
}

/**
 * Used exclusively for evaluation and scene display. A pose used for drawing
 * when no reference exists must never become a reference for scoring or export.
 */
export function replayReference(frame: DatasetSequenceFrame, index: number, displayPose: Pose6D, quality: GroundTruthQuality) {
  const gtQuality = !frame.referencePose || quality === 'no_gt' || frame.gtQuality === 'no_gt'
    ? 'no_gt' : quality === 'reference_traj' || frame.gtQuality === 'reference_traj' ? 'reference_traj' : 'exact_gt';
  const state = gtQuality === 'exact_gt' ? frame.groundTruthState : undefined;
  const truth: GroundTruthState = {
    ...(state ?? makeZeroTruth(index, frame.timestamp, displayPose)),
    pose: frame.referencePose ?? displayPose, frameIndex: index, timestamp: frame.timestamp,
  };
  if (frame.referenceVelocityWorld) truth.velocityWorld = frame.referenceVelocityWorld;
  return {
    truth, gtQuality: gtQuality as GroundTruthQuality,
    scanTruth: frame.truthLabels?.length === frame.points.length ? frame.truthLabels : [],
    velocityGroundTruthAvailable: gtQuality !== 'no_gt' && !!(frame.referenceVelocityWorld ?? state?.velocityWorld),
  };
}
