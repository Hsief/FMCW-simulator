import type { ScenePresetId, Vec3 } from './types';

/** These are distinct, versioned experiments. Never change the dimensions of a recording
 * that refers to a historic GLB. X is east, Y north, ground Z = 0, all lengths in m. */
export const XL_SITES = {
  urbanTraffic: {
    name: '都市交通走廊', nameEn: 'Urban traffic corridor', width: 2000, length: 1000,
    halfRoute: 900, triangles: 193072, returnY: 400, speed: 10, indoor: false, color: '#168574',
    zh: '合成城市路网：76 辆车在主干道双向行驶，80 名行人沿两侧人行道往返。交通参与者沿预设轨迹运动。',
    en: 'Synthetic city grid with 76 vehicles in two-way traffic and 80 pedestrians on the sidewalks. Actors follow scripted routes.',
  },
  urban_xl: {
    name: 'XL · 城市路网 2 km', nameEn: 'XL · City grid 2 km', width: 2000, length: 1000,
    halfRoute: 900, triangles: 193072, returnY: 400, speed: 10, indoor: false, color: '#4e7582',
    zh: '东西主干道与十一个南北路口，可沿北环路返回，或横穿南侧街区。',
    en: 'An east-west avenue and eleven cross streets with a northern return route.',
  },
  garage_xl: {
    name: 'XL · 地下车库 600 m', nameEn: 'XL · Parking 600 m', width: 600, length: 260,
    halfRoute: 280, triangles: 154700, returnY: 100, speed: 4, indoor: true, color: '#427d7b',
    zh: '地下长车道、五条横通道与重复柱网，适合长时间室内定位。',
    en: 'Long underground aisles, five cross aisles and a repeating column grid.',
  },
  warehouse_xl: {
    name: 'XL · 物流中心 600 m', nameEn: 'XL · Logistics 600 m', width: 600, length: 260,
    halfRoute: 280, triangles: 168484, returnY: 100, speed: 4, indoor: true, color: '#b77841',
    zh: '跨库区穿行，可由多条联络通道进入北侧或南侧走廊。',
    en: 'Travel between storage halls via connecting aisles north and south.',
  },
  port_xl: {
    name: 'XL · 集装箱港 2 km', nameEn: 'XL · Cargo port 2 km', width: 2000, length: 800,
    halfRoute: 960, triangles: 189616, returnY: 320, speed: 9, indoor: false, color: '#966052',
    zh: '九条横向通路连接五条货运干道，经堆场和起重机驶向码头。',
    en: 'Nine cross aisles link five cargo lanes through stacks and cranes to the quay.',
  },
  tunnel_xl: {
    name: 'XL · 长隧道 4 km', nameEn: 'XL · Tunnel 4 km', width: 4000, length: 120,
    halfRoute: 1980, triangles: 135176, returnY: 50, speed: 14, indoor: false, color: '#58818a',
    zh: '连续穿过三段隧道与露天检修场，中心均匀段可测几何退化。',
    en: 'Three tunnels linked by service yards, with a uniform central segment.',
  },
} as const satisfies Partial<Record<ScenePresetId, object>>;

export type XLSite = keyof typeof XL_SITES;
export function isXLSite(id: string): id is XLSite {
  return Object.hasOwn(XL_SITES, id);
}

// Rounded corners keep the reference trajectory out of the blocks. The first
// target is on the eastbound (or westbound) straight, not a turn at spawn.
export function northernCircuit(id: XLSite, direction: number, z: number): Vec3[] {
  const { halfRoute: a, returnY: b } = XL_SITES[id];
  if (!b) return [];
  const r = 12;
  const corners = [[a-r, r], [a-r, b-r], [-a+r, b-r], [-a+r, r]];
  const path: Vec3[] = [];
  corners.forEach(([cx,cy], i) => {
    for (let j = 0; j <= 4; j++) {
      const t = (i - 1 + j / 4) * Math.PI / 2;
      path.push({ x: direction * (cx + r * Math.cos(t)), y: cy + r * Math.sin(t), z });
    }
  });
  // Intermediate targets prevent a heading error at the exit from
  // growing for hundreds of metres before the next junction.
  return path.flatMap((to, i) => {
    const from = path.at(i-1)!;
    const count = Math.ceil(Math.hypot(to.x-from.x, to.y-from.y) / 20);
    return Array.from({length:count}, (_,j) => ({
      x: from.x + (to.x-from.x)*(j+1)/count,
      y: from.y + (to.y-from.y)*(j+1)/count,
      z,
    }));
  });
}
