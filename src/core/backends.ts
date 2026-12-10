/**
 * WorldBackend & SensorBackend Architecture.
 *
 * Provides a clean, uniform contract separating world simulation & sensor generation from
 * SLAM estimation and UI panels. Supports:
 * 1. Local Three.js PBR + Rapier3D Rigid-Body World + three-mesh-bvh FMCW LiDAR (active, ready)
 * 2. Custom Imported 3D Model World (GLTF/GLB/OBJ -> synchronized Trimesh + MeshBVH, ready)
 * 3. Reconstructed Surfel World (Mode C / Mode D real-point-cloud rescanning, ready)
 * 4. External CARLA / Unreal Engine Adapter (honestly reports requires_bridge / disconnected unless bridge streams)
 * 5. External NVIDIA Isaac Sim Adapter (honestly reports requires_bridge / disconnected unless bridge streams)
 */

import type {
  FmcwLidarConfig,
  GroundTruthState,
  ImuSample,
  LidarPoint,
  ObjectStateAtTime,
  PhysicsTelemetry,
  ScenePresetId,
  WorldBackendId,
  WorldDimensionsConfig,
  WorldEnvironmentConfig,
} from './types';

export interface WorldBackendDescriptor {
  id: WorldBackendId;
  nameZh: string;
  nameEn: string;
  engineLabel: string;
  status: 'ready' | 'requires_bridge' | 'connected';
  descriptionZh: string;
  descriptionEn: string;
  capabilities: {
    rigidBodyPhysics: boolean;
    meshBvhLidar: boolean;
    interactiveDriving: boolean;
    customGltfImport: boolean;
    externalStream: boolean;
  };
  endpointPlaceholder?: string;
}

export interface WorldBackend {
  readonly descriptor: WorldBackendDescriptor;
  isAvailable(bridgeConnected: boolean): boolean;
  getStatusLabel(locale: 'zh' | 'en', bridgeConnected: boolean): string;
}

export interface SensorBackend {
  readonly id: string;
  readonly raycastEngine: 'three_mesh_bvh_hybrid' | 'surfel_bvh' | 'external_rpc_stream';
  readonly supportsDoppler: boolean;
  readonly supportsImu: boolean;
  describe(locale: 'zh' | 'en'): string;
}

export interface ExternalWorldBridgeConfig {
  backendId: 'carla_bridge' | 'isaac_sim_bridge';
  host: string;
  port: number;
  mapName: string;
  lidarTopic: string;
  imuTopic: string;
  controlTopic: string;
}

export interface BackendStepSnapshot {
  backendId: WorldBackendId;
  scenePreset: ScenePresetId;
  worldDims: WorldDimensionsConfig;
  environment: WorldEnvironmentConfig;
  egoTruth: GroundTruthState;
  dynamicStates: ObjectStateAtTime[];
  physicsTelemetry: PhysicsTelemetry | null;
  scan: LidarPoint[];
  imuSamples: ImuSample[];
  lidarConfig: FmcwLidarConfig;
}

