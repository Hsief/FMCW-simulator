import { quatFromEulerZYX } from './math';
import type { Vec3 } from './types';

export type TrackKey = Vec3 & { t: number; yaw: number }; // s, m, degrees
export type Track = TrackKey[];
export const MAX_KEYS = 256;

/** Key times refer to the simulation clock, not the recording start. */
export function validTrack(keys: Track): boolean {
  return Array.isArray(keys) && keys.length >= 2 && keys.length <= MAX_KEYS &&
    keys.every((p, i) => p && [p.x, p.y, p.z, p.yaw, p.t].every(Number.isFinite) &&
      Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 100000 &&
      Math.abs(p.yaw) <= 360 && p.t <= 86400 &&
      (i === 0 ? p.t === 0 : p.t >= keys[i - 1].t + 0.001));
}

/** Right-continuous piecewise-linear translation and shortest-arc yaw. Hold at the end. */
export function sampleTrack(keys: Track, time: number) {
  let lo = 0, hi = keys.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid].t > time) hi = mid; else lo = mid;
  }
  const a = keys[lo], b = keys[hi], dt = b.t - a.t;
  const u = Math.min(1, Math.max(0, (time - a.t) / dt));
  const rate = time >= 0 && time < b.t ? 1 / dt : 0;
  const delta = (b.yaw - a.yaw) * Math.PI / 180;
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
  const yaw = a.yaw * Math.PI / 180 + u * turn;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return {
    pose: {position: {x:a.x+u*dx, y:a.y+u*dy, z:a.z+u*dz}, quaternion: quatFromEulerZYX(0,0,yaw)},
    linearVelocityWorld: {x:dx*rate, y:dy*rate, z:dz*rate},
    angularVelocityWorld: {x:0, y:0, z:turn*rate},
  };
}
