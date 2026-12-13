/**
 * node --import tsx docs/examples/hill_probe.ts [new-output-directory]
 * Optional CSV output is synthetic road reference geometry, never sensor input.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cpus } from 'node:os';
import { hillRoute, isHillSite } from '../../src/core/hillSites';
import { loadModeledSite, builtInAssetId } from '../../src/core/modeledSites';
import { MeshBvhRegistry, raycastMeshBvhFirst } from '../../src/core/meshBvh';

const dir = process.argv[2];
if (dir) mkdirSync(dir);
const directions: [number,number,number][] = [];
for (let ring=0; ring<16; ++ring) {
  const el = (-20+2*ring)*Math.PI/180;
  for (let j=0; j<2048; ++j) {
    const az = j*Math.PI/1024;
    directions.push([Math.cos(el)*Math.cos(az),Math.cos(el)*Math.sin(az),Math.sin(el)]);
  }
}
console.log(process.version,process.platform,cpus()[0]?.model);
for (const id of ['urban_xl','alpine_pass','ridge_loop'] as const) {
  const begin = performance.now();
  await loadModeledSite(id);
  const loadMs = performance.now()-begin;
  const entry = MeshBvhRegistry.getByKey('imported_'+builtInAssetId(id))!;
  const x = id === 'urban_xl' ? -900 : 0;
  const passes: number[] = [];
  let count = -1;
  for (let repeat = 0; repeat < 9; repeat++) {
    let hits = 0;
    const t = performance.now();
    for (const d of directions) {
      if (raycastMeshBvhFirst(entry,x,0,1.8,d[0],d[1],d[2],.1,160)) ++hits;
    }
    const ms = performance.now()-t;
    if (repeat > 0 && hits !== count) throw new Error('hit count changed in '+id);
    count = hits;
    if (repeat >= 2) passes.push(ms);
  }
  console.log(JSON.stringify({id, triangles:entry.triangleCount, loadMs, rays:directions.length, hits:count,
    medianMs:passes.slice().sort((a,b)=>a-b)[3],passes}));
  if (!isHillSite(id) || !dir) continue;
  const points = hillRoute(id);
  const csv = ['index,plan_m,arc_m,x_m,y_m,z_m,yaw_rad,grade,bank,curvature_per_m'];
  let arc = 0;
  points.forEach((p,i) => {
    const q = points[(i+1)%points.length];
    csv.push([i,p.s,arc,p.x,p.y,p.z,Math.atan2(p.ty,p.tx),p.grade,p.bank,p.curvature].join(','));
    arc += Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);
  });
  writeFileSync(join(dir,id+'.csv'),csv.join('\n')+'\n',{flag:'wx'});
  console.log(id,'3D length including closure',arc);
}
