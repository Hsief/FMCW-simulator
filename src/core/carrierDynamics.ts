/** SI units. Coefficients are illustrative controls for interactive Rapier,
 * independent of the prescribed trajectory used for offline experiments. */
import type { CarrierType, DrivingInputState, Vec3 } from './types';

export interface DynamicsLimits {
  tireMu: number;
  wheelbaseM: number;
  maxSteerRad: number;
  maxTiltRad: number;
  thrustToWeight: number;
  motorTimeConstantS: number;
  gaitScale: number;
}

export const DEFAULT_DYNAMICS: Readonly<DynamicsLimits> = Object.freeze({
  tireMu: .95, wheelbaseM: 2.9, maxSteerRad: .52,
  maxTiltRad: .55, thrustToWeight: 2.1, motorTimeConstantS: .055,
  gaitScale: 1,
});

export function dynamicsLimits(overrides: Partial<DynamicsLimits> = {}): Readonly<DynamicsLimits> {
  const limits = { ...DEFAULT_DYNAMICS };
  const ranges: Record<keyof DynamicsLimits, [number, number]> = {
    tireMu: [0, 2], wheelbaseM: [.3, 10], maxSteerRad: [0, 1.3],
    maxTiltRad: [0, 1.2], thrustToWeight: [1, 6], motorTimeConstantS: [.001, 1],
    gaitScale: [0, 2],
  };
  for (const key of Object.keys(overrides) as (keyof DynamicsLimits)[]) {
    const x = overrides[key];
    if (!Object.hasOwn(ranges, key) || typeof x !== 'number' || !Number.isFinite(x)
        || x < ranges[key][0] || x > ranges[key][1]) {
      throw new RangeError('Invalid dynamics parameter ' + key);
    }
    limits[key] = x;
  }
  return Object.freeze(limits);
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const g = 9.81;

/** Nearest physics tick at each absolute scan boundary. Frame zero is the
 * state at spawn. Keeps phase error bounded instead of accumulating rounding. */
export function scanSubsteps(frameIndex: number, scanPeriod: number, fixedDt: number): number {
  if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 ||
      !(scanPeriod > 0 && Number.isFinite(scanPeriod) && fixedDt > 0 && Number.isFinite(fixedDt))) {
    throw new RangeError('Invalid scan clock');
  }
  if (!frameIndex) return 0;
  const tick = (k: number) => Math.round(k * scanPeriod / fixedDt);
  return tick(frameIndex) - tick(frameIndex - 1);
}

/** Single-track approximation. Saturate the combined tyre demand, preserving
 * direction. Aerodynamic drag and gravity are external to this friction disk. */
export function tireContact(longitudinal: number, lateral: number, normalLoad: number, mu: number) {
  const capacity = mu * Math.max(0, normalLoad);
  const demand = Math.hypot(longitudinal, lateral);
  const factor = demand > capacity ? capacity / demand : 1;
  return { longitudinal: longitudinal * factor, lateral: lateral * factor };
}

export function steeringRate(speed: number, steer: number, loadPerKg: number, cfg: DynamicsLimits) {
  const target = speed * Math.tan(steer) / cfg.wheelbaseM;
  const limit = cfg.tireMu * Math.max(0, loadPerKg) / Math.max(.01, Math.abs(speed));
  return clamp(target, -limit, limit);
}

type Compact = Exclude<CarrierType, 'vehicle' | 'uav'>;
interface CompactProfile {
  acceleration: number;
  deceleration: number;
  yawRate: number;
  lateralGain: number;
  stepM: number;
  bounceM: number;
}

// Height varies once per step. A diagonal quadruped pair repeats every .82 m.
const trot = { acceleration: 3.4, deceleration: 4.8, yawRate: 2.2, lateralGain: 6, stepM: .41, bounceM: .011 };
const profiles: Record<Compact, CompactProfile> = {
  mobile_robot: { acceleration: 3.2, deceleration: 5, yawRate: 1.9, lateralGain: 14, stepM: 1, bounceM: 0 },
  quadruped: trot, custom: trot,
  handheld: { acceleration: 2.25, deceleration: 3.8, yawRate: 2, lateralGain: 5, stepM: .72, bounceM: .032 },
  backpack: { acceleration: 1.8, deceleration: 3.5, yawRate: 1.45, lateralGain: 4, stepM: .68, bounceM: .019 },
};

