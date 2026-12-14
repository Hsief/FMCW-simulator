import * as THREE from 'three';
import { District } from './xlDistrict';
import { hillRoute, type HillId, type HillSample } from './hillSites';
import { hillGround } from './hillMesh';
import { Vegetation } from './hillVegetation';

type XYZ = [number, number, number];
const sides = [-1, 1];
const concrete = 0xadada6, steel = 0x637579, ink = 0x263439;
const white = 0xf7f5e9, amber = 0xffb31b, vermilion = 0xc44422;
const yaw = (p: HillSample) => Math.atan2(p.ty, p.tx);
const local = (p: HillSample, d: number, h = 0, along = 0): XYZ => [
  p.x - p.ty*d + p.tx*along, p.y + p.tx*d + p.ty*along, p.z + p.bank*d + h,
];

// Sweep rails and concrete sections through the same stations as the deck.
// Separate cross sections at both ends avoid horizontal, stair-stepped boxes.
class Sections {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private tint = new THREE.Color();

  span(a: HillSample, b: HillSample, d: number, width: number, base: number, h: number,
    color: number, start = false, end = false) {
    const c = this.tint.setHex(color);
    const n = this.positions.length / 3;
    for (const p of [a,b]) for (const side of sides) for (const top of [0,1]) {
      this.positions.push(...local(p, d+side*width/2, base+top*h));
      const ambient = top ? 1 : .71;
      this.colors.push(c.r*ambient, c.g*ambient, c.b*ambient);
    }
    const face = (i: number, j: number, k: number, l: number) =>
      this.indices.push(n+i,n+j,n+k,n+i,n+k,n+l);
    face(0,2,6,4);
    face(1,5,7,3);
    face(0,4,5,1);
    face(2,3,7,6);
    if (start) face(0,1,3,2);
    if (end) face(4,6,7,5);
  }

  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .6, flatShading: true,
    }));
    mesh.name = 'guardrails-and-shelters';
    return mesh;
  }
}

// Avalanche sheds with a closed uphill wall, open valley colonnade and a
// continuous banked roof. Lowest cross-road beam is 7.4 m above the deck.
function shelter(block: HillSample[], mountain: number, d: District, sections: Sections) {
  for (const [i,p] of block.entries()) {
    const last = i === block.length - 1;
    const end = !i || last;
    const heading = yaw(p);
    if (!last) {
      const q = block[i+1];
      const slab = (y: number, w: number, z: number, h: number, c: number) =>
        sections.span(p,q,y,w,z,h,c,i === 0,i === block.length-2);
      slab(0,14,8.1,.71,concrete);
      slab(0,14.2,8.81,.18,steel);
      slab(mountain*6.3,1.08,-.4,8.55,0x797978);
      slab(mountain*5.76,.06,1.12,.32,amber);
      slab(-mountain*6.3,1.03,-.48,1.41,concrete);
      slab(-mountain*6.36,.52,7.67,.47,0x737d7b);
    }
    if (i % 2 === 0 || end) {
      for (const side of sides) {
        const y = 6.26*side;
        d.box(concrete, ...local(p,y,3.95), .86,1.07,8.3,'stone',heading);
        d.box(steel, ...local(p,y,7.85), 1.13,1.38,.53,'metal',heading);
      }
      d.box(0x89908c, ...local(p,0,7.78), .79,13.43,.76,'stone',heading,Math.atan(p.bank));
      for (const side of sides) {
        d.box(ink,...local(p,3.96*side,7.31),.39,1.74,.22,'metal',heading);
        d.box(0xfbeac5,...local(p,3.96*side,7.19),.3,1.5,.06,'lit',heading);
      }
    }
    if (end) {
      const out = last ? 1 : -1;
      d.box(0x4b6363,...local(p,0,8.25,out*.23),.7,14.26,1.63,'metal',heading,Math.atan(p.bank));
      for (const side of sides) {
        for (let j=0;j<7;j++) {
          d.box(j%2 ? ink : amber,...local(p,side*6.27,.32+j*.44,out*.48),.15,1.13,.435,'matte',heading);
        }
        d.box(amber,...local(p,side*3.84,8.27,out*.61),.11,5.94,.19,'matte',heading,Math.atan(p.bank));
      }
    }
  }
}

