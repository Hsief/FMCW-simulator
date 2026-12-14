import { hungary, spa } from './hillData';

export const HILL_SITES = {
  alpine_pass: {
    name: '云岭 · 高山发卡弯', nameEn: 'Cloud Pass · Alpine hairpins',
    zh: '沿峡谷发卡弯爬升，穿过落石防护廊，沿山脊返回谷底。斯帕路线改编，合成高程。',
    en: 'Climb past switchbacks and snow sheds. Spa-inspired alignment with synthetic elevations.',
    speed: 11, color: '#238b83',
  },
  ridge_loop: {
    name: '松溪 · 丘陵连弯', nameEn: 'Pine Creek · Rolling hills',
    zh: '穿越林地与起伏丘陵，连续反向弯连接坡顶与坡底。匈牙利路线改编，合成高程。',
    en: 'Linked bends, crests and dips. Hungaroring-inspired alignment with synthetic elevations.',
    speed: 10, color: '#74913c',
  },
} as const;
export type HillId = keyof typeof HILL_SITES;
export function isHillSite(id: string): id is HillId {
  return Object.hasOwn(HILL_SITES, id);
}

export interface HillSample {
  x: number; y: number; z: number;
  tx: number; ty: number; // horizontal unit tangent
  s: number;             // plan station, m
  grade: number;         // dz/ds
  curvature: number;     // signed horizontal curvature, 1/m
  bank: number;          // rise per m to the left
}

type XY = { x: number; y: number };
const tau = 2 * Math.PI;
const cache = new Map<HillId, HillSample[]>();

function stations(path: XY[]) {
  const s = [0];
  path.forEach((p, i) => {
    const q = path[(i+1)%path.length];
    s.push(s[i] + Math.hypot(p.x-q.x, p.y-q.y));
  });
  return s;
}

// Uniform spacing on a closed polyline. Bend long tangents into broad S curves
// with zero displacement and slope at each join; then smooth the entire loop.
function uniform(path: XY[], spacing: number, bend = false) {
  const s = stations(path), length = s.at(-1)!;
  const n = Math.round(length / spacing);
  let i = 0;
  return Array.from({length:n}, (_, j) => {
    const d = j * length / n;
    while (d > s[i+1]) ++i;
    const a = path[i], b = path[(i+1)%path.length];
    const span = s[i+1]-s[i], t = (d-s[i])/span;
    const dx = b.x-a.x, dy = b.y-a.y;
    const v = bend && span > 150
      ? .055 * Math.sin(tau*t) * Math.sin(Math.PI*t)**2 : 0;
    return {x:a.x+t*dx-v*dy, y:a.y+t*dy+v*dx};
  });
}

function smooth(path: XY[]) {
  const weights = Array.from({length:97}, (_, j) => Math.exp(-.5*((j-48)/12)**2));
  const sum = weights.reduce((a,b)=>a+b);
  return path.map((_, i) => {
    let x = 0, y = 0;
    weights.forEach((w,j)=>{
      const q = path[(i+j-48+path.length)%path.length];
      x += w*q.x;
      y += w*q.y;
    });
    return {x:x/sum,y:y/sum};
  });
}

// Approximate local tangent plane. World axes are rotated to start eastbound.
// The path is a new simulation layout, not a georeferenced survey.
function alignment(id: HillId) {
  const data = id === 'alpine_pass' ? spa : hungary;
  const [lon,lat] = data[0];
  const scale = Math.cos(lat*Math.PI/180);
  const points = data.map(([u,v]) => ({x:(u-lon)*111320*scale, y:(v-lat)*111132}));
  const p = uniform(smooth(uniform(points, 1, true)), 3);
  const start = Math.round((stations(points)[id === 'alpine_pass' ? 1 : 2]-46)/3);
  const a = p[start], b = p[start+1], c = p[start-1];
  const h = Math.atan2(b.y-c.y,b.x-c.x);
  return p.map((_,i) => {
    const q = p[(i+start)%p.length], x = q.x-a.x, y = q.y-a.y;
    return {x:x*Math.cos(h)+y*Math.sin(h), y:y*Math.cos(h)-x*Math.sin(h)};
  });
}

/** Periodic synthetic vertical alignment. Harmonic amplitudes specify
 * grades, not heights. z, grade and bank close continuously around the lap.
 * Positive curvature turns left so the outside (right) shoulder rises. */
export function hillRoute(id: HillId): HillSample[] {
  const existing = cache.get(id);
  if (existing) return existing;
  const p = alignment(id), s = stations(p), length = s.at(-1)!;
  const waves = id === 'alpine_pass'
    ? [[1,0.066,3.14],[4,0.026,4.67],[9,0.021,3.52],[15,0.012,5.19],[22,0.008,0.04]]
    : [[1,0.054,0],[4,0.026,1.45],[9,0.021,5.85],[15,0.012,3.61],[22,0.008,0.8]];
  const samples = p.map(({x,y},i) => {
    const a = p.at(i-1)!, b = p[(i+1)%p.length];
    const span = Math.hypot(b.x-a.x,b.y-a.y);
    const ux = x-a.x, uy = y-a.y, vx = b.x-x, vy = b.y-y;
    const curvature = 2*(ux*vy-uy*vx)/(span*Math.hypot(ux,uy)*Math.hypot(vx,vy));
    let z = 0, grade = 0;
    for (const [order, amp, phase] of waves) {
      const k = tau*order/length, t = k*s[i]+phase;
      z += amp*(Math.sin(t)-Math.sin(phase))/k;
      grade += amp*Math.cos(t);
    }
    return {x,y,z, tx:(b.x-a.x)/span, ty:(b.y-a.y)/span, s:s[i], grade,
      curvature, bank:-.055*Math.tanh(curvature*55)};
  });
  cache.set(id, samples);
  return samples;
}
