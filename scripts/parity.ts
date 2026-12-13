/// <reference types="node" />
/** Run with node --import tsx scripts/parity.ts <path-to-fmcw_parity[.exe]> */
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SeededRandom, quatFromEulerZYX, quatIdentity, quatRotateVec, vecAdd } from '../src/core/math';
import { analyticScanCase } from '../src/core/researchValidation';
import { createDefaultEgoConfig, createDefaultLidarConfig, createWallObject } from '../src/core/scenes';
import { generateScanSchedule } from '../src/core/scanEngine';
import { ImuSimulator, simulateFmcwScan } from '../src/core/sensor';
import type { FmcwLidarConfig, GroundTruthState, ObjectStateAtTime, Vec3 } from '../src/core/types';

interface NativeHit {
  id: number; ring: number; object: number; dynamic: number;
  time: number; dt: number; range: number; doppler: number;
  local: number[]; world: number[]; wire: number[];
}
interface NativeFrame { points: NativeHit[]; imu: number[][] }
type Case = 'plane' | 'moving' | 'reversed';
const zero: Vec3 = { x: 0, y: 0, z: 0 };
const limits = { timeS: 1e-12, rangeM: 1e-10, dopplerMps: 1e-10,
  localM: 1e-10, worldM: 1e-10, wireM: 1e-5, wireMps: 1e-6, wireTimeS: 5e-9 };

function initialState(moving: boolean): GroundTruthState {
  // Web physics takes the optical state, whereas P1 takes the carrier state.
  // omega x lever = (-0.3,0.84,0) in world coordinates at t=0.
  const yaw = moving ? 0.07 : 0;
  const velocityWorld = moving ? { x: 3.7, y: 0.84, z: 0 } : { x: 4, y: 0, z: 0 };
  const body = { position: { x: 0, y: 0, z: 2 }, quaternion: quatIdentity() };
  return {
    frameIndex: 0, timestamp: 0, carrierPose: moving ? body : undefined,
    pose: moving ? { position: { x: 0.7, y: 0.25, z: 2.1 }, quaternion: quatFromEulerZYX(0,0,yaw) } : body,
    velocityWorld, velocityBody: quatRotateVec(quatFromEulerZYX(0,0,-yaw),velocityWorld),
    angularVelocityBody: { x: 0, y: 0, z: 1.2 }, accelBody: zero,
    trueImuAccelBias: zero, trueImuGyroBias: zero,
  };
}

function compare(name: Case, native: NativeFrame) {
  const moving = name !== 'plane';
  const state = initialState(moving);
  const target: ObjectStateAtTime = {
    id: 'rotating_box', isDynamic: true,
    pose: { position: { x: 9, y: 0, z: 2 }, quaternion: quatIdentity() },
    linearVelocityWorld: { x: 0.5, y: -0.4, z: 0.3 },
    angularVelocityWorld: { x: 0, y: 0, z: 1.3 },
    colliders: [{ kind: 'obb', offset: zero, size: { x: 0.75, y: 1.5, z: 1.5 }, reflectivity: 0.68 }],
  };
  const config: FmcwLidarConfig = {
    ...createDefaultLidarConfig(), modality: 'fmcw', scanRateHz: 10, scanMechanism: 'custom_schedule',
    customSchedule: Array.from({ length: moving ? 257 : 97 }, (_, i) => moving
      ? { azimuthDeg: i % 17 === 0 ? 180 : -24 + 48*i/256, elevationDeg: -3 + 2*(i%4),
          timeOffsetFrac: i / 257, channel: i % 4 }
      : { azimuthDeg: 0, elevationDeg: 0, timeOffsetFrac: i / 96, channel: 0 }),
    enableMotionDistortion: true, enablePerPointTimestamp: true, enableSecondaryTofLidar: false,
    multiReturnMode: 'strongest', minRange: 0.1, maxRange: 100,
    dopplerSignConvention: name === 'reversed' ? 'approaching_positive' : 'approaching_negative',
    incidenceAngleDropoutDeg: moving ? 89.5 : createDefaultLidarConfig().incidenceAngleDropoutDeg,
    rangeNoiseStd: 0, rangeNoisePerMeter: 0, angleNoiseDeg: 0, beamDivergenceMrad: 0,
    dopplerNoiseStd: 0, dopplerBiasMps: 0, outlierRate: 0, dropoutRate: 0,
    maxUnambiguousVelMps: 0, rangeQuantizationM: 0, velocityQuantizationMps: 0,
  };
  const result = simulateFmcwScan({
    frameIndex: 0, frameTimestamp: 0, egoTruthAtStart: state,
    egoConfig: createDefaultEgoConfig('large_city'), lidarConfig: config,
    sceneObjects: [createWallObject('analytic_plane','Analytic plane',{ x: 20, y: 0, z: 0 },{ x: 1, y: 100, z: 30 })],
    physicsDynamicStates: moving ? [target] : undefined,
    rng: new SeededRandom(731), disableFlatGround: true, usePhysicsEgoKinematics: true,
    motionSampling: { mode: 'per_ray' },
  });
  const beams = generateScanSchedule(config,0);
  // All fixtures have unique emission times. Assert exact missed-ray IDs too.
  const expected = beams.map((_,i) => i).filter(i => !moving || i % 17 !== 0);
  assert.deepEqual(native.points.map(h => h.id), expected, name + ' native hit IDs');
  for (const array of [result.scan, result.scanClean, result.truth])
    assert.equal(array.length, expected.length, name + ' web return count');
  const max = { timeS: 0, rangeM: 0, dopplerMps: 0, localM: 0, worldM: 0, wireM: 0, wireMps: 0, wireTimeS: 0 };
  let dynamic = 0;
  for (let k = 0; k < expected.length; k++) {
    const id = expected[k], n = native.points[k], w = result.scan[k], clean = result.scanClean[k];
    const label = result.truth[k], beam = beams[id];
    const check = (key: keyof typeof max, a: number, b: number) => {
      const d = Math.abs(a-b);
      assert.ok(Number.isFinite(a) && Number.isFinite(b) && d < limits[key],
        name + ' ray ' + id + ' ' + key + ' mismatch ' + a + ' vs ' + b);
      max[key] = Math.max(max[key],d);
    };
    const boundary = !moving && id === 96;
    const dt = boundary ? 0 : beam.timeOffsetSec;
    check('timeS',n.dt,dt);
    check('timeS',n.time,beam.timeOffsetSec);
    check('timeS',w.timeOffset,beam.timeOffsetSec);
    check('timeS',w.timestamp,n.time);
    assert.equal(w.ring,beam.channel);
    assert.equal(n.ring,beam.channel);
    assert.equal(label.objectId, n.object === 2 ? 'rotating_box' : 'analytic_plane');
    assert.equal(n.object, label.isDynamic ? 2 : 1);
    assert.equal(n.dynamic, Number(label.isDynamic));
    if (label.isDynamic) dynamic++;
    check('rangeM',n.range,w.range);
    check('dopplerMps',n.doppler,w.doppler);
    const world = vecAdd(state.pose.position,quatRotateVec(state.pose.quaternion,
      { x: clean.xComp!, y: clean.yComp!, z: clean.zComp! }));
    for (const [axis,key] of (['x','y','z'] as const).entries()) {
      check('localM',n.local[axis],w[key]);
      check('worldM',n.world[axis],world[key]);
      check('wireM',n.wire[axis],w[key]);
    }
    check('wireM',n.wire[3],w.range);
    check('wireMps',n.wire[4],w.doppler);
    check('wireTimeS',n.wire[5],dt);
    if (!moving) {
      const t = beam.timeOffsetSec;
      const r = (19.5 - 4*t) / Math.cos(1.2*t), v = -4*Math.cos(1.2*t);
      for (const p of [n,w]) {
        assert.ok(Math.abs(p.range-r) < limits.rangeM && Math.abs(p.doppler-v) < limits.dopplerMps,
          'closed-form plane mismatch at ray ' + id);
      }
    }
  }
  if (moving) assert.ok(dynamic > 0 && dynamic < expected.length);
  else assert.equal(dynamic,0);
  return { emitted: beams.length, matched: expected.length, missed: beams.length-expected.length,
    dynamic, endpointInNextNativeFrame: !moving, max };
}

