import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Play,
  Plus,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { checkAlgorithmDatasetCompatibility, isBridgeAlgorithm, parseAlgorithmParameters } from '../core/algorithmRegistry';
import { ExternalAlgorithmGuide } from './ExternalAlgorithmGuide';
import type {
  AlgorithmPluginEntry,
  AlgorithmRuntimeKind,
  DatasetFieldIntegrity,
  SlamAlgorithmId,
} from '../core/types';
import type { Locale } from '../i18n';

interface AlgorithmHubViewProps {
  locale: Locale;
  plugins: AlgorithmPluginEntry[];
  activeAlgorithmId: SlamAlgorithmId;
  activeExternalPluginId?: string | null;
  activeDatasetIntegrity?: DatasetFieldIntegrity;
  bridgeConnected: boolean;
  onActivateBuiltin: (id: SlamAlgorithmId) => void;
  onActivateExternal?: (plugin: AlgorithmPluginEntry) => void;
  onAddPlugin: (plugin: AlgorithmPluginEntry) => void;
  onDeletePlugin: (id: string) => void;
  onPushPluginToBridge: (plugin: AlgorithmPluginEntry) => Promise<string>;
}

const EN_PLUGIN_COPY: Readonly<Record<string, readonly [string, string, string?]>> = {
  "builtin_p2p_icp": [
    "Point-to-Point ICP (Kabsch SVD)",
    "Geometry-only point-to-point ICP with a Kabsch SVD solution. Uses neither Doppler nor IMU."
  ],
  "builtin_p2pl_icp": [
    "Point-to-Plane ICP (IRLS Gauss–Newton)",
    "Huber-weighted point-to-plane ICP with voxel PCA normals and 6×6 information-matrix diagnostics."
  ],
  "builtin_doppler_ego": [
    "Robust Doppler Ego-Velocity",
    "Reference Cauchy IRLS velocity estimator. Gyroscope data can update attitude; otherwise attitude is fixed. Does not build a map."
  ],
  "builtin_geom_doppler_joint": [
    "Joint Geometry + Doppler SLAM",
    "Joint 6-DOF Gauss–Newton optimization of point-to-plane and FMCW radial velocity factors."
  ],
  "builtin_doppler_dynamic_reject": [
    "Doppler Dynamic Rejection + Joint SLAM",
    "Estimates instantaneous ego-velocity with Cauchy IRLS, rejects high-residual dynamic points, then deskews and registers static points."
  ],
  "builtin_lidar_imu_fusion": [
    "Reference Doppler–IMU (Browser)",
    "The project’s TypeScript reference fuses IMU, geometry and Doppler. It is not the official FMCW-LIO."
  ],
  "builtin_submap_loop_pgo": [
    "Submap, Loop Detection + 6-DOF Pose Graph",
    "Experimental reference Doppler–IMU frontend, keyframe submaps and loop pose-graph optimization."
  ],
  "ref_external_doppler": [
    "Reference Doppler Translation (Python)",
    "Runnable Cauchy IRLS example for fixed-orientation Doppler translation. No IMU fusion or mapping."
  ],
  "external_doppler_icp": [
    "Doppler-ICP (Open3D 0.19)",
    "Runs upstream Open3D Doppler-ICP locally. Produces an odometry trajectory and a PLY accumulated using estimated poses. No loop closure."
  ],
  "external_dynamic_icp": [
    "Dynamic-ICP (JMUWRobotics · NumPy)",
    "Uses the authors’ NumPy backend and Doppler observations. Produces a trajectory and an estimated-pose PLY map."
  ],
  "external_fmcw_lio": [
    "FMCW-LIO (IMRL · Offline ROS 1)",
    "Replays the full sequence through the pinned upstream ROS 1 implementation. Produces optical-centre TUM and estimated-pose PLY."
  ],
  "ext_fast_lio2": [
    "FAST-LIO2 (C++ / ROS 2 External)",
    "Reserved entry. The upstream FAST-LIO2 adapter is not implemented."
  ],
  "ext_kiss_icp_py": [
    "KISS-ICP (Python Local Adapter)",
    "Reserved entry. The upstream KISS-ICP adapter is not implemented."
  ],
  "ext_wasm_simd_reserved": [
    "WASM SIMD / WebGPU ICP Accelerator",
    "Reserved interface. No accelerator is built or deployed.",
    "WASM-ICP [Reserved]"
  ]
};

