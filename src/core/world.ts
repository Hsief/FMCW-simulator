/**
 * Kilometer-Scale Procedural World Generator, Continuous Analytical Terrain Engine,
 * Spatial Chunk Streaming Manager, and Fast AABB-BVH Ray Acceleration Structure.
 *
 * Guarantees:
 * - True metric coordinates (1,000 m to 30,000 m scale) with floating-origin rendering decoupling.
 * - Architectural geometry details (window mullions, columns, curbs, guardrails, parapets, gantries)
 *   represented as real physical colliders — never fake texture-only depth.
 * - Sensor raycasting ALWAYS queries all chunks covering [egoPos +/- (maxRange + margin)],
 *   completely independent of rendering LOD or camera frustum culling.
 */

import { hillGround } from './hillMesh';
import { HILL_SITES, hillRoute, isHillSite, type HillId } from './hillSites';
import { XL_SITES, isXLSite, type XLSite } from './xlSites';
import { AISLE_SITES, isModeledSite } from './modeledSites';
import type { CachedMeshBvhEntry } from './meshBvh';
import { SeededRandom, quatRotateVec } from './math';
import { buildEnterableGarageTriMesh, buildHollowTunnelTriMesh, buildOverpassBridgeTriMesh } from './pbrAssets';
import type {
  AssetPresetId,
  ColliderPrimitive,
  DetailedGeometryPart,
  SceneObject,
  ScenePresetId,
  SpawnPointPreset,
  TriMeshData,
  Vec3,
  WorldDimensionsConfig,
} from './types';

export interface WorldPresetMeta {
  id: ScenePresetId;
  nameZh: string;
  nameEn: string;
  subtitleZh: string;
  subtitleEn: string;
  challengeTagZh: string;
  defaultDims: WorldDimensionsConfig;
  defaultSpeed: number;
  recommendedLoop: boolean;
  defaultWaypoints: Vec3[];
  hasTerrain: boolean;
  isEnclosed: boolean;
  skyColorHex: string;
  fogDensity: number;
}

// Authored aisle sites share a centre route. Leave room for the chase camera. Nominal
// waypoint heights are optical heights as for the existing street preset.
function siteMeta(id: keyof typeof AISLE_SITES, nameEn: string, subtitleZh: string, subtitleEn: string, challengeTagZh: string): WorldPresetMeta {
  const site = AISLE_SITES[id];
  return {
    id, nameZh: site.name, nameEn, subtitleZh, subtitleEn, challengeTagZh,
    defaultDims: { widthM: site.width, lengthM: site.length, chunkSizeM: 60, terrainAmplitudeM: 0, densityScale: 1 },
    defaultSpeed: 2, recommendedLoop: false, hasTerrain: false, isEnclosed: site.indoor,
    defaultWaypoints: [-1, -0.5, 0, 0.5, 1].map(k => ({ x: k * site.halfRoute, y: 0, z: 1.8 })),
    skyColorHex: site.indoor ? '#0D131F' : '#A8CEEA', fogDensity: site.indoor ? 0.0042 : 0.0012,
  };
}

function largeSite(id: XLSite): WorldPresetMeta {
  const site = XL_SITES[id];
  const meta = siteMeta(id, site.nameEn, site.zh, site.en, '长距离 · 闭环与漂移');
  return { ...meta, defaultSpeed: site.speed };
}

// Heights are already embedded in the mesh and waypoints. The amplitude
// slider belongs to the legacy analytical heightfields only.
function passMeta(id: HillId): WorldPresetMeta {
  const site = HILL_SITES[id];
  const route = hillRoute(id);
  const extent = (k: 'x'|'y') => 2 * Math.ceil(Math.max(...route.map(p=>Math.abs(p[k]))) + 710);
  return {
    id, nameZh:site.name, nameEn:site.nameEn, subtitleZh:site.zh, subtitleEn:site.en,
    challengeTagZh:'发卡弯 · 纵坡与横坡 · 遮挡',
    defaultDims:{ widthM:extent('x'), lengthM:extent('y'), chunkSizeM:120, terrainAmplitudeM:0, densityScale:1 },
    defaultSpeed:site.speed, recommendedLoop:true, hasTerrain:false, isEnclosed:false,
    defaultWaypoints:route.filter((_, i)=> i%2 === 0).map(({x,y,z})=>({x,y,z:z+1.8})),
    skyColorHex:'#a8cde2', fogDensity:.0016,
  };
}

