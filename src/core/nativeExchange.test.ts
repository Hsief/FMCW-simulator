import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultLidarConfig } from './scenes';
import { encodeRays, frameSchedule, parseReport } from './nativeExchange';

test('native ray table preserves FLU, channel, order, clock and default schedule', () => {
  const s = {azimuthRad: Math.PI/2, elevationRad: Math.PI/4, channel:5, timeOffsetSec:.043, fovAttenuation:.8};
  const [header,a,b] = encodeRays([s,{...s,azimuthRad:0,elevationRad:0,timeOffsetSec:0}],20).trim().split('\n');
  assert.equal(header,'dt_scan,ux,uy,uz,ring');
  assert.equal(b,'0,1,0,0,5');
  const [dt,x,y,z,ring]=a.split(',').map(Number);
  assert.equal(dt,.043);
  assert.equal(ring,5);
  assert.ok(Math.abs(x)<1e-15 && Math.abs(y-Math.SQRT1_2)<1e-15 && Math.abs(z-Math.SQRT1_2)<1e-15);
  assert.ok(frameSchedule(createDefaultLidarConfig(),0).split('\n').length>100);
  assert.throws(()=>encodeRays([{...s,timeOffsetSec:.05}],20),/endpoint/);
  assert.throws(()=>encodeRays([{...s,channel:-1}],20),/direction/);
  assert.throws(()=>encodeRays([s],121),/rate/);
});

test('native metrics table keeps failed trials and missing RPE distinct from zero', () => {
  const trial = { scene:'tunnel',seed:42,level:1, sync:.001, doppler_sigma:.2,
    observations:{measured_hits:40, hit_retention:.8, doppler_rmse_mps:.21},
    algorithms:{irls:{failures:[], scores:{ate_rmse_m:0,velocity_rmse_mps:.001,rpe_rmse_m:null}},
      tof:{failures:[{frame:0}],scores:null}}};
  const scores = parseReport(JSON.stringify([trial]));
  assert.equal(scores[0].ate,0);
  assert.equal(scores[0].rpe,null);
  assert.equal(scores[1].failed,true);
  assert.equal(scores[1].ate,null);
  assert.equal(scores[0].sigma,.2);
  assert.throws(()=>parseReport(JSON.stringify([{...trial,seed:-1}])));
  assert.throws(()=>parseReport('{}'));
  assert.throws(()=>parseReport('[]'));
});
