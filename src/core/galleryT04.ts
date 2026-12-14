/**
 * T04 · metric tunnel observability course. All dimensions are metres.
 * Z up, route along X, no downloaded assets or environment-dependent geometry.
 * Material buckets become indexed meshes before LiDAR / Rapier extraction.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const T04 = {
  name: 'T04 · 廊道与架空线试验场', width: 160, length: 44, halfRoute: 69,
  indoor: false, color: '#58818a', triangles: 49752,
} as const;

// Deliberately specified geometry rather than an inferred electrical installation.
export const spans = [
  { x: -59, radius: .012, sag: 1.2 },
  { x: -55, radius: .024, sag: .8 },
  { x: 56, radius: .04, sag: 1.5 },
] as const;
export const cableHeight = (sag: number, y: number) => 8 - sag * (1 - (y / 8) ** 2);
const pieces = 64;
type V = [number, number, number];

// Rings share their vertices longitudinally. No joins or flat caps inside a span.
class CableAxis extends THREE.Curve<THREE.Vector3> {
  private x: number;
  private sag: number;
  constructor(x: number, sag: number) {
    super();
    this.x = x;
    this.sag = sag;
  }
  getPoint(t: number, out = new THREE.Vector3()) {
    const y = 16 * t - 8;
    return out.set(this.x, y, cableHeight(this.sag, y));
  }
  getPointAt(t: number, out = new THREE.Vector3()) { return this.getPoint(t, out); }
  getTangentAt(t: number, out = new THREE.Vector3()) {
    return out.set(0, 1, this.sag * (16 * t - 8) / 32).normalize();
  }
}

/** Stationary, seed-independent albedo microtexture. No displacement. */
function aggregate(road = false) {
  const n = 256, pixels = new Uint8Array(n * n * 4);
  let seed = 7449;
  const next = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 24);
  const noise = Uint8Array.from({ length: 256 }, next);
  const field = (x: number, y: number) => noise[(y & 15) * 16 + (x & 15)];
  for (let j = 0; j < n; ++j) for (let i = 0; i < n; ++i) {
    const a = i >> 4, b = j >> 4;
    const u = (i & 15) / 16, v = (j & 15) / 16;
    const stone = (1 - v) * ((1 - u) * field(a, b) + u * field(a + 1, b))
      + v * ((1 - u) * field(a, b + 1) + u * field(a + 1, b + 1));
    const offset = Math.abs((j / n - .5) * 10.8);
    const wear = road ? 1 - .24 * Math.exp(-(((offset - .89) / .28) ** 2))
      - .34 * Math.exp(-(((offset - 3.63) / .14) ** 2)) : 1;
    const shade = Math.floor((145 + stone * .22 + next() * .20) * wear);
    pixels.set([shade, shade, shade, 255], 4 * (j * n + i));
  }
  const tex = new THREE.DataTexture(pixels, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createGalleryT04() {
  const root = new THREE.Group(), grit = aggregate();
  const paint = (color: number, roughness = .55, metalness = .08) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const coarse = (color: number) => new THREE.MeshStandardMaterial({ color, map: grit, roughness: .94 });
  const concrete = coarse(0xb8b7ad), wall = coarse(0x93a1a4), asphalt = coarse(0x444751);
  asphalt.map = aggregate(true);
  const zinc = paint(0xb7c5c8, .35, .62), steel = paint(0x334451, .42, .55);
  const cyan = paint(0x087b82), brass = paint(0xffb531), fire = paint(0xe45432);
  const ink = paint(0x142435), enamel = paint(0xdbe6ea), glass = paint(0x336174, .2, .52);
  const tube = new THREE.MeshStandardMaterial({ color: 0xe4fbff, emissive: 0xcaefff, emissiveIntensity: 2 });
  const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  const bark = coarse(0x655040);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  function part(m: THREE.Material, g: THREE.BufferGeometry) {
    if (!buckets.has(m)) buckets.set(m, []);
    buckets.get(m)!.push(g);
  }
  function box(m: THREE.Material, x: number, y: number, z: number, w: number, d: number, h: number) {
    const g = new THREE.BoxGeometry(w, d, h);
    if (m === concrete || m === wall || m === asphalt) {
      const uv = g.attributes.uv, p = g.attributes.position, normals = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const u = normals.getX(i) ? p.getY(i) + y : p.getX(i) + x;
        const v = normals.getZ(i) ? p.getY(i) + y : p.getZ(i) + z;
        if (m === asphalt) uv.setXY(i, u / 5.4, v / 10.8 + .5);
        else uv.setXY(i, u / 2.7, v / 2.7);
      }
    }
    part(m, g.translate(x, y, z));
  }
  function bar(m: THREE.Material, a: V, b: V, r: number, sides = 8) {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const g = new THREE.CylinderGeometry(r, r, v.length(), sides);
    const center = v.clone().multiplyScalar(.5).add(new THREE.Vector3(...a));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
    part(m, g.applyQuaternion(q).translate(center.x, center.y, center.z));
  }
  // Opaque, lobed canopy envelopes. A fixed local stream never consumes the
  // sensor or trajectory random sequence. Deformation is shared at UV seams.
  let state = 9457;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  function crown(x: number, y: number, z: number, w: number, h: number) {
    const g = new THREE.SphereGeometry(1, 7, 5);
    const p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const phase = 6.28 * random();
    const tint = new THREE.Color(0x244e3c).lerp(new THREE.Color(0x8caa52), .12 + random() * .72);
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const r = 1 + .15 * Math.sin(phase + 8 * a + 3 * b + 6 * c);
      p.setXYZ(i, x + w * r * a, y + w * r * b, z + h * r * c);
      const brightness = (.67 + .28 * c) * r;
      colors.set([tint.r * brightness, tint.g * brightness, tint.b * brightness], 3 * i);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    part(foliage, g);
  }
  function garden(end: number, side: number) {
    const y = side * 6.4;
    box(concrete, end * 40, y, .21, 8.8, 1.62, .42);
    box(bark, end * 40, y, .45, 8.55, 1.4, .06);
    for (let j = 0; j < 13; j++) {
      crown(end * (36 + j * .66), y + .45 * (random() - .5), .75, .44 + random() * .32, .34 + random() * .28);
    }
    for (const station of [36.8, 42.6]) {
      const x = station * end, height = 3.1 + random() * 1.2;
      bar(bark, [x, y, .45], [x, y, height], .135);
      for (let j = 0; j < 6; j++) {
        const angle = j * 2.4, spread = 1.1 - .15 * j;
        const c: V = [x + Math.cos(angle) * spread, y + Math.sin(angle) * spread, height + j * .42];
        bar(bark, [x, y, height - 1.55 + .3 * j], c, .052, 6);
        crown(...c, 1.2 + random() * .28, 1.2 + random() * .54);
      }
    }
  }
  function plant(end: number, side: number) {
    const x = end * 29, y = side * 14;
    box(wall, x, y, .37, 15, 15, .74);
    for (const sign of [-1, 1]) {
      const axis = y + sign * 3.5, h = sign === end ? 14 : 11.5;
      bar(concrete, [x, axis, .74], [x, axis, h], 2.83, 24);
      for (const z of [1, 3.7, 6.4, 9.1, h]) bar(steel, [x, axis, z], [x, axis, z + .12], 2.89, 24);
      bar(side === end ? cyan : fire, [x, axis, h - 1.88], [x, axis, h - 1.08], 2.85, 24);
      bar(zinc, [x, axis, h], [x, axis, h + .34], 2.76, 24);
      bar(steel, [x, axis, h + .34], [x, axis, h + .67], .68, 12);
      bar(zinc, [x + 2.97 * end, axis, .75], [x + 2.97 * end, axis, h + .67], .135);
      bar(zinc, [x, axis, h + .67], [x + 2.97 * end, axis, h + .67], .135);
    }
    // Triangulated service frame and paired supply pipes parallel to the road.
    for (const foot of [-1, 1]) {
      const u = 34.7 * end + foot * .74, v = side * 13.5;
      box(steel, u, v, 7.9, .17, .24, 15.8);
      for (let k = 0; k < 8; k++) {
        bar(steel, [u, v, k * 1.88 + .8], [u - foot * 1.48, v, k * 1.88 + 2.68], .055, 6);
      }
    }
    box(steel, end * 34.7, side * 13.5, 15.9, 2.3, 4.5, .2);
    for (const band of [12.3, 14.7]) {
      bar(zinc, [end * 35, side * band, 7.8], [end * 35, side * band, 16.35], .17);
      bar(zinc, [end * 29, side * band, 16.35], [end * 35, side * band, 16.35], .17);
      bar(zinc, [end * 29, side * band, 16.35], [end * 29, side * band, 10.5], .17);
      bar(zinc, [end * 35, side * band, 7.8], [end * 39, side * band, 7.8], .17);
    }
    for (let i = 0; i < 12; i++) {
      const u = end * (22 + i * 1.25);
      box(steel, u, side * 6.55, 1.3, .09, .09, 1.16);
    }
    for (const z of [1.34, 1.88]) box(brass, x, side * 6.55, z, 14.95, .08, .08);
  }
  // One continuous road deck with a central 24 m interval of longitudinally
  // invariant geometry. Small painted rails are modelled as 2 mm raised strips.
  box(asphalt, 0, 0, -.16, 160, 44, .32);
  for (const s of [-1, 1]) {
    box(enamel, 0, s * 3.2, .001, 160, .12, .002);
    box(concrete, 0, s * 4.28, .105, 160, 1.16, .21);
    box(brass, 0, s * 3.72, .213, 160, .04, .006);
    box(wall, 0, s * 5, 3.3, 72, .4, 6.6);
    box(cyan, 0, s * 4.781, 1.42, 72, .038, .48);
    box(enamel, 0, s * 4.779, 1.74, 72, .042, .06);
    for (const z of [3.22, 3.6, 4.04]) {
      bar(z === 3.6 ? fire : zinc, [-36, s * 4.34, z], [36, s * 4.34, z], .115, 16);
    }
    // Continuous light channels make the central section free of transverse faces.
    box(steel, 0, s * 2.18, 6.27, 72, .46, .26);
    box(tube, 0, s * 2.18, 6.125, 72, .28, .03);
    for (const end of [-1, 1]) {
      garden(end, s);
      plant(end, s);
      for (const distance of [13, 19, 25, 31, 35.7]) {
        const x = distance * end;
        box(steel, x, s * 4.59, 3.29, .3, .42, 6.4);
        box(zinc, x, s * 4.36, 3.29, .42, .08, 6.4);
        bar(steel, [x, s * 4.48, 4.89], [x, s * 3, 6.37], .16);
        box(steel, x, s * 2.25, 6.10, .36, 4.5, .3);
        for (const z of [3.22, 3.6, 4.04]) {
          bar(steel, [x - .08, s * 4.34, z], [x + .08, s * 4.34, z], .155, 12);
        }
        for (let k = 0; k < 7; k++) box(k % 2 ? ink : brass, x, s * 4.29, .4 + k * .23, .48, .10, .225);
      }
      for (let i = 0; i < 12; i++) {
        box(enamel, end * (39 + 3.4 * i), s * 1.92, .001, 1.55, .11, .002);
      }
      // Ribbed factory elevations, loading bays, overhead canopies, glazed
      // clerestories and roof vents. Glazing is opaque in both render and scans.
      const center = 57 * end, y = 15.6 * s;
      const roof = 9 + (end === s ? 1.1 : 0);
      box(wall, center, y, roof / 2, 38, 12, roof);
      box(steel, center, y, roof + .14, 38.4, 12.4, .28);
      box(end === s ? cyan : fire, center, 9.49 * s, 5.42, 38, .25, .62);
      for (let i = 0; i < 6; i++) {
        const x = center - 15 + i * 6;
        box((i + end + s) % 3 === 0 ? wall : zinc, x, s * 9.42, 2.24, 4.42, .36, 4.48);
        for (let j = 1; j <= 12; j++) box(steel, x, s * 9.22, .33 * j, 4.42, .05, .035);
        if ((i + s) % 2 === 0) {
          for (const k of [-1, 0, 1]) box(glass, x + k * 1.18, s * 9.17, 2.14, .96, .12, .39);
        }
        box(steel, x, s * 9.18, .12, 4.48, .12, .24);
        box(steel, x + 2.45, s * 9.26, 1.42, .37, .28, .59);
        box(brass, x + 2.45, s * 9.08, 1.52, .16, .11, .18);
        box(ink, x, s * 8.54, 4.67, 5.2, 2.45, .14);
        for (const h of [-1, 1]) {
          bar(zinc, [x + h * 2.35, s * 7.42, 4.72], [x + h * 2.35, s * 9.5, 5.43], .04);
          bar(brass, [x + h * 2.35, s * 8.94, 0], [x + h * 2.35, s * 8.94, 1], .11);
          bar(ink, [x + h * 2.35, s * 8.94, .62], [x + h * 2.35, s * 8.94, .78], .12);
        }
        box(steel, x, s * 9.57, 7, 5.85, .22, 2.07);
        for (let j = -2; j <= 2; j++) box(glass, x + 1.14 * j, s * 9.42, 7, 1.04, .12, 1.87);
        const top: V = [x, y, roof + 1.15];
        bar(zinc, [x, y, roof], top, .86, 16);
        bar(steel, top, [x, y, roof + 1.26], 1, 16);
      }
      // Access barriers stop vehicles from driving off the finite course.
      box(concrete, 79 * end, 10.5 * s, .47, .52, 21, .94);
      for (let k = 0; k < 9; k++) box(fire, end * 78.71, (k + .5) * s, .62, .06, .62, .24);
    }
    box(wall, 0, s * 21.74, 1.77, 76, .24, 3.54);
    box(steel, 0, s * 21.74, 3.65, 76, .3, .22);
  }
  box(concrete, 0, 0, 6.65, 72, 10.4, .5);
  // Unequal longitudinal stations break symmetry in the approach sections.
  for (const x of [-28, 16, 22]) {
    const s = x > 0 ? 1 : -1;
    box(fire, x, s * 4.48, 1.31, .98, .56, 1.54);
    box(ink, x, s * 4.16, 1.58, .72, .08, .65);
    box(enamel, x, s * 4.10, 1.58, .4, .04, .1);
    box(enamel, x, s * 4.10, 1.58, .1, .04, .4);
  }
  for (const end of [-1, 1]) {
    const x = end * 36;
    // End service building behind the low vehicle arrestor. Keep the road
    // open through both endpoints and all lamps clear of the flight route.
    box(wall, end * 79.6, 0, 5.5, .72, 43.8, 11);
    box(steel, end * 79.4, 0, 11.12, 1.2, 44, .24);
    box(cyan, end * 79.1, 0, 6.52, .34, 43.8, .68);
    for (let k = -8; k <= 8; k++) {
      box(glass, end * 79.14, k * 2.48, 8.58, .23, 2.27, 2.49);
      box(steel, end * 78.98, k * 2.48, 8.58, .09, 2.42, .09);
    }
    for (let k = -2; k <= 2; k++) {
      box(steel, end * 79.16, k * 8, 3, .2, 6.46, 5.97);
      for (let j = 0; j < 8; j++) box(zinc, end * 79, k * 8, 1.3 + .56 * j, .2, 5.92, .48);
      box(ink, end * 78.82, k * 8, 5.72, 1.05, 6.7, .19);
      box(tube, end * 78.43, k * 8, 5.57, .12, 3.66, .12);
    }
    box(steel, x, 0, 7.21, .8, 11.4, 2.54);
    box(cyan, x + .44 * end, 0, 7.23, .1, 5.32, 1.88);
    box(zinc, x + .07 * end, 0, 8.48, 1.04, 11.5, .15);
    box(tube, x + .42 * end, 0, 6.03, .08, 9.46, .06);
    // Original vector lettering on a relief plate. Extrusion is directed
    // outward and the local baseline always points right to the viewer.
    const lettering = (shape: THREE.Shape, offset: number, m: THREE.Material) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: .055, bevelEnabled: false, curveSegments: 8 });
      g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
      part(m, g.applyMatrix4(new THREE.Matrix4().set(
        0, 0, end, x + end * (m === enamel ? .49 : .40),
        end, 0, 0, end * offset, 0, 1, 0, 7.22, 0, 0, 0, 1,
      )));
    };
    const tee = new THREE.Shape();
    tee.moveTo(-.49, .64).lineTo(.49, .64).lineTo(.49, .42).lineTo(.12, .42)
      .lineTo(.12, -.64).lineTo(-.12, -.64).lineTo(-.12, .42).lineTo(-.49, .42).closePath();
    lettering(tee, -1.26, enamel);
    const zero = new THREE.Shape(), counter = new THREE.Path();
    zero.absellipse(0, 0, .49, .67, 0, 2 * Math.PI, true, 0);
    counter.absellipse(0, 0, .26, .46, 0, 2 * Math.PI, false, 0);
    zero.holes.push(counter);
    lettering(zero, 0, enamel);
    const four = new THREE.Shape();
    four.moveTo(.31, .64).lineTo(.31, -.15).lineTo(.52, -.15).lineTo(.52, -.36)
      .lineTo(.31, -.36).lineTo(.31, -.64).lineTo(.08, -.64).lineTo(.08, -.36)
      .lineTo(-.53, -.36).lineTo(-.53, -.16).lineTo(.03, .64).closePath();
    const opening = new THREE.Path();
    opening.moveTo(.08, .33).lineTo(-.25, -.15).lineTo(.08, -.15).closePath();
    four.holes.push(opening);
    lettering(four, 1.23, enamel);
    for (const s of [-1, 1]) {
      box(wall, x, s * 5.31, 3.06, 1.1, 1.05, 6.12);
      for (const z of [.45, 1.1, 1.75]) {
        box(ink, x + end * .585, s * 5.31, z, .07, 1.04, .32);
        box(brass, x + end * .585, s * 5.31, z + .325, .07, 1.04, .32);
      }
      const arrow = new THREE.Shape();
      arrow.moveTo(.39 * s, .48).lineTo(-.02 * s, .48).lineTo(-.39 * s, 0)
        .lineTo(-.02 * s, -.48).lineTo(.39 * s, -.48).lineTo(.02 * s, 0).closePath();
      for (const u of [3.6, 4.64]) lettering(arrow, u * s, brass);
      for (const z of [6.19, 8.21]) {
        for (const y of [2.83, 5.36]) {
          bar(zinc, [x + end * .4, y * s, z], [x + end * .46, y * s, z], .076, 6);
        }
      }
    }
  }
  for (const { x, sag, radius } of spans) {
    for (const s of [-1, 1]) {
      const y = s * 8;
      box(concrete, x, y, .31, .86, .86, .62);
      bar(steel, [x, y, .62], [x, y, 7.62], .13, 12);
      for (let i = 0; i < 5; i++) {
        const z = 7.62 + i * .08;
        bar(i % 2 ? ink : enamel, [x, y, z], [x, y, z + .08], i % 2 ? .14 : .08);
      }
    }
    part(ink, new THREE.TubeGeometry(new CableAxis(x, sag), pieces, radius, 12, false));
  }
  // One draw per material; no visual instances omitted from mesh extraction.
  for (const [material, source] of buckets) {
    const geometry = mergeGeometries(source);
    if (!geometry) throw new Error('T04 material batch failed');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    source.forEach(g => g.dispose());
  }
  for (const x of [-27, -9, 9, 27]) {
    const light = new THREE.PointLight(0xe0f3ff, 84, 18);
    light.position.set(x, 0, 5.8);
    root.add(light);
  }
  return root;
}
