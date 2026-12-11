import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import type { ConsoleLogEntry, FrameEvaluation } from '../core/types';
import type { Locale } from '../i18n';

interface BottomTelemetryDockProps {
  locale: Locale;
  isRunning: boolean;
  onToggleRun: () => void;
  onStepFrame: () => void;
  onReset: () => void;
  playbackSpeed: number;
  onChangePlaybackSpeed: (spd: number) => void;
  totalFrames: number;
  viewFrameIndex: number;
  onScrubFrame: (idx: number) => void;
  evaluations: FrameEvaluation[];
  logs: ConsoleLogEntry[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

function MiniLineChart({
  title,
  unit,
  series,
  color,
}: {
  title: string;
  unit: string;
  series: number[];
  color: string;
}) {
  const w = 260;
  const h = 72;
  const pad = 6;
  const latest = series.length > 0 ? series[series.length - 1] : 0;
  const maxV = Math.max(1e-3, ...series);
  const minV = Math.min(0, ...series);
  const span = Math.max(1e-4, maxV - minV);

  const pts = series
    .map((v, i) => {
      const x = pad + (series.length > 1 ? (i / (series.length - 1)) * (w - 2 * pad) : 0);
      const y = h - pad - ((v - minV) / span) * (h - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="rounded border border-slate-800 bg-[#0B101A] p-2">
      <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
        <span className="text-slate-400">{title}</span>
        <span style={{ color }} className="font-semibold tabular-nums">
          {series.length ? `${latest.toFixed(3)} ${unit}` : 'N/A'}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[68px] w-full">
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#1E293B" strokeWidth={1} />
        <line x1={pad} y1={h / 2} x2={w - pad} y2={h / 2} stroke="#1E293B" strokeDasharray="3 3" strokeWidth={1} />
        {series.length >= 2 && (
          <polyline fill="none" stroke={color} strokeWidth={1.6} points={pts} />
        )}
      </svg>
    </div>
  );
}

export const BottomTelemetryDock: React.FC<BottomTelemetryDockProps> = ({
  locale,
  isRunning,
  onToggleRun,
  onStepFrame,
  onReset,
  playbackSpeed,
  onChangePlaybackSpeed,
  totalFrames,
  viewFrameIndex,
  onScrubFrame,
  evaluations,
  logs,
  collapsed,
  onToggleCollapsed,
}) => {
  const [subTab, setSubTab] = useState<'charts' | 'console'>('charts');

  const ateSeries = evaluations.every((e) => e.gtAvailable) ? evaluations.map((e) => e.atePositionError) : [];
  const dopSeries = evaluations.map((e) => e.meanDopplerResidual);
  const eigSeries = evaluations.map((e) => e.minEigenvalue);
  const rtSeries = evaluations.map((e) => e.runtimeMs);

  return (
    <div
      className={`flex shrink-0 flex-col border-t border-slate-800 bg-[#0D121C] text-slate-200 transition-all ${
        collapsed ? 'h-[40px]' : 'h-[192px]'
      }`}
    >
      {/* Timeline & Playback Control Bar */}
      <div className="flex h-[40px] shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 px-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleRun}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold ${
              isRunning ? 'bg-amber-600 text-slate-950' : 'bg-cyan-600 text-slate-950 hover:bg-cyan-500'
            }`}
          >
            {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isRunning ? (locale === 'zh' ? '暂停' : 'Pause') : locale === 'zh' ? '运行' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={onStepFrame}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] hover:border-cyan-500"
            title="单步执行"
          >
            <StepForward className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] hover:border-cyan-500"
            title="重置"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <select
            aria-label="Playback Speed"
            value={playbackSpeed}
            onChange={(e) => onChangePlaybackSpeed(Number(e.target.value))}
            className="ml-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-cyan-300"
          >
            <option value={0.25}>0.25×</option>
            <option value={0.5}>0.5×</option>
            <option value={1}>1.0×</option>
            <option value={2}>2.0×</option>
            <option value={4}>4.0×</option>
            <option value={8}>8.0× (加速)</option>
          </select>
        </div>

        {/* Offline Frame Scrubber */}
        <div className="flex flex-1 items-center gap-2.5 max-w-[600px]">
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            F {viewFrameIndex}/{Math.max(0, totalFrames - 1)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalFrames - 1)}
            value={Math.min(viewFrameIndex, Math.max(0, totalFrames - 1))}
            onChange={(e) => onScrubFrame(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
          />
        </div>

        {/* Chart/Console Switch + Collapse */}
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setSubTab('charts');
              if (collapsed) onToggleCollapsed();
            }}
            className={`flex items-center gap-1 rounded border px-2 py-0.5 ${
              subTab === 'charts' && !collapsed
                ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200'
                : 'border-slate-800 bg-slate-900 text-slate-400'
            }`}
          >
            <TrendingUp className="h-3 w-3" />
            <span>实验曲线</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('console');
              if (collapsed) onToggleCollapsed();
            }}
            className={`flex items-center gap-1 rounded border px-2 py-0.5 ${
              subTab === 'console' && !collapsed
                ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200'
                : 'border-slate-800 bg-slate-900 text-slate-400'
            }`}
          >
            <Terminal className="h-3 w-3" />
            <span>控制台 ({logs.length})</span>
          </button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
            title={collapsed ? '展开底部面板' : '折叠底部面板'}
          >
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Collapsible Content Area */}
      {!collapsed && (
        <div className="flex-1 overflow-hidden p-2.5">
          {subTab === 'charts' ? (
            <div className="grid h-full grid-cols-2 gap-2.5 lg:grid-cols-4">
              <MiniLineChart title="ATE 3D 位置误差" unit="m" series={ateSeries} color="#22D3EE" />
              <MiniLineChart title="平均 Doppler 残差" unit="m/s" series={dopSeries} color="#A78BFA" />
              <MiniLineChart title="6×6 最小特征值 λ_min" unit="" series={eigSeries} color="#10B981" />
              <MiniLineChart title="单帧求解耗时" unit="ms" series={rtSeries} color="#F59E0B" />
            </div>
          ) : (
            <div className="h-full overflow-y-auto rounded border border-slate-800 bg-[#070A10] p-2 font-mono text-[11px] space-y-0.5">
              {logs.length === 0 ? (
                <div className="text-slate-600">等待仿真运行或算法日志输出...</div>
              ) : (
                logs.slice(-60).map((entry) => (
                  <div key={entry.id} className="flex gap-2">
                    <span className="shrink-0 text-slate-600">[{entry.timestamp}]</span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-rose-400'
                          : entry.level === 'warn'
                          ? 'text-amber-300'
                          : entry.level === 'loop'
                          ? 'text-emerald-300'
                          : entry.level === 'metric'
                          ? 'text-cyan-300'
                          : 'text-slate-300'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
