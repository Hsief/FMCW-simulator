import * as THREE from 'three';

type Point = [number, number, number];
type Ring = [height: number, width: number, light: number];
const pines = [0x427354, 0x507441, 0x417757, 0x6b8440, 0x376958, 0x8d973e];
const leaves = [0x889b42, 0x638d38, 0x537534, 0x8eaf4c, 0xa8a936, 0x406538];
const rocks = [0x928678, 0x7c7d72, 0x877f77, 0x807865, 0x696d68];

// Tileable albedo grain only. Each tree has a closed, irregular crown and
// a separate trunk. No alpha-tested billboards or transparent ray blockers.
function grain() {
  let seed = 8167;
  const a = new Uint8Array(256 * 256 * 4);
  const octave = [16, 32, 64, 128, 256].map(n => {
    const noise = Float32Array.from({ length: n * n }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296 - .5;
    });
    const f = (x: number, y: number) => noise[(x % n) + (y % n) * n];
    return (x: number, y: number) => {
      const u = x * n / 256, v = y * n / 256;
      const i = Math.floor(u), j = Math.floor(v);
      const blend = (r: number) => f(i, r) * (1 + i - u) + f(i + 1, r) * (u - i);
      return blend(j) * (1 + j - v) + blend(j + 1) * (v - j);
    };
  });
  for (let i = 0; i < a.length; i += 4) {
    let v = 203;
    for (const sample of octave) v += 80 * sample((i / 4) % 256, Math.floor(i / 1024));
    const q = Math.max(58, Math.min(255, v));
    a.set([q, q, q, 255], i);
  }
  const map = new THREE.DataTexture(a, 256, 256);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Keep culling local on the renderer. Ray tracing and collision use ALL cells.
class Grove {
  position: number[] = [];
  uv: number[] = [];
  color: number[] = [];
  index: number[] = [];

  vertex(x: number, y: number, z: number, color: THREE.Color, light: number) {
    const i = this.position.length / 3;
    this.position.push(x, y, z);
    this.uv.push((.84*x + .39*y - .35*z)/3.9, (z + .43*x - .31*y)/4.3);
    this.color.push(color.r*light, color.g*light, color.b*light);
    return i;
  }

  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

export class Vegetation {
  private cells = new Map<string, Grove>();
  private tint = new THREE.Color();
  triangles = 0;
  constructor(private random: () => number) {}

  private pick(colors: number[]) {
    return colors[Math.floor(colors.length * this.random())];
  }

  // Rings wind CCW as seen from above. Jitter changes radii, not the common
  // angular order. Caps are explicit to allow rays from below a canopy.
  private hull([x, y, z]: Point, color: number, sides: number, rings: Ring[],
    low: number, high: number, rough: number, squash = 1, lean = 0, serrated = false) {
    const key = [Math.floor(x / 190), Math.floor(y / 190)].join('/');
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, cell = new Grove());
    const m = cell, indices = m.index, rnd = this.random;
    const tint = this.tint.setHex(color).multiplyScalar(.9 + .37 * rnd());
    const bottom = m.vertex(x, y, z + low, tint, .27);
    const top = m.vertex(x + lean, y, z + high, tint, 1.52);
    const phase = rnd() * Math.PI * 2;
    for (const [i, [height, width, light]] of rings.entries()) {
      for (let j = 0; j < sides; j++) {
        const angle = phase + j * 2 * Math.PI / sides;
        const branch = serrated && j % 2 === 0 ? .46 : 1;
        const r = width * branch * (1 - rough * rnd());
        const dx = lean * (height - low) / (high - low);
        m.vertex(x + dx + Math.cos(angle) * r, y + Math.sin(angle) * r * squash,
          z + height + width * rough * (1.24 - branch - rnd()), tint, light * (1 - rough * rnd()));
      }
      for (let j = 0; j < sides; j++) {
        const a = bottom + 2 + i * sides + j;
        const b = bottom + 2 + i * sides + (j + 1) % sides;
        if (i === 0) indices.push(bottom, b, a);
        else indices.push(a - sides, b - sides, b, b, a, a - sides);
        if (i === rings.length - 1) indices.push(a, b, top);
      }
    }
    this.triangles += sides * 2 * rings.length;
  }

  tree(pt: Point, h: number, w: number, pine: boolean, near: boolean) {
    // The buried tip anchors the tapered trunk on sloping terrain.
    const r = .012 * h + .035;
    this.hull(pt, 0x66462d, near ? 5 : 3, [[-.42, r, .65], [.45*h, r*.73, 1]], -.56, .68*h, .08);
    const c = this.pick(pine ? pines : leaves);
    if (pine) {
      // Alternating skirts leave gaps at the lower branches.
      const n = near ? 4 : 2;
      for (let i = 0; i < n; ++i) {
        const t = i / n, z = h*(.223 + t*.64);
        const rise = i === n-1 ? h-z : h*1.16/n;
        this.hull(pt, c, near ? 10 : 6, [[z, w*(1 - t*.58), .92 + t*.52]],
          z - .08*h, z + rise, .32, .96, .12*w, true);
      }
    } else {
      this.hull(pt, c, 6, [[.49*h, .94*w, .94], [.82*h, .88*w, 1.51]],
        .32*h, h, .41, .94, w*.06);
      if (near) {
        const angle = this.random() * 2 * Math.PI;
        for (let k=0;k<3;k++) {
          const [x, y, z] = pt;
          const a = angle + k*2*Math.PI/3;
          this.hull([x + Math.cos(a)*w*.53, y + Math.sin(a)*w*.53, z + (k-1)*h*.075],
            c, 5, [[.47*h, w*.53, .88], [.68*h, w*.61, 1.58]], .35*h, .83*h, .31);
        }
      }
    }
  }

  rock(pt: Point, r: number, h: number) {
    this.hull(pt, this.pick(rocks), 7, [[-.34*h,r,.68], [.8*h, r*.78, 1.2]],
      -.8*h, h, .34, .72 + this.random()*.27, r*.42*(this.random()-.5));
  }

  addTo(root: THREE.Group) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: grain(), roughness: .93 });
    for (const [key, cell] of this.cells) {
      const mesh = cell.mesh(mat);
      mesh.name = 'grove/' + key;
      root.add(mesh);
    }
  }
}
