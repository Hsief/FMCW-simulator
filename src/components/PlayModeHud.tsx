import { isPackagedSite, isIndoorSite, builtInAssetId } from '../core/modeledSites';
import { CARRIER_PRESETS } from '../core/carriers';
import { CarrierSelector } from './CarrierSelector';
import { SCENE_PAIRS, xlSpan } from './StudioTools';
import { isXLSite, XL_SITES } from '../core/xlSites';
import { HILL_SITES, isHillSite, type HillId } from '../core/hillSites';
import { HillProfile, drawHillRoad, hillChart } from './HillProfile';
import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Circle,
  Columns2,
  Compass,
  Crosshair,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Flag,
  FlaskConical,
  Gamepad2,
  Globe,
  Maximize2,
  Minimize2,
  Mountain,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Route,
  Save,
  Share2,
  Square,
  Sun,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { meshRelief } from '../core/meshRelief';
import { CHALLENGE_DEFINITIONS, CHALLENGE_LIST, type ChallengeId, type ChallengeRuntimeState } from '../core/challenges';
import type { LoadedAssetStats } from '../core/assetManager';
import type { RuntimePerformanceSnapshot } from '../core/performance';
import { buildRouteTemplates, computeRouteLengthM } from '../core/routePlanner';
import type {
  CameraMode,
  CarrierType,
  GroundTruthState,
  LidarPoint,
  LidarPresetId,
  ObjectStateAtTime,
  Pose6D,
  SceneObject,
  ScenePresetId,
  TimeOfDayPreset,
  Vec3,
  ViewportLayers,
  WorldEnvironmentConfig,
} from '../core/types';
import { evaluateTerrainHeight, WORLD_PRESET_META } from '../core/world';
import type { Locale } from '../i18n';

interface PlayModeHudProps {
  locale: Locale;
  onToggleLocale: () => void;
  studio?: React.ReactNode;
  onSwitchToResearch: () => void;
  scenePreset: ScenePresetId;
  onSelectScene: (preset: ScenePresetId) => void;
  onHillJump?: (fraction: number) => void;
  carrierType: CarrierType;
  onSelectCarrier: (carrier: CarrierType) => void;
  environment: WorldEnvironmentConfig;
  onCycleTimeOfDay: () => void;
  layers: ViewportLayers;
  onUpdateLayers: (patch: Partial<ViewportLayers>) => void;
  simRunning: boolean;
  onToggleSim: () => void;
  onResetPose: () => void;
  egoTruth: GroundTruthState;
  latestScan: LidarPoint[];
  staticObjects: SceneObject[];
  dynamicStates: ObjectStateAtTime[];
  gtTrajectory: Pose6D[];
  estTrajectory: Pose6D[];
  collisionAlert: boolean;
  collisionCount: number;
  lastCollisionImpulseNs: number;
  activeChallenge: ChallengeRuntimeState | null;
  onStartChallenge: (id: ChallengeId) => void;
  onExitChallenge: () => void;
  onSelectChallengeSensorPreset: (presetId: LidarPresetId) => void;
  dualLidarOpen: boolean;
  onToggleDualLidar: () => void;
  perfSnapshot: RuntimePerformanceSnapshot;
  assetStats: LoadedAssetStats;
  onCopyShareUrl: () => Promise<boolean>;
  onExportProjectJson: () => void;
  onImportProjectJson: (file: File) => void;
  isRecordingDrive: boolean;
  recordedDriveFramesCount: number;
  sessionFramesCount: number;
  mapPointCount: number;
  onToggleRecordDrive: () => void;
  onExportRecordedDataset: () => void | Promise<void>;
  recordingSaving?: boolean;
  storageNotice?: string;
  onExportScanPcd: () => void;
  onExportScanCsv: () => void;
  onExportMapPcd: () => void;
  onExportTrajectoryTum: () => void;
  onExportImuCsv: () => void;
  onOpenDatasetCenter: () => void;
  terrainAmplitudeM: number;
  routeWaypoints: Vec3[];
  routeClosedLoop: boolean;
  routeAutopilotActive: boolean;
  routeCompleted: boolean;
  routeActiveIdx: number;
  routeTargetSpeedMps: number;
  routeDefaultAltM: number;
  routePickMode: boolean;
  onAddRouteWaypoint: (pt: Vec3) => void;
  onUndoRouteWaypoint: () => void;
  onClearRoute: () => void;
  onSetRouteClosedLoop: (closed: boolean) => void;
  onSetRouteTargetSpeed: (speedMps: number) => void;
  onSetRouteDefaultAlt: (altM: number) => void;
  onToggleRoutePickMode: () => void;
  onApplyRouteTemplate: (waypoints: Vec3[], closedLoop: boolean) => void;
  onToggleRouteAutopilot: () => void;
}

const WORLD_IDS: ScenePresetId[] = [
  'large_city',
  'mountain_terrain',
  'highway',
  'tunnel',
  'industrial_port',
  'forest',
  'airport_open',
  'underground_indoor',
  'uav_airspace',
];

const CAMERA_BUTTONS: { id: CameraMode; en: string; zh: string }[] = [
  { id: 'first_person', en: '1st', zh: '第一人称' },
  { id: 'third_person', en: '3rd', zh: '第三人称' },
  { id: 'lidar_view', en: 'LiDAR', zh: '雷达视角' },
  { id: 'free_fly', en: 'Free', zh: '自由视角' },
  { id: 'top_down', en: 'Top', zh: '俯视' },
];

// The local map follows the carrier with +X up. Fit the full metric site with
// +X right so that even the 4 km tunnel uses the long side of the canvas.
type Site = (typeof XL_SITES)[keyof typeof XL_SITES];
type MapExtent = {width:number;length:number;cx?:number;cy?:number};
function routeProjection(w: number, h: number, ego: Vec3, range: number, site: MapExtent | null) {
  const cx = w / 2, cy = h / 2;
  const ox = site?.cx ?? 0, oy = site?.cy ?? 0;
  const scale = site ? Math.min((w - 24) / site.width, (h - 32) / site.length) : Math.min(w, h) * .46 / range;
  const project = (x: number, y: number): [number, number] => site
    ? [cx + (x-ox) * scale, cy - (y-oy) * scale]
    : [cx - (y - ego.y) * scale, cy - (x - ego.x) * scale];
  const unproject = (px: number, py: number): [number, number] => site
    ? [ox + (px - cx) / scale, oy + (cy - py) / scale]
    : [ego.x + (cy - py) / scale, ego.y + (cx - px) / scale];
  return { scale, project, unproject };
}

// Only centre lines in the continuous through corridors. The overview's
// metres-per-pixel scale makes a lane narrower than a pointer in some sites.
function overviewLanes(site: Site) {
  if (site === XL_SITES.tunnel_xl) return { xs: [-site.halfRoute, site.halfRoute], ys: [0, site.returnY] };
  const count = site.indoor ? 2 : site === XL_SITES.port_xl ? 4 : 5;
  const xs = Array.from({length: 2 * count + 1}, (_, i) => (i - count) * site.halfRoute / count);
  const y = site.returnY;
  return { xs, ys: site.indoor ? [-y, 0, y] : [-y, -y/2, 0, y/2, y] };
}

