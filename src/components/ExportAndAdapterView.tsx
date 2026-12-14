import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  HardDriveDownload,
  PlugZap,
  Play,
  Square,
  Upload,
  RefreshCw,
  Server,
  Terminal,
} from 'lucide-react';
import { LocalBridgeClient, type BridgeConnectionState } from '../core/bridgeClient';
import { externalTrajectoryToTum, parseExternalTum, runExternalDataset, type ExternalDatasetRun, type ExternalTrajectoryPoint } from '../core/externalAlgorithm';
import { checkAlgorithmDatasetCompatibility, isBridgeAlgorithm, parseAlgorithmParameters } from '../core/algorithmRegistry';
import { ExternalAlgorithmGuide } from './ExternalAlgorithmGuide';
import {
  exportCalibrationJson,
  exportExperimentReportJson,
  exportImuToCsv,
  exportScanToBinary,
  exportScanToCsv,
  exportScanToPcd,
  exportScanToPly,
  exportTrajectoryToTum,
  triggerBinaryDownload,
  triggerTextDownload,
} from '../core/export';
import type {
  EgoMotionConfig,
  FmcwLidarConfig,
  ImuConfig,
  RecordedFrame,
  ScenePresetId,
  SequenceMetricsSummary,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  AlgorithmPluginEntry,
  ManagedDataset,
  SensorCalibration,
} from '../core/types';
import type { Locale } from '../i18n';

interface ExportAndAdapterViewProps {
  locale: Locale;
  scenePreset: ScenePresetId;
  seed: number;
  algorithmId: SlamAlgorithmId;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  slamParams: SlamAlgorithmParams;
  recordedFrames: RecordedFrame[];
  activeFrame: RecordedFrame | null;
  summary: SequenceMetricsSummary;
  bridgeState: BridgeConnectionState;
  bridgeToken: string;
  onChangeBridgeToken: (token: string) => void;
  onChangeBridgeUrl: (url: string) => void;
  onCheckBridge: () => Promise<void>;
  onSaveProject: () => void;
  selectedDataset?: ManagedDataset | null;
  externalPlugins?: AlgorithmPluginEntry[];
  selectedExternalPluginId?: string | null;
  calibration?: SensorCalibration;
  onExternalRunComplete?: (run: ExternalDatasetRun) => void;
  onImportExternalTrajectory?: (trajectory: ExternalTrajectoryPoint[], name: string) => void;
}