export const WORLD_PRESET_META: Record<ScenePresetId, WorldPresetMeta> = {
  bistro_exterior: {
    id: 'bistro_exterior', nameZh: 'Bistro · 写实街区', nameEn: 'Bistro · Detailed Street',
    subtitleZh: '带纹理的三维街区，激光扫描与碰撞使用场景的三角网格。',
    subtitleEn: 'Textured street geometry shared by rendering, LiDAR raycasting and collision.',
    challengeTagZh: '近距离立面 · 复杂遮挡 · 合成场景',
    defaultDims: { widthM: 112, lengthM: 118, chunkSizeM: 120, terrainAmplitudeM: 0, densityScale: 1 },
    defaultSpeed: 3, recommendedLoop: false,
    defaultWaypoints: [
      { x: 20.7, y: -32.9, z: 1.8 },
      { x: 10.3, y: -28.3, z: 1.8 },
      { x: 6.7, y: -26.9, z: 1.8 },
      { x: -0.1, y: -24.7, z: 1.8 },
      { x: -9.5, y: -20.9, z: 1.8 },
      { x: -12.3, y: -19.5, z: 1.8 },
      { x: -17.7, y: -14.7, z: 1.8 },
      { x: -18.3, y: -9.7, z: 1.8 },
      { x: -13.9, y: -2.9, z: 1.8 },
      { x: -9.1, y: 3.5, z: 1.8 },
      { x: -5.1, y: 8.3, z: 1.8 },
      { x: -0.9, y: 15.5, z: 1.8 },
      { x: 2.3, y: 20.5, z: 1.8 },
      { x: 3.7, y: 26.3, z: 1.8 },
    ],
    hasTerrain: false, isEnclosed: false, skyColorHex: '#A8CEEA', fogDensity: 0.0012,
  },
  alpine_pass: passMeta('alpine_pass'),
  ridge_loop: passMeta('ridge_loop'),
  garage_p02: siteMeta('garage_p02', 'P02 · Parking garage',
    '沿地下车道穿过两排列柱，扫描停放的车辆、吊牌和顶棚管道。',
    'Drive past parked vehicles, repeating columns, suspended signs and ceiling ducts.',
    '写实室内 · 重复立柱 · 低净空'),
  warehouse_w01: siteMeta('warehouse_w01', 'W01 · Logistics warehouse',
    '沿主通道扫描多层货架、托盘、纸箱和叉车，观察横向通道的遮挡变化。',
    'Survey loaded racks, pallets and forklifts along the main aisle and across intersecting aisles.',
    '写实室内 · 货架遮挡 · 交叉通道'),
  freight_c03: siteMeta('freight_c03', 'C03 · Freight yard',
    '穿过露天集装箱堆场，扫描波纹箱壁、门锁和龙门吊。',
    'Cross an open-air yard with corrugated containers, door hardware and an overhead gantry.',
    '写实室外 · 波纹箱壁 · 开放天空'),
  gallery_t04: siteMeta('gallery_t04', 'T04 · Tunnel and cable course',
    '从装卸区穿过架空线和隧道，比较重复支架、平直廊道与不对称地标的回波。',
    'Cross suspended cables and a tunnel with repeating ribs, a uniform central zone and asymmetric landmarks.',
    '几何退化 · 细线回波 · 室内外过渡'),
  urbanTraffic: largeSite('urbanTraffic'),
  urban_xl: largeSite('urban_xl'),
  garage_xl: largeSite('garage_xl'),
  warehouse_xl: largeSite('warehouse_xl'),
  port_xl: largeSite('port_xl'),
  tunnel_xl: largeSite('tunnel_xl'),
  large_city: {
    id: 'large_city',
    nameZh: '大型城市 (5×5 km)',
    nameEn: 'Large City (5×5 km)',
    subtitleZh: '完整城市路网、商业/住宅建筑群、立交桥、路灯、绿化带与动态交通',
    subtitleEn: 'Full city grid, commercial/residential towers, overpass, streetlights, curbs & traffic',
    challengeTagZh: '平方公里级城市峡谷 · 多向动态交通',
    defaultDims: { widthM: 5000, lengthM: 5000, chunkSizeM: 120, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 10.5,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: 0, y: -4.0, z: 1.8 },
      { x: 240, y: -4.0, z: 1.8 },
      { x: 248, y: 120, z: 1.8 },
      { x: 240, y: 244, z: 1.8 },
      { x: 0, y: 244, z: 1.8 },
      { x: -8, y: 120, z: 1.8 },
    ],
    hasTerrain: false,
    isEnclosed: false,
    skyColorHex: '#090E18',
    fogDensity: 0.0022,
  },
  mountain_terrain: {
    id: 'mountain_terrain',
    nameZh: '山区盘山路 (10×10 km)',
    nameEn: 'Mountain Pass (10×10 km)',
    subtitleZh: '连续起伏地形、山谷坡道、盘山公路、护栏、岩块与高海拔林木',
    subtitleEn: 'Continuous 10km heightfield terrain, valleys, mountain switchbacks, rocks & pines',
    challengeTagZh: '大尺度 3D 起伏地形 · 6-DOF 坡度激励',
    defaultDims: { widthM: 10000, lengthM: 10000, chunkSizeM: 150, terrainAmplitudeM: 42, densityScale: 1.0 },
    defaultSpeed: 11.0,
    recommendedLoop: false,
    defaultWaypoints: [
      { x: 0, y: 0, z: 1.8 },
      { x: 140, y: 35, z: 1.8 },
      { x: 320, y: -25, z: 1.8 },
      { x: 540, y: 55, z: 1.8 },
      { x: 780, y: 10, z: 1.8 },
      { x: 1050, y: -40, z: 1.8 },
    ],
    hasTerrain: true,
    isEnclosed: false,
    skyColorHex: '#0B121E',
    fogDensity: 0.0018,
  },
  highway: {
    id: 'highway',
    nameZh: '高速公路 (15 km)',
    nameEn: 'Expressway (10–30 km)',
    subtitleZh: '10–30 km 连续多车道、护栏、龙门标志架、桥梁段、匝道与高速车流',
    subtitleEn: '10–30 km continuous highway, guardrails, sign gantries, bridge spans & fast traffic',
    challengeTagZh: '高速运动畸变 · 长距离纵向特征稀疏',
    defaultDims: { widthM: 15000, lengthM: 1200, chunkSizeM: 150, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 22.0,
    recommendedLoop: false,
    defaultWaypoints: [
      { x: 0, y: -3.5, z: 1.8 },
      { x: 400, y: -3.5, z: 1.8 },
      { x: 900, y: 0.5, z: 1.8 },
      { x: 1600, y: -3.5, z: 1.8 },
      { x: 2500, y: -3.5, z: 1.8 },
    ],
    hasTerrain: false,
    isEnclosed: false,
    skyColorHex: '#0A101C',
    fogDensity: 0.0016,
  },
  tunnel: {
    id: 'tunnel',
    nameZh: '长距离隧道 (3 km)',
    nameEn: 'Long Tunnel (1–10 km)',
    subtitleZh: '1–10 km 连续隧道、直道/缓弯/纵坡、重复衬砌结构、紧急停车带与对向车',
    subtitleEn: '1–10 km continuous tunnel with curves, slopes, repeating ribs, alcoves & oncoming traffic',
    challengeTagZh: '典型几何退化 · 验证 Doppler 破纵向滑移',
    defaultDims: { widthM: 3000, lengthM: 400, chunkSizeM: 100, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 12.0,
    recommendedLoop: false,
    defaultWaypoints: [
      { x: 0, y: -2.0, z: 1.75 },
      { x: 180, y: -2.0, z: 1.75 },
      { x: 380, y: 4.5, z: 4.2 },
      { x: 600, y: 12.0, z: 7.5 },
      { x: 860, y: 6.0, z: 4.5 },
      { x: 1150, y: -2.0, z: 1.75 },
    ],
    hasTerrain: false,
    isEnclosed: true,
    skyColorHex: '#06080E',
    fogDensity: 0.0045,
  },
  industrial_port: {
    id: 'industrial_port',
    nameZh: '工业园区与港口 (3×3 km)',
    nameEn: 'Industrial Port (3×3 km)',
    subtitleZh: '大型厂房、仓库、架空管廊、堆叠集装箱、龙门吊与港口运输车',
    subtitleEn: 'Factories, warehouses, overhead pipe racks, container stacks, cranes & haul trucks',
    challengeTagZh: '强金属反射面 · 复杂遮挡与重型物流车',
    defaultDims: { widthM: 3000, lengthM: 3000, chunkSizeM: 120, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 8.5,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: 0, y: -6, z: 1.8 },
      { x: 160, y: -6, z: 1.8 },
      { x: 170, y: 110, z: 1.8 },
      { x: 0, y: 115, z: 1.8 },
      { x: -12, y: 55, z: 1.8 },
    ],
    hasTerrain: false,
    isEnclosed: false,
    skyColorHex: '#0A0F19',
    fogDensity: 0.0022,
  },
  forest: {
    id: 'forest',
    nameZh: '起伏森林环境 (2×2 km)',
    nameEn: 'Forest Terrain (2×2 km)',
    subtitleZh: '多密度针阔叶林木、灌木、起伏自然地形、林间土路与低空无人机',
    subtitleEn: 'Multi-density forest, shrubs, undulating terrain, unpaved trails & UAV',
    challengeTagZh: '非结构化散射点云 · 植被遮挡与起伏地面',
    defaultDims: { widthM: 2000, lengthM: 2000, chunkSizeM: 100, terrainAmplitudeM: 12, densityScale: 1.0 },
    defaultSpeed: 6.2,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: -45, y: -28, z: 1.7 },
      { x: 35, y: -32, z: 1.7 },
      { x: 75, y: 18, z: 1.7 },
      { x: 25, y: 65, z: 1.7 },
      { x: -55, y: 38, z: 1.7 },
    ],
    hasTerrain: true,
    isEnclosed: false,
    skyColorHex: '#081214',
    fogDensity: 0.0032,
  },
  airport_open: {
    id: 'airport_open',
    nameZh: '机场与开阔区 (4×4 km)',
    nameEn: 'Airport & Open Field (4×4 km)',
    subtitleZh: '3 km 长跑道、滑行道、停机坪、机库航站楼与极度稀疏几何特征区',
    subtitleEn: '3 km runway, taxiways, apron, hangars & sparse far-field geometry',
    challengeTagZh: '几何极度匮乏 · 地面回波 Doppler 自测速',
    defaultDims: { widthM: 4000, lengthM: 4000, chunkSizeM: 160, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 14.0,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: 0, y: 0, z: 1.8 },
      { x: 320, y: 0, z: 1.8 },
      { x: 350, y: 110, z: 1.8 },
      { x: 40, y: 120, z: 1.8 },
      { x: -20, y: 55, z: 1.8 },
    ],
    hasTerrain: false,
    isEnclosed: false,
    skyColorHex: '#0A111D',
    fogDensity: 0.0014,
  },
  underground_indoor: {
    id: 'underground_indoor',
    nameZh: '地下车库与室内走廊',
    nameEn: 'Underground Garage & Corridor',
    subtitleZh: '多层承重柱网、连接坡道、狭长走廊翼楼、房间隔断与闭环路线',
    subtitleEn: 'Multi-level garage pillars, ramp, long narrow corridor wing, rooms & loop closure',
    challengeTagZh: '回环检测、位姿图优化与狭长室内走廊',
    defaultDims: { widthM: 400, lengthM: 400, chunkSizeM: 100, terrainAmplitudeM: 0, densityScale: 1.0 },
    defaultSpeed: 4.8,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: -24, y: -16, z: 1.65 },
      { x: 24, y: -16, z: 1.65 },
      { x: 30, y: 0, z: 1.65 },
      { x: 24, y: 18, z: 1.65 },
      { x: -24, y: 18, z: 1.65 },
      { x: -30, y: 0, z: 1.65 },
    ],
    hasTerrain: false,
    isEnclosed: true,
    skyColorHex: '#070A10',
    fogDensity: 0.0052,
  },
  uav_airspace: {
    id: 'uav_airspace',
    nameZh: '无人机三维空域 (3×3 km)',
    nameEn: 'UAV 3D Airspace (3×3 km)',
    subtitleZh: '高层建筑群、起伏地形、高压铁塔与架空输电线、自由三维飞行空域',
    subtitleEn: 'High-rises, hills, power transmission towers & overhead lines, 3D free-flight airspace',
    challengeTagZh: '全 6-DOF 空中机动 · 高楼与架空线检测',
    defaultDims: { widthM: 3000, lengthM: 3000, chunkSizeM: 140, terrainAmplitudeM: 18, densityScale: 1.0 },
    defaultSpeed: 10.0,
    recommendedLoop: true,
    defaultWaypoints: [
      { x: 0, y: -20, z: 12.0 },
      { x: 140, y: -10, z: 22.0 },
      { x: 175, y: 95, z: 16.0 },
      { x: 60, y: 130, z: 28.0 },
      { x: -45, y: 55, z: 14.0 },
    ],
    hasTerrain: true,
    isEnclosed: false,
    skyColorHex: '#08101E',
    fogDensity: 0.0017,
  },
};