/** Differential-drive wheel saturation for the rover. Walking bases instead
 * slow during tight turns and accept a bounded sideways correction. */
export function compactDrive(
  type: Compact, input: DrivingInputState, maxSpeed: number, halfTrack: number,
  forward: number, lateral: number,
) {
  const p = profiles[type];
  const brake = input.handbrake || input.brake > .05;
  let speed = brake ? 0 : maxSpeed * clamp(input.throttle - .6 * input.reverse, -1, 1);
  let yawRate = input.handbrake ? 0 : p.yawRate * clamp(input.steer, -1, 1);
  if (type === 'mobile_robot') {
    const saturation = Math.max(1, (Math.abs(speed) + halfTrack * Math.abs(yawRate)) / maxSpeed);
    speed /= saturation;
    yawRate /= saturation;
  } else {
    speed /= 1 + .25 * Math.abs(yawRate);
  }
  const ax = (brake ? 15 : 6) * (speed - forward);
  const ay = -(brake ? 15 : p.lateralGain) * lateral;
  const bound = brake || ax * forward < 0 ? p.deceleration : p.acceleration;
  const divisor = Math.max(1, Math.hypot(ax, ay) / bound);
  return { targetSpeed: speed, yawRate, ax: ax / divisor, ay: ay / divisor };
}

/** Vertical optical-centre excitation. Advance on fixed physics steps, never
 * on render or readout. A smoothed speed envelope fades the gait at rest. */
export class GaitState {
  private phase = 0;
  private envelope = 0;
  z = 0;
  vz = 0;

  advance(type: Compact, forward: number, dt: number, scale: number) {
    const p = profiles[type];
    const speed = Math.abs(forward);
    this.phase = (this.phase + 2 * Math.PI * speed * dt / p.stepM) % (2 * Math.PI);
    const target = Math.min(1, speed / .65);
    this.envelope += (target - this.envelope) * -Math.expm1(-dt / .12);
    const next = scale * p.bounceM * this.envelope * Math.sin(this.phase);
    this.vz = (next - this.z) / dt;
    this.z = next;
  }
}

/** Tilt-limited multicopter controller in world coordinates. The rotor force
 * acts only on the actual body Z axis. Tilt must develop before translation. */
export function multicopterControl(
  input: DrivingInputState, cfg: DynamicsLimits, up: Vec3, heading: Vec3, v: Vec3, omega: Vec3,
  mass: number, collectiveN: number, dt: number,
) {
  const brake = input.handbrake;
  const speed = brake ? 0 : 11 * clamp(input.throttle - input.reverse, -1, 1);
  const climb = brake ? 0 : 5.5 * clamp(input.ascend - input.descend, -1, 1);
  const az = Math.max(0, g + (brake ? 6 : 4.5) * (climb - v.z));
  const gain = brake ? 3 : 2.4;
  const ax = gain * (speed * heading.x - v.x);
  const ay = gain * (speed * heading.y - v.y);
  const tilt = Math.atan2(Math.hypot(ax, ay), Math.max(.01, az));
  const angle = Math.min(tilt, cfg.maxTiltRad);
  const k = Math.sin(angle) / Math.max(1e-9, Math.hypot(ax, ay));
  const dx = k * ax, dy = k * ay, dz = Math.cos(angle);
  // Height regulation has priority. Avoid division by zero after a collision.
  const targetN = mass * Math.min(g * cfg.thrustToWeight, az / Math.max(.35, up.z));
  const thrust = collectiveN + (targetN - collectiveN) * -Math.expm1(-dt / cfg.motorTimeConstantS);
  const yawRate = brake ? 0 : 1.45 * clamp(input.steer, -1, 1);
  // PD attitude servo with bounded moments. Rapier integrates the proxy inertia.
  const torque = {
    x: clamp(120 * (up.y * dz - up.z * dy) - 16 * omega.x, -24, 24),
    y: clamp(120 * (up.z * dx - up.x * dz) - 16 * omega.y, -24, 24),
    z: clamp(14 * (yawRate - omega.z), -9, 9),
  };
  return { thrust, torque, force: { x: up.x * thrust, y: up.y * thrust, z: up.z * thrust } };
}