export const ExportAndAdapterView: React.FC<ExportAndAdapterViewProps> = ({
  locale,
  scenePreset,
  seed,
  algorithmId,
  lidarConfig,
  imuConfig,
  egoConfig,
  slamParams,
  recordedFrames,
  activeFrame,
  summary,
  bridgeState,
  bridgeToken,
  onChangeBridgeToken,
  onChangeBridgeUrl,
  onCheckBridge,
  onSaveProject,
  selectedDataset,
  externalPlugins = [],
  selectedExternalPluginId,
  onExternalRunComplete,
  onImportExternalTrajectory,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [externalPluginId, setExternalPluginId] = useState(selectedExternalPluginId ?? '');
  const [runParamsJson, setRunParamsJson] = useState(externalPlugins.find((p) => p.id === selectedExternalPluginId)?.customParamsJson ?? '{}');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [externalRun, setExternalRun] = useState<ExternalDatasetRun | null>(null);
  const [importedTrajectory, setImportedTrajectory] = useState<ExternalTrajectoryPoint[] | null>(null);
  const abortRun = useRef<AbortController | null>(null);
  const tumInput = useRef<HTMLInputElement>(null);
  const availablePlugins = externalPlugins.filter((p) => isBridgeAlgorithm(p) || p.status === 'requires_offline');
  const selectedPlugin = availablePlugins.find((p) => p.id === externalPluginId);
  const parameterError = useMemo(() => {
    try { parseAlgorithmParameters(runParamsJson); return null; }
    catch (error) { return (error as Error).message; }
  }, [runParamsJson]);
  const selectedCompatibility = selectedPlugin && selectedDataset
    ? checkAlgorithmDatasetCompatibility(selectedPlugin, selectedDataset.integrity, locale) : null;
  const missingImuInterval = !!(selectedPlugin?.capabilities.usesImu && selectedDataset?.frames.some((f, i) => i > 0 && !f.imuSamples.length));
  const completeDataset = !!selectedDataset?.frames.length && selectedDataset.frames.length === selectedDataset.frameCount;
  const datasetCalibration = selectedDataset?.calibration;
  const completeCalibration = !!datasetCalibration?.extrinsicLidarInImu
    && typeof datasetCalibration.scanPeriodSec === 'number' && Number.isFinite(datasetCalibration.scanPeriodSec) && datasetCalibration.scanPeriodSec > 0
    && Number.isFinite(datasetCalibration.nominalTimeOffsetSec) && Number.isFinite(datasetCalibration.gravity)
    && (datasetCalibration.dopplerSignConvention === 'approaching_negative' || datasetCalibration.dopplerSignConvention === 'approaching_positive');
  const canRunBridge = !!selectedPlugin && isBridgeAlgorithm(selectedPlugin) && completeDataset
    && selectedCompatibility?.compatible && !missingImuInterval && completeCalibration && !parameterError;
  useEffect(() => {
    if (selectedExternalPluginId) setExternalPluginId(selectedExternalPluginId);
  }, [selectedExternalPluginId]);
  useEffect(() => () => abortRun.current?.abort(), []);
  useEffect(() => {
    setRunParamsJson(selectedPlugin?.customParamsJson ?? '{}');
  }, [selectedPlugin?.id, selectedPlugin?.customParamsJson]);
  useEffect(() => {
    setExternalRun(null); setProgress(0);
  }, [externalPluginId, selectedDataset?.id, selectedDataset?.dataHash]);

  const handleRun = async () => {
    const plugin = selectedPlugin;
    if (!canRunBridge || !plugin || !selectedDataset) {
      setStatusMsg('请使用可桥接的适配器、完整序列和归档标定；补齐算法需要的 Doppler / IMU 观测后运行。');
      return;
    }
    const controller = new AbortController();
    abortRun.current = controller;
    setRunning(true); setProgress(0); setExternalRun(null);
    try {
      const result = await runExternalDataset(new LocalBridgeClient(bridgeState.url, bridgeToken), { ...plugin, customParamsJson: runParamsJson }, selectedDataset,
        datasetCalibration as SensorCalibration, { signal: controller.signal, onProgress: (count) => setProgress(count) });
      // The overlay callback may switch views and unmount this panel. Let users download the run before navigating.
      setExternalRun(result);
      setStatusMsg(`${result.status === 'completed' ? '外部运行完成' : '运行已取消，保留已返回估计'}：${result.processedFrames}/${result.requestedFrames} 帧。${result.warnings.join(' ')}`);
    } catch (error) {
      setStatusMsg(`外部运行失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRunning(false); abortRun.current = null;
    }
  };

  const allImu = recordedFrames.flatMap((f) => f.imuSamples);
  const scanPts = activeFrame?.scan ?? [];
  const fIdx = activeFrame?.frameIndex ?? 0;

  const notify = (m: string) => setStatusMsg(m);

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        <div className="border-b border-slate-800 pb-4">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <HardDriveDownload className="h-5 w-5 text-cyan-400" />
            {locale === 'zh' ? '科研数据导出与本地算力桥接 (Ubuntu / WSL2 / ROS2 / Docker)' : 'Scientific Exporters & Local Research Bridge'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {(locale === "en" ? "Export PCD v0.7, PLY, CSV, 40-byte binary points with int64 nanosecond timestamps, TUM trajectories, IMU, calibration, or a project snapshot. Connect the local bridge for external C++, Python or ROS 2 processing." : "导出标准机器人科研格式（PCD v0.7 / PLY / CSV / 40B 二进制含 int64 ns 时间戳 / TUM 轨迹 / IMU / 外参标定 / 项目快照），或连接本地桥接服务对接 C++/Python/ROS2 算法与 GPU 算力。")}
          </p>
        </div>

        {statusMsg && (
          <div className="rounded border border-cyan-800 bg-cyan-950/40 px-3 py-2 font-mono text-xs text-cyan-200">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Scientific File Exporters */}
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded border border-cyan-800 bg-[#0E131D] p-4 space-y-3">
              <h2 className="text-xs font-semibold text-cyan-300">{(locale === "en" ? "Full dataset · external replay and trajectory import" : "完整数据集 · 外部算法运行与轨迹导入")}</h2>
              <p className="text-xs text-slate-400">
                {selectedDataset ? `${selectedDataset.name} · ${selectedDataset.frames.length} ${locale === 'en' ? 'frames' : '帧'}` : (locale === "en" ? "Select an archived or imported full sequence in Datasets first." : "请先在数据集中心选中已归档或导入的完整序列。")}
                {' '}{locale === 'en' ? 'Only observations, IMU, timestamps and nominal calibration are sent.' : '运行时只发送观测、IMU、实际时间与名义标定。'}
              </p>
              <select value={externalPluginId} onChange={(e) => setExternalPluginId(e.target.value)} disabled={running}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-2 text-xs">
                <option value="">{(locale === "en" ? "Select an available external adapter" : "选择已实现的外部适配器")}</option>
                <optgroup label={locale === 'zh' ? '本地 NDJSON · 网页桥接 / 离线' : 'Local NDJSON · bridge / offline'}>
                  {availablePlugins.filter(isBridgeAlgorithm).map((plugin) => <option key={plugin.id} value={plugin.id}>{plugin.name}</option>)}
                </optgroup>
                <optgroup label={locale === 'zh' ? '离线 ROS · 本地运行后导入' : 'Offline ROS · run locally, then import'}>
                  {availablePlugins.filter((p) => p.status === 'requires_offline').map((plugin) => <option key={plugin.id} value={plugin.id}>{plugin.name}</option>)}
                </optgroup>
              </select>
              {selectedCompatibility?.warnings.length ? <div role="status" className="rounded border border-amber-800 bg-amber-950/30 p-2 text-xs text-amber-200">
                {selectedCompatibility.warnings.join(' ')}
              </div> : null}
              {selectedDataset && !completeDataset && <p className="text-xs text-amber-300">{(locale === "en" ? "External replay requires all frames declared in the archive." : "当前归档不含声明的完整帧序列，不能启动外部回放。")}</p>}
              {missingImuInterval && <p className="text-xs text-amber-300">{(locale === "en" ? "At least one non-initial frame interval has no IMU sample. This algorithm cannot run." : "至少一个非初始帧区间没有 IMU 样本；当前算法不能运行。")}</p>}
              {selectedDataset && selectedPlugin && !completeCalibration && <p className="text-xs text-amber-300">{(locale === "en" ? "Nominal calibration is incomplete. Export extrinsics, scan period, time offset and Doppler sign, or specify --calibration offline. Current UI settings do not fill missing archive fields." : "归档缺少完整名义标定。请导出包含外参、扫描周期、时间偏差与 Doppler 符号的完整归档，或在离线命令中显式提供 --calibration；不使用当前界面设置填补旧数据。")}</p>}
              {selectedPlugin?.status === 'requires_offline' && <p className="text-xs text-cyan-200">{(locale === "en" ? "Replay FMCW-LIO in a local ROS 1 environment. Run the command below, then import the resulting optical-centre TUM trajectory." : "FMCW-LIO 在本地 ROS 1 环境执行整段回放。运行下方命令后，将生成的光心 TUM 导入这里。")}</p>}
              {selectedPlugin && <ExternalAlgorithmGuide pluginId={selectedPlugin.id} locale={locale} />}
              {selectedPlugin && isBridgeAlgorithm(selectedPlugin) && <label className="block space-y-1 text-xs">
                <span className="text-slate-300">{locale === 'zh' ? '当前运行参数 JSON（记录在运行报告中）' : 'Parameters for this run (saved in the run report)'}</span>
                <textarea value={runParamsJson} onChange={(event) => setRunParamsJson(event.target.value)} disabled={running}
                  rows={6} className="w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-slate-200" />
                {selectedPlugin.capabilities.outputsMap && <span className="block text-[11px] text-slate-400">{locale === 'zh' ? '每次运行请为 output_map 与 output_manifest 选择新的本地路径；上游适配器不会覆盖旧地图。' : 'Choose fresh local output_map and output_manifest paths for each run; the adapter does not overwrite an earlier map.'}</span>}
                {parameterError && <span role="alert" className="block text-amber-300">{parameterError}</span>}
              </label>}
              <div className="flex flex-wrap gap-2 text-xs">
                {selectedPlugin?.status !== 'requires_offline' && <button type="button" onClick={handleRun}
                  disabled={running || !bridgeState.connected || !bridgeToken.trim() || !canRunBridge}
                  className="flex items-center gap-1.5 rounded bg-cyan-700 px-3 py-2 text-white disabled:opacity-40">
                  <Play className="h-3.5 w-3.5" />{(locale === "en" ? "Replay selected full dataset" : "运行选中的完整数据集")}
                </button>}
                {selectedPlugin?.status !== 'requires_offline' && <button type="button" disabled={!running} onClick={() => abortRun.current?.abort()}
                  className="flex items-center gap-1.5 rounded border border-slate-700 px-3 py-2 disabled:opacity-40">
                  <Square className="h-3.5 w-3.5" />{(locale === "en" ? "Stop" : "停止")}
                </button>}
                <button type="button" disabled={!externalRun?.trajectory.length} onClick={() => externalRun && triggerTextDownload(
                  `${externalRun.pluginId}_${externalRun.status}.tum`, externalTrajectoryToTum(externalRun.trajectory, externalRun.pluginName))}
                  className="rounded border border-slate-700 px-3 py-2 disabled:opacity-40">{(locale === "en" ? "Download estimated TUM" : "下载估计 TUM")}</button>
                <button type="button" disabled={!externalRun} onClick={() => externalRun && triggerTextDownload(
                  `${externalRun.pluginId}_${externalRun.status}.run.json`, JSON.stringify(externalRun, null, 2), 'application/json')}
                  className="rounded border border-slate-700 px-3 py-2 disabled:opacity-40">{(locale === "en" ? "Download run log" : "下载运行记录")}</button>
                <button type="button" disabled={!externalRun?.trajectory.length || !onExternalRunComplete} onClick={() => {
                  if (!externalRun || !onExternalRunComplete) return;
                  try { onExternalRunComplete(externalRun); }
                  catch (error) { setStatusMsg(`轨迹叠加失败：${(error as Error).message}`); }
                }} className="rounded border border-violet-600 px-3 py-2 text-violet-200 disabled:opacity-40">{(locale === "en" ? "Overlay trajectory in Simulation" : "在工作台叠加轨迹")}</button>
              </div>
              {running && <p role="status" className="font-mono text-xs text-cyan-300">已完成 {progress}/{selectedDataset?.frames.length} 帧；等待当前帧返回后再发送下一帧。</p>}
              <input ref={tumInput} type="file" accept=".tum,.txt" className="hidden" onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                try {
                  const trajectory = parseExternalTum(await file.text());
                  onImportExternalTrajectory?.(trajectory, file.name);
                  setImportedTrajectory(trajectory);
                  setStatusMsg(`已导入估计轨迹 ${file.name}：${trajectory.length} 个时间戳，未修改参考真值。`);
                } catch (error) { setStatusMsg(`轨迹导入失败：${(error as Error).message}`); }
              }} />
              <button type="button" onClick={() => tumInput.current?.click()}
                className="flex items-center gap-1.5 rounded border border-emerald-700 px-3 py-2 text-xs text-emerald-300">
                <Upload className="h-3.5 w-3.5" />{(locale === "en" ? "Import offline estimated trajectory (.tum / .txt)" : "导入离线算法的估计轨迹 (.tum / .txt)")}
              </button>
              {importedTrajectory && <p className="font-mono text-[11px] text-slate-400">
                {importedTrajectory.length} poses · {importedTrajectory[0].timestamp.toFixed(6)}–{importedTrajectory[importedTrajectory.length - 1].timestamp.toFixed(6)} s
              </p>}
              <p className="text-[11px] leading-relaxed text-slate-500">{(locale === "en" ? "Browser-only workflow: download the complete .fmcw4d.json, run the offline command to generate TUM and local PLY, then import the estimate. DICP and Dynamic-ICP run upstream code, and FMCW-LIO uses offline ROS 1. The reference Python example estimates Doppler translation at fixed orientation only." : "纯网页使用：下载完整 .fmcw4d.json，按所选算法的离线命令生成 TUM 与本地 PLY，再导入估计轨迹。Doppler-ICP 和 Dynamic-ICP 调用实际上游代码；FMCW-LIO 走离线 ROS 1。参考 Python 例程仅做固定姿态的 Doppler 平移里程计。")}</p>
              <p className="text-[11px] leading-relaxed text-slate-500">{(locale === "en" ? "Adapters run within the --exec-dir allowlist. The browser only registers commands and sends observations. Use offline export and replay if the browser cannot reach the local service." : "适配器文件在你本机的 --exec-dir 允许目录内运行，网页只注册命令并传输观测。若浏览器阻止网页连接本地服务，可使用上面的文件导出与离线运行流程。")}</p>
            </div>
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  {(locale === "en" ? "Standard sensor and trajectory export" : "标准传感器与轨迹数据导出")}
                </h2>
                <span className="font-mono text-[11px] text-slate-400">
                  {locale === 'en' ? 'Recorded' : '已录'} {recordedFrames.length} {locale === 'en' ? 'frames · scan' : '帧 · 当前帧'} #{fIdx} ({scanPts.length} {locale === 'en' ? 'points' : '点'})
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <button
                  type="button"
                  disabled={scanPts.length === 0}
                  onClick={() => {
                    triggerTextDownload(`fmcw_frame_${fIdx}.pcd`, exportScanToPcd(scanPts));
                    notify(`已导出 PCD v0.7 点云 (${scanPts.length} 点，含 intensity/doppler/timestamp)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{(locale === "en" ? "Current scan (.pcd v0.7)" : "当前帧点云 (.pcd v0.7)")}</span>
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                </button>

                <button
                  type="button"
                  disabled={scanPts.length === 0}
                  onClick={() => {
                    triggerTextDownload(`fmcw_frame_${fIdx}.ply`, exportScanToPly(scanPts));
                    notify(`已导出 PLY ASCII 点云 (${scanPts.length} 点)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{(locale === "en" ? "Current scan (.ply ASCII)" : "当前帧点云 (.ply ASCII)")}</span>
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                </button>

                <button
                  type="button"
                  disabled={scanPts.length === 0}
                  onClick={() => {
                    triggerTextDownload(`fmcw_frame_${fIdx}.csv`, exportScanToCsv(scanPts), 'text/csv');
                    notify(`已导出 CSV 点云含 ns 时间戳与噪声标准差`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{(locale === "en" ? "Current scan (.csv, all columns)" : "当前帧点云 (.csv 完整列)")}</span>
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                </button>

                <button
                  type="button"
                  disabled={scanPts.length === 0}
                  onClick={() => {
                    triggerBinaryDownload(`fmcw_frame_${fIdx}.fmcwbin`, exportScanToBinary(fIdx, scanPts));
                    notify(`已导出 40B/pt 二进制帧 (.fmcwbin，完整保留 int64 纳秒时间戳)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{(locale === "en" ? "Binary scan (.fmcwbin)" : "高性能二进制帧 (.fmcwbin)")}</span>
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                </button>

                <button
                  type="button"
                  disabled={allImu.length === 0}
                  onClick={() => {
                    triggerTextDownload(`fmcw_imu_${scenePreset}.csv`, exportImuToCsv(allImu), 'text/csv');
                    notify(`已导出 IMU 惯导流 (${allImu.length} 条记录)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{locale === 'en' ? 'IMU stream' : '多 IMU 序列'} (.csv · {allImu.length} {locale === 'en' ? 'records' : '条'})</span>
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(`fmcw_calibration_${scenePreset}.json`, exportCalibrationJson(lidarConfig, imuConfig, egoConfig), 'application/json');
                    notify('已导出多传感器内外参标定文件 (.json)');
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500"
                >
                  <span>{(locale === "en" ? "Sensor extrinsics (.json)" : "传感器标定外参 (.json)")}</span>
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                </button>

                <button
                  type="button"
                  disabled={!recordedFrames.length || recordedFrames.some((f) => !f.evaluation.gtAvailable)}
                  onClick={() => {
                    triggerTextDownload(
                      `gt_trajectory_${scenePreset}.tum.txt`,
                      exportTrajectoryToTum(recordedFrames.map((f) => ({ timestamp: f.timestamp, pose: f.truth.pose })), 'Ground Truth Trajectory')
                    );
                    notify(`已导出 TUM 真值轨迹 (${recordedFrames.length} 帧)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{summary.gtQuality === 'no_gt' ? (locale === "en" ? "No complete reference trajectory" : "无完整参考轨迹") : summary.gtQuality === 'reference_traj' ? (locale === "en" ? "Reference trajectory (TUM .txt)" : "参考轨迹 (TUM .txt)") : (locale === "en" ? "Ground truth trajectory (TUM .txt)" : "真值轨迹 (TUM .txt)")}</span>
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                </button>

                <button
                  type="button"
                  disabled={recordedFrames.length === 0}
                  onClick={() => {
                    triggerTextDownload(
                      `est_${algorithmId}_${scenePreset}.tum.txt`,
                      exportTrajectoryToTum(recordedFrames.map((f) => ({ timestamp: f.timestamp, pose: f.slamOutput.pose })), `Estimated Trajectory (${algorithmId})`)
                    );
                    notify(`已导出 TUM 估计轨迹 (${algorithmId})`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>{(locale === "en" ? "Estimated trajectory (TUM .txt)" : "估计轨迹 (TUM .txt)")}</span>
                  <Download className="h-3.5 w-3.5 text-rose-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(
                      `experiment_report_${scenePreset}_${algorithmId}.json`,
                      exportExperimentReportJson({
                        scenePreset,
                        seed,
                        algorithmId,
                        lidarConfig,
                        imuConfig,
                        egoConfig,
                        slamParams,
                        summary,
                        frames: recordedFrames,
                      }),
                      'application/json'
                    );
                    notify('已导出完整实验配置与指标 JSON 报告');
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500"
                >
                  <span>{(locale === "en" ? "Full experiment report (.json)" : "完整实验报告 (.json)")}</span>
                  <Download className="h-3.5 w-3.5 text-indigo-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSaveProject();
                    notify('已保存完整项目状态快照 (.fmcwproj.json)');
                  }}
                  className="flex items-center justify-between rounded border border-cyan-700 bg-cyan-950/40 px-3 py-2 text-cyan-200 hover:bg-cyan-900/50"
                >
                  <span>{(locale === "en" ? "Save project snapshot (.fmcwproj.json)" : "保存工程快照 (.fmcwproj.json)")}</span>
                  <Download className="h-3.5 w-3.5 text-cyan-300" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: Local Research Bridge Status & Real Deployment Instructions */}
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <Server className="h-4 w-4" />
                  {(locale === "en" ? "Local Research Bridge" : "本地科研桥接服务 (Local Research Bridge)")}
                </h2>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                    bridgeState.connected
                      ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300'
                      : 'border-rose-800/80 bg-rose-950/40 text-rose-300'
                  }`}
                >
                  {bridgeState.connected ? 'CONNECTED' : 'DISCONNECTED'}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    value={bridgeState.url}
                    onChange={(e) => onChangeBridgeUrl(e.target.value)}
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200"
                    placeholder="http://127.0.0.1:8765"
                  />
                  <button
                    type="button"
                    disabled={bridgeState.checking}
                    onClick={onCheckBridge}
                    className="flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${bridgeState.checking ? 'animate-spin' : ''}`} />
                    {locale === 'zh' ? '检测连接' : 'Check'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={bridgeToken}
                    onChange={(e) => onChangeBridgeToken(e.target.value)}
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200"
                    placeholder={
                      locale === 'zh'
                        ? '输入本地桥接控制台打印的 FMCW_BRIDGE_TOKEN（仅保存在内存）'
                        : 'Paste startup FMCW_BRIDGE_TOKEN (kept in memory only, never persisted)'
                    }
                  />
                </div>
              </div>

              {bridgeState.connected && bridgeState.health ? (
                <div className="rounded border border-emerald-800/70 bg-emerald-950/30 p-3 font-mono text-[11px] text-emerald-200 space-y-1">
                  <div>Platform: {bridgeState.health.platform} · Python {bridgeState.health.pythonVersion}</div>
                  <div>ROS2: {bridgeState.health.ros2Available ? 'Detected' : 'Not Detected'} · GPU: {bridgeState.health.gpuName ?? 'CPU Only'}</div>
                  <div>Auth: {bridgeState.health.authRequired ? 'Bearer Token Enforced' : 'Open'} · Registered: {bridgeState.health.registeredAlgorithms.join(', ') || '(none)'}</div>
                </div>
              ) : (
                <div className="rounded border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-amber-300 font-medium">
                    <PlugZap className="h-3.5 w-3.5" />
                    {locale === 'zh'
                      ? '当前未连接到本地桥接服务（浏览器端不伪造本地 GPU/ROS2 访问）'
                      : 'Local bridge disconnected (browser never fakes local GPU/ROS2 execution)'}
                  </div>
                  {bridgeState.lastError && <p className="font-mono text-[10px] text-slate-500">{bridgeState.lastError}</p>}
                </div>
              )}

              <div className="rounded border border-slate-800 bg-[#070B12] p-3 font-mono text-[11px] text-slate-300 space-y-2">
                <div className="flex items-center gap-1.5 text-cyan-400">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>
                    {locale === 'zh'
                      ? '安全加固本地桥接服务（仅绑定 127.0.0.1 + Bearer Token + 严格 Origin 校验 + shell=False 子进程）：'
                      : 'Hardened Local Bridge (127.0.0.1 loopback + Bearer Token + Origin allowlist + shell=False subprocesses):'}
                  </span>
                </div>
                <pre className="overflow-x-auto text-[10px] leading-relaxed text-slate-300">
{`# 1. Start the hardened local bridge (prints ephemeral FMCW_BRIDGE_TOKEN)
python3 bridge/bridge_server.py --port 8765 --exec-dir . --allowed-origin https://hsief.github.io

# 2. Verify security & real subprocess execution end-to-end
python3 bridge/test_bridge.py

# 3. Offline: downloaded browser archive -> actual adapter -> TUM estimate
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/reference.tum

# 4. Import outputs/reference.tum with the trajectory import button above`}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
