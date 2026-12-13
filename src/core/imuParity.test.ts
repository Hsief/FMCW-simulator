import assert from 'node:assert/strict';
import test from 'node:test';
import { quatFromEulerZYX, quatIdentity, SeededRandom } from './math';
import { createDefaultEgoConfig, createDefaultImuConfig, EgoTrajectoryController } from './scenes';
import { canonicalImuCalibration, ImuSimulator, imuBodyFromTrajectory, simulateCanonicalImu } from './sensor';

const zero = {x:0,y:0,z:0};
const level = () => ({qWB:quatIdentity(),accelerationWorld:zero,angularVelocityBody:zero});
const base = {frameStartSec:0,periodSec:.1,rateHz:200};
const near = (x:number,y:number) => assert.ok(Math.abs(x-y)<1e-12, x+' differs from '+y);

test('canonical IMU includes the first tick and excludes the scan end without changing legacy data', () => {
  const batch=simulateCanonicalImu(base,level);
  assert.equal(batch.length,20);
  assert.deepEqual(batch.map(m=>m.timestampNs),Array.from({length:20},(_,i)=>String(i*5_000_000)));
  for (const m of batch) {
    assert.deepEqual(m.accel,{x:0,y:0,z:9.80665});
    assert.deepEqual(m.gyro,zero);
  }
  const legacy=new ImuSimulator({...createDefaultImuConfig(),rateHz:200,accelNoiseStd:0,gyroNoiseStd:0,
    accelBiasInit:zero,gyroBiasInit:zero,accelBiasWalkStd:0,gyroBiasWalkStd:0,
    accelScaleErrorPpm:0,gyroScaleErrorPpm:0});
  const ego={...createDefaultEgoConfig('alpine_pass'),mode:'pure_rotation' as const,targetSpeed:15};
  const controller=new EgoTrajectoryController([zero,{x:5,y:0,z:0}],false);
  const rows=legacy.generateSamples(0,.1,0,controller,ego,new SeededRandom(42));
  assert.equal(rows.length,20);
  assert.equal(rows[0].timestamp,.005);
  assert.equal(rows.at(-1)!.timestamp,.1);
  assert.equal(rows[0].accel.z,9.81);
});

test('canonical phase stays fixed across noninteger scanning ratios, signed epochs and empty windows', () => {
  const opts={rateHz:137,epochSec:-.001,syncSec:-.012,stampOffsetSec:.005};
  const whole=simulateCanonicalImu({...opts,frameStartSec:0,periodSec:10},level);
  const split=Array.from({length:70},(_,k)=>simulateCanonicalImu({
    ...opts,frameStartSec:k/7,periodSec:1/7},level)).flat();
  assert.equal(whole.length,1370);
  assert.deepEqual(split,whole);
  assert.equal(simulateCanonicalImu({...base,frameStartSec:.001,periodSec:.002},level).length,0);
  assert.equal(simulateCanonicalImu({...base,periodSec:0},level).length,0);
  const stacked=simulateCanonicalImu({...base,frameStartSec:.1+.2},t=>{
    assert.ok(t>=.1+.2); // Never request a pose before the supplied spline boundary.
    return level();
  });
  assert.equal(stacked[0].timestampNs,'300000000');
  assert.equal(stacked.length,20);
});

test('canonical clock offset changes labels only, sync changes physical samples on the phase grid', () => {
  const evaluate=(t:number)=>({...level(),qWB:quatFromEulerZYX(Math.PI/2,0,0),
    accelerationWorld:{x:t,y:0,z:0},angularVelocityBody:{x:t,y:2*t,z:-t}});
  const m=simulateCanonicalImu({...base,syncSec:.002,stampOffsetSec:-.01},evaluate)[0];
  near(m.timestamp,-.005);
  near(m.accel.x,.005);
  near(m.accel.y,9.80665);
  near(m.accel.z,0);
  near(m.gyro.y,.01);
  near(m.gyro.z,-.005);
});

test('trajectory adapter does not apply the LiDAR lever arm twice or rotate IMU with the mount', () => {
  const config={...createDefaultEgoConfig('alpine_pass'),mode:'pure_rotation' as const,targetSpeed:15};
  config.mount.leverArm={x:.55,y:-.4,z:1.7};
  config.mount.mountEulerDeg={x:30,y:-25,z:5};
  config.mount.mountErrorDeg={x:.1,y:-1,z:.5};
  const controller=new EgoTrajectoryController([zero,{x:5,y:0,z:0}],false);
  for (const m of simulateCanonicalImu(base,imuBodyFromTrajectory(controller,config,0))) {
    near(m.accel.x,0); near(m.accel.y,0); near(m.accel.z,9.80665);
    near(m.gyro.x,0); near(m.gyro.y,0); near(m.gyro.z,1.2);
  }
  assert.throws(()=>imuBodyFromTrajectory(controller,{...config,mode:'manual_drive'},0));
});

test('canonical IMU rejects unsafe clocks, invalid motion and inconsistent rotations', () => {
  for (const invalid of [{rateHz:0},{epochSec:NaN},{periodSec:-.2},{syncSec:Infinity},
      {stampOffsetSec:NaN},{rateHz:1e9},{frameStartSec:1.75e9}]) {
    assert.throws(()=>simulateCanonicalImu({...base,...invalid},level),RangeError);
  }
  assert.throws(()=>simulateCanonicalImu(base,()=>({...level(),qWB:{...zero,w:.95}})),RangeError);
  assert.throws(()=>simulateCanonicalImu(base,()=>({...level(),accelerationWorld:{...zero,z:NaN}})),RangeError);
});

test('canonical calibration excludes injected mount errors and preserves the declared Doppler sign', () => {
  const {mount}=createDefaultEgoConfig('alpine_pass');
  mount.mountEulerDeg={x:0,y:0,z:90};
  mount.mountErrorDeg={x:.1,y:1,z:2};
  const cal=canonicalImuCalibration(mount,.1,'approaching_positive');
  assert.deepEqual(cal.extrinsicLidarInImu.quaternion,quatFromEulerZYX(0,0,Math.PI/2));
  assert.deepEqual(cal.extrinsicLidarInImu.position,mount.leverArm);
  assert.equal(cal.nominalTimeOffsetSec,0);
  assert.equal(cal.gravity,9.80665);
  assert.equal(cal.dopplerSignConvention,'approaching_positive');
});
