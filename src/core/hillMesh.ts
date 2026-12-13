import * as THREE from 'three';
import { hillRoute, type HillId, type HillSample } from './hillSites';
import { globalAssetManager } from './assetManager';

type Point = { x: number; y: number; z: number };
type Face = { a: number; b: number; c: number; x: number; y: number; r2: number; end: number };
const half = 6;

/** Build an irregular terrain TIN around the two closed shoulder lines.
 * The terrain samples leave a clearance larger than a shoulder edge's
 * diametral disk, so each edge belongs to the XY Delaunay triangulation.
 * Check the complete boundary before attaching the banked carriageway.
 */
function surround(points: Point[], n: number) {
  const indices: number[] = [];
  const active: Face[] = [];
  const size = points.length;
  const order = points.map((_, i) => i).sort((a,b) => points[a].x-points[b].x || points[a].y-points[b].y);
  const attached = new Uint8Array(2*n);
  const next = (j: number) => j%n === n-1 ? j+1-n : j+1;
  function add(a: number, b: number, c: number) {
    const p = points[a], q = points[b], r = points[c];
    const dx = q.x-p.x, dy = q.y-p.y, ex = r.x-p.x, ey = r.y-p.y;
    const det = dx*ey-dy*ex;
    if (Math.abs(det) < 1e-10) return;
    const d2 = dx*dx+dy*dy, e2 = ex*ex+ey*ey;
    const x = (ey*d2-dy*e2)/(2*det), y = (dx*e2-ex*d2)/(2*det);
    const r2 = x*x+y*y;
    active.push({a, b:det>0 ? b : c, c:det>0 ? c : b, x:p.x+x, y:p.y+y, r2, end:p.x+x+Math.sqrt(r2)});
  }
  function count(a: number, b: number) {
    if (a < 2*n && next(a) === b) attached[a]++;
    if (b < 2*n && next(b) === a) attached[b]++;
  }
  function finish({a,b,c}: Face) {
    if (Math.max(a,b,c) >= size) return;
    if (Math.max(a,b,c) < 2*n) {
      // Only triangles whose three vertices are on a shoulder can be in
      // the paved corridor. Use both rings' parity, even at a hairpin.
      const x = (points[a].x + points[b].x + points[c].x)/3;
      const y = (points[a].y + points[b].y + points[c].y)/3;
      let inside = false;
      for (let j=0; j<2*n; ++j) {
        const p = points[j], q = points[next(j)];
        if ((p.y>y) !== (q.y>y) && x < p.x+(q.x-p.x)*(y-p.y)/(q.y-p.y)) inside = !inside;
      }
      if (inside) return;
    }
    count(a,b); count(b,c); count(c,a);
    indices.push(a,b,c);
  }
  // Bowyer-Watson sweep. Once a circumcircle is completely behind the
  // sweep line no later insertion can change that triangle.
  const m = 1e6;
  points.push({x:-m,y:-m,z:0},{x:m,y:-m,z:0},{x:0,y:m,z:0});
  add(size,size+1,size+2);
  const edges: number[] = [];
  function edge(a: number, b: number) {
    for (let i=0; i<edges.length; i+=2) {
      if (edges[i] === b && edges[i+1] === a) {
        edges[i] = edges[edges.length-2];
        edges[i+1] = edges[edges.length-1];
        edges.length -= 2;
        return;
      }
    }
    edges.push(a,b);
  }
  for (const i of order) {
    const p = points[i];
    edges.length = 0;
    for (let j=active.length-1; j>=0; --j) {
      const f = active[j];
      if (f.end < p.x) finish(f);
      else if ((p.x-f.x)**2+(p.y-f.y)**2 <= f.r2) {
        edge(f.a,f.b); edge(f.b,f.c); edge(f.c,f.a);
      } else continue;
      active[j] = active[active.length-1];
      active.pop();
    }
    for (let j=0; j<edges.length; j+=2) add(edges[j],edges[j+1],i);
  }
  active.forEach(finish);
  points.length = size;
  if (attached.some(k => k !== 1)) throw new Error('Open or overlapping road shoulder');
  return indices;
}