function inspectLegacyImu(native: NativeFrame) {
  const imu = new ImuSimulator({
    enabled: true, enableSecondaryImu: false, rateHz: 200, accelNoiseStd: 0, gyroNoiseStd: 0,
    accelBiasInit: zero, gyroBiasInit: zero, accelBiasWalkStd: 0, gyroBiasWalkStd: 0,
    accelScaleErrorPpm: 0, gyroScaleErrorPpm: 0, extrinsicTranslation: zero,
    extrinsicRotationDeg: zero, timeOffsetSec: 0,
  });
  const web = imu.generateSamplesFromPhysicsState(0,0.1,initialState(false),new SeededRandom(731));
  assert.equal(web.length,20);
  assert.equal(native.imu.length,20);
  const delta = web[0].accel.z - native.imu[0][3];
  for (let i = 0; i < 20; ++i) {
    const [t,ax,ay,az,wx,wy,wz] = native.imu[i];
    const p = web[i];
    assert.ok(Math.abs(t-i/200) < limits.timeS && Math.abs(p.timestamp-(i+1)/200) < limits.timeS);
    assert.ok(Math.abs(az-9.80665) < 1e-12 && Math.abs(p.accel.z-9.81) < 1e-12);
    assert.ok(Math.abs(wz-1.2) < 1e-12 && Math.abs(p.gyro.z-1.2) < 1e-12);
    assert.ok(Math.hypot(ax,ay,wx,wy,p.accel.x,p.accel.y,p.gyro.x,p.gyro.y) < 1e-12);
  }
  return { equivalent: false, nativeWindow: '[0,T)', webWindow: '(0,T]',
    commonTicks: 19, ordinalOffsetS: web[0].timestamp-native.imu[0][0], webMinusNativeGravityMps2: delta };
}

const input = process.argv[2];
if (!input) throw new Error('Provide the fmcw_parity binary path or its .json output.');
const data = input.endsWith('.json') ? readFileSync(input,'utf8')
  : execFileSync(resolve(input),[],{ encoding: 'utf8', timeout: 30000 });
const native = JSON.parse(data) as Record<Case, NativeFrame> & { schema: string };
assert.equal(native.schema,'fmcw-parity-v1');
const control = analyticScanCase(97);
assert.ok(control.returnedPoints === 97 && control.maxRangeErrorM < limits.rangeM &&
  control.maxDopplerErrorMps < limits.dopplerMps, 'existing web analytic control failed');
const plane = compare('plane',native.plane);
const moving = compare('moving',native.moving);
const reversed = compare('reversed',native.reversed);
for (const [i,h] of native.moving.points.entries())
  assert.ok(Math.abs(h.doppler + native.reversed.points[i].doppler) < limits.dopplerMps);
console.log(JSON.stringify({ schema: 'fmcw-parity-report-v1', lidarPassed: true, limits,
  plane, moving, reversed, legacyImu: inspectLegacyImu(native.plane) },null,2));
