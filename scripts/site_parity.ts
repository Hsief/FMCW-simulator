/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { T04, cableHeight, spans } from '../src/core/galleryT04';
import { SeededRandom, quatIdentity } from '../src/core/math';
import { MeshBvhRegistry } from '../src/core/meshBvh';
import { loadModeledSite } from '../src/core/modeledSites';
import { generateScanSchedule } from '../src/core/scanEngine';
import { createDefaultEgoConfig, createDefaultLidarConfig } from '../src/core/scenes';
import { simulateFmcwScan } from '../src/core/sensor';
import type { FmcwLidarConfig, GroundTruthState, TriMeshData } from '../src/core/types';

function ply({ vertices, indices }: TriMeshData) {
  const header = Buffer.from(['ply','format binary_little_endian 1.0','comment fmcw-site-v1 ENU metres',
    'element vertex ' + vertices.length/3,'property float x','property float y','property float z',
    'element face ' + indices.length/3,'property list uchar uint vertex_indices','end_header',''].join('\n'));
  const data = Buffer.alloc(header.length + vertices.length*4 + indices.length/3*13);
  let o = header.copy(data);
  for (const x of vertices) o = data.writeFloatLE(x,o);
  for (let i=0; i<indices.length; ++i) {
    if (i % 3 === 0) o = data.writeUInt8(3,o);
    o = data.writeUInt32LE(indices[i],o);
  }
  assert.equal(o,data.length);
  return data;
}

const executable = process.argv[2];
if (!executable) throw new Error('Supply fmcw_site_parity executable path and optionally a new output directory.');
const dir = process.argv[3] ? resolve(process.argv[3]) : mkdtempSync(join(tmpdir(),'fmcw-site-'));
if (process.argv[3]) mkdirSync(dir);
const { object } = await loadModeledSite('gallery_t04');
const mesh = object.triMeshData!;
const cached = MeshBvhRegistry.getByKey('imported_' + object.importedAssetId)!;
assert.equal(cached.geometry.attributes.position.array,mesh.vertices);
assert.equal(cached.geometry.index!.array,mesh.indices);
assert.equal(mesh.indices.length,3*T04.triangles);
assert.deepEqual(object.position,{ x:0,y:0,z:0 });
assert.deepEqual(object.rotationEuler,{ x:0,y:0,z:0 });
const bytes = ply(mesh);
const meshPath = join(dir,'site.ply');
writeFileSync(meshPath,bytes);
const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

function station(x: number, targets: typeof spans[number][]) {
  const start = { x, y: 0, z: 1.8 }, velocity = { x: 4, y: 0, z: 0 }, zero = { x:0,y:0,z:0 };
  const state: GroundTruthState = {
    frameIndex: 0, timestamp: 0, pose: { position: start, quaternion: quatIdentity() },
    velocityWorld: velocity, velocityBody: velocity, angularVelocityBody: { ...zero, z: 0.25 },
    accelBody: zero, trueImuAccelBias: zero, trueImuGyroBias: zero,
  };
  const schedule: NonNullable<FmcwLidarConfig['customSchedule']> = [];
  const probes: { id: number; x: number; y: number; z: number; radius: number }[] = [];
  const count = 180*6 + 3*targets.length;
  for (const wire of targets) for (const y of [-1.37,0.17,1.63]) {
    const id = schedule.length, t = id/count*0.1;
    const dx = wire.x-x-4*t, z = cableHeight(wire.sag,y);
    schedule.push({ azimuthDeg: (Math.atan2(y,dx)-0.25*t)*180/Math.PI,
      elevationDeg: Math.atan2(z-start.z,Math.hypot(dx,y))*180/Math.PI, timeOffsetFrac: id/count, channel: 6 });
    probes.push({ id, x: wire.x, y, z, radius: wire.radius });
  }
  for (let i=0;i<180;i++) {
    for (const [channel,elevationDeg] of [-32,-17,-7,9,21,37].entries()) {
      schedule.push({ azimuthDeg: i*2-179.61, elevationDeg, channel, timeOffsetFrac: schedule.length/count });
    }
  }
  const cfg: FmcwLidarConfig = {
    ...createDefaultLidarConfig(), modality: 'fmcw', scanRateHz: 10, scanMechanism: 'custom_schedule',
    customSchedule: schedule, minRange: 0.1, maxRange: 150, enableMotionDistortion: true,
    enablePerPointTimestamp: true, enableSecondaryTofLidar: false, multiReturnMode: 'strongest',
    dopplerSignConvention: 'approaching_negative', incidenceAngleDropoutDeg: 89.5,
    rangeNoiseStd: 0, rangeNoisePerMeter: 0, angleNoiseDeg: 0, beamDivergenceMrad: 0,
    dopplerNoiseStd: 0, dopplerBiasMps: 0, outlierRate: 0, dropoutRate: 0,
    maxUnambiguousVelMps: 0, rangeQuantizationM: 0, velocityQuantizationMps: 0,
  };
  const beams = generateScanSchedule(cfg,0);
  assert.equal(beams.length,count);
  const lines = [[count,0.1,cfg.minRange,cfg.maxRange,x,0,1.8,4,0,0,0,0,0.25].join(' ')];
  const index = new Map<number,number>();
  for (const [i,b] of beams.entries()) {
    const c = Math.cos(b.elevationRad);
    lines.push([b.timeOffsetSec,b.channel,c*Math.cos(b.azimuthRad),c*Math.sin(b.azimuthRad),
      Math.sin(b.elevationRad)].join(' '));
    index.set(b.timeOffsetSec,i);
  }
  assert.equal(index.size,count);
  const web = simulateFmcwScan({ frameIndex: 0, frameTimestamp: 0, egoTruthAtStart: state,
    egoConfig: createDefaultEgoConfig('gallery_t04'), sceneObjects: [object], lidarConfig: cfg,
    rng: new SeededRandom(731), disableFlatGround: true, usePhysicsEgoKinematics: true,
    motionSampling: { mode: 'per_ray' } });
  return { start, index, web, probes, beams, lines };
}

