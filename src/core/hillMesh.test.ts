import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh } from 'three';
import { createHillMesh, hillGround } from './hillMesh';
import { hillRoute } from './hillSites';

for (const id of ['alpine_pass','ridge_loop'] as const) {
  test(id + ': pavement and terrain form a single upward-facing triangulation', () => {
    // Weld only identical float coordinates. A tiny shoulder crack or a
    // disconnected UV seam would appear as an interior boundary in this test.
    const root = createHillMesh(id);
    const route = hillRoute(id);
    const x = route.map(p => p.x), y = route.map(p => p.y);
    const west = Math.min(...x)-700, east = Math.max(...x)+700;
    const south = Math.min(...y)-700, north = Math.max(...y)+700;
    const vertices = new Map<string,number>();
    const edges = new Map<number,number>();
    const inside: boolean[] = [];
    let faces = 0, maxError = 0;
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const index = mesh.geometry.index.array;
      const xyz = mesh.geometry.attributes.position.array;
      const ids: number[] = [];
      for (let i=0; i<xyz.length; i+=3) {
        const key = xyz[i]+','+xyz[i+1]+','+xyz[i+2];
        if (!vertices.has(key)) {
          vertices.set(key,vertices.size);
          inside.push(xyz[i]>west && xyz[i]<east && xyz[i+1]>south && xyz[i+1]<north);
        }
        ids.push(vertices.get(key)!);
      }
      for (let i=0;i<index.length;i+=3) {
        const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3;
        const area2 = (xyz[b]-xyz[a])*(xyz[c+1]-xyz[a+1])-(xyz[b+1]-xyz[a+1])*(xyz[c]-xyz[a]);
        assert.ok(area2>0,'folded or degenerate face');
        const centroid = (k: number) => (xyz[a+k]+xyz[b+k]+xyz[c+k])/3;
        const z = hillGround(id,centroid(0),centroid(1));
        maxError = Math.max(maxError,Math.abs(centroid(2)-z));
        for (let j=0;j<3;++j) {
          const from = ids[index[i+j]], to = ids[index[i+(j+1)%3]];
          const key = Math.min(from,to)*1e6+Math.max(from,to);
          const direction = from < to ? 1 : -1;
          const previous = edges.get(key);
          if (previous !== undefined) assert.equal(previous,-direction,'nonmanifold triangle adjacency');
          edges.set(key,(previous ?? 0)+direction);
        }
        ++faces;
      }
    });
    for (const [key,direction] of edges) {
      if (direction) assert.ok(!inside[Math.floor(key/1e6)] && !inside[key%1e6],'interior surface opening');
    }
    assert.equal(vertices.size-edges.size+faces,1,'Euler characteristic of a disc');
    assert.ok(maxError<1e-7,'float mesh and ground interpolation disagree');
    console.log(id,{faces,maxCentroidErrorM:maxError});
  });
}
