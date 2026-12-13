import { isModeledSite } from '../core/modeledSites';
import React, { useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  Box,
  Compass,
  Copy,
  Download,
  FileUp,
  Globe2,
  Plus,
  Radio,
  Trash2,
  Upload,
} from 'lucide-react';
import { WORLD_BACKEND_CATALOG } from '../core/backends';
import { switchCarrier } from '../core/carriers';
import { parseTumTrajectory } from '../core/dataset';
import { MeshBvhRegistry } from '../core/meshBvh';
import { ASSET_LIBRARY_CATALOG } from '../core/pbrAssets';
import {
  CARRIER_PRESETS,
  createAssetLibraryObject,
  createBuildingObject,
  createDroneObject,
  createPedestrianObject,
  createPillarObject,
  createTreeObject,
  createVehicleObject,
  createWallObject,
  nextObjectId,
} from '../core/scenes';
import { WORLD_PRESET_META } from '../core/world';
import type {
  AssetPresetId,
  CarrierType,
  DopplerSignConvention,
  EgoMotionConfig,
  ExperimentMode,
  FmcwLidarConfig,
  ImuConfig,
  ScanPattern,
  SceneObject,
  ScenePresetId,
  TrajectoryMode,
  UavCollisionMode,
  WorldBackendId,
  WorldDimensionsConfig,
} from '../core/types';
import { t, type Locale } from '../i18n';

interface LeftConfigPanelProps {
  locale: Locale;
  experimentMode: ExperimentMode;
  onChangeExperimentMode: (mode: ExperimentMode) => void;
  scenePreset: ScenePresetId;
  onSelectScenePreset: (preset: ScenePresetId) => void;
  worldDims: WorldDimensionsConfig;
  onChangeWorldDims: (dims: WorldDimensionsConfig) => void;
  seed: number;
  onChangeSeed: (seed: number) => void;
  customObjects: SceneObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onAddObject: (obj: SceneObject) => void;
  onDeleteObject: (id: string) => void;
  onDuplicateObject: (id: string) => void;
  onRegisterImportedMesh: (assetId: string, mesh: THREE.Object3D, name: string) => void;
  egoConfig: EgoMotionConfig;
  onChangeEgoConfig: (cfg: EgoMotionConfig) => void;
  lidarConfig: FmcwLidarConfig;
  onChangeLidarConfig: (cfg: FmcwLidarConfig) => void;
  imuConfig: ImuConfig;
  onChangeImuConfig: (cfg: ImuConfig) => void;
  onSaveProject: () => void;
  onLoadProjectFile: (file: File) => void;
  onLog: (level: 'info' | 'warn' | 'error', msg: string) => void;
  worldBackendId: WorldBackendId;
  onChangeWorldBackendId: (id: WorldBackendId) => void;
  bridgeConnected: boolean;
  uavCollisionMode: UavCollisionMode;
  onChangeUavCollisionMode: (mode: UavCollisionMode) => void;
}

type LeftTab = 'world' | 'editor' | 'carrier' | 'sensors';

