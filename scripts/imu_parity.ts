/// <reference types="node" />
/** Execute after CMake build with node --import tsx scripts/imu_parity.ts build/fmcw_imu_parity */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { quatFromEulerZYX } from '../src/core/math';
import { simulateCanonicalImu } from '../src/core/sensor';

// Same analytic trajectory definition as AnalyticTrajectorySE3::sinusoidal.
// Evaluate the angular velocity directly from ZYX rates, independently of Eigen.
function bodyAt(t: number) {
  const roll = .32*Math.sin(3.75*t), pitch = .27*Math.sin(4.25*t), yaw = .56*Math.sin(2.65*t);
  const dr = 1.2*Math.cos(3.75*t), dp = 1.1475*Math.cos(4.25*t), dy = 1.484*Math.cos(2.65*t);
  const acceleration = (a:number, w:number) => -a*w*w*Math.sin(w*t);
  return {
    qWB: quatFromEulerZYX(roll,pitch,yaw),
    accelerationWorld: {x:acceleration(1.7,2.3), y:acceleration(1.2,3.2), z:acceleration(.65,4.3)},
    angularVelocityBody: {
      x:dr - dy*Math.sin(pitch),
      y:dp*Math.cos(roll) + dy*Math.cos(pitch)*Math.sin(roll),
      z:dy*Math.cos(pitch)*Math.cos(roll) - dp*Math.sin(roll),
    },
  };
}

if (!process.argv[2]) throw new Error('Provide the built fmcw_imu_parity binary path');
const data = execFileSync(resolve(process.argv[2]), [], {encoding:'utf8',timeout:30000});
const [header,...rows] = data.trim().split(/\r?\n/);
assert.equal(header,'scan_hz,imu_hz,epoch,sync,stamp_offset,frame,t,ax,ay,az,gx,gy,gz');
const limits = {timeS:1e-12, forceMps2:1e-12, rateRadps:1e-12};
const cases = [
  [5,200,0,0,0], [10,200,0,0,0], [20,200,0,0,0],
  [7,137,-.001,-.012,.005], [37,211,.0007,.004,-.002],
];
let cursor=0;
const results = cases.map(([scanHz,rateHz,epochSec,syncSec,stampOffsetSec]) => {
  const periodSec=1/scanHz;
  const max = {timeS:0, forceMps2:0, rateRadps:0};
  let count=0, previous=-Infinity;
  for (let frame=0; frame<2*scanHz; ++frame) {
    const batch=simulateCanonicalImu({frameStartSec:frame*periodSec, periodSec, rateHz,
      epochSec, syncSec, stampOffsetSec},bodyAt);
    for (const m of batch) {
      const row=rows[cursor++]?.split(',').map(Number);
      assert.ok(row?.length===13 && row.every(Number.isFinite), 'invalid row '+cursor);
      assert.deepEqual(row.slice(0,6),[scanHz,rateHz,epochSec,syncSec,stampOffsetSec,frame]);
      const [t,ax,ay,az,gx,gy,gz]=row.slice(6);
      assert.ok(m.timestamp>previous);
      previous=m.timestamp;
      assert.equal(m.timestampNs,String(Math.round(t*1e9)));
      max.timeS=Math.max(max.timeS, Math.abs(m.timestamp-t));
      max.forceMps2=Math.max(max.forceMps2, Math.hypot(m.accel.x-ax,m.accel.y-ay,m.accel.z-az));
      max.rateRadps=Math.max(max.rateRadps, Math.hypot(m.gyro.x-gx,m.gyro.y-gy,m.gyro.z-gz));
      ++count;
    }
  }
  assert.equal(count,2*rateHz);
  for (const key of Object.keys(max) as (keyof typeof max)[]) {
    assert.ok(max[key]<limits[key], scanHz+' Hz '+key+' maximum '+max[key]);
  }
  return {scanHz, rateHz, epochSec, syncSec, stampOffsetSec, count, max};
});
assert.equal(cursor,rows.length);
console.log(JSON.stringify({schema:'imu-parity-v1', passed:true, samples:cursor, limits, results},null,2));
