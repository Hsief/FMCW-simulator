import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FlaskConical,
  Lock,
  Play,
  Square,
} from 'lucide-react';
import { buildBatchSpecsFromTemplate, EXPERIMENT_TEMPLATES } from '../core/experimentRunner';
import { alignTrajectoryPositions } from '../core/evaluation';
import { isModeledSite, loadModeledSite } from '../core/modeledSites';
import { createDefaultEgoConfig } from '../core/scenes';
import { exportBatchResultsCsv, triggerTextDownload } from '../core/export';
import { SLAM_ALGORITHM_LIST } from '../core/slam/algorithms';
import type {
  BatchExperimentTemplateId,
  BatchRunResult,
  EgoMotionConfig,
  FmcwLidarConfig,
  ImuConfig,
  ScenePresetId,
  SceneObject,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  TrajectoryAlignmentMode,
} from '../core/types';
import { WORLD_PRESET_META } from '../core/world';
import type { Locale } from '../i18n';
import type { BatchWorkerRequest, BatchWorkerResponse } from '../workers/batchExperiment.worker';

interface BatchExperimentViewProps {
  locale: Locale;
  currentScene: ScenePresetId;
  seed: number;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  slamParams: SlamAlgorithmParams;
}

const SERIES_COLORS = ['#22D3EE', '#F43F5E', '#10B981', '#F59E0B', '#A78BFA', '#38BDF8', '#FB7185'];

const EN_TEMPLATE_COPY: Readonly<Record<string, readonly [string, string]>> = {
  "multi_algo_compare": [
    "Same-scene, locked-observation comparison",
    "Generate a single hash-verified observation sequence and supply identical point clouds and IMU to every selected algorithm."
  ],
  "geometric_degeneracy": [
    "Geometric degeneracy (3 km tunnel)",
    "Compare geometry-only ICP with Doppler fusion using trajectory drift and the minimum eigenvalue of the 6×6 information matrix."
  ],
  "noise_sensitivity": [
    "Range/Doppler noise and bias sweep",
    "Vary range noise, Doppler noise and velocity bias to measure their effect on Reference Doppler–IMU."
  ],
  "dynamic_environment": [
    "Dynamic urban traffic",
    "Test how Doppler-based dynamic-point rejection affects mapping and ATE in dense moving traffic."
  ],
  "long_drift_loop": [
    "Parking loop, drift and pose-graph correction",
    "Measure long-sequence drift and loop adjustment by 6-DOF pose-graph optimization."
  ],
  "ablation_study": [
    "Component ablation",
    "Hold observations and seed fixed while disabling deskew, Doppler, dynamic rejection or IMU one component at a time."
  ]
};

function fmt(v: number | null, d = 3, suffix = ''): string {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `${v.toFixed(d)}${suffix}`;
}