const runs = [station(-67,[spans[0],spans[1]]),station(0,[]),station(46,[spans[2]])];
const input = ['fmcw-scans-v1 ' + runs.length,...runs.flatMap(r => r.lines),''].join('\n');
writeFileSync(join(dir,'scans.txt'),input);
const raw = execFileSync(resolve(executable),[meshPath],{ input, encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024 });
writeFileSync(join(dir,'native.json'),raw);
const native = JSON.parse(raw) as { triangles: number; frames: number[][][] };
assert.equal(native.triangles,T04.triangles);
assert.equal(native.frames.length,runs.length);
const limits = { rangeM: 1e-10, dopplerMps: 1e-10, timeS: 1e-12, localM: 1e-10, worldM: 1e-10 };
const results = runs.map(({ start, index, web, beams, probes },j) => {
  const frame = native.frames[j];
  const nativeHits = new Map(frame.map(row => [row[0],row]));
  const webHits = new Map<number,number>();
  for (const [k,point] of web.scan.entries()) {
    const id = index.get(point.timeOffset);
    assert.ok(id !== undefined,'unexpected web emission time ' + point.timeOffset);
    webHits.set(id,k);
  }
  assert.equal(nativeHits.size,frame.length);
  assert.equal(webHits.size,web.scan.length);
  assert.ok(webHits.size > 0);
  const max = { rangeM: 0, dopplerMps: 0, timeS: 0, localM: 0, worldM: 0 };
  const mismatches: number[] = [];
  let matched=0, missed=0;
  for (const [id,b] of beams.entries()) {
    const n = nativeHits.get(id), k = webHits.get(id);
    if (!n && k === undefined) { missed++; continue; }
    if (!n || k === undefined) { mismatches.push(id); continue; }
    const p = web.scan[k], q = web.scanClean[k];
    assert.equal(web.truth[k].objectId,object.id);
    assert.equal(p.ring,b.channel);
    assert.equal(n[1],b.channel);
    matched++;
    const errors = { rangeM: Math.abs(n[3]-p.range), dopplerMps: Math.abs(n[4]-p.doppler),
      timeS: Math.max(Math.abs(n[2]-b.timeOffsetSec),Math.abs(n[2]-p.timestamp)),
      localM: Math.max(Math.abs(n[5]-p.x),Math.abs(n[6]-p.y),Math.abs(n[7]-p.z)),
      worldM: Math.max(Math.abs(n[8]-start.x-q.xComp!),Math.abs(n[9]-q.yComp!),Math.abs(n[10]-start.z-q.zComp!)) };
    let failed = false;
    for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
      max[key] = Math.max(max[key],errors[key]);
      if (!(errors[key] < limits[key])) failed = true;
    }
    if (failed) mismatches.push(id);
  }
  const wireChecks = probes.map(p => {
    const n = nativeHits.get(p.id);
    assert.ok(n && webHits.has(p.id),'missing wire at x=' + p.x);
    const centerDistance = Math.hypot(n[8]-p.x,n[9]-p.y,n[10]-p.z);
    assert.ok(centerDistance > 0.9*p.radius && centerDistance < 1.1*p.radius,'wrong surface at x=' + p.x);
    return { id: p.id, x: p.x, targetY: p.y, rangeM: n[3], centerDistanceM: centerDistance };
  });
  return { start, emitted: beams.length, nativeHits: frame.length, webHits: web.scan.length, matched,
    missed, mismatches, max, wireChecks };
});
const passed = results.every(r => r.mismatches.length === 0 && r.matched === r.nativeHits && r.matched === r.webHits);
const report = { schema: 'fmcw-site-parity-report-v1', passed, vertices: mesh.vertices.length/3,
  triangles: native.triangles, plySHA256: hash(bytes), scansSHA256: hash(input), limits, results };
writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
console.error('Verification artifacts:',dir);
if (!passed) process.exitCode = 1;
