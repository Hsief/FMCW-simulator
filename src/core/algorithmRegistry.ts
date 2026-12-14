/**
 * Pluggable Algorithm Hub Registry & Capability Declaration Engine.
 * Manages:
 *  1. Built-in JS/TS reference algorithms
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
    description: '本项目 Cauchy IRLS 多普勒平移速度参考估计器。可用 IMU 陀螺仪积分姿态；无 IMU 时保持姿态，不是完整建图或官方上游实现。',
    capabilities: {
      usesDoppler: true,
      usesImu: true,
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
    name: 'Reference Doppler–IMU（浏览器参考实现）',
    shortName: 'Ref. Doppler–IMU',
    version: '1.3.0',
    runtime: 'builtin_ts',
    description: '本项目 TypeScript 参考融合实现，使用 IMU、几何及 Doppler；不是官方 FMCW-LIO 代码复现。',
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
    description: '本项目参考 Doppler–IMU 前端、关键帧子图与回环位姿图实验实现。',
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
  {
    id: 'ref_external_doppler',
    name: 'Reference Doppler Translation (Python)',
    shortName: 'Ref. Doppler [Py]',
    version: '2.0.0',
    runtime: 'python_local',
    description: '可运行的纯 Python Cauchy IRLS 多普勒平移里程计示例。固定姿态，不融合 IMU、不建图；不是官方 FMCW-LIO 或 DICP。',
    command: 'python3 bridge/sample_external_slam.py',
    workingDir: '.',
    outputDir: './outputs/reference_doppler',
    capabilities: { usesDoppler: true, usesImu: false, outputsMap: false, outputsVelocity: true, outputsDynamicMask: false, supportsLoopClosure: false },
    status: 'requires_bridge',
  },
  {
    id: 'external_doppler_icp',
    name: 'Doppler-ICP (Open3D 0.19)',
    shortName: 'Doppler-ICP',
    version: '1.0.0-adapter',
    runtime: 'python_local',
    description: '调用官方 Open3D TransformationEstimationForDopplerICP；本地真实配准与里程计。PLY 按估计位姿累积，速度由位姿差分获得，无回环优化。',
    command: 'python3 integrations/fmcw_adapter.py --algorithm doppler_icp',
    workingDir: '.',
    outputDir: './outputs/doppler_icp',
    customParamsJson: JSON.stringify({ output_map: 'outputs/doppler_icp/map.ply', output_manifest: 'outputs/doppler_icp/map.ply.run.json', map_voxel_size: 0.15, sensor_id: 'fmcw_main', config: {} }, null, 2),
    capabilities: { usesDoppler: true, usesImu: false, outputsMap: true, outputsVelocity: true, outputsDynamicMask: false, supportsLoopClosure: false },
    status: 'requires_bridge',
  },
  {
    id: 'external_dynamic_icp',
    name: 'Dynamic-ICP (JMUWRobotics · NumPy)',
    shortName: 'Dynamic-ICP',
    version: '1.0.0-adapter',
    runtime: 'python_local',
    description: '调用作者 Dynamic-ICP 的 NumPy 后端与 Doppler 观测；PLY 按估计位姿累积，速度由位姿差分获得。不会替换为本项目的动态点剔除参考算法。',
    command: 'python3 integrations/fmcw_adapter.py --algorithm dynamic_icp',
    workingDir: '.',
    outputDir: './outputs/dynamic_icp',
    customParamsJson: JSON.stringify({ output_map: 'outputs/dynamic_icp/map.ply', output_manifest: 'outputs/dynamic_icp/map.ply.run.json', map_voxel_size: 0.15, sensor_id: 'fmcw_main', config: {} }, null, 2),
    capabilities: { usesDoppler: true, usesImu: false, outputsMap: true, outputsVelocity: true, outputsDynamicMask: false, supportsLoopClosure: false },
    status: 'requires_bridge',
  },
  {
    id: 'external_fmcw_lio',
    name: 'FMCW-LIO (IMRL · 离线 ROS 1)',
    shortName: 'FMCW-LIO [ROS 1]',
    version: '1.0.0-adapter',
    runtime: 'ros_docker',
    description: '固定版本官方 IMRL/FMCW-LIO 的完整序列离线 ROS 1 回放。输出光心 TUM 与按估计位姿累积的 PLY；需要已编译的上游环境，不提供同步 NDJSON 在线执行。',
    workingDir: '.',
    outputDir: './outputs/fmcw_lio',
    capabilities: {
      usesDoppler: true,
      usesImu: true,
      outputsMap: true,
      outputsVelocity: false,
      outputsDynamicMask: false,
      supportsLoopClosure: false,
    },
    status: 'requires_offline',
  },
  {
    id: 'ext_fast_lio2',
    name: 'FAST-LIO2 (C++ / ROS2 External)',
    shortName: 'FAST-LIO2 [C++]',
    version: '1.0.0-ext',
    runtime: 'cpp_local',
    description: '官方 FAST-LIO2 适配尚未提供；不是随项目附带的可运行基线。',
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
    status: 'unimplemented',
  },
  {
    id: 'ext_kiss_icp_py',
    name: 'KISS-ICP (Python Local Adapter)',
    shortName: 'KISS-ICP [Py]',
    version: '1.1.0-ext',
    runtime: 'python_local',
    description: '官方 KISS-ICP 适配尚未提供；本项目 Doppler 示例不代表 KISS-ICP。',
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
    status: 'unimplemented',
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

export interface ExternalAlgorithmSetup {
  upstreamUrl: string;
  upstreamRevision: string;
  installCommand: string;
  offlineCommand: string;
  requirements: { zh: string; en: string };
  outputs: { zh: string; en: string };
}

const pythonInstallCommand = 'python3 -m venv .venv\nsource .venv/bin/activate\nGIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt';
const icpSetup = (algorithm: 'doppler_icp' | 'dynamic_icp', upstreamUrl: string, upstreamRevision: string): ExternalAlgorithmSetup => ({
  upstreamUrl, upstreamRevision,
  installCommand: pythonInstallCommand,
  offlineCommand: `python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/${algorithm}/estimated.tum --command "python3 integrations/fmcw_adapter.py --algorithm ${algorithm}" --params integrations/configs/${algorithm}.json --artifact outputs/${algorithm}/map.ply --artifact outputs/${algorithm}/map.ply.run.json`,
  requirements: {
    zh: 'Python 3.11+、已安装的固定版本依赖、完整序列与实际 Doppler 观测。浏览器桥接服务也须在同一个 Python 环境启动。',
    en: 'Python 3.11+, pinned dependencies, a complete sequence and measured Doppler. Start the local bridge in the same Python environment.',
  },
  outputs: {
    zh: `outputs/${algorithm}/estimated.tum、map.ply 与运行清单。PLY 是按上游估计位姿累积的点云，不含回环优化；网页桥接只回传轨迹，地图文件保存在本机。`,
    en: `outputs/${algorithm}/estimated.tum, map.ply and run manifests. The PLY accumulates scans using upstream estimated poses, without loop closure. The bridge returns trajectories; map files remain local.`,
  },
});

/** Upstream provenance and executable instructions; these are never browser substitute solvers. */
export const EXTERNAL_ALGORITHM_SETUPS: Record<string, ExternalAlgorithmSetup> = {
  external_doppler_icp: icpSetup('doppler_icp', 'https://github.com/isl-org/Open3D/tree/v0.19.0', 'Open3D v0.19.0'),
  external_dynamic_icp: icpSetup('dynamic_icp', 'https://github.com/JMUWRobotics/Dynamic-ICP/tree/4e01713e6c74df20dd1ce9c7bebad268f1f96168', '4e01713e6c74df20dd1ce9c7bebad268f1f96168'),
  external_fmcw_lio: {
    upstreamUrl: 'https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e',
    upstreamRevision: '5c21d1bef29a63946c2ef556dc0882fb7868c57e',
    installCommand: '',
    offlineCommand: 'python3 integrations/run_fmcw_lio.py --input recording.fmcw4d.json --output-dir outputs/fmcw_lio --upstream-dir /path/to/FMCW-LIO',
    requirements: {
      zh: '已编译的固定版本 FMCW-LIO、ROS 1 环境、Doppler、逐点时间与 IMU。需满足上游初始化条件，并为最后回波保留后续 IMU。',
      en: 'A built pinned FMCW-LIO checkout, ROS 1, Doppler, per-point times and IMU. Upstream initialization and IMU coverage after the final return are required.',
    },
    outputs: {
      zh: 'estimated.tum 是转换后的 LiDAR 光心位姿；map.ply 按该估计位姿累积。results/estimated.tum 保留上游原始 IMU/body 位姿。仅本地文件输出，可把光心 TUM 导回网页。',
      en: 'estimated.tum contains converted LiDAR optical-centre poses; map.ply accumulates scans with those estimates. results/estimated.tum preserves original upstream IMU/body poses. Import the optical-centre TUM into the browser.',
    },
  },
};

