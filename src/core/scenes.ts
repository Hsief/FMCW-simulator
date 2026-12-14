/**
 * Scene Object Factory, Dynamic Traffic & Event Generators, and
 * Continuous-Time 6-DOF Multi-Platform Carrier Motion Engine.
 *
 * Supports:
 * - 6 carrier models and configurable mounts
 * - 8 continuous-time 6-DOF motion modes (auto_path, closed_loop, manual_drive,
 *   custom_waypoints, pure_rotation, stop_and_go, round_trip, imported_trajectory)
 * - Exact sensor optical center kinematics including lever-arm velocity (v_sensor = v_body + omega x (R r_bl) + v_vib)
 * - Terrain-conforming elevation & pitch/roll on 10km×10km mountain/forest worlds
 */

import { sampleTrack } from './timedTrack';
import { CARRIER_PRESETS, switchCarrier } from './carriers';
import { attachRoute, sampleUrbanRoute } from './urbanTraffic';
import { isHillSite } from './hillSites';
import { isIndoorSite, isModeledSite } from './modeledSites';
import {
  DEG2RAD,
  eulerZYXFromQuat,
  quatConjugate,
  quatFromEulerZYX,
  quatFromRotVec,
  quatMultiply,
  quatNormalize,
  quatRotateVec,
  vecAdd,
  vecCross,
  vecDist,
  vecLerp,
  vecNorm,
  vecScale,
  vecSub,
  wrapAnglePi,
} from './math';
import type {
  AssetPresetId,
  CarrierType,
  EgoMotionConfig,
  FmcwLidarConfig,
  GroundTruthState,
  ImuConfig,
  MotionPattern,
  ObjectKind,
  ObjectStateAtTime,
  Pose6D,
  SceneObject,
  ScenePresetId,
  SensorMountConfig,
  SlamAlgorithmParams,
  Vec3,
  WorldDimensionsConfig,
} from './types';
import { buildEnterableGarageTriMesh, buildHollowTunnelTriMesh, buildOverpassBridgeTriMesh } from './pbrAssets';
import { WORLD_PRESET_META, createDetailedBuilding, evaluateTerrainHeight, evaluateTerrainNormal } from './world';

let uidCounter = 1;
export function nextObjectId(prefix: string): string {
  return `${prefix}_${uidCounter++}`;
}

export { CARRIER_PRESETS } from './carriers';

export function createBuildingObject(
  id: string,
  name: string,
  pos: Vec3,
  dims: Vec3,
  yaw = 0,
  color = '#334155'
): SceneObject {
  return createDetailedBuilding(id, name, pos, dims, yaw, color);
}

export function createWallObject(
  id: string,
  name: string,
  pos: Vec3,
  dims: Vec3,
  yaw = 0,
  color = '#2B3648',
  reflectivity = 0.68
): SceneObject {
  return {
    id,
    name,
    kind: 'wall',
    layer: 'structures',
    isDynamic: false,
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

export function createPillarObject(
  id: string,
  name: string,
  pos: Vec3,
  radius: number,
  height: number,
  color = '#475569'
): SceneObject {
  return {
    id,
    name,
    kind: 'pillar',
    layer: 'structures',
    isDynamic: false,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: radius * 2, y: radius * 2, z: height },
    color,
    reflectivity: 0.8,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [
      {
        kind: 'cylinder',
        offset: { x: 0, y: 0, z: height * 0.5 },
        size: { x: radius, y: radius, z: height * 0.5 },
        reflectivity: 0.8,
      },
    ],
  };
}

export function createTreeObject(
  id: string,
  name: string,
  pos: Vec3,
  trunkRadius: number,
  height: number,
  canopyRadius: number
): SceneObject {
  return {
    id,
    name,
    kind: 'tree',
    layer: 'vegetation',
    isDynamic: false,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: canopyRadius * 2, y: canopyRadius * 2, z: height },
    color: '#2D5A3F',
    reflectivity: 0.44,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [
      { kind: 'cylinder', offset: { x: 0, y: 0, z: height * 0.35 }, size: { x: trunkRadius, y: trunkRadius, z: height * 0.35 }, reflectivity: 0.48 },
      { kind: 'sphere', offset: { x: 0, y: 0, z: height * 0.72 }, size: { x: canopyRadius, y: canopyRadius, z: canopyRadius }, reflectivity: 0.36 },
    ],
  };
}

export function createVehicleObject(
  id: string,
  name: string,
  pos: Vec3,
  yaw: number,
  velocity: Vec3,
  motionPattern: MotionPattern = 'constant_velocity',
  patrolRange = 180,
  color = '#D97706',
  angularVelocity: Vec3 = { x: 0, y: 0, z: 0 },
  assetPreset: 'sedan' | 'suv' | 'truck' = 'sedan'
): SceneObject {
  const isDyn = motionPattern !== 'static' && (vecNorm(velocity) > 0.01 || vecNorm(angularVelocity) > 0.001);
  const dims =
    assetPreset === 'truck'
      ? { x: 8.8, y: 2.5, z: 3.3 }
      : assetPreset === 'suv'
      ? { x: 4.8, y: 2.0, z: 1.78 }
      : { x: 4.55, y: 1.9, z: 1.5 };
  const massKg = assetPreset === 'truck' ? 6500 : assetPreset === 'suv' ? 2100 : 1550;
  return {
    id,
    name,
    kind: 'vehicle',
    layer: 'dynamic_traffic',
    isDynamic: isDyn,
    assetPreset,
    massKg,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: yaw },
    dimensions: dims,
    color,
    reflectivity: 0.88,
    motionPattern,
    velocity: { ...velocity },
    acceleration: { x: 0, y: 0, z: 0 },
    angularVelocity: { ...angularVelocity },
    patrolRange,
    colliders: [
      { kind: 'obb', offset: { x: 0, y: 0, z: dims.z * 0.35 }, size: { x: dims.x * 0.5, y: dims.y * 0.5, z: dims.z * 0.28 }, reflectivity: 0.88 },
      { kind: 'obb', offset: { x: -0.2, y: 0, z: dims.z * 0.78 }, size: { x: dims.x * 0.28, y: dims.y * 0.44, z: dims.z * 0.22 }, reflectivity: 0.65 },
    ],
  };
}

export function createPedestrianObject(
  id: string,
  name: string,
  pos: Vec3,
  velocity: Vec3,
  motionPattern: MotionPattern = 'ping_pong',
  patrolRange = 12,
  color = '#E11D48'
): SceneObject {
  const yaw = Math.atan2(velocity.y, velocity.x);
  return {
    id,
    name,
    kind: 'pedestrian',
    layer: 'dynamic_actors',
    isDynamic: motionPattern !== 'static' && vecNorm(velocity) > 0.01,
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: yaw },
    dimensions: { x: 0.55, y: 0.55, z: 1.75 },
    color,
    reflectivity: 0.54,
    motionPattern,
    velocity: { ...velocity },
    angularVelocity: { x: 0, y: 0, z: 0 },
    patrolRange,
    colliders: [
      { kind: 'cylinder', offset: { x: 0, y: 0, z: 0.72 }, size: { x: 0.28, y: 0.28, z: 0.72 }, reflectivity: 0.54 },
      { kind: 'sphere', offset: { x: 0, y: 0, z: 1.58 }, size: { x: 0.16, y: 0.16, z: 0.16 }, reflectivity: 0.56 },
    ],
  };
}