function stationIndex(samples: HillSample[]) {
  // Balanced 2D tree. Used only when generating the terrain, never for
  // wheel contact or for vertical placement of the roadside geometry.
  interface Node { p: HillSample; left?: Node; right?: Node }
  function split(set: HillSample[], axis: boolean): Node | undefined {
    if (!set.length) return;
    set.sort((a,b) => axis ? a.x-b.x : a.y-b.y);
    const i = set.length >> 1;
    return {p:set[i],left:split(set.slice(0,i), !axis),right:split(set.slice(i+1), !axis)};
  }
  const root = split([...samples],true);
  return (x: number, y: number) => {
    let best = samples[0], min = Infinity;
    function visit(node: Node | undefined, axis: boolean) {
      if (!node) return;
      const dx = x-node.p.x, dy = y-node.p.y;
      const d2 = dx*dx+dy*dy;
      if (d2 < min) { min=d2; best=node.p; }
      const d = axis ? dx : dy;
      visit(d<0 ? node.left : node.right,!axis);
      if (d*d < min) visit(d<0 ? node.right : node.left,!axis);
    }
    visit(root,true);
    return {p:best, d:Math.sqrt(min)};
  };
}

function smooth(t: number) {
  const x = Math.min(1,Math.max(0,t));
  return x*x*(3-2*x);
}

/** Synthetic relief. Interpolate residual heights relative to the road at
 * sparse controls, keeping the low-frequency hills continuous across turns.
 * Finer, steeper cuts transition into that field next to the carriageway.
 */
function landscape(id: HillId, route: HillSample[]) {
  const alpine = id === 'alpine_pass';
  function relief(x: number, y: number) {
    return (alpine ? 1 : .5) * (
      86*Math.sin(y/149+x/275) + 50*Math.sin(x/109-y/238) + 31*Math.cos(x/61+y/95)
      - 21*Math.abs(Math.sin(x/54-y/39+.67*Math.cos(x/48)))
      + 6*Math.sin(x/17+y/12) + 3*Math.cos(y/8-x/7));
  }
  const controls = route.filter((_,i) => i%10 === 0)
    .map(p => ({x:p.x,y:p.y,z:p.z-relief(p.x,p.y)}));
  return (x: number, y: number, p: HillSample, d: number) => {
    let total = 0, bias = 0;
    for (const q of controls) {
      const d2 = (x-q.x)**2+(y-q.y)**2+42**2;
      const w = 1/(d2*d2*d2);
      total += w;
      bias += q.z*w;
    }
    const mountain = bias/total + relief(x,y) + (alpine ? 175 : 70)*smooth((d-140)/330);
    const offset = (y-p.y)*p.tx-(x-p.x)*p.ty;
    const side = Math.sign(offset);
    const cross = relief(p.x-12*p.ty,p.y+12*p.tx)-relief(p.x+12*p.ty,p.y-12*p.tx);
    const slope = side*Math.tanh(cross/14 + .8*Math.cos(p.s/106));
    const rubble = Math.sin(x*1.38+y*.42) + Math.cos(y*1.04-x*.34);
    const rise = slope*(alpine ? slope > 0 ? 1.45 : .65 : .48)*(d-half)
      + rubble*(alpine ? .68 : .18)*smooth((d-half)/7);
    const cut = p.z + side*half*p.bank + rise;
    return THREE.MathUtils.lerp(cut,mountain,smooth((d-9)/37));
  };
}