/** Continuous deterministic analytical terrain heightfield (ROS Z-up [m]) */
export function evaluateTerrainHeight(
  preset: ScenePresetId,
  x: number,
  y: number,
  amplitudeM: number
): number {
  if (isHillSite(preset)) return hillGround(preset, x, y);
  if (amplitudeM <= 0.01) return 0;
  if (preset === 'mountain_terrain') {
    // Carve a smooth mountain highway road valley along y_road(x) = 32 * sin(x / 170)
    const roadY = 32 * Math.sin(x / 170);
    const distFromRoad = Math.abs(y - roadY);
    const roadGradeZ = 14 * Math.sin(x / 290) + 0.018 * x;
    const valleyBlend = Math.min(1, Math.max(0, (distFromRoad - 8.5) / 28));
    const smoothBlend = valleyBlend * valleyBlend * (3 - 2 * valleyBlend);
    const ridge =
      amplitudeM *
      (0.52 * Math.sin(x * 0.0065 + 0.4) * Math.cos(y * 0.0072) +
        0.28 * Math.sin(x * 0.017 - y * 0.013) +
        0.14 * Math.cos(x * 0.039 + y * 0.031) +
        0.06 * Math.sin(x * 0.085 - y * 0.077));
    const sideSlope = Math.min(amplitudeM * 1.4, Math.max(0, distFromRoad - 9) * 0.38);
    return roadGradeZ + smoothBlend * (ridge + sideSlope);
  }
  if (preset === 'forest') {
    return (
      amplitudeM *
      (0.55 * Math.sin(x * 0.014) * Math.cos(y * 0.016) +
        0.3 * Math.cos(x * 0.035 + y * 0.028) +
        0.15 * Math.sin(x * 0.07 - y * 0.06))
    );
  }
  if (preset === 'uav_airspace') {
    const hill =
      amplitudeM *
      Math.max(
        0,
        0.6 * Math.sin(x * 0.0085) * Math.cos(y * 0.009) +
          0.35 * Math.cos(x * 0.021 - y * 0.019)
      );
    return hill;
  }
  return 0;
}

/** Analytical terrain surface normal via central finite difference */
export function evaluateTerrainNormal(
  preset: ScenePresetId,
  x: number,
  y: number,
  amplitudeM: number
): Vec3 {
  if (!isHillSite(preset) && amplitudeM <= 0.01) return { x: 0, y: 0, z: 1 };
  const eps = 0.5;
  const hx =
    (evaluateTerrainHeight(preset, x + eps, y, amplitudeM) -
      evaluateTerrainHeight(preset, x - eps, y, amplitudeM)) /
    (2 * eps);
  const hy =
    (evaluateTerrainHeight(preset, x, y + eps, amplitudeM) -
      evaluateTerrainHeight(preset, x, y - eps, amplitudeM)) /
    (2 * eps);
  const invLen = 1 / Math.hypot(hx, hy, 1);
  return { x: -hx * invLen, y: -hy * invLen, z: invLen };
}

/** Helper to build an architecturally detailed building with real physical colliders (main block + recessed plinth + corner pilasters + roof parapet + entrance steps) */
export function createDetailedBuilding(
  id: string,
  name: string,
  pos: Vec3,
  dims: Vec3,
  yaw: number,
  color: string,
  chunkKey?: string,
  assetPreset?: AssetPresetId
): SceneObject {
  const hx = dims.x * 0.5;
  const hy = dims.y * 0.5;
  const hz = dims.z * 0.5;
  const colliders: ColliderPrimitive[] = [
    // Primary core volume
    { kind: 'obb', offset: { x: 0, y: 0, z: hz }, size: { x: hx, y: hy, z: hz }, reflectivity: 0.72 },
    // Roof parapet rim (produces real top-edge LiDAR returns)
    { kind: 'obb', offset: { x: 0, y: 0, z: dims.z + 0.35 }, size: { x: hx + 0.25, y: hy + 0.25, z: 0.35 }, reflectivity: 0.78 },
    // Corner structural pilasters (real 3D vertical ribs for LiDAR edge features!)
    { kind: 'obb', offset: { x: hx + 0.12, y: hy + 0.12, z: hz }, size: { x: 0.32, y: 0.32, z: hz }, reflectivity: 0.82 },
    { kind: 'obb', offset: { x: -hx - 0.12, y: hy + 0.12, z: hz }, size: { x: 0.32, y: 0.32, z: hz }, reflectivity: 0.82 },
    { kind: 'obb', offset: { x: hx + 0.12, y: -hy - 0.12, z: hz }, size: { x: 0.32, y: 0.32, z: hz }, reflectivity: 0.82 },
    { kind: 'obb', offset: { x: -hx - 0.12, y: -hy - 0.12, z: hz }, size: { x: 0.32, y: 0.32, z: hz }, reflectivity: 0.82 },
  ];

  if (dims.x >= 8 && dims.z >= 8) {
    colliders.push({
      kind: 'obb',
      offset: { x: 0, y: -hy - 0.45, z: 0.35 },
      size: { x: Math.min(3.5, hx * 0.45), y: 0.45, z: 0.35 },
      reflectivity: 0.76,
    });
  }

  const detailParts: DetailedGeometryPart[] = [];
  const floorCount = Math.max(1, Math.min(7, Math.floor(dims.z / 3.8)));
  for (let f = 1; f <= floorCount; f++) {
    const fz = f * (dims.z / (floorCount + 1));
    detailParts.push({
      kind: 'box',
      offset: { x: 0, y: 0, z: fz },
      size: { x: dims.x + 0.28, y: dims.y + 0.28, z: 0.42 },
      color: '#1E293B',
      roughness: 0.35,
      metalness: 0.55,
    });
    if (f <= 3) {
      colliders.push({
        kind: 'obb',
        offset: { x: 0, y: 0, z: fz },
        size: { x: hx + 0.14, y: hy + 0.14, z: 0.18 },
        reflectivity: 0.8,
      });
    }
  }

  const resolvedPreset: AssetPresetId =
    assetPreset ?? (dims.z > 24 ? 'glass_skyscraper' : dims.z > 14 ? 'office_tower' : 'residential_brick');

  return {
    id,
    name,
    kind: 'building',
    layer: 'architecture',
    isDynamic: false,
    chunkKey,
    assetPreset: resolvedPreset,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: yaw },
    dimensions: { ...dims },
    color,
    reflectivity: resolvedPreset === 'glass_skyscraper' ? 0.82 : 0.74,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders,
    detailParts,
  };
}

function makeSimpleBoxObj(
  id: string,
  name: string,
  kind: SceneObject['kind'],
  pos: Vec3,
  dims: Vec3,
  yaw: number,
  color: string,
  reflectivity: number,
  chunkKey?: string
): SceneObject {
  return {
    id,
    name,
    kind,
    layer: kind === 'barrier' ? 'road_infra' : 'structures',
    isDynamic: false,
    chunkKey,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: yaw },
    dimensions: { ...dims },
    color,
    reflectivity,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [
      {
        kind: 'obb',
        offset: { x: 0, y: 0, z: dims.z * 0.5 },
        size: { x: dims.x * 0.5, y: dims.y * 0.5, z: dims.z * 0.5 },
        reflectivity,
      },
    ],
  };
}

function makePillarObj(
  id: string,
  name: string,
  pos: Vec3,
  radius: number,
  height: number,
  color: string,
  chunkKey?: string
): SceneObject {
  return {
    id,
    name,
    kind: 'pillar',
    layer: 'road_infra',
    isDynamic: false,
    chunkKey,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: radius * 2, y: radius * 2, z: height },
    color,
    reflectivity: 0.82,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [
      { kind: 'cylinder', offset: { x: 0, y: 0, z: height * 0.5 }, size: { x: radius, y: radius, z: height * 0.5 }, reflectivity: 0.82 },
    ],
  };
}

function makeTreeObj(
  id: string,
  name: string,
  pos: Vec3,
  trunkR: number,
  height: number,
  canopyR: number,
  chunkKey?: string
): SceneObject {
  return {
    id,
    name,
    kind: 'tree',
    layer: 'vegetation',
    isDynamic: false,
    chunkKey,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: canopyR * 2, y: canopyR * 2, z: height },
    color: '#2B593F',
    reflectivity: 0.44,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [
      { kind: 'cylinder', offset: { x: 0, y: 0, z: height * 0.35 }, size: { x: trunkR, y: trunkR, z: height * 0.35 }, reflectivity: 0.48 },
      { kind: 'sphere', offset: { x: 0, y: 0, z: height * 0.72 }, size: { x: canopyR, y: canopyR, z: canopyR }, reflectivity: 0.36 },
    ],
  };
}

