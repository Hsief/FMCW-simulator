import type { DrivingInputState, GroundTruthState, Vec3 } from './types';
import type { RouteAutopilotStepOutput } from './routePlanner';

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const distance = (a: Vec3, b: Vec3) => Math.hypot(b.x-a.x, b.y-a.y);

/**
 * A teleport or long manual override can leave the previous gate on the
 * other side of the mountain. Only snap to a nearby, densely sampled leg.
 * Sparse custom routes must still drive toward their requested endpoint.
 */
export function reacquireHillGate(path: Vec3[], pos: Vec3, idx: number) {
  if (path.length < 16 || distance(pos,path[idx]) <= 20 ||
      distance(path.at(idx-1)!,path[idx]) > 12) return idx;
  let best = 10, gate = idx;
  for (let i=0; i<path.length; ++i) {
    const a = path.at(i-1)!, b = path[i];
    const dx = b.x-a.x, dy = b.y-a.y, d2 = dx*dx + dy*dy;
    if (d2 < 1e-6 || d2 > 12**2) continue;
    const x = pos.x-a.x, y = pos.y-a.y;
    const t = clamp((x*dx+y*dy)/d2,0,1);
    const error = Math.hypot(x-t*dx, y-t*dy);
    if (error < best) { best = error; gate = i; }
  }
  return gate;
}

/**
 * Follow a 3-D waypoint loop via the normal input channels. Uses simulator
 * pose feedback for driving only. No planned pose is injected into physics.
 */
export function followHillLoop(
  truth: GroundTruthState, type: 'vehicle' | 'uav', path: Vec3[], idx: number,
  request: number, yaw: number, input: DrivingInputState,
): RouteAutopilotStepOutput {
  const pos = (truth.carrierPose ?? truth.pose).position;
  const speed = Math.max(0, truth.velocityBody.x);
  const n = path.length;
  const drone = type === 'uav';
  let projected = { ...pos }, grade = 0;
  // A gate normal to the road avoids trapping an overshooting vehicle
  // in a small waypoint radius. Advance multiple gates at low scan rates.
  for (let k = 0; k < n; k++) {
    const a = path.at(idx-1)!, b = path[idx], d = distance(a,b);
    const u = d > .001 ? ((pos.x-a.x)*(b.x-a.x) + (pos.y-a.y)*(b.y-a.y)) / (d*d) : 1;
    if (u < 1 && distance(pos,b) > .5) {
      projected = {
        x: a.x + (b.x-a.x)*Math.max(0,u),
        y: a.y + (b.y-a.y)*Math.max(0,u),
        z: a.z + (b.z-a.z)*Math.max(0,u),
      };
      grade = (b.z-a.z)/d;
      break;
    }
    idx = (idx + 1) % n;
  }
  const lookahead = drone ? 4 + speed*.65 : Math.max(4, .92*speed);
  let aim = path[idx];
  let remaining = distance(projected, aim);
  let target = clamp(request, .5, drone ? 8.5 : 20);
  let ahead = 0;
  // Preview the next bends. Approximate planar curvature by the inverse
  // circumradius, limit lateral acceleration and allow 2 m/s² approach
  // braking before each corner. Interpolate a continuous pursuit target.
  for (let k = 0; k < n && ahead < 145; k++) {
    const j = (idx+k)%n;
    const a = path.at(j-1)!, b = path[j], c = path[(j+1)%n];
    const start = k ? a : projected;
    const d = distance(start,b);
    if (d > 0 && ahead <= lookahead && ahead+d >= lookahead) {
      const t = (lookahead-ahead)/d;
      aim = { x: start.x+t*(b.x-start.x), y: start.y+t*(b.y-start.y), z: start.z+t*(b.z-start.z) };
    }
    ahead += d;
    const cross = (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x);
    const curvature = 2*Math.abs(cross) / Math.max(.001, distance(a,b)*distance(b,c)*distance(c,a));
    if (curvature > 1e-5) {
      const corner2 = (drone ? 1.8 : 3.0) / curvature;
      target = Math.min(target, Math.sqrt(corner2 + 4*Math.max(0,ahead - 8)));
    }
  }
  const err = Math.atan2(aim.y-pos.y, aim.x-pos.x) - yaw;
  target *= clamp(Math.cos(err), .15, 1);
  const curvature = 2*Math.sin(err) / Math.max(.1, distance(pos,aim));

  if (drone) {
    // Follow the local grade rather than chasing an altitude several
    // metres ahead. The target is measured at the carrier centre.
    const climb = grade*speed + 1.6*(projected.z-pos.z);
    input.ascend = clamp(climb/5.5,0,1);
    input.descend = clamp(-climb/5.5,0,1);
    input.steer = clamp(curvature*Math.max(3,speed)/1.45,-1,1);
    input.throttle = clamp(1.19*target/11,0,1);
  } else {
    // Pure pursuit with nominal wheelbase and steering-angle range.
    input.steer = clamp(Math.atan(2.9*curvature)/.52,-1,1);
    // Feed forward nominal vehicle drag, damping and slope load.
    const force = (140+14*speed)*speed + 1650*(.12*speed + 9.81*grade + 1.8*(target-speed));
    input.throttle = clamp(force / (18500 * Math.max(.15,1-speed/38)),0,1);
    input.brake = clamp(-force/22000,0,1);
  }
  for (let i=idx+1; i<n; ++i) remaining += distance(path[i-1],path[i]);
  return { driveInput:input, nextWaypointIndex:idx, completed:false,
    distanceToTargetM:distance(pos,path[idx]), remainingDistanceM:remaining };
}