export const PlayModeHud: React.FC<PlayModeHudProps> = ({
  locale,
  onToggleLocale,
  studio,
  onSwitchToResearch,
  scenePreset,
  onSelectScene,
  onHillJump,
  carrierType,
  onSelectCarrier,
  environment,
  onCycleTimeOfDay,
  layers,
  onUpdateLayers,
  simRunning,
  onToggleSim,
  onResetPose,
  egoTruth,
  latestScan,
  staticObjects,
  dynamicStates,
  gtTrajectory,
  estTrajectory,
  collisionAlert,
  collisionCount,
  lastCollisionImpulseNs,
  activeChallenge,
  onStartChallenge,
  onExitChallenge,
  onSelectChallengeSensorPreset,
  dualLidarOpen,
  onToggleDualLidar,
  perfSnapshot,
  assetStats,
  onCopyShareUrl,
  onExportProjectJson,
  onImportProjectJson,
  isRecordingDrive,
  recordedDriveFramesCount,
  sessionFramesCount,
  mapPointCount,
  onToggleRecordDrive,
  onExportRecordedDataset,
  recordingSaving = false,
  storageNotice,
  onExportScanPcd,
  onExportScanCsv,
  onExportMapPcd,
  onExportTrajectoryTum,
  onExportImuCsv,
  onOpenDatasetCenter,
  terrainAmplitudeM,
  routeWaypoints,
  routeClosedLoop,
  routeAutopilotActive,
  routeCompleted,
  routeActiveIdx,
  routeTargetSpeedMps,
  routeDefaultAltM,
  routePickMode,
  onAddRouteWaypoint,
  onUndoRouteWaypoint,
  onClearRoute,
  onSetRouteClosedLoop,
  onSetRouteTargetSpeed,
  onSetRouteDefaultAlt,
  onToggleRoutePickMode,
  onApplyRouteTemplate,
  onToggleRouteAutopilot,
}) => {
  const [challengesOpen, setChallengesOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [followEgo, setFollowEgo] = useState(false);
  const [perfOpen, setPerfOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const prevRecordingRef = useRef(false);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const routeMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Automatically open Save Data drawer when user stops recording a drive sequence
  useEffect(() => {
    if (prevRecordingRef.current && !isRecordingDrive && sessionFramesCount >= 2) {
      setSaveOpen(true);
      setChallengesOpen(false);
      setRouteOpen(false);
      setShareOpen(false);
      setPerfOpen(false);
    }
    prevRecordingRef.current = isRecordingDrive;
  }, [isRecordingDrive, sessionFramesCount]);

  const notifySaved = (label: string) => {
    setSavedNotice(label);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const blindDriving = layers.sceneMode === 'hidden';
  const speedMps = Math.hypot(egoTruth.velocityWorld.x, egoTruth.velocityWorld.y, egoTruth.velocityWorld.z);
  const speedKmh = speedMps * 3.6;
  const activeDef = activeChallenge ? CHALLENGE_DEFINITIONS[activeChallenge.challengeId] : null;
  const pair = SCENE_PAIRS.find(p => p.compact === scenePreset || p.xl === scenePreset);
  const xl = isXLSite(scenePreset) ? XL_SITES[scenePreset] : null;
  const hill = isHillSite(scenePreset) ? hillChart(scenePreset) : null;
  const hillLink: HillId = scenePreset === 'alpine_pass' ? 'ridge_loop' : 'alpine_pass';
  const pairedId = pair && (xl ? pair.compact : pair.xl);
  const sceneLabel = (id: ScenePresetId) => locale === 'zh' ? WORLD_PRESET_META[id].nameZh : WORLD_PRESET_META[id].nameEn;
  const lowCeiling = scenePreset === 'garage_p02' || scenePreset === 'garage_xl';
  const covered = isIndoorSite(scenePreset) || scenePreset === 'gallery_t04' || scenePreset === 'tunnel_xl';
  const nearRangeM = hill ? 84 : xl ? xl.indoor ? 85 : 240 : scenePreset === 'bistro_exterior' ? 48 : isPackagedSite(scenePreset) ? 32 : 110;

  // Render crisp 2D tactical radar minimap
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rangeM = nearRangeM;
    const scale = (Math.min(w, h) * 0.45) / rangeM;

    ctx.fillStyle = '#060B14';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar rings
    ctx.strokeStyle = '#15243B';
    ctx.lineWidth = 1;
    for (const r of [rangeM / 3, rangeM * 2 / 3, rangeM]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    const ex = egoTruth.pose.position.x;
    const ey = egoTruth.pose.position.y;
    const q = egoTruth.pose.quaternion;
    const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));

    // Static structures around ego
    ctx.fillStyle = '#25354D';
    for (let i = 0; i < staticObjects.length; i++) {
      const o = staticObjects[i];
      const dx = o.position.x - ex;
      const dy = o.position.y - ey;
      // A single mesh can cover kilometres. Its origin may be far off the map.
      if (o.kind !== 'custom_mesh' && (Math.abs(dx) > rangeM + 20 || Math.abs(dy) > rangeM + 20)) continue;
      const sx = cx - dy * scale;
      const sy = cy - dx * scale;
      if (o.kind === 'custom_mesh' && o.triMeshData) {
        const relief = meshRelief(o.triMeshData, o.rotationEuler, isPackagedSite(scenePreset) && o.importedAssetId === builtInAssetId(scenePreset));
        if (relief) {
          // Relief uses +X right, +Y up. The local map points +X upward.
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(-Math.PI / 2);
          ctx.drawImage(relief.canvas, relief.minX * scale, -relief.maxY * scale, relief.width * scale, relief.height * scale);
          ctx.restore();
          continue;
        }
      }
      const bw = Math.max(2, o.dimensions.y * scale);
      const bh = Math.max(2, o.dimensions.x * scale);
      ctx.fillRect(sx - bw * 0.5, sy - bh * 0.5, bw, bh);
    }

    if (hill) drawHillRoad(ctx, hill, scale, (x,y) => [cx-(y-ey)*scale,cy-(x-ex)*scale]);

    // Active challenge checkpoints
    if (activeDef && activeDef.checkpoints.length > 0 && activeChallenge) {
      activeDef.checkpoints.forEach((cp, idx) => {
        const sx = cx - (cp.y - ey) * scale;
        const sy = cy - (cp.x - ex) * scale;
        if (sx < 2 || sx > w - 2 || sy < 2 || sy > h - 2) return;
        ctx.fillStyle = idx < activeChallenge.checkpointIndex ? '#10B981' : '#F59E0B';
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // GT trajectory (emerald)
    if (gtTrajectory.length >= 2) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = Math.max(0, gtTrajectory.length - 160); i < gtTrajectory.length; i++) {
        const p = gtTrajectory[i].position;
        const sx = cx - (p.y - ey) * scale;
        const sy = cy - (p.x - ex) * scale;
        if (i === Math.max(0, gtTrajectory.length - 160)) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Estimated SLAM trajectory (coral)
    if (estTrajectory.length >= 2) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let i = Math.max(0, estTrajectory.length - 160); i < estTrajectory.length; i++) {
        const p = estTrajectory[i].position;
        const sx = cx - (p.y - ey) * scale;
        const sy = cy - (p.x - ex) * scale;
        if (i === Math.max(0, estTrajectory.length - 160)) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Custom user route overlay on Minimap
    if (routeWaypoints.length > 0) {
      if (routeWaypoints.length >= 2) {
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < routeWaypoints.length; i++) {
          const wp = routeWaypoints[i];
          const sx = cx - (wp.y - ey) * scale;
          const sy = cy - (wp.x - ex) * scale;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        if (routeClosedLoop && routeWaypoints.length >= 3) {
          const first = routeWaypoints[0];
          ctx.lineTo(cx - (first.y - ey) * scale, cy - (first.x - ex) * scale);
        }
        ctx.stroke();
      }
      routeWaypoints.forEach((wp, idx) => {
        const sx = cx - (wp.y - ey) * scale;
        const sy = cy - (wp.x - ex) * scale;
        if (sx < 2 || sx > w - 2 || sy < 2 || sy > h - 2) return;
        if (routeWaypoints.length > 40 && idx !== routeActiveIdx) return;
        ctx.fillStyle = idx < routeActiveIdx ? '#10B981' : idx === routeActiveIdx ? '#F59E0B' : '#22D3EE';
        ctx.beginPath();
        ctx.arc(sx, sy, idx === routeActiveIdx ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Dynamic objects (amber)
    ctx.fillStyle = '#F59E0B';
    for (let i = 0; i < dynamicStates.length; i++) {
      const p = dynamicStates[i].pose.position;
      const sx = cx - (p.y - ey) * scale;
      const sy = cy - (p.x - ex) * scale;
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }

    // Ego heading arrow (cyan)
    ctx.save();
    ctx.translate(cx, cy);
    // +X is up, +Y is left -> yaw rotates counter-clockwise in world => rotate(-yaw) on canvas
    ctx.rotate(-yaw);
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (xl || hill) {
      const span = hill || xl?.indoor ? 50 : 100;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, h - 10);
      ctx.lineTo(7, h - 7);
      ctx.lineTo(7 + span * scale, h - 7);
      ctx.lineTo(7 + span * scale, h - 10);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px monospace';
      ctx.fillText(span + ' m', 7, h - 14);
    }
  }, [egoTruth, staticObjects, dynamicStates, gtTrajectory, estTrajectory, activeDef, activeChallenge, routeWaypoints, routeClosedLoop, routeActiveIdx, nearRangeM, scenePreset, xl, hill]);

  // Render Interactive 2D Click-to-Draw Route Planner Map when Route popover is open
  const overview = followEgo ? null : xl ?? hill?.bounds ?? null;
  const routeMapRangeM = xl ? nearRangeM : scenePreset === 'bistro_exterior' ? 72 : isPackagedSite(scenePreset) ? 48 : 165;
  useEffect(() => {
    if (!routeOpen) return;
    const canvas = routeMapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const { scale, project } = routeProjection(w, h, egoTruth.pose.position, routeMapRangeM, overview);

    ctx.fillStyle = '#060C17';
    ctx.fillRect(0, 0, w, h);

    // Metric grid & concentric range rings
    ctx.strokeStyle = '#132238';
    ctx.lineWidth = 1;
    const interval = overview ? overview.indoor ? 50 : overview.width === 4000 ? 500 : 200
      : xl ? xl.indoor ? 20 : 50 : isPackagedSite(scenePreset) ? 10 : scenePreset === 'bistro_exterior' ? 20 : 50;
    const stepPx = interval * scale;
    for (let x = cx % stepPx; x < w; x += stepPx) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = cy % stepPx; y < h; y += stepPx) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1C3150';
    for (const r of overview ? [] : [interval, 2 * interval, 3 * interval]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    const ex = egoTruth.pose.position.x;
    const ey = egoTruth.pose.position.y;
    const q = egoTruth.pose.quaternion;
    const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));

    // Static buildings/obstacles
    ctx.fillStyle = '#24344B';
    for (let i = 0; i < staticObjects.length; i++) {
      const o = staticObjects[i];
      const [sx,sy] = project(o.position.x, o.position.y);
      if (o.kind === 'custom_mesh' && o.triMeshData) {
        const relief = meshRelief(o.triMeshData, o.rotationEuler, isPackagedSite(scenePreset) && o.importedAssetId === builtInAssetId(scenePreset));
        if (relief) {
          ctx.save();
          ctx.translate(sx, sy);
          if (!overview) ctx.rotate(-Math.PI / 2);
          ctx.drawImage(relief.canvas, relief.minX * scale, -relief.maxY * scale, relief.width * scale, relief.height * scale);
          ctx.restore();
          continue;
        }
      }
      const bw = Math.max(2, (overview ? o.dimensions.x : o.dimensions.y) * scale);
      const bh = Math.max(2, (overview ? o.dimensions.y : o.dimensions.x) * scale);
      if (sx < -bw / 2 || sx > w + bw / 2 || sy < -bh / 2 || sy > h + bh / 2) continue;
      ctx.fillRect(sx - bw * 0.5, sy - bh * 0.5, bw, bh);
    }

    if (hill) drawHillRoad(ctx, hill, scale, project);
    if (overview && xl) {
      const {xs,ys} = overviewLanes(xl);
      const {halfRoute:a,returnY:b} = xl;
      ctx.beginPath();
      for (const x of xs) {
        ctx.moveTo(...project(x,ys[0]));
        ctx.lineTo(...project(x,b));
      }
      for (const y of ys) {
        ctx.moveTo(...project(-a,y));
        ctx.lineTo(...project(a,y));
      }
      ctx.strokeStyle = '#70a4be';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Lead-in line from Ego to active waypoint
    if (routeWaypoints.length > 0) {
      const firstTarget = routeWaypoints[Math.min(routeActiveIdx, routeWaypoints.length - 1)];
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(...project(ex,ey));
      ctx.lineTo(...project(firstTarget.x,firstTarget.y));
      ctx.stroke();
      ctx.restore();
    }

    // Route polyline
    if (routeWaypoints.length >= 2) {
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      routeWaypoints.forEach((wp, i) => {
        const [sx,sy] = project(wp.x,wp.y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      if (routeClosedLoop && routeWaypoints.length >= 3) {
        const first = routeWaypoints[0];
        ctx.lineTo(...project(first.x,first.y));
      }
      ctx.stroke();
    }

    // Numbered waypoint markers
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelled: [number,number][] = [];
    routeWaypoints.forEach((wp, idx) => {
      const [sx,sy] = project(wp.x,wp.y);
      if (overview && routeWaypoints.length > 40 && idx !== routeActiveIdx) return;
      if (sx < -12 || sy < -12 || sx > w + 12 || sy > h + 12) return;
      if (idx !== routeActiveIdx && labelled.some(([x,y]) => Math.hypot(x-sx,y-sy) < 25)) return;
      labelled.push([sx,sy]);
      const fill = idx < routeActiveIdx ? '#10B981' : idx === routeActiveIdx ? '#F59E0B' : '#22D3EE';
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(sx, sy, idx >= 99 ? 11 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#040914';
      ctx.fillText(String(idx + 1), sx, sy + 0.5);
    });

    // Ego heading arrow
    ctx.save();
    ctx.translate(...project(ex,ey));
    ctx.rotate((overview ? Math.PI / 2 : 0) - yaw);
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#040914';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(-5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Metric scale remains visible even when terrain covers the grid.
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(overview ? '+X →' : '+X ↑', 7, 12);
    ctx.fillRect(40, 8, interval * scale, 1.5);
    ctx.fillText(interval + ' m', 45 + interval * scale, 12);
  }, [routeOpen, egoTruth, staticObjects, routeWaypoints, routeClosedLoop, routeActiveIdx, scenePreset, routeMapRangeM, overview, xl, hill]);

  const handleRouteCanvasClick = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = routeMapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const { scale, unproject } = routeProjection(canvas.width, canvas.height, egoTruth.pose.position, routeMapRangeM, overview);
    let [worldX,worldY] = unproject(px,py);
    if (xl && (Math.abs(worldX) >= xl.width / 2 || Math.abs(worldY) >= xl.length / 2)) return;
    if (hill && overview) {
      const p = hill.nearest(worldX,worldY);
      if (p.distance * scale <= 5) {
        worldX = p.x;
        worldY = p.y;
      }
    }
    if (overview && xl) {
      const {xs,ys} = overviewLanes(xl);
      const near = (v: number, lines: number[]) => lines.reduce<number | undefined>((best,a) =>
        Math.abs(a-v) * scale < 5 && (best === undefined || Math.abs(a-v) < Math.abs(best-v)) ? a : best, undefined);
      const x = near(worldX,xs), y = near(worldY,ys);
      if (x !== undefined && worldY >= ys[0] - 5 / scale && worldY <= xl.returnY + 5 / scale) worldX = x;
      if (y !== undefined && Math.abs(worldX) <= xl.halfRoute + 5 / scale) worldY = y;
    }
    const ground = evaluateTerrainHeight(scenePreset, worldX, worldY, terrainAmplitudeM);
    const z = carrierType === 'uav' ? routeDefaultAltM + (hill ? ground : 0) : ground + 0.25;
    if (!Number.isFinite(z)) return;
    onAddRouteWaypoint({
      x: Math.round(worldX * 10) / 10,
      y: Math.round(worldY * 10) / 10,
      z: Math.round(z * 100) / 100,
    });
  };

  const routeLengthM = computeRouteLengthM(routeWaypoints, routeClosedLoop);
  const routeTemplates = routeOpen ? buildRouteTemplates(scenePreset, egoTruth.pose.position, carrierType) : [];

  const maxBin = Math.max(1, ...perfSnapshot.dopplerSpectrumBins);

  const handleCopyShare = async () => {
    const ok = await onCopyShareUrl();
    if (ok) {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const todLabel: Record<TimeOfDayPreset, string> = {
    day: locale === 'zh' ? '白天' : 'Day',
    dusk: locale === 'zh' ? '黄昏' : 'Dusk',
    night: locale === 'zh' ? '夜间' : 'Night',
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between select-none">
      {/* Top Clean Sandbox Bar */}
      <div className="studio-toolbar pointer-events-auto flex items-center justify-between gap-1.5 border-b border-slate-800/90 bg-[#080E1A]/92 px-2.5 py-1.5 text-xs text-slate-100 shadow-lg overflow-x-auto">
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center gap-1.5 pr-1.5 border-r border-slate-800">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            <span className="font-bold tracking-tight text-slate-100">FMCW-Sim</span>
          </div>

          {/* Dual Mode Segmented Switcher */}
          <div className="flex items-center rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
            <button
              type="button"
              className="flex items-center gap-1 rounded bg-cyan-600 px-1.5 py-0.5 font-semibold text-white"
            >
              <Gamepad2 className="h-3 w-3" />
              <span>{locale === 'zh' ? '体验' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToResearch}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <FlaskConical className="h-3 w-3" />
              <span>{locale === 'zh' ? '科研' : 'Research'}</span>
            </button>
          </div>

          {(scenePreset === 'bistro_exterior' || hill) && <button type="button"
            disabled={isRecordingDrive || recordingSaving}
            title={sceneLabel(hillLink) + ' · ' + (locale === 'zh' ? HILL_SITES[hillLink].zh : HILL_SITES[hillLink].en)}
            onClick={e=>{ e.currentTarget.blur(); onSelectScene(hillLink); }}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-emerald-700 bg-emerald-950 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900 disabled:opacity-50">
            <Mountain size={14}/>
            {hillLink === 'alpine_pass' ? (locale === 'zh' ? '盘山公路' : 'Alpine pass') : (locale === 'zh' ? '丘陵连弯' : 'Rolling hills')}
          </button>}
          {pair && pairedId && <button type="button"
            disabled={isRecordingDrive || recordingSaving}
            title={sceneLabel(pairedId) + (locale === 'zh' ? ' · 切换场景并重置轨迹' : ' · Change scene and reset route')}
            onClick={e=>{ e.currentTarget.blur(); onSelectScene(pairedId); }}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-cyan-700 bg-cyan-950 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900 disabled:opacity-50">
            {xl ? <Minimize2 size={13}/> : <Maximize2 size={13}/>}
            {xl ? (locale === 'zh' ? '返回 ' : 'Back to ') + pair.code
              : (locale === 'zh' ? '大场景 · ' : 'Explore XL · ') + xlSpan(pair.xl)}
          </button>}
          {studio}
          {/* World selector */}
          <select
            aria-label="World Selector"
            disabled={isRecordingDrive || recordingSaving}
            value={scenePreset}
            onChange={(e) => { onSelectScene(e.currentTarget.value as ScenePresetId); e.currentTarget.blur(); }}
            className="max-w-[132px] truncate rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] font-medium text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            <optgroup label={locale === 'zh' ? '山路 · 立体环线' : 'Mountain circuits'}>
              {(Object.keys(HILL_SITES) as HillId[]).map(id=><option key={id} value={id}>{sceneLabel(id)}</option>)}
            </optgroup>
            <optgroup label={locale === 'zh' ? 'XL · 大场景' : 'XL · Large sites'}>
              <option value="urbanTraffic">{sceneLabel('urbanTraffic')}</option>
              {SCENE_PAIRS.map(({xl:id}) => <option key={id} value={id}>{sceneLabel(id)}</option>)}
            </optgroup>
            <optgroup label={locale === 'zh' ? '紧凑场景' : 'Compact sites'}>
              {SCENE_PAIRS.map(({compact:id}) => <option key={id} value={id}>{sceneLabel(id)}</option>)}
            </optgroup>
            <optgroup label={locale === 'zh' ? '开放世界' : 'Open worlds'}>
              {WORLD_IDS.map(id => <option key={id} value={id}>{sceneLabel(id)}</option>)}
            </optgroup>
          </select>

          <CarrierSelector locale={locale} value={carrierType} onChange={onSelectCarrier} disabled={isRecordingDrive || recordingSaving} />

          {/* Camera mode quick bar */}
          <select className="compact-camera bg-slate-900 text-slate-100 rounded border border-slate-700 px-1 py-1"
            aria-label={locale === 'zh' ? '视角' : 'Camera'} value={layers.cameraMode}
            onChange={e=>{onUpdateLayers({ cameraMode:e.currentTarget.value as CameraMode });e.currentTarget.blur();}}>
            {CAMERA_BUTTONS.map(cam=><option key={cam.id} value={cam.id}>{locale==='zh'?cam.zh:cam.en}</option>)}
            <option value="god">{locale==='zh'?'全景':'Overview'}</option>
          </select>
          <div className="camera-strip hidden lg:flex items-center rounded border border-slate-700 bg-slate-900 p-0.5 text-[10px]">
            {CAMERA_BUTTONS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onUpdateLayers({ cameraMode: cam.id })}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  layers.cameraMode === cam.id
                    ? 'bg-cyan-600/90 text-white font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {locale === 'zh' ? cam.zh : cam.en}
              </button>
            ))}
          </div>
        </div>

        {/* Right Quick Action Strip */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onUpdateLayers({
                sceneMode: blindDriving ? 'solid' : 'hidden',
                showLiveScan: true,
                colorMode: 'doppler',
                pointSize: blindDriving ? 0.28 : 0.42,
              })
            }
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
              blindDriving
                ? 'border-cyan-400 bg-cyan-950/90 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
            title={locale === 'zh' ? '隐藏3D网格，仅靠实时4D多普勒点云驾驶' : 'Hide 3D world — drive purely by live 4D Doppler LiDAR'}
          >
            {blindDriving ? <EyeOff className="h-3.5 w-3.5 text-cyan-300" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{locale === 'zh' ? '盲驾' : 'Blind'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDualLidar}
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
              dualLidarOpen
                ? 'border-amber-400 bg-amber-950/90 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>{locale === 'zh' ? '双雷达' : 'Dual'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRouteOpen((v) => !v);
              setChallengesOpen(false);
              setShareOpen(false);
              setPerfOpen(false);
              setSaveOpen(false);
            }}
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-semibold transition-colors ${
              routeAutopilotActive
                ? 'border-cyan-400 bg-cyan-600 text-white'
                : routeOpen || routeWaypoints.length > 0
                ? 'border-cyan-400 bg-cyan-950/90 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-cyan-300 hover:border-cyan-400 hover:text-white'
            }`}
            title={locale === 'zh' ? '自定义路线点与物理自动驾驶巡航' : 'Set Custom Route Waypoints & Physics Auto-Drive'}
          >
            <Route className="h-3.5 w-3.5" />
            <span>
              {routeAutopilotActive
                ? locale === 'zh'
                  ? `巡航 (${routeActiveIdx + 1}/${routeWaypoints.length})`
                  : `Auto (${routeActiveIdx + 1}/${routeWaypoints.length})`
                : routeWaypoints.length > 0
                ? locale === 'zh'
                  ? `路线 (${routeWaypoints.length})`
                  : `Route (${routeWaypoints.length})`
                : locale === 'zh'
                ? '设路线'
                : 'Route'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setChallengesOpen((v) => !v);
              setRouteOpen(false);
              setShareOpen(false);
              setPerfOpen(false);
              setSaveOpen(false);
            }}
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
              challengesOpen || activeChallenge
                ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span>{locale === 'zh' ? '挑战' : 'Challenges'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleRecordDrive}
            disabled={recordingSaving}
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-semibold transition-colors ${
              isRecordingDrive
                ? 'border-rose-400 bg-rose-700 text-white'
                : 'border-slate-700 bg-slate-900 text-rose-300 hover:border-rose-400 hover:text-white'
            }`}
            title={
              locale === 'zh'
                ? '实时采集 4D FMCW 点云 + 多普勒 + IMU + 物理真值数据集'
                : 'Record live 4D FMCW point clouds + Doppler + IMU + Physics Ground Truth'
            }
          >
            {isRecordingDrive ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Circle className="h-3 w-3 fill-rose-500 text-rose-500" />
            )}
            <span>
              {isRecordingDrive
                ? locale === 'zh'
                  ? `停止 (${recordedDriveFramesCount})`
                  : `Stop (${recordedDriveFramesCount})`
                : locale === 'zh'
                ? '采集'
                : 'Rec'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSaveOpen((v) => !v);
              setRouteOpen(false);
              setChallengesOpen(false);
              setShareOpen(false);
              setPerfOpen(false);
            }}
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
              saveOpen
                ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-emerald-300 hover:border-emerald-400 hover:text-white'
            }`}
            title={locale === 'zh' ? '保存采集数据集、PCD/CSV点云、TUM轨迹与IMU' : 'Save recorded 4D dataset, PCD/CSV point cloud, TUM trajectory & IMU'}
          >
            <Save className="h-3.5 w-3.5" />
            <span>{locale === 'zh' ? '保存' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={onCycleTimeOfDay}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-300 hover:text-white"
            title={locale === 'zh' ? '切换白天/黄昏/夜间 HDRI 光照' : 'Cycle Day / Dusk / Night HDRI'}
          >
            <Sun className="h-3.5 w-3.5 text-amber-300" />
            <span>{todLabel[environment.timeOfDay]}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShareOpen((v) => !v);
              setRouteOpen(false);
              setChallengesOpen(false);
              setPerfOpen(false);
              setSaveOpen(false);
            }}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-300 hover:text-white"
          >
            <Share2 className="h-3.5 w-3.5 text-cyan-400" />
            <span>{locale === 'zh' ? '分享' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPerfOpen((v) => !v);
              setRouteOpen(false);
              setChallengesOpen(false);
              setShareOpen(false);
              setSaveOpen(false);
            }}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[10px] text-emerald-300 hover:border-emerald-500"
            title={locale === 'zh' ? '查看解耦性能监控与已加载 CC0 资产' : 'Inspect Decoupled Performance & Loaded CC0 Assets'}
          >
            <Activity className="h-3 w-3" />
            <span>
              {perfSnapshot.renderFps > 0
                ? `${perfSnapshot.renderFps >= 10 ? Math.round(perfSnapshot.renderFps) : perfSnapshot.renderFps.toFixed(1)} FPS`
                : 'PERF'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleLocale}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 hover:text-white"
          >
            <Globe className="h-3 w-3" />
            <span>{locale === 'zh' ? 'EN' : '中文'}</span>
          </button>
        </div>
      </div>

      {/* Top-Center Anchored Status Banners (pinned cleanly below top bar) */}
      <div className="pointer-events-none absolute top-12 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {/* Active Challenge Progress Banner */}
        {activeChallenge && activeDef && (
          <div className="pointer-events-auto w-[620px] max-w-[calc(100vw-24px)] rounded-lg border border-emerald-500/50 bg-[#08121B]/95 px-3.5 py-2 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-bold text-emerald-300">
                  {locale === 'zh' ? activeDef.titleZh : activeDef.titleEn}
                </span>
                <span className="text-[11px] text-slate-300">
                  {locale === 'zh' ? activeDef.objectiveZh : activeDef.objectiveEn}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartChallenge(activeChallenge.challengeId)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:text-white"
                >
                  {locale === 'zh' ? '重开' : 'Retry'}
                </button>
                <button
                  type="button"
                  onClick={onExitChallenge}
                  className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-slate-800">
              <div
                className={`h-full transition-all ${
                  activeChallenge.status === 'failed'
                    ? 'bg-rose-500'
                    : activeChallenge.status === 'completed'
                    ? 'bg-emerald-400'
                    : 'bg-cyan-400'
                }`}
                style={{ width: `${Math.max(2, Math.min(100, activeChallenge.completionPct))}%` }}
              />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-slate-300">
              <span>
                {locale === 'zh' ? '进度' : 'PROG'}{' '}
                <strong className="text-cyan-300">{activeChallenge.completionPct.toFixed(0)}%</strong>
              </span>
              <span>
                {locale === 'zh' ? '里程' : 'DIST'}{' '}
                <strong className="text-slate-100">{activeChallenge.distanceM.toFixed(1)} m</strong>
              </span>
              <span>
                {locale === 'zh' ? '覆盖' : 'COV'}{' '}
                <strong className="text-emerald-300">
                  {activeChallenge.explorationCoveragePct.toFixed(0)}% ({activeChallenge.scannedCells.size})
                </strong>
              </span>
              <span>
                {locale === 'zh' ? '碰撞' : 'HITS'}{' '}
                <strong className={activeChallenge.collisions > 0 ? 'text-rose-400' : 'text-emerald-300'}>
                  {activeChallenge.collisions}
                </strong>
              </span>
              {activeChallenge.ateRmseM !== null && (
                <span>
                  ATE <strong className="text-amber-300">{activeChallenge.ateRmseM.toFixed(2)} m</strong>
                </span>
              )}
              {activeDef.timeLimitSec !== null && (
                <span>
                  {locale === 'zh' ? '剩余' : 'TIME'}{' '}
                  <strong className="text-slate-100">
                    {Math.max(0, activeDef.timeLimitSec - activeChallenge.elapsedSec).toFixed(0)}s
                  </strong>
                </span>
              )}
            </div>

            {/* Sensor Challenge preset switcher */}
            {activeDef.sensorPresetsToCompare && (
              <div className="mt-2 flex items-center gap-1.5 border-t border-slate-800 pt-1.5 text-[10px]">
                <span className="text-slate-400">{locale === 'zh' ? '切换挑战雷达：' : 'Switch Sensor:'}</span>
                {activeDef.sensorPresetsToCompare.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onSelectChallengeSensorPreset(pid)}
                    className={`rounded border px-2 py-0.5 font-mono ${
                      activeChallenge.activeSensorPreset === pid
                        ? 'border-cyan-400 bg-cyan-950/90 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    {pid}
                  </button>
                ))}
              </div>
            )}

            {/* Challenge Complete / Failed Summary */}
            {activeChallenge.status !== 'active' && (
              <div
                className={`mt-2 flex items-center justify-between rounded border px-2.5 py-1.5 text-xs ${
                  activeChallenge.status === 'completed'
                    ? 'border-emerald-500/60 bg-emerald-950/80 text-emerald-200'
                    : 'border-rose-500/60 bg-rose-950/80 text-rose-200'
                }`}
              >
                <span>
                  {activeChallenge.status === 'completed'
                    ? locale === 'zh'
                      ? `挑战完成！里程 ${activeChallenge.distanceM.toFixed(1)} m · 建图网格 ${activeChallenge.scannedCells.size} · 碰撞 ${activeChallenge.collisions}`
                      : `Challenge Completed! Dist ${activeChallenge.distanceM.toFixed(1)} m · Cells ${activeChallenge.scannedCells.size} · Collisions ${activeChallenge.collisions}`
                    : activeChallenge.failureReason ?? (locale === 'zh' ? '挑战失败' : 'Challenge Failed')}
                </span>
                <button
                  type="button"
                  onClick={() => onStartChallenge(activeChallenge.challengeId)}
                  className="rounded bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  {locale === 'zh' ? '再试一次' : 'Run Again'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3D Route Click-to-Pick Active Hint Banner */}
        {routePickMode && (
          <div className="pointer-events-auto flex items-center gap-3 whitespace-nowrap rounded-lg border border-cyan-400/80 bg-[#081526]/96 px-3.5 py-1.5 text-xs text-cyan-100 shadow-2xl">
            <Crosshair className="h-4 w-4 text-cyan-300" />
            <span>
              {locale === 'zh'
                ? `3D 点选路线模式：点击三维路面添加路径点（已设 ${routeWaypoints.length} 个）`
                : `3D Route Pick Mode: Click anywhere on the 3D ground to drop waypoints (${routeWaypoints.length} set)`}
            </span>
            <button
              type="button"
              onClick={onUndoRouteWaypoint}
              disabled={routeWaypoints.length === 0}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:text-white disabled:opacity-40"
            >
              {locale === 'zh' ? '撤销' : 'Undo'}
            </button>
            <button
              type="button"
              onClick={onToggleRoutePickMode}
              className="rounded bg-cyan-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
            >
              {locale === 'zh' ? '完成点选' : 'Done'}
            </button>
          </div>
        )}

        {/* Active Autonomous Route Cruise Banner */}
        {routeAutopilotActive && !routePickMode && routeWaypoints.length > 0 && (
          <div className="pointer-events-auto flex max-w-[96vw] items-center gap-3 rounded-lg border border-cyan-400/70 bg-[#081423]/95 px-3.5 py-1.5 text-xs text-slate-100 shadow-2xl">
            <Navigation className="h-4 w-4 text-cyan-300" />
            <span className="font-mono text-[11px]">
              {locale === 'zh'
                ? `沿自定义路线自动驾驶中 · 目标 WP ${Math.min(routeActiveIdx + 1, routeWaypoints.length)}/${routeWaypoints.length} · 巡航 ${routeTargetSpeedMps} m/s · 按 WASD 可随时接管`
                : `Route Auto-Drive Active · Target WP ${Math.min(routeActiveIdx + 1, routeWaypoints.length)}/${routeWaypoints.length} · ${routeTargetSpeedMps} m/s · WASD overrides`}
            </span>
            <button
              type="button"
              onClick={onToggleRouteAutopilot}
              className="shrink-0 rounded bg-rose-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-500"
            >
              {locale === 'zh' ? '停止巡航' : 'Stop'}
            </button>
          </div>
        )}
      </div>

      {/* Custom Route Planner Popover */}
      {routeOpen && (
        <div className="pointer-events-auto absolute top-14 right-3 z-30 w-[390px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-64px)] overflow-y-auto rounded-lg border border-cyan-500/50 bg-[#080F1D]/96 p-3.5 text-slate-100 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <Route className="h-4 w-4 text-cyan-400" />
              <span className="text-xs font-bold">
                {locale === 'zh' ? '自定义路线规划与自动驾驶' : 'Custom Route Planner & Auto-Drive'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRouteOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Interactive 2D Click-to-Draw Route Canvas */}
          {(xl || hill) && <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-mono text-slate-300">
              {xl ? xl.width+' × '+xl.length+' m' : sceneLabel(scenePreset)}
            </span>
            <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5">
              {[false,true].map(follow=><button key={String(follow)} type="button"
                aria-pressed={followEgo === follow}
                onClick={()=>setFollowEgo(follow)}
                className="rounded px-2 py-0.5 text-slate-300 hover:text-white aria-pressed:bg-cyan-800 aria-pressed:text-white">
                {follow ? locale === 'zh' ? '跟随' : 'Follow' : locale === 'zh' ? '全场' : 'Full site'}
              </button>)}
            </div>
          </div>}
          <div className="relative overflow-hidden rounded border border-slate-700 bg-[#060C17]">
            <canvas
              ref={routeMapCanvasRef}
              width={360}
              height={200}
              onClick={handleRouteCanvasClick}
              className="h-[200px] w-full cursor-crosshair block"
            />
          </div>
          <div className="mt-1 text-[10px] text-cyan-200">
            {overview
              ? locale === 'zh' ? '点击添加航点，靠近蓝线自动吸附。切换到跟随可精细选点。' : 'Click near a blue line to snap. Use Follow for fine placement.'
              : locale === 'zh' ? '点击地图添加路径点' : 'Click the map to add waypoints'}
          </div>

          {/* Live Route Stats */}
          <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '路径点' : 'WAYPOINTS'}</div>
              <div className="font-bold text-cyan-300">{routeWaypoints.length}</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '总长度' : 'LENGTH'}</div>
              <div className="font-bold text-slate-100">{routeLengthM.toFixed(0)} m</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '当前状态' : 'STATUS'}</div>
              <div className={`font-bold ${routeAutopilotActive ? 'text-emerald-300' : routeCompleted ? 'text-amber-300' : 'text-slate-300'}`}>
                {routeAutopilotActive
                  ? `WP ${Math.min(routeActiveIdx + 1, Math.max(1, routeWaypoints.length))}/${routeWaypoints.length}`
                  : routeCompleted && routeWaypoints.length > 0
                  ? locale === 'zh'
                    ? '已到达'
                    : 'Arrived'
                  : locale === 'zh'
                  ? '待命'
                  : 'Ready'}
              </div>
            </div>
          </div>

          {/* 3D Pick + Edit Action Row */}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onToggleRoutePickMode();
                if (!routePickMode) setRouteOpen(false);
              }}
              className={`flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                routePickMode
                  ? 'border-cyan-400 bg-cyan-600 text-white'
                  : 'border-cyan-500/60 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{routePickMode ? (locale === 'zh' ? '退出 3D 点选' : 'Exit 3D Pick') : locale === 'zh' ? '在 3D 画面点选' : 'Pick in 3D View'}</span>
            </button>

            <button
              type="button"
              onClick={onUndoRouteWaypoint}
              disabled={routeWaypoints.length === 0}
              className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-500 disabled:opacity-40"
              title={locale === 'zh' ? '撤销上一个点' : 'Undo last waypoint'}
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '撤销' : 'Undo'}</span>
            </button>

            <button
              type="button"
              onClick={onClearRoute}
              disabled={routeWaypoints.length === 0}
              className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-rose-300 hover:border-rose-500 disabled:opacity-40"
              title={locale === 'zh' ? '清空全部路径点' : 'Clear all waypoints'}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '清空' : 'Clear'}</span>
            </button>
          </div>

          {/* 1-Click Route Templates */}
          <div className="mt-2">
            <div className="mb-1 text-[10px] text-slate-400">
              {locale === 'zh' ? '一键预设路线：' : 'Quick Route Presets:'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {routeTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyRouteTemplate(tpl.waypoints, tpl.closedLoop)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-400 hover:text-cyan-200"
                >
                  {locale === 'zh' ? tpl.labelZh : tpl.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Speed, Loop & Altitude Controls */}
          <div className="mt-2.5 flex flex-col gap-2 rounded border border-slate-800 bg-slate-900/80 p-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={routeClosedLoop}
                  onChange={(e) => onSetRouteClosedLoop(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>{locale === 'zh' ? '闭环循环巡航' : 'Closed Loop Cruise'}</span>
              </label>
              <span className="font-mono text-[10px] text-cyan-300">
                {locale === 'zh' ? '目标速度' : 'Speed'}: {routeTargetSpeedMps} m/s ({Math.round(routeTargetSpeedMps * 3.6)} km/h)
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={carrierType === 'vehicle' || carrierType === 'uav' ? 24 : CARRIER_PRESETS[carrierType].defaultSpeed}
              step={0.1}
              value={routeTargetSpeedMps}
              onChange={(e) => onSetRouteTargetSpeed(Number(e.target.value))}
              className="h-1.5 w-full accent-cyan-500"
            />
            {carrierType === 'uav' && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                <span className="text-slate-400">{hill ? (locale === 'zh' ? '自选点离地高度' : 'Picked point AGL') :
                  locale === 'zh' ? '无人机航点高度' : 'UAV Waypoint Alt'}: {routeDefaultAltM} m</span>
                <input
                  type="range"
                  min={covered || hill ? 0.8 : 6}
                  max={lowCeiling ? 2.2 : covered ? 5 : 40}
                  step={covered || hill ? 0.1 : 2}
                  value={routeDefaultAltM}
                  onChange={(e) => onSetRouteDefaultAlt(Number(e.target.value))}
                  className="h-1.5 w-28 accent-cyan-500"
                />
              </div>
            )}
          </div>

          {/* Primary Auto-Drive CTA */}
          <button
            type="button"
            disabled={routeWaypoints.length === 0}
            onClick={() => {
              onToggleRouteAutopilot();
              if (!routeAutopilotActive) setRouteOpen(false);
            }}
            className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
              routeAutopilotActive
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-cyan-600 text-white hover:bg-cyan-500'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>
              {routeAutopilotActive
                ? locale === 'zh'
                  ? '停止沿路线自动驾驶'
                  : 'Stop Route Auto-Drive'
                : locale === 'zh'
                ? '开始沿路线物理自动驾驶 (Rapier3D)'
                : 'Start Physics Auto-Drive Along Route'}
            </span>
          </button>

          <p className="mt-1.5 text-[10px] text-slate-400">
            {locale === 'zh'
              ? '提示：自动驾驶通过真实物理油门/转向驱动，可同时点击“采集”录制完整 4D 激光雷达数据集。'
              : 'Tip: Auto-Drive controls real Rapier3D throttle & steering — combine with "Rec" to record a clean 4D dataset.'}
          </p>
        </div>
      )}

      {/* Challenges Selector Drawer */}
      {challengesOpen && (
        <div className="pointer-events-auto absolute top-14 left-3 z-30 w-[440px] max-w-[calc(100vw-24px)] rounded-lg border border-slate-700 bg-[#080F1D]/96 p-3.5 text-slate-100 shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-bold">
                {locale === 'zh' ? '6 大交互式四维激光雷达挑战' : '6 Interactive 4D LiDAR Challenges'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChallengesOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid max-h-[65vh] grid-cols-1 gap-2 overflow-y-auto pr-1">
            {CHALLENGE_LIST.map((ch) => (
              <div
                key={ch.id}
                className="rounded border border-slate-800 bg-[#0D1628] p-2.5 hover:border-cyan-500/60 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-xs text-slate-100">
                    {locale === 'zh' ? ch.titleZh : ch.titleEn}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onStartChallenge(ch.id);
                      setChallengesOpen(false);
                    }}
                    className="rounded bg-cyan-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
                  >
                    {locale === 'zh' ? '开始挑战' : 'Start'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  {locale === 'zh' ? ch.subtitleZh : ch.subtitleEn}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[9px] text-slate-400">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-cyan-300">{ch.scenePreset}</span>
                  <span className="rounded bg-slate-900 px-1.5 py-0.5">{ch.carrierType.toUpperCase()}</span>
                  {ch.recommendedSceneMode === 'hidden' && (
                    <span className="rounded bg-cyan-950 px-1.5 py-0.5 text-cyan-300">PURE POINT CLOUD</span>
                  )}
                  {ch.timeLimitSec && (
                    <span className="rounded bg-slate-900 px-1.5 py-0.5">{ch.timeLimitSec}s LIMIT</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Data Collection & Direct Save Popover */}
      {saveOpen && (
        <div className="pointer-events-auto absolute top-14 right-3 z-30 w-[370px] max-w-[calc(100vw-24px)] rounded-lg border border-emerald-500/50 bg-[#080F1D]/96 p-3.5 text-slate-100 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <Save className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-bold">
                {locale === 'zh' ? '数据采集与本地保存' : 'Data Collection & Local Save'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mb-2.5 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '可导出帧' : 'EXPORT FRAMES'}</div>
              <div className="font-bold text-cyan-300">{sessionFramesCount}</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '当前点云' : 'SCAN PTS'}</div>
              <div className="font-bold text-slate-100">{latestScan.length}</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">{locale === 'zh' ? '建图点数' : 'MAP PTS'}</div>
              <div className="font-bold text-emerald-300">{mapPointCount}</div>
            </div>
          </div>

          {storageNotice && <p className="mb-2 text-[11px] leading-relaxed text-slate-300">{storageNotice}</p>}
          {exportError && <p role="alert" className="mb-2 text-[11px] text-rose-300">{exportError}</p>}
          {savedNotice && (
            <div className="mb-2 flex items-center gap-1.5 rounded border border-emerald-500/50 bg-emerald-950/80 px-2 py-1 text-[11px] text-emerald-200">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={onToggleRecordDrive}
              disabled={recordingSaving}
              className={`flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                isRecordingDrive
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'border border-rose-500/60 bg-rose-950/70 text-rose-200 hover:bg-rose-900'
              }`}
            >
              {isRecordingDrive ? <Square className="h-3.5 w-3.5 fill-current" /> : <Circle className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />}
              <span>
                {isRecordingDrive
                  ? locale === 'zh'
                    ? `停止采集并归档 (${recordedDriveFramesCount} 帧)`
                    : `Stop Recording & Lock (${recordedDriveFramesCount} frames)`
                  : locale === 'zh'
                  ? '开始实时采集驾驶数据集 (4D点云+IMU+真值)'
                  : 'Start Live Drive Recording (4D LiDAR + IMU + GT)'}
              </span>
            </button>

            <button
              type="button"
              disabled={exportBusy || sessionFramesCount === 0}
              onClick={async () => {
                setExportBusy(true);
                setExportError(null);
                try {
                  await onExportRecordedDataset();
                  notifySaved(locale === 'zh' ? '已发起下载，请在浏览器下载列表查看文件。' : 'Download started. Check your browser downloads.');
                } catch (err) {
                  setExportError(err instanceof Error ? err.message : String(err));
                } finally { setExportBusy(false); }
              }}
              className="flex items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {exportBusy ? (locale === 'zh' ? '正在校验并准备下载…' : 'Verifying and preparing download…') : locale === 'zh'
                  ? `保存完整 4D 序列数据集 (.fmcw4d.json · ${sessionFramesCount}帧)`
                  : `Save Full 4D Sequence (.fmcw4d.json · ${sessionFramesCount}f)`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onExportScanPcd();
                  notifySaved(locale === 'zh' ? '已保存当前扫描 (.pcd)' : 'Saved Live Scan (.pcd)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <Download className="h-3 w-3 text-cyan-400" />
                <span>{locale === 'zh' ? '当前点云 .PCD' : 'Scan .PCD'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportScanCsv();
                  notifySaved(locale === 'zh' ? '已保存当前点云 (.csv)' : 'Saved Live Scan (.csv)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <FileSpreadsheet className="h-3 w-3 text-cyan-400" />
                <span>{locale === 'zh' ? '当前点云 .CSV' : 'Scan .CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportMapPcd();
                  notifySaved(locale === 'zh' ? '已保存累积建图 (.pcd)' : 'Saved 3D Map (.pcd)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-emerald-500"
              >
                <Download className="h-3 w-3 text-emerald-400" />
                <span>{locale === 'zh' ? '累积建图 .PCD' : '3D Map .PCD'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportTrajectoryTum();
                  notifySaved(locale === 'zh' ? '已保存 GT+SLAM 轨迹 (.tum)' : 'Saved Trajectory (.tum)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-amber-500"
              >
                <Download className="h-3 w-3 text-amber-400" />
                <span>{locale === 'zh' ? '轨迹 GT/SLAM .TUM' : 'Trajectory .TUM'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportImuCsv();
                  notifySaved(locale === 'zh' ? '已保存 IMU 惯导流 (.csv)' : 'Saved IMU Stream (.csv)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <Download className="h-3 w-3 text-purple-400" />
                <span>{locale === 'zh' ? 'IMU 惯导 .CSV' : 'IMU Stream .CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportProjectJson();
                  notifySaved(locale === 'zh' ? '已保存工程快照 (.fmcwproj.json)' : 'Saved Project (.fmcwproj.json)');
                }}
                className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <Download className="h-3 w-3 text-slate-300" />
                <span>{locale === 'zh' ? '工程快照 .JSON' : 'Project .JSON'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSaveOpen(false);
                onOpenDatasetCenter();
              }}
              className="mt-1 flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-cyan-300 hover:border-cyan-500 hover:text-white"
            >
              <Database className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '打开科研数据集中心管理已录数据' : 'Open Research Dataset Center'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Share & Project Config Popover */}
      {shareOpen && (
        <div className="pointer-events-auto absolute top-14 right-3 z-30 w-[340px] rounded-lg border border-slate-700 bg-[#080F1D]/96 p-3.5 text-slate-100 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-bold">
              {locale === 'zh' ? '场景与雷达配置分享' : 'Share Simulation Project'}
            </span>
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2.5 text-[11px] text-slate-400">
            {locale === 'zh'
              ? '生成包含当前场景、扫描模式、传感器参数与光照的直达链接，或导入/导出 .fmcwproj.json 工程文件。'
              : 'Copy a direct URL reproducing this scene, scan mechanism, sensor config & lighting, or export/import a .fmcwproj.json snapshot.'}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleCopyShare}
              className="flex items-center justify-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              {copiedShare ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>
                {copiedShare
                  ? locale === 'zh'
                    ? '分享链接已复制！'
                    : 'Shareable Link Copied!'
                  : locale === 'zh'
                  ? '复制可复现分享链接 (#share=...)'
                  : 'Copy Reproducible Share URL'}
              </span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportProjectJson}
                className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <Download className="h-3.5 w-3.5 text-cyan-400" />
                <span>{locale === 'zh' ? '导出工程 JSON' : 'Export JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                <span>{locale === 'zh' ? '导入工程 JSON' : 'Import JSON'}</span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.fmcwproj.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportProjectJson(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Decoupled Performance & CC0 Assets Inspector Popover */}
      {perfOpen && (
        <div className="pointer-events-auto absolute top-14 right-3 z-30 w-[340px] rounded-lg border border-slate-700 bg-[#080F1D]/96 p-3.5 text-slate-100 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-bold">
              {locale === 'zh' ? '实时性能与真实资产状态' : 'Decoupled Runtime & CC0 Assets'}
            </span>
            <button type="button" onClick={() => setPerfOpen(false)} className="text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">RENDER FPS</div>
              <div className="text-emerald-300 font-bold">{perfSnapshot.renderFps.toFixed(1)} FPS</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">PHYSICS (CCD)</div>
              <div className="text-cyan-300 font-bold">{perfSnapshot.physicsHz} Hz</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">LIDAR SCAN</div>
              <div className="text-slate-100">{perfSnapshot.lidarHz} Hz ({perfSnapshot.lidarComputeMs.toFixed(1)} ms)</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">SLAM SOLVER</div>
              <div className="text-slate-100">{perfSnapshot.slamHz} Hz ({perfSnapshot.slamComputeMs.toFixed(1)} ms)</div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">WORKER / BVH</div>
              <div className="text-cyan-300">
                {perfSnapshot.workerActive ? 'Worker ON' : 'Sync'} · {perfSnapshot.bvhCachedMeshes} BVH
              </div>
            </div>
            <div className="rounded bg-slate-900 p-1.5">
              <div className="text-slate-500">WEBGPU COMPUTE</div>
              <div className={perfSnapshot.webGpu.available ? 'text-emerald-300' : 'text-amber-300'}>
                {perfSnapshot.webGpu.available ? 'Ready (Reserved)' : 'Fallback BVH'}
              </div>
            </div>
          </div>
          <div className="mt-2 rounded border border-slate-800 bg-slate-900/80 p-2 font-mono text-[10px] text-slate-300">
            <div className="text-slate-400 mb-1">CC0 Poly Haven Assets Loaded:</div>
            <div>
              HDRI: <strong className="text-cyan-300">{assetStats.hdriLoaded}</strong> · PBR Maps:{' '}
              <strong className="text-cyan-300">{assetStats.texturesLoaded}</strong> · glTF Models:{' '}
              <strong className="text-cyan-300">{assetStats.modelsLoaded}</strong>
            </div>
            {perfSnapshot.jsHeapUsedMb !== null && (
              <div className="mt-0.5 text-slate-400">
                JS Heap: <span className="text-slate-200">{perfSnapshot.jsHeapUsedMb.toFixed(1)} MB</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Driving HUD Anchors */}
      <div className={'pointer-events-none flex items-end justify-between gap-3 p-3' + (hill ? ' hill-hud' : '')}>
        {/* Bottom-Left: Speedometer + Doppler Spectrum + Collision Alert + Scan Toggles */}
        <div className="pointer-events-auto flex flex-col gap-2">
          {/* Collision Warning Banner */}
          {(collisionAlert || collisionCount > 0) && (
            <div
              className={`flex items-center gap-2 rounded border px-2.5 py-1 font-mono text-[11px] ${
                collisionAlert
                  ? 'border-rose-400 bg-rose-950/95 text-rose-100'
                  : 'border-slate-700 bg-[#0A111E]/92 text-slate-300'
              }`}
            >
              <AlertTriangle className={`h-3.5 w-3.5 ${collisionAlert ? 'text-rose-400' : 'text-amber-400'}`} />
              <span>
                {collisionAlert
                  ? locale === 'zh'
                    ? `碰撞响应！冲量 ${lastCollisionImpulseNs.toFixed(0)} N·s`
                    : `COLLISION! Impulse ${lastCollisionImpulseNs.toFixed(0)} N·s`
                  : locale === 'zh'
                  ? `累计碰撞: ${collisionCount} 次 (CCD 防穿模开启)`
                  : `Collisions: ${collisionCount} (CCD Anti-Tunneling ON)`}
              </span>
            </div>
          )}

          {/* Speedometer + Live 24-Bin Doppler Spectrum Card */}
          <div className="flex items-end gap-3 rounded-lg border border-slate-700/90 bg-[#080E1A]/94 px-3.5 py-2.5 text-slate-100 shadow-xl">
            <div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                {carrierType === 'uav' ? '6-DOF UAV SPEED' : 'GROUND SPEED'}
              </div>
              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-3xl font-bold leading-none text-cyan-300">{speedKmh.toFixed(0)}</span>
                <span className="text-xs text-slate-400">km/h</span>
              </div>
              <div className="mt-1 flex items-center gap-2 font-mono text-[10px] tabular-nums text-slate-400">
                <span>{speedMps.toFixed(1)} m/s</span>
                <span>·</span>
                <span>Z {egoTruth.pose.position.z.toFixed(1)}m</span>
                <span>·</span>
                <span className="text-cyan-300">{latestScan.length} pts</span>
              </div>
            </div>

            {/* Live 24-Bin Doppler Spectrum Histogram */}
            <div className="hud-spectrum border-l border-slate-800 pl-3">
              <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9px] text-slate-400">
                <span>DOPPLER SPECTRUM</span>
                <span className="text-cyan-300">±18 m/s</span>
              </div>
              <div className="flex h-10 w-32 items-end gap-[2px]">
                {perfSnapshot.dopplerSpectrumBins.map((count, idx) => {
                  const pct = Math.max(6, Math.round((count / maxBin) * 100));
                  const barColor = idx < 11 ? 'bg-cyan-400' : idx === 11 || idx === 12 ? 'bg-slate-300' : 'bg-rose-400';
                  return (
                    <div
                      key={idx}
                      className={`flex-1 rounded-t-[1px] ${barColor}`}
                      style={{ height: `${count === 0 ? 4 : pct}%`, opacity: count === 0 ? 0.2 : 0.92 }}
                    />
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[8px] text-slate-500">
                <span>-18</span>
                <span>0 m/s</span>
                <span>+18</span>
              </div>
            </div>
          </div>

          {/* Quick Play/Pause + Reset + Layer Toggles */}
          <div className="flex flex-wrap items-center gap-1 rounded border border-slate-800 bg-[#080E1A]/94 px-2 py-1 text-[10px]">
            <button
              type="button"
              onClick={onToggleSim}
              className="flex items-center gap-1 rounded bg-cyan-600 px-2 py-0.5 font-semibold text-white hover:bg-cyan-500"
            >
              {simRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{simRunning ? (locale === 'zh' ? '暂停' : 'Pause') : locale === 'zh' ? '运行' : 'Run'}</span>
            </button>
            <button
              type="button"
              onClick={onResetPose}
              className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300 hover:text-white"
              title="R"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{locale === 'zh' ? '重置' : 'Reset'}</span>
            </button>
            {[
              { key: 'showLiveScan' as const, zh: '点云', en: 'Scan' },
              { key: 'showAccumulatedMap' as const, zh: '建图', en: 'Map' },
              { key: 'showScanRays' as const, zh: '射线', en: 'Rays' },
              { key: 'showDopplerField' as const, zh: '多普勒', en: 'Doppler' },
              { key: 'showPhysicsColliders' as const, zh: '碰撞体', en: 'CCD' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onUpdateLayers({ [item.key]: !layers[item.key] })}
                className={`rounded border px-1.5 py-0.5 ${
                  layers[item.key]
                    ? 'border-cyan-500/70 bg-cyan-950/90 text-cyan-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {locale === 'zh' ? item.zh : item.en}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom-Center: Compact Driving Controls Legend */}
        <div className="hidden xl:flex items-center gap-2 rounded border border-slate-800/90 bg-[#080E1A]/90 px-3 py-1 font-mono text-[10px] text-slate-300">
          {carrierType === 'uav' ? (
            <span>WASD Move · Q/E Alt · ←/→ Yaw · Shift Boost · C Cam · R Reset</span>
          ) : (
            <span>WASD Drive · Space Brake · C Camera · Drag Free-Look · R Reset</span>
          )}
        </div>

        {/* Bottom-Right: Tactical 2D Radar Minimap */}
        <div className="hud-map pointer-events-auto rounded-lg border border-slate-700/90 bg-[#080E1A]/94 p-2 shadow-xl">
          <div className="mb-1 flex items-center justify-between font-mono text-[9px] text-slate-400">
            <span className="flex items-center gap-1 text-cyan-300">
              <Compass className="h-3 w-3" />
              {hill ? '+X ↑' : 'MINIMAP'}
            </span>
            {hill && !routePickMode && !routeWaypoints.length && (carrierType === 'vehicle' || carrierType === 'uav')
              ? <button type="button" className="flex items-center gap-1 rounded bg-emerald-300 px-2 py-1 font-sans text-[11px] font-semibold text-slate-950 hover:bg-emerald-200"
                onClick={e=>{
                  e.currentTarget.blur();
                  const loop = buildRouteTemplates(scenePreset, (egoTruth.carrierPose ?? egoTruth.pose).position, carrierType)[0];
                  onApplyRouteTemplate(loop.waypoints, loop.closedLoop);
                  onToggleRouteAutopilot();
                  setRouteOpen(false);
                }}>
                  <Navigation size={12}/>{locale === 'zh' ? '环线巡航' : 'Auto loop'}
                </button>
              : <span>
                {egoTruth.pose.position.x.toFixed(0)}, {egoTruth.pose.position.y.toFixed(0)}m
              </span>}
          </div>
          <canvas
            ref={minimapCanvasRef}
            width={hill ? 208 : 156}
            height={hill ? 116 : 156}
            className={(hill ? 'block w-full' : 'h-[156px] w-[156px]') + ' rounded border border-slate-800'}
          />
          {hill && <HillProfile key={scenePreset} hill={hill} position={(egoTruth.carrierPose ?? egoTruth.pose).position}
            locale={locale} locked={isRecordingDrive || recordingSaving} onJump={onHillJump}/>}
        </div>
      </div>
    </div>
  );
};
