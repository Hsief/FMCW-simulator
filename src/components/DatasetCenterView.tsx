import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileUp,
  Layers,
  Play,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  buildBuiltInSampleDataset,
  computeDataHash,
  createDefaultCsvMapping,
  createDefaultPerturbationConfig,
  createPerturbedDataset,
  inspectDatasetIntegrity,
  parseBinaryLidar,
  parseCsvPointCloud,
  parseImuCsv,
  parsePcdAscii,
  parsePlyAscii,
  parseTumTrajectory,
  type CsvColumnMapping,
} from '../core/dataset';
import { reconstructDatasetToSurfels } from '../core/reconstruction';
import type {
  ExperimentMode,
  ManagedDataset,
  PerturbationConfig,
  ReconstructedWorldSummary,
} from '../core/types';
import type { Locale } from '../i18n';

interface DatasetCenterViewProps {
  locale: Locale;
  datasets: ManagedDataset[];
  activeDatasetId: string | null;
  reconstructedWorld: ReconstructedWorldSummary | null;
  onAddDataset: (ds: ManagedDataset) => void;
  onSelectDataset: (id: string) => void;
  onSetReconstructedWorld: (world: ReconstructedWorldSummary) => void;
  onLaunchExperimentMode: (mode: ExperimentMode, datasetId: string) => void;
}

