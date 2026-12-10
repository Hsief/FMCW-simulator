import React, { useEffect, useRef } from 'react';
import { Columns2, Radio, X } from 'lucide-react';
import { LIDAR_PRESET_CATALOG } from '../core/scanEngine';
import type { FmcwLidarConfig, LidarPoint, LidarPresetId } from '../core/types';
import type { Locale } from '../i18n';

interface DualLidarComparePanelProps {
  locale: Locale;
  primaryConfig: FmcwLidarConfig;
  secondaryConfig: FmcwLidarConfig;
  primaryScan: LidarPoint[];
  secondaryScan: LidarPoint[];
  onSelectSecondaryPreset: (presetId: LidarPresetId, forceTof?: boolean) => void;
  onClose: () => void;
}

const COMPARE_PRESETS: { id: LidarPresetId; forceTof?: boolean; labelEn: string; labelZh: string }[] = [
  { id: 'mech_360_32', forceTof: true, labelEn: 'ToF 32-Ch (No Doppler)', labelZh: 'ToF 32线（无多普勒）' },
  { id: 'livox_avia_style', forceTof: false, labelEn: 'Risley Prism Non-Repetitive', labelZh: '双棱镜非重复扫描 (Risley)' },
  { id: 'solid_state_fmcw', forceTof: false, labelEn: 'Solid-State 4D FMCW', labelZh: '固态 4D FMCW 雷达' },
  { id: 'mech_360_128', forceTof: false, labelEn: '128-Beam High-Density 360°', labelZh: '128线高密机械旋转' },
  { id: 'aeva_fmcw_style', forceTof: false, labelEn: 'Long-Range MEMS FMCW', labelZh: '远距 MEMS FMCW' },
];

function drawScanBevCanvas(
  canvas: HTMLCanvasElement,
  scan: LidarPoint[],
  isTof: boolean,
  maxRangeVis = 85
): { uniqueCells: number; meanAbsDoppler: number } {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { uniqueCells: 0, meanAbsDoppler: 0 };
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#050912';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.54;
  const scale = Math.min(w, h) * 0.45 / maxRangeVis;

  // Range rings
  ctx.strokeStyle = '#17253B';
  ctx.lineWidth = 1;
  for (const r of [20, 45, 75]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Forward axis line
  ctx.strokeStyle = '#1E3A5F';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - maxRangeVis * scale);
  ctx.stroke();

  const cells = new Set<string>();
  let dopSum = 0;

  for (let i = 0; i < scan.length; i++) {
    const p = scan[i];
    // ROS REP-103: +X forward (up on screen), +Y left (left on screen)
    const sx = cx - p.y * scale;
    const sy = cy - p.x * scale;
    if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
    cells.add(`${Math.floor(p.x / 4)},${Math.floor(p.y / 4)}`);
    dopSum += Math.abs(p.doppler);

    if (isTof) {
      // Range/intensity emerald-slate coloring for ToF (no Doppler channel)
      const rNorm = Math.max(0, Math.min(1, 1 - p.range / maxRangeVis));
      const g = Math.round(130 + rNorm * 115);
      const b = Math.round(160 + rNorm * 80);
      ctx.fillStyle = `rgb(64,${g},${b})`;
    } else {
      // Diverging cyan <-> white <-> coral for 4D FMCW Doppler velocity
      const s = Math.max(-1, Math.min(1, p.doppler / 12));
      if (s < 0) {
        const k = -s;
        ctx.fillStyle = `rgb(${Math.round(235 - 210 * k)},${Math.round(240 - 70 * k)},252)`;
      } else {
        const k = s;
        ctx.fillStyle = `rgb(250,${Math.round(240 - 170 * k)},${Math.round(245 - 205 * k)})`;
      }
    }
    ctx.fillRect(sx - 1, sy - 1, 2.2, 2.2);
  }

  // Ego vehicle marker
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx - 3.5, cy + 4);
  ctx.lineTo(cx + 3.5, cy + 4);
  ctx.closePath();
  ctx.fill();

  return {
    uniqueCells: cells.size,
    meanAbsDoppler: scan.length > 0 ? dopSum / scan.length : 0,
  };
}