export function createDroneObject(
  id: string,
  name: string,
  pos: Vec3,
  velocity: Vec3,
  motionPattern: MotionPattern = 'circular_orbit',
  patrolRange = 12,
  color = '#0EA5E9'
): SceneObject {
  return {
    id,
    name,
    kind: 'drone',
    layer: 'dynamic_actors',
    isDynamic: motionPattern !== 'static',
    position: { ...pos },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: 1.2, y: 1.2, z: 0.38 },
    color,
    reflectivity: 0.84,
    motionPattern,
    velocity: { ...velocity },
    angularVelocity: { x: 0, y: 0, z: 0 },
    patrolRange,
    colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 0 }, size: { x: 0.6, y: 0.6, z: 0.19 }, reflectivity: 0.84 }],
  };
}

export function createCustomObject(kind: ObjectKind, pos: Vec3): SceneObject {
  switch (kind) {
    case 'building':
      return createDetailedBuilding(nextObjectId('bld'), '自定义建筑', pos, { x: 16, y: 12, z: 18 }, 0, '#3B4A62');
    case 'wall':
      return createWallObject(nextObjectId('wall'), '自定义墙体', pos, { x: 16, y: 0.6, z: 4.0 }, 0, '#334155');
    case 'pillar':
      return createPillarObject(nextObjectId('pil'), '支撑柱', pos, 0.7, 6.0, '#475569');
    case 'tree':
      return createTreeObject(nextObjectId('tree'), '树木', pos, 0.34, 8.5, 2.5);
    case 'container':
      return {
        ...createWallObject(nextObjectId('cnt'), '40ft 集装箱', pos, { x: 12.2, y: 2.44, z: 2.59 }, 0, '#B45309', 0.86),
        kind: 'container',
      };
    case 'vehicle':
      return createVehicleObject(nextObjectId('veh'), '动态车辆', pos, 0, { x: 9.5, y: 0, z: 0 }, 'ping_pong', 50, '#F59E0B');
    case 'pedestrian':
      return createPedestrianObject(nextObjectId('ped'), '行人目标', pos, { x: 0, y: 1.5, z: 0 }, 'ping_pong', 10, '#F43F5E');
    case 'drone':
      return createDroneObject(
        nextObjectId('uav'),
        '低空无人机',
        { x: pos.x, y: pos.y, z: Math.max(pos.z, 5.0) },
        { x: 4.5, y: 0, z: 0 },
        'circular_orbit',
        12,
        '#38BDF8'
      );
    default:
      return createWallObject(nextObjectId('bar'), '护栏路障', pos, { x: 6.0, y: 0.6, z: 1.1 }, 0, '#64748B');
  }
}

export function createAssetLibraryObject(preset: AssetPresetId, pos: Vec3): SceneObject {
  if (preset === 'glass_skyscraper') {
    return createDetailedBuilding(nextObjectId('sky'), '玻璃幕墙摩天楼', pos, { x: 24, y: 22, z: 38 }, 0, '#33485E', undefined, 'glass_skyscraper');
  }
  if (preset === 'office_tower') {
    return createDetailedBuilding(nextObjectId('off'), '现代商业办公楼', pos, { x: 22, y: 18, z: 22 }, 0, '#9AA3AE', undefined, 'office_tower');
  }
  if (preset === 'residential_brick') {
    return createDetailedBuilding(nextObjectId('res'), '砖石住宅楼', pos, { x: 20, y: 16, z: 14 }, 0, '#8B5A47', undefined, 'residential_brick');
  }
  if (preset === 'sedan' || preset === 'suv' || preset === 'truck') {
    const col = preset === 'truck' ? '#D97706' : preset === 'suv' ? '#2563EB' : '#E11D48';
    const label = preset === 'truck' ? '重型厢式卡车' : preset === 'suv' ? '精细 SUV' : '精细轿车';
    return createVehicleObject(nextObjectId(preset), label, pos, 0, { x: 8.5, y: 0, z: 0 }, 'ping_pong', 80, col, { x: 0, y: 0, z: 0 }, preset);
  }
  if (preset === 'overpass_bridge') {
    const triMeshData = buildOverpassBridgeTriMesh(5.4, 24, 28, 12);
    return {
      id: nextObjectId('bridge'),
      name: '可通行立交桥 (桥上+桥下)',
      kind: 'wall',
      layer: 'road_infra',
      isDynamic: false,
      assetPreset: 'overpass_bridge',
      triMeshData,
      position: { ...pos },
      rotationEuler: { x: 0, y: 0, z: 0 },
      dimensions: { x: 80, y: 12, z: 6.5 },
      color: '#6D7682',
      reflectivity: 0.76,
      motionPattern: 'static',
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 3.25 }, size: { x: 40, y: 6, z: 3.25 }, reflectivity: 0.76 }],
    };
  }
  if (preset === 'hollow_tunnel') {
    const triMeshData = buildHollowTunnelTriMesh(48, 7.2, 5.4);
    return {
      id: nextObjectId('tunnel'),
      name: '可穿行中空隧道段',
      kind: 'wall',
      layer: 'road_infra',
      isDynamic: false,
      assetPreset: 'hollow_tunnel',
      triMeshData,
      position: { ...pos },
      rotationEuler: { x: 0, y: 0, z: 0 },
      dimensions: { x: 48, y: 16, z: 6.2 },
      color: '#525D6B',
      reflectivity: 0.7,
      motionPattern: 'static',
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 3.1 }, size: { x: 24, y: 8, z: 3.1 }, reflectivity: 0.7 }],
    };
  }
  if (preset === 'enterable_garage') {
    const triMeshData = buildEnterableGarageTriMesh(28, 18, 5.6);
    return {
      id: nextObjectId('garage'),
      name: '可进入开放式停车楼',
      kind: 'wall',
      layer: 'architecture',
      isDynamic: false,
      assetPreset: 'enterable_garage',
      triMeshData,
      position: { ...pos },
      rotationEuler: { x: 0, y: 0, z: 0 },
      dimensions: { x: 28, y: 18, z: 6.4 },
      color: '#64748B',
      reflectivity: 0.74,
      motionPattern: 'static',
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 3.2 }, size: { x: 14, y: 9, z: 3.2 }, reflectivity: 0.74 }],
    };
  }
  const tree = createTreeObject(nextObjectId('oak'), '城市阔叶行道树', pos, 0.25, 6.5, 2.2);
  tree.assetPreset = 'oak_tree';
  return tree;
}

export function rebuildCollidersForObject(obj: SceneObject): SceneObject {
  const sx = obj.scale?.x ?? 1;
  const sy = obj.scale?.y ?? 1;
  const sz = obj.scale?.z ?? 1;
  const dims = {
    x: Math.max(0.2, obj.dimensions.x * sx),
    y: Math.max(0.2, obj.dimensions.y * sy),
    z: Math.max(0.2, obj.dimensions.z * sz),
  };
  if (obj.kind === 'building') {
    const rebuilt = createDetailedBuilding(obj.id, obj.name, obj.position, dims, obj.rotationEuler.z, obj.color, obj.chunkKey);
    return { ...obj, colliders: rebuilt.colliders, detailParts: rebuilt.detailParts };
  }
  if (obj.kind === 'wall' || obj.kind === 'barrier' || obj.kind === 'container' || obj.kind === 'rock' || obj.kind === 'custom_mesh') {
    return {
      ...obj,
      colliders: [
        {
          kind: 'obb',
          offset: { x: 0, y: 0, z: dims.z * 0.5 },
          size: { x: dims.x * 0.5, y: dims.y * 0.5, z: dims.z * 0.5 },
          reflectivity: obj.reflectivity,
        },
      ],
    };
  }
  if (obj.kind === 'pillar') {
    const r = Math.max(0.18, dims.x * 0.5);
    return {
      ...obj,
      colliders: [{ kind: 'cylinder', offset: { x: 0, y: 0, z: dims.z * 0.5 }, size: { x: r, y: r, z: dims.z * 0.5 }, reflectivity: obj.reflectivity }],
    };
  }
  return obj;
}

