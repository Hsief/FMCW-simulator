import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Copy,
  Cpu,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { SLAM_ALGORITHM_LIST } from '../core/slam/algorithms';
import type {
  FrameEvaluation,
  MotionPattern,
  SceneObject,
  SequenceMetricsSummary,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  SlamOutput,
} from '../core/types';
import { t, type Locale } from '../i18n';

interface RightSlamPanelProps {
  locale: Locale;
  algorithmId: SlamAlgorithmId;
  onSelectAlgorithm: (id: SlamAlgorithmId) => void;
  slamParams: SlamAlgorithmParams;
  onChangeSlamParams: (params: SlamAlgorithmParams) => void;
  latestSlamOutput: SlamOutput | null;
  latestEval: FrameEvaluation | null;
  summary: SequenceMetricsSummary;
  selectedObject: SceneObject | null;
  onUpdateObject: (id: string, patch: Partial<SceneObject>) => void;
  onDuplicateObject: (id: string) => void;
  onDeleteObject: (id: string) => void;
  compatibilityWarnings?: string[];
}

type RightTab = 'algo' | 'metrics' | 'inspector';

function fmt(val: number | null | undefined, digits = 3, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(digits)}${suffix}`;
}

export const RightSlamPanel: React.FC<RightSlamPanelProps> = ({
  locale,
  algorithmId,
  onSelectAlgorithm,
  slamParams,
  onChangeSlamParams,
  latestSlamOutput,
  latestEval,
  summary,
  selectedObject,
  onUpdateObject,
  onDuplicateObject,
  onDeleteObject,
  compatibilityWarnings = [],
}) => {
  const [tab, setTab] = useState<RightTab>('metrics');
  const activeAlgo = SLAM_ALGORITHM_LIST.find((a) => a.id === algorithmId) ?? SLAM_ALGORITHM_LIST[0];

  const eigenvalues = latestSlamOutput?.eigenvalues ?? [0, 0, 0, 0, 0, 0];
  const maxEig = Math.max(1e-3, ...eigenvalues);
  const histMax = Math.max(1, ...summary.dopplerHistogramBins);

  return (
    <aside className="flex h-full studio-right shrink-0 flex-col border-l border-slate-800 bg-[#0E131D] text-slate-200 select-none">
      {/* 3 Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-800 bg-[#0A0F18] text-[11px] font-medium">
        {[
          { id: 'metrics' as const, label: t(locale, 'tabMetrics'), icon: Activity },
          { id: 'algo' as const, label: t(locale, 'tabAlgo'), icon: Cpu },
          { id: 'inspector' as const, label: t(locale, 'tabInspector'), icon: SlidersHorizontal },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1 border-b-2 py-2.5 transition-colors ${
                active
                  ? 'border-cyan-400 bg-[#0E131D] text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 space-y-3.5 overflow-y-auto p-3 text-xs">
        {/* TAB 1: REAL-TIME SCIENTIFIC METRICS */}
        {tab === 'metrics' && (
          <>
            {/* Quick Algorithm Switcher */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>当前运行 SLAM 算法 (真值严格隔离)</span>
                <span className="font-mono text-cyan-400">{summary.gtQuality}</span>
              </div>
              <select
                aria-label="Active SLAM Algorithm"
                value={algorithmId}
                onChange={(e) => onSelectAlgorithm(e.target.value as SlamAlgorithmId)}
                className="w-full rounded border border-cyan-800/80 bg-slate-950 px-2 py-1.5 text-xs font-medium text-cyan-200"
              >
                {SLAM_ALGORITHM_LIST.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.shortName} — {a.name}
                  </option>
                ))}
              </select>
            </div>

            {compatibilityWarnings.length > 0 && (
              <div className="rounded border border-amber-800/80 bg-amber-950/30 p-2 text-[11px] text-amber-200">
                <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
                {compatibilityWarnings[0]}
              </div>
            )}

            {summary.gtQuality === 'no_gt' && (
              <div className="rounded border border-amber-700/70 bg-amber-950/25 px-2.5 py-1.5 text-[11px] text-amber-200">
                无真值轨迹 (no_gt)：ATE / RPE / 速度误差严格显示 N/A，不虚构指标。
              </div>
            )}

            {/* Primary Trajectory Accuracy Grid */}
            <div className="grid grid-cols-2 gap-2 font-mono">
              <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">ATE 3D RMSE</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-cyan-300">{fmt(summary.ateRmse, 3, ' m')}</div>
                <div className="text-[10px] text-slate-500">Horiz: {fmt(summary.ateHorizontalRmse, 3, ' m')}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">RPE Trans RMSE</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-emerald-300">{fmt(summary.rpeTransRmse, 3, ' m')}</div>
                <div className="text-[10px] text-slate-500">10m: {fmt(summary.rpe10mTransRmse, 3, ' m')}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">终点漂移 Drift</div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-amber-300">
                  {fmt(summary.endpointDriftM, 3, ' m')}
                </div>
                <div className="text-[10px] text-slate-500">
                  {summary.endpointDriftPct !== null ? `${summary.endpointDriftPct.toFixed(2)}% / ${summary.totalDistanceM.toFixed(0)}m` : `行程 ${summary.totalDistanceM.toFixed(0)}m`}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">速度 / 航向误差</div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-100">{fmt(summary.velocityRmse, 3, ' m/s')}</div>
                <div className="text-[10px] text-slate-500">Yaw: {fmt(summary.finalHeadingDriftDeg, 2, '°')}</div>
              </div>
            </div>

            {/* Observability & 6x6 Eigenvalue Spectrum */}
            <div className="rounded border border-slate-800 bg-slate-950/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">6×6 信息矩阵可观测性</span>
                <span
                  className={`font-mono text-[10px] font-semibold ${
                    latestSlamOutput?.isDegenerate ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {latestSlamOutput?.isDegenerate ? 'DEGENERATE' : 'WELL-POSED'}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1 pt-1">
                {eigenvalues.map((ev, i) => {
                  const pct = Math.max(8, Math.min(100, (Math.log10(Math.max(1e-3, ev) + 1) / Math.log10(maxEig + 1)) * 100));
                  return (
                    <div key={i} className="flex flex-col items-center">
                      <div className="flex h-12 w-full items-end rounded-sm bg-slate-900 p-0.5">
                        <div
                          className={`w-full rounded-sm ${i === 0 && latestSlamOutput?.isDegenerate ? 'bg-rose-500' : 'bg-cyan-500'}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="mt-0.5 font-mono text-[9px] text-slate-500">λ{i + 1}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between font-mono text-[10px] text-slate-400">
                <span>λ_min: {latestEval ? latestEval.minEigenvalue.toFixed(2) : '0.00'}</span>
                <span>Cond: {latestEval ? Math.min(9999, latestEval.conditionNumber).toFixed(1) : '1.0'}</span>
                <span>退化帧: {(summary.degenerateFrameRatio * 100).toFixed(0)}%</span>
              </div>
            </div>

            {/* Doppler Residual 12-Bin Histogram */}
            <div className="rounded border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Doppler 残差分布直方图 (0–3 m/s)</span>
                <span className="font-mono text-[10px] text-cyan-300">{summary.meanDopplerResidual.toFixed(3)} m/s</span>
              </div>
              <div className="flex h-12 items-end gap-0.5 pt-1">
                {summary.dopplerHistogramBins.map((cnt, i) => (
                  <div key={i} className="flex-1 bg-slate-900 h-full flex items-end">
                    <div
                      className="w-full bg-indigo-400/90"
                      style={{ height: `${Math.max(4, (cnt / histMax) * 100)}%` }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Dynamic Rejection & Resource Profile */}
            <div className="rounded border border-slate-800 bg-slate-950/70 p-2.5 font-mono text-[11px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400" title="先汇总所有具有完整点级标签与预测掩码的帧的 TP/FP/FN，再计算 F1；无有效标签时为 N/A。">动态 F1（微平均）/ 剔除数</span>
                <span className="text-slate-200">
                  {fmt(summary.dynamicF1, 3)} / {latestSlamOutput?.dynamicRejectedCount ?? 0} pts
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">动态 Precision / Recall（微平均）</span>
                <span className="text-slate-200">{fmt(summary.dynamicPrecisionMean, 3)} / {fmt(summary.dynamicRecallMean, 3)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400" title="尚未实现独立地图到参考表面的几何距离评分；不使用轨迹 ATE 代替。">地图几何误差</span>
                <span className="text-slate-400">{summary.mapGeomErrorM === null ? '未计算' : fmt(summary.mapGeomErrorM, 3, ' m')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">单帧耗时 / 回环触发</span>
                <span className="text-slate-200">
                  {summary.meanRuntimeMs.toFixed(2)} ms / {summary.loopClosuresCount} 次
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">JS Heap / Host GPU VRAM</span>
                <span className="text-slate-400">
                  {summary.peakMemoryMb !== null ? `${summary.peakMemoryMb.toFixed(0)} MB` : 'N/A'} / N/A (Browser)
                </span>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: SLAM ALGORITHM & HYPERPARAMETERS */}
        {tab === 'algo' && (
          <>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">内置可验证 SLAM 算法 (7 个)</div>
              <div className="space-y-1.5">
                {SLAM_ALGORITHM_LIST.map((a) => {
                  const active = a.id === algorithmId;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onSelectAlgorithm(a.id)}
                      className={`w-full rounded border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-cyan-500 bg-cyan-950/35 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[11px]">{a.shortName}</span>
                        <span className="font-mono text-[9px] text-slate-400">{a.id}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">{a.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Solver Hyperparameters */}
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2 font-mono text-[11px]">
              <div className="text-[11px] font-sans font-semibold text-slate-300">求解器超参数 ({activeAlgo.shortName})</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">最大迭代次数</span>
                  <input
                    type="number"
                    min={2}
                    max={40}
                    value={slamParams.maxIterations}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, maxIterations: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">体素分辨率 (m)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.1}
                    max={3.0}
                    value={slamParams.voxelSize}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, voxelSize: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">Doppler 因子权重</span>
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    max={20}
                    value={slamParams.dopplerWeight}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, dopplerWeight: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">动态剔除阈值 (m/s)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.1}
                    max={5.0}
                    value={slamParams.dynamicThreshold}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, dynamicThreshold: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">IMU 先验权重</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={10}
                    value={slamParams.imuPriorWeight}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, imuPriorWeight: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">回环半径 (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={1}
                    max={25}
                    value={slamParams.loopClosureRadius}
                    onChange={(e) => onChangeSlamParams({ ...slamParams, loopClosureRadius: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between pt-1 font-sans text-[11px]">
                <span>启用逐点时间运动去畸变 (Deskew)</span>
                <input
                  type="checkbox"
                  checked={slamParams.enableDeskew}
                  onChange={(e) => onChangeSlamParams({ ...slamParams, enableDeskew: e.target.checked })}
                />
              </label>
            </div>
          </>
        )}

        {/* TAB 3: SELECTED 3D OBJECT PROPERTY INSPECTOR */}
        {tab === 'inspector' && (
          <>
            {selectedObject ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div>
                    <div className="text-xs font-semibold text-cyan-200">{selectedObject.name}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      ID: {selectedObject.id} · {selectedObject.kind}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateObject(selectedObject.id)}
                      className="rounded border border-slate-700 p-1.5 hover:border-cyan-500"
                      title="复制对象"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteObject(selectedObject.id)}
                      className="rounded border border-slate-700 p-1.5 text-rose-400 hover:border-rose-500"
                      title="删除对象"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {selectedObject.motionPattern === 'timed_track' &&
                  <p className="text-xs text-cyan-200">{locale==='zh'?'请在“我的场景”中编辑轨迹。':'Edit this path in My scenes.'}</p>}
                {/* Position X/Y/Z */}
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-400">世界位置 (m)</div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                    {(['x', 'y', 'z'] as const).map((ax) => (
                      <input
                        key={ax}
                        aria-label={`Position ${ax.toUpperCase()}`}
                        type="number"
                        step={0.5}
                        disabled={selectedObject.motionPattern === 'timed_track'}
                        value={Number(selectedObject.position[ax].toFixed(2))}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            position: { ...selectedObject.position, [ax]: Number(e.target.value) },
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                      />
                    ))}
                  </div>
                </div>

                {/* Dimensions L/W/H */}
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-400">几何尺寸 L / W / H (m)</div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                    {(['x', 'y', 'z'] as const).map((ax) => (
                      <input
                        key={ax}
                        aria-label={`Dimension ${ax.toUpperCase()}`}
                        type="number"
                        step={0.1}
                        min={0.15}
                        value={Number(selectedObject.dimensions[ax].toFixed(2))}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, {
                            dimensions: { ...selectedObject.dimensions, [ax]: Math.max(0.15, Number(e.target.value)) },
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                      />
                    ))}
                  </div>
                </div>

                {/* Dimensions & Reflectivity */}
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">航向角 Yaw (°)</span>
                    <input
                      type="number"
                      step={5}
                      disabled={selectedObject.motionPattern === 'timed_track'}
                        value={Math.round((selectedObject.rotationEuler.z * 180) / Math.PI)}
                      onChange={(e) =>
                        onUpdateObject(selectedObject.id, {
                          rotationEuler: { ...selectedObject.rotationEuler, z: (Number(e.target.value) * Math.PI) / 180 },
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">激光反射率 (0–1)</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      max={1.0}
                      value={selectedObject.reflectivity}
                      onChange={(e) => onUpdateObject(selectedObject.id, { reflectivity: Number(e.target.value) })}
                      className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                    />
                  </label>
                </div>

                {/* Dynamic Kinematics */}
                <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2">
                  <label className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-amber-300">动态运动目标 (产生多普勒频移)</span>
                    <input
                      type="checkbox"
                      disabled={selectedObject.motionPattern === 'timed_track'}
                        checked={selectedObject.isDynamic}
                      onChange={(e) =>
                        onUpdateObject(selectedObject.id, {
                          isDynamic: e.target.checked,
                          motionPattern: e.target.checked ? 'ping_pong' : 'static',
                        })
                      }
                    />
                  </label>
                  {selectedObject.isDynamic && (
                    <>
                      <select
                        disabled={selectedObject.motionPattern === 'timed_track'}
                        value={selectedObject.motionPattern}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, { motionPattern: e.target.value as MotionPattern })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px]"
                      >
                        {selectedObject.timedTrack && <option value="timed_track">{locale === 'zh' ? '自定义轨迹' : 'Timed track'}</option>}
                        {selectedObject.urbanRoute && <option value="urban_route">{locale === 'zh' ? '城市预设轨迹' : 'Scripted urban route'}</option>}
                        <option value="constant_velocity">匀速直线</option>
                        <option value="ping_pong">往返巡逻 (Ping-Pong)</option>
                        <option value="circular_orbit">圆周轨道</option>
                        <option value="bezier_path">贝塞尔曲线轨迹</option>
                      </select>
                      <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                        {(['x', 'y', 'z'] as const).map((ax) => (
                          <label key={ax} className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">v_{ax} (m/s)</span>
                            <input
                              type="number"
                              step={0.5}
                              disabled={selectedObject.motionPattern === 'urban_route' || selectedObject.motionPattern === 'timed_track'}
                              value={selectedObject.velocity[ax]}
                              onChange={(e) =>
                                onUpdateObject(selectedObject.id, {
                                  velocity: { ...selectedObject.velocity, [ax]: Number(e.target.value) },
                                })
                              }
                              className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                            />
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                在中央 3D 视口中点击任意物体，或在左侧“场景编辑器”对象树中选择物体以编辑位置、反射率及动态运动轨迹。
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
