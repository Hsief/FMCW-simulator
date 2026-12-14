/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hillRoute, isHillSite, type HillSample } from '../src/core/hillSites';
import { quatFromEulerZYX } from '../src/core/math';
import { MeshBvhRegistry } from '../src/core/meshBvh';
import { loadModeledSite } from '../src/core/modeledSites';
import { ply } from './export_site_ply';

const [id, output, verifyWith] = process.argv.slice(2);
if (!isHillSite(id) || !output || process.argv.length > 5) {
  throw new Error('Usage: export_site.ts alpine_pass|ridge_loop NEW_DIR [path/to/fmcw_dataset]');
}
const dir = resolve(output);
mkdirSync(dir);
const { object } = await loadModeledSite(id);
const mesh = object.triMeshData!;
const cached = MeshBvhRegistry.getByKey('imported_' + object.importedAssetId)!;
assert.equal(cached.geometry.attributes.position.array, mesh.vertices);
assert.equal(cached.geometry.index!.array, mesh.indices);
assert.deepEqual(object.position, {x:0,y:0,z:0});
assert.deepEqual(object.rotationEuler, {x:0,y:0,z:0});
const save = (name: string, data: string | Buffer) => {
  writeFileSync(join(dir,name), data, {flag:'wx'});
  return createHash('sha256').update(data).digest('hex');
};
save('NOTICE.txt',readFileSync(new URL('../public/assets/hills/NOTICE.txt',import.meta.url)));
save('LICENSE',readFileSync(new URL('../LICENSE',import.meta.url)));
const plySHA256 = save('site.ply', ply(mesh));

// The local tangent plane is z = grade * forward + bank * left in
// horizontal coordinates. Its normal fixes the body up vector. The origin
// is on the centreline surface, not the optical centre or the car's COM.
function pose(p: HillSample) {
  const pitch = -Math.atan(p.grade);
  const roll = Math.atan(p.bank * Math.cos(pitch));
  const q = quatFromEulerZYX(roll,pitch,Math.atan2(p.ty,p.tx));
  return {position:{x:p.x,y:p.y,z:p.z},quaternion:q};
}
const route = hillRoute(id);
const poses = route.map(pose);
const period = .5;
const padding = 8;
const data = ['t,x,y,z,qx,qy,qz,qw'];
let lengthM = 0;
for (let i=-padding; i<=route.length+padding; ++i) {
  const {position:p, quaternion:q} = poses[(i+route.length)%route.length];
  data.push([i*period,p.x,p.y,p.z,q.x,q.y,q.z,q.w].join(','));
  if (i>=0 && i<route.length) {
    const next = poses[(i+1)%route.length].position;
    lengthM += Math.hypot(next.x-p.x,next.y-p.y,next.z-p.z);
  }
}
const trajectorySHA256 = save('trajectory.csv',data.join('\n')+'\n');
const manifest = {
  schema:'fmcw-hill-v1', site:id, asset:object.importedAssetId, scene:'site_mesh',
  vertices:mesh.vertices.length/3, triangles:mesh.indices.length/3, plySHA256, trajectorySHA256,
  world:'local ENU metres', body:'FLU centreline surface', pose:'T_WB xyzw',
  leverArmB:[0,0,1.65], knotPeriodSec:period, lapSeconds:period*route.length,
  padSecondsPerEnd:padding*period, stations:route.length, lengthM,
  notes:'Synthetic alignment. Static mesh is one object. Route is prescribed, not a physics replay.',
};
save('manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest));
if (verifyWith) {
  const { verifySite } = await import('./export_site_check');
  verifySite(dir,resolve(verifyWith),id,object,poses);
}
