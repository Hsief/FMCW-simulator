/**
 * Interactive LiDAR Sensor Designer & Signal-Level FMCW Baseband Workbench.
 *
 * Capabilities:
 * - 14 LiDAR presets (explicitly marking commercial-inspired presets as Approximate Model
 *   and strictly disabling Doppler on ToF presets).
 * - 11 physical scan mechanisms with live 2D Azimuth-Elevation plot, 3D projected ray cone,
 *   multi-frame cumulative FOV coverage analyzer, and exact point-rate budget monitor.
 * - Custom CSV scan schedule editor & portable JSON sensor profile export/import.
 * - Interactive single/selected-echo signal-level FMCW chirp / beat / Radix-2 FFT inspector.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Columns2,
  Download,
  Play,
  Radar,
  Share2,
  Sliders,
  Upload,
  Waves,
} from 'lucide-react';
import { triggerTextDownload } from '../core/export';
import { simulateFmcwEchoSignal } from '../core/fmcwSignal';
import { RAD2DEG } from '../core/math';
import {
  applyLidarPreset,
  computeScanBudget,
  DEFAULT_FMCW_SIGNAL_CONFIG,
  evaluateCumulativeCoverage,
  exportSensorProfileJson,
  generateScanSchedule,
  importSensorProfileJson,
  LIDAR_PRESET_CATALOG,
  parseCustomScanCsv,
  resolveScanMechanism,
  SCAN_MECHANISM_CATALOG,
  sensorSupportsDoppler,
} from '../core/scanEngine';
import type {
  FiringOrder,
  FmcwLidarConfig,
  FmcwSignalConfig,
  LidarPresetId,
  MultiReturnMode,
  ScanMechanismId,
} from '../core/types';
import type { Locale } from '../i18n';

interface SensorDesignerViewProps {
  locale: Locale;
  lidarConfig: FmcwLidarConfig;
  onChangeLidarConfig: (next: FmcwLidarConfig) => void;
  onApplyAndGoToWorkbench: () => void;
  onCopyShareUrl?: () => Promise<boolean>;
}

const SAMPLE_CUSTOM_CSV = `# azimuth_deg, elevation_deg, time_frac, channel
-45.0, -12.0, 0.00, 0
-30.0, -8.0, 0.08, 1
-15.0, -4.0, 0.16, 2
0.0, 0.0, 0.25, 3
15.0, 4.0, 0.34, 4
30.0, 8.0, 0.42, 5
45.0, 12.0, 0.50, 6
30.0, -10.0, 0.62, 7
15.0, -5.0, 0.72, 8
0.0, 6.0, 0.82, 9
-15.0, 10.0, 0.90, 10
-35.0, 14.0, 0.98, 11`;

export const SensorDesignerView: React.FC<SensorDesignerViewProps> = ({
  locale,
  lidarConfig,
  onChangeLidarConfig,
  onApplyAndGoToWorkbench,
  onCopyShareUrl,
}) => {
  const [accumFrames, setAccumFrames] = useState(3);
  const [animateFrames, setAnimateFrames] = useState(false);
  const [previewFrameIdx, setPreviewFrameIdx] = useState(0);
  const [customCsvText, setCustomCsvText] = useState(SAMPLE_CUSTOM_CSV);
  const [statusNote, setStatusNote] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [compareMechanismB, setCompareMechanismB] = useState<ScanMechanismId>('risley_prism');

  // Signal-level FMCW echo inspector state
  const [echoRangeM, setEchoRangeM] = useState(42.5);
  const [echoVelMps, setEchoVelMps] = useState(-11.4);
  const [signalCfg, setSignalCfg] = useState<FmcwSignalConfig>(
    lidarConfig.signalModelSpec ?? DEFAULT_FMCW_SIGNAL_CONFIG
  );

  const azElCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareAzElCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ray3dCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeMech = resolveScanMechanism(lidarConfig);
  const mechMeta = SCAN_MECHANISM_CATALOG[activeMech];
  const supportsDoppler = sensorSupportsDoppler(lidarConfig);
  const budget = useMemo(() => computeScanBudget(lidarConfig), [lidarConfig]);

  const compareConfigB = useMemo<FmcwLidarConfig>(
    () => ({
      ...lidarConfig,
      presetId: 'custom',
      scanMechanism: compareMechanismB,
    }),
    [lidarConfig, compareMechanismB]
  );

  // Animate frame accumulation for non-repetitive mechanisms
  useEffect(() => {
    if (!animateFrames) return;
    const id = window.setInterval(() => {
      setPreviewFrameIdx((f) => (f + 1) % 24);
    }, 220);
    return () => window.clearInterval(id);
  }, [animateFrames]);

  // Compute rays across `accumFrames` for visualization
  const accumulatedRaySets = useMemo(() => {
    const sets: ReturnType<typeof generateScanSchedule>[] = [];
    for (let k = 0; k < accumFrames; k++) {
      sets.push(generateScanSchedule(lidarConfig, previewFrameIdx + k));
    }
    return sets;
  }, [lidarConfig, accumFrames, previewFrameIdx]);

  const compareRaySetsB = useMemo(() => {
    if (!compareMode) return [];
    const sets: ReturnType<typeof generateScanSchedule>[] = [];
    for (let k = 0; k < accumFrames; k++) {
      sets.push(generateScanSchedule(compareConfigB, previewFrameIdx + k));
    }
    return sets;
  }, [compareMode, compareConfigB, accumFrames, previewFrameIdx]);

  const coverageSummary = useMemo(
    () => evaluateCumulativeCoverage(lidarConfig, Math.max(5, accumFrames)),
    [lidarConfig, accumFrames]
  );

  const compareCoverageB = useMemo(
    () => (compareMode ? evaluateCumulativeCoverage(compareConfigB, Math.max(5, accumFrames)) : null),
    [compareMode, compareConfigB, accumFrames]
  );

  const fmcwSpectrum = useMemo(
    () =>
      simulateFmcwEchoSignal({
        rangeM: echoRangeM,
        radialVelocityMps: echoVelMps,
        config: signalCfg,
        dopplerSignConvention: lidarConfig.dopplerSignConvention,
        seed: 2026,
      }),
    [echoRangeM, echoVelMps, signalCfg, lidarConfig.dopplerSignConvention]
  );

  // Render 2D Azimuth-Elevation Angular Plot (colored by intra-frame timestamp)
  useEffect(() => {
    const canvas = azElCanvasRef.current;
    if (!canvas) return;
    const w = 520;
    const h = 250;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, w, h);

    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const hFov = Math.max(10, lidarConfig.horizontalFovDeg);
    const vMin = lidarConfig.verticalFovMinDeg;
    const vMax = lidarConfig.verticalFovMaxDeg;
    const vSpan = Math.max(2, vMax - vMin);

    // Subtle angular grid
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gx = padL + (i / 4) * plotW;
      ctx.beginPath();
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, padT + plotH);
      ctx.stroke();

      const gy = padT + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
    }

    // Axes labels
    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(`-${(hFov * 0.5).toFixed(0)}°`, padL, h - 8);
    ctx.fillText('0° Az', padL + plotW * 0.5 - 14, h - 8);
    ctx.fillText(`+${(hFov * 0.5).toFixed(0)}°`, padL + plotW - 26, h - 8);
    ctx.fillText(`${vMax.toFixed(0)}°`, 4, padT + 8);
    ctx.fillText(`${vMin.toFixed(0)}°`, 4, padT + plotH);

    // Draw rays colored by normalized intra-frame timestamp [cyan -> emerald -> amber]
    const period = 1 / Math.max(1, lidarConfig.scanRateHz);
    const maxDrawPerFrame = 4500;
    for (let f = 0; f < accumulatedRaySets.length; f++) {
      const rays = accumulatedRaySets[f];
      const alpha = f === accumulatedRaySets.length - 1 ? 0.92 : 0.35;
      const stride = Math.max(1, Math.floor(rays.length / maxDrawPerFrame));
      for (let i = 0; i < rays.length; i += stride) {
        const r = rays[i];
        const azDeg = r.azimuthRad * RAD2DEG;
        const elDeg = r.elevationRad * RAD2DEG;
        const nx = (azDeg + hFov * 0.5) / hFov;
        const ny = 1 - (elDeg - vMin) / vSpan;
        if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
        const px = padL + nx * plotW;
        const py = padT + ny * plotH;
        const tf = period > 1e-6 ? Math.max(0, Math.min(1, r.timeOffsetSec / period)) : 0;
        const red = Math.round(24 + 225 * tf);
        const grn = Math.round(215 - 75 * tf);
        const blu = Math.round(245 - 205 * tf);
        ctx.fillStyle = `rgba(${red}, ${grn}, ${blu}, ${alpha})`;
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
    }

    // Highlight ROI box when adaptive_roi active
    if (activeMech === 'adaptive_roi') {
      const cAz = lidarConfig.roiCenterAzDeg ?? 0;
      const cEl = lidarConfig.roiCenterElDeg ?? -1;
      const hw = lidarConfig.roiHalfWidthDeg ?? 14;
      const x0 = padL + ((cAz - hw + hFov * 0.5) / hFov) * plotW;
      const x1 = padL + ((cAz + hw + hFov * 0.5) / hFov) * plotW;
      const y0 = padT + (1 - (cEl + hw * 0.6 - vMin) / vSpan) * plotH;
      const y1 = padT + (1 - (cEl - hw * 0.6 - vMin) / vSpan) * plotH;
      ctx.strokeStyle = '#F59E0B';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }, [accumulatedRaySets, lidarConfig, activeMech]);

  // Render Synchronized Comparison Pattern B Az-El Plot when compareMode is active
  useEffect(() => {
    if (!compareMode) return;
    const canvas = compareAzElCanvasRef.current;
    if (!canvas) return;
    const w = 520;
    const h = 250;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, w, h);

    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const hFov = Math.max(10, compareConfigB.horizontalFovDeg);
    const vMin = compareConfigB.verticalFovMinDeg;
    const vMax = compareConfigB.verticalFovMaxDeg;
    const vSpan = Math.max(2, vMax - vMin);

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gx = padL + (i / 4) * plotW;
      ctx.beginPath(); ctx.moveTo(gx, padT); ctx.lineTo(gx, padT + plotH); ctx.stroke();
      const gy = padT + (i / 4) * plotH;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + plotW, gy); ctx.stroke();
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(`-${(hFov * 0.5).toFixed(0)}°`, padL, h - 8);
    ctx.fillText('0° Az (Pattern B)', padL + plotW * 0.5 - 40, h - 8);
    ctx.fillText(`+${(hFov * 0.5).toFixed(0)}°`, padL + plotW - 26, h - 8);
    ctx.fillText(`${vMax.toFixed(0)}°`, 4, padT + 8);
    ctx.fillText(`${vMin.toFixed(0)}°`, 4, padT + plotH);

    const period = 1 / Math.max(1, compareConfigB.scanRateHz);
    const maxDrawPerFrame = 4500;
    for (let f = 0; f < compareRaySetsB.length; f++) {
      const rays = compareRaySetsB[f];
      const alpha = f === compareRaySetsB.length - 1 ? 0.92 : 0.35;
      const stride = Math.max(1, Math.floor(rays.length / maxDrawPerFrame));
      for (let i = 0; i < rays.length; i += stride) {
        const r = rays[i];
        const azDeg = r.azimuthRad * RAD2DEG;
        const elDeg = r.elevationRad * RAD2DEG;
        const nx = (azDeg + hFov * 0.5) / hFov;
        const ny = 1 - (elDeg - vMin) / vSpan;
        if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
        const px = padL + nx * plotW;
        const py = padT + ny * plotH;
        const tf = period > 1e-6 ? Math.max(0, Math.min(1, r.timeOffsetSec / period)) : 0;
        const red = Math.round(245 - 60 * tf);
        const grn = Math.round(170 - 90 * tf);
        const blu = Math.round(35 + 195 * tf);
        ctx.fillStyle = `rgba(${red}, ${grn}, ${blu}, ${alpha})`;
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
    }
    ctx.restore();
  }, [compareMode, compareRaySetsB, compareConfigB]);

  // Render Isometric 3D Ray Bundle Preview
  useEffect(() => {
    const canvas = ray3dCanvasRef.current;
    if (!canvas) return;
    const w = 320;
    const h = 250;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.46;
    const cy = h * 0.56;
    const scale = 92;
    const yawCam = -0.62;
    const pitchCam = 0.42;
    const cyaw = Math.cos(yawCam);
    const syaw = Math.sin(yawCam);
    const cp = Math.cos(pitchCam);
    const sp = Math.sin(pitchCam);

    const project = (x: number, y: number, z: number): [number, number] => {
      const xr = x * cyaw - y * syaw;
      const yr = x * syaw + y * cyaw;
      const zr = z;
      const px = cx + xr * scale;
      const py = cy - (zr * cp - yr * sp) * scale;
      return [px, py];
    };

    // Draw reference sensor coordinate axes (+X fwd, +Y left, +Z up)
    const [ox, oy] = project(0, 0, 0);
    const axes: [number, number, number, string, string][] = [
      [1.15, 0, 0, '#EF4444', '+X'],
      [0, 0.9, 0, '#10B981', '+Y'],
      [0, 0, 0.9, '#38BDF8', '+Z'],
    ];
    ctx.lineWidth = 1.4;
    for (const [ax, ay, az, col, lbl] of axes) {
      const [px, py] = project(ax, ay, az);
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(lbl, px + 3, py);
    }

    const latestRays = accumulatedRaySets[accumulatedRaySets.length - 1] ?? [];
    const stride = Math.max(1, Math.floor(latestRays.length / 260));
    const period = 1 / Math.max(1, lidarConfig.scanRateHz);
    ctx.lineWidth = 0.85;
    for (let i = 0; i < latestRays.length; i += stride) {
      const r = latestRays[i];
      const cosE = Math.cos(r.elevationRad);
      const dx = cosE * Math.cos(r.azimuthRad);
      const dy = cosE * Math.sin(r.azimuthRad);
      const dz = Math.sin(r.elevationRad);
      const [ex, ey] = project(dx, dy, dz);
      const tf = period > 1e-6 ? Math.max(0, Math.min(1, r.timeOffsetSec / period)) : 0;
      ctx.strokeStyle = `rgba(${Math.round(34 + 210 * tf)}, ${Math.round(211 - 70 * tf)}, ${Math.round(238 - 190 * tf)}, 0.45)`;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(ox, oy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, [accumulatedRaySets, lidarConfig.scanRateHz]);

  // Render Signal-Level FMCW Up-Chirp & Down-Chirp FFT Spectrum
  useEffect(() => {
    const canvas = fftCanvasRef.current;
    if (!canvas) return;
    const w = 520;
    const h = 190;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, w, h);

    const padL = 40;
    const padR = 14;
    const padT = 14;
    const padB = 24;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const minDb = -65;
    const maxDb = 5;

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = padT + (i / 4) * ph;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + pw, gy);
      ctx.stroke();
    }

    const freqs = fmcwSpectrum.freqAxisMHz;
    const maxF = Math.max(1, freqs[freqs.length - 1] || 30);

    const drawCurve = (vals: number[], stroke: string) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < vals.length; i++) {
        const x = padL + (freqs[i] / maxF) * pw;
        const dbClamped = Math.max(minDb, Math.min(maxDb, vals[i]));
        const y = padT + (1 - (dbClamped - minDb) / (maxDb - minDb)) * ph;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawCurve(fmcwSpectrum.upSpectrumDb, '#22D3EE');
    drawCurve(fmcwSpectrum.downSpectrumDb, '#F59E0B');

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText('0 dB', 4, padT + 14);
    ctx.fillText('-60 dB', 2, padT + ph - 4);
    ctx.fillText('0 MHz', padL, h - 6);
    ctx.fillText(`${(maxF * 0.5).toFixed(1)} MHz`, padL + pw * 0.5 - 20, h - 6);
    ctx.fillText(`${maxF.toFixed(1)} MHz`, padL + pw - 40, h - 6);

    ctx.restore();
  }, [fmcwSpectrum]);

  const handleSelectPreset = (presetId: LidarPresetId) => {
    const next = applyLidarPreset(lidarConfig, presetId);
    onChangeLidarConfig(next);
    setStatusNote(
      locale === 'zh'
        ? `已加载预设：${LIDAR_PRESET_CATALOG.find((p) => p.id === presetId)?.nameZh}`
        : `Loaded preset: ${LIDAR_PRESET_CATALOG.find((p) => p.id === presetId)?.nameEn}`
    );
  };

  const handleApplyCustomCsv = () => {
    const { samples, warnings } = parseCustomScanCsv(customCsvText);
    if (samples.length < 4) {
      setStatusNote(locale === 'zh' ? 'CSV 有效采样点少于 4 个，请检查格式' : 'Need at least 4 valid CSV scan samples.');
      return;
    }
    onChangeLidarConfig({
      ...lidarConfig,
      presetId: 'custom',
      scanMechanism: 'custom_schedule',
      customSchedule: samples,
    });
    setStatusNote(
      locale === 'zh'
        ? `已载入自定义扫描轨迹 (${samples.length} 条射线${warnings.length > 0 ? `，忽略 ${warnings.length} 行警告` : ''})`
        : `Loaded ${samples.length} custom scan rays (${warnings.length} warnings)`
    );
  };

  const handleImportProfile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const next = importSensorProfileJson(await file.text(), lidarConfig);
      onChangeLidarConfig(next);
      setStatusNote(locale === 'zh' ? `已导入传感器配置：${file.name}` : `Imported sensor profile: ${file.name}`);
    } catch (err) {
      setStatusNote(`Import error: ${err instanceof Error ? err.message : String(err)}`);
    }
    e.target.value = '';
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <Radar className="h-5 w-5 text-cyan-400" />
              {locale === 'zh'
                ? 'LiDAR 传感器设计器与 FMCW 信号级分析台'
                : 'LiDAR Sensor Designer & FMCW Signal Workbench'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {locale === 'zh'
                ? '支持 11 种物理扫描机制、14 种预设（严格区分 FMCW 4D 与无多普勒 ToF，商业启发模型显式标注近似模型）、自定义 CSV 扫描轨迹及单回波基带 FFT 分析。'
                : 'Configure 11 physical scan mechanisms, 14 LiDAR presets (strictly separating 4D FMCW vs ToF without Doppler), custom CSV ray schedules, and single-echo FMCW chirp FFT.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportProfile}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" />
              <span>{locale === 'zh' ? '导入 JSON' : 'Import JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerTextDownload(
                  `fmcw_sim_sensor_${lidarConfig.presetId ?? activeMech}.json`,
                  exportSensorProfileJson(lidarConfig),
                  'application/json'
                );
                setStatusNote(locale === 'zh' ? '已导出传感器 JSON 配置文件' : 'Exported sensor profile JSON');
              }}
              className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              <span>{locale === 'zh' ? '导出配置' : 'Export JSON'}</span>
            </button>
            {onCopyShareUrl && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await onCopyShareUrl();
                  setStatusNote(
                    ok
                      ? locale === 'zh'
                        ? '已复制包含当前传感器与场景配置的可分享 URL！'
                        : 'Copied shareable URL reproducing this sensor & scene config!'
                      : 'Failed to copy share URL'
                  );
                }}
                className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500"
              >
                <Share2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>{locale === 'zh' ? '复制分享链接' : 'Share Link'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onApplyAndGoToWorkbench}
              className="flex items-center gap-1.5 rounded bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '应用并返回三维仿真' : 'Apply to 3D Simulation'}</span>
            </button>
          </div>
        </div>

        {statusNote && (
          <div className="rounded border border-cyan-800/80 bg-cyan-950/30 px-3 py-2 font-mono text-xs text-cyan-200">
            {statusNote}
          </div>
        )}

        {budget.exceedsRealtimeBudget && budget.warningMessage && (
          <div className="flex items-start gap-2 rounded border border-amber-700/80 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{budget.warningMessage}</span>
          </div>
        )}

        {/* Main 12-Column Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column (4 cols): Presets + Scan Mechanism + Core Timing Params */}
          <div className="space-y-4 lg:col-span-4">
            {/* 14 LiDAR Presets */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-100">
                  {locale === 'zh' ? '14 种 LiDAR 预设库' : '14 Built-in LiDAR Presets'}
                </h2>
                <span className="font-mono text-[11px] text-slate-400">
                  {supportsDoppler ? 'FMCW · 4D Doppler' : 'ToF · No Doppler'}
                </span>
              </div>
              <select
                aria-label="LiDAR Preset Selector"
                value={lidarConfig.presetId ?? 'custom'}
                onChange={(e) => handleSelectPreset(e.target.value as LidarPresetId)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                {LIDAR_PRESET_CATALOG.map((p) => (
                  <option key={p.id} value={p.id}>
                    {locale === 'zh' ? p.nameZh : p.nameEn}
                  </option>
                ))}
              </select>
              <div className="text-[11px] leading-relaxed text-slate-400">
                {(() => {
                  const p = LIDAR_PRESET_CATALOG.find((x) => x.id === (lidarConfig.presetId ?? 'custom'));
                  if (!p) return null;
                  return (
                    <>
                      <div>{locale === 'zh' ? p.summaryZh : p.summaryEn}</div>
                      {p.isApproximateModel && (
                        <div className="mt-1 text-amber-300/90">
                          {locale === 'zh'
                            ? '说明：该商业风格预设基于公开几何/FOV 文献构建（Approximate Model），不宣称与原厂固件完全一致。'
                            : 'Note: Commercial-inspired preset is an Approximate Model based on public geometry/FOV literature.'}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* 11 Scan Mechanisms */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                  {locale === 'zh' ? '11 种物理扫描机制' : '11 Physical Scan Mechanisms'}
                </h2>
                <span className="font-mono text-[10px] text-slate-400">
                  {mechMeta.isNonRepetitive
                    ? locale === 'zh'
                      ? '非重复累积'
                      : 'Non-repetitive'
                    : locale === 'zh'
                    ? '周期扫描'
                    : 'Periodic'}
                </span>
              </div>
              <select
                aria-label="Scan Mechanism Selector"
                value={activeMech}
                onChange={(e) =>
                  onChangeLidarConfig({
                    ...lidarConfig,
                    presetId: 'custom',
                    scanMechanism: e.target.value as ScanMechanismId,
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-cyan-200 focus:border-cyan-500 focus:outline-none"
              >
                {(Object.keys(SCAN_MECHANISM_CATALOG) as ScanMechanismId[]).map((id) => (
                  <option key={id} value={id}>
                    {locale === 'zh' ? SCAN_MECHANISM_CATALOG[id].nameZh : SCAN_MECHANISM_CATALOG[id].nameEn}
                  </option>
                ))}
              </select>
              <p className="text-[11px] leading-relaxed text-slate-400">
                {locale === 'zh' ? mechMeta.descriptionZh : mechMeta.descriptionEn}
              </p>
              {mechMeta.caveatEn && (
                <p className="text-[11px] text-amber-300/90">
                  {locale === 'zh' ? mechMeta.caveatZh : mechMeta.caveatEn}
                </p>
              )}

              {/* Modality Toggle */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onChangeLidarConfig({ ...lidarConfig, modality: 'fmcw' })}
                  className={`rounded border px-2.5 py-1.5 text-xs font-medium ${
                    supportsDoppler
                      ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  FMCW (4D Doppler)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLidarConfig({ ...lidarConfig, modality: 'tof' })}
                  className={`rounded border px-2.5 py-1.5 text-xs font-medium ${
                    !supportsDoppler
                      ? 'border-amber-500 bg-amber-950/60 text-amber-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ToF (Zero Doppler)
                </button>
              </div>
            </div>

            {/* Geometry, Timing & Error Parameters */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3 text-xs">
              <h2 className="font-semibold text-slate-100">
                {locale === 'zh' ? '光学视场、时序与量化参数' : 'FOV, Timing & Quantization Parameters'}
              </h2>
              <div className="grid grid-cols-2 gap-2.5 font-mono text-[11px]">
                <label className="space-y-1">
                  <span className="text-slate-400">H-FOV (°)</span>
                  <input
                    type="number"
                    min={10}
                    max={360}
                    value={lidarConfig.horizontalFovDeg}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, horizontalFovDeg: Math.max(10, Math.min(360, Number(e.target.value) || 120)) })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Frame Rate (Hz)</span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={lidarConfig.scanRateHz}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, scanRateHz: Math.max(1, Math.min(40, Number(e.target.value) || 10)) })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">V-FOV Min (°)</span>
                  <input
                    type="number"
                    min={-80}
                    max={40}
                    value={lidarConfig.verticalFovMinDeg}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, verticalFovMinDeg: Number(e.target.value) || -15 })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">V-FOV Max (°)</span>
                  <input
                    type="number"
                    min={-40}
                    max={80}
                    value={lidarConfig.verticalFovMaxDeg}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, verticalFovMaxDeg: Number(e.target.value) || 15 })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Channels / Rings</span>
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={lidarConfig.rings}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, rings: Math.max(1, Math.min(128, Math.round(Number(e.target.value) || 16))) })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Azimuth Samples</span>
                  <input
                    type="number"
                    min={16}
                    max={512}
                    value={lidarConfig.azimuthSamples}
                    onChange={(e) =>
                      onChangeLidarConfig({
                        ...lidarConfig,
                        azimuthSamples: Math.max(16, Math.min(512, Math.round(Number(e.target.value) || 120))),
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Firing Order</span>
                  <select
                    value={lidarConfig.firingOrder ?? 'sequential'}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, firingOrder: e.target.value as FiringOrder })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100"
                  >
                    <option value="sequential">Sequential</option>
                    <option value="simultaneous">Simultaneous</option>
                    <option value="interleaved">Interleaved</option>
                    <option value="dual_block">Dual-Block</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Multi-Return</span>
                  <select
                    value={lidarConfig.multiReturnMode ?? 'strongest'}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, multiReturnMode: e.target.value as MultiReturnMode })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100"
                  >
                    <option value="strongest">Strongest</option>
                    <option value="last">Last Return</option>
                    <option value="dual">Dual Return</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Beam Div. (mrad)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={10}
                    value={lidarConfig.beamDivergenceMrad ?? 1.0}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, beamDivergenceMrad: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Range Quant. (m)</span>
                  <input
                    type="number"
                    step={0.005}
                    min={0}
                    max={0.5}
                    value={lidarConfig.rangeQuantizationM ?? 0}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, rangeQuantizationM: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right Column (8 cols): Interactive 2D/3D Previews + Coverage + Signal-Level FMCW Inspector */}
          <div className="space-y-4 lg:col-span-8">
            {/* Point Rate & Budget Metrics Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded border border-slate-800 bg-[#0E131D] p-3">
                <div className="text-[11px] text-slate-400">{locale === 'zh' ? '单帧射线数' : 'Rays / Frame'}</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
                  {budget.pointsPerFrame.toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-[#0E131D] p-3">
                <div className="text-[11px] text-slate-400">{locale === 'zh' ? '输出点频' : 'Point Rate'}</div>
                <div
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    budget.exceedsRealtimeBudget ? 'text-amber-400' : 'text-cyan-300'
                  }`}
                >
                  {(budget.pointsPerSecond / 1000).toFixed(1)}k /s
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-[#0E131D] p-3">
                <div className="text-[11px] text-slate-400">{locale === 'zh' ? '累积视场覆盖率' : 'FOV Coverage'}</div>
                <div className="mt-1 font-mono text-lg font-semibold text-emerald-300 tabular-nums">
                  {coverageSummary.finalCoveragePct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-[#0E131D] p-3">
                <div className="text-[11px] text-slate-400">{locale === 'zh' ? '帧周期 / 模态' : 'Period / Modality'}</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
                  {(1000 / Math.max(1, lidarConfig.scanRateHz)).toFixed(0)} ms · {supportsDoppler ? 'FMCW' : 'ToF'}
                </div>
              </div>
            </div>

            {/* 2D Az-El Plot + 3D Ray Bundle */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Activity className="h-3.5 w-3.5 text-cyan-400" />
                  {locale === 'zh'
                    ? '2D 方位-俯仰扫描分布（颜色=帧内时间偏移）与 3D 光束锥预览'
                    : '2D Azimuth-Elevation Pattern (Color = Intra-Frame Time) & 3D Ray Cone'}
                </h2>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCompareMode((v) => !v)}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                      compareMode
                        ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500'
                    }`}
                  >
                    <Columns2 className="h-3 w-3" />
                    <span>{locale === 'zh' ? '同步扫描对比 A/B' : 'Sync Compare A/B'}</span>
                  </button>
                  {compareMode && (
                    <select
                      aria-label="Compare Scan Mechanism B"
                      value={compareMechanismB}
                      onChange={(e) => setCompareMechanismB(e.target.value as ScanMechanismId)}
                      className="rounded border border-amber-500/60 bg-slate-950 px-2 py-1 text-[11px] text-amber-300 focus:outline-none"
                    >
                      {(Object.keys(SCAN_MECHANISM_CATALOG) as ScanMechanismId[]).map((id) => (
                        <option key={id} value={id}>
                          B: {locale === 'zh' ? SCAN_MECHANISM_CATALOG[id].nameZh : SCAN_MECHANISM_CATALOG[id].nameEn}
                        </option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                    <span>{locale === 'zh' ? '累积帧数' : 'Accum Frames'}: {accumFrames}</span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={accumFrames}
                      onChange={(e) => setAccumFrames(Number(e.target.value))}
                      className="w-20 accent-cyan-400"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setAnimateFrames((v) => !v)}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                      animateFrames
                        ? 'border-amber-500 bg-amber-950/60 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500'
                    }`}
                  >
                    <Play className="h-3 w-3" />
                    <span>{animateFrames ? (locale === 'zh' ? '暂停扫描' : 'Pause') : locale === 'zh' ? '动态扫描预览' : 'Animate Scan'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
                <div className={compareMode ? 'xl:col-span-6' : 'xl:col-span-7'}>
                  {compareMode && (
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-cyan-300">
                      <span>A: {locale === 'zh' ? mechMeta.nameZh : mechMeta.nameEn}</span>
                      <span>Coverage: {coverageSummary.finalCoveragePct.toFixed(1)}%</span>
                    </div>
                  )}
                  <canvas
                    ref={azElCanvasRef}
                    className="h-[250px] w-full rounded border border-slate-800 bg-[#070B12]"
                  />
                </div>
                {compareMode ? (
                  <div className="xl:col-span-6">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-amber-300">
                      <span>
                        B:{' '}
                        {locale === 'zh'
                          ? SCAN_MECHANISM_CATALOG[compareMechanismB].nameZh
                          : SCAN_MECHANISM_CATALOG[compareMechanismB].nameEn}
                      </span>
                      <span>Coverage: {(compareCoverageB?.finalCoveragePct ?? 0).toFixed(1)}%</span>
                    </div>
                    <canvas
                      ref={compareAzElCanvasRef}
                      className="h-[250px] w-full rounded border border-amber-500/40 bg-[#070B12]"
                    />
                  </div>
                ) : (
                  <div className="xl:col-span-5">
                    <canvas
                      ref={ray3dCanvasRef}
                      className="h-[250px] w-full rounded border border-slate-800 bg-[#070B12]"
                    />
                  </div>
                )}
              </div>

              {/* Cumulative Coverage Convergence Strip */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5 font-mono text-[11px] text-slate-400 tabular-nums">
                <span>{locale === 'zh' ? '多帧覆盖率曲线 (A):' : 'Coverage vs Frames (A):'}</span>
                {coverageSummary.frameCoverageCurve.map((pct, idx) => (
                  <span key={idx} className="text-slate-300">
                    F{idx + 1}: <strong className="text-emerald-300">{pct.toFixed(0)}%</strong>
                    {idx < coverageSummary.frameCoverageCurve.length - 1 ? ' · ' : ''}
                  </span>
                ))}
                {compareMode && compareCoverageB && (
                  <>
                    <span className="ml-2 border-l border-slate-700 pl-2 text-amber-300">
                      (B):
                    </span>
                    {compareCoverageB.frameCoverageCurve.map((pct, idx) => (
                      <span key={idx} className="text-slate-300">
                        F{idx + 1}: <strong className="text-amber-300">{pct.toFixed(0)}%</strong>
                        {idx < compareCoverageB.frameCoverageCurve.length - 1 ? ' · ' : ''}
                      </span>
                    ))}
                  </>
                )}
              </div>
            </div>

            {/* Custom CSV Schedule Editor (when custom_schedule selected) */}
            {activeMech === 'custom_schedule' && (
              <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-cyan-300">
                    {locale === 'zh' ? '自定义扫描轨迹 CSV 编辑器' : 'Custom Scan Schedule CSV Editor'}
                  </h2>
                  <button
                    type="button"
                    onClick={handleApplyCustomCsv}
                    className="rounded bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    {locale === 'zh' ? '解析并应用自定义轨迹' : 'Parse & Apply Schedule'}
                  </button>
                </div>
                <textarea
                  value={customCsvText}
                  onChange={(e) => setCustomCsvText(e.target.value)}
                  rows={5}
                  className="w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}

            {/* Signal-Level FMCW Baseband Chirp & Radix-2 FFT Inspector */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Waves className="h-3.5 w-3.5 text-amber-400" />
                  {locale === 'zh'
                    ? '信号级 FMCW 上/下调频拍频与 Radix-2 FFT 频谱（单回波模型）'
                    : 'Signal-Level FMCW Up/Down-Chirp Beat & Radix-2 FFT (Single-Echo Model)'}
                </h2>
                <span className="font-mono text-[10px] text-slate-400">
                  {locale === 'zh'
                    ? '范围说明：单/选定回波基带物理模型，非全场景相干波动光学'
                    : 'Scope: Single/selected-echo baseband LFM model (not full-scene wave optics)'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6 font-mono text-[11px]">
                <label className="space-y-1">
                  <span className="text-slate-400">Target R (m)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={2}
                    max={220}
                    value={echoRangeM}
                    onChange={(e) => setEchoRangeM(Math.max(2, Number(e.target.value) || 20))}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Radial v (m/s)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={-40}
                    max={40}
                    value={echoVelMps}
                    onChange={(e) => setEchoVelMps(Number(e.target.value) || 0)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">λ (nm)</span>
                  <input
                    type="number"
                    min={905}
                    max={1600}
                    value={signalCfg.wavelengthNm}
                    onChange={(e) => setSignalCfg((s) => ({ ...s, wavelengthNm: Number(e.target.value) || 1550 }))}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">BW (GHz)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.2}
                    max={5}
                    value={signalCfg.chirpBandwidthGHz}
                    onChange={(e) => setSignalCfg((s) => ({ ...s, chirpBandwidthGHz: Number(e.target.value) || 1.5 }))}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Chirp T (µs)</span>
                  <input
                    type="number"
                    step={1}
                    min={5}
                    max={100}
                    value={signalCfg.chirpDurationUs}
                    onChange={(e) => setSignalCfg((s) => ({ ...s, chirpDurationUs: Number(e.target.value) || 20 }))}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">SNR (dB)</span>
                  <input
                    type="number"
                    min={0}
                    max={45}
                    value={signalCfg.snrDb}
                    onChange={(e) => setSignalCfg((s) => ({ ...s, snrDb: Number(e.target.value) || 22 }))}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100 tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
                <div className="xl:col-span-8">
                  <canvas
                    ref={fftCanvasRef}
                    className="h-[190px] w-full rounded border border-slate-800 bg-[#070B12]"
                  />
                  <div className="mt-1.5 flex items-center gap-4 font-mono text-[10px] text-slate-400">
                    <span className="text-cyan-300">■ Up-Chirp Beat: {fmcwSpectrum.estimatedUpBeatMHz.toFixed(2)} MHz</span>
                    <span className="text-amber-300">■ Down-Chirp Beat: {fmcwSpectrum.estimatedDownBeatMHz.toFixed(2)} MHz</span>
                  </div>
                </div>
                <div className="xl:col-span-4 rounded border border-slate-800 bg-[#070B12] p-3 font-mono text-[11px] space-y-1.5 tabular-nums">
                  <div className="text-slate-400">
                    Chirp Slope: <strong className="text-slate-100">{(fmcwSpectrum.chirpSlopeHzPerSec * 1e-12).toFixed(1)} THz/s</strong>
                  </div>
                  <div className="text-slate-400">
                    Range Beat f_R: <strong className="text-slate-100">{fmcwSpectrum.trueRangeBeatMHz.toFixed(2)} MHz</strong>
                  </div>
                  <div className="text-slate-400">
                    Doppler Shift f_D: <strong className="text-slate-100">{fmcwSpectrum.trueDopplerShiftMHz.toFixed(2)} MHz</strong>
                  </div>
                  <div className="border-t border-slate-800 pt-1.5 text-slate-400">
                    Est. Range:{' '}
                    <strong className="text-emerald-300">{fmcwSpectrum.estimatedRangeM.toFixed(3)} m</strong>{' '}
                    <span className="text-slate-500">(Δ {fmcwSpectrum.rangeErrorM.toFixed(3)} m)</span>
                  </div>
                  <div className="text-slate-400">
                    Est. Doppler:{' '}
                    <strong className="text-cyan-300">{fmcwSpectrum.estimatedRadialVelocityMps.toFixed(3)} m/s</strong>{' '}
                    <span className="text-slate-500">(Δ {fmcwSpectrum.velocityErrorMps.toFixed(3)})</span>
                  </div>
                  <div className="text-slate-500 text-[10px] pt-1">
                    ΔR={fmcwSpectrum.rangeResolutionM.toFixed(2)}m · Δv={fmcwSpectrum.velocityResolutionMps.toFixed(2)}m/s · Nyquist R={fmcwSpectrum.maxNyquistRangeM.toFixed(0)}m
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