function chevron(p: HillSample, side: number, d: District) {
  const angle = yaw(p) + side*.36;
  const [x,y,z] = local(p,side*6.44);
  d.box(steel,x,y,z+.58,.095,.095,2.65,'metal',angle);
  d.box(ink,x,y,z+1.84,.09,1.27,1.12,'matte',angle);
  const u = Math.cos(angle), v = Math.sin(angle);
  d.box(amber,x-.055*u,y-.055*v,z+1.84,.029,1.18,1.03,'matte',angle);
  for (const s of sides) for (const k of sides) {
    d.box(ink,x-u*.098-k*.238*v,y-v*.098+k*.238*u,z+1.84+s*.21,
      .069,.603,.164,'matte',angle,.93*s*side);
  }
}

function roadFurniture(id: HillId, path: HillSample[], d: District, sections: Sections) {
  const n = path.length, covered = new Set<number>();
  const rise = (p: HillSample, side: number) => {
    const [x,y,z] = local(p,side*14);
    return hillGround(id,x,y)-z;
  };
  if (id === 'alpine_pass') {
    // Place open columns opposite the steeper bank. Choose a whole section,
    // not just the single highest point, to avoid mid-shed changes of side.
    for (const [t,len] of [[.13,38],[.61,52]]) {
      let best = -Infinity, start = 0, bank = 1;
      for (let i=Math.floor(t*n);i<(t+.12)*n;i+=3) {
        for (const side of sides) {
          let score = 0;
          for (let j=i;j<=i+len;j+=2) {
            score += rise(path[j],side)-.5*rise(path[j],-side)-180*Math.abs(path[j].curvature);
          }
          if (score > best) { best = score; start = i; bank = side; }
        }
      }
      shelter(path.slice(start,start+len+1),bank,d,sections);
      for (let i=start;i<=start+len;i++) covered.add(i);
    }
  }
  for (const side of sides) {
    const exposed = path.map(p => p.curvature*side < -.005 || rise(p,side) < -2.4);
    const rails = path.map((_,i) => {
      if (covered.has(i) || covered.has((i+1)%n)) return false;
      for (let j=-4;j<=4;j++) if (exposed[(i+j+n)%n]) return true;
      return false;
    });
    for (const [i,p] of path.entries()) {
      if (covered.has(i)) continue;
      if (rails[i]) {
        const start = !rails.at(i-1), last = !rails[(i+1)%n];
        sections.span(p,path[(i+1)%n],5.74*side,.14,.49,.34,0xc4ced1,start,last);
        if (i%2 === 0 || start || last) {
          d.box(steel,...local(p,5.88*side,.31),.16,.18,.98,'metal',yaw(p));
        }
        if (i%5 === 0 && p.curvature*side < -.009) chevron(p,side,d);
      }
      if (i%9 === 0 && !(rails[i] && p.curvature*side < -.009)) {
        d.box(white,...local(p,5.94*side,.50),.16,.12,1.16,'matte',yaw(p));
        d.box(side < 0 ? vermilion : ink,...local(p,5.94*side,.92),.17,.13,.17,'matte',yaw(p));
      }
    }
  }
}

// Reject props that fit at this station but would clip the *other* branch
// of a switchback. A 2 m buffer covers the 1.5 m half-sample interval.
class Sites {
  private occupied: Array<[number,number,number]> = [];
  constructor(private path: HillSample[]) {}
  clear(x: number, y: number, radius: number) {
    const limit = (8 + radius) ** 2;
    for (const p of this.path) if ((x-p.x)**2+(y-p.y)**2 < limit) return false;
    for (const [a,b,r] of this.occupied) if ((x-a)**2+(y-b)**2 < (radius+r)**2) return false;
    return true;
  }
  reserve(x: number, y: number, r: number) { this.occupied.push([x,y,r]); }
}

