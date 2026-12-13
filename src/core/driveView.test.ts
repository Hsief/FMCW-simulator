import assert from 'node:assert/strict';
import test from 'node:test';
import { ChaseAngles, DriveView, stepDriveWindow } from './driveView';
import { eulerZYXFromQuat, quatFromEulerZYX, wrapAnglePi } from './math';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { createWallObject } from './scenes';
import type { GroundTruthState, ObjectStateAtTime, PhysicsTelemetry } from './types';

const zero = {x:0,y:0,z:0};
const context = 'alpine_pass/vehicle/third_person';
function state(i: number, x = i, y = 0, yaw = 0): GroundTruthState {
  const quaternion = quatFromEulerZYX(0,0,yaw);
  return {
    frameIndex:i, timestamp:i/10,
    pose:{position:{x,y,z:1.8},quaternion}, carrierPose:{position:{x,y,z:.62},quaternion},
    velocityWorld:{...zero,x:10}, velocityBody:{...zero,x:10},
    accelBody:zero, angularVelocityBody:zero, trueImuAccelBias:zero, trueImuGyroBias:zero,
  };
}
function actor(id: string, x: number): ObjectStateAtTime {
  return {id,isDynamic:true,pose:state(0,x).pose,linearVelocityWorld:zero,angularVelocityWorld:zero,colliders:[]};
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual-expected)<1e-10, actual+' != '+expected);
}

test('display uses elapsed time at 30/60/120/144 Hz, advances between scans and holds when late', () => {
  const trace = (hz: number) => {
    const view = new DriveView(), checkpoints: number[] = [];
    assert.throws(()=>view.sample(0));
    view.update(state(0),0,true,context,100);
    const generation = view.generation;
    let x = 0, frame = 0;
    for (let i=1; i<=30; ++i) {
      const now = i*100, pose = state(i);
      assert.ok(view.update(pose,now,true,context,100));
      // A React commit can repeat a pose between scan arrivals.
      view.update(pose,now,true,context,100);
      while ((frame+1)*1000/hz < now+100) {
        const time = ++frame*1000/hz;
        if (time<=now) continue;
        const sample = view.sample(time);
        assert.ok(sample.pose.position.x > x && sample.pose.position.x < i);
        x = sample.pose.position.x;
        near(x,10*sample.timestamp);
        near(view.sample(time-1).pose.position.x,x);
      }
      checkpoints.push(view.sample(now+100).pose.position.x);
    }
    assert.equal(view.generation,generation);
    assert.equal(view.sample(9000).pose.position.x,30);
    assert.ok(!view.active);
    return checkpoints;
  };
  const reference = trace(30);
  for (const hz of [60,120,144]) trace(hz).forEach((x,i)=>near(x,reference[i]));
});

test('irregular scan arrivals and display intervals keep the display clock bounded and monotonic', () => {
  const view = new DriveView();
  const arrivals = [100,93,105,99,108,91,104];
  const refresh = [18,13,11,22,15,17];
  view.update(state(0),0,true,context,100);
  const generation = view.generation;
  let now = 0, t = 0, previous = 0, frame = 0;
  for (let i=1; i<=100; ++i) {
    now += arrivals[(i-1)%arrivals.length];
    while (t < now) {
      const x = view.sample(t).pose.position.x;
      assert.ok(x >= previous && x <= i-1);
      if (i > 5) assert.ok(x > previous && x > i-2.5);
      previous = x;
      t += refresh[frame++%refresh.length];
    }
    view.update(state(i),now,true,context,100);
    assert.equal(view.generation,generation);
  }
});

test('pause, seek, skipped scan, teleport, view change and long gap clear pending motion', () => {
  for (const [pose,now,running,mode] of [
    [state(3),350,false,context],
    [state(1),350,true,context],
    [state(5),400,true,context],
    [state(4,475),400,true,context],
    [state(4),400,true,'alpine_pass/uav/first_person'],
    [state(4),1500,true,context],
    [{...state(4),timestamp:.29},400,true,context],
  ] as const) {
    const view = new DriveView();
    view.update(state(2),200,true,context,100);
    view.update(state(3),300,true,context,100);
    assert.ok(view.sample(336).pose.position.x<3);
    const old = view.generation;
    assert.equal(view.update(pose,now,running,mode,100),false);
    assert.ok(view.generation>old);
    assert.deepEqual(view.sample(now+10),pose);
    if (!running) {
      assert.deepEqual(view.sample(now+1000),pose);
      view.update(state(4),now+1100,true,mode,100);
      assert.ok(view.sample(now+1100).pose.position.x>=3);
    }
  }
});

