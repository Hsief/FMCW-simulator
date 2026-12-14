/** Research IMU contract v1. The integration clock is independent of render
 * time. Legacy recordings retain the right-closed clock in ImuSimulator. */
import { DEG2RAD, quatConjugate, quatFromEulerZYX, quatMultiply, quatRotateVec } from './math';
import type { EgoTrajectoryController } from './scenes';
import type { EgoMotionConfig, ImuSample, Quat, SensorCalibration, SensorMountConfig, Vec3 } from './types';

export const NATIVE_GRAVITY_MPS2 = 9.80665;

/** Metadata for algorithm input. Withhold injected offsets and mount errors. */
export function canonicalImuCalibration(mount: SensorMountConfig, periodSec: number,
  dopplerSignConvention: SensorCalibration['dopplerSignConvention']): SensorCalibration {
  const r = mount.mountEulerDeg, p = mount.leverArm;
  if (!(periodSec > 0) || ![periodSec,r.x,r.y,r.z,p.x,p.y,p.z].every(Number.isFinite)) {
    throw new RangeError('Invalid calibration interval or extrinsics');
  }
  return {
    extrinsicLidarInImu: {position:{...p}, quaternion:quatFromEulerZYX(r.x*DEG2RAD,r.y*DEG2RAD,r.z*DEG2RAD)},
    nominalTimeOffsetSec:0, scanPeriodSec:periodSec, gravity:NATIVE_GRAVITY_MPS2, dopplerSignConvention,
  };
}

export interface ImuWindow {
  /** LiDAR frame start on the relative simulation time axis, before sync. */
  frameStartSec: number;
  periodSec: number;
  rateHz: number;
  epochSec?: number;
  /** Shift the physical integration window as in SimConfig::dt_sync. */
  syncSec?: number;
  /** Shift only the reported clock as in MeasurementModel::imu_time_offset. */
  stampOffsetSec?: number;
}

export interface ImuBodyState {
  /** Active unit quaternion, FLU body to ENU world. */
  qWB: Quat;
  /** World second derivative of the IMU origin, excluding gravity correction. */
  accelerationWorld: Vec3;
  angularVelocityBody: Vec3;
}

// Keep exactly the boundary tolerance of cpp_core/src/imu_simulator.cpp.
function firstTick(t: number, hz: number, epoch: number) {
  const k = (t - epoch) * hz;
  if (!Number.isFinite(k) || Math.abs(k) >= 2 ** 52) throw new RangeError('IMU tick outside exact range');
  const nearest = Math.round(k);
  const eps = Math.min(.125, 8 * Number.EPSILON *
    Math.max(1, Math.abs(k), Math.abs(t) * hz, Math.abs(epoch) * hz));
  return Math.abs(k - nearest) <= eps ? nearest : Math.ceil(k);
}

/** Level 0 measurements on the common phase grid, optionally clock-shifted.
 * The evaluator is called on physical ticks, never on reported timestamps. */
export function simulateCanonicalImu(window: ImuWindow, bodyAt: (t: number) => ImuBodyState): ImuSample[] {
  const { frameStartSec, periodSec, rateHz, epochSec = 0, syncSec = 0, stampOffsetSec = 0 } = window;
  const begin = frameStartSec + syncSec;
  const end = begin + periodSec;
  if (![begin, end, epochSec, rateHz, stampOffsetSec].every(Number.isFinite) ||
      periodSec < 0 || !(rateHz > 0) || (periodSec > 0 && end <= begin)) {
    throw new RangeError('Invalid IMU scan window, clock or rate');
  }
  const first = firstTick(begin, rateHz, epochSec);
  const stop = firstTick(end, rateHz, epochSec);
  if (stop - first > 1_000_000) throw new RangeError('Split large IMU batches into adjacent windows');
  const samples: ImuSample[] = [];
  let previousNs = -Infinity;
  for (let k = first; k < stop; ++k) {
    const t = Math.max(begin, epochSec + k / rateHz);
    const timestamp = t + stampOffsetSec;
    const ns = Math.round(timestamp * 1e9);
    if (!Number.isSafeInteger(ns) || ns <= previousNs) {
      throw new RangeError('Use relative seconds with distinct, safe nanosecond timestamps');
    }
    previousNs = ns;
    const { qWB: q, accelerationWorld: a, angularVelocityBody: w } = bodyAt(t);
    if (![a.x,a.y,a.z,w.x,w.y,w.z,q.x,q.y,q.z,q.w].every(Number.isFinite) ||
        Math.abs(Math.hypot(q.x,q.y,q.z,q.w) - 1) > 1e-12) {
      throw new RangeError('Expected finite IMU body kinematics and unit qWB');
    }
    const accel = quatRotateVec(quatConjugate(q), {x:a.x, y:a.y, z:a.z + NATIVE_GRAVITY_MPS2});
    samples.push({ sensorId:'imu_main', timestamp, timestampNs:String(ns), accel, gyro:{...w} });
  }
  return samples;
}

/** Adapter for EgoTrajectoryController.applySensorMountKinematics only.
 * That controller stores the origin acceleration and body rate in LiDAR axes.
 * Rapier stores an optical acceleration instead, and must not use this adapter. */
export function imuBodyFromTrajectory(controller: EgoTrajectoryController, config: EgoMotionConfig,
  frameIndex: number): (t:number) => ImuBodyState {
  if (config.mode === 'manual_drive') throw new Error('Supply continuous IMU body kinematics for manual driving');
  return t => {
    if (t < 0) throw new RangeError('Controller time before trajectory start');
    if (config.mode === 'imported_trajectory') {
      const data = config.importedTrajectory;
      if (!data || data.length < 2 || t > data[data.length-1].timestamp - data[0].timestamp) {
        throw new RangeError('IMU time outside imported trajectory');
      }
    }
    const s = controller.evaluateState(t, frameIndex, config);
    if (!s.carrierPose) throw new Error('Missing carrier pose');
    const qWB = s.carrierPose.quaternion;
    const qWL = s.pose.quaternion;
    const qBL = quatMultiply(quatConjugate(qWB), qWL);
    return { qWB, accelerationWorld: quatRotateVec(qWL,s.accelBody),
      angularVelocityBody: quatRotateVec(qBL,s.angularVelocityBody) };
  };
}
