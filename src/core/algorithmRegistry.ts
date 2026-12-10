/**
 * Pluggable Algorithm Hub Registry & Capability Declaration Engine.
 * Manages:
 *  1. Built-in JS/TS verified baseline & advanced FMCW-SLAM algorithms (7 real algorithms)
 *  2. Python Local Algorithm plugins (executed via Local Bridge Service)
 *  3. C++ Local Executable / Service plugins (e.g., FMCW-LIO, FAST-LIO2, KISS-ICP)
 *  4. ROS1 / ROS2 / Docker external algorithm containers
 *  5. Reserved WASM acceleration adapter slot (explicitly marked unimplemented)
 */

import type { AlgorithmPluginEntry, DatasetFieldIntegrity, SlamAlgorithmId } from './types';

export const DEFAULT_ALGORITHM_PLUGINS: AlgorithmPluginEntry[] = [
  {
    id: 'builtin_p2p_icp',
    builtinId: 'p2p_icp',
    name: 'Point-to-Point ICP (Kabsch SVD)',
    shortName: 'P2P-ICP',
    version: '1.2.0',
    runtime: 'builtin_ts',
    description: '纯几何点到点 ICP 基线算法（Kabsch 3×3 SVD 闭式解），不使用 Doppler 或 IMU。',
    capabilities: {
      usesDoppler: false,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: false,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_p2pl_icp',
    builtinId: 'p2pl_icp',
    name: 'Point-to-Plane ICP (IRLS Gauss-Newton)',
    shortName: 'P2Pl-ICP',
    version: '1.2.0',
    runtime: 'builtin_ts',
    description: '局部体素 PCA 法向量估计与 Huber 鲁棒加权点到面 ICP，提供 6×6 信息矩阵特征值分析。',
    capabilities: {
      usesDoppler: false,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: false,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_doppler_ego',
    builtinId: 'doppler_ego',
    name: 'Doppler 鲁棒最小二乘自运动测速',
    shortName: 'Doppler-Ego',
    version: '1.2.0',
    runtime: 'builtin_ts',
    description: '基于 FMCW 径向多普勒方程 d·v_ego = -v_d 的 Cauchy IRLS 3D 平移速度估计，破除纯几何退化。',
    capabilities: {
      usesDoppler: true,
      usesImu: false,
      outputsMap: false,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_geom_doppler_joint',
    builtinId: 'geom_doppler_joint',
    name: '几何 + Doppler 联合优化 SLAM',
    shortName: 'Geom+Doppler',
    version: '1.2.0',
    runtime: 'builtin_ts',
    description: '在 6-DOF 高斯牛顿正规方程中同时耦合 Point-to-Plane 几何因子与 FMCW 径向速度因子。',
    capabilities: {
      usesDoppler: true,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_doppler_dynamic_reject',
    builtinId: 'doppler_dynamic_reject',
    name: 'Doppler 动态点剔除 + 联合 SLAM',
    shortName: 'DynReject+SLAM',
    version: '1.2.0',
    runtime: 'builtin_ts',
    description: '先用 Cauchy IRLS 估计瞬时自速度并剔除高多普勒残差动态点，再执行静态点去畸变与联合配准。',
    capabilities: {
      usesDoppler: true,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_lidar_imu_fusion',
    builtinId: 'lidar_imu_fusion',
    name: 'FMCW LiDAR-IMU 紧耦合融合 (FMCW-LIO)',
    shortName: 'FMCW-LIO',
    version: '1.3.0',
    runtime: 'builtin_ts',
    description: 'IMU 陀螺仪/加速度计中值预积分先验 + 外参变换 + 动态剔除 + 几何-多普勒紧耦合优化。',
    capabilities: {
      usesDoppler: true,
      usesImu: true,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'ready',
  },
  {
    id: 'builtin_submap_loop_pgo',
    builtinId: 'submap_loop_pgo',
    name: '局部子图 + 回环检测 + 6-DOF 位姿图优化',
    shortName: 'Submap+Loop+PGO',
    version: '1.3.0',
    runtime: 'builtin_ts',
    description: '完整前端 FMCW-LIO + 关键帧滑窗子图 + 空间回环匹配 + 全局 6-DOF 位姿图优化(PGO)。',
    capabilities: {
      usesDoppler: true,
      usesImu: true,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: true,
    },
    status: 'ready',
  },
  // External research algorithms via Local Bridge Service (honestly marked requires_bridge!)
  {
    id: 'ext_fmcw_lio_cpp',
    name: 'FMCW-LIO (C++ / ROS2 External Node)',
    shortName: 'FMCW-LIO [C++]',
    version: '2.0.0-ext',
    runtime: 'ros_docker',
    description: '外部 C++ / ROS2 FMCW-LIO 节点，通过本地桥接服务接收二进制点云流与 IMU 话题并返回 6-DOF 位姿。',
    command: 'ros2 launch fmcw_lio mapping.launch.py use_doppler:=true',
    workingDir: '~/workspaces/fmcw_lio_ws',
    outputDir: './outputs/fmcw_lio',
    capabilities: {
      usesDoppler: true,
      usesImu: true,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'requires_bridge',
  },
  {
    id: 'ext_fast_lio2',
    name: 'FAST-LIO2 (C++ / ROS2 External)',
    shortName: 'FAST-LIO2 [C++]',
    version: '1.0.0-ext',
    runtime: 'cpp_local',
    description: '紧耦合迭代卡尔曼滤波 ikd-Tree LiDAR-IMU 里程计（无 Doppler 通道），通过本地桥接执行。',
    command: './build/fastlio_mapping --config config/fmcw_studio.yaml',
    workingDir: '~/workspaces/fast_lio2',
    outputDir: './outputs/fast_lio2',
    capabilities: {
      usesDoppler: false,
      usesImu: true,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: false,
      supportsLoopClosure: false,
    },
    status: 'requires_bridge',
  },
  {
    id: 'ext_kiss_icp_py',
    name: 'KISS-ICP (Python Local Adapter)',
    shortName: 'KISS-ICP [Py]',
    version: '1.1.0-ext',
    runtime: 'python_local',
    description: '自适应阈值恒速模型纯几何点云里程计（Python 本地进程，无需 Doppler/IMU）。',
    command: 'python3 bridge/example_python_algo.py --mode kiss_icp',
    workingDir: './bridge',
    outputDir: './outputs/kiss_icp',
    capabilities: {
      usesDoppler: false,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: false,
      supportsLoopClosure: false,
    },
    status: 'requires_bridge',
  },
  {
    id: 'ext_wasm_simd_reserved',
    name: 'WASM SIMD / WebGPU ICP Accelerator',
    shortName: 'WASM-ICP [预留]',
    version: '0.0.0-spec',
    runtime: 'wasm_reserved',
    description: '预留的 WebAssembly SIMD / WebGPU 加速求解器接口（尚未编译部署，当前明确标识为未实现）。',
    capabilities: {
      usesDoppler: true,
      usesImu: false,
      outputsMap: true,
      outputsVelocity: true,
      outputsDynamicMask: true,
      supportsLoopClosure: false,
    },
    status: 'unimplemented',
  },
];

/** Evaluate compatibility between an algorithm plugin and a dataset's actual available sensor channels */
export function checkAlgorithmDatasetCompatibility(
  plugin: AlgorithmPluginEntry,
  integrity: DatasetFieldIntegrity
): { compatible: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (plugin.status === 'unimplemented') {
    return { compatible: false, warnings: ['该加速模块当前标识为未实现。'] };
  }
  if (plugin.capabilities.usesDoppler && !integrity.hasDoppler) {
    warnings.push('当前数据集缺失 Doppler 字段：使用 Doppler 的算法将无法获得速度约束，建议改用 P2Pl-ICP 或开启模式 C 重扫描。');
  }
  if (plugin.capabilities.usesImu && !integrity.hasImu) {
    warnings.push('当前数据集未包含 IMU 数据：LiDAR-IMU 融合算法将自动退化为无 IMU 先验模式。');
  }
  return {
    compatible: !(plugin.builtinId === 'doppler_ego' && !integrity.hasDoppler),
    warnings,
  };
}

export function getBuiltinPluginById(id: SlamAlgorithmId): AlgorithmPluginEntry {
  return (
    DEFAULT_ALGORITHM_PLUGINS.find((p) => p.builtinId === id) ??
    DEFAULT_ALGORITHM_PLUGINS[0]
  );
}
