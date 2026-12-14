import * as THREE from 'three';
import { XL_SITES, type XLSite } from './xlSites';
import { urban } from './xlUrban';
import { garage, warehouse } from './xlDepot';
import { port } from './xlPort';
import { tunnel } from './xlTunnel';

type Finish = 'matte' | 'stone' | 'road' | 'glass' | 'metal' | 'lit' | 'facade';
type XYZ = [number, number, number];
const cube = new THREE.BoxGeometry();
const leaf = new THREE.IcosahedronGeometry(1, 0);
const axisY = new THREE.Vector3(0, 1, 0);
const cylinders = new Map<number, THREE.CylinderGeometry>();

// Albedo only. Neither the stone grain nor the painted window panes move
// a surface away from the metric triangles. UVs are in world metres.
function pattern(kind: 'stone'|'road'|'facade') {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let state = 80237;
  function noise() { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; }
  const chips = Array.from({length: 256}, noise);
  for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
    const idx = 4 * (x + y * size);
    const v = x % 64, h = y % 64;
    if (kind === 'facade') {
      // Four independently tinted bays on each of four floors.
      const pane = v > 5 && v < 58 && h > 12 && h < 58;
      const illumination = .68 + chips[(x >> 6) + 4 * (y >> 6)] * .49;
      const reflection = (.48 + h * .009) * illumination;
      const rail = v === 6 || v === 57 || h === 57 || (v > 30 && v < 33) || h === 45;
      const r = pane ? (rail ? 52 : 79 * reflection) : h < 3 ? 141 : 230;
      pixels.set(pane ? [r, r * 1.42, r * 1.77, 255] : [r, r, r, 255], idx);
    } else {
      const asphalt = kind === 'road';
      const grain = noise() - .5;
      const mottling = chips[(x >> 4) + 16 * (y >> 4)] - .5;
      const q = Math.min(255, (asphalt ? 209 : 231) + (asphalt ? 78 : 35) * grain + 9 * mottling);
      pixels.set([q,q,q,255],idx);
    }
  }
  const tex = new THREE.DataTexture(pixels,size,size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finishMaterial(f: Finish) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
  if (f === 'glass') { mat.metalness = .38; mat.roughness = .24; }
  if (f === 'metal') { mat.metalness = .49; mat.roughness = .48; }
  if (f === 'lit') { mat.emissive.set(0xc1d8e2); mat.emissiveIntensity = .75; }
  if (f === 'road' || f === 'stone' || f === 'facade') mat.map = pattern(f);
  return mat;
}

class Batch {
  position: number[] = [];
  index: number[] = [];
  normal: number[] = [];
  color: number[] = [];
  uv: number[] = [];
  constructor(readonly finish: Finish) {}
  build(mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position,3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal,3));
    g.setAttribute('color', new THREE.Uint8BufferAttribute(this.color,3,true));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return new THREE.Mesh(g,mat);
  }
}

/** Emit indexed batches per spatial cell and finish. Only the renderer culls
 * cells. Collision and rays use the complete mesh including distant cells. */
export class District {
  private state = 75837;
  private batches = new Map<string,Batch>();
  private rotation = new THREE.Quaternion();
  private angles = new THREE.Euler(0,0,0,'ZYX');
  private dir = new THREE.Vector3();
  private point = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private tint = new THREE.Color();
  random() {
    this.state = (Math.imul(1664525,this.state) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
  private emit(base: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
    w: number, d: number, h: number, finish: Finish) {
    const key = [Math.floor(x/300),Math.floor(y/300),finish].join('/');
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, b = new Batch(finish));
    const offset = b.position.length / 3;
    const {position,normal} = base.attributes;
    const c = this.tint.setHex(color);
    const step = finish === 'road' ? 4 : finish === 'facade' ? 13.6 : 3;
    for (let i=0;i<position.count;++i) {
      const a = this.point.fromBufferAttribute(position,i);
      a.set(a.x*w,a.y*d,a.z*h).applyQuaternion(this.rotation);
      const n = this.normal.fromBufferAttribute(normal,i);
      n.set(n.x/w,n.y/d,n.z/h).normalize().applyQuaternion(this.rotation);
      b.position.push(a.x+x,a.y+y,a.z+z);
      b.normal.push(n.x,n.y,n.z);
      const ao = (finish === 'lit' || n.z > .7) ? 1 : a.z < 0 ? .77 : .98;
      b.color.push(Math.round(255*c.r*ao),Math.round(255*c.g*ao),Math.round(255*c.b*ao));
      if (finish === 'stone' || finish === 'road' || finish === 'facade') {
        const roof = Math.abs(n.z) > .7;
        if (roof && finish === 'facade') b.uv.push(0, .1);
        else b.uv.push((Math.abs(n.x) > .7 ? a.y+y : a.x+x)/step, (roof ? a.y+y : a.z+z)/step);
      }
    }
    if (base.index) {
      for (const j of base.index.array) b.index.push(offset+j);
    } else {
      for (let i=0;i<position.count;++i) b.index.push(offset+i);
    }
  }
  box(color: number, x: number, y: number, z: number, w: number, d: number, h: number,
    finish: Finish = 'matte', yaw = 0, roll = 0) {
    if (!(w>0 && d>0 && h>0)) throw new Error('Invalid district box at '+[x,y,z]);
    this.rotation.setFromEuler(this.angles.set(roll,0,yaw,'ZYX'));
    this.emit(cube,color,x,y,z,w,d,h,finish);
  }
  bar(color: number, a: XYZ, b: XYZ, radius: number, sides = 6, finish: Finish = 'matte') {
    const v = this.dir.set(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
    const length = v.length();
    if (!(length>0 && radius>0 && sides>=3)) throw new Error('Invalid district bar at '+a);
    let base = cylinders.get(sides);
    if (!base) cylinders.set(sides, base = new THREE.CylinderGeometry(1,1,1,sides));
    this.rotation.setFromUnitVectors(axisY,v.normalize());
    this.emit(base,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,radius,length,radius,finish);
  }
  crown(color: number, x: number,y: number,z: number,rx: number,ry: number,rz: number) {
    this.rotation.setFromEuler(this.angles.set(0,0,x+y));
    this.emit(leaf,color,x,y,z,rx,ry,rz,'matte');
  }
  assemble() {
    const root = new THREE.Group();
    const materials = new Map<Finish,THREE.Material>();
    for (const [key,b] of this.batches) {
      if (!materials.has(b.finish)) materials.set(b.finish,finishMaterial(b.finish));
      const mesh = b.build(materials.get(b.finish)!);
      mesh.name = key;
      root.add(mesh);
    }
    this.batches.clear();
    return root;
  }
}

const layouts = { urbanTraffic: urban, urban_xl: urban, garage_xl: garage, warehouse_xl: warehouse, port_xl: port, tunnel_xl: tunnel };
export function createDistrict(id: XLSite) {
  const d = new District();
  const { width, length, indoor } = XL_SITES[id];
  d.box(indoor ? 0x858d94 : 0x50555c, 0,0,-.16,width,length,.32,indoor ? 'stone' : 'road');
  if (!indoor) {
    for (const s of [-1,1]) {
      d.box(0xadb4b6,0,s*(length/2-.2),.7,width,.4,1.4,'stone');
      d.box(0xadb4b6,s*(width/2-.2),0,.7,.4,length-.8,1.4,'stone');
      for (let i = -9; i<=9; i++) {
        d.box(i%2 ? 0xf9eee0 : 0xd55b2b,s*(width/2-.42),1.15*i,.95,.06,1.14,.46);
      }
    }
  }
  layouts[id](d);
  return d.assemble();
}