export const DualLidarComparePanel: React.FC<DualLidarComparePanelProps> = ({
  locale,
  primaryConfig,
  secondaryConfig,
  primaryScan,
  secondaryScan,
  onSelectSecondaryPreset,
  onClose,
}) => {
  const canvasARef = useRef<HTMLCanvasElement | null>(null);
  const canvasBRef = useRef<HTMLCanvasElement | null>(null);
  const statsARef = useRef<{ uniqueCells: number; meanAbsDoppler: number }>({ uniqueCells: 0, meanAbsDoppler: 0 });
  const statsBRef = useRef<{ uniqueCells: number; meanAbsDoppler: number }>({ uniqueCells: 0, meanAbsDoppler: 0 });

  const isPrimaryTof = primaryConfig.modality === 'tof';
  const isSecondaryTof = secondaryConfig.modality === 'tof';

  useEffect(() => {
    if (canvasARef.current) {
      statsARef.current = drawScanBevCanvas(canvasARef.current, primaryScan, isPrimaryTof);
    }
    if (canvasBRef.current) {
      statsBRef.current = drawScanBevCanvas(canvasBRef.current, secondaryScan, isSecondaryTof);
    }
  }, [primaryScan, secondaryScan, isPrimaryTof, isSecondaryTof]);

  const primaryPresetMeta = LIDAR_PRESET_CATALOG.find((p) => p.id === primaryConfig.presetId);
  const primaryPtsPerSec = (primaryConfig.rings * primaryConfig.azimuthSamples * primaryConfig.scanRateHz) / 1000;
  const secondaryPtsPerSec = (secondaryConfig.rings * secondaryConfig.azimuthSamples * secondaryConfig.scanRateHz) / 1000;

  return (
    <div className="pointer-events-auto absolute top-14 right-3 z-30 w-[560px] max-w-[calc(100vw-24px)] rounded-lg border border-cyan-500/40 bg-[#080E1A]/95 p-3 text-slate-100 shadow-2xl">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <Columns2 className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">
            {locale === 'zh' ? '双雷达实时同步对比 (Sensor A vs Sensor B)' : 'Live Dual-LiDAR Comparison (Sensor A vs Sensor B)'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
          title={locale === 'zh' ? '关闭双雷达对比' : 'Close Dual-LiDAR Comparison'}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {/* Sensor A */}
        <div className="rounded border border-slate-800 bg-[#050912] p-2">
          <div className="mb-1.5 flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 truncate">
              <Radio className="h-3 w-3 shrink-0 text-cyan-400" />
              <span className="truncate text-[11px] font-semibold text-cyan-300">
                A: {primaryPresetMeta ? (locale === 'zh' ? primaryPresetMeta.nameZh : primaryPresetMeta.nameEn) : primaryConfig.scanMechanism ?? 'FMCW'}
              </span>
            </div>
            <span className="shrink-0 rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
              {isPrimaryTof ? 'ToF' : '4D FMCW'}
            </span>
          </div>
          <canvas
            ref={canvasARef}
            width={248}
            height={176}
            className="h-[176px] w-full rounded border border-slate-800/80"
          />
          <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums text-slate-300">
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">PTS/F</div>
              <div className="text-slate-100">{primaryScan.length}</div>
            </div>
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">RATE</div>
              <div className="text-cyan-300">{primaryPtsPerSec.toFixed(1)}k/s</div>
            </div>
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">DOPPLER</div>
              <div className={isPrimaryTof ? 'text-slate-500' : 'text-emerald-300'}>
                {isPrimaryTof ? 'N/A' : `${statsARef.current.meanAbsDoppler.toFixed(1)} m/s`}
              </div>
            </div>
          </div>
        </div>

        {/* Sensor B */}
        <div className="rounded border border-slate-800 bg-[#050912] p-2">
          <div className="mb-1.5 flex items-center justify-between gap-1">
            <select
              aria-label="Secondary Sensor Preset"
              value={`${secondaryConfig.presetId ?? 'mech_360_32'}|${isSecondaryTof ? 'tof' : 'fmcw'}`}
              onChange={(e) => {
                const [id, mod] = e.target.value.split('|');
                onSelectSecondaryPreset(id as LidarPresetId, mod === 'tof');
              }}
              className="w-full truncate rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 focus:border-amber-400 focus:outline-none"
            >
              {COMPARE_PRESETS.map((p) => (
                <option key={`${p.id}|${p.forceTof ? 'tof' : 'fmcw'}`} value={`${p.id}|${p.forceTof ? 'tof' : 'fmcw'}`}>
                  B: {locale === 'zh' ? p.labelZh : p.labelEn}
                </option>
              ))}
            </select>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] ${
                isSecondaryTof ? 'bg-slate-800 text-slate-300' : 'bg-amber-950/90 text-amber-300'
              }`}
            >
              {isSecondaryTof ? 'ToF' : 'FMCW'}
            </span>
          </div>
          <canvas
            ref={canvasBRef}
            width={248}
            height={176}
            className="h-[176px] w-full rounded border border-slate-800/80"
          />
          <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums text-slate-300">
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">PTS/F</div>
              <div className="text-slate-100">{secondaryScan.length}</div>
            </div>
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">RATE</div>
              <div className="text-amber-300">{secondaryPtsPerSec.toFixed(1)}k/s</div>
            </div>
            <div className="rounded bg-slate-900/90 px-1.5 py-1">
              <div className="text-[9px] text-slate-500">DOPPLER</div>
              <div className={isSecondaryTof ? 'text-rose-400' : 'text-emerald-300'}>
                {isSecondaryTof ? 'NONE' : `${statsBRef.current.meanAbsDoppler.toFixed(1)} m/s`}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>
          {locale === 'zh'
            ? `同场景实时物理射线对比 · A: ${primaryConfig.scanMechanism ?? 'spinning'} (${primaryConfig.horizontalFovDeg}°) vs B: ${secondaryConfig.scanMechanism ?? 'spinning'} (${secondaryConfig.horizontalFovDeg}°)`
            : `Live Physics Raycast Comparison · A: ${primaryConfig.scanMechanism ?? 'spinning'} (${primaryConfig.horizontalFovDeg}°) vs B: ${secondaryConfig.scanMechanism ?? 'spinning'} (${secondaryConfig.horizontalFovDeg}°)`}
        </span>
      </div>
    </div>
  );
};
