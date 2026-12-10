/**
 * Multi-Viewport Scientific Auxiliary Panels (HiDPI Canvas2D):
 * 1. Live Current-Frame FMCW 4D Doppler Point Cloud Viewport (sensor-centric 2.5D/top-down with range rings & Doppler coloring)
 * 2. Live SLAM Accumulated Map & GT vs Estimated Trajectory Viewport (world-frame auto-centered map + drift readout)
 *
 * Uses crisp HiDPI Canvas2D instead of extra WebGLRenderer contexts so Triple-Viewport mode runs at 60 FPS
 * even under software WebGL with zero context-loss risk.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Compass, Radar, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  FrameEvaluation,
  GroundTruthState,
  LidarPoint,
  PointColorMode,
  Pose6D,
  SlamOutput,
} from '../core/types';
import type { Locale } from '../i18n';

interface AuxPointCloudViewportProps {
  locale: Locale;
  egoTruth: GroundTruthState;
  latestScan: LidarPoint[];
  latestSlamOutput: SlamOutput | null;
  latestEval: FrameEvaluation | null;
  accumulatedMapPoints: Float32Array;
  gtTrajectory: Pose6D[];
  estTrajectory: Pose6D[];
  colorMode: PointColorMode;
}

function dopplerCssColor(v: number, isDyn: boolean): string {
  if (isDyn && Math.abs(v) > 0.6) return '#FF5238';
  const s = Math.max(-1, Math.min(1, v / 12));
  if (s < 0) {
    const k = -s;
    const r = Math.round(235 * (1 - k) + 20 * k);
    const g = Math.round(242 * (1 - k) + 184 * k);
    const b = Math.round(250 * (1 - k) + 250 * k);
    return `rgb(${r},${g},${b})`;
  }
  const k = s;
  const r = Math.round(235 * (1 - k) + 249 * k);
  const g = Math.round(242 * (1 - k) + 84 * k);
  const b = Math.round(250 * (1 - k) + 46 * k);
  return `rgb(${r},${g},${b})`;
}

function heightCssColor(z: number): string {
  const t = Math.max(0, Math.min(1, (z + 2) / 16));
  const r = Math.round(30 + t * 210);
  const g = Math.round(160 + Math.sin(t * Math.PI) * 90);
  const b = Math.round(240 - t * 180);
  return `rgb(${r},${g},${b})`;
}

export const AuxPointCloudViewport: React.FC<AuxPointCloudViewportProps> = ({
  locale,
  egoTruth,
  latestScan,
  latestSlamOutput,
  latestEval,
  accumulatedMapPoints,
  gtTrajectory,
  estTrajectory,
  colorMode,
}) => {
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scanRangeM, setScanRangeM] = useState(85);
  const [mapZoom, setMapZoom] = useState(1.0);

  // 1. Render Live Current-Frame FMCW 4D Doppler Point Cloud (Sensor Frame, +X forward UP on screen!)
  useEffect(() => {
    const canvas = scanCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = Math.max(180, parent?.clientWidth || 320);
    const h = Math.max(140, parent?.clientHeight || 220);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B13';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.54;
    const pxPerM = (Math.min(w, h) * 0.44) / scanRangeM;

    // Polar range rings (20m, 40m, 60m, 80m)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    for (const rM of [20, 40, 60, 80]) {
      if (rM > scanRangeM * 1.1) continue;
      const rad = rM * pxPerM;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(`${rM}m`, cx + 3, cy - rad + 10);
    }

    // Crosshairs (+X forward = UP, +Y left = LEFT in ROS sensor frame)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(cx, h - 12);
    ctx.moveTo(12, cy);
    ctx.lineTo(w - 12, cy);
    ctx.stroke();

    // Draw live FMCW scan points
    const dynMask = latestSlamOutput?.dynamicMask;
    const residuals = latestSlamOutput?.pointResiduals;
    for (let i = 0; i < latestScan.length; i++) {
      const pt = latestScan[i];
      // Sensor frame: +X forward -> screen -Y (up); +Y left -> screen -X (left)
      const sx = cx - pt.y * pxPerM;
      const sy = cy - pt.x * pxPerM;
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
      const isDyn = dynMask && i < dynMask.length ? dynMask[i] === 1 : false;
      if (colorMode === 'height') {
        ctx.fillStyle = heightCssColor(pt.z);
      } else if (colorMode === 'residual' && residuals && i < residuals.length) {
        ctx.fillStyle = isDyn || residuals[i] > 0.6 ? '#F43F5E' : '#38BDF8';
      } else {
        ctx.fillStyle = dopplerCssColor(pt.doppler, isDyn);
      }
      ctx.fillRect(sx - 1.1, sy - 1.1, 2.2, 2.2);
    }

    // Ego LiDAR icon at origin
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [latestScan, latestSlamOutput, colorMode, scanRangeM]);

  // 2. Render SLAM Accumulated Map + GT (Emerald) vs Estimated (Rose) Trajectory
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = Math.max(180, parent?.clientWidth || 320);
    const h = Math.max(140, parent?.clientHeight || 220);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070B13';
    ctx.fillRect(0, 0, w, h);

    // Center on Ego world position with dynamic span
    const centerX = egoTruth.pose.position.x;
    const centerY = egoTruth.pose.position.y;
    const baseSpanM = 150 / mapZoom;
    const pxPerM = (Math.min(w, h) * 0.46) / baseSpanM;
    const toScreenX = (wx: number) => w * 0.5 + (wx - centerX) * pxPerM;
    const toScreenY = (wy: number) => h * 0.5 - (wy - centerY) * pxPerM;

    // Metric grid (25m)
    const stepM = 25;
    const startX = Math.floor((centerX - baseSpanM * 1.4) / stepM) * stepM;
    const endX = Math.ceil((centerX + baseSpanM * 1.4) / stepM) * stepM;
    const startY = Math.floor((centerY - baseSpanM * 1.4) / stepM) * stepM;
    const endY = Math.ceil((centerY + baseSpanM * 1.4) / stepM) * stepM;

    ctx.strokeStyle = 'rgba(30, 58, 95, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = startX; gx <= endX; gx += stepM) {
      const sx = toScreenX(gx);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    for (let gy = startY; gy <= endY; gy += stepM) {
      const sy = toScreenY(gy);
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();

    // Accumulated SLAM Map Points (subsampled smoothly if huge)
    const totalPts = Math.floor(accumulatedMapPoints.length / 3);
    const stride = totalPts > 6500 ? Math.ceil(totalPts / 6500) : 1;
    for (let i = 0; i < totalPts; i += stride) {
      const mx = accumulatedMapPoints[i * 3];
      const my = accumulatedMapPoints[i * 3 + 1];
      const mz = accumulatedMapPoints[i * 3 + 2];
      const sx = toScreenX(mx);
      const sy = toScreenY(my);
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
      ctx.fillStyle = mz > 4 ? 'rgba(125, 211, 252, 0.55)' : 'rgba(56, 189, 248, 0.38)';
      ctx.fillRect(sx - 0.9, sy - 0.9, 1.8, 1.8);
    }

    // GT Trajectory (Emerald)
    if (gtTrajectory.length >= 2) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < gtTrajectory.length; i++) {
        const sx = toScreenX(gtTrajectory[i].position.x);
        const sy = toScreenY(gtTrajectory[i].position.y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Estimated SLAM Trajectory (Rose)
    if (estTrajectory.length >= 2) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < estTrajectory.length; i++) {
        const sx = toScreenX(estTrajectory[i].position.x);
        const sy = toScreenY(estTrajectory[i].position.y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Current Ego & SLAM markers
    const gx = toScreenX(centerX);
    const gy = toScreenY(centerY);
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(gx, gy, 4, 0, Math.PI * 2);
    ctx.fill();

    if (estTrajectory.length > 0) {
      const lastEst = estTrajectory[estTrajectory.length - 1];
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(toScreenX(lastEst.position.x), toScreenY(lastEst.position.y), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }, [egoTruth, accumulatedMapPoints, gtTrajectory, estTrajectory, mapZoom]);

  return (
    <div className="flex h-full w-[330px] shrink-0 flex-col border-l border-slate-800 bg-[#080C15] select-none">
      {/* Secondary Viewport: Live Current-Frame 4D FMCW Doppler Point Cloud */}
      <div className="relative flex flex-1 flex-col border-b border-slate-800 overflow-hidden">
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#0C121E] px-2 text-[11px]">
          <div className="flex items-center gap-1.5 font-medium text-cyan-300">
            <Radar className="h-3.5 w-3.5" />
            <span>{locale === 'zh' ? '实时 4D FMCW 多普勒点云' : 'Live 4D FMCW Doppler Scan'}</span>
          </div>
          <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
            <span>{latestScan.length} pts</span>
            <button
              type="button"
              onClick={() => setScanRangeM((r) => Math.max(30, r - 20))}
              className="rounded border border-slate-700 bg-slate-900 p-0.5 text-slate-300 hover:border-cyan-500"
              title="Zoom In"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setScanRangeM((r) => Math.min(180, r + 20))}
              className="rounded border border-slate-700 bg-slate-900 p-0.5 text-slate-300 hover:border-cyan-500"
              title="Zoom Out"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
          </div>
        </div>
        <div className="relative flex-1 overflow-hidden">
          <canvas ref={scanCanvasRef} className="h-full w-full block" />
          <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span className="text-sky-400">-v (靠近)</span>
            <span>R={scanRangeM}m · Dyn={latestSlamOutput?.dynamicRejectedCount ?? 0}</span>
            <span className="text-orange-400">+v (远离)</span>
          </div>
        </div>
      </div>

      {/* Tertiary Viewport: SLAM Accumulated Map & GT vs Est Trajectory */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#0C121E] px-2 text-[11px]">
          <div className="flex items-center gap-1.5 font-medium text-emerald-300">
            <Compass className="h-3.5 w-3.5" />
            <span>{locale === 'zh' ? 'SLAM 累积地图与轨迹对比' : 'SLAM Map & Trajectory'}</span>
          </div>
          <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
            <button
              type="button"
              onClick={() => setMapZoom((z) => Math.min(4.0, +(z * 1.35).toFixed(2)))}
              className="rounded border border-slate-700 bg-slate-900 p-0.5 text-slate-300 hover:border-cyan-500"
              title="Zoom In"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setMapZoom((z) => Math.max(0.35, +(z / 1.35).toFixed(2)))}
              className="rounded border border-slate-700 bg-slate-900 p-0.5 text-slate-300 hover:border-cyan-500"
              title="Zoom Out"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
          </div>
        </div>
        <div className="relative flex-1 overflow-hidden">
          <canvas ref={mapCanvasRef} className="h-full w-full block" />
          <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between font-mono text-[10px] text-slate-300 bg-[#080C15]/85 px-1.5 py-0.5 rounded border border-slate-800/80">
            <span className="text-emerald-400">● GT</span>
            <span className="text-rose-400">● EST</span>
            <span>
              ATE:{' '}
              {latestEval?.gtAvailable ? `${latestEval.atePositionError.toFixed(2)}m` : 'N/A'}
            </span>
            <span>Map: {Math.floor(accumulatedMapPoints.length / 3)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
