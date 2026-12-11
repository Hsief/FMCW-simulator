/**
 * Build the browser Bistro derivative from public, licensed source assets.
 *
 * npm install --prefix ./asset-tools @gltf-transform/core@4.5.1 meshoptimizer@1.3.0 sharp@0.35.6
 * BISTRO_TOOL_ROOT=./asset-tools node scripts/prepare_bistro.mjs /path/to/source-directory
 *
 * Source directory: bistro-niagara.gltf, bistro.bin, bistro-source.glb,
 * niagara-license.txt, ludicon-license.txt. See public/assets/bistro/ATTRIBUTION.md.
 * Source GLB geometry is NOT used. The upstream niagara_bistro accessors and BIN
 * supply all geometry; only indexed PBR materials and AVIF imagery come from Ludicon.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
const toolRoot = path.resolve(process.env.BISTRO_TOOL_ROOT ?? '.');
const dep = (name) => import(pathToFileURL(path.join(toolRoot, 'node_modules', name)).href);
const { NodeIO, getBounds } = await dep('@gltf-transform/core/dist/index.js');
const { MeshoptSimplifier } = await dep('meshoptimizer/index.js');
const { default: sharp } = await dep('sharp/dist/index.mjs');
await MeshoptSimplifier.ready;
sharp.cache(false);
sharp.concurrency(1);
const dir = path.resolve(process.argv[2] ?? 'scene-source');
const dest = path.resolve(process.argv[3] ?? 'public/assets/bistro');
const cache = path.join(dir, '.bistro-webp-v1');
await fs.mkdir(dest, { recursive: true });
await fs.mkdir(cache, { recursive: true });
const sha = (data) => createHash('sha256').update(data).digest('hex');
const niagaraBytes = await fs.readFile(path.join(dir, 'bistro-niagara.gltf'));
const niagara = JSON.parse(niagaraBytes.toString());
const bin = await fs.readFile(path.join(dir, 'bistro.bin'));
const avifGlb = await fs.readFile(path.join(dir, 'bistro-source.glb'));
const jsonLength = avifGlb.readUInt32LE(12);
const avif = JSON.parse(avifGlb.subarray(20, 20 + jsonLength).toString());
const binStart = 28 + jsonLength;
if (niagara.buffers[0].byteLength !== bin.length || !niagara.meshes.every((m, i) => m.primitives.every((p, k) => p.material === avif.meshes[i].primitives[k].material)) || !niagara.materials.every((m, i) => m.name === avif.materials[i].name)) throw new Error('The supplied asset revisions do not have matching meshes/materials');
const lastView = niagara.bufferViews.findIndex((v) => v.buffer !== 0);
const lastAccessor = niagara.accessors.findIndex((a) => a.bufferView >= lastView);
const geometryJson = {
  asset: { version: '2.0' }, scenes: [{ nodes: [0] }], scene: 0,
  nodes: niagara.nodes.map(({ extensions, camera, ...node }) => node),
  meshes: niagara.meshes, buffers: [niagara.buffers[0]],
  bufferViews: niagara.bufferViews.slice(0, lastView), accessors: niagara.accessors.slice(0, lastAccessor),
  materials: niagara.materials.map((m) => ({ name: m.name })),
};
const document = await new NodeIO().readJSON({ json: geometryJson, resources: { 'bistro.bin': bin } });
const root = document.getRoot();
const level = root.listNodes().find((n) => n.getName() === 'Level');
const retained = level.listChildren().filter((n) => !/^(Props_Interior.*|CameraAmazon|Decals_Building_05)$/.test(n.getName()));
const materialIndex = new Map(root.listMaterials().map((m, i) => [m, i]));
const records = [];
const materialSet = new Set();
for (const group of retained) {
  group.traverse((node) => {
    if (!node.getMesh()) return;
    for (const prim of node.getMesh().listPrimitives()) {
      const material = materialIndex.get(prim.getMaterial());
      if (material === undefined) throw new Error('Missing material in source');
      const materialName = niagara.materials[material].name;
      const ancestor = node.getParentNode()?.getParentNode()?.getName() ?? '';
      // Omit miniature table decorations that add high triangle cost with no
      // meaningful driving-distance silhouette. Architecture and roads remain.
      if (/AshTray|NapkinHolder|LiquorBottle|Cigarette|WineBottle|Cocktail|WineGlass|CoffeeCup/i.test(ancestor)) continue;
      records.push({ node, prim, material, materialName, group: group.getName() });
      materialSet.add(material);
    }
  });
}
const materialIds = [...materialSet].sort((a, b) => a - b);
const materials = materialIds.map((i) => structuredClone(avif.materials[i]));
const textureIds = new Map();
const textures = [];
const images = [];
const imageIndex = new Map();
const textureWork = new Map();
function remapTexture(slot, detail) {
  if (!slot) return;
  const sourceId = slot.index;
  const source = avif.textures[sourceId];
  const imageId = source.extensions.EXT_texture_avif.source;
  const resolution = detail ? 768 : 384;
  textureWork.set(imageId, Math.max(resolution, textureWork.get(imageId) ?? 0));
  if (!imageIndex.has(imageId)) {
    imageIndex.set(imageId, images.length);
    images.push({ uri: `textures/${String(imageId).padStart(3, '0')}.webp`, mimeType: 'image/webp' });
  }
  if (!textureIds.has(sourceId)) {
    textureIds.set(sourceId, textures.length);
    textures.push({ sampler: source.sampler, extensions: { EXT_texture_webp: { source: imageIndex.get(imageId) } } });
  }
  slot.index = textureIds.get(sourceId);
}
for (const m of materials) {
  // The upstream AVIF scooter albedo (image 177) fails libheif decoding in
  // both the GLB and loose AVIF. Keep its geometry and healthy normal/specular
  // maps, and explicitly assign flat base colors to just these three materials.
  if (m.pbrMetallicRoughness?.baseColorTexture?.index === 138) {
    delete m.pbrMetallicRoughness.baseColorTexture;
    m.pbrMetallicRoughness.baseColorFactor = /_tire/i.test(m.name) ? [0.025,0.025,0.025,1]
      : /_wheel_rim/i.test(m.name) ? [0.32,0.32,0.32,1] : [0.34,0.075,0.05,1];
  }
  remapTexture(m.pbrMetallicRoughness?.baseColorTexture, true);
  remapTexture(m.pbrMetallicRoughness?.metallicRoughnessTexture, false);
  remapTexture(m.normalTexture, false);
  remapTexture(m.occlusionTexture, false);
  remapTexture(m.emissiveTexture, true);
  remapTexture(m.extensions?.KHR_materials_specular?.specularTexture, false);
  remapTexture(m.extensions?.KHR_materials_specular?.specularColorTexture, false);
  remapTexture(m.extensions?.KHR_materials_transmission?.transmissionTexture, false);
}
await fs.mkdir(path.join(dest, 'textures'), { recursive: true });
console.log('Exterior:', records.length, 'mesh instances,', materials.length, 'materials,', textureWork.size, 'textures. Geometry:', getBounds(level));
let cursor = 0;
const work = [...textureWork.entries()];
const badTextures = [];
async function textureWorker() {
  while (cursor < work.length) {
    const [imageId, resolution] = work[cursor++];
    const view = avif.bufferViews[avif.images[imageId].bufferView];
    const offset = binStart + (view.byteOffset ?? 0);
    const raw = avifGlb.subarray(offset, offset + view.byteLength);
    const cached = path.join(cache, `${imageId}-${resolution}-${sha(raw).slice(0, 10)}.webp`);
    if (!existsSync(cached)) {
      try { await sharp(raw, { limitInputPixels: 268402689 }).resize(resolution, resolution, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: resolution === 768 ? 84 : 80, effort: 3, alphaQuality: 90 }).toFile(cached); } catch (error) { console.warn(`Bad AVIF ${imageId}: ${error.message}`); badTextures.push(imageId); continue; }
    }
    await fs.copyFile(cached, path.join(dest, images[imageIndex.get(imageId)].uri));
    if (cursor % 20 === 0) console.log(`Texture progress: ${cursor}/${work.length}`);
  }
}
const textureJob = Promise.all([textureWorker(), textureWorker()]);
await textureJob;
console.log('Textures ready; unresolved:', badTextures);

// Pack discrete views into hosting-friendly files. Geometry remains standard
// FLOAT attributes/unsigned indices (no runtime mesh decoder or hidden LOD).
const gltf = {
  asset: { version: '2.0', generator: 'FMCW simulator · scripts/prepare_bistro.mjs', copyright: 'Amazon Lumberyard (2017), NVIDIA GameWorks, Ludicon LLC. See ATTRIBUTION.md' },
  scene: 0, scenes: [{ name: 'Amazon Lumberyard Bistro · Exterior', nodes: [] }],
  extensionsUsed: ['EXT_texture_webp', 'KHR_materials_specular', 'KHR_materials_transmission'],
  extensionsRequired: ['EXT_texture_webp'],
  nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
  materials, textures, images: [], samplers: avif.samplers,
};
const MAX_BUFFER_BYTES = 10 * 1024 * 1024;
const packs = [];
let pack = null;
function addView(data, kind, target) {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length > MAX_BUFFER_BYTES) throw new Error(`Oversized ${kind} view: ${bytes.length}`);
  if (!pack || pack.kind !== kind || pack.length + bytes.length + 3 > MAX_BUFFER_BYTES) {
    pack = { kind, length: 0, chunks: [], index: packs.length };
    packs.push(pack);
  }
  const padding = (4 - (pack.length % 4)) % 4;
  if (padding) { pack.chunks.push(Buffer.alloc(padding)); pack.length += padding; }
  const view = { buffer: pack.index, byteOffset: pack.length, byteLength: bytes.length };
  if (target) view.target = target;
  gltf.bufferViews.push(view);
  pack.chunks.push(bytes);
  pack.length += bytes.length;
  return gltf.bufferViews.length - 1;
}
function accessor(array, type, size, extrema) {
  const isIndex = type === 'SCALAR';
  const componentType = array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123 : 5125;
  const bufferView = addView(array, 'geometry', isIndex ? 34963 : 34962);
  gltf.accessors.push({ bufferView, type, count: array.length / size, componentType, ...extrema });
  return gltf.accessors.length - 1;
}
const simplified = new Map();
let inputTriangles = 0, finalTriangles = 0, vertices = 0;
const bounds = new THREE.Box3();
const materialGroups = materialIds.map((id) => records.filter((r) => r.material === id));
function preparePrimitive(record) {
  const { prim, group } = record;
  if (simplified.has(prim)) return simplified.get(prim);
  const position = prim.getAttribute('POSITION').getArray();
  const normal = prim.getAttribute('NORMAL').getArray();
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  const sourceIndices = Uint32Array.from(prim.getIndices().getArray());
  if (position.length % 3 || !position.every(Number.isFinite) || !normal.every(Number.isFinite) || !uv.every(Number.isFinite)) throw new Error('Source contains invalid vertex data');
  if (!sourceIndices.every((i) => i < position.length / 3)) throw new Error('Index out of bounds in source');
  let indices = sourceIndices;
  if (indices.length > 96) {
    const isRoad = group === 'Roads';
    const isTree = group === 'Vegetation';
    // Keep street surfaces and curbs near original. Architectural details and
    // vegetation use lossy topology-aware simplification with UV/normal seams.
    const ratio = isRoad ? 0.75 : isTree ? 0.15 : 0.23;
    const maxError = isRoad ? 0.0006 : isTree ? 0.012 : 0.007;
    const target = Math.max(30, Math.floor(indices.length * ratio / 3) * 3);
    const [reduced] = MeshoptSimplifier.simplify(indices, position, 3, target, maxError, isRoad ? ['LockBorder'] : ['Permissive', 'Prune']);
    if (reduced.length >= 3) indices = reduced;
  }
  const [remap, vertexCount] = MeshoptSimplifier.compactMesh(indices);
  const p = new Float32Array(vertexCount * 3), n = new Float32Array(vertexCount * 3), tex = new Float32Array(vertexCount * 2);
  for (let i = 0; i < remap.length; i++) {
    const to = remap[i];
    if (to >= vertexCount) continue;
    p.set(position.subarray(3*i, 3*i+3), 3*to);
    n.set(normal.subarray(3*i, 3*i+3), 3*to);
    tex.set(uv.subarray(2*i, 2*i+2), 2*to);
  }
  const result = { p, n, tex, indices, originalCount: sourceIndices.length / 3, vertexCount };
  simplified.set(prim, result);
  return result;
}
function emitBatch(batch, mat) {
  if (!batch.length) return;
  const count = batch.reduce((s, item) => s + item.data.vertexCount, 0);
  const indexCount = batch.reduce((s, item) => s + item.data.indices.length, 0);
  const pos = new Float32Array(count * 3), normals = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const indices = count <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  let base = 0, indexOffset = 0;
  const pending = new THREE.Vector3();
  const bbox = new THREE.Box3();
  for (const { node, data } of batch) {
    const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const mirrored = matrix.determinant() < 0;
    for (let i = 0; i < data.vertexCount; i++) {
      pending.fromArray(data.p, 3*i).applyMatrix4(matrix);
      pending.toArray(pos, 3*(base+i));
      pending.fromArray(pos, 3*(base+i));
      bbox.expandByPoint(pending);
      pending.fromArray(data.n, 3*i).applyMatrix3(normalMatrix).normalize().toArray(normals, 3*(base+i));
    }
    uv.set(data.tex, base*2);
    for (let i = 0; i < data.indices.length; i += 3) {
      indices[indexOffset++] = base + data.indices[i];
      indices[indexOffset++] = base + data.indices[i + (mirrored ? 2 : 1)];
      indices[indexOffset++] = base + data.indices[i + (mirrored ? 1 : 2)];
    }
    inputTriangles += data.originalCount;
    base += data.vertexCount;
  }
  if (!indices.every((i) => i < count) || !pos.every(Number.isFinite)) throw new Error('Corrupt export geometry');
  bounds.union(bbox);
  finalTriangles += indices.length / 3;
  vertices += count;
  const meshIdx = gltf.meshes.length;
  gltf.meshes.push({ name: materials[mat].name, primitives: [{ attributes: {
    POSITION: accessor(pos, 'VEC3', 3, { min: bbox.min.toArray(), max: bbox.max.toArray() }),
    NORMAL: accessor(normals, 'VEC3', 3), TEXCOORD_0: accessor(uv, 'VEC2', 2),
  }, indices: accessor(indices, 'SCALAR', 1), material: mat, mode: 4 }] });
  gltf.scenes[0].nodes.push(gltf.nodes.length);
  gltf.nodes.push({ name: materials[mat].name, mesh: meshIdx });
}
for (let mat = 0; mat < materialGroups.length; mat++) {
  let batch = [], count = 0;
  for (const rec of materialGroups[mat]) {
    const data = preparePrimitive(rec);
    if (count + data.vertexCount > 130000) { emitBatch(batch, mat); batch = []; count = 0; }
    batch.push({ node: rec.node, data }); count += data.vertexCount;
  }
  emitBatch(batch, mat);
}
console.log('Geometry:', { inputTriangles, finalTriangles, vertices, drawCalls: gltf.meshes.length, bounds });
if (badTextures.length) throw new Error(`Invalid source textures: ${badTextures.join(',')}`);
for (const image of images) {
  const bytes = await fs.readFile(path.join(dest, image.uri));
  if (bytes.subarray(8, 12).toString() !== 'WEBP') throw new Error(`Invalid WebP: ${image.uri}`);
  gltf.images.push({ bufferView: addView(bytes, 'textures'), mimeType: 'image/webp' });
}
const files = [];
for (const current of packs) {
  const filename = `${current.kind}-${String(current.index).padStart(2, '0')}.bin`;
  const bytes = Buffer.concat(current.chunks, current.length);
  await fs.writeFile(path.join(dest, filename), bytes);
  gltf.buffers.push({ uri: filename, byteLength: bytes.length });
  files.push({ filename, bytes: bytes.length, sha256: sha(bytes) });
}
const gltfData = Buffer.from(JSON.stringify(gltf));
await fs.writeFile(path.join(dest, 'bistro.gltf'), gltfData);
files.push({ filename: 'bistro.gltf', bytes: gltfData.length, sha256: sha(gltfData) });
const routes = [[20.7,-32.9],[10.3,-28.3],[6.7,-26.9],[-0.1,-24.7],[-9.5,-20.9],[-12.3,-19.5],[-17.7,-14.7],[-18.3,-9.7],[-13.9,-2.9],[-9.1,3.5],[-5.1,8.3],[-0.9,15.5],[2.3,20.5],[3.7,26.3]];
const meta = {
  id: 'bistro_exterior_web_v1', units: 'metres',
  source: 'Amazon Lumberyard Bistro (ORCA, 2017). Synthetic art asset, not a physical survey.',
  sourceDigests: { niagaraGltf: sha(niagaraBytes), niagaraBin: sha(bin), ludiconAvifGlb: sha(avifGlb) },
  transform: 'glTF Y-up to simulator Z-up: (x,-z,y-0.205). World transforms baked, no additional unit scaling.',
  boundsZUp: { min: [bounds.min.x, -bounds.max.z, bounds.min.y - 0.205], max: [bounds.max.x, -bounds.min.z, bounds.max.y - 0.205] },
  sourceGroupsKept: retained.map((g) => g.getName()),
  simplification: { roads: { targetRatio: 0.75, relativeError: 0.0006 }, vegetation: { targetRatio: 0.15, relativeError: 0.012 }, other: { targetRatio: 0.23, relativeError: 0.007 }, note: 'Small primitives retained. Actual triangle ratio depends on topology and error limits. UV and original vertex normals retained; tangents omitted.' },
  inputTriangles, finalTriangles, vertices, drawCalls: gltf.meshes.length, materialCount: materials.length, textureCount: images.length,
  textures: 'AVIF to WebP: albedo/emissive up to 768px (quality 84); other maps up to 384px (quality 80).',
  materialExceptions: 'Undecodable AVIF image 177: scooter body, wheel rim and tire use constant base-color factors, with the source normal/specular maps retained.',
  spawn: { xy: routes[0], yawRad: Math.atan2(routes[1][1]-routes[0][1],routes[1][0]-routes[0][0]) },
  suggestedRoutesXY: { streetWestbound: routes, streetEastbound: [...routes].reverse(), plazaToCafe: routes.slice(0, 6) },
  routeNotes: 'Suggested centerlines from rasterized road/obstacle geometry; no guarantee of obstacle-free autonomous navigation.',
  totalPayloadBytes: files.reduce((s, f) => s + f.bytes, 0), files,
};
await fs.writeFile(path.join(dest, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n');
const notices = await Promise.all(['niagara-license.txt', 'ludicon-license.txt'].map((f) => fs.readFile(path.join(dir, f), 'utf8')));
await fs.writeFile(path.join(dest, 'ATTRIBUTION.md'), `# Amazon Lumberyard Bistro — exterior web derivative

**Amazon Lumberyard**, *Amazon Lumberyard Bistro, Open Research Content Archive (ORCA)*, July 2017.
[Original asset and requested citation](https://developer.nvidia.com/orca/amazon-lumberyard-bistro). The underlying scene is licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Geometry source: [Arseny Kapoulkine / zeux/niagara_bistro](https://github.com/zeux/niagara_bistro) (bistro.gltf and bistro.bin, ultimately [NVIDIA RTXDI Assets](https://github.com/NVIDIA-RTX/RTXDI-Assets)).
PBR material/texture source: [Ludicon LLC / bistro-gltf](https://github.com/Ludicon/bistro-gltf) (bistro-avif.glb). The AVIF derivative's geometry was not used. Source file digests are in metadata.json.

Changes for FMCW simulator: exterior selection; removal of interior and small decorative props, cameras, lights and animation; mesh simplification and batching by material; baking world transforms; conversion and resizing of AVIF maps to WebP; multi-buffer glTF packing; Y-up to Z-up conversion and a 0.205 m road datum adjustment in the loader. An undecodable AVIF scooter albedo map was replaced by three explicit base colors for the body, rim, and tire. These are synthetic scene assets, not measured sensor data. The simulation's material reflectivity is a configurable approximation. No endorsement by the creators is implied.

The adapted scene remains available under CC BY 4.0. The simulator source-code license does not replace the scene license. Retain the following additional notices from the upstream conversions.

## NVIDIA GameWorks / niagara_bistro

${notices[0]}

## Ludicon LLC

${notices[1].trimEnd()}\n`);
// Remove only the generated loose image directory after its validated, embedded
// copies have been written. Original inputs and the conversion cache stay intact.
for (const image of images) await fs.unlink(path.join(dest, image.uri));
await fs.rmdir(path.join(dest, 'textures')).catch(() => {});
console.log('Ready', JSON.stringify({ totalPayloadBytes: meta.totalPayloadBytes, files, bounds: meta.boundsZUp }));