/** Deterministic integer hash for chunk (cx, cy) */
function hashChunkSeed(baseSeed: number, cx: number, cy: number): number {
  let h = (baseSeed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (cx + 100003), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (cy + 200003), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Spatial Chunk Streaming Manager.
 * Procedurally generates deterministic kilometer-scale world chunks around any query position
 * within configured world bounds [widthM x lengthM], with LRU cache for constant memory.
 */
export class WorldChunkManager {
  private cache = new Map<string, SceneObject[]>();
  private maxCachedChunks = 81;

  constructor(
    public preset: ScenePresetId,
    public seed: number,
    public dims: WorldDimensionsConfig
  ) {}

  reconfigure(preset: ScenePresetId, seed: number, dims: WorldDimensionsConfig): void {
    this.preset = preset;
    this.seed = seed;
    this.dims = { ...dims };
    this.cache.clear();
  }

  getChunkCoord(pos: Vec3): { cx: number; cy: number } {
    const cs = Math.max(60, this.dims.chunkSizeM);
    return {
      cx: Math.floor(pos.x / cs),
      cy: Math.floor(pos.y / cs),
    };
  }

  /**
   * Returns all static chunk objects within `radiusM` of `center`.
   * Used BOTH by physics raycasting (radius = maxRange + chunkSize) and 3D renderer!
   */
  getObjectsInRadius(center: Vec3, radiusM: number): { objects: SceneObject[]; activeChunkKeys: string[] } {
    // Each modeled site supplies its own mesh, including its floor.
    if (isModeledSite(this.preset)) return { objects: [], activeChunkKeys: [] };
    const cs = Math.max(60, this.dims.chunkSizeM);
    const halfW = this.dims.widthM * 0.5;
    const halfL = this.dims.lengthM * 0.5;
    const minCx = Math.floor((center.x - radiusM) / cs);
    const maxCx = Math.floor((center.x + radiusM) / cs);
    const minCy = Math.floor((center.y - radiusM) / cs);
    const maxCy = Math.floor((center.y + radiusM) / cs);

    const out: SceneObject[] = [];
    const activeKeys: string[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const chunkCenterX = (cx + 0.5) * cs;
        const chunkCenterY = (cy + 0.5) * cs;
        // Clamp to world metric bounds (highway/tunnel extend from -200 to widthM)
        if (this.preset === 'highway' || this.preset === 'tunnel') {
          if (chunkCenterX < -cs || chunkCenterX > this.dims.widthM + cs) continue;
          if (Math.abs(chunkCenterY) > Math.max(cs, halfL)) continue;
        } else {
          if (Math.abs(chunkCenterX) > halfW + cs || Math.abs(chunkCenterY) > halfL + cs) continue;
        }

        const key = `${this.preset}_${this.seed}_${cx}_${cy}`;
        activeKeys.push(key);
        let chunkObjs = this.cache.get(key);
        if (!chunkObjs) {
          chunkObjs = this.generateChunk(cx, cy, key);
          this.cache.set(key, chunkObjs);
          if (this.cache.size > this.maxCachedChunks) {
            const firstKey = this.cache.keys().next().value;
            if (firstKey) this.cache.delete(firstKey);
          }
        }
        for (let i = 0; i < chunkObjs.length; i++) {
          out.push(chunkObjs[i]);
        }
      }
    }

    return { objects: out, activeChunkKeys: activeKeys };
  }

  private generateChunk(cx: number, cy: number, key: string): SceneObject[] {
    const cs = Math.max(60, this.dims.chunkSizeM);
    const rng = new SeededRandom(hashChunkSeed(this.seed, cx, cy));
    const objs: SceneObject[] = [];
    const ox = cx * cs;
    const oy = cy * cs;
    const density = Math.max(0.4, Math.min(2.0, this.dims.densityScale));

    if (this.preset === 'large_city') {
      // Every 120m chunk has an orthogonal 16m wide urban avenue along x=ox and y=oy!
      // Curbs (real 0.28m high geometric curb colliders!) — leave overpass ramp corridor at x=180, y in [-58, +58] clear!
      const isOverpassNorthChunk = cx === 1 && cy === 0;
      const isOverpassSouthChunk = cx === 1 && cy === -1;
      if (!isOverpassNorthChunk) {
        objs.push(
          makeSimpleBoxObj(`${key}_curb_s`, '道路路缘石 S', 'barrier', { x: ox + cs * 0.5, y: oy + 8.6, z: 0 }, { x: cs - 20, y: 0.45, z: 0.28 }, 0, '#64748B', 0.65, key)
        );
      }
      if (!isOverpassSouthChunk) {
        objs.push(
          makeSimpleBoxObj(`${key}_curb_n`, '道路路缘石 N', 'barrier', { x: ox + cs * 0.5, y: oy + cs - 8.6, z: 0 }, { x: cs - 20, y: 0.45, z: 0.28 }, 0, '#64748B', 0.65, key)
        );
      }

      // Streetlights & broadleaf oak street trees along avenues (skip overpass ramp footprint x in [166, 194], y in [-58, 58])
      const inOverpassClearZone = (px: number, py: number) =>
        px >= 166 && px <= 194 && py >= -58 && py <= 58;
      const lampCount = Math.max(2, Math.round(4 * density));
      for (let i = 0; i < lampCount; i++) {
        const lx = ox + 18 + (i * (cs - 36)) / Math.max(1, lampCount - 1);
        if (!inOverpassClearZone(lx, oy + 9.4)) {
          const lamp = makePillarObj(`${key}_lamp_s_${i}`, `路灯杆 ${cx},${cy}-${i}`, { x: lx, y: oy + 9.4, z: 0 }, 0.18, 6.6, '#64748B', key);
          lamp.assetPreset = 'streetlight';
          objs.push(lamp);
        }
        if (i % 2 === 0 && !inOverpassClearZone(lx + 6, oy + 11.2)) {
          const stree = makeTreeObj(`${key}_stree_${i}`, `行道树 ${i}`, { x: lx + 6, y: oy + 11.2, z: 0 }, 0.24, 6.2, 2.2, key);
          stree.assetPreset = 'oak_tree';
          objs.push(stree);
        }
      }

      // 4 City Block Architectural Buildings per 120m×120m quadrant with distinct commercial / residential / civic presets
      const isCommercialCore = Math.abs(cx) <= 1 && Math.abs(cy) <= 1;
      const presets: AssetPresetId[] = isCommercialCore
        ? ['glass_skyscraper', 'office_tower', 'glass_skyscraper', 'residential_brick']
        : ['residential_brick', 'office_tower', 'industrial_hall', 'residential_brick'];
      const palette = isCommercialCore
        ? ['#33485E', '#8E99A6', '#2B4058', '#8B5A47']
        : ['#8B5A47', '#7F8B99', '#5B6878', '#7C5343'];
      const slots: [number, number][] = [
        [ox + 34, oy + 34],
        [ox + cs - 34, oy + 34],
        [ox + 34, oy + cs - 34],
        [ox + cs - 34, oy + cs - 34],
      ];
      slots.forEach(([bx, by], idx) => {
        if (rng.next() > 0.9 && !isCommercialCore) {
          objs.push(makeSimpleBoxObj(`${key}_park_wall_${idx}`, '城市广场矮墙', 'barrier', { x: bx, y: by - 14, z: 0 }, { x: 22, y: 0.5, z: 0.9 }, 0, '#64748B', 0.7, key));
          return;
        }
        const presetKind = presets[(idx + Math.abs(cx * 3 + cy)) % presets.length];
        const bw = rng.range(18, 28);
        const bd = rng.range(16, 26);
        // Keep overpass bridge ramp exits clear of encroaching facades
        if (
          Math.abs(bx - 180) < bw * 0.5 + 10 &&
          by + bd * 0.5 > -58 &&
          by - bd * 0.5 < 58
        ) {
          return;
        }
        const bh =
          presetKind === 'glass_skyscraper'
            ? rng.range(28, 48)
            : presetKind === 'office_tower'
            ? rng.range(16, 26)
            : rng.range(9, 17);
        objs.push(
          createDetailedBuilding(
            `${key}_bld_${idx}`,
            presetKind === 'glass_skyscraper'
              ? `玻璃幕墙大厦 G${cx}_${cy}_${idx}`
              : presetKind === 'office_tower'
              ? `商业办公楼 O${cx}_${cy}_${idx}`
              : `砖石住宅楼 R${cx}_${cy}_${idx}`,
            { x: bx, y: by, z: 0 },
            { x: bw, y: bd, z: bh },
            0,
            palette[(idx + Math.abs(cx + cy)) % palette.length],
            key,
            presetKind
          )
        );
      });

      // Synchronized Passable Overpass Bridge (drivable OVER via ramps AND UNDER along cross-road!) at chunk (1, 0)
      if (cx === 1 && cy === 0) {
        const bridgeMesh = buildOverpassBridgeTriMesh(5.4, 24, 28, 12);
        objs.push({
          id: `${key}_overpass_bridge`,
          name: '城市双层立交桥 (可上桥/可下穿)',
          kind: 'wall',
          layer: 'road_infra',
          isDynamic: false,
          chunkKey: key,
          assetPreset: 'overpass_bridge',
          triMeshData: bridgeMesh,
          position: { x: ox + 60, y: oy, z: 0 },
          rotationEuler: { x: 0, y: 0, z: Math.PI / 2 }, // spans Y with ramps along Y, cross-avenue passes cleanly underneath along X!
          dimensions: { x: 80, y: 12, z: 6.5 },
          color: '#6D7682',
          reflectivity: 0.76,
          motionPattern: 'static',
          velocity: { x: 0, y: 0, z: 0 },
          angularVelocity: { x: 0, y: 0, z: 0 },
          colliders: [
            { kind: 'obb', offset: { x: 0, y: 0, z: 3.25 }, size: { x: 40, y: 6, z: 3.25 }, reflectivity: 0.76 },
          ],
        });
      }

      // Synchronized Passable Hollow Urban Underpass Tunnel at chunk (0, 2) along north avenue
      if (cx === 0 && cy === 2) {
        const tunMesh = buildHollowTunnelTriMesh(48, 7.2, 5.4);
        objs.push({
          id: `${key}_urban_tunnel`,
          name: '城市下穿中空隧道 (带衬砌加强肋)',
          kind: 'wall',
          layer: 'road_infra',
          isDynamic: false,
          chunkKey: key,
          assetPreset: 'hollow_tunnel',
          triMeshData: tunMesh,
          position: { x: ox + 60, y: oy, z: 0 },
          rotationEuler: { x: 0, y: 0, z: 0 },
          dimensions: { x: 48, y: 16, z: 6.2 },
          color: '#525D6B',
          reflectivity: 0.7,
          motionPattern: 'static',
          velocity: { x: 0, y: 0, z: 0 },
          angularVelocity: { x: 0, y: 0, z: 0 },
          colliders: [
            { kind: 'obb', offset: { x: 0, y: 0, z: 3.1 }, size: { x: 24, y: 8, z: 3.1 }, reflectivity: 0.7 },
          ],
        });
      }

      // Synchronized Enterable Open-Bay Parking Pavilion at chunk (0, 1) so vehicles & UAVs can enter/exit indoors!
      if (cx === 0 && cy === 1) {
        const garageMesh = buildEnterableGarageTriMesh(28, 18, 5.6);
        objs.push({
          id: `${key}_enterable_garage`,
          name: '开放式可进入停车楼 (室内外过渡区)',
          kind: 'wall',
          layer: 'architecture',
          isDynamic: false,
          chunkKey: key,
          assetPreset: 'enterable_garage',
          triMeshData: garageMesh,
          position: { x: ox + 60, y: oy, z: 0 },
          rotationEuler: { x: 0, y: 0, z: 0 },
          dimensions: { x: 28, y: 18, z: 6.4 },
          color: '#64748B',
          reflectivity: 0.74,
          motionPattern: 'static',
          velocity: { x: 0, y: 0, z: 0 },
          angularVelocity: { x: 0, y: 0, z: 0 },
          colliders: [
            { kind: 'obb', offset: { x: 0, y: 0, z: 3.2 }, size: { x: 14, y: 9, z: 3.2 }, reflectivity: 0.74 },
          ],
        });
      }
      return objs;
    }

    if (this.preset === 'mountain_terrain') {
      // Winding mountain pass road along y = 32 * sin(x / 170)
      const amp = this.dims.terrainAmplitudeM;
      // Roadside concrete safety barriers along the curve inside this chunk if road passes through
      const midX = ox + cs * 0.5;
      const roadYMid = 32 * Math.sin(midX / 170);
      if (roadYMid >= oy - 30 && roadYMid <= oy + cs + 30) {
        const segs = 5;
        for (let s = 0; s < segs; s++) {
          const sx = ox + (s + 0.5) * (cs / segs);
          const sy = 32 * Math.sin(sx / 170);
          const slopeYaw = Math.atan2((32 / 170) * Math.cos(sx / 170), 1);
          const nx = -Math.sin(slopeYaw);
          const ny = Math.cos(slopeYaw);
          for (const side of [-7.2, 7.2]) {
            const gx = sx + nx * side;
            const gy = sy + ny * side;
            const gz = evaluateTerrainHeight('mountain_terrain', gx, gy, amp);
            objs.push(
              makeSimpleBoxObj(
                `${key}_mguard_${s}_${side > 0 ? 'l' : 'r'}`,
                '盘山路护栏',
                'barrier',
                { x: gx, y: gy, z: gz },
                { x: cs / segs - 1.5, y: 0.45, z: 1.05 },
                slopeYaw,
                '#64748B',
                0.82,
                key
              )
            );
          }
        }
      }

      // Rocks & alpine pine trees placed flush on terrain heightfield (keeping road clear!)
      const count = Math.round(14 * density);
      for (let i = 0; i < count; i++) {
        const px = ox + rng.range(6, cs - 6);
        const py = oy + rng.range(6, cs - 6);
        const roadY = 32 * Math.sin(px / 170);
        if (Math.abs(py - roadY) < 11.5) continue;
        const pz = evaluateTerrainHeight('mountain_terrain', px, py, amp);
        if (i % 3 === 0) {
          const rw = rng.range(2.4, 6.0);
          const rd = rng.range(2.0, 5.2);
          const rh = rng.range(1.6, 4.5);
          objs.push(
            makeSimpleBoxObj(`${key}_rock_${i}`, `山体岩块 ${i}`, 'rock', { x: px, y: py, z: pz - 0.3 }, { x: rw, y: rd, z: rh }, rng.range(0, Math.PI), '#4B5563', 0.58, key)
          );
        } else {
          objs.push(
            makeTreeObj(`${key}_pine_${i}`, `山地针叶树 ${i}`, { x: px, y: py, z: pz }, rng.range(0.25, 0.48), rng.range(6.5, 13.5), rng.range(1.9, 3.2), key)
          );
        }
      }
      return objs;
    }

    if (this.preset === 'highway') {
      // Continuous multi-lane expressway along Y=0 with bridges, gantries, guardrails & exit ramp
      if (cy !== 0 && cy !== -1) return objs;
      if (cy === 0) {
        const cxMid = ox + cs * 0.5;
        // Left, right, and center median W-beam guardrails
        objs.push(
          makeSimpleBoxObj(`${key}_gr_l`, '高速左护栏', 'barrier', { x: cxMid, y: 11.5, z: 0 }, { x: cs, y: 0.45, z: 1.15 }, 0, '#64748B', 0.85, key),
          makeSimpleBoxObj(`${key}_gr_r`, '高速右护栏', 'barrier', { x: cxMid, y: -11.5, z: 0 }, { x: cs, y: 0.45, z: 1.15 }, 0, '#64748B', 0.85, key),
          makeSimpleBoxObj(`${key}_gr_m`, '中央分隔栏', 'barrier', { x: cxMid, y: 0.2, z: 0 }, { x: cs, y: 0.55, z: 0.95 }, 0, '#475569', 0.8, key)
        );
        // Overhead traffic sign gantry every chunk
        const gx = ox + 45;
        objs.push(
          makePillarObj(`${key}_gan_l`, '龙门架左柱', { x: gx, y: 12.6, z: 0 }, 0.42, 7.6, '#64748B', key),
          makePillarObj(`${key}_gan_r`, '龙门架右柱', { x: gx, y: -12.6, z: 0 }, 0.42, 7.6, '#64748B', key),
          makeSimpleBoxObj(`${key}_gan_b`, '交通标志龙门梁', 'sign_gantry', { x: gx, y: 0, z: 6.4 }, { x: 0.9, y: 26.0, z: 1.4 }, 0, '#1E3A5F', 0.92, key)
        );
        // Highway overpass bridge every 3 chunks
        if (Math.abs(cx) % 3 === 1) {
          const bx = ox + 110;
          objs.push(
            makeSimpleBoxObj(`${key}_br_deck`, '跨线桥梁', 'wall', { x: bx, y: 0, z: 7.2 }, { x: 9.0, y: 38.0, z: 1.3 }, 0, '#334155', 0.74, key),
            makePillarObj(`${key}_br_p1`, '桥墩左', { x: bx, y: 14.5, z: 0 }, 1.0, 7.3, '#475569', key),
            makePillarObj(`${key}_br_p2`, '桥墩右', { x: bx, y: -14.5, z: 0 }, 1.0, 7.3, '#475569', key)
          );
        }
        // Roadside noise barrier / service building
        if (cx % 2 === 0) {
          objs.push(
            createDetailedBuilding(`${key}_svc`, `高速路侧站房 ${cx}`, { x: ox + 90, y: -28, z: 0 }, { x: 18, y: 12, z: 7.5 }, 0, '#2C3748', key)
          );
        }
      }
      return objs;
    }

    if (this.preset === 'tunnel') {
      if (cy !== 0 && cy !== -1) return objs;
      if (cy === 0) {
        // Segmented continuous tunnel following mild curve + slope
        const segs = 4;
        const segLen = cs / segs;
        for (let s = 0; s < segs; s++) {
          const sx = ox + (s + 0.5) * segLen;
          // Mild S-curve & grade matching default waypoints
          const cyOff = sx > 180 ? 8.0 * Math.sin((sx - 180) / 190) : 0;
          const czOff = sx > 180 ? 4.5 * Math.max(0, Math.sin((sx - 180) / 220)) : 0;
          const yaw = sx > 180 ? Math.atan2((8.0 / 190) * Math.cos((sx - 180) / 190), 1) : 0;
          const nx = -Math.sin(yaw);
          const ny = Math.cos(yaw);
          const halfW = s === 2 && cx % 2 === 1 ? 7.6 : 5.6; // Emergency bay / bifurcation widening!

          objs.push(
            makeSimpleBoxObj(`${key}_twl_${s}`, '隧道左衬砌墙', 'wall', { x: sx + nx * halfW, y: cyOff + ny * halfW, z: czOff }, { x: segLen + 0.6, y: 0.65, z: 5.2 }, yaw, '#273244', 0.68, key),
            makeSimpleBoxObj(`${key}_twr_${s}`, '隧道右衬砌墙', 'wall', { x: sx - nx * halfW, y: cyOff - ny * halfW, z: czOff }, { x: segLen + 0.6, y: 0.65, z: 5.2 }, yaw, '#273244', 0.68, key),
            makeSimpleBoxObj(`${key}_tceil_${s}`, '隧道拱顶衬砌', 'wall', { x: sx, y: cyOff, z: czOff + 5.2 }, { x: segLen + 0.6, y: halfW * 2 + 1.2, z: 0.55 }, yaw, '#1B2434', 0.62, key)
          );

          // Periodic structural ribs every 25m
          if (s % 2 === 0) {
            objs.push(
              makePillarObj(`${key}_rib_l_${s}`, '隧道加强肋 L', { x: sx + nx * (halfW - 0.5), y: cyOff + ny * (halfW - 0.5), z: czOff }, 0.32, 5.2, '#475569', key),
              makePillarObj(`${key}_rib_r_${s}`, '隧道加强肋 R', { x: sx - nx * (halfW - 0.5), y: cyOff - ny * (halfW - 0.5), z: czOff }, 0.32, 5.2, '#475569', key)
            );
          }
        }
      }
      return objs;
    }

    if (this.preset === 'industrial_port') {
      // Port container stacks, large warehouse/factory halls, overhead pipe racks & crane legs
      const isRoadCorridor = Math.abs(oy) < 18 || Math.abs(ox) < 18;
      if (!isRoadCorridor || cx !== 0 || cy !== 0) {
        // Large factory warehouse
        objs.push(
          createDetailedBuilding(
            `${key}_wh`,
            `工业厂房 W${cx}_${cy}`,
            { x: ox + 38, y: oy + 42, z: 0 },
            { x: 34, y: 20, z: 11.5 },
            0,
            '#334155',
            key
          )
        );
      }
      // Stacked ISO 40ft Shipping Containers (12.2m x 2.44m x 2.59m real metric sizes!)
      const containerColors = ['#B45309', '#1D4ED8', '#0F766E', '#991B1B', '#475569'];
      for (let row = 0; row < 3; row++) {
        const stacks = 1 + (Math.abs(cx + cy + row) % 3);
        for (let lv = 0; lv < stacks; lv++) {
          objs.push(
            makeSimpleBoxObj(
              `${key}_cnt_${row}_${lv}`,
              `40ft 集装箱 ${row}-${lv}`,
              'container',
              { x: ox + 84, y: oy + 26 + row * 12, z: lv * 2.62 },
              { x: 12.2, y: 2.44, z: 2.59 },
              0,
              containerColors[(row + lv + Math.abs(cx)) % containerColors.length],
              0.86,
              key
            )
          );
        }
      }
      // Overhead industrial pipe rack spanning road
      objs.push(
        makePillarObj(`${key}_pipe_p1`, '管廊支架 L', { x: ox + 60, y: oy + 12, z: 0 }, 0.45, 7.0, '#64748B', key),
        makePillarObj(`${key}_pipe_p2`, '管廊支架 R', { x: ox + 60, y: oy - 12, z: 0 }, 0.45, 7.0, '#64748B', key),
        makeSimpleBoxObj(`${key}_pipe_beam`, '架空管线廊道', 'sign_gantry', { x: ox + 60, y: oy, z: 6.2 }, { x: 2.2, y: 25.0, z: 1.1 }, 0, '#475569', 0.88, key)
      );
      return objs;
    }

    if (this.preset === 'forest') {
      const amp = this.dims.terrainAmplitudeM;
      const treeCount = Math.round(24 * density);
      for (let i = 0; i < treeCount; i++) {
        const px = ox + rng.range(4, cs - 4);
        const py = oy + rng.range(4, cs - 4);
        // Keep central loop trail corridor open around radius ~52m from (10,15)
        const dCenter = Math.hypot(px - 10, py - 15);
        if (Math.abs(dCenter - 52) < 9.5) continue;
        const pz = evaluateTerrainHeight('forest', px, py, amp);
        if (i % 6 === 0) {
          objs.push(
            makeSimpleBoxObj(`${key}_boulder_${i}`, `林间岩块 ${i}`, 'rock', { x: px, y: py, z: pz - 0.2 }, { x: rng.range(1.8, 3.6), y: rng.range(1.6, 3.0), z: rng.range(1.2, 2.4) }, rng.range(0, 3), '#4B5563', 0.55, key)
          );
        } else {
          objs.push(
            makeTreeObj(`${key}_tree_${i}`, `林木 ${i}`, { x: px, y: py, z: pz }, rng.range(0.22, 0.52), rng.range(6.0, 14.0), rng.range(1.8, 3.6), key)
          );
        }
      }
      return objs;
    }

    if (this.preset === 'airport_open') {
      // Runway along Y=0 (clear 60m wide!), sparse runway edge markers & distant hangars/control tower
      if (cy === 0) {
        for (let i = 0; i < 4; i++) {
          const mx = ox + i * (cs / 4) + 15;
          objs.push(
            makePillarObj(`${key}_rwy_l_${i}`, '跑道边灯柱 L', { x: mx, y: 24, z: 0 }, 0.2, 0.9, '#F59E0B', key),
            makePillarObj(`${key}_rwy_r_${i}`, '跑道边灯柱 R', { x: mx, y: -24, z: 0 }, 0.2, 0.9, '#F59E0B', key)
          );
        }
      }
      if (cy === 1 && cx === 0) {
        // Terminal & Hangar + ATC Tower on north apron
        objs.push(
          createDetailedBuilding(`${key}_hangar`, '大型机库 H1', { x: ox + 75, y: oy + 32, z: 0 }, { x: 46, y: 28, z: 14 }, 0, '#334155', key),
          createDetailedBuilding(`${key}_atc`, '机场塔台 ATC', { x: ox + 22, y: oy + 24, z: 0 }, { x: 9, y: 9, z: 32 }, 0, '#475569', key)
        );
      }
      return objs;
    }

    if (this.preset === 'underground_indoor') {
      // Only build indoor garage + attached narrow long corridor wing in central chunks
      if (cx === 0 && cy === 0) {
        // Main underground parking hall (76m x 56m) + structural column grid + low slab ceiling
        objs.push(
          makeSimpleBoxObj(`${key}_wn`, '北侧承重墙', 'wall', { x: 0, y: 28, z: 0 }, { x: 76, y: 0.8, z: 4.2 }, 0, '#2B3648', 0.72, key),
          makeSimpleBoxObj(`${key}_ws`, '南侧承重墙', 'wall', { x: 0, y: -28, z: 0 }, { x: 76, y: 0.8, z: 4.2 }, 0, '#2B3648', 0.72, key),
          makeSimpleBoxObj(`${key}_ww`, '西侧承重墙', 'wall', { x: -38, y: 0, z: 0 }, { x: 0.8, y: 56, z: 4.2 }, 0, '#2B3648', 0.72, key),
          makeSimpleBoxObj(`${key}_we_n`, '东侧墙 N', 'wall', { x: 38, y: 17, z: 0 }, { x: 0.8, y: 22, z: 4.2 }, 0, '#2B3648', 0.72, key),
          makeSimpleBoxObj(`${key}_we_s`, '东侧墙 S', 'wall', { x: 38, y: -17, z: 0 }, { x: 0.8, y: 22, z: 4.2 }, 0, '#2B3648', 0.72, key),
          makeSimpleBoxObj(`${key}_ceil`, '地库混凝土顶板', 'wall', { x: 0, y: 0, z: 4.1 }, { x: 76, y: 56, z: 0.35 }, 0, '#1B2434', 0.62, key)
        );
        const pxs = [-20, -8, 4, 16];
        const pys = [-10, 0, 10];
        pxs.forEach((px, xi) => {
          pys.forEach((py, yi) => {
            objs.push(makePillarObj(`${key}_pil_${xi}_${yi}`, `承重柱 P${xi}${yi}`, { x: px, y: py, z: 0 }, 0.55, 4.1, '#475569', key));
          });
        });
        // East connected long indoor corridor wing (x = 38 to 148)
        objs.push(
          makeSimpleBoxObj(`${key}_cor_l`, '走廊左墙', 'wall', { x: 93, y: 4.5, z: 0 }, { x: 110, y: 0.5, z: 4.0 }, 0, '#2E3B50', 0.72, key),
          makeSimpleBoxObj(`${key}_cor_r`, '走廊右墙', 'wall', { x: 93, y: -4.5, z: 0 }, { x: 110, y: 0.5, z: 4.0 }, 0, '#2E3B50', 0.72, key),
          makeSimpleBoxObj(`${key}_cor_c`, '走廊顶板', 'wall', { x: 93, y: 0, z: 3.9 }, { x: 110, y: 9.5, z: 0.3 }, 0, '#1E293B', 0.65, key)
        );
      }
      return objs;
    }

    if (this.preset === 'uav_airspace') {
      const amp = this.dims.terrainAmplitudeM;
      // High-rise towers + power transmission towers + overhead catenary wires (approximated by narrow OBBs)
      const b1x = ox + 36;
      const b1y = oy + 42;
      const b1z = evaluateTerrainHeight('uav_airspace', b1x, b1y, amp);
      objs.push(
        createDetailedBuilding(`${key}_hr1`, `高层塔楼 T${cx}_${cy}`, { x: b1x, y: b1y, z: b1z }, { x: 18, y: 18, z: rng.range(26, 52) }, 0, '#2C3A50', key)
      );

      // Power transmission pylon + overhead power cable corridor along y = oy + 105
      const px = ox + 82;
      const py = oy + 105;
      const pz = evaluateTerrainHeight('uav_airspace', px, py, amp);
      objs.push(
        makePillarObj(`${key}_pylon`, `高压铁塔 ${cx}_${cy}`, { x: px, y: py, z: pz }, 0.85, 28, '#64748B', key),
        makeSimpleBoxObj(`${key}_crossarm`, '铁塔横担', 'tower', { x: px, y: py, z: pz + 24 }, { x: 1.2, y: 12.0, z: 0.8 }, 0, '#94A3B8', 0.85, key),
        makeSimpleBoxObj(`${key}_wire1`, '架空输电线 A', 'barrier', { x: ox + cs * 0.5, y: py + 4.5, z: pz + 23.5 }, { x: cs, y: 0.25, z: 0.25 }, 0, '#CBD5E1', 0.75, key),
        makeSimpleBoxObj(`${key}_wire2`, '架空输电线 B', 'barrier', { x: ox + cs * 0.5, y: py - 4.5, z: pz + 23.5 }, { x: cs, y: 0.25, z: 0.25 }, 0, '#CBD5E1', 0.75, key)
      );
      return objs;
    }

    return objs;
  }
}

/**
 * Lightweight AABB-BVH for fast O(log N) ray-object broadphase culling over hundreds/thousands of colliders.
 * Used by the physical FMCW LiDAR raycasting engine across full detection range (never affected by render LOD).
 */
export interface BvhItem<T> {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  cx: number;
  cy: number;
  cz: number;
  payload: T;
}

interface BvhNode<T> {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  left?: BvhNode<T>;
  right?: BvhNode<T>;
  items?: BvhItem<T>[];
}

export class SpatialRayBVH<T> {
  private root: BvhNode<T> | null = null;

  constructor(items: BvhItem<T>[]) {
    if (items.length > 0) {
      this.root = this.buildNode(items, 0);
    }
  }

  private buildNode(items: BvhItem<T>[], depth: number): BvhNode<T> {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.minX < minX) minX = it.minX;
      if (it.minY < minY) minY = it.minY;
      if (it.minZ < minZ) minZ = it.minZ;
      if (it.maxX > maxX) maxX = it.maxX;
      if (it.maxY > maxY) maxY = it.maxY;
      if (it.maxZ > maxZ) maxZ = it.maxZ;
    }

    if (items.length <= 4 || depth >= 14) {
      return { minX, minY, minZ, maxX, maxY, maxZ, items };
    }

    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;
    const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    const sorted = items.slice().sort((a, b) =>
      axis === 0 ? a.cx - b.cx : axis === 1 ? a.cy - b.cy : a.cz - b.cz
    );
    const mid = sorted.length >> 1;
    return {
      minX, minY, minZ, maxX, maxY, maxZ,
      left: this.buildNode(sorted.slice(0, mid), depth + 1),
      right: this.buildNode(sorted.slice(mid), depth + 1),
    };
  }

  /** Traverse BVH and invoke callback for every payload whose AABB is intersected by the ray */
  traverseRay(
    ox: number,
    oy: number,
    oz: number,
    invDx: number,
    invDy: number,
    invDz: number,
    maxT: number,
    visit: (payload: T) => number // returns updated bestT
  ): number {
    if (!this.root) return maxT;
    let bestT = maxT;
    const stack: BvhNode<T>[] = [this.root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      // Fast slab AABB intersection
      const tx1 = (node.minX - ox) * invDx;
      const tx2 = (node.maxX - ox) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (node.minY - oy) * invDy;
      const ty2 = (node.maxY - oy) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (node.minZ - oz) * invDz;
      const tz2 = (node.maxZ - oz) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax < 0 || tmin > tmax || tmin > bestT) continue;

      if (node.items) {
        for (let i = 0; i < node.items.length; i++) {
          bestT = visit(node.items[i].payload);
        }
      } else {
        if (node.left) stack.push(node.left);
        if (node.right) stack.push(node.right);
      }
    }
    return bestT;
  }
}