export const BatchExperimentView: React.FC<BatchExperimentViewProps> = ({
  locale,
  currentScene,
  seed,
  lidarConfig,
  imuConfig,
  egoConfig,
  slamParams,
}) => {
  const [templateId, setTemplateId] = useState<BatchExperimentTemplateId>('multi_algo_compare');
  const [batchScene, setBatchScene] = useState<ScenePresetId>(currentScene);
  const [batchSeed, setBatchSeed] = useState<number>(seed);
  const [batchFrames, setBatchFrames] = useState<number>(45);
  const [alignmentMode, setAlignmentMode] = useState<TrajectoryAlignmentMode>('none');
  const [selectedAlgos, setSelectedAlgos] = useState<SlamAlgorithmId[]>([
    'p2p_icp',
    'p2pl_icp',
    'geom_doppler_joint',
    'doppler_dynamic_reject',
    'lidar_imu_fusion',
  ]);
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [results, setResults] = useState<BatchRunResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  // Invalidate an in-progress async asset load on cancel, unmount, or a newer run.
  const runGeneration = useRef(0);
  const trajSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    setBatchScene(currentScene);
  }, [currentScene]);

  useEffect(() => {
    return () => {
      runGeneration.current++;
      workerRef.current?.terminate();
    };
  }, []);

  // A changed setup must never relabel plots or exports from the last run.
  useEffect(() => {
    setResults([]);
    setProgressText('');
    setErrorMsg(null);
  }, [templateId, batchScene, batchSeed, batchFrames, alignmentMode, selectedAlgos]);

  const toggleAlgo = (id: SlamAlgorithmId) => {
    setSelectedAlgos((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRunBatch = async () => {
    if (!Number.isInteger(batchFrames) || batchFrames < 15 || batchFrames > 250) {
      setErrorMsg('序列帧数须为 15 到 250 之间的整数。');
      return;
    }
    if (!Number.isSafeInteger(batchSeed)) {
      setErrorMsg('请输入有效的整数随机种子。');
      return;
    }
    if (templateId === 'multi_algo_compare' && !selectedAlgos.length) {
      setErrorMsg('请至少选择一种算法。');
      return;
    }
    const generation = ++runGeneration.current;
    workerRef.current?.terminate();
    setErrorMsg(null);
    setResults([]);
    setRunning(true);
    setProgressPct(2);
    setProgressText('正在初始化锁定观测序列与 Web Worker...');

    const specs = buildBatchSpecsFromTemplate({
      templateId,
      currentScene: batchScene,
      seed: batchSeed,
      frames: batchFrames,
      selectedAlgorithms: selectedAlgos,
      lidarConfig,
      imuConfig,
      // A batch panel scene override must not reuse another world's path or speed.
      egoConfig: batchScene === currentScene ? egoConfig : createDefaultEgoConfig(batchScene),
      slamParams,
      alignmentMode,
    });

    const sceneMeshes: Partial<Record<ScenePresetId, SceneObject>> = {};
    let worker: Worker;
    try {
      // Some templates pin a different scene regardless of the chooser. Only load if needed by an actual spec.
      for (const id of new Set(specs.map(spec => spec.scenePreset).filter(isModeledSite))) {
        const name = WORLD_PRESET_META[id].nameZh;
        setProgressText(`正在加载 ${name} 场景三角网格…`);
        const asset = await loadModeledSite(id, label => {
          if (generation === runGeneration.current) setProgressText(label);
        });
        if (generation !== runGeneration.current) return;
        if (!asset.object.triMeshData) throw new Error(`${name} 缺少可测量三角网格，已中止批量实验。`);
        sceneMeshes[id] = asset.object;
      }
      worker = new Worker(new URL('../workers/batchExperiment.worker.ts', import.meta.url), { type: 'module' });
    } catch (error) {
      if (generation !== runGeneration.current) return;
      setErrorMsg(error instanceof Error ? error.message : String(error));
      setRunning(false); setProgressText('实验准备失败');
      return;
    }
    workerRef.current = worker;

    worker.onmessage = (ev: MessageEvent<BatchWorkerResponse>) => {
      if (generation !== runGeneration.current) return;
      const msg = ev.data;
      if (msg.type === 'progress') {
        const overall = ((msg.specIndex + msg.frame / Math.max(1, msg.totalFrames)) / Math.max(1, msg.totalSpecs)) * 100;
        setProgressPct(Math.min(99, overall));
        setProgressText(`[${msg.specIndex + 1}/${msg.totalSpecs}] ${msg.specLabel} · 帧 ${msg.frame}/${msg.totalFrames}`);
      } else if (msg.type === 'spec_complete') {
        setResults((prev) => [...prev, msg.result]);
      } else if (msg.type === 'all_complete') {
        setResults(msg.results);
        setProgressPct(100);
        const succeeded = msg.results.filter(r => r.status === 'completed').length;
        setProgressText(`批量实验完成 · ${succeeded}/${msg.results.length} 组成功`);
        setRunning(false);
        worker.terminate();
      } else if (msg.type === 'error') {
        setErrorMsg(msg.message);
        setRunning(false);
        worker.terminate();
      }
    };

    worker.onerror = (err) => {
      if (generation !== runGeneration.current) return;
      setErrorMsg(err.message || 'Web Worker 执行异常');
      setRunning(false);
      worker.terminate();
    };

    try {
      const request: BatchWorkerRequest = { type: 'run_batch', specs, sceneMeshes };
      // One structured clone per suite. Do not transfer: the viewport/physics still use the same mesh buffers.
      worker.postMessage(request);
    } catch (error) {
      worker.terminate(); workerRef.current = null;
      setRunning(false); setProgressText('批量实验未启动');
      setErrorMsg(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCancel = () => {
    runGeneration.current++;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
    setProgressText('已手动中止批量实验');
  };

  const handleExportSvg = () => {
    if (!trajSvgRef.current) return;
    const xml = new XMLSerializer().serializeToString(trajSvgRef.current);
    triggerTextDownload(`fmcw_batch_trajectories_${templateId}.svg`, xml, 'image/svg+xml');
  };

  // Compute bounding box for top-down XY trajectory comparison SVG
  const completed = results.flatMap((r, i) => {
    if (r.status !== 'completed' || r.gtPositions.length < 2) return [];
    const positions = alignTrajectoryPositions(r.gtPositions, r.estPositions, r.summary.alignmentMode).positions!;
    const errors = positions.map((p, j) => {
      const gt = r.gtPositions[j];
      return Math.hypot(p.x - gt.x, p.y - gt.y, p.z - gt.z);
    });
    return [{ ...r, estPositions: positions, errors, color: SERIES_COLORS[i % SERIES_COLORS.length] }];
  });
  const distinctInputs = new Set(completed.map(r => r.dataHash));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of completed) {
    for (const p of r.gtPositions) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    for (const p of r.estPositions) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  const scale = Math.min(444 / Math.max(0.1, maxX - minX), 194 / Math.max(0.1, maxY - minY));
  const toSvgPt = (x: number, y: number) => {
    const px = 250 + (x - (minX + maxX) / 2) * scale;
    const py = 125 - (y - (minY + maxY) / 2) * scale;
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  };

  const maxAtePlot = Math.max(
    0.5,
    ...completed.flatMap((r) => r.errors)
  );

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <FlaskConical className="h-5 w-5 text-cyan-400" />
              {locale === 'zh' ? '科学实验与多算法锁定对比基准平台' : 'Scientific Experiments & Locked-Observation Benchmark Suite'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {(locale === "en" ? "Experiments run in a Web Worker. Same-scene comparisons reuse a single hash-verified observation sequence. The evaluator supports SE(3) Umeyama alignment, multi-distance RPE, and report export." : "Web Worker 后台异步执行；同场景对比严格锁定并哈希校验唯一传感器观测序列，支持 SE(3) Umeyama 对齐、多距离 RPE 与科研报表导出。")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {completed.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs hover:border-cyan-500"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                  {(locale === "en" ? "Export trajectory SVG" : "导出轨迹 SVG")}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerTextDownload(`fmcw_batch_${templateId}_seed${batchSeed}.csv`, exportBatchResultsCsv(results), 'text/csv')
                  }
                  className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs hover:border-cyan-500"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  {(locale === "en" ? "Export summary CSV" : "导出 CSV 汇总表")}
                </button>
              </>
            )}
            {running ? (
              <button
                type="button"
                onClick={handleCancel}
                className="flex items-center gap-1.5 rounded bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                <Square className="h-3.5 w-3.5" />
                {(locale === "en" ? "Stop run" : "中止运行")}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunBatch}
                className="flex items-center gap-1.5 rounded bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
              >
                <Play className="h-3.5 w-3.5" />
                {(locale === "en" ? "Run batch comparison" : "运行批量对比实验")}
              </button>
            )}
          </div>
        </div>

        {/* Configuration Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded border border-slate-800 bg-[#0E131D] p-4 lg:col-span-5 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{(locale === "en" ? "1. Select an experiment template" : "1. 选择科研实验模板")}</h2>
            <div className="space-y-1.5">
              {EXPERIMENT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  disabled={running}
                  type="button"
                  onClick={() => setTemplateId(tpl.id)}
                  className={`w-full rounded border px-3 py-2 text-left transition-colors ${
                    templateId === tpl.id
                      ? 'border-cyan-500 bg-cyan-950/35 text-slate-100'
                      : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{(locale === 'en' && EN_TEMPLATE_COPY[tpl.id]?.[0]) || tpl.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{(locale === 'en' && EN_TEMPLATE_COPY[tpl.id]?.[1]) || tpl.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded border border-slate-800 bg-[#0E131D] p-4 lg:col-span-7 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{(locale === "en" ? "2. Experiment variables and alignment" : "2. 实验控制变量与对齐协议")}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{(locale === "en" ? "Benchmark scene" : "基准场景")}</span>
                <select
                  value={batchScene}
                  disabled={running}
                  onChange={(e) => setBatchScene(e.target.value as ScenePresetId)}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5"
                >
                  {(Object.keys(WORLD_PRESET_META) as ScenePresetId[]).map((pid) => (
                    <option key={pid} value={pid}>
                      {WORLD_PRESET_META[pid].nameZh}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{(locale === "en" ? "Random seed (locked observations)" : "随机种子 (锁定观测)")}</span>
                <input
                  type="number"
                  disabled={running}
                  value={batchSeed}
                  onChange={(e) => setBatchSeed(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{(locale === "en" ? "Sequence frames" : "序列帧数")}</span>
                <input
                  type="number"
                  disabled={running}
                  min={15}
                  max={250}
                  step={1}
                  value={batchFrames}
                  onChange={(e) => setBatchFrames(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{(locale === "en" ? "Trajectory alignment" : "轨迹评价对齐方式")}</span>
                <select
                  disabled={running}
                  value={alignmentMode}
                  onChange={(e) => setAlignmentMode(e.target.value as TrajectoryAlignmentMode)}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5"
                >
                  <option value="none">{(locale === "en" ? "No alignment (absolute coordinates)" : "无对齐 (绝对坐标)")}</option>
                  <option value="origin_align">{(locale === "en" ? "Origin alignment" : "起点对齐 (Origin)")}</option>
                  <option value="se3_umeyama">{(locale === "en" ? "SE(3) Umeyama rigid alignment" : "SE(3) Umeyama 刚体对齐")}</option>
                </select>
              </label>
            </div>

            {templateId === 'multi_algo_compare' && (
              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-400">{(locale === "en" ? "SLAM algorithms evaluated on the same observations:" : "参与同数据集公平对照的 SLAM 算法：")}</span>
                <div className="flex flex-wrap gap-1.5">
                  {SLAM_ALGORITHM_LIST.map((a) => {
                    const checked = selectedAlgos.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        disabled={running}
                        type="button"
                        onClick={() => toggleAlgo(a.id)}
                        className={`rounded border px-2.5 py-1 text-xs ${
                          checked
                            ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {a.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Progress Bar */}
            {(running || progressText) && (
              <div className="rounded border border-slate-800 bg-slate-950 p-3 space-y-1.5">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="text-cyan-300">{progressText}</span>
                  <span className="text-slate-400">{progressPct.toFixed(0)}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800">
                  <div className="h-full bg-cyan-500 transition-all" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded border border-rose-800 bg-rose-950/40 p-2.5 text-xs text-rose-200">{errorMsg}</div>
            )}
          </div>
        </div>

        {/* Results Table & Plots */}
        {results.length > 0 && (
          <>
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  实验量化评测对比表 ({alignmentMode})
                </h2>
                <span className="flex items-center gap-1 font-mono text-[11px] text-emerald-300">
                  <Lock className="h-3.5 w-3.5" />
                  {distinctInputs.size === 1 ? `锁定观测 · ${completed[0].dataHash}` :
                    distinctInputs.size ? `${distinctInputs.size} 组不同观测，校验值见 CSV` : (locale === "en" ? "No successful runs yet" : "暂无成功结果")}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-sans">{(locale === "en" ? "Experiment / algorithm" : "实验项 / 算法")}</th>
                      <th className="py-2 px-2">ATE 3D (m)</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Horizontal ATE (m)" : "ATE 水平 (m)")}</th>
                      <th className="py-2 px-2">{(locale === "en" ? "End drift" : "终点漂移")}</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Frame-to-frame RPE (m)" : "RPE 帧间 (m)")}</th>
                      <th className="py-2 px-2">RPE 10m</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Velocity error (m/s)" : "速度误差 (m/s)")}</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Heading drift (°)" : "航向漂移 (°)")}</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Doppler residual" : "Doppler 残差")}</th>
                      <th className="py-2 px-2">λ_min</th>
                      <th className="py-2 px-2" title="由具备有效点级真值与预测掩码的所有帧汇总 TP/FP/FN 后计算。">{(locale === "en" ? "Dynamic F1 (micro-average)" : "动态 F1（微平均）")}</th>
                      <th className="py-2 px-2">{(locale === "en" ? "Map geometry error" : "地图几何误差")}</th>
                      <th className="py-2 pl-2">{(locale === "en" ? "Runtime (ms)" : "耗时 (ms)")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {results.map((r, i) => {
                      if (r.status !== 'completed') return (
                        <tr key={r.specId} className="text-rose-300">
                          <td className="py-2">{r.label}</td>
                          <td colSpan={12}>{r.status} · {r.errorMessage || (locale === "en" ? "No evaluation results" : "无可用评估结果")}</td>
                        </tr>
                      );
                      const s = r.summary;
                      return (
                        <tr key={r.specId} className="hover:bg-slate-900/50">
                          <td className="py-2 pr-3 font-sans font-medium text-slate-100">
                            <span
                              className="mr-2 inline-block h-2.5 w-2.5 rounded-sm"
                              style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }}
                            />
                            {r.label}
                          </td>
                          <td className="py-2 px-2 text-cyan-300 font-semibold">{fmt(s.ateRmse, 4)}</td>
                          <td className="py-2 px-2">{fmt(s.ateHorizontalRmse, 4)}</td>
                          <td className="py-2 px-2 text-amber-300">
                            {s.endpointDriftM !== null ? `${s.endpointDriftM.toFixed(3)}m${s.endpointDriftPct == null ? '' : ` (${s.endpointDriftPct.toFixed(1)}%)`}` : 'N/A'}
                          </td>
                          <td className="py-2 px-2">{fmt(s.rpeTransRmse, 4)}</td>
                          <td className="py-2 px-2">{fmt(s.rpe10mTransRmse, 3)}</td>
                          <td className="py-2 px-2">{fmt(s.velocityRmse, 3)}</td>
                          <td className="py-2 px-2">{fmt(s.finalHeadingDriftDeg, 2)}</td>
                          <td className="py-2 px-2">{s.meanDopplerResidual.toFixed(4)}</td>
                          <td className="py-2 px-2">{s.minEigenvalueMean.toFixed(2)}</td>
                          <td className="py-2 px-2">{fmt(s.dynamicF1, 3)}</td>
                          <td className="py-2 px-2 text-slate-500">{s.mapGeomErrorM === null ? (locale === "en" ? "Not computed" : "未计算") : fmt(s.mapGeomErrorM, 3)}</td>
                          <td className="py-2 pl-2 text-slate-300">{s.meanRuntimeMs.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Dual Comparison Plots */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-300">{(locale === "en" ? "Top-down XY paths (dashed green: ground truth)" : "俯视 XY 轨迹对比 (绿虚线 = 真值)")}</h3>
                <svg ref={trajSvgRef} viewBox="0 0 500 250" className="w-full rounded bg-[#070B12] border border-slate-800/80">
                  {completed.filter((r, i) => completed.findIndex(t => t.dataHash === r.dataHash) === i).map(r => (
                    <polyline
                      key={r.dataHash}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth={2.2}
                      strokeDasharray="6 4"
                      points={r.gtPositions.map((p) => toSvgPt(p.x, p.y)).join(' ')}
                    />
                  ))}
                  {completed.map((r) => (
                    <polyline
                      key={r.specId}
                      fill="none"
                      stroke={r.color}
                      strokeWidth={1.8}
                      points={r.estPositions.map((p) => toSvgPt(p.x, p.y)).join(' ')}
                    />
                  ))}
                </svg>
              </div>

              <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-300">{(locale === "en" ? "Per-frame 3D ATE (m)" : "逐帧 ATE 3D 误差演化曲线 (m)")}</h3>
                <svg viewBox="0 0 500 250" className="w-full rounded bg-[#070B12] border border-slate-800/80">
                  <line x1={32} y1={222} x2={480} y2={222} stroke="#1E293B" />
                  <line x1={32} y1={24} x2={32} y2={222} stroke="#1E293B" />
                  <text x={36} y={32} fill="#64748B" fontSize={10}>
                    {maxAtePlot.toFixed(2)} m
                  </text>
                  {completed.map((r) => {
                    const pts = r.errors
                      .map((e, fi) => {
                        const x = 32 + (r.evaluations.length > 1 ? (fi / (r.evaluations.length - 1)) * 448 : 0);
                        const y = 222 - (e / maxAtePlot) * 194;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polyline
                        key={r.specId}
                        fill="none"
                        stroke={r.color}
                        strokeWidth={1.8}
                        points={pts}
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