/** Build persistent dynamic traffic & landmark actors for each of the 9 kilometer-scale worlds */
export function buildDynamicActorsForPreset(preset: ScenePresetId, worldDims?: WorldDimensionsConfig): SceneObject[] {
  if (preset === 'urbanTraffic') {
    const objects: SceneObject[] = [];
    const id = (n: number) => String(n).padStart(2, '0');
    const paint = ['#e0e6eb', '#1e3c63', '#a6b1bd', '#9e332a', '#3a5150', '#d3cfbb', '#424650'];
    const zero = { x: 0, y: 0, z: 0 };
    for (const [count, radius, cruise, offset] of [[36, 4.5, 12, .37], [40, 7.8, 8, .83]]) {
      for (let i = 0; i < count; i++) {
        const n = objects.length;
        const asset = n % 3 === 1 ? 'suv' : 'sedan';
        const car = createVehicleObject('ut_car_' + id(n), (asset === 'suv' ? 'SUV ' : 'Sedan ') + id(n),
          zero, 0, zero, 'urban_route', 0, paint[n % paint.length], zero, asset);
        objects.push(attachRoute(car, { kind: 'loop', radius, cruise, phase: (i + offset) / count }));
      }
    }
    // Walk between the lamp line (13.55 m) and the planters (14.75 m).
    const coats = ['#cf6454', '#32729c', '#dfaa43', '#41806d', '#735595'];
    let n = 0;
    for (const side of [-1, 1]) for (let block = 0; block < 10; block++) {
      for (let slot = 0; slot < 4; slot++, n++) {
        const ped = createPedestrianObject('ut_ped_' + id(n), 'Pedestrian ' + id(n),
          zero, zero, 'urban_route', 0, coats[n % coats.length]);
        objects.push(attachRoute(ped, { kind: 'walk', x: -810 + 180 * block + (slot - 1.5) * 33,
          y: 14.16 * side, speed: 1.2 + (n % 5) * .12, phase: (.12 + n * .38196601125) % 1 }));
      }
    }
    return objects;
  }
  if (isModeledSite(preset)) return [];
  const amp = worldDims?.terrainAmplitudeM ?? WORLD_PRESET_META[preset].defaultDims.terrainAmplitudeM;

  if (preset === 'large_city') {
    return [
      createVehicleObject('city_v1', '对向轿车 V1', { x: 55, y: 3.6, z: 0 }, Math.PI, { x: -12.0, y: 0, z: 0 }, 'ping_pong', 95, '#F59E0B'),
      createVehicleObject('city_v2', '同向干线 SUV V2', { x: 24, y: -4.0, z: 0 }, 0, { x: 13.5, y: 0, z: 0 }, 'constant_velocity', 220, '#EA580C'),
      createVehicleObject('city_v3', '十字路口横向车 V3', { x: 120, y: 12, z: 0 }, Math.PI * 0.5, { x: 0, y: 9.0, z: 0 }, 'ping_pong', 80, '#EAB308'),
      createVehicleObject('city_v4', '北侧主干道巴士 V4', { x: 185, y: 240, z: 0 }, Math.PI, { x: -8.5, y: 0, z: 0 }, 'ping_pong', 110, '#3B82F6'),
      createPedestrianObject('city_p1', '斑马线行人 P1', { x: 32, y: -7.5, z: 0 }, { x: 0, y: 1.5, z: 0 }, 'ping_pong', 8.5, '#F43F5E'),
      createPedestrianObject('city_p2', '商业街行人 P2', { x: 88, y: 8.2, z: 0 }, { x: 1.4, y: 0, z: 0 }, 'ping_pong', 16, '#FB7185'),
      createDroneObject('city_uav', '低空巡检无人机', { x: 42, y: 0, z: 7.5 }, { x: 5.5, y: 0, z: 0 }, 'circular_orbit', 14, '#38BDF8'),
    ];
  }

  if (preset === 'mountain_terrain') {
    const z1 = evaluateTerrainHeight('mountain_terrain', 65, 32 * Math.sin(65 / 170) + 3.2, amp);
    const z2 = evaluateTerrainHeight('mountain_terrain', 145, 32 * Math.sin(145 / 170) - 3.0, amp);
    return [
      createVehicleObject('mtn_v1', '下山对向越野车', { x: 65, y: 32 * Math.sin(65 / 170) + 3.2, z: z1 }, Math.PI, { x: -11.5, y: 0, z: 0 }, 'ping_pong', 65, '#F59E0B'),
      createVehicleObject('mtn_v2', '上山工程车', { x: 145, y: 32 * Math.sin(145 / 170) - 3.0, z: z2 }, 0, { x: 9.0, y: 0, z: 0 }, 'ping_pong', 85, '#EA580C'),
      createDroneObject('mtn_uav', '山区航测无人机', { x: 45, y: 12, z: z1 + 9.0 }, { x: 6.0, y: 0, z: 0 }, 'circular_orbit', 18, '#38BDF8'),
    ];
  }

  if (preset === 'highway') {
    return [
      createVehicleObject('hw_v1', '快车道超车 V1', { x: 25, y: -7.0, z: 0 }, 0, { x: 29.0, y: 0, z: 0 }, 'constant_velocity', 900, '#F59E0B'),
      createVehicleObject('hw_v2', '中车道巡航 V2', { x: 62, y: -3.5, z: 0 }, 0, { x: 20.5, y: 0, z: 0 }, 'constant_velocity', 900, '#D97706'),
      createVehicleObject('hw_v3', '对向高速车 V3', { x: 210, y: 4.5, z: 0 }, Math.PI, { x: -27.5, y: 0, z: 0 }, 'constant_velocity', 800, '#EF4444'),
      createVehicleObject('hw_v4', '对向货运卡车 V4', { x: 340, y: 8.0, z: 0 }, Math.PI, { x: -18.0, y: 0, z: 0 }, 'constant_velocity', 800, '#3B82F6'),
    ];
  }

  if (preset === 'tunnel') {
    return [
      createVehicleObject('tun_v1', '隧道对向轿车 V1', { x: 110, y: 2.2, z: 0 }, Math.PI, { x: -14.5, y: 0, z: 0 }, 'ping_pong', 90, '#F59E0B'),
      createVehicleObject('tun_v2', '隧道前方货车 V2', { x: 42, y: -2.0, z: 0 }, 0, { x: 11.0, y: 0, z: 0 }, 'constant_velocity', 600, '#EA580C'),
    ];
  }

  if (preset === 'industrial_port') {
    return [
      createVehicleObject('port_t1', '集装箱重卡 T1', { x: 38, y: 4.5, z: 0 }, Math.PI, { x: -8.0, y: 0, z: 0 }, 'ping_pong', 80, '#F59E0B'),
      createVehicleObject('port_t2', '港区无人 AGV', { x: 92, y: -6.0, z: 0 }, 0, { x: 7.5, y: 0, z: 0 }, 'ping_pong', 70, '#0EA5E9'),
      createPedestrianObject('port_w1', '港区作业员 W1', { x: 28, y: -11.5, z: 0 }, { x: 1.3, y: 0, z: 0 }, 'ping_pong', 15, '#F43F5E'),
    ];
  }

  if (preset === 'forest') {
    const z0 = evaluateTerrainHeight('forest', 0, 0, amp);
    return [
      createDroneObject('for_uav', '林区巡检无人机', { x: 12, y: -10, z: z0 + 6.5 }, { x: 4.8, y: 0, z: 0 }, 'circular_orbit', 16, '#38BDF8'),
      createPedestrianObject('for_hiker', '林间徒步目标', { x: -12, y: -26, z: evaluateTerrainHeight('forest', -12, -26, amp) }, { x: 1.4, y: 0.4, z: 0 }, 'ping_pong', 14, '#F43F5E'),
    ];
  }

  if (preset === 'airport_open') {
    return [
      createVehicleObject('air_v1', '机场引导车 Follow-Me', { x: 48, y: 0, z: 0 }, 0, { x: 15.5, y: 0, z: 0 }, 'constant_velocity', 450, '#EAB308'),
      createVehicleObject('air_v2', '停机坪摆渡车', { x: 130, y: 112, z: 0 }, Math.PI, { x: -9.0, y: 0, z: 0 }, 'ping_pong', 90, '#3B82F6'),
      createDroneObject('air_uav', '空域校飞无人机', { x: 75, y: 35, z: 12.0 }, { x: 7.0, y: 0, z: 0 }, 'circular_orbit', 25, '#38BDF8'),
    ];
  }

  if (preset === 'underground_indoor') {
    return [
      createVehicleObject('ug_p1', '停放车辆 A1', { x: -14, y: -5, z: 0 }, Math.PI * 0.5, { x: 0, y: 0, z: 0 }, 'static', 0, '#64748B'),
      createVehicleObject('ug_p2', '停放车辆 A2', { x: -2, y: 5, z: 0 }, Math.PI * 0.5, { x: 0, y: 0, z: 0 }, 'static', 0, '#475569'),
      createVehicleObject('ug_p3', '停放车辆 A3', { x: 10, y: -5, z: 0 }, Math.PI * 0.5, { x: 0, y: 0, z: 0 }, 'static', 0, '#526075'),
      createVehicleObject('ug_v1', '地库行驶车 V1', { x: 0, y: 21, z: 0 }, Math.PI, { x: -4.5, y: 0, z: 0 }, 'ping_pong', 22, '#F59E0B'),
      createPedestrianObject('ug_ped1', '地库行人 P1', { x: -14, y: -20, z: 0 }, { x: 1.3, y: 0, z: 0 }, 'ping_pong', 10, '#F43F5E'),
    ];
  }

  // uav_airspace
  return [
    createDroneObject('airspace_uav1', '伴飞编队无人机 #1', { x: 35, y: 12, z: 18 }, { x: 6.5, y: 0, z: 0 }, 'circular_orbit', 22, '#F59E0B'),
    createDroneObject('airspace_uav2', '高层巡检无人机 #2', { x: 115, y: 55, z: 26 }, { x: 5.2, y: 0, z: 0 }, 'circular_orbit', 18, '#38BDF8'),
  ];
}