export function isBridgeAlgorithm(plugin: AlgorithmPluginEntry): boolean {
  return plugin.runtime !== 'builtin_ts' && plugin.runtime !== 'wasm_reserved'
    && plugin.status === 'requires_bridge' && !!plugin.command?.trim();
}

export function parseAlgorithmParameters(json: string): Record<string, unknown> {
  const parameters: unknown = JSON.parse(json);
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) {
    throw new Error('Algorithm parameters must be a JSON object');
  }
  const inspect = (value: unknown): void => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Algorithm parameters must contain finite numbers');
    if (value && typeof value === 'object') Object.values(value).forEach(inspect);
  };
  inspect(parameters);
  return parameters as Record<string, unknown>;
}

/** Evaluate compatibility between an algorithm plugin and a dataset's actual available sensor channels */
export function checkAlgorithmDatasetCompatibility(
  plugin: AlgorithmPluginEntry,
  integrity: DatasetFieldIntegrity,
  locale: 'zh' | 'en' = 'zh',
): { compatible: boolean; warnings: string[] } {
  const warnings: string[] = [];
  const t = (zh: string, en: string) => locale === 'zh' ? zh : en;
  if (plugin.status === 'unimplemented') {
    return { compatible: false, warnings: [t('该适配器或加速模块尚未实现，当前不能运行。', 'This adapter or accelerator is not implemented.')] };
  }
  const external = plugin.runtime !== 'builtin_ts';
  let compatible = true;
  if (!integrity.hasXyz) {
    compatible = false;
    warnings.push(t('当前数据集缺少点坐标，无法执行配准或测速。', 'Point coordinates are missing; registration or velocity estimation cannot run.'));
  }
  if (plugin.capabilities.usesDoppler && !integrity.hasDoppler) {
    if (external || plugin.builtinId === 'doppler_ego') compatible = false;
    warnings.push(external
      ? t('该外部算法需要实际 Doppler 观测；缺失时拒绝运行，ToF 的零占位值不能代替测量。', 'This external algorithm requires measured Doppler. Missing Doppler is rejected; ToF zero placeholders are not measurements.')
      : t('当前数据集缺失 Doppler 观测，无法获得速度约束。可选择几何 ICP 基线。', 'Measured Doppler is missing, so velocity constraints are unavailable. A geometric ICP baseline can be selected.'));
  }
  if (plugin.capabilities.usesImu && !integrity.hasImu) {
    if (external) compatible = false;
    warnings.push(external
      ? t('该外部算法需要 IMU；每个非初始帧区间须包含 IMU 观测，不能自动降级。', 'This external algorithm requires IMU samples in every noninitial frame interval; it cannot silently degrade.')
      : plugin.builtinId === 'doppler_ego'
        ? t('缺少 IMU 陀螺观测：本参考估计器保持姿态，仅积分 Doppler 平移速度。', 'Without IMU gyroscope observations, this reference holds orientation fixed and integrates Doppler translation only.')
        : t('当前数据集无 IMU 观测；本内置参考实现不使用 IMU 先验。', 'This built-in reference runs without an IMU prior because IMU observations are unavailable.'));
  }
  if (plugin.id === 'external_fmcw_lio' && !integrity.hasPerPointTimestamp) {
    compatible = false;
    warnings.push(t('FMCW-LIO 离线回放需要逐点采样时间，当前数据集未提供。', 'FMCW-LIO offline replay requires per-point acquisition times, which this dataset lacks.'));
  }
  return { compatible, warnings };
}

export function getBuiltinPluginById(id: SlamAlgorithmId): AlgorithmPluginEntry {
  return (
    DEFAULT_ALGORITHM_PLUGINS.find((p) => p.builtinId === id) ??
    DEFAULT_ALGORITHM_PLUGINS[0]
  );
}