/** Helper to compute world AABB of an object's colliders or TriMeshData for BVH indexing */
export function computeObjectWorldAabb(
  pos: Vec3,
  quat: { x: number; y: number; z: number; w: number },
  colliders: ColliderPrimitive[],
  triMeshData?: TriMeshData,
  meshBvh?: CachedMeshBvhEntry | null
): { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  if (triMeshData && triMeshData.vertices.length >= 9) {
    let lMinX = Infinity, lMinY = Infinity, lMinZ = Infinity;
    let lMaxX = -Infinity, lMaxY = -Infinity, lMaxZ = -Infinity;
    const v = triMeshData.vertices;
    // Reuse the exact local bounds only for the immutable vertex buffer
    // actually registered with the BLAS. Never infer identity from a name.
    if (meshBvh && meshBvh.geometry.attributes.position.array === v) {
      ({ x: lMinX, y: lMinY, z: lMinZ } = meshBvh.boundsMin);
      ({ x: lMaxX, y: lMaxY, z: lMaxZ } = meshBvh.boundsMax);
    } else {
      for (let i = 0; i < v.length; i += 3) {
        if (v[i] < lMinX) lMinX = v[i];
        if (v[i + 1] < lMinY) lMinY = v[i + 1];
        if (v[i + 2] < lMinZ) lMinZ = v[i + 2];
        if (v[i] > lMaxX) lMaxX = v[i];
        if (v[i + 1] > lMaxY) lMaxY = v[i + 1];
        if (v[i + 2] > lMaxZ) lMaxZ = v[i + 2];
      }
    }
    const corners: Vec3[] = [
      { x: lMinX, y: lMinY, z: lMinZ },
      { x: lMaxX, y: lMinY, z: lMinZ },
      { x: lMinX, y: lMaxY, z: lMinZ },
      { x: lMaxX, y: lMaxY, z: lMinZ },
      { x: lMinX, y: lMinY, z: lMaxZ },
      { x: lMaxX, y: lMinY, z: lMaxZ },
      { x: lMinX, y: lMaxY, z: lMaxZ },
      { x: lMaxX, y: lMaxY, z: lMaxZ },
    ];
    for (const c of corners) {
      const r = quatRotateVec(quat, c);
      const wx = pos.x + r.x;
      const wy = pos.y + r.y;
      const wz = pos.z + r.z;
      if (wx < minX) minX = wx;
      if (wy < minY) minY = wy;
      if (wz < minZ) minZ = wz;
      if (wx > maxX) maxX = wx;
      if (wy > maxY) maxY = wy;
      if (wz > maxZ) maxZ = wz;
    }
    return { minX: minX - 0.1, minY: minY - 0.1, minZ: minZ - 0.1, maxX: maxX + 0.1, maxY: maxY + 0.1, maxZ: maxZ + 0.1 };
  }

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const centerOff = quatRotateVec(quat, c.offset);
    const cx = pos.x + centerOff.x;
    const cy = pos.y + centerOff.y;
    const cz = pos.z + centerOff.z;
    const r = Math.hypot(c.size.x, c.size.y, c.size.z) + 0.15;
    if (cx - r < minX) minX = cx - r;
    if (cy - r < minY) minY = cy - r;
    if (cz - r < minZ) minZ = cz - r;
    if (cx + r > maxX) maxX = cx + r;
    if (cy + r > maxY) maxY = cy + r;
    if (cz + r > maxZ) maxZ = cz + r;
  }
  if (!Number.isFinite(minX)) {
    return { minX: pos.x - 1, minY: pos.y - 1, minZ: pos.z - 1, maxX: pos.x + 1, maxY: pos.y + 1, maxZ: pos.z + 1 };
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function siteSpawns(id: keyof typeof AISLE_SITES): SpawnPointPreset[] {
  const x = AISLE_SITES[id].halfRoute;
  const extra: SpawnPointPreset[] = isXLSite(id) ? [
    { id: id + '_middle', labelEn: 'Midpoint · eastbound', labelZh: '中段 · 向东', position: {x:0,y:0,z:.86}, yawRad: 0 },
    { id: id + '_north', labelEn: 'North road · westbound', labelZh: '北侧返程 · 向西', position: {x:x-25,y:XL_SITES[id].returnY,z:.86}, yawRad: Math.PI },
  ] : [];
  return [
    { id: id + '_west', labelEn: 'West end · eastbound', labelZh: '西端 · 向东', position: { x: -x, y: 0, z: 0.86 }, yawRad: 0 },
    { id: id + '_east', labelEn: 'East end · westbound', labelZh: '东端 · 向西', position: { x, y: 0, z: 0.86 }, yawRad: Math.PI },
    ...extra,
  ];
}

function hillSpawns(id: HillId): SpawnPointPreset[] {
  const path = hillRoute(id);
  const crest = path.reduce((a,b) => a.z>b.z ? a : b);
  const descent = path.reduce((a,b) => a.grade<b.grade ? a : b);
  const valley = path.reduce((a,b) => a.z<b.z ? a : b);
  return [path[0], crest, descent, valley].map(({x,y,z,tx,ty},i)=>({
    id:id+'_'+i, position:{x,y,z:z+.86}, yawRad:Math.atan2(ty,tx),
    labelZh:['发卡弯入口','山脊最高点','连续下坡','谷底爬坡'][i],
    labelEn:['Hairpin approach','Summit','Steep descent','Valley floor'][i],
  }));
}

/** Curated spawn points across presets for instant open-world driving & UAV flight */
export const SPAWN_POINTS_BY_PRESET: Partial<Record<ScenePresetId, SpawnPointPreset[]>> = {
  bistro_exterior: [
    { id: 'bistro_entry', labelEn: 'Bistro entry', labelZh: 'Bistro 街口', position: { x: 20.7, y: -32.9, z: 0.86 }, yawRad: 2.725, recommendedCarrier: 'vehicle' },
    { id: 'bistro_return', labelEn: 'Return street', labelZh: '街区返程', position: { x: 3.7, y: 26.3, z: 0.86 }, yawRad: -1.808, recommendedCarrier: 'vehicle' },
  ],
  alpine_pass: hillSpawns('alpine_pass'),
  ridge_loop: hillSpawns('ridge_loop'),
  garage_p02: siteSpawns('garage_p02'),
  warehouse_w01: siteSpawns('warehouse_w01'),
  freight_c03: siteSpawns('freight_c03'),
  gallery_t04: siteSpawns('gallery_t04'),
  urbanTraffic: siteSpawns('urbanTraffic'),
  urban_xl: siteSpawns('urban_xl'),
  garage_xl: siteSpawns('garage_xl'),
  warehouse_xl: siteSpawns('warehouse_xl'),
  port_xl: siteSpawns('port_xl'),
  tunnel_xl: siteSpawns('tunnel_xl'),
  large_city: [
    { id: 'city_center', labelEn: 'Downtown Avenue', labelZh: '城市中心大道', position: { x: 0, y: -4.0, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
    { id: 'overpass_approach', labelEn: 'Overpass Bridge Ramp', labelZh: '立交桥上桥匝道', position: { x: 180, y: -48, z: 0.86 }, yawRad: Math.PI / 2, recommendedCarrier: 'vehicle' },
    { id: 'bridge_underpass', labelEn: 'Overpass Underpass Lane', labelZh: '立交桥下穿通道', position: { x: 146, y: 0, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
    { id: 'enterable_garage', labelEn: 'Parking Pavilion Entrance', labelZh: '可进入停车楼入口', position: { x: 34, y: 120, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
    { id: 'hollow_tunnel', labelEn: 'Urban Tunnel Portal', labelZh: '中空隧道入口', position: { x: 24, y: 240, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
    { id: 'city_uav_pad', labelEn: 'Aerial UAV Launch (22m)', labelZh: '城市高空无人机起飞点', position: { x: 12, y: -12, z: 22.0 }, yawRad: 0.4, recommendedCarrier: 'uav' },
  ],
  mountain_terrain: [
    { id: 'mtn_base', labelEn: 'Mountain Pass Start', labelZh: '盘山公路起点', position: { x: 0, y: 0, z: 1.0 }, yawRad: 0.18, recommendedCarrier: 'vehicle' },
    { id: 'mtn_ridge_uav', labelEn: 'Ridge UAV Overlook', labelZh: '山脊无人机视角', position: { x: 140, y: 35, z: 26.0 }, yawRad: -0.2, recommendedCarrier: 'uav' },
  ],
  highway: [
    { id: 'hw_start', labelEn: 'Expressway Main Lane', labelZh: '高速公路主车道', position: { x: 0, y: -4.0, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
  ],
  tunnel: [
    { id: 'tun_portal', labelEn: 'Tunnel Entry Portal', labelZh: '长隧道入口', position: { x: 0, y: -2.0, z: 0.86 }, yawRad: 0, recommendedCarrier: 'vehicle' },
  ],
  uav_airspace: [
    { id: 'uav_low', labelEn: 'Urban Canyon Hover (14m)', labelZh: '楼间低空悬停 (14m)', position: { x: 0, y: -20, z: 14.0 }, yawRad: 0, recommendedCarrier: 'uav' },
    { id: 'uav_high', labelEn: 'High Altitude Survey (32m)', labelZh: '高空测绘巡航 (32m)', position: { x: 40, y: 30, z: 32.0 }, yawRad: 0.5, recommendedCarrier: 'uav' },
  ],
};

/**
 * Parse OpenStreetMap GeoJSON (FeatureCollection of Polygon building footprints)
 * into local metric ENU SceneObjects (origin at first vertex lon/lat) usable by
 * Three.js rendering, Rapier3D physics, and three-mesh-bvh LiDAR raycasting.
 */
export function importOsmGeoJsonToObjects(geoJsonText: string, maxBuildings = 150): { objects: SceneObject[]; warning?: string } {
  const parsed = JSON.parse(geoJsonText);
  const features = Array.isArray(parsed?.features) ? parsed.features : [];
  if (features.length === 0) {
    return { objects: [], warning: 'GeoJSON contains no features.' };
  }

  let refLon: number | null = null;
  let refLat: number | null = null;
  const objects: SceneObject[] = [];
  const metersPerDegLat = 111320;

  for (let i = 0; i < features.length && objects.length < maxBuildings; i++) {
    const f = features[i];
    const geom = f?.geometry;
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) continue;
    const ring: number[][] = geom.type === 'Polygon' ? geom.coordinates?.[0] : geom.coordinates?.[0]?.[0];
    if (!Array.isArray(ring) || ring.length < 3) continue;

    if (refLon === null || refLat === null) {
      refLon = Number(ring[0][0]);
      refLat = Number(ring[0][1]);
    }
    const metersPerDegLon = metersPerDegLat * Math.cos((refLat * Math.PI) / 180);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pt of ring) {
      const mx = (Number(pt[0]) - refLon) * metersPerDegLon;
      const my = (Number(pt[1]) - refLat) * metersPerDegLat;
      if (mx < minX) minX = mx;
      if (mx > maxX) maxX = mx;
      if (my < minY) minY = my;
      if (my > maxY) maxY = my;
    }
    const dx = Math.max(3, Math.min(120, maxX - minX));
    const dy = Math.max(3, Math.min(120, maxY - minY));
    const props = f.properties ?? {};
    const levels = Number(props['building:levels'] ?? props.levels ?? 0);
    const heightM = Number(props.height) || (levels > 0 ? levels * 3.4 : 14);
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const name = String(props.name ?? `OSM Building #${objects.length + 1}`);
    objects.push(
      createDetailedBuilding(
        `osm_bld_${objects.length + 1}`,
        name,
        { x: cx, y: cy, z: 0 },
        { x: dx, y: dy, z: Math.max(4, Math.min(120, heightM)) },
        0,
        heightM > 24 ? '#33485E' : '#8B5A47'
      )
    );
  }

  return { objects };
}