export const WORLD_BACKEND_CATALOG: WorldBackendDescriptor[] = [
  {
    id: 'local_three_rapier',
    nameZh: '本地 Three.js PBR + Rapier3D 物理引擎',
    nameEn: 'Local Three.js PBR + Rapier3D Physics',
    engineLabel: 'Three.js + Rapier3D + three-mesh-bvh',
    status: 'ready',
    descriptionZh: '内置高保真 PBR 开放世界、120Hz 刚体物理与 CCD 碰撞、三角网格 BVH 实时 FMCW 扫描',
    descriptionEn: 'Built-in PBR open world, 120Hz Rapier3D rigid-body physics with CCD, and triangle-mesh BVH FMCW LiDAR',
    capabilities: {
      rigidBodyPhysics: true,
      meshBvhLidar: true,
      interactiveDriving: true,
      customGltfImport: true,
      externalStream: false,
    },
  },
  {
    id: 'custom_mesh_world',
    nameZh: '自定义 GLTF/GLB/OBJ 三维资产世界',
    nameEn: 'Custom GLTF/GLB/OBJ Asset World',
    engineLabel: 'GLTF/OBJ -> Trimesh + MeshBVH',
    status: 'ready',
    descriptionZh: '导入本地三维模型与 Poly Haven/ambientCG 资产，自动同步生成物理碰撞网格与雷达扫描 BVH',
    descriptionEn: 'Import local 3D models & Poly Haven/ambientCG assets with synchronized Rapier trimesh and MeshBVH scanning',
    capabilities: {
      rigidBodyPhysics: true,
      meshBvhLidar: true,
      interactiveDriving: true,
      customGltfImport: true,
      externalStream: false,
    },
  },
  {
    id: 'surfel_world',
    nameZh: '真实点云 Surfel 重建世界 (Mode C/D)',
    nameEn: 'Reconstructed Surfel World (Mode C/D)',
    engineLabel: 'Surfel-BVH + Mixed Reality',
    status: 'ready',
    descriptionZh: '基于真实 FMCW/LiDAR 点云重建 Surfel 表面并叠加动态物理实体执行混合现实重扫描',
    descriptionEn: 'Rescan reconstructed real-world surfels with optional mixed-reality dynamic targets',
    capabilities: {
      rigidBodyPhysics: true,
      meshBvhLidar: true,
      interactiveDriving: true,
      customGltfImport: false,
      externalStream: false,
    },
  },
  {
    id: 'carla_bridge',
    nameZh: 'CARLA / Unreal Engine 外部仿真桥接',
    nameEn: 'CARLA / Unreal Engine External Bridge',
    engineLabel: 'CARLA PythonAPI / Bridge RPC',
    status: 'requires_bridge',
    descriptionZh: '通过本地桥接服务对接真实 CARLA (0.9.15+) 仿真器；未连接桥接时诚实显示离线状态，绝不伪造连接',
    descriptionEn: 'Connects to real CARLA (0.9.15+) via local bridge; honestly reports disconnected when bridge is offline',
    capabilities: {
      rigidBodyPhysics: true,
      meshBvhLidar: true,
      interactiveDriving: true,
      customGltfImport: false,
      externalStream: true,
    },
    endpointPlaceholder: 'carla://127.0.0.1:2000 (via http://127.0.0.1:8765/api/world/carla)',
  },
  {
    id: 'isaac_sim_bridge',
    nameZh: 'NVIDIA Isaac Sim / Omniverse 桥接',
    nameEn: 'NVIDIA Isaac Sim / Omniverse Bridge',
    engineLabel: 'Isaac Sim ROS2 / gRPC Bridge',
    status: 'requires_bridge',
    descriptionZh: '通过本地桥接对接 NVIDIA Isaac Sim RTX LiDAR 与 PhysX 流；未运行本地桥接时明确提示需要配置',
    descriptionEn: 'Connects to NVIDIA Isaac Sim RTX LiDAR & PhysX via local bridge; clearly shows setup required when offline',
    capabilities: {
      rigidBodyPhysics: true,
      meshBvhLidar: true,
      interactiveDriving: true,
      customGltfImport: false,
      externalStream: true,
    },
    endpointPlaceholder: 'ros2://isaac_sim/fmcw_lidar (via http://127.0.0.1:8765/api/world/isaac)',
  },
];

export function getWorldBackendDescriptor(id: WorldBackendId): WorldBackendDescriptor {
  return WORLD_BACKEND_CATALOG.find((b) => b.id === id) ?? WORLD_BACKEND_CATALOG[0];
}

export function createDefaultExternalBridgeConfig(
  backendId: 'carla_bridge' | 'isaac_sim_bridge'
): ExternalWorldBridgeConfig {
  if (backendId === 'carla_bridge') {
    return {
      backendId,
      host: '127.0.0.1',
      port: 2000,
      mapName: 'Town10HD_Opt',
      lidarTopic: '/carla/ego_vehicle/fmcw_lidar',
      imuTopic: '/carla/ego_vehicle/imu',
      controlTopic: '/carla/ego_vehicle/vehicle_control_cmd',
    };
  }
  return {
    backendId,
    host: '127.0.0.1',
    port: 50051,
    mapName: 'Isaac/Environments/Simple_Warehouse/full_warehouse.usd',
    lidarTopic: '/isaac/rtx_fmcw_lidar/points',
    imuTopic: '/isaac/imu/data',
    controlTopic: '/isaac/cmd_vel',
  };
}
