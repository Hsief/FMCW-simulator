/** Microbenchmark only. Isolates broad-phase AABB work from rendering, TLAS traversal and ray tests. */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { loadModeledSite } from '../src/core/modeledSites';
import { MeshBvhRegistry } from '../src/core/meshBvh';
import { quatFromEulerZYX } from '../src/core/math';
import { computeObjectWorldAabb } from '../src/core/world';

const { object } = await loadModeledSite('gallery_t04');
const entry = MeshBvhRegistry.getByKey('imported_' + object.id)!;
const mesh = object.triMeshData!;
assert.equal(entry.geometry.attributes.position.array, mesh.vertices);
const count = 1000;
const poses = Array.from({ length: count }, (_, i) => ({
  p: { x: i * .1, y: i - 4, z: .5 }, q: quatFromEulerZYX(.01 * i, -.03 * i, .07 * i),
}));
function run(useBounds: boolean) {
  const start = performance.now();
  let sum = 0;
  for (const { p, q } of poses) {
    const b = computeObjectWorldAabb(p, q, [], mesh, useBounds ? entry : null);
    sum += b.maxX + b.maxY + b.maxZ + b.minX + b.minY + b.minZ;
  }
  return { ms: performance.now() - start, sum };
}
const trials: number[][] = [[], []];
for (let i = 0; i < 9; i++) {
  const order = i % 2 ? [true, false] : [false, true];
  const pair = order.map(run);
  assert.equal(pair[0].sum, pair[1].sum);
  if (i >= 2) order.forEach((flag, j) => trials[Number(flag)].push(pair[j].ms));
}
const median = trials.map(t => [...t].sort((a, b) => a - b)[3]);
console.log(JSON.stringify({
  platform: process.platform, cpu: cpus()[0]?.model, node: process.version, site: object.id,
  poses_per_trial: count, vertices: mesh.vertices.length / 3,
  full_reduction_ms: trials[0], cached_bounds_ms: trials[1],
  medians_ms: median, scope: 'AABB only, 2 paired warm-ups and 7 paired trials',
}, null, 2));
