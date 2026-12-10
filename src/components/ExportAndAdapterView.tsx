import React, { useState } from 'react';
import {
  Download,
  HardDriveDownload,
  PlugZap,
  RefreshCw,
  Server,
  Terminal,
} from 'lucide-react';
import type { BridgeConnectionState } from '../core/bridgeClient';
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
}) => {
  const [statusMsg, setStatusMsg] = useState('');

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
            导出标准机器人科研格式（PCD v0.7 / PLY / CSV / 40B 二进制含 int64 ns 时间戳 / TUM 轨迹 / IMU / 外参标定 / 项目快照），或连接本地桥接服务对接 C++/Python/ROS2 算法与 GPU 算力。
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
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  标准传感器与轨迹数据导出
                </h2>
                <span className="font-mono text-[11px] text-slate-400">
                  已录 {recordedFrames.length} 帧 · 当前帧 #{fIdx} ({scanPts.length} 点)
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
                  <span>当前帧点云 (.pcd v0.7)</span>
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
                  <span>当前帧点云 (.ply ASCII)</span>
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
                  <span>当前帧点云 (.csv 完整列)</span>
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
                  <span>高性能二进制帧 (.fmcwbin)</span>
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
                  <span>多 IMU 序列 (.csv · {allImu.length}条)</span>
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
                  <span>传感器标定外参 (.json)</span>
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                </button>

                <button
                  type="button"
                  disabled={recordedFrames.length === 0}
                  onClick={() => {
                    triggerTextDownload(
                      `gt_trajectory_${scenePreset}.tum.txt`,
                      exportTrajectoryToTum(recordedFrames.map((f) => ({ timestamp: f.timestamp, pose: f.truth.pose })), 'Ground Truth Trajectory')
                    );
                    notify(`已导出 TUM 真值轨迹 (${recordedFrames.length} 帧)`);
                  }}
                  className="flex items-center justify-between rounded border border-slate-700 bg-slate-900 px-3 py-2 hover:border-cyan-500 disabled:opacity-40"
                >
                  <span>真值轨迹 (TUM .txt)</span>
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
                  <span>估计轨迹 (TUM .txt)</span>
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
                  <span>完整实验报告 (.json)</span>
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
                  <span>保存工程快照 (.fmcwproj.json)</span>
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
                  本地科研桥接服务 (Local Research Bridge)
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
python3 bridge/bridge_server.py --port 8765

# 2. Verify security & real subprocess execution end-to-end
python3 bridge/test_bridge.py

# 3. Standalone external subprocess reference adapter (stdin/stdout JSON)
python3 bridge/sample_external_slam.py

# 4. Stream a ROS2 bag (.db3/.mcap) to the local bridge
python3 bridge/ros2_bag_adapter.py --bag /path/to/rosbag2`}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