/** Evaluates exact continuous rigid-body pose and velocity (including rotation!) of any scene object at time t [s]. */
export function evaluateObjectStateAtTime(
  obj: SceneObject,
  t: number,
  terrainPreset?: ScenePresetId,
  terrainAmpM = 0
): ObjectStateAtTime {
  const basePos = obj.position;
  const baseEuler = obj.rotationEuler;

  const snapZ = (x: number, y: number, z: number): number => {
    if (!terrainPreset || terrainAmpM <= 0.01 || obj.kind === 'drone') return z;
    return evaluateTerrainHeight(terrainPreset, x, y, terrainAmpM);
  };

  const meshMeta = {
    meshCacheKey: obj.importedAssetId ? `imported_${obj.importedAssetId}` : undefined,
    assetPreset: obj.assetPreset,
    dimensions: obj.dimensions,
    triMeshData: obj.triMeshData,
  };

  if (!obj.isDynamic || obj.motionPattern === 'static') {
    return {
      id: obj.id,
      isDynamic: false,
      pose: {
        position: { ...basePos },
        quaternion: quatFromEulerZYX(baseEuler.x, baseEuler.y, baseEuler.z),
      },
      linearVelocityWorld: { x: 0, y: 0, z: 0 },
      angularVelocityWorld: { x: 0, y: 0, z: 0 },
      colliders: obj.colliders,
      ...meshMeta,
    };
  }

  if (obj.motionPattern === 'timed_track' && obj.timedTrack) {
    return { id: obj.id, isDynamic: true, ...sampleTrack(obj.timedTrack, t),
      colliders: obj.colliders, ...meshMeta };
  }

  if (obj.motionPattern === 'urban_route' && obj.urbanRoute) {
    const { pose, linearVelocityWorld, angularVelocityWorld } = sampleUrbanRoute(obj.urbanRoute, t);
    return { id: obj.id, isDynamic: true, pose, linearVelocityWorld, angularVelocityWorld,
      colliders: obj.colliders, ...meshMeta };
  }

  if (obj.motionPattern === 'constant_velocity') {
    const speed = vecNorm(obj.velocity);
    if (speed < 1e-6) {
      return {
        id: obj.id,
        isDynamic: vecNorm(obj.angularVelocity) > 1e-4,
        pose: {
          position: { ...basePos },
          quaternion: quatFromEulerZYX(
            baseEuler.x + obj.angularVelocity.x * t,
            baseEuler.y + obj.angularVelocity.y * t,
            baseEuler.z + obj.angularVelocity.z * t
          ),
        },
        linearVelocityWorld: { x: 0, y: 0, z: 0 },
        angularVelocityWorld: { ...obj.angularVelocity },
        colliders: obj.colliders,
        ...meshMeta,
      };
    }
    const span = obj.patrolRange && obj.patrolRange > 5 ? obj.patrolRange : 220;
    const dist = (speed * t) % span;
    const dir = vecScale(obj.velocity, 1 / speed);
    const pos = vecAdd(basePos, vecScale(dir, dist));
    pos.z = snapZ(pos.x, pos.y, pos.z);
    const yaw = Math.atan2(dir.y, dir.x) + obj.angularVelocity.z * t;
    return {
      id: obj.id,
      isDynamic: true,
      pose: { position: pos, quaternion: quatFromEulerZYX(baseEuler.x, baseEuler.y, yaw) },
      linearVelocityWorld: { ...obj.velocity },
      angularVelocityWorld: { ...obj.angularVelocity },
      colliders: obj.colliders,
      ...meshMeta,
    };
  }

  if (obj.motionPattern === 'ping_pong') {
    const speed = vecNorm(obj.velocity);
    const amp = obj.patrolRange && obj.patrolRange > 1 ? obj.patrolRange : 24;
    const dir = speed > 1e-6 ? vecScale(obj.velocity, 1 / speed) : { x: 1, y: 0, z: 0 };
    const omega = speed / Math.max(amp, 1);
    const phase = omega * t;
    const displacement = amp * Math.sin(phase);
    const instSpeed = amp * omega * Math.cos(phase);
    const pos = vecAdd(basePos, vecScale(dir, displacement));
    pos.z = snapZ(pos.x, pos.y, pos.z);
    const linVel = vecScale(dir, instSpeed);
    const yaw = Math.atan2(dir.y * (instSpeed >= 0 ? 1 : -1), dir.x * (instSpeed >= 0 ? 1 : -1));
    return {
      id: obj.id,
      isDynamic: true,
      pose: { position: pos, quaternion: quatFromEulerZYX(baseEuler.x, baseEuler.y, yaw) },
      linearVelocityWorld: linVel,
      angularVelocityWorld: { ...obj.angularVelocity },
      colliders: obj.colliders,
      ...meshMeta,
    };
  }

  if (obj.motionPattern === 'circular_orbit') {
    const radius = obj.patrolRange && obj.patrolRange > 1 ? obj.patrolRange : 12;
    const speed = Math.max(1.0, vecNorm(obj.velocity));
    const omega = speed / radius;
    const theta = omega * t;
    const pos: Vec3 = {
      x: basePos.x + radius * Math.cos(theta),
      y: basePos.y + radius * Math.sin(theta),
      z: basePos.z + (obj.kind === 'drone' ? 0.8 * Math.sin(2 * theta) : 0),
    };
    const linVel: Vec3 = {
      x: -radius * omega * Math.sin(theta),
      y: radius * omega * Math.cos(theta),
      z: obj.kind === 'drone' ? 1.6 * omega * Math.cos(2 * theta) : 0,
    };
    const yaw = theta + Math.PI * 0.5;
    return {
      id: obj.id,
      isDynamic: true,
      pose: { position: pos, quaternion: quatFromEulerZYX(0, 0, yaw) },
      linearVelocityWorld: linVel,
      angularVelocityWorld: { x: 0, y: 0, z: omega },
      colliders: obj.colliders,
      ...meshMeta,
    };
  }

  if (obj.motionPattern === 'bezier_path' && obj.waypoints && obj.waypoints.length >= 3) {
    const pts = obj.waypoints;
    const p0 = pts[0], p1 = pts[1], p2 = pts[2], p3 = pts[3] ?? pts[2];
    const speed = Math.max(1, vecNorm(obj.velocity));
    const approxLen = Math.max(10, vecDist(p0, p1) + vecDist(p1, p2) + vecDist(p2, p3));
    const uRaw = (speed * t) / approxLen;
    const u = uRaw % 1;
    const omt = 1 - u;
    const pos: Vec3 = {
      x: omt ** 3 * p0.x + 3 * omt ** 2 * u * p1.x + 3 * omt * u ** 2 * p2.x + u ** 3 * p3.x,
      y: omt ** 3 * p0.y + 3 * omt ** 2 * u * p1.y + 3 * omt * u ** 2 * p2.y + u ** 3 * p3.y,
      z: omt ** 3 * p0.z + 3 * omt ** 2 * u * p1.z + 3 * omt * u ** 2 * p2.z + u ** 3 * p3.z,
    };
    const duDt = speed / approxLen;
    const dx = (3 * omt ** 2 * (p1.x - p0.x) + 6 * omt * u * (p2.x - p1.x) + 3 * u ** 2 * (p3.x - p2.x)) * duDt;
    const dy = (3 * omt ** 2 * (p1.y - p0.y) + 6 * omt * u * (p2.y - p1.y) + 3 * u ** 2 * (p3.y - p2.y)) * duDt;
    const dz = (3 * omt ** 2 * (p1.z - p0.z) + 6 * omt * u * (p2.z - p1.z) + 3 * u ** 2 * (p3.z - p2.z)) * duDt;
    return {
      id: obj.id,
      isDynamic: true,
      pose: { position: pos, quaternion: quatFromEulerZYX(0, 0, Math.atan2(dy, dx)) },
      linearVelocityWorld: { x: dx, y: dy, z: dz },
      angularVelocityWorld: { x: 0, y: 0, z: 0 },
      colliders: obj.colliders,
      ...meshMeta,
    };
  }

  return {
    id: obj.id,
    isDynamic: true,
    pose: {
      position: vecAdd(basePos, vecScale(obj.velocity, t)),
      quaternion: quatFromEulerZYX(baseEuler.x, baseEuler.y, baseEuler.z),
    },
    linearVelocityWorld: { ...obj.velocity },
    angularVelocityWorld: { ...obj.angularVelocity },
    colliders: obj.colliders,
    ...meshMeta,
  };
}