export const LeftConfigPanel: React.FC<LeftConfigPanelProps> = ({
  locale,
  experimentMode,
  onChangeExperimentMode,
  scenePreset,
  onSelectScenePreset,
  worldDims,
  onChangeWorldDims,
  seed,
  onChangeSeed,
  customObjects,
  selectedObjectId,
  onSelectObject,
  onAddObject,
  onDeleteObject,
  onDuplicateObject,
  onRegisterImportedMesh,
  egoConfig,
  onChangeEgoConfig,
  lidarConfig,
  onChangeLidarConfig,
  imuConfig,
  onChangeImuConfig,
  onSaveProject,
  onLoadProjectFile,
  onLog,
  worldBackendId,
  onChangeWorldBackendId,
  bridgeConnected,
  uavCollisionMode,
  onChangeUavCollisionMode,
}) => {
  const [tab, setTab] = useState<LeftTab>('world');
  const presetIds = Object.keys(WORLD_PRESET_META) as ScenePresetId[];
  const activeMeta = WORLD_PRESET_META[scenePreset];

  const handleImportModel = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const assetId = `mesh_${Date.now()}`;
    try {
      let loadedObj: THREE.Object3D;
      if (ext === 'gltf' || ext === 'glb') {
        const loader = new GLTFLoader();
        const buf = await file.arrayBuffer();
        const gltf = await loader.parseAsync(buf, '');
        loadedObj = gltf.scene;
      } else if (ext === 'obj') {
        const loader = new OBJLoader();
        loadedObj = loader.parse(await file.text());
      } else {
        onLog('warn', `不支持的模型格式 .${ext}，请导入 .glb / .gltf / .obj`);
        return;
      }
      // Extract synchronized triangle mesh for both Rapier3D Trimesh collisions AND three-mesh-bvh LiDAR raycasting!
      const box = new THREE.Box3().setFromObject(loadedObj);
      const size = new THREE.Vector3();
      box.getSize(size);
      const lx = Math.max(0.5, size.x || 4);
      const ly = Math.max(0.5, size.y || 4);
      const lz = Math.max(0.5, size.z || 3);

      const { triMesh } = MeshBvhRegistry.registerImportedObject3D(assetId, loadedObj, 0.78);
      const triCount = Math.floor(triMesh.indices.length / 3);

      onRegisterImportedMesh(assetId, loadedObj, file.name);
      const newObj: SceneObject = {
        id: nextObjectId('mesh'),
        name: file.name.replace(/\.[^.]+$/, ''),
        kind: 'custom_mesh',
        layer: 'imported',
        isDynamic: false,
        position: { x: 24, y: 8, z: 0 },
        rotationEuler: { x: 0, y: 0, z: 0 },
        dimensions: { x: lx, y: ly, z: lz },
        scale: { x: 1, y: 1, z: 1 },
        color: '#94A3B8',
        reflectivity: 0.78,
        motionPattern: 'static',
        velocity: { x: 0, y: 0, z: 0 },
        angularVelocity: { x: 0, y: 0, z: 0 },
        importedAssetId: assetId,
        triMeshData: triMesh,
        colliders: [
          {
            kind: 'obb',
            offset: { x: 0, y: 0, z: lz * 0.5 },
            size: { x: lx * 0.5, y: ly * 0.5, z: lz * 0.5 },
            reflectivity: 0.78,
          },
        ],
      };
      onAddObject(newObj);
      onSelectObject(newObj.id);
      onLog(
        'info',
        `已导入三维模型 ${file.name} (${lx.toFixed(1)}×${ly.toFixed(1)}×${lz.toFixed(1)}m，${triCount} 三角面)，已同步构建 three-mesh-bvh 雷达网格与 Rapier3D Trimesh 碰撞体`
      );
    } catch (err) {
      onLog('error', `3D 模型导入失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const handleImportTumTrajectory = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const poses = parseTumTrajectory(await file.text());
      if (poses.length < 2) throw new Error('TUM 轨迹至少需要 2 行有效位姿');
      onChangeEgoConfig({
        ...egoConfig,
        mode: 'imported_trajectory',
        importedTrajectory: poses,
      });
      onLog('info', `已导入 TUM 轨迹 ${file.name}（${poses.length} 个位姿点）并切换至外部轨迹模式`);
    } catch (err) {
      onLog('error', `TUM 导入失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const handleQuickAdd = (kind: string) => {
    const idx = customObjects.length;
    const x = 18 + (idx % 4) * 10;
    const y = ((idx % 2 === 0 ? 1 : -1) * (5 + (idx % 3) * 4));
    let obj: SceneObject;
    if (kind === 'building') {
      obj = createBuildingObject(nextObjectId('bldg'), `自定义建筑 ${idx + 1}`, { x, y, z: 0 }, { x: 14, y: 12, z: 18 }, 0);
    } else if (kind === 'wall') {
      obj = createWallObject(nextObjectId('wall'), `自定义墙体 ${idx + 1}`, { x, y, z: 0 }, { x: 16, y: 0.8, z: 4.5 }, 0);
    } else if (kind === 'pillar') {
      obj = createPillarObject(nextObjectId('pil'), `立柱 ${idx + 1}`, { x, y, z: 0 }, 0.65, 6.0);
    } else if (kind === 'vehicle') {
      obj = createVehicleObject(nextObjectId('veh'), `动态车辆 ${idx + 1}`, { x, y: -3.2, z: 0 }, 0, { x: 9.0, y: 0, z: 0 }, 'ping_pong', 50);
    } else if (kind === 'pedestrian') {
      obj = createPedestrianObject(nextObjectId('ped'), `行人 ${idx + 1}`, { x: 16, y: 4.5, z: 0 }, { x: 0, y: -1.4, z: 0 }, 'ping_pong', 10);
    } else if (kind === 'drone') {
      obj = createDroneObject(nextObjectId('uav'), `无人机 ${idx + 1}`, { x: 20, y: 0, z: 7.5 }, { x: 3.5, y: 0, z: 0 }, 'circular_orbit', 10);
    } else {
      obj = createTreeObject(nextObjectId('tree'), `树木 ${idx + 1}`, { x, y, z: 0 }, 0.35, 8.5, 3.0);
    }
    onAddObject(obj);
    onSelectObject(obj.id);
  };

  return (
    <aside className="flex h-full studio-left shrink-0 flex-col border-r border-slate-800 bg-[#0E131D] text-slate-200 select-none">
      {/* 4 Compact Tabs */}
      <div className="grid grid-cols-4 border-b border-slate-800 bg-[#0A0F18] text-[11px] font-medium">
        {[
          { id: 'world' as const, label: t(locale, 'tabWorld'), icon: Globe2 },
          { id: 'editor' as const, label: t(locale, 'tabEditor'), icon: Box },
          { id: 'carrier' as const, label: t(locale, 'tabCarrier'), icon: Compass },
          { id: 'sensors' as const, label: t(locale, 'tabSensors'), icon: Radio },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 border-b-2 py-2 transition-colors ${
                active
                  ? 'border-cyan-400 bg-[#0E131D] text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate px-0.5">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        {/* TAB 1: WORLD & EXPERIMENT MODE */}
        {tab === 'world' && (
          <>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t(locale, 'modeLabel')} (A–E)
              </label>
              <select
                value={experimentMode}
                onChange={(e) => onChangeExperimentMode(e.target.value as ExperimentMode)}
                className="w-full rounded border border-cyan-800/80 bg-slate-950 px-2 py-1.5 text-xs text-cyan-200"
              >
                <option value="synthetic_sim">{t(locale, 'modeE')}</option>
                <option value="real_replay">{t(locale, 'modeA')}</option>
                <option value="real_perturbation">{t(locale, 'modeB')}</option>
                <option value="reconstruct_rescan">{t(locale, 'modeC')}</option>
                <option value="mixed_reality">{t(locale, 'modeD')}</option>
              </select>
            </div>

            {/* World & Sensor Backend Architecture Selector (Local PBR+Rapier3D vs External CARLA/Isaac Sim) */}
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {locale === 'zh' ? '世界与传感器后端 (WorldBackend)' : 'World & Sensor Backend'}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${
                    worldBackendId === 'carla_bridge' || worldBackendId === 'isaac_sim_bridge'
                      ? bridgeConnected
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                        : 'bg-amber-950 text-amber-300 border border-amber-700'
                      : 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                  }`}
                >
                  {worldBackendId === 'carla_bridge' || worldBackendId === 'isaac_sim_bridge'
                    ? bridgeConnected
                      ? 'BRIDGE ONLINE'
                      : 'REQUIRES BRIDGE'
                    : 'LOCAL READY'}
                </span>
              </div>
              <select
                value={worldBackendId}
                onChange={(e) => onChangeWorldBackendId(e.target.value as WorldBackendId)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100"
              >
                {WORLD_BACKEND_CATALOG.map((b) => (
                  <option key={b.id} value={b.id}>
                    {locale === 'zh' ? b.nameZh : b.nameEn}
                  </option>
                ))}
              </select>
              {(worldBackendId === 'carla_bridge' || worldBackendId === 'isaac_sim_bridge') && !bridgeConnected && (
                <div className="rounded border border-amber-700/60 bg-amber-950/40 px-2 py-1 text-[10px] leading-snug text-amber-200">
                  {locale === 'zh'
                    ? '外部仿真桥接未连接（离线）：请在本地启动 bridge_server.py 并连接真实 CARLA / Isaac Sim，当前未伪造外部连接。'
                    : 'External simulator bridge disconnected. Start local bridge_server.py to stream real CARLA / Isaac Sim data.'}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {locale === 'zh' ? `三维场景（${presetIds.length} 个预设）` : `3D Worlds (${presetIds.length} Presets)`}
              </label>
              <div className="space-y-1.5">
                {presetIds.map((pid) => {
                  const m = WORLD_PRESET_META[pid];
                  const active = pid === scenePreset;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => onSelectScenePreset(pid)}
                      className={`w-full rounded border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-cyan-500 bg-cyan-950/35 text-slate-100'
                          : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[11px]">{locale === 'zh' ? m.nameZh : m.nameEn}</span>
                        <span className="font-mono text-[10px] text-cyan-400">
                          {m.defaultDims.widthM < 1000 ? `${m.defaultDims.widthM} × ${m.defaultDims.lengthM} m` : `${(m.defaultDims.widthM / 1000).toFixed(1)} km`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400 line-clamp-1">
                        {locale === 'zh' ? m.challengeTagZh : m.subtitleEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable World Metric Dimensions */}
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">{isModeledSite(scenePreset) ? (locale === 'zh' ? '内置网格尺寸与随机种子' : 'Mesh dimensions and random seed') : (locale === 'zh' ? '世界尺度与程序化生成参数' : 'Procedural world options')}</div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">宽度 X (m)</span>
                  <input
                    type="number"
                    min={200}
                    max={30000}
                    step={200}
                    disabled={isModeledSite(scenePreset)}
                    value={worldDims.widthM}
                    onChange={(e) => onChangeWorldDims({ ...worldDims, widthM: Math.max(200, Number(e.target.value)) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">长度 Y (m)</span>
                  <input
                    type="number"
                    min={200}
                    max={30000}
                    step={200}
                    disabled={isModeledSite(scenePreset)}
                    value={worldDims.lengthM}
                    onChange={(e) => onChangeWorldDims({ ...worldDims, lengthM: Math.max(200, Number(e.target.value)) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">地形起伏幅度 (m)</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    step={2}
                    disabled={isModeledSite(scenePreset)}
                    value={worldDims.terrainAmplitudeM}
                    onChange={(e) => onChangeWorldDims({ ...worldDims, terrainAmplitudeM: Math.max(0, Number(e.target.value)) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">随机种子 (Seed)</span>
                  <input
                    type="number"
                    value={seed}
                    onChange={(e) => onChangeSeed(Math.max(1, Math.round(Number(e.target.value))))}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
              </div>
              <div className="text-[10px] text-slate-500">
                {isModeledSite(scenePreset)
                  ? (locale === 'zh' ? '场景尺寸由模型决定，碰撞和测距共用三角网格。' : 'The scene mesh sets the scale for both collision and ranging.')
                  : (locale === 'zh' ? `当前分块边长 ${worldDims.chunkSizeM} m` : `Chunk size ${worldDims.chunkSizeM} m`)}
              </div>
            </div>

            {/* Project Snapshot Save/Load & Geo Data Interface Note */}
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onSaveProject}
                  className="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 py-1.5 text-[11px] hover:border-cyan-500"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                  保存项目快照
                </button>
                <label className="flex cursor-pointer items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 py-1.5 text-[11px] hover:border-cyan-500">
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  恢复项目快照
                  <input
                    type="file"
                    accept=".json,.fmcwproj.json"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onLoadProjectFile(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                {activeMeta.subtitleZh}。OpenStreetMap / OpenDRIVE / DEM 地理数据接口已按米制分块架构预留（尚未对接在线瓦片服务）。
              </p>
            </div>
          </>
        )}

        {/* TAB 2: SCENE EDITOR & 3D MODEL IMPORT */}
        {tab === 'editor' && (
          <>
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">添加场景实体 (物理几何体)</div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {[
                  { id: 'building', label: '+ 建筑' },
                  { id: 'wall', label: '+ 墙体' },
                  { id: 'pillar', label: '+ 立柱' },
                  { id: 'vehicle', label: '+ 动态车' },
                  { id: 'pedestrian', label: '+ 行人' },
                  { id: 'drone', label: '+ 无人机' },
                  { id: 'tree', label: '+ 树木' },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleQuickAdd(b.id)}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-center hover:border-cyan-500 hover:text-cyan-200"
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* High-Detail PBR Built-in Asset Library */}
            <div className="space-y-1.5 rounded border border-slate-800 bg-slate-950/60 p-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-cyan-300">
                  {locale === 'zh' ? '高精度 PBR 资产库 (含可通行桥/隧道)' : 'High-Detail PBR Asset Library'}
                </span>
                <span className="font-mono text-[9px] text-slate-500">MeshBVH+Rapier</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                {ASSET_LIBRARY_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const idx = customObjects.length;
                      const pos = {
                        x: 28 + (idx % 3) * 26,
                        y: item.id === 'overpass_bridge' || item.id === 'hollow_tunnel' ? 0 : (idx % 2 === 0 ? 1 : -1) * 14,
                        z: 0,
                      };
                      const obj = createAssetLibraryObject(item.id as AssetPresetId, pos);
                      onAddObject(obj);
                      onSelectObject(obj.id);
                      onLog('info', `已从资产库放置 [${item.nameZh}]（渲染网格=物理碰撞体=雷达BVH）`);
                    }}
                    className="rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-1 text-left text-slate-200 hover:border-cyan-500 hover:text-cyan-200 truncate"
                    title={`${item.nameZh} · ${item.licenseNote}`}
                  >
                    + {locale === 'zh' ? item.nameZh.split(' ')[0] : item.nameEn.split(' ')[0]}
                  </button>
                ))}
              </div>
              <div className="text-[9px] text-slate-500">
                支持直接导入 Poly Haven / ambientCG CC0 授权的 GLB/GLTF/OBJ 模型与 PBR 资产。
              </div>
            </div>

            {/* GLTF / GLB / OBJ Importer */}
            <div className="rounded border border-slate-800 bg-slate-950/70 p-2.5">
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-cyan-800 bg-cyan-950/40 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50">
                <FileUp className="h-3.5 w-3.5" />
                <span>导入外部 3D 模型 (.glb / .gltf / .obj)</span>
                <input type="file" accept=".glb,.gltf,.obj" onChange={handleImportModel} className="hidden" />
              </label>
              <p className="mt-1.5 text-[10px] text-slate-500">
                导入后自动提取真实三角网格，同步构建 three-mesh-bvh 激光求交加速结构与 Rapier3D Trimesh 刚体碰撞体。
              </p>
            </div>

            {/* Scene Tree */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                <span>自定义与动态对象树 ({customObjects.length})</span>
                <span className="text-[10px] text-slate-500">点击在右侧编辑</span>
              </div>
              <div className="max-h-[360px] space-y-1 overflow-y-auto pr-0.5">
                {customObjects.map((obj) => {
                  const sel = obj.id === selectedObjectId;
                  return (
                    <div
                      key={obj.id}
                      onClick={() => onSelectObject(obj.id)}
                      className={`flex cursor-pointer items-center justify-between rounded border px-2 py-1.5 text-[11px] ${
                        sel
                          ? 'border-cyan-500 bg-cyan-950/40 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{obj.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {obj.kind} · {obj.isDynamic ? 'DYNAMIC' : 'STATIC'} · ({obj.position.x.toFixed(0)}, {obj.position.y.toFixed(0)})
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateObject(obj.id);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                          title="复制"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteObject(obj.id);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-rose-950 hover:text-rose-400"
                          title="删除"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* TAB 3: 6-DOF CARRIER & TRAJECTORY */}
        {tab === 'carrier' && (
          <>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{locale === 'zh' ? '载体模型' : 'Carrier model'}</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(CARRIER_PRESETS) as CarrierType[]).map((ct) => {
                  const cp = CARRIER_PRESETS[ct];
                  const active = egoConfig.carrierType === ct;
                  return (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => onChangeEgoConfig(switchCarrier(egoConfig, ct, scenePreset))}
                      className={`rounded border px-2 py-1.5 text-left text-[11px] ${
                        active ? 'border-cyan-500 bg-cyan-950/40 text-cyan-200' : 'border-slate-800 bg-slate-900/60 text-slate-300'
                      }`}
                    >
                      {locale === 'zh' ? cp.nameZh : cp.nameEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">运动模式 (8 种科研轨迹)</span>
                <select
                  value={egoConfig.mode}
                  onChange={(e) =>
                    onChangeEgoConfig({
                      ...egoConfig,
                      mode: e.target.value as TrajectoryMode,
                      loopClosed: e.target.value === 'closed_loop' ? true : egoConfig.loopClosed,
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs"
                >
                  <option value="auto_path">自动路径规划 (Auto Path)</option>
                  <option value="closed_loop">闭环回环行驶 (Closed Loop)</option>
                  <option value="pure_rotation">原地纯旋转 (验证杆臂速度 ω×r)</option>
                  <option value="stop_and_go">周期启停 (Stop & Go)</option>
                  <option value="round_trip">往返折返 (Round Trip)</option>
                  <option value="manual_drive">键盘手动驾驶 (WASD / 方向键)</option>
                  <option value="custom_waypoints">自定义控制点轨迹</option>
                  <option value="imported_trajectory">外部导入 TUM 轨迹</option>
                </select>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">目标巡航速度</span>
                  <span className="font-mono text-cyan-300">{egoConfig.targetSpeed.toFixed(1)} m/s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={35}
                  step={0.5}
                  value={egoConfig.targetSpeed}
                  onChange={(e) => onChangeEgoConfig({ ...egoConfig, targetSpeed: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
                <span>启用 6-DOF 俯仰/横滚/起伏动力学</span>
                <input
                  type="checkbox"
                  checked={egoConfig.enable6DofPitchRoll}
                  onChange={(e) => onChangeEgoConfig({ ...egoConfig, enable6DofPitchRoll: e.target.checked })}
                />
              </label>

              <label className="block space-y-1 rounded border border-slate-800 bg-slate-950/60 p-2">
                <span className="text-[10px] font-semibold text-slate-400">
                  {locale === 'zh' ? '无人机 (UAV) 物理碰撞响应策略' : 'UAV Physics Collision Policy'}
                </span>
                <select
                  value={uavCollisionMode}
                  onChange={(e) => onChangeUavCollisionMode(e.target.value as UavCollisionMode)}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
                >
                  <option value="stop">受阻减速悬停 (Stop / Damp)</option>
                  <option value="bounce">弹性碰撞反弹 (Elastic Bounce)</option>
                  <option value="crash_fall">失控坠落 (Crash & Fall)</option>
                  <option value="abort_experiment">碰撞中止实验 (Abort Experiment)</option>
                </select>
              </label>
            </div>

            {/* Lever Arm & Mount Perturbation */}
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">传感器安装杆臂与振动 (v_L = v_B + ω×r)</div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                {(['x', 'y', 'z'] as const).map((axis) => (
                  <label key={axis} className="space-y-0.5">
                    <span className="text-[10px] text-slate-400">杆臂 {axis.toUpperCase()} (m)</span>
                    <input
                      type="number"
                      step={0.05}
                      value={egoConfig.mount.leverArm[axis]}
                      onChange={(e) =>
                        onChangeEgoConfig({
                          ...egoConfig,
                          mount: {
                            ...egoConfig.mount,
                            leverArm: { ...egoConfig.mount.leverArm, [axis]: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">振动幅值 (m)</span>
                  <input
                    type="number"
                    step={0.002}
                    min={0}
                    max={0.1}
                    value={egoConfig.mount.vibrationAmpM}
                    onChange={(e) =>
                      onChangeEgoConfig({
                        ...egoConfig,
                        mount: { ...egoConfig.mount, vibrationAmpM: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">安装角误差 Yaw (°)</span>
                  <input
                    type="number"
                    step={0.2}
                    value={egoConfig.mount.mountErrorDeg.z}
                    onChange={(e) =>
                      onChangeEgoConfig({
                        ...egoConfig,
                        mount: {
                          ...egoConfig.mount,
                          mountErrorDeg: { ...egoConfig.mount.mountErrorDeg, z: Number(e.target.value) },
                        },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
              </div>
            </div>

            {/* Import TUM Trajectory */}
            <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 py-2 text-[11px] hover:border-cyan-500">
              <Plus className="h-3.5 w-3.5 text-cyan-400" />
              <span>导入 TUM 轨迹文件作为载体真值轨迹 (.txt)</span>
              <input type="file" accept=".txt,.tum" onChange={handleImportTumTrajectory} className="hidden" />
            </label>
          </>
        )}

        {/* TAB 4: FMCW LIDAR & MULTI-IMU SENSORS */}
        {tab === 'sensors' && (
          <>
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">FMCW LiDAR 物理模型</div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">扫描模式</span>
                  <select
                    value={lidarConfig.scanPattern}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, scanPattern: e.target.value as ScanPattern })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  >
                    <option value="mechanical_360">360° 机械旋转</option>
                    <option value="solid_state_fov">固态前向 FOV</option>
                    <option value="oscillating_non_repetitive">非重复花瓣扫描</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">Doppler 符号约定</span>
                  <select
                    value={lidarConfig.dopplerSignConvention}
                    onChange={(e) =>
                      onChangeLidarConfig({ ...lidarConfig, dopplerSignConvention: e.target.value as DopplerSignConvention })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  >
                    <option value="approaching_negative">接近为负 (标准)</option>
                    <option value="approaching_positive">接近为正 (反向)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">线数 Rings</span>
                  <input
                    type="number"
                    min={4}
                    max={64}
                    value={lidarConfig.rings}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, rings: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">水平采样数</span>
                  <input
                    type="number"
                    min={36}
                    max={240}
                    step={12}
                    value={lidarConfig.azimuthSamples}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, azimuthSamples: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">最大量程 (m)</span>
                  <input
                    type="number"
                    min={20}
                    max={300}
                    step={10}
                    value={lidarConfig.maxRange}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, maxRange: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">扫描频率 (Hz)</span>
                  <input
                    type="number"
                    min={5}
                    max={20}
                    value={lidarConfig.scanRateHz}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, scanRateHz: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">测距噪声 σ_r (m)</span>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    value={lidarConfig.rangeNoiseStd}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, rangeNoiseStd: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">测速噪声 σ_v (m/s)</span>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    value={lidarConfig.dopplerNoiseStd}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, dopplerNoiseStd: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">Doppler 零偏 (m/s)</span>
                  <input
                    type="number"
                    step={0.05}
                    value={lidarConfig.dopplerBiasMps}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, dopplerBiasMps: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">速度模糊上限 (0=关)</span>
                  <input
                    type="number"
                    step={2}
                    min={0}
                    value={lidarConfig.maxUnambiguousVelMps}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, maxUnambiguousVelMps: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">异常值比例</span>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    max={0.5}
                    value={lidarConfig.outlierRate}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, outlierRate: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">缺失率 Dropout</span>
                  <input
                    type="number"
                    step={0.02}
                    min={0}
                    max={0.8}
                    value={lidarConfig.dropoutRate}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, dropoutRate: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
              </div>

              <div className="space-y-1 pt-1 text-[11px]">
                <label className="flex items-center justify-between">
                  <span>运动畸变 + 逐点 ns 时间戳</span>
                  <input
                    type="checkbox"
                    checked={lidarConfig.enableMotionDistortion}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, enableMotionDistortion: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>启用辅助普通 ToF LiDAR (无 Doppler)</span>
                  <input
                    type="checkbox"
                    checked={lidarConfig.enableSecondaryTofLidar}
                    onChange={(e) => onChangeLidarConfig({ ...lidarConfig, enableSecondaryTofLidar: e.target.checked })}
                  />
                </label>
              </div>
            </div>

            {/* Dual IMU */}
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">多 IMU 惯导仿真</span>
                <input
                  type="checkbox"
                  checked={imuConfig.enabled}
                  onChange={(e) => onChangeImuConfig({ ...imuConfig, enabled: e.target.checked })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">频率 (Hz)</span>
                  <input
                    type="number"
                    min={50}
                    max={500}
                    step={50}
                    value={imuConfig.rateHz}
                    onChange={(e) => onChangeImuConfig({ ...imuConfig, rateHz: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">同步偏移 Δt (s)</span>
                  <input
                    type="number"
                    step={0.002}
                    value={imuConfig.timeOffsetSec}
                    onChange={(e) => onChangeImuConfig({ ...imuConfig, timeOffsetSec: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">陀螺噪声 (rad/s)</span>
                  <input
                    type="number"
                    step={0.001}
                    value={imuConfig.gyroNoiseStd}
                    onChange={(e) => onChangeImuConfig({ ...imuConfig, gyroNoiseStd: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">尺度误差 (ppm)</span>
                  <input
                    type="number"
                    step={100}
                    value={imuConfig.accelScaleErrorPpm}
                    onChange={(e) => onChangeImuConfig({ ...imuConfig, accelScaleErrorPpm: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between text-[11px]">
                <span>启用双 IMU 冗余流 (imu_aux)</span>
                <input
                  type="checkbox"
                  checked={imuConfig.enableSecondaryImu}
                  onChange={(e) => onChangeImuConfig({ ...imuConfig, enableSecondaryImu: e.target.checked })}
                />
              </label>
            </div>

            <div className="rounded border border-slate-800/80 bg-slate-950/40 p-2 text-[10px] leading-relaxed text-slate-500">
              <strong className="text-slate-400">扩展预留说明：</strong>当前运行观测级物理 FMCW 模型；信号级外差拍频/Chirp 调制及 GNSS/相机/轮速计仿真接口已在 Schema 中预留（未启用伪造输出）。
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
