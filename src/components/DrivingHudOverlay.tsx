/**
 * Interactive Driving Mode HUD Overlay, Minimap, Environment (Day/Night/Weather) Bar,
 * Physics Debug Status, and Drive-to-Dataset Recording Controls.
 *
 * Strictly avoids CSS backdrop-filter over WebGL canvas to keep software & hardware rendering smooth.
 */

import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Car,
  CircleDot,
  Cloud,
  CloudFog,
  CloudRain,
  MapPin,
  Moon,
  Plane,
  RotateCcw,
  Square,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';
import { eulerZYXFromQuat } from '../core/math';
import type {
  CarrierType,
  FrameEvaluation,
  GroundTruthState,
  ObjectStateAtTime,
  PhysicsTelemetry,
  Pose6D,
  SceneObject,
  SlamOutput,
  SpawnPointPreset,
  TimeOfDayPreset,
  WeatherPreset,
  WorldEnvironmentConfig,
} from '../core/types';
import type { Locale } from '../i18n';

interface DrivingHudOverlayProps {
  locale: Locale;
  drivingMode: boolean;
  onExitDrivingMode: () => void;
  onResetCarrier: () => void;
  carrierType: CarrierType;
  onToggleCarrierType: (type: CarrierType) => void;
  egoTruth: GroundTruthState;
  physicsTelemetry: PhysicsTelemetry | null;
  latestSlamOutput: SlamOutput | null;
  latestEval: FrameEvaluation | null;
  totalDistanceM: number;
  lidarRateHz: number;
  staticObjects: SceneObject[];
  dynamicStates: ObjectStateAtTime[];
  gtTrajectory: Pose6D[];
  estTrajectory: Pose6D[];
  environment: WorldEnvironmentConfig;
  onChangeEnvironment: (patch: Partial<WorldEnvironmentConfig>) => void;
  isRecordingDrive: boolean;
  recordedDriveFramesCount: number;
  onToggleRecordDrive: () => void;
  hideMinimap?: boolean;
  spawnPoints?: SpawnPointPreset[];
  onTeleportToSpawn?: (sp: SpawnPointPreset) => void;
}