export function createDefaultSensorMount(): SensorMountConfig {
  return {
    leverArm: { x: 0.35, y: 0.0, z: 0.0 },
    mountEulerDeg: { x: 0, y: 0, z: 0 },
    mountErrorDeg: { x: 0, y: 0, z: 0 },
    vibrationAmpM: 0.0,
    vibrationFreqHz: 18,
  };
}

export function createDefaultEgoConfig(preset: ScenePresetId): EgoMotionConfig {
  const meta = WORLD_PRESET_META[preset];
  const carrier: CarrierType = preset === 'uav_airspace' ? 'uav' : 'vehicle';
  const initial: EgoMotionConfig = {
    carrierType: carrier,
    mode: meta.recommendedLoop ? 'closed_loop' : 'auto_path',
    targetSpeed: meta.defaultSpeed,
    enable6DofPitchRoll: preset === 'mountain_terrain' || preset === 'uav_airspace' || preset === 'forest',
    customWaypoints: meta.defaultWaypoints.map((w) => ({ ...w })),
    loopClosed: meta.recommendedLoop,
    mount: createDefaultSensorMount(),
  };
  return { ...switchCarrier(initial, carrier, preset), targetSpeed: meta.defaultSpeed };
}

export function createDefaultLidarConfig(): FmcwLidarConfig {
  return {
    enabled: true,
    enableSecondaryTofLidar: false,
    scanRateHz: 10,
    rings: 16,
    azimuthSamples: 120,
    horizontalFovDeg: 360,
    verticalFovMinDeg: -16,
    verticalFovMaxDeg: 14,
    minRange: 0.6,
    maxRange: 120,
    scanPattern: 'mechanical_360',
    rangeNoiseStd: 0.025,
    rangeNoisePerMeter: 0.0002,
    angleNoiseDeg: 0.02,
    dopplerNoiseStd: 0.04,
    dopplerBiasMps: 0.0,
    maxUnambiguousVelMps: 0.0, // 0 = no folding; e.g. 25 m/s activates velocity ambiguity folding
    dopplerSignConvention: 'approaching_negative',
    incidenceAngleDropoutDeg: 84,
    outlierRate: 0.01,
    dropoutRate: 0.02,
    enablePerPointTimestamp: true,
    enableMotionDistortion: true,
    signalModelSpec: {
      enabled: false,
      wavelengthNm: 1550,
      chirpBandwidthGHz: 1.5,
      chirpDurationUs: 20,
      adcSampleRateMHz: 160,
      fftSize: 512,
      snrDb: 22,
    },
  };
}

export function createDefaultImuConfig(): ImuConfig {
  return {
    enabled: true,
    enableSecondaryImu: false,
    rateHz: 100,
    accelNoiseStd: 0.06,
    gyroNoiseStd: 0.004,
    accelBiasInit: { x: 0.02, y: -0.015, z: 0.03 },
    gyroBiasInit: { x: 0.001, y: -0.001, z: 0.0015 },
    accelBiasWalkStd: 0.002,
    gyroBiasWalkStd: 0.0002,
    accelScaleErrorPpm: 250,
    gyroScaleErrorPpm: 150,
    extrinsicTranslation: { x: 0.15, y: 0.0, z: -0.35 },
    extrinsicRotationDeg: { x: 0, y: 0, z: 0 },
    timeOffsetSec: 0.0,
  };
}

export function createDefaultSlamParams(): SlamAlgorithmParams {
  return {
    maxIterations: 15,
    maxCorrespondenceDist: 1.8,
    voxelSize: 0.75,
    dopplerWeight: 2.4,
    huberDeltaGeom: 0.25,
    huberDeltaDoppler: 0.25,
    dynamicThreshold: 0.65,
    enableDeskew: true,
    imuPriorWeight: 1.5,
    submapKeyframes: 14,
    loopClosureRadius: 6.0,
    loopMinFrameGap: 35,
  };
}

export interface ManualControlInput {
  throttle: number; // -1..1 (W/S)
  steer: number;    // -1..1 (A/D)
  heave: number;    // -1..1 (E/Q)
}