// Three conductors on a short rural feeder. Each span is a six-chord
// approximation of a 0.63 m parabolic sag (vertical error <= 17.5 mm).
// Radius is an explicit synthetic 25 mm, with a hexagonal cross section.
function feeder(path: HillSample[], d: District, space: Sites) {
  let previous: XYZ[] | undefined;
  for (const i of [0,9,17,23,29,37,47,57,67]) {
    const p = path[i], [x,y] = local(p,13.8), z = hillGround('ridge_loop',x,y);
    const cross = (offset: number, height: number): XYZ =>
      [x-p.ty*offset,y+p.tx*offset,z+height];
    d.bar(0x625346,cross(0,-.62),cross(0,8.9),.17,7);
    d.box(steel,x,y,z+8.68,.22,3.2,.17,'metal',yaw(p));
    for (const k of sides) {
      d.bar(steel,cross(k*.1,7.58),cross(k*1.24,8.65),.047,4,'metal');
    }
    const tips = [-1.3,0,1.3].map(offset => {
      d.bar(0x597371,cross(offset,8.72),cross(offset,9.16),.085,6,'glass');
      d.bar(0x94b0a7,cross(offset,8.98),cross(offset,9.08),.143,7,'glass');
      return cross(offset,9.15);
    });
    if (previous) for (const [j,[u,v,w]] of previous.entries()) {
      const [a,b,c] = tips[j];
      const wire = (t: number): XYZ => [u+(a-u)*t, v+(b-v)*t, w+(c-w)*t-2.52*t*(1-t)];
      for (let k=0;k<6;k++) {
        const from = wire(k/6), to = wire((k+1)/6);
        d.bar(0x393434,from,to,.025,6);
        if (j===1) {
          space.reserve(from[0],from[1],2.4);
          space.reserve((from[0]+to[0])/2,(from[1]+to[1])/2,2.4);
        }
      }
    }
    previous = tips;
    space.reserve(x,y,2.4);
  }
}

function hamlet(id: HillId, block: HillSample[], side: number, space: Sites, d: District) {
  const alpine = id === 'alpine_pass';
  let count = 0;
  for (let i=0;i<block.length && count<4;i+=2) {
    const p = block[i];
    const [x,y] = local(p,side*(19+d.random()*22));
    if (!space.clear(x,y,10)) continue;
    const angle = yaw(p);
    const point = (u: number, v: number) =>
      [x + p.tx*u - p.ty*v, y + p.ty*u + p.tx*v] as const;
    const heights = [hillGround(id,x,y)];
    for (const u of sides) for (const v of sides) {
      heights.push(hillGround(id,...point(6*u,4*v)));
    }
    const top = Math.max(...heights), base = Math.min(...heights);
    if (top-base > 3.5) continue;
    space.reserve(x,y,10);
    count++;
    const box = (color: number, u: number, v: number, z: number, w: number, l: number, h: number,
      mat: 'matte'|'stone'|'glass'|'metal' = 'matte', pitch = 0) =>
      d.box(color,...point(u,v),top+z,w,l,h,mat,angle,pitch);
    const roof = alpine ? 0x574236 : [0x973c2a,0x746153,0x423b35][count%3];
    const trim = alpine ? 0x704c36 : 0x43564c;
    const floors = alpine || count%2 === 1 ? 2 : 1;
    const h = 3*floors;
    box(0x989089,0,0,(base-top-.8)/2,12.3,8.3,top-base+1.2,'stone');
    box(0xe8d6b8,0,0,1.5,12,8,3,'stone');
    if (floors === 2) box(alpine ? 0xb98d60 : 0xe7dfcf,0,0,4.5,12,8,3,'stone');
    for (let j=0;j<6;j++) box(trim,0,0,h+(j+.5)*.32,12,8-.68*j*2,.325);
    for (const k of sides) {
      box(roof,0,2.32*k,h+.87,13.5,5.23,.25,'stone',-.44*k);
      box(trim,0,4.69*k,h-.23,13.5,.14,.28);
      for (let f=0;f<floors;f++) {
        for (const u of [-4,0,4]) {
          const door = u===0 && f===0;
          box(trim,u,k*4.04,1.52+3*f,2.05, .18,1.89);
          box(door ? 0x503529 : 0x314b5b,u,k*4.15,(door ? 1.27 : 1.52)+3*f,
            1.68,.08,door ? 2.53 : 1.49,door ? 'matte' : 'glass');
          if (!door) box(white,u,k*4.21,1.52+3*f,.064,.06,1.49);
        }
      }
      box(trim,6.07*k,0,1.49, .17,2.65,1.83);
      box(0x34505f,6.17*k,0,1.49, .09,2.4,1.65,'glass');
    }
    if (alpine) {
      box(trim,0,-side*4.62,3,12,1.24,.23);
      box(trim,0,-side*5.2,4.16,12,.14,.16);
      for (let j=-7;j<=7;j++) box(trim,j*.83,-side*5.2,3.55,.12,.12,1.15);
    }
    box(0xa0907c,3.78,1.63,h+1.95,.96,1.04,2.36,'stone');
    box(ink,3.78,1.63,h+3.18,1.25,1.26,.15,'metal');
  }
}