export const AlgorithmHubView: React.FC<AlgorithmHubViewProps> = ({
  locale,
  plugins,
  activeAlgorithmId,
  activeExternalPluginId,
  activeDatasetIntegrity,
  bridgeConnected,
  onActivateBuiltin,
  onActivateExternal,
  onAddPlugin,
  onDeletePlugin,
  onPushPluginToBridge,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [runtime, setRuntime] = useState<AlgorithmRuntimeKind>('python_local');
  const [command, setCommand] = useState('');
  const [workingDir, setWorkingDir] = useState('.');
  const [usesDoppler, setUsesDoppler] = useState(true);
  const [usesImu, setUsesImu] = useState(false);
  const [paramsJson, setParamsJson] = useState('{}');
  const [notice, setNotice] = useState('');

  const handleCreate = () => {
    if (!name.trim() || !command.trim()) {
      setNotice(locale === 'zh' ? '请填写真实算法名称与可执行 NDJSON 适配器命令。' : 'Provide the actual algorithm name and an executable NDJSON adapter command.');
      return;
    }
    try {
      parseAlgorithmParameters(paramsJson);
    } catch {
      setNotice(locale === 'zh' ? '超参数必须是有效 JSON 对象。' : 'Parameters must be a valid JSON object.');
      return;
    }
    const entry: AlgorithmPluginEntry = {
      id: `custom_${Date.now()}`,
      name: name.trim(),
      shortName: shortName.trim() || name.trim().slice(0, 14),
      version: '1.0.0-custom',
      runtime,
      description: '用户提供的 NDJSON 适配器；使用选中的完整数据集进行本地逐帧运行。',
      command: command.trim(),
      workingDir: workingDir.trim() || '.',
      capabilities: {
        usesDoppler,
        usesImu,
        outputsMap: false,
        outputsVelocity: false,
        outputsDynamicMask: false,
        supportsLoopClosure: false,
      },
      status: runtime === 'wasm_reserved' ? 'unimplemented' : 'requires_bridge',
      customParamsJson: paramsJson,
    };
    onAddPlugin(entry);
    setShowAddForm(false);
    setNotice(`已注册算法插件：${entry.name}（运行方式：${entry.runtime}）`);
  };

  const handleRegisterBridge = async (plugin: AlgorithmPluginEntry) => {
    if (!isBridgeAlgorithm(plugin)) return;
    const msg = await onPushPluginToBridge(plugin);
    setNotice(msg);
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <Cpu className="h-5 w-5 text-cyan-400" />
              {locale === 'zh' ? '可插拔 SLAM 算法中心 (Built-in / Python / C++ / ROS2 / Docker)' : 'Pluggable SLAM Algorithm Hub'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {locale === 'zh'
                ? '内置参考算法在浏览器运行；Doppler-ICP 与 Dynamic-ICP 调用真实本地上游。FMCW-LIO 使用独立的离线 ROS 1 回放，来源和安装命令见各算法说明。'
                : 'Built-in references run in the browser. Doppler-ICP and Dynamic-ICP call real local upstream code; FMCW-LIO uses a separate offline ROS 1 replay. Each integration includes source and setup instructions.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded border px-2.5 py-1 font-mono text-[11px] ${
                bridgeConnected
                  ? 'border-emerald-700 bg-emerald-950/50 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              LOCAL BRIDGE: {bridgeConnected ? 'CONNECTED' : (locale === "en" ? "DISCONNECTED (browser reference algorithms available)" : "DISCONNECTED (浏览器内置算法可用)")}
            </span>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
            >
              <Plus className="h-3.5 w-3.5" />
              {(locale === "en" ? "Register custom algorithm adapter" : "注册自定义算法插件")}
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded border border-cyan-800 bg-cyan-950/40 px-3 py-2 font-mono text-xs text-cyan-200">
            {notice}
          </div>
        )}

        {/* Register Custom External Algorithm Form */}
        {showAddForm && (
          <div className="rounded border border-cyan-700/70 bg-[#0E131D] p-4 space-y-3">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <Wrench className="h-3.5 w-3.5" />
              {(locale === "en" ? "New external adapter (Python / C++ / ROS 2 / Docker)" : "新增外部算法适配器 (Python / C++ / ROS2 / Docker)")}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">{(locale === "en" ? "Algorithm name" : "算法名称")}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={locale === 'zh' ? '真实算法或项目名称' : 'Actual algorithm or project name'} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{(locale === "en" ? "Short name (chart label)" : "简称 (图表标签)")}</span>
                <input value={shortName} onChange={(e) => setShortName(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{(locale === "en" ? "Runtime backend" : "运行后端")}</span>
                <select value={runtime} onChange={(e) => setRuntime(e.target.value as AlgorithmRuntimeKind)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5">
                  <option value="python_local">{(locale === "en" ? "Local Python process (Local Bridge)" : "Python 本地进程 (Local Bridge)")}</option>
                  <option value="cpp_local">{(locale === "en" ? "Local C++ executable (Local Bridge)" : "C++ 本地可执行程序 (Local Bridge)")}</option>
                  <option value="ros_docker">{(locale === "en" ? "ROS / Docker (requires a user-supplied NDJSON wrapper)" : "ROS / Docker（需要用户提供 NDJSON 包装器）")}</option>
                </select>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-400">{(locale === "en" ? "NDJSON adapter command (paths relative to --exec-dir)" : "NDJSON 适配器命令（路径相对 --exec-dir）")}</span>
                <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="python3 path/to/your_ndjson_adapter.py" className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{(locale === "en" ? "Working directory (relative to --exec-dir)" : "工作目录（相对 --exec-dir）")}</span>
                <input value={workingDir} onChange={(e) => setWorkingDir(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={usesDoppler} onChange={(e) => setUsesDoppler(e.target.checked)} />
                <span>{(locale === "en" ? "Use FMCW Doppler measurements" : "使用 FMCW Doppler 速度")}</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={usesImu} onChange={(e) => setUsesImu(e.target.checked)} />
                <span>{(locale === "en" ? "Use IMU measurements" : "使用 IMU 惯导数据")}</span>
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">{(locale === "en" ? "Parameter JSON" : "超参数 JSON")}</span>
              <textarea rows={3} value={paramsJson} onChange={(e) => setParamsJson(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[11px]" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddForm(false)} className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300">
                {(locale === "en" ? "Cancel" : "取消")}
              </button>
              <button type="button" onClick={handleCreate} className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950">
                {(locale === "en" ? "Save and register" : "保存并注册")}
              </button>
            </div>
          </div>
        )}

        {/* Plugin Cards Grid */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {plugins.map((plugin) => {
            const isBuiltin = plugin.runtime === 'builtin_ts' && plugin.builtinId;
            const isActive = isBuiltin ? !activeExternalPluginId && plugin.builtinId === activeAlgorithmId : plugin.id === activeExternalPluginId;
            const compat = activeDatasetIntegrity ? checkAlgorithmDatasetCompatibility(plugin, activeDatasetIntegrity, locale) : null;
            const offline = plugin.status === 'requires_offline';

            return (
              <div
                key={plugin.id}
                className={`flex flex-col justify-between rounded border p-4 ${
                  isActive
                    ? 'border-cyan-500 bg-cyan-950/20'
                    : 'border-slate-800 bg-[#0E131D]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{(locale === 'en' && EN_PLUGIN_COPY[plugin.id]?.[0]) || plugin.name}</h3>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-400">
                        <span>{(locale === 'en' && EN_PLUGIN_COPY[plugin.id]?.[2]) || plugin.shortName}</span>
                        <span>·</span>
                        <span>v{plugin.version}</span>
                        <span>·</span>
                        <span className="text-cyan-400">{plugin.runtime}</span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                        plugin.status === 'ready'
                          ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300'
                          : plugin.status === 'requires_bridge' || offline
                          ? 'border-amber-700 bg-amber-950/50 text-amber-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {plugin.status === 'ready'
                        ? 'BROWSER'
                        : plugin.status === 'requires_bridge'
                        ? 'LOCAL NDJSON'
                        : offline ? 'OFFLINE ROS'
                        : 'UNIMPLEMENTED'}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{(locale === 'en' && EN_PLUGIN_COPY[plugin.id]?.[1]) || plugin.description}</p>

                  {/* Capability Declarations */}
                  <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px]">
                    {[
                      { label: 'Doppler', on: plugin.capabilities.usesDoppler },
                      { label: 'IMU', on: plugin.capabilities.usesImu },
                      { label: isBuiltin ? 'Map' : 'PLY file', on: plugin.capabilities.outputsMap },
                      { label: 'Vel', on: plugin.capabilities.outputsVelocity },
                      { label: 'DynMask', on: plugin.capabilities.outputsDynamicMask },
                      { label: 'LoopPGO', on: plugin.capabilities.supportsLoopClosure },
                    ].map((c) => (
                      <span
                        key={c.label}
                        className={`rounded border px-1.5 py-0.5 ${
                          c.on
                            ? 'border-cyan-800/80 bg-cyan-950/40 text-cyan-300'
                            : 'border-slate-800 bg-slate-900/40 text-slate-600'
                        }`}
                      >
                        {c.label}
                      </span>
                    ))}
                  </div>

                  {plugin.command && (
                    <div className="mt-2.5 rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Terminal className="h-3 w-3" />
                        <span>{plugin.workingDir ?? './bridge'}</span>
                      </div>
                      <div className="mt-0.5 break-all text-cyan-300">$ {plugin.command}</div>
                    </div>
                  )}

                  {compat && compat.warnings.length > 0 && (
                    <div className="mt-2.5 rounded border border-amber-800/70 bg-amber-950/30 px-2 py-1.5 text-[11px] text-amber-200">
                      <AlertTriangle className="mr-1 inline h-3 w-3 text-amber-400" />
                      {!compat.compatible && <strong className="mr-1">{locale === 'zh' ? '当前数据不可运行：' : 'Dataset cannot run: '}</strong>}
                      {compat.warnings.join(' ')}
                    </div>
                  )}
                  <ExternalAlgorithmGuide pluginId={plugin.id} locale={locale} compact />
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                  {isBuiltin && plugin.builtinId ? (
                    <button
                      type="button"
                      onClick={() => onActivateBuiltin(plugin.builtinId!)}
                      className={`flex items-center gap-1.5 rounded px-3 py-1 text-xs font-semibold ${
                        isActive
                          ? 'bg-emerald-700/80 text-white'
                          : 'bg-cyan-600 text-slate-950 hover:bg-cyan-500'
                      }`}
                    >
                      {isActive ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isActive ? (locale === "en" ? "Active" : "当前已激活") : (locale === "en" ? "Activate in Simulation" : "在三维工作台激活")}
                    </button>
                  ) : isBridgeAlgorithm(plugin) || offline ? (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={!onActivateExternal}
                        onClick={() => onActivateExternal?.(plugin)}
                        className="rounded bg-cyan-700 px-3 py-1 text-xs text-white disabled:opacity-40">
                        {isActive ? (locale === "en" ? "External adapter selected" : "已选中外部适配器") : offline ? (locale === "en" ? "View offline replay and import" : "查看离线运行与导入") : (locale === "en" ? "Select and open replay" : "选中并打开数据集运行")}
                      </button>
                      {!offline && <button type="button" disabled={!bridgeConnected}
                        onClick={() => handleRegisterBridge(plugin)}
                        className="rounded border border-amber-600/70 px-2 py-1 text-xs text-amber-200 disabled:opacity-40">
                        {(locale === "en" ? "Register" : "推送注册")}
                      </button>}
                    </div>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-500">{(locale === "en" ? "Reserved interface · not implemented" : "预留接口 · 未实现")}</span>
                  )}

                  {plugin.id.startsWith('custom_') && (
                    <button
                      type="button"
                      onClick={() => onDeletePlugin(plugin.id)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-950 hover:text-rose-400"
                      title={(locale === "en" ? "Remove custom adapter" : "删除自定义插件")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