/**
 * Continuous-time 6-DOF Ego Trajectory Controller.
 * Computes exact carrier pose/velocity AND exact LiDAR optical center pose/velocity
 * accounting for sensor mount lever-arm (v_sensor = v_body + omega x r_lever) and dynamic vibration.
 */
export class EgoTrajectoryController {
  private waypoints: Vec3[] = [];
  private closed = true;
  private sampledPts: Vec3[] = [];
  private cumLengths: number[] = [];
  private totalLength = 1;
  private terrainPreset: ScenePresetId | null = null;
  private terrainAmplitudeM = 0;

  // Manual kinematics state
  private manualPose: Pose6D = { position: { x: 0, y: 0, z: 1.8 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
  private manualSpeed = 0;
  private manualYaw = 0;
  private manualYawRate = 0;
  private manualAccelBody: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    waypoints: Vec3[],
    closed: boolean,
    terrainPreset: ScenePresetId | null = null,
    terrainAmplitudeM = 0
  ) {
    this.terrainPreset = terrainPreset;
    this.terrainAmplitudeM = terrainAmplitudeM;
    this.setPath(waypoints, closed);
  }

  setTerrain(preset: ScenePresetId | null, amplitudeM: number): void {
    this.terrainPreset = preset;
    this.terrainAmplitudeM = amplitudeM;
  }

  setPath(waypoints: Vec3[], closed: boolean): void {
    this.waypoints =
      waypoints.length >= 2
        ? waypoints.map((p) => ({ ...p }))
        : [
            { x: 0, y: 0, z: 1.8 },
            { x: 100, y: 0, z: 1.8 },
          ];
    this.closed = closed;
    this.buildSplineLookup();
    this.resetManualToStart();
  }

  resetManualToStart(): void {
    const p0 = this.sampledPts[0] ?? { x: 0, y: 0, z: 1.8 };
    const p1 = this.sampledPts[1] ?? { x: p0.x + 1, y: p0.y, z: p0.z };
    this.manualYaw = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const groundZ =
      this.terrainPreset && this.terrainAmplitudeM > 0.01
        ? evaluateTerrainHeight(this.terrainPreset, p0.x, p0.y, this.terrainAmplitudeM)
        : 0;
    this.manualPose = {
      position: { x: p0.x, y: p0.y, z: groundZ + p0.z },
      quaternion: quatFromEulerZYX(0, 0, this.manualYaw),
    };
    this.manualSpeed = 0;
    this.manualYawRate = 0;
    this.manualAccelBody = { x: 0, y: 0, z: 0 };
  }

  private buildSplineLookup(): void {
    const pts = this.waypoints;
    const n = pts.length;
    const segCount = this.closed ? n : n - 1;
    const subSteps = 24;
    const out: Vec3[] = [];
    const getPt = (idx: number): Vec3 =>
      this.closed ? pts[((idx % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, idx))];

    for (let i = 0; i < segCount; i++) {
      const p0 = getPt(i - 1);
      const p1 = getPt(i);
      const p2 = getPt(i + 1);
      const p3 = getPt(i + 2);
      for (let s = 0; s < subSteps; s++) {
        const u = s / subSteps;
        const u2 = u * u;
        const u3 = u2 * u;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
          z: 0.5 * (2 * p1.z + (-p0.z + p2.z) * u + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3),
        });
      }
    }
    out.push(this.closed ? { ...out[0] } : { ...pts[n - 1] });
    this.sampledPts = out;
    this.cumLengths = [0];
    let total = 0;
    for (let i = 1; i < out.length; i++) {
      total += vecDist(out[i - 1], out[i]);
      this.cumLengths.push(total);
    }
    this.totalLength = Math.max(total, 1e-3);
  }

  private samplePositionAtArcLength(sIn: number): Vec3 {
    let s = sIn;
    if (this.closed) {
      s = ((s % this.totalLength) + this.totalLength) % this.totalLength;
    } else {
      s = Math.max(0, Math.min(this.totalLength, s));
    }
    let lo = 0;
    let hi = this.cumLengths.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cumLengths[mid] <= s) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(1e-9, this.cumLengths[hi] - this.cumLengths[lo]);
    return vecLerp(this.sampledPts[lo], this.sampledPts[hi], (s - this.cumLengths[lo]) / segLen);
  }

  stepManual(dt: number, input: ManualControlInput, maxSpeed: number, carrierType: CarrierType = 'vehicle'): void {
    const accelCmd = input.throttle * (carrierType === 'uav' ? 9.0 : 6.5);
    const prevSpeed = this.manualSpeed;
    if (Math.abs(input.throttle) < 0.05) {
      this.manualSpeed *= Math.exp(-2.2 * dt);
      if (Math.abs(this.manualSpeed) < 0.05) this.manualSpeed = 0;
    } else {
      this.manualSpeed = Math.max(-maxSpeed * 0.5, Math.min(maxSpeed * 1.5, this.manualSpeed + accelCmd * dt));
    }

    const yawRate = input.steer * 0.9 * (Math.abs(this.manualSpeed) > 0.2 ? Math.sign(this.manualSpeed) : 1);
    this.manualYawRate = yawRate;
    this.manualYaw = wrapAnglePi(this.manualYaw + yawRate * dt);

    const vx = this.manualSpeed * Math.cos(this.manualYaw);
    const vy = this.manualSpeed * Math.sin(this.manualYaw);
    const vz = input.heave * (carrierType === 'uav' ? 4.0 : 1.5);
    const nx = this.manualPose.position.x + vx * dt;
    const ny = this.manualPose.position.y + vy * dt;
    const groundZ =
      this.terrainPreset && (this.terrainAmplitudeM > 0.01 || isHillSite(this.terrainPreset))
        ? evaluateTerrainHeight(this.terrainPreset, nx, ny, this.terrainAmplitudeM)
        : 0;
    const profile = CARRIER_PRESETS[carrierType];
    const base = groundZ + profile.defaultHeightM - profile.leverArm.z;
    const minZ = carrierType === 'uav' ? groundZ + .4 : base;
    const maxZ = carrierType === 'uav' ? groundZ + 120 : groundZ + 12;
    const newZ =
      carrierType === 'uav' || Math.abs(input.heave) > 0.05
        ? Math.max(minZ, Math.min(maxZ, this.manualPose.position.z + vz * dt))
        : base;

    this.manualPose = {
      position: { x: nx, y: ny, z: newZ },
      quaternion: quatFromEulerZYX(0, 0, this.manualYaw),
    };
    this.manualAccelBody = {
      x: (this.manualSpeed - prevSpeed) / Math.max(dt, 1e-4),
      y: this.manualSpeed * yawRate,
      z: 0,
    };
  }

  /** Apply exact lever-arm rigid-body transform & dynamic vibration to derive LiDAR optical center state */
  private applySensorMountKinematics(
    t: number,
    carrierPose: Pose6D,
    vCarrierWorld: Vec3,
    omegaCarrierBody: Vec3,
    accelCarrierBody: Vec3,
    mount: SensorMountConfig
  ): {
    sensorPose: Pose6D;
    sensorVelWorld: Vec3;
    sensorVelBody: Vec3;
    sensorOmegaBody: Vec3;
    sensorAccelBody: Vec3;
  } {
    const qMount = quatFromEulerZYX(
      (mount.mountEulerDeg.x + mount.mountErrorDeg.x) * DEG2RAD,
      (mount.mountEulerDeg.y + mount.mountErrorDeg.y) * DEG2RAD,
      (mount.mountEulerDeg.z + mount.mountErrorDeg.z) * DEG2RAD
    );
    const qWL = quatNormalize(quatMultiply(carrierPose.quaternion, qMount));

    // Lever-arm offset in world frame: r_w = R_wb * r_bl
    const rWorld = quatRotateVec(carrierPose.quaternion, mount.leverArm);
    // Dynamic vibration perturbation & its analytical time derivative
    const omegaVib = 2 * Math.PI * Math.max(1, mount.vibrationFreqHz);
    const vibZ = mount.vibrationAmpM > 0 ? mount.vibrationAmpM * Math.sin(omegaVib * t) : 0;
    const vibVz = mount.vibrationAmpM > 0 ? mount.vibrationAmpM * omegaVib * Math.cos(omegaVib * t) : 0;

    const sensorPos: Vec3 = {
      x: carrierPose.position.x + rWorld.x,
      y: carrierPose.position.y + rWorld.y,
      z: carrierPose.position.z + rWorld.z + vibZ,
    };

    // Exact rigid-body optical center velocity: v_L,w = v_B,w + omega_w x (R_wb * r_bl) + v_vib
    const omegaWorld = quatRotateVec(carrierPose.quaternion, omegaCarrierBody);
    const leverVelWorld = vecCross(omegaWorld, rWorld);
    const sensorVelWorld: Vec3 = {
      x: vCarrierWorld.x + leverVelWorld.x,
      y: vCarrierWorld.y + leverVelWorld.y,
      z: vCarrierWorld.z + leverVelWorld.z + vibVz,
    };

    const qWLInv = quatConjugate(qWL);
    const sensorVelBody = quatRotateVec(qWLInv, sensorVelWorld);
    const sensorOmegaBody = quatRotateVec(quatConjugate(qMount), omegaCarrierBody);
    const sensorAccelBody = quatRotateVec(quatConjugate(qMount), accelCarrierBody);

    return {
      sensorPose: { position: sensorPos, quaternion: qWL },
      sensorVelWorld,
      sensorVelBody,
      sensorOmegaBody,
      sensorAccelBody,
    };
  }

  /** Evaluate continuous 6-DOF ground truth state at arbitrary timestamp t [s] */
  evaluateState(t: number, frameIndex: number, config: EgoMotionConfig, manualSubDeltaT = 0): GroundTruthState {
    const mount = config.mount ?? createDefaultSensorMount();

    // 1. Manual drive mode
    if (config.mode === 'manual_drive') {
      const yaw = this.manualYaw + this.manualYawRate * manualSubDeltaT;
      const vx = this.manualSpeed * Math.cos(yaw);
      const vy = this.manualSpeed * Math.sin(yaw);
      const carrierPose: Pose6D = {
        position: {
          x: this.manualPose.position.x + vx * manualSubDeltaT,
          y: this.manualPose.position.y + vy * manualSubDeltaT,
          z: this.manualPose.position.z,
        },
        quaternion: quatFromEulerZYX(0, 0, yaw),
      };
      const mounted = this.applySensorMountKinematics(
        t,
        carrierPose,
        { x: vx, y: vy, z: 0 },
        { x: 0, y: 0, z: this.manualYawRate },
        this.manualAccelBody,
        mount
      );
      return {
        frameIndex,
        timestamp: t,
        pose: mounted.sensorPose,
        carrierPose,
        velocityWorld: mounted.sensorVelWorld,
        velocityBody: mounted.sensorVelBody,
        angularVelocityBody: mounted.sensorOmegaBody,
        accelBody: mounted.sensorAccelBody,
        trueImuAccelBias: { x: 0, y: 0, z: 0 },
        trueImuGyroBias: { x: 0, y: 0, z: 0 },
      };
    }

    // 2. Pure rotation mode (in-place yaw sweep — verifies pure rotation & lever-arm Doppler!)
    if (config.mode === 'pure_rotation') {
      const p0 = this.sampledPts[0] ?? { x: 0, y: 0, z: 1.8 };
      const groundZ =
        this.terrainPreset && this.terrainAmplitudeM > 0.01
          ? evaluateTerrainHeight(this.terrainPreset, p0.x, p0.y, this.terrainAmplitudeM)
          : 0;
      const yawRate = Math.max(0.25, config.targetSpeed * 0.08); // rad/s
      const yaw = wrapAnglePi(yawRate * t);
      const carrierPose: Pose6D = {
        position: { x: p0.x, y: p0.y, z: groundZ + p0.z },
        quaternion: quatFromEulerZYX(0, 0, yaw),
      };
      const mounted = this.applySensorMountKinematics(
        t,
        carrierPose,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: yawRate },
        { x: 0, y: 0, z: 0 },
        mount
      );
      return {
        frameIndex,
        timestamp: t,
        pose: mounted.sensorPose,
        carrierPose,
        velocityWorld: mounted.sensorVelWorld,
        velocityBody: mounted.sensorVelBody,
        angularVelocityBody: mounted.sensorOmegaBody,
        accelBody: mounted.sensorAccelBody,
        trueImuAccelBias: { x: 0, y: 0, z: 0 },
        trueImuGyroBias: { x: 0, y: 0, z: 0 },
      };
    }

    // 3. Imported TUM trajectory playback mode
    if (config.mode === 'imported_trajectory' && config.importedTrajectory && config.importedTrajectory.length >= 2) {
      const traj = config.importedTrajectory;
      const t0 = traj[0].timestamp;
      const tQuery = t0 + t;
      let idx = 0;
      while (idx < traj.length - 2 && traj[idx + 1].timestamp < tQuery) idx++;
      const a = traj[idx];
      const b = traj[Math.min(traj.length - 1, idx + 1)];
      const dtSeg = Math.max(1e-4, b.timestamp - a.timestamp);
      const alpha = Math.max(0, Math.min(1, (tQuery - a.timestamp) / dtSeg));
      const pos = vecLerp(a.pose.position, b.pose.position, alpha);
      const q = quatNormalize({
        x: a.pose.quaternion.x + (b.pose.quaternion.x - a.pose.quaternion.x) * alpha,
        y: a.pose.quaternion.y + (b.pose.quaternion.y - a.pose.quaternion.y) * alpha,
        z: a.pose.quaternion.z + (b.pose.quaternion.z - a.pose.quaternion.z) * alpha,
        w: a.pose.quaternion.w + (b.pose.quaternion.w - a.pose.quaternion.w) * alpha,
      });
      const vWorld = vecScale(vecSub(b.pose.position, a.pose.position), 1 / dtSeg);
      const dq = quatNormalize(quatMultiply(quatConjugate(a.pose.quaternion), b.pose.quaternion));
      const eul = eulerZYXFromQuat(dq);
      const omegaBody = { x: eul.x / dtSeg, y: eul.y / dtSeg, z: eul.z / dtSeg };
      const mounted = this.applySensorMountKinematics(t, { position: pos, quaternion: q }, vWorld, omegaBody, { x: 0, y: 0, z: 0 }, mount);
      return {
        frameIndex,
        timestamp: t,
        pose: mounted.sensorPose,
        carrierPose: { position: pos, quaternion: q },
        velocityWorld: mounted.sensorVelWorld,
        velocityBody: mounted.sensorVelBody,
        angularVelocityBody: mounted.sensorOmegaBody,
        accelBody: mounted.sensorAccelBody,
        trueImuAccelBias: { x: 0, y: 0, z: 0 },
        trueImuGyroBias: { x: 0, y: 0, z: 0 },
      };
    }

    // 4. Parametric arc-length continuous-time 6-DOF modes (auto_path, closed_loop, stop_and_go, round_trip, custom_waypoints)
    const speed = Math.max(0.0, config.targetSpeed);
    const eps = 0.02;

    const arcAt = (time: number): number => {
      const tt = Math.max(0, time);
      if (speed < 1e-6) return 0;
      if (config.mode === 'stop_and_go') {
        // Periodic stop-and-go (drives 5s, smoothly stops 2.5s)
        const period = 7.5;
        const cycles = Math.floor(tt / period);
        const rem = tt - cycles * period;
        const movePart = Math.min(rem, 5.0);
        const smoothMove = movePart - (0.35 / Math.PI) * Math.sin((2 * Math.PI * movePart) / 5.0);
        return speed * (cycles * 5.0 + smoothMove);
      }
      if (config.mode === 'round_trip') {
        const leg = Math.max(40, this.totalLength);
        const raw = (speed * tt) % (2 * leg);
        return raw <= leg ? raw : 2 * leg - raw;
      }
      return speed * tt + (speed > 0.5 ? 0.25 * Math.sin(0.45 * tt) : 0);
    };

    const hill = this.terrainPreset && isHillSite(this.terrainPreset) ? this.terrainPreset : null;
    const posAt = (time: number): Vec3 => {
      const p = this.samplePositionAtArcLength(arcAt(time));
      const terrainZ =
        this.terrainPreset && this.terrainAmplitudeM > 0.01
          ? evaluateTerrainHeight(this.terrainPreset, p.x, p.y, this.terrainAmplitudeM)
          : 0;
      const indoor = this.terrainPreset && isIndoorSite(this.terrainPreset);
      const baseZ = config.carrierType === 'uav' && !indoor && !hill ? Math.max(terrainZ + 6.0, terrainZ + p.z) : terrainZ + p.z;
      if (config.enable6DofPitchRoll) {
        const heaveAmp = config.carrierType === 'uav' ? 0.65 : config.carrierType === 'handheld' ? 0.08 : 0.14;
        return {
          x: p.x,
          y: p.y,
          z: baseZ + heaveAmp * Math.sin(0.75 * time) + heaveAmp * 0.4 * Math.cos(1.6 * time),
        };
      }
      return { x: p.x, y: p.y, z: baseZ };
    };

    const pPrev = posAt(t - eps);
    const pCurr = posAt(t);
    const pNext = posAt(t + eps);

    const vWorld = vecScale(vecSub(pNext, pPrev), 1 / (2 * eps));
    const aWorld = vecScale(vecAdd(vecSub(pNext, vecScale(pCurr, 2)), pPrev), 1 / (eps * eps));

    const yawAt = (time: number): number => {
      const a = posAt(time - eps);
      const b = posAt(time + eps);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx * dx + dy * dy < 1e-9) {
        const s0 = this.sampledPts[0] ?? { x: 0, y: 0, z: 0 };
        const s1 = this.sampledPts[1] ?? { x: 1, y: 0, z: 0 };
        return Math.atan2(s1.y - s0.y, s1.x - s0.x);
      }
      return Math.atan2(dy, dx);
    };

    const yawPrev = yawAt(t - eps);
    const yawCurr = yawAt(t);
    const yawNext = yawAt(t + eps);
    const yawRate = wrapAnglePi(yawNext - yawPrev) / (2 * eps);

    let roll = 0;
    let pitch = 0;
    let rollRate = 0;
    let pitchRate = 0;

    // For absolute-height mesh routes use Rz(yaw) Ry(pitch) Rx(roll).
    // The transformed body +Z must coincide with the measured road normal.
    if (hill && config.carrierType !== 'uav') {
      const tilt = (p:Vec3, yaw:number) => {
        const n = evaluateTerrainNormal(hill,p.x,p.y,0);
        const c = Math.cos(yaw), s = Math.sin(yaw);
        return { pitch: Math.atan2(c*n.x+s*n.y,n.z), roll: Math.asin(s*n.x-c*n.y) };
      };
      const before = tilt(pPrev,yawPrev), after = tilt(pNext,yawNext);
      ({pitch,roll} = tilt(pCurr,yawCurr));
      rollRate = (after.roll-before.roll)/(2*eps);
      pitchRate = (after.pitch-before.pitch)/(2*eps);
    } else if (this.terrainPreset && this.terrainAmplitudeM > 0.01 && config.carrierType !== 'uav') {
      const nrm = evaluateTerrainNormal(this.terrainPreset, pCurr.x, pCurr.y, this.terrainAmplitudeM);
      const fwdX = Math.cos(yawCurr), fwdY = Math.sin(yawCurr);
      const leftX = -fwdY, leftY = fwdX;
      pitch = Math.asin(Math.max(-0.45, Math.min(0.45, -(nrm.x * fwdX + nrm.y * fwdY))));
      roll = Math.asin(Math.max(-0.45, Math.min(0.45, nrm.x * leftX + nrm.y * leftY)));
    } else if (config.enable6DofPitchRoll) {
      roll = 0.05 * Math.sin(0.85 * t) - Math.max(-0.1, Math.min(0.1, yawRate * 0.09));
      pitch = -0.035 * Math.cos(0.75 * t);
      rollRate = 0.05 * 0.85 * Math.cos(0.85 * t);
      pitchRate = 0.035 * 0.75 * Math.sin(0.75 * t);
    }

    const qCarrier = quatFromEulerZYX(roll, pitch, yawCurr);
    const qInv = quatConjugate(qCarrier);
    const aCarrierBody = quatRotateVec(qInv, aWorld);

    const qPrev = quatFromEulerZYX(roll - rollRate * eps, pitch - pitchRate * eps, yawPrev);
    const qNext = quatFromEulerZYX(roll + rollRate * eps, pitch + pitchRate * eps, yawNext);
    const dq = quatNormalize(quatMultiply(quatConjugate(qPrev), qNext));
    const eulCheck = eulerZYXFromQuat(dq);
    const omegaCarrierBody: Vec3 = {
      x: eulCheck.x / (2 * eps),
      y: eulCheck.y / (2 * eps),
      z: eulCheck.z / (2 * eps),
    };

    const carrierPose: Pose6D = { position: pCurr, quaternion: qCarrier };
    const mounted = this.applySensorMountKinematics(t, carrierPose, vWorld, omegaCarrierBody, aCarrierBody, mount);

    return {
      frameIndex,
      timestamp: t,
      pose: mounted.sensorPose,
      carrierPose,
      velocityWorld: mounted.sensorVelWorld,
      velocityBody: mounted.sensorVelBody,
      angularVelocityBody: mounted.sensorOmegaBody,
      accelBody: mounted.sensorAccelBody,
      trueImuAccelBias: { x: 0, y: 0, z: 0 },
      trueImuGyroBias: { x: 0, y: 0, z: 0 },
    };
  }

  getPreviewPath(): Vec3[] {
    if (!this.terrainPreset || this.terrainAmplitudeM <= 0.01) return this.sampledPts;
    return this.sampledPts.map((p) => ({
      x: p.x,
      y: p.y,
      z: evaluateTerrainHeight(this.terrainPreset!, p.x, p.y, this.terrainAmplitudeM) + p.z,
    }));
  }

  getTotalLength(): number {
    return this.totalLength;
  }

  static integratePose(pose: Pose6D, vBody: Vec3, omegaBody: Vec3, dt: number): Pose6D {
    const dq = quatFromRotVec(vecScale(omegaBody, dt));
    const vWorld = quatRotateVec(pose.quaternion, vBody);
    return {
      position: vecAdd(pose.position, vecScale(vWorld, dt)),
      quaternion: quatNormalize(quatMultiply(pose.quaternion, dq)),
    };
  }
}

// Legacy compatibility export map for existing modules
export const SCENE_PRESETS = WORLD_PRESET_META;
