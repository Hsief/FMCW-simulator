/// <reference types="node" />
import { strict as assert } from 'node:assert';
import type { TriMeshData } from '../src/core/types';

// Shared with the T04 analytic probes. This exact binary subset is the
// format accepted by fmcwsim::loadSiteMesh. Vertices are already float32.
export function ply({ vertices, indices }: TriMeshData) {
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