test('display follows solved intermediate poses, including a curved path and wrapped yaw', () => {
  const view = new DriveView();
  const a = state(0,0,0,Math.PI-.04), b = state(1,1,0,-Math.PI+.04);
  const middle = {...state(1,.5,.35,Math.PI), timestamp:.05, velocityBody:{...zero,x:3}};
  const raw = structuredClone([a,middle,b]);
  view.update(a,0,true,context,100);
  view.update(b,100,true,context,100,[middle,b]);
  for (const ms of [125,175]) {
    const s = view.sample(ms);
    const u = s.timestamp/.1, w = 2*Math.min(u,1-u);
    assert.ok(w>.3 && w<1);
    near(s.pose.position.x,u);
    near(s.pose.position.y,.35*w);
    near(s.carrierPose!.position.y,.35*w);
    near(s.velocityBody.x,10-7*w);
    near(wrapAnglePi(eulerZYXFromQuat(s.pose.quaternion).z-(Math.PI-.04+.08*u)),0);
  }
  assert.deepEqual([a,middle,b],raw);
});

test('actors are matched by ID on the same buffered display span as the vehicle', () => {
  const view = new DriveView();
  const send = (i:number) => view.update(state(i),i*100,true,context,100,undefined,
    i%2 ? [actor('b',100-i),actor('a',3*i)] : [actor('a',3*i),actor('b',100-i)]);
  send(0); send(1); send(2);
  for (const now of [200,245,400]) {
    const x = view.sample(now).pose.position.x;
    const drawn = new Map<string,number>();
    view.actorsAtCursor((id,a,b,t)=>{
      assert.equal(a.id,id);
      assert.equal(b.id,id);
      drawn.set(id,(1-t)*a.pose.position.x + t*b.pose.position.x);
    });
    assert.equal(drawn.size,2);
    near(drawn.get('a')!,3*x);
    near(drawn.get('b')!,100-x);
  }
});

test('chase follows the short arc across pi at any refresh rate and snaps on a reset', () => {
  const yaw = Math.PI-.1, end = -Math.PI+.1;
  for (const hz of [30,60,120,144]) {
    const boom = new ChaseAngles();
    boom.update(0,1,yaw,-.12);
    for (let i=1; i<=hz; i++) {
      const t = i*1000/hz;
      boom.update(t,1,end,.12);
      near(wrapAnglePi(boom.yaw-yaw),.2*(1-Math.exp(-t/65)));
      near(boom.slope,-.12+.24*(1-Math.exp(-t/115)));
    }
    boom.update(1001,2,.7,.01);
    near(boom.yaw,.7);
    near(boom.slope,.01);
    boom.update(1500,2,-.8,.06);
    near(boom.yaw,-.8);
    near(boom.slope,.06);
  }
});

test('Rapier scan truth, peak acceleration and collision telemetry are identical with visual sampling', async () => {
  await initRapierPhysics();
  const run = (collect:boolean) => {
    const phys = new PhysicsWorldManager({fixedDt:1/120,carrierType:'vehicle'});
    try {
      phys.addStaticObject(createWallObject('wall','Barrier',{x:17,y:0,z:0},{x:.25,y:20,z:5},0));
      phys.spawnEgo({x:0,y:0,z:.72},0,{x:13,y:0,z:0});
      const frames: {truth: GroundTruthState; telemetry: Omit<PhysicsTelemetry, 'stepTimeMs'>}[] = [];
      for (let i=1; i<=25; ++i) {
        phys.beginFrameWindow();
        const input = {
          ...createZeroDrivingInput(),
          throttle: i <= 14 ? .7 : 0,
          steer: i < 8 ? .05 : 0,
          brake: i > 14 ? .8 : 0,
        };
        const {truth,samples} = stepDriveWindow(phys,12,input,i,i/10,.1,collect);
        assert.equal(samples.length,collect?12:0);
        if (collect) {
          assert.equal(samples.at(-1),truth);
          samples.forEach((sample,j)=>near(sample.timestamp,(i-1)/10+(j+1)/120));
        }
        assert.deepEqual(truth,phys.getEgoGroundTruthState(i,i/10,true));
        const {stepTimeMs: _wallTime,...telemetry} = phys.getTelemetry();
        frames.push({truth,telemetry});
      }
      assert.ok(phys.getTelemetry().collisionCount>0);
      return frames;
    } finally { phys.dispose(); }
  };
  assert.deepEqual(run(true),run(false));
});
