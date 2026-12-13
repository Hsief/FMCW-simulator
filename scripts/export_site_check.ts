/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HillId } from '../src/core/hillSites';
import { quatRotateVec, vecAdd, vecDot } from '../src/core/math';
import { evaluateObjectStateAtTime } from '../src/core/scenes';
import { buildRayWorldAccel, intersectRayWorldAccel } from '../src/core/sensor';
import type { Pose6D, SceneObject } from '../src/core/types';

function probes() {
  // Three road probes plus a ring of slanted rays at targets above and
  // below the local horizon. All fire at the knot. No angle quantisation.
  const rays = [{x:0,y:0,z:-1},{x:0,y:.8,z:-.6},{x:0,y:-.8,z:-.6}];
  for (let j=0; j<12; ++j) {
    const a = (j+.31)*Math.PI/6, e = (j%2 ? .14 : -.077);
    rays.push({x:Math.cos(a)*Math.cos(e),y:Math.sin(a)*Math.cos(e),z:Math.sin(e)});
  }
  return rays;
}

function numeric(row: string, length: number) {
  const fields = row.split(',');
  assert.equal(fields.length,length);
  assert.ok(fields.every(x => x.trim() && Number.isFinite(Number(x))));
  return fields.map(Number);
}

/** A geometry and conventions check. The velocity and angular rate are
 * intentionally shared, not independently estimated from ground truth. */
export function verifySite(dir: string, binary: string, id: HillId, object: SceneObject, poses: Pose6D[]) {
  const rays = probes(), output = join(dir,'check'), rayPath = join(dir,'probes.csv');
  writeFileSync(rayPath,['dt_scan,ux,uy,uz,ring',
    ...rays.map((r,i) => [0,r.x,r.y,r.z,i].join(',')),''].join('\n'));
  const args = ['--out',output,'--site-mesh',join(dir,'site.ply'),'--trajectory-csv',join(dir,'trajectory.csv'),
    '--frames',String(poses.length),'--rate','2','--level','0','--rays',rayPath];
  const run = execFileSync(binary,args,{encoding:'utf8',timeout:120000});
  console.log(run.trim());
  const cfg = JSON.parse(readFileSync(join(output,'config.json'),'utf8'));
  assert.equal(cfg.scene,'site_mesh');
  assert.equal(cfg.trajectory,'pose_csv');
  assert.equal(cfg.sign,1);
  assert.equal(cfg.imu_hz,200);
  assert.equal(cfg.frame_period,.5);
  assert.equal(cfg.dt_sync,0);
  assert.deepEqual(cfg.p_BL,[0,0,1.65]);
  assert.deepEqual(cfg.R_BL,[[1,0,0],[0,1,0],[0,0,1]]);
  const rows = (name: string) => readFileSync(join(output,name+'.csv'),'utf8').trimEnd().split(/\r?\n/).slice(1);
  const states = rows('poses'), imu = rows('imu'), truth = rows('truth');
  assert.equal(states.length,poses.length);
  assert.equal(imu.length,poses.length*100);
  const hits = new Map<number,number[]>();
  for (const line of truth) {
    const p = numeric(line,18);
    const [i,j,ring,offset,t] = p;
    assert.equal(j,ring);
    assert.equal(t,i*.5);
    assert.equal(offset,0);
    assert.equal(p[13],1);
    assert.equal(p[14],0);
    hits.set(i*rays.length+j,p);
  }
  assert.equal(hits.size,truth.length);
  const accel = buildRayWorldAccel([evaluateObjectStateAtTime(object,0,id)],id,0,undefined,true);
  const max = { positionM:0, quaternionComponent:0, rangeM:0, pointWorldM:0, dopplerMps:0 };
  const limits = { positionM:1e-10, quaternionComponent:1e-12, rangeM:1e-8, pointWorldM:1e-8, dopplerMps:1e-10 };
  let matched = 0, misses = 0, roadHits = 0;
  for (const [i,{position:p,quaternion:q}] of poses.entries()) {
    const [frame,t,x,y,z,qx,qy,qz,qw,vx,vy,vz] = numeric(states[i],12);
    assert.equal(frame,i);
    assert.equal(t,i*.5);
    max.positionM = Math.max(max.positionM,Math.hypot(x-p.x,y-p.y,z-p.z));
    const sign = qx*q.x+qy*q.y+qz*q.z+qw*q.w < 0 ? -1 : 1;
    max.quaternionComponent = Math.max(max.quaternionComponent,
      Math.abs(qx-sign*q.x),Math.abs(qy-sign*q.y),Math.abs(qz-sign*q.z),Math.abs(qw-sign*q.w));
    const [time,,,,wx,wy] = numeric(imu[100*i],7);
    assert.equal(time,t);
    const origin = vecAdd(p,quatRotateVec(q,{x:0,y:0,z:1.65}));
    const velocity = vecAdd({x:vx,y:vy,z:vz},quatRotateVec(q,{x:wy*1.65,y:-wx*1.65,z:0}));
    for (const [j,ray] of rays.entries()) {
      const d = quatRotateVec(q,ray);
      const web = intersectRayWorldAccel(origin,d,cfg.min_range,cfg.max_range,accel);
      const native = hits.get(i*rays.length+j);
      if (j<3) {
        assert.ok(web && native && web.range<3, 'missing pavement at '+i+'/'+j);
        ++roadHits;
      }
      if (!web && !native) { ++misses; continue; }
      assert.ok(web && native,'visibility mismatch at '+i+'/'+j);
      assert.equal(web.objectId,object.id);
      ++matched;
      max.rangeM = Math.max(max.rangeM,Math.abs(web.range-native[8]));
      max.dopplerMps = Math.max(max.dopplerMps,Math.abs(-vecDot(d,velocity)-native[9]));
      max.pointWorldM = Math.max(max.pointWorldM,Math.hypot(
        web.pointWorld.x-native[10],web.pointWorld.y-native[11],web.pointWorld.z-native[12]));
    }
  }
  const emitted = poses.length*rays.length;
  assert.equal(matched+misses,emitted);
  assert.equal(matched,hits.size);
  assert.ok(matched>roadHits && misses>0);

  // A partial transfer must fail before creating a dataset.
  const bad = join(dir,'truncated.ply'), badOutput = join(dir,'rejected');
  writeFileSync(bad,readFileSync(join(dir,'site.ply')).subarray(0,-1));
  const invalid = spawnSync(binary,['--site-mesh',bad,'--out',badOutput],{encoding:'utf8',timeout:15000});
  unlinkSync(bad);
  assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/truncated PLY data/);
  assert.equal(existsSync(badOutput),false);

  const passed = (Object.keys(max) as (keyof typeof max)[]).every(k => max[k]<limits[k]);
  const report = {schema:'fmcw-hill-check-v1',site:id,passed,stations:poses.length,
    emitted,matched,misses,roadHits,truncatedRejected:true,max,limits};
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
  assert.ok(passed);
}
