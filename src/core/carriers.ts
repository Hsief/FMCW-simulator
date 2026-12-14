import { isHillSite } from './hillSites';
import { isIndoorSite, isPackagedSite } from './modeledSites';
import { WORLD_PRESET_META } from './world';
import type { CarrierType, EgoMotionConfig, ScenePresetId, Vec3 } from './types';

interface Carrier {
  nameZh: string;
  nameEn: string;
  model: string;
  defaultHeightM: number;  // Optical centre above a level floor, not the body origin.
  defaultSpeed: number;
  leverArm: Vec3;           // Body_B to LiDAR_L in the Z-up GLB and path controller.
  half: Vec3;               // Rapier proxy, centred at its COM, including border.
  mass: number;
  chase: [number, number, number];  // distance behind, eye lift, look-ahead
}

const quadruped: Carrier = {
  nameZh: '四足机器人', nameEn: 'Quadruped', model: 'quadruped',
  defaultHeightM: .8, defaultSpeed: 1.8, leverArm: { x: .3, y: 0, z: .8 },
  half: { x: .53, y: .315, z: .43 }, mass: 36, chase: [3.2, .8, 1.3],
};

export const CARRIER_PRESETS: Record<CarrierType, Carrier> = {
  vehicle: {
    nameZh: '测绘车', nameEn: 'Mapping car', model: 'wagon',
    defaultHeightM: 1.8, defaultSpeed: 10.5, leverArm: { x: .45, y: 0, z: 1.8 },
    half: { x: 2.2, y: .95, z: .62 }, mass: 1650, chase: [6.25, 1.55, 1],
  },
  uav: {
    nameZh: '六旋翼无人机', nameEn: 'Hexacopter', model: 'hex',
    defaultHeightM: 14, defaultSpeed: 9.5, leverArm: { x: .08, y: 0, z: -.22 },
    half: { x: .74, y: .77, z: .372 }, mass: 4.5, chase: [3.7, 1.4, 3],
  },
  mobile_robot: {
    nameZh: '移动机器人', nameEn: 'Mobile rover', model: 'rover',
    defaultHeightM: .95, defaultSpeed: 2.8, leverArm: { x: .18, y: 0, z: .95 },
    half: { x: .6, y: .47, z: .51 }, mass: 65, chase: [3.35, .9, 1.3],
  },
  handheld: {
    nameZh: '手持扫描仪', nameEn: 'Handheld', model: 'scanner',
    defaultHeightM: 1.45, defaultSpeed: 1.4, leverArm: { x: .12, y: .05, z: .25 },
    half: { x: .22, y: .24, z: .84 }, mass: 70, chase: [1.13, .25, .85],
  },
  quadruped,
  backpack: {
    nameZh: '测绘背包', nameEn: 'Backpack', model: 'pack',
    defaultHeightM: 1.72, defaultSpeed: 1.4, leverArm: { x: -.07, y: 0, z: .52 },
    half: { x: .32, y: .25, z: .88 }, mass: 78, chase: [1.95, .35, 1.2],
  },
  custom: { ...quadruped, nameZh: '自定义 · 四足底盘', nameEn: 'Custom · quadruped' },
};
export const CARRIER_TYPES = Object.keys(CARRIER_PRESETS) as CarrierType[];

// Indoor take-off points leave room for suspended ducts and rails.
export function spawnHeight(type: CarrierType, scene: ScenePresetId, requestedUavZ = 8): number {
  if (type !== 'uav') return CARRIER_PRESETS[type].half.z + .025;
  if (isHillSite(scene)) return 3.5;
  if (scene === 'gallery_t04' || scene === 'tunnel_xl') return 3;
  if (isIndoorSite(scene)) return scene === 'garage_p02' || scene === 'garage_xl' ? 1.8 : 3;
  if (scene === 'freight_c03') return 6;
  return Math.max(6, requestedUavZ);
}

export function physicsMount(type: CarrierType): Vec3 {
  const p = CARRIER_PRESETS[type];
  return { ...p.leverArm, z: type === 'uav' ? p.leverArm.z : p.defaultHeightM - p.half.z };
}

// The path controller expects the body height. Original world routes contain
// nominal LiDAR heights instead. Preserve grade changes in tunnel routes.
function defaultPath(scene: ScenePresetId, type: CarrierType): Vec3[] {
  const p = CARRIER_PRESETS[type];
  const route = WORLD_PRESET_META[scene].defaultWaypoints;
  if (type === 'uav' && scene === 'uav_airspace') return route.map(w => ({ ...w }));
  const z = type === 'uav' && (isPackagedSite(scene) || isHillSite(scene))
    ? spawnHeight(type, scene) : p.defaultHeightM - p.leverArm.z;
  return route.map(w => ({ ...w, z: scene === 'uav_airspace' ? z : z + (w.z - route[0].z) }));
}

export function switchCarrier(cfg: EgoMotionConfig, next: CarrierType, scene: ScenePresetId): EgoMotionConfig {
  const p = CARRIER_PRESETS[next];
  const matches = (route: Vec3[]) => cfg.customWaypoints.length === route.length &&
    route.every(({ x, y, z }, i) => {
      const w = cfg.customWaypoints[i];
      return w.x === x && w.y === y && w.z === z;
    });
  const presetPath = matches(WORLD_PRESET_META[scene].defaultWaypoints) ||
    matches(defaultPath(scene, cfg.carrierType));
  return {
    ...cfg, carrierType: next,
    targetSpeed: isPackagedSite(scene) || isHillSite(scene) ? Math.min(p.defaultSpeed, WORLD_PRESET_META[scene].defaultSpeed) : p.defaultSpeed,
    customWaypoints: presetPath ? defaultPath(scene, next) : cfg.customWaypoints,
    mount: { ...cfg.mount, leverArm: { ...p.leverArm } },
  };
}