export const DatasetCenterView: React.FC<DatasetCenterViewProps> = ({
  locale,
  datasets,
  activeDatasetId,
  reconstructedWorld,
  onAddDataset,
  onSelectDataset,
  onSetReconstructedWorld,
  onLaunchExperimentMode,
}) => {
  const [csvMap, setCsvMap] = useState<CsvColumnMapping>(createDefaultCsvMapping);
  const [binFloats, setBinFloats] = useState<4 | 5 | 6>(6);
  const [pertCfg, setPertCfg] = useState<PerturbationConfig>(createDefaultPerturbationConfig);
  const [surfelVoxelM, setSurfelVoxelM] = useState<number>(1.1);
  const [uploadNotice, setUploadNotice] = useState<string>('');
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const activeDs = datasets.find((d) => d.id === activeDatasetId) ?? datasets[0] ?? null;

  const handleLoadBuiltIn = (kind: 'fmcw_lio_sample' | 'boreas_rt_sample') => {
    setLoadingSample(kind);
    setTimeout(() => {
      const ds = buildBuiltInSampleDataset(kind);
      onAddDataset(ds);
      onSelectDataset(ds.id);
      setUploadNotice(
        locale === 'zh'
          ? `已加载内置真实格式数据集：${ds.name}（${ds.frameCount} 帧，${ds.totalPoints} 点，Hash: ${ds.dataHash}）`
          : `Loaded sample dataset: ${ds.name} (${ds.frameCount} frames, ${ds.totalPoints} pts)`
      );
      setLoadingSample(null);
    }, 20);
  };

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const files = ev.target.files;
    if (!files || files.length === 0) return;

    try {
      const fileList = Array.from(files);
      const primary = fileList[0];
      const ext = primary.name.split('.').pop()?.toLowerCase() ?? '';

      if (ext === 'pcd' || ext === 'ply' || ext === 'csv' || ext === 'bin') {
        let points = [] as ReturnType<typeof parsePcdAscii>['points'];
        let hasIntensity = false;
        let hasDoppler = false;
        let hasTimestamp = false;
        let hasRing = false;

        if (ext === 'pcd') {
          const parsed = parsePcdAscii(await primary.text(), csvMap.dopplerSignFlip);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
          hasRing = parsed.hasRing;
        } else if (ext === 'ply') {
          const parsed = parsePlyAscii(await primary.text(), csvMap.dopplerSignFlip);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
        } else if (ext === 'csv') {
          const parsed = parseCsvPointCloud(await primary.text(), csvMap);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
        } else {
          const parsed = parseBinaryLidar(await primary.arrayBuffer(), binFloats, csvMap.dopplerSignFlip);
          points = parsed.points;
          hasIntensity = true;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
        }

        const frames = [{ frameIndex: 0, timestamp: 0, points, imuSamples: [] }];
        const integrity = inspectDatasetIntegrity({
          frames,
          hasIntensity,
          hasDoppler,
          hasPerPointTimestamp: hasTimestamp,
          hasRing,
        });
        const coords = new Float32Array(points.length * 3);
        for (let i = 0; i < points.length; i++) {
          coords[i * 3] = points[i].x;
          coords[i * 3 + 1] = points[i].y;
          coords[i * 3 + 2] = points[i].z;
        }
        const ds: ManagedDataset = {
          id: `ds_user_${Date.now()}`,
          name: primary.name,
          sourceFormat: ext as ManagedDataset['sourceFormat'],
          createdAt: new Date().toISOString(),
          readOnly: true,
          dataHash: computeDataHash(coords),
          frameCount: 1,
          totalPoints: points.length,
          durationSec: 0,
          integrity,
          frames,
          accumulatedPointsWorld: coords,
        };
        onAddDataset(ds);
        onSelectDataset(ds.id);
        setUploadNotice(`成功解析 ${primary.name}：${points.length} 点（Doppler=${hasDoppler ? '有' : '缺失'}，Hash=${ds.dataHash}）`);
      } else if (ext === 'txt' && activeDs) {
        // Attach TUM reference trajectory to active dataset
        const poses = parseTumTrajectory(await primary.text());
        if (poses.length === 0) throw new Error('未解析到有效 TUM 位姿行 (timestamp tx ty tz qx qy qz qw)');
        const updatedFrames = activeDs.frames.map((f, idx) => ({
          ...f,
          referencePose: poses[Math.min(idx, poses.length - 1)].pose,
        }));
        const updated: ManagedDataset = {
          ...activeDs,
          id: `${activeDs.id}_tum`,
          name: `${activeDs.name} + TUM`,
          frames: updatedFrames,
          integrity: inspectDatasetIntegrity({
            frames: updatedFrames,
            hasIntensity: activeDs.integrity.hasIntensity,
            hasDoppler: activeDs.integrity.hasDoppler,
            hasPerPointTimestamp: activeDs.integrity.hasPerPointTimestamp,
            hasRing: activeDs.integrity.hasRing,
          }),
        };
        onAddDataset(updated);
        onSelectDataset(updated.id);
        setUploadNotice(`已挂载 ${poses.length} 条 TUM 参考位姿至新派生数据集。`);
      } else if (primary.name.toLowerCase().includes('imu') && activeDs) {
        const imus = parseImuCsv(await primary.text());
        setUploadNotice(`已解析 ${imus.length} 条 IMU 样本记录。`);
      } else {
        setUploadNotice(`暂不支持格式 .${ext}；请上传 .pcd / .ply / .csv / .bin 或 TUM .txt（ROS bag 请使用本地 bridge/ros2_bag_adapter.py）。`);
      }
    } catch (err) {
      setUploadNotice(`解析失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const handleGeneratePerturbation = () => {
    if (!activeDs) return;
    const derived = createPerturbedDataset(activeDs, pertCfg);
    onAddDataset(derived);
    onSelectDataset(derived.id);
    setUploadNotice(`已生成模式 B 非破坏性扰动副本：${derived.name}（原数据集保持只读未修改）`);
  };

  const handleReconstructSurfels = () => {
    if (!activeDs) return;
    const world = reconstructDatasetToSurfels(activeDs, surfelVoxelM);
    onSetReconstructedWorld(world);
    setUploadNotice(
      `PCA Surfel 环境重建完成：总面元 ${world.totalSurfels}（真实观测 ${world.observedCount} / 稀疏推估 ${world.inferredCount} / 地面补全 ${world.completedCount}）`
    );
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
              <Database className="h-5 w-5 text-cyan-400" />
              {locale === 'zh' ? '真实数据集管理中心 · 模式 A / B / C / D 实验引擎' : 'Real Dataset Management Center · Modes A / B / C / D'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {locale === 'zh'
                ? '支持 PCD / PLY / CSV / BIN / TUM / IMU 真实导入与字段完整性审计；严禁伪造缺失 Doppler/时间戳/真值；支持非破坏性扰动与 PCA Surfel 重建重扫描。'
                : 'Real PCD/PLY/CSV/BIN/TUM/IMU ingestion with strict field integrity audit (never fabricates missing Doppler/timestamps/GT), Mode B perturbation, and Mode C/D Surfel reconstruction.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingSample !== null}
              onClick={() => handleLoadBuiltIn('fmcw_lio_sample')}
              className="rounded border border-cyan-500/60 bg-cyan-950/60 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/70"
            >
              {loadingSample === 'fmcw_lio_sample' ? '加载中...' : '加载 FMCW-LIO 室内地库样本 (45帧)'}
            </button>
            <button
              type="button"
              disabled={loadingSample !== null}
              onClick={() => handleLoadBuiltIn('boreas_rt_sample')}
              className="rounded border border-indigo-500/60 bg-indigo-950/60 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-900/70"
            >
              {loadingSample === 'boreas_rt_sample' ? '加载中...' : '加载 Boreas-RT 都市样本 (45帧)'}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500">
              <FileUp className="h-3.5 w-3.5 text-cyan-400" />
              <span>导入本地点云 / TUM (.pcd/.ply/.csv/.bin/.txt)</span>
              <input type="file" accept=".pcd,.ply,.csv,.bin,.txt" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        {uploadNotice && (
          <div className="rounded border border-cyan-800/80 bg-cyan-950/40 px-3 py-2 font-mono text-xs text-cyan-200">
            {uploadNotice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Dataset Library + CSV/BIN Import Mapping */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  已加载数据集 ({datasets.length})
                </h2>
                <span className="font-mono text-[10px] text-slate-500">READ-ONLY LOCKED</span>
              </div>
              {datasets.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                  尚未加载真实数据集。可点击上方按钮加载 FMCW-LIO / Boreas-RT 样本，或导入本地 .pcd/.ply/.csv/.bin 点云文件。
                </div>
              ) : (
                <div className="space-y-2">
                  {datasets.map((ds) => {
                    const selected = activeDs?.id === ds.id;
                    return (
                      <button
                        key={ds.id}
                        type="button"
                        onClick={() => onSelectDataset(ds.id)}
                        className={`w-full rounded border p-3 text-left transition-colors ${
                          selected
                            ? 'border-cyan-500 bg-cyan-950/30'
                            : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-slate-100">{ds.name}</span>
                          <span className="font-mono text-[10px] text-cyan-400">{ds.sourceFormat}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-slate-400">
                          <span>帧数: {ds.frameCount}</span>
                          <span>总点数: {ds.totalPoints.toLocaleString()}</span>
                          <span>Doppler: {ds.integrity.hasDoppler ? 'YES' : 'NO'}</span>
                          <span>Hash: {ds.dataHash}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* CSV / BIN Field Mapping & Unit Converter */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
              <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                字段映射与坐标系转换 (CSV / BIN)
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">坐标系转换</span>
                  <select
                    value={csvMap.coordinateTransform}
                    onChange={(e) => setCsvMap({ ...csvMap, coordinateTransform: e.target.value as CsvColumnMapping['coordinateTransform'] })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="ros_rep103">ROS REP-103 (原样)</option>
                    <option value="kitti_cam_to_ros">KITTI Cam → ROS</option>
                    <option value="z_up_flip_y">右手系 Y 翻转</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">时间戳单位</span>
                  <select
                    value={csvMap.timeUnitScale}
                    onChange={(e) => setCsvMap({ ...csvMap, timeUnitScale: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={1}>秒 (s)</option>
                    <option value={1e-3}>毫秒 (ms)</option>
                    <option value={1e-6}>微秒 (us)</option>
                    <option value={1e-9}>纳秒 (ns)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Doppler 符号翻转</span>
                  <select
                    value={csvMap.dopplerSignFlip}
                    onChange={(e) => setCsvMap({ ...csvMap, dopplerSignFlip: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={1}>+1 (负值=接近)</option>
                    <option value={-1}>-1 (符号翻转)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">BIN 每点 Float32 数</span>
                  <select
                    value={binFloats}
                    onChange={(e) => setBinFloats(Number(e.target.value) as 4 | 5 | 6)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={4}>4 (KITTI: x y z i)</option>
                    <option value={5}>5 (FMCW: x y z i v_d)</option>
                    <option value={6}>6 (Boreas: x y z i v_d t)</option>
                  </select>
                </label>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500">
                ROS1/ROS2 bag (.bag / .db3 / .mcap) 请在 Ubuntu/WSL 本地运行 <code className="text-cyan-400">bridge/ros2_bag_adapter.py</code> 流式接入。
              </p>
            </div>
          </div>

          {/* Right Column: Integrity Audit + Mode A / B / C / D Workflows */}
          <div className="space-y-4 lg:col-span-8">
            {activeDs ? (
              <>
                {/* Integrity Audit Card */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                        字段完整性审计 — {activeDs.name}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-400">
                        Hash: {activeDs.dataHash} · GT 状态: {activeDs.integrity.gtQuality} · {activeDs.integrity.dopplerSignHint}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchExperimentMode('real_replay', activeDs.id)}
                      className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      启动模式 A：直接真实数据回放
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 font-mono text-[11px]">
                    {[
                      { label: 'XYZ', ok: activeDs.integrity.hasXyz },
                      { label: 'Intensity', ok: activeDs.integrity.hasIntensity },
                      { label: 'Doppler', ok: activeDs.integrity.hasDoppler },
                      { label: 'Timestamp', ok: activeDs.integrity.hasPerPointTimestamp },
                      { label: 'Ring', ok: activeDs.integrity.hasRing },
                      { label: 'IMU', ok: activeDs.integrity.hasImu },
                      { label: 'GT/Ref', ok: activeDs.integrity.hasGroundTruth },
                    ].map((f) => (
                      <div
                        key={f.label}
                        className={`flex items-center gap-1.5 rounded border px-2 py-1.5 ${
                          f.ok
                            ? 'border-emerald-800/80 bg-emerald-950/30 text-emerald-300'
                            : 'border-amber-800/80 bg-amber-950/30 text-amber-300'
                        }`}
                      >
                        {f.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                        <span>{f.label}</span>
                      </div>
                    ))}
                  </div>

                  {activeDs.integrity.warnings.length > 0 && (
                    <div className="mt-3 space-y-1 rounded border border-amber-800/70 bg-amber-950/25 p-2.5 text-xs text-amber-200">
                      {activeDs.integrity.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mode B: Non-Destructive Perturbation */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                        模式 B · 真实数据非破坏性扰动（生成版本化派生数据集）
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        原数据集保持只读锁定；注入可控测距/多普勒噪声、速度零偏、时间同步偏移、点云丢失、IMU 漂移与传感器失锁窗口。
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGeneratePerturbation}
                        className="rounded border border-amber-500/70 bg-amber-950/60 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/70"
                      >
                        生成扰动副本
                      </button>
                      <button
                        type="button"
                        onClick={() => onLaunchExperimentMode('real_perturbation', activeDs.id)}
                        className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500"
                      >
                        启动模式 B
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">附加测距噪声 σ (m)</span>
                      <input
                        type="number"
                        step={0.01}
                        value={pertCfg.addRangeNoiseStd}
                        onChange={(e) => setPertCfg({ ...pertCfg, addRangeNoiseStd: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">附加 Doppler 噪声 (m/s)</span>
                      <input
                        type="number"
                        step={0.02}
                        value={pertCfg.addDopplerNoiseStd}
                        onChange={(e) => setPertCfg({ ...pertCfg, addDopplerNoiseStd: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Doppler 零偏 (m/s)</span>
                      <input
                        type="number"
                        step={0.05}
                        value={pertCfg.addDopplerBiasMps}
                        onChange={(e) => setPertCfg({ ...pertCfg, addDopplerBiasMps: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">额外点云缺失率</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0}
                        max={0.9}
                        value={pertCfg.extraDropoutRate}
                        onChange={(e) => setPertCfg({ ...pertCfg, extraDropoutRate: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">时间偏移 Δt (s)</span>
                      <input
                        type="number"
                        step={0.005}
                        value={pertCfg.addTimeOffsetSec}
                        onChange={(e) => setPertCfg({ ...pertCfg, addTimeOffsetSec: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">失锁起始帧 (-1关)</span>
                      <input
                        type="number"
                        value={pertCfg.blackoutStartFrame}
                        onChange={(e) => setPertCfg({ ...pertCfg, blackoutStartFrame: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">失锁结束帧</span>
                      <input
                        type="number"
                        value={pertCfg.blackoutEndFrame}
                        onChange={(e) => setPertCfg({ ...pertCfg, blackoutEndFrame: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">版本标签</span>
                      <input
                        type="text"
                        value={pertCfg.versionTag}
                        onChange={(e) => setPertCfg({ ...pertCfg, versionTag: e.target.value })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                  </div>
                </div>

                {/* Mode C & Mode D: PCA Surfel Reconstruction & Mixed Reality */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        <Layers className="h-3.5 w-3.5" />
                        模式 C / D · 真实点云 PCA Surfel 重建、新传感器重扫描与虚实融合
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        通过局部体素协方差 PCA 拟合可射线求交的 Surfel 面元，严格区分真实观测区 / 稀疏推估区 / 地面补全区，并在模式 D 中叠加虚拟动态车流与真实遮挡。
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-slate-300">
                        <span>体素(m):</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0.5}
                          max={3.0}
                          value={surfelVoxelM}
                          onChange={(e) => setSurfelVoxelM(Number(e.target.value))}
                          className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleReconstructSurfels}
                        className="flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        执行 Surfel 重建
                      </button>
                    </div>
                  </div>

                  {reconstructedWorld && (
                    <div className="mt-4 rounded border border-cyan-900/70 bg-slate-950/70 p-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">总重建面元</div>
                          <div className="text-base font-bold text-slate-100">{reconstructedWorld.totalSurfels}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-cyan-400">■ 真实观测区 (observed)</div>
                          <div className="text-base font-bold text-cyan-300">{reconstructedWorld.observedCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-amber-400">■ 稀疏推估区 (inferred)</div>
                          <div className="text-base font-bold text-amber-300">{reconstructedWorld.inferredCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-violet-400">■ 地面补全区 (completed)</div>
                          <div className="text-base font-bold text-violet-300">{reconstructedWorld.completedCount}</div>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onLaunchExperimentMode('reconstruct_rescan', activeDs.id)}
                          className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
                        >
                          进入模式 C：重建环境重扫描
                        </button>
                        <button
                          type="button"
                          onClick={() => onLaunchExperimentMode('mixed_reality', activeDs.id)}
                          className="rounded bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                        >
                          进入模式 D：虚实融合 (叠加虚拟动态目标 + 遮挡)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-64 items-center justify-center rounded border border-slate-800 bg-[#0E131D] text-sm text-slate-400">
                请先在上方点击加载内置样本数据集，或导入本地点云文件。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
