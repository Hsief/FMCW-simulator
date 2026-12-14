import type { SceneObject } from './types';
import { quatFromEulerZYX } from './math';

// An authored trajectory is part of each serialized object, independent of
// object order, frame rate, PRNG state and the runtime clock.
export type UrbanRoute =
  | { kind: 'loop'; radius: number; cruise: number; phase: number }
  | { kind: 'walk'; x: number; y: number; speed: number; phase: number };

const TAU = 2 * Math.PI;

export function sampleUrbanRoute(route: UrbanRoute, time: number) {
  let x: number, y: number, z: number, vx: number, vy: number, yaw: number, omega: number;
  if (route.kind === 'walk') {
    // Smooth reversal within an assigned stretch of the raised sidewalk.
    const amplitude = 14, rate = route.speed / amplitude;
    const a = TAU * route.phase + rate * time;
    const c = Math.cos(a), s = Math.sin(a), turn = Math.tanh(8 * c);
    x = route.x + amplitude * s;
    y = route.y;
    z = .18;
    vx = route.speed * c;
    vy = 0;
    yaw = Math.PI / 2 * (1 - turn);
    omega = 4 * Math.PI * (1 - turn * turn) * s * rate;
  } else {
    // Two concentric stadium circuits. Decelerate before the return arcs;
    // the timed profile is continuous in position and linear velocity.
    const { radius: r, cruise: v } = route;
    const end = 960, u = Math.sqrt(2 * r), ramp = 5;
    const acc = (v - u) / ramp, rampDist = (u + v) * ramp / 2;
    const straight = 2 * ramp + (2 * end - 2 * rampDist) / v;
    const half = straight + Math.PI * r / u;
    const phase = (route.phase * 2 + time / half) % 2;
    const sign = phase < 1 ? 1 : -1;
    const t = (phase % 1) * half;
    z = 0;
    if (t < straight) {
      const dt = Math.min(t, straight - t);
      const dx = dt < ramp ? dt * (u + acc * dt / 2) : rampDist + v * (dt - ramp);
      x = sign * (t < straight / 2 ? dx - end : end - dx);
      y = -sign * r;
      vx = sign * (dt < ramp ? u + acc * dt : v);
      vy = omega = 0;
      yaw = sign === 1 ? 0 : Math.PI;
    } else {
      const angle = (t - straight) * u / r;
      x = sign * (end + r * Math.sin(angle));
      y = -sign * r * Math.cos(angle);
      vx = sign * u * Math.cos(angle);
      vy = sign * u * Math.sin(angle);
      yaw = angle + (sign === 1 ? 0 : Math.PI);
      omega = u / r;
    }
  }
  return {
    pose: { position: { x, y, z }, quaternion: quatFromEulerZYX(0, 0, yaw) },
    linearVelocityWorld: { x: vx, y: vy, z: 0 },
    angularVelocityWorld: { x: 0, y: 0, z: omega },
    yaw,
  };
}

export function attachRoute(obj: SceneObject, route: UrbanRoute): SceneObject {
  const state = sampleUrbanRoute(route, 0);
  return { ...obj, motionPattern: 'urban_route', urbanRoute: route, isDynamic: true,
    position: state.pose.position, rotationEuler: { x: 0, y: 0, z: state.yaw },
    velocity: state.linearVelocityWorld, angularVelocity: state.angularVelocityWorld };
}