function plant(id: HillId, path: HillSample[], space: Sites, d: District,
  trees: Vegetation, budget: number) {
  const alpine = id === 'alpine_pass';
  const rnd = () => d.random();
  // Distribute the fixed geometry budget over the entire lap. A shuffle
  // avoids empty forest at the end if the route or feature density changes.
  const stations = [...path];
  for (let i=stations.length-1;i>0;i--) {
    const j = Math.floor(rnd()*(i+1));
    [stations[i],stations[j]] = [stations[j],stations[i]];
  }
  for (const p of stations) {
    if (trees.triangles + 28 > budget*.12) break;
    const side = rnd() > .5 ? 1 : -1;
    const size = .63 + 2.58*rnd();
    const [x,y] = local(p,side*(9.2+size+13*rnd()));
    if (!space.clear(x,y,size*1.24)) continue;
    const z = hillGround(id,x,y);
    if (z-p.z < 1.7 && rnd() < .72) continue;
    trees.rock([x,y,z],size,size*(.62+1.2*rnd()));
  }
  for (let pass=0;pass<6;pass++) for (const p of stations) {
    if (trees.triangles+104 > budget) return;
    const side = rnd()>.5 ? 1 : -1;
    const near = p.s < 150 || rnd() < .48;
    const elevation = alpine ? p.z/80 : 0;
    const open = Math.sin(.024*p.s + side) + Math.sin(.011*p.s - side*2) + .48*elevation;
    if (p.s > 125 && open > (alpine ? 1.34 : .79)) continue;
    const pine = alpine ? rnd() < .89 : rnd() < .17;
    const h = pine ? 8 + 12*rnd() : 5.6 + 8*rnd();
    const w = h * (pine ? .14+.085*rnd() : .25+.117*rnd());
    const offset = near ? 8.4+w+27*rnd()**2 : 30+51*rnd();
    const [x,y] = local(p,side*offset,0,2*rnd()-1);
    if (!space.clear(x,y,1.17*w)) continue;
    trees.tree([x,y,hillGround(id,x,y)],h,w,pine,near);
    space.reserve(x,y,1.04);
  }
}

export function createHillScenery(id: HillId): THREE.Group {
  const path = hillRoute(id), d = new District();
  const sections = new Sections(), space = new Sites(path);
  roadFurniture(id,path,d,sections);
  if (id === 'ridge_loop') feeder(path,d,space);
  for (const [j,t] of [0,.235,.43,.67,.84].entries()) {
    const i = Math.round(t*path.length);
    hamlet(id,path.slice(i,i+60),j%2 ? -1 : 1,space,d);
  }
  const root = d.assemble();
  root.add(sections.mesh());
  let triangles = 0;
  root.traverse(node => {
    if (node instanceof THREE.Mesh) triangles += node.geometry.index.count/3;
  });
  const trees = new Vegetation(() => d.random());
  plant(id,path,space,d,trees,228000-triangles);
  trees.addTo(root);
  return root;
}
