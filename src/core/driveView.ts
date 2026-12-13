import { poseInterpolate, vecLerp, wrapAnglePi } from './math';
import type { DrivingInputState, GroundTruthState, ObjectStateAtTime } from './types';
import type { PhysicsWorldManager } from './physics';

/** Retain intermediate poses only for live chase playback. The final sample
 * is always the original scan boundary, including peak frame acceleration. */
export function stepDriveWindow(phys: PhysicsWorldManager, count: number, input: DrivingInputState,
  frameIndex: number, tSec: number, dt: number, collect: boolean) {
  const samples: GroundTruthState[] = [];
  if (collect && count > 1) {
    for (let i = 1; i < count; ++i) {
      phys.stepFixedSubsteps(1, input);
      samples.push(phys.getEgoGroundTruthState(frameIndex, tSec - dt * (1 - i / count)));
    }
    phys.stepFixedSubsteps(1, input);
  } else {
    phys.stepFixedSubsteps(count, input);
  }
  const truth = phys.getEgoGroundTruthState(frameIndex, tSec, true);
  if (collect) samples.push(truth);
  return {truth, samples};
}

// Only the display consumes these samples. Never substitute one of them for
// an IMU sample, scan pose, recorded frame or autopilot input.
interface Span {
  a: GroundTruthState;
  b: GroundTruthState;
  steps?: readonly GroundTruthState[];
  actors?: ActorMotion[];
}

interface ActorMotion {
  id: string;
  from: ObjectStateAtTime;
  to: ObjectStateAtTime;
}

function moving(a: GroundTruthState, b: GroundTruthState) {
  const p = a.pose.position, q = b.pose.position;
  const u = a.pose.quaternion, v = b.pose.quaternion;
  return Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+Math.abs(p.z-q.z) > 1e-5 ||
    Math.abs(u.x*v.x+u.y*v.y+u.z*v.z+u.w*v.w) < 1-1e-10;
}

/** Bounded, monotonic display clock. Play completed physics samples in world
 * coordinates, usually one scan behind. A small buffer absorbs scheduling
 * jitter. A late scan holds at the last solved pose, never through a wall. */
export class DriveView {
  private last?: GroundTruthState;
  private actors: readonly ObjectStateAtTime[] = [];
  private context = '';
  private spans: Span[] = [];
  private cursor = 0;
  private clock = 0;
  private arrived = 0;
  private cadence = 0;
  private rate = 0;
  private playing = false;
  private moving = false;
  generation = 0;

  get active() {
    return this.playing && this.moving && this.cursor < this.last!.timestamp;
  }

  private advance(now: number) {
    if (now <= this.clock) return;
    const elapsed = now - this.clock;
    this.clock = now;
    if (!this.last || !this.playing) return;
    this.cursor = Math.min(this.last.timestamp,this.cursor + this.rate * elapsed);
    while (this.spans.length && this.spans[0].b.timestamp <= this.cursor) this.spans.shift();
  }

  update(truth: GroundTruthState, now: number, running: boolean, context: string, periodMs: number,
    steps?: readonly GroundTruthState[], actors: readonly ObjectStateAtTime[] = []): boolean {
    const prev = this.last;
    if (prev === truth && this.context === context && this.playing === running) return this.active;
    this.advance(now);
    const dt = prev ? truth.timestamp-prev.timestamp : 0;
    const delta = now-this.arrived;
    const before = prev?.pose.position, after = truth.pose.position;
    const distance = before ? Math.hypot(before.x-after.x,before.y-after.y,before.z-after.z) : 0;
    const reset = !running || !prev || context !== this.context || truth.frameIndex !== prev.frameIndex+1 ||
      dt <= 0 || dt > .5 || distance > Math.max(5,dt*95) ||
      delta > Math.max(500,periodMs*4) || this.spans.length >= 3;
    if (reset) {
      this.generation++;
      this.cursor = truth.timestamp;
      this.spans.length = 0;
      this.moving = false;
      this.cadence = periodMs;
      this.rate = 0;
    } else {
      if (this.playing && delta > 0) {
        // Slow computers can deliver scans below the configured rate. Adapt
        // gradually instead of restarting a tween on every React commit.
        const observed = Math.min(3*periodMs,Math.max(periodMs*.75,delta));
        this.cadence += (observed-this.cadence)*.15;
      } else this.cadence = periodMs;
      const buffered = (truth.timestamp-this.cursor)/dt;
      this.rate = dt / this.cadence * Math.max(.84, Math.min(1.16,1+.3*(buffered-1.16)));
      const valid = steps?.length && steps.at(-1) === truth ? steps : undefined;
      const span: Span = {a:prev,b:truth,steps:valid};
      if (actors.length) {
        const prior = new Map(this.actors.map(s=>[s.id,s]));
        span.actors = actors.flatMap(to=>{
          const from = prior.get(to.id);
          return from ? [{id:to.id,from,to}] : [];
        });
      }
      this.spans.push(span);
      this.moving = actors.length>0 || this.spans.some(s=>moving(s.a,s.b));
    }
    this.actors = actors;
    this.last = truth;
    this.playing = running;
    this.context = context;
    this.arrived = this.clock = now;
    return this.active;
  }

  sample(now: number): GroundTruthState {
    if (!this.last) throw new Error('DriveView requires a committed pose before drawing');
    this.advance(now);
    const span = this.spans[0];
    if (!span) return this.last;
    const {a,b,steps} = span;
    const count = steps?.length || 1;
    const u = Math.max(0,Math.min(1,(this.cursor-a.timestamp)/(b.timestamp-a.timestamp)))*count;
    const index = Math.min(count-1,Math.floor(u));
    const from = index ? steps![index-1] : a, to = steps?.[index] ?? b;
    const t = u-index;
    return { ...b, timestamp:this.cursor, pose:poseInterpolate(from.pose,to.pose,t),
      carrierPose: from.carrierPose && to.carrierPose ? poseInterpolate(from.carrierPose,to.carrierPose,t) : undefined,
      velocityBody:vecLerp(from.velocityBody,to.velocityBody,t) };
  }

  actorsAtCursor(draw: (id: string, from:ObjectStateAtTime, to:ObjectStateAtTime, t:number)=>void) {
    const span = this.spans[0];
    if (!span) {
      for (const s of this.actors) draw(s.id,s,s,1);
    } else if (span.actors) {
      const t = (this.cursor-span.a.timestamp)/(span.b.timestamp-span.a.timestamp);
      for (const {id,from,to} of span.actors) draw(id,from,to,t);
    }
  }
}

/** Damp only the boom angles. The centre of the vehicle and both ends
 * of the boom translate together, even during acceleration and braking. */
export class ChaseAngles {
  private generation = -1;
  private previous = 0;
  yaw = 0;
  slope = 0;
  update(now: number, generation: number, yaw: number, slope: number) {
    const elapsed = Math.max(0,now-this.previous);
    if (generation !== this.generation || elapsed > 300) {
      this.yaw = yaw;
      this.slope = slope;
      this.generation = generation;
    } else {
      this.yaw += wrapAnglePi(yaw-this.yaw)*-Math.expm1(-elapsed/65);
      this.slope += (slope-this.slope)*-Math.expm1(-elapsed/115);
    }
    this.previous = now;
  }
}