function makeSurface(id: HillId) {
  const route = hillRoute(id), n = route.length;
  const nearest = stationIndex(route);
  const height = landscape(id,route);
  const points: Point[] = [];
  let state = 94387;
  function jitter() {
    state = (Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296-.5;
  }
  for (const d of [-half,half]) {
    for (const p of route) points.push({x:p.x-p.ty*d, y:p.y+p.tx*d, z:p.z+p.bank*d});
  }
  // Concentrate terrain vertices on the near road cuts. A sample aimed
  // across another arm of the loop must not land in that arm's pavement.
  for (const [distance, stride] of [[10,1],[14,1],[19,1],[26,2],[36,3],[48,4],[65,5]]) {
    for (const side of [-1,1]) for (let j=0; j<n; j+=stride) {
      const a = route[j], t = side*(distance+jitter()*stride*1.4);
      if (a.curvature*t > .7) continue;
      const x = a.x-t*a.ty+jitter(), y = a.y+t*a.tx+jitter();
      const {p,d} = nearest(x,y);
      if (d >= 9 && d > distance-stride*1.6) points.push({x,y,z:height(x,y,p,d)});
    }
  }
  const xs = route.map(p => p.x), ys = route.map(p => p.y);
  const x1 = Math.max(...xs)+800, y1 = Math.max(...ys)+800;
  for (let i=Math.min(...xs)-800; i<=x1; i+=20) {
    for (let j=Math.min(...ys)-800; j<=y1; j+=20) {
      const x = i+12*jitter(), y = j+12*jitter();
      const {p,d} = nearest(x,y);
      if (d >= 14) points.push({x,y,z:height(x,y,p,d)});
    }
  }
  const terrain = surround(points,n);
  // Three lateral samples per station. The exact centreline is a shared
  // edge so banking cannot displace the apex of any sampled station.
  const mid = points.length;
  for (const {x,y,z} of route) points.push({x,y,z});
  const pavement: number[] = [];
  for (let i=0; i<n; ++i) {
    const j = (i+1)%n;
    pavement.push(i,j,mid+i, mid+i,j,mid+j, mid+i,mid+j,n+i, n+i,mid+j,n+j);
  }
  const xyz = new Float32Array(points.length*3);
  points.forEach(({x,y,z},i) => xyz.set([x,y,z],3*i));
  return { xyz, terrain, pavement, mid, route };
}

type Surface = ReturnType<typeof makeSurface>;
const surfaces = new Map<HillId, Surface>();
function surface(id: HillId) {
  let result = surfaces.get(id);
  if (!result) surfaces.set(id, result = makeSurface(id));
  return result;
}

/** Vertical placement must use the very same float triangles as Rapier and
 * LiDAR, including where the interpolated terrain crosses a control point. */
function verticalIndex({xyz,terrain,pavement}: Surface) {
  const bins = new Map<number,number[]>();
  const cell = (x: number) => Math.floor(x/32);
  for (const tri of [terrain,pavement]) for (let i=0; i<tri.length; i+=3) {
    const a=tri[i]*3, b=tri[i+1]*3, c=tri[i+2]*3;
    const minY=cell(Math.min(xyz[a+1],xyz[b+1],xyz[c+1]));
    const maxY=cell(Math.max(xyz[a+1],xyz[b+1],xyz[c+1]));
    const minX=cell(Math.min(xyz[a],xyz[b],xyz[c]));
    const maxX=cell(Math.max(xyz[a],xyz[b],xyz[c]));
    for (let row=minY; row<=maxY; ++row) for (let col=minX; col<=maxX; ++col) {
      const key = row*10000+col;
      let bin = bins.get(key);
      if (!bin) bins.set(key,bin=[]);
      bin.push(a,b,c);
    }
  }
  return (x: number,y: number) => {
    const bin = bins.get(cell(y)*10000 + cell(x));
    if (bin) for (let i=0;i<bin.length;i+=3) {
      const a=bin[i], b=bin[i+1], c=bin[i+2];
      const dx=x-xyz[a], dy=y-xyz[a+1];
      const bx=xyz[b]-xyz[a], by=xyz[b+1]-xyz[a+1];
      const cx=xyz[c]-xyz[a], cy=xyz[c+1]-xyz[a+1];
      const det=bx*cy-by*cx;
      const u=(dx*cy-dy*cx)/det, v=(bx*dy-by*dx)/det;
      if (u >= -1e-8 && v >= -1e-8 && u+v <= 1+1e-8) {
        return xyz[a+2] + u*(xyz[b+2]-xyz[a+2]) + v*(xyz[c+2]-xyz[a+2]);
      }
    }
    return NaN; // Beyond the model there is no implicit horizontal floor.
  };
}
const elevations = new Map<HillId,ReturnType<typeof verticalIndex>>();
export function hillGround(id: HillId,x: number,y: number) {
  let sample = elevations.get(id);
  if (!sample) elevations.set(id,sample=verticalIndex(surface(id)));
  return sample(x,y);
}

// RGB relief only. Road markings are painted into the same asphalt, never
// stacked geometry or additional contacts/laser echoes above the pavement.
function paintRoad() {
  const width = 512;
  const rgba = new Uint8Array(width*width*4);
  let seed = 47697;
  for (let j=0;j<width;++j) for (let i=0;i<width;++i) {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0;
    const grain = seed/4294967296-.5;
    const u = Math.abs((i+.5)/width*12-half);
    const line = Math.abs(u-.145)<.062 && j<width*.58;
    const verge = Math.abs(u-4.67)<.083;
    const gravel = u>5.5+.033*grain;
    const wheel = Math.abs(Math.abs(u-2.35)-.88);
    const shade = (line||verge ? 1 : .94 - .11*smooth(1-wheel/.34)) + grain*(gravel ? .6 : .25);
    const color = line ? [242,179,52] : verge ? [220,219,207] : gravel ? [151,132,106] : [79,85,89];
    const k = 4*(j*width+i);
    for (let c=0;c<3;++c) rgba[k+c]=Math.min(255,shade*color[c]);
    rgba[k+3]=255;
  }
  const texture = new THREE.DataTexture(rgba,width,width);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

// Three.js material clones share texture references. Install neutral fallback
// textures synchronously and update the same objects when the optional CC0
// Poly Haven assets arrive. Headless geometry is independent of either image.
const maps = new Map<string,THREE.CanvasTexture>();
function detailMap(normal: boolean) {
  if (typeof document === 'undefined') return null;
  const file = normal ? 'textures/asphalt_02_nor_gl_1k.jpg' : 'textures/aerial_rocks_02_diff_1k.jpg';
  const cached = maps.get(file);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = normal ? '#8080ff' : '#d2d2d2';
  ctx.fillRect(0,0,size,size);
  const map = new THREE.CanvasTexture(canvas);
  if (!normal) map.colorSpace = THREE.SRGBColorSpace;
  else map.repeat.set(3,3);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  maps.set(file,map);
  const repeat = normal ? 16 : 14;
  void globalAssetManager.loadOptionalCachedTexture(file,!normal,repeat,repeat).then(source => {
    if (!source) return;
    ctx.drawImage(source.image as HTMLImageElement,0,0,size,size);
    if (!normal) {
      // Remove the rock image's yellow cast before applying it to meadows.
      const pixels = ctx.getImageData(0,0,size,size);
      const p = pixels.data;
      for (let i=0;i<p.length;i+=4) {
        const intensity = .36*p[i]+.54*p[i+1]+.10*p[i+2];
        p[i]=p[i+1]=p[i+2]=210+.82*(intensity-94);
      }
      ctx.putImageData(pixels,0,0);
    }
    map.needsUpdate = true;
  });
  return map;
}

function pavementMesh({xyz,route,mid,pavement}: Surface) {
  const n = route.length, last = route[n-1];
  const length = last.s+Math.hypot(last.x,last.y);
  const repeat = Math.round(length / 12);
  const vertices: number[] = [], uv: number[] = [];
  // The duplicate closing row is a UV seam only. Coordinates are copied
  // from the identical float32 positions, including at station zero.
  for (let i=0; i<=n; ++i) {
    const j = i%n;
    const s = i===n ? length : route[j].s;
    for (const k of [j,mid+j,n+j]) {
      vertices.push(xyz[3*k],xyz[3*k+1],xyz[3*k+2]);
      uv.push((k===j ? 0 : k===n+j ? 1 : .5),s*repeat/length);
    }
  }
  const index = pavement.map((v,i) => {
    const row = v>=mid ? v-mid : v%n;
    const closing = i>=pavement.length-12 && row===0;
    return 3*(closing ? n : row)+(v>=mid ? 1 : v>=n ? 2 : 0);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({map:paintRoad(),normalMap:detailMap(true),roughness:.86});
  mat.normalScale.set(.37,.37);
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'hill-road';
  return mesh;
}

function terrainMesh(id: HillId, {xyz,mid,terrain,route}: Surface) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(xyz.slice(0,mid*3),3));
  geo.setIndex(terrain);
  geo.computeVertexNormals();
  const alpine = id==='alpine_pass';
  const meadow = new THREE.Color(alpine ? 0x657e5d : 0x719759);
  const dry = new THREE.Color(alpine ? 0xa99876 : 0xb0ac72);
  const stone = new THREE.Color(alpine ? 0x89847e : 0x937e61);
  const chalk = new THREE.Color(0xc3bcab);
  const colors = new Float32Array(mid*3), uv = new Float32Array(mid*2);
  const color = new THREE.Color(), cut = new THREE.Color();
  for (let i=0;i<mid;++i) {
    const x=xyz[3*i], y=xyz[3*i+1], z=xyz[3*i+2];
    const slope = 1-geo.attributes.normal.getZ(i);
    const grass = .48+.26*Math.sin(x/57+y/36)+.19*Math.sin(y/14-x/29);
    const rock = smooth((slope-(alpine ? .08 : .095))/.22);
    const band = Math.sin(.68*z+.021*x+.09*y);
    cut.copy(stone).lerp(chalk,.33+.28*band);
    color.copy(meadow).lerp(dry,grass*grass).lerp(cut,rock);
    color.multiplyScalar((.91+.085*Math.sin(x*.39+y*.53))*(i<2*route.length ? .65 : 1));
    color.toArray(colors,3*i);
    // Break up distant tiling while keeping UVs continuous across rock faces.
    uv[2*i] = (x+.23*y+4.7*Math.sin(y*.171)+.28*z)/7;
    uv[2*i+1] = (y-.23*x+4*Math.cos(x*.21)-.22*z)/7;
  }
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const mat = new THREE.MeshStandardMaterial({map:detailMap(false),vertexColors:true,roughness:.96});
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'hill-terrain';
  return mesh;
}

export function createHillMesh(id: HillId): THREE.Group {
  const root = new THREE.Group();
  const data = surface(id);
  root.add(pavementMesh(data),terrainMesh(id,data));
  return root;
}