export const DrivingHudOverlay: React.FC<DrivingHudOverlayProps> = ({
  locale,
  drivingMode,
  onExitDrivingMode,
  onResetCarrier,
  carrierType,
  onToggleCarrierType,
  egoTruth,
  physicsTelemetry,
  latestSlamOutput,
  latestEval,
  totalDistanceM,
  lidarRateHz,
  staticObjects,
  dynamicStates,
  gtTrajectory,
  estTrajectory,
  environment,
  onChangeEnvironment,
  isRecordingDrive,
  recordedDriveFramesCount,
  onToggleRecordDrive,
  hideMinimap = false,
  spawnPoints = [],
  onTeleportToSpawn,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const speedMps = physicsTelemetry
    ? physicsTelemetry.speedMps
    : Math.hypot(egoTruth.velocityWorld.x, egoTruth.velocityWorld.y, egoTruth.velocityWorld.z);
  const speedKmh = speedMps * 3.6;
  const euler = eulerZYXFromQuat(egoTruth.pose.quaternion);
  const radToDeg = 180 / Math.PI;
  const hasRecentCollision =
    !!physicsTelemetry?.lastCollision &&
    Math.abs((physicsTelemetry.lastCollision.timestamp ?? 0) - egoTruth.timestamp) < 1.2;

  // Render crisp interactive Minimap (roads, nearby buildings, dynamic vehicles, GT/Est trajectory, Ego heading)
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const size = 148;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#090E18';
    ctx.fillRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    const viewRadiusM = 120;
    const scale = (size * 0.46) / viewRadiusM;
    const ex = egoTruth.pose.position.x;
    const ey = egoTruth.pose.position.y;
    const toX = (wx: number) => cx + (wx - ex) * scale;
    const toY = (wy: number) => cy - (wy - ey) * scale;

    // 120m urban avenue grid lines
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.lineWidth = 4;
    const cs = 120;
    const minK = Math.floor((ex - viewRadiusM) / cs);
    const maxK = Math.ceil((ex + viewRadiusM) / cs);
    const minJ = Math.floor((ey - viewRadiusM) / cs);
    const maxJ = Math.ceil((ey + viewRadiusM) / cs);
    ctx.beginPath();
    for (let k = minK; k <= maxK; k++) {
      const sx = toX(k * cs);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size);
    }
    for (let j = minJ; j <= maxJ; j++) {
      const sy = toY(j * cs);
      ctx.moveTo(0, sy);
      ctx.lineTo(size, sy);
    }
    ctx.stroke();

    // Building & bridge footprints
    ctx.fillStyle = 'rgba(100, 116, 139, 0.42)';
    for (let i = 0; i < staticObjects.length; i++) {
      const o = staticObjects[i];
      if (o.kind !== 'building' && o.assetPreset !== 'overpass_bridge' && o.assetPreset !== 'hollow_tunnel') continue;
      const sx = toX(o.position.x);
      const sy = toY(o.position.y);
      if (sx < -20 || sx > size + 20 || sy < -20 || sy > size + 20) continue;
      const rw = Math.max(2, o.dimensions.x * scale);
      const rh = Math.max(2, o.dimensions.y * scale);
      if (o.assetPreset === 'overpass_bridge') ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
      else if (o.assetPreset === 'hollow_tunnel') ctx.fillStyle = 'rgba(245, 158, 11, 0.48)';
      else ctx.fillStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.fillRect(sx - rw * 0.5, sy - rh * 0.5, rw, rh);
    }

    // Dynamic traffic actors
    ctx.fillStyle = '#F59E0B';
    for (const d of dynamicStates) {
      const sx = toX(d.pose.position.x);
      const sy = toY(d.pose.position.y);
      if (sx < 0 || sx > size || sy < 0 || sy > size) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // GT trajectory trail
    if (gtTrajectory.length >= 2) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const start = Math.max(0, gtTrajectory.length - 160);
      for (let i = start; i < gtTrajectory.length; i++) {
        const sx = toX(gtTrajectory[i].position.x);
        const sy = toY(gtTrajectory[i].position.y);
        if (i === start) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Estimated SLAM trajectory trail
    if (estTrajectory.length >= 2) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const start = Math.max(0, estTrajectory.length - 160);
      for (let i = start; i < estTrajectory.length; i++) {
        const sx = toX(estTrajectory[i].position.x);
        const sy = toY(estTrajectory[i].position.y);
        if (i === start) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Ego directional arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-euler.z); // ROS +Z yaw CCW -> Canvas Y-down CW
    // Sensor FOV cone
    ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -0.55, 0.55);
    ctx.closePath();
    ctx.fill();
    // Carrier triangle pointing +X
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // North indicator
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillText('N', size - 13, 12);
    ctx.restore();
  }, [egoTruth, staticObjects, dynamicStates, gtTrajectory, estTrajectory, euler.z]);

  const timeButtons: { id: TimeOfDayPreset; icon: React.ComponentType<{ className?: string }>; label: string }[] = [
    { id: 'day', icon: Sun, label: locale === 'zh' ? '白天' : 'Day' },
    { id: 'dusk', icon: Sunrise, label: locale === 'zh' ? '黄昏' : 'Dusk' },
    { id: 'night', icon: Moon, label: locale === 'zh' ? '夜间' : 'Night' },
  ];

  const weatherButtons: { id: WeatherPreset; icon: React.ComponentType<{ className?: string }>; label: string }[] = [
    { id: 'clear', icon: Sun, label: locale === 'zh' ? '晴朗' : 'Clear' },
    { id: 'overcast', icon: Cloud, label: locale === 'zh' ? '阴天' : 'Overcast' },
    { id: 'rain', icon: CloudRain, label: locale === 'zh' ? '雨天' : 'Rain' },
    { id: 'fog', icon: CloudFog, label: locale === 'zh' ? '大雾' : 'Fog' },
  ];

  return (
    <>
      {/* Subtle Environment & Recording Bar (positioned cleanly below single-row top viewport toolbar) */}
      <div className="pointer-events-none absolute top-[40px] left-2 right-2 z-10 flex items-center justify-between gap-1 overflow-x-auto">
        <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded border border-slate-800 bg-[#0B111C]/95 px-1.5 py-0.5 text-[10px] text-slate-300 shadow">
          {timeButtons.map((tb) => {
            const Icon = tb.icon;
            const active = environment.timeOfDay === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => onChangeEnvironment({ timeOfDay: tb.id })}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 border ${
                  active
                    ? 'border-amber-500/80 bg-amber-950/70 text-amber-200'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{tb.label}</span>
              </button>
            );
          })}
          <span className="mx-0.5 h-3 w-px bg-slate-800" />
          {weatherButtons.map((wb) => {
            const Icon = wb.icon;
            const active = environment.weather === wb.id;
            return (
              <button
                key={wb.id}
                type="button"
                onClick={() => onChangeEnvironment({ weather: wb.id })}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 border ${
                  active
                    ? 'border-sky-500/80 bg-sky-950/70 text-sky-200'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{wb.label}</span>
              </button>
            );
          })}
        </div>

        {/* Drive-to-Dataset Recording Control, Spawn Points & Carrier Switch */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded border border-slate-800 bg-[#0B111C]/95 px-1.5 py-0.5 text-[10px] shadow">
          {spawnPoints.length > 0 && onTeleportToSpawn && (
            <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-200">
              <MapPin className="h-3 w-3 text-amber-400 shrink-0" />
              <select
                aria-label="Spawn Point"
                defaultValue=""
                onChange={(e) => {
                  const sp = spawnPoints.find((s) => s.id === e.target.value);
                  if (sp) onTeleportToSpawn(sp);
                  e.target.value = '';
                }}
                className="bg-transparent text-[10px] text-slate-200 focus:outline-none max-w-[125px]"
              >
                <option value="" className="bg-slate-950 text-slate-400">
                  {locale === 'zh' ? '传送起点...' : 'Spawn Point...'}
                </option>
                {spawnPoints.map((sp) => (
                  <option key={sp.id} value={sp.id} className="bg-slate-950 text-slate-200">
                    {locale === 'zh' ? sp.labelZh : sp.labelEn}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => onToggleCarrierType(carrierType === 'uav' ? 'vehicle' : 'uav')}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-200 hover:border-cyan-500"
            title={locale === 'zh' ? '切换地面车辆 / 6-DOF 无人机物理载体' : 'Switch Vehicle / 6-DOF UAV'}
          >
            {carrierType === 'uav' ? <Plane className="h-3 w-3 text-cyan-400" /> : <Car className="h-3 w-3 text-cyan-400" />}
            <span>{carrierType === 'uav' ? 'UAV 6-DOF' : locale === 'zh' ? '车辆刚体' : 'Vehicle'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleRecordDrive}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 font-medium ${
              isRecordingDrive
                ? 'border-rose-500 bg-rose-950/90 text-rose-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-500 hover:text-emerald-200'
            }`}
          >
            {isRecordingDrive ? <Square className="h-3 w-3 fill-rose-400 text-rose-400" /> : <CircleDot className="h-3 w-3 text-rose-400" />}
            <span>
              {isRecordingDrive
                ? `${locale === 'zh' ? '停止并保存数据集' : 'Stop & Lock'} (${recordedDriveFramesCount})`
                : locale === 'zh'
                ? '录制驾驶数据集'
                : 'Record Drive'}
            </span>
          </button>

          {drivingMode && (
            <>
              <button
                type="button"
                onClick={onResetCarrier}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-300 hover:border-amber-400"
                title="R: Reset Pose"
              >
                <RotateCcw className="h-3 w-3" />
                <span>R</span>
              </button>
              <button
                type="button"
                onClick={onExitDrivingMode}
                className="flex items-center gap-1 rounded border border-amber-500/70 bg-amber-950/80 px-1.5 py-0.5 text-amber-200 hover:bg-amber-900"
              >
                <X className="h-3 w-3" />
                <span>Esc</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom-Left Driving Instrument Cluster & Control Strip (when Driving Mode active) */}
      {drivingMode && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-col gap-1.5">
          {hasRecentCollision && physicsTelemetry?.lastCollision && (
            <div className="flex items-center gap-1.5 rounded border border-rose-500/90 bg-[#250A0E]/95 px-2.5 py-1 font-mono text-[11px] text-rose-200 shadow-lg">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
              <span>
                {locale === 'zh' ? '刚体碰撞检测' : 'COLLISION'}: {physicsTelemetry.lastCollision.bodyB} · imp=
                {physicsTelemetry.lastCollision.impulse.toFixed(1)} N·s · pen=
                {(physicsTelemetry.lastCollision.penetrationDepth * 100).toFixed(1)} cm
              </span>
            </div>
          )}

          <div className="flex items-stretch gap-2 rounded border border-slate-700/90 bg-[#0A101B]/95 px-3 py-2 font-mono text-slate-100 shadow-xl">
            {/* Speedometer */}
            <div className="flex flex-col justify-center border-r border-slate-800 pr-3">
              <div className="text-[10px] uppercase tracking-wider text-cyan-400">
                {carrierType === 'uav' ? 'UAV SPEED' : 'RAPIER3D SPEED'}
              </div>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-2xl font-bold leading-none text-white">{speedKmh.toFixed(1)}</span>
                <span className="text-[10px] text-slate-400">km/h</span>
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                {speedMps.toFixed(2)} m/s · {physicsTelemetry?.grounded ? 'GND' : 'AIR'}
              </div>
            </div>

            {/* Attitude, SLAM & Physics Telemetry */}
            <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 text-[10px] tabular-nums">
              <div className="text-slate-400">
                R/P/Y:{' '}
                <span className="text-slate-100">
                  {(euler.x * radToDeg).toFixed(0)}/{(euler.y * radToDeg).toFixed(0)}/{(euler.z * radToDeg).toFixed(0)}°
                </span>
              </div>
              <div className="text-slate-400">
                LiDAR: <span className="text-cyan-300">{lidarRateHz} Hz</span>
              </div>
              <div className="text-slate-400">
                Phys: <span className="text-emerald-300">{physicsTelemetry ? `${physicsTelemetry.stepHz}Hz` : 'OFF'}</span>
              </div>

              <div className="text-slate-400">
                Dist: <span className="text-slate-100">{totalDistanceM.toFixed(1)} m</span>
              </div>
              <div className="text-slate-400">
                ATE:{' '}
                <span className="text-amber-300">
                  {latestEval?.gtAvailable ? `${latestEval.atePositionError.toFixed(2)} m` : 'N/A'}
                </span>
              </div>
              <div className="text-slate-400">
                SLAM:{' '}
                <span className={latestSlamOutput?.isDegenerate ? 'text-rose-400' : 'text-emerald-400'}>
                  {latestSlamOutput?.isDegenerate ? 'DEGEN' : 'TRACK'}
                </span>
              </div>

              <div className="text-slate-400">
                Pos Z: <span className="text-slate-100">{egoTruth.pose.position.z.toFixed(2)} m</span>
              </div>
              <div className="text-slate-400">
                Col: <span className="text-slate-100">{physicsTelemetry?.collisionCount ?? 0}</span>
              </div>
              <div className="text-slate-400">
                Chunks: <span className="text-slate-100">{physicsTelemetry?.loadedChunks ?? 0}</span>
              </div>
            </div>
          </div>

          <div className="rounded border border-slate-800/90 bg-[#0A101B]/90 px-2.5 py-1 text-[10px] text-slate-300">
            {locale === 'zh'
              ? 'W 加速 · S 刹车/倒车 · A/D 转向 · Space 急刹 · Q/E 无人机升降 · 鼠标拖拽 自由环视 · C 切换视角 · R 重置 · Esc 退出'
              : 'W Accel · S Brake/Rev · A/D Steer · Space Brake · Q/E UAV Alt · Drag Free-Look · C Cam · R Reset · Esc Exit'}
          </div>
        </div>
      )}

      {/* Bottom-Right Minimap (hidden when Triple-Viewport split already shows dedicated SLAM Map) */}
      {drivingMode && !hideMinimap && (
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 overflow-hidden rounded border border-slate-700/90 bg-[#090E18] shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 bg-[#0C1320] px-2 py-0.5 font-mono text-[9px] text-slate-300">
            <span>{locale === 'zh' ? '小地图 · 航向与轨迹' : 'MINIMAP · HDG & TRAJ'}</span>
            <span className="text-cyan-400">
              {egoTruth.pose.position.x.toFixed(0)}, {egoTruth.pose.position.y.toFixed(0)}m
            </span>
          </div>
          <canvas ref={minimapRef} className="block h-[148px] w-[148px]" />
        </div>
      )}
    </>
  );
};
