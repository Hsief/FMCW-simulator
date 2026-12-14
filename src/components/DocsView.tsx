/**
 * In-App Documentation, Quick-Start Guide & Honest Feature Status Matrix for FMCW-Sim.
 * Clearly distinguishes Implemented, Experimental, and Planned capabilities.
 */

import React from 'react';
import { BookOpen, Car, ExternalLink, Radar, ShieldCheck } from 'lucide-react';
import type { Locale } from '../i18n';

interface DocsViewProps {
  locale: Locale;
  onStartDrivingQuick: () => void;
  onOpenSensorDesigner: () => void;
}

interface StatusRow {
  moduleEn: string;
  moduleZh: string;
  status: 'Implemented' | 'Experimental' | 'Planned';
  notesEn: string;
  notesZh: string;
}

const FEATURE_MATRIX: StatusRow[] = [
  {
    moduleEn: 'Kilometer-Scale Procedural PBR 3D Worlds (9 Presets)',
    moduleZh: '公里级程序化 PBR 三维世界（9 类场景）',
    status: 'Implemented',
    notesEn: 'Chunk streaming, passable overpass bridge, hollow tunnel, enterable parking pavilion, day/dusk/night & weather, OSM GeoJSON importer.',
    notesZh: '空间分块流式加载、可上/下通行立交桥、中空隧道、可进入停车楼、日夜天气与 OSM GeoJSON 建筑导入。',
  },
  {
    moduleEn: 'Rapier3D 120Hz Rigid-Body Physics & CCD Collisions',
    moduleZh: 'Rapier3D 120Hz 刚体物理与 CCD 碰撞检测',
    status: 'Implemented',
    notesEn: 'Unified physics driving for vehicles & 6-DOF UAVs, dynamic traffic knockback, Gamepad API support, Drive-to-Dataset recording.',
    notesZh: '车辆与 6-DOF 无人机统一刚体动力学、动态交通碰撞响应、手柄支持与边开边录数据集。',
  },
  {
    moduleEn: 'Three-Mesh-BVH 4D FMCW & ToF LiDAR Raycasting',
    moduleZh: 'Three-Mesh-BVH 4D FMCW 与 ToF 物理射线扫描',
    status: 'Implemented',
    notesEn: 'Exact triangle-level intersection, radial Doppler velocity, 1550nm/905nm reflectivity table, motion distortion & multi-IMU.',
    notesZh: '精确三角面求交、物理径向多普勒速度、1550nm/905nm 反射率查表、运动畸变与多 IMU 仿真。',
  },
  {
    moduleEn: 'LiDAR Sensor Designer (11 Mechanisms · 14 Presets)',
    moduleZh: 'LiDAR 传感器设计器（11 种扫描机制 · 14 种预设）',
    status: 'Implemented',
    notesEn: 'Spinning, Raster, Bidirectional, MEMS Lissajous, Risley Prism, Galvo, Polygon, Conical Palmer, Flash Array, Adaptive ROI, Custom CSV.',
    notesZh: '覆盖机械旋转、光栅、MEMS、Risley、摆镜、多面镜、圆锥、面阵、ROI 与自定义 CSV，支持多帧覆盖率分析。',
  },
  {
    moduleEn: 'Signal-Level FMCW Chirp / Beat / FFT Inspector',
    moduleZh: '信号级 FMCW 调频拍频与 FFT 分析器',
    status: 'Implemented',
    notesEn: 'Single/selected-echo LFM up/down-chirp ADC & Radix-2 FFT baseband model (not full-scene coherent wave optics).',
    notesZh: '单/选定回波上/下调频 ADC 采样与基-2 FFT 解耦测距测速（明确非全场景相干光学传播）。',
  },
  {
    moduleEn: '7 Built-in SLAM & Odometry Baselines + ATE/RPE Eval',
    moduleZh: '7 类内置 SLAM/里程计基准算法与 ATE/RPE 评估',
    status: 'Implemented',
    notesEn: 'P2P-ICP, P2Pl-ICP, Doppler-Ego, Joint Geom+Doppler, Dynamic Reject, LiDAR-IMU Fusion, Submap Loop PGO (shared initial pose in batch tests).',
    notesZh: '批量对比为各求解器提供相同的初始真值位姿，此后只传入观测、时间和标定。可选起点或 SE(3) 对齐。',
  },
  {
    moduleEn: 'Local bridge for Python and C++ adapters',
    moduleZh: '本地桥接服务（Python / C++ 子进程）',
    status: 'Implemented',
    notesEn: 'Loopback-only (127.0.0.1), Bearer token auth, Origin allowlist, subprocess runner (shell=False), 40 bytes per point in binary mode.',
    notesZh: '仅监听 127.0.0.1、Bearer 令牌认证、Origin 白名单校验、以子进程执行已注册的适配器，二进制模式每点 40 字节。',
  },
  {
    moduleEn: 'Real Dataset Modes A–D & Surfel Reconstruction',
    moduleZh: '真实数据回放/扰动/重建重扫描与虚实融合 (模式 A–D)',
    status: 'Experimental',
    notesEn: 'PCD/PLY/CSV/BIN/TUM parsing, Mode C surfel meshing & Mode D mixed-reality occlusion; ROS 2 bag import is not implemented.',
    notesZh: '支持 PCD/PLY/CSV/BIN/TUM 导入、面元重建与虚实遮挡；ROS 2 Bag 读取仍在开发中。',
  },
  {
    moduleEn: 'CARLA / NVIDIA Isaac Sim External World Bridges',
    moduleZh: 'CARLA / NVIDIA Isaac Sim 外部世界后端桥接',
    status: 'Planned',
    notesEn: 'Architecture interface defined in src/core/backends.ts; requires user-installed external simulator daemon.',
    notesZh: '后端接口契约已定义于 src/core/backends.ts，需配合外部仿真器守护进程接入。',
  },
];

export const DocsView: React.FC<DocsViewProps> = ({
  locale,
  onStartDrivingQuick,
  onOpenSensorDesigner,
}) => {
  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1280px] space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <BookOpen className="h-5 w-5 text-cyan-400" />
              {locale === 'zh' ? 'FMCW-Sim 开源文档与能力状态矩阵' : 'FMCW-Sim Documentation & Feature Status'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Drive Anywhere. Scan Everything. Build Your SLAM. —{' '}
              {locale === 'zh'
                ? '100% 本地/离线可运行，无需任何 API Key 或付费云服务。'
                : 'Runs 100% locally with zero API keys or paid cloud dependencies.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`${import.meta.env.BASE_URL}tutorial/${locale === 'en' ? 'en/' : ''}index.html`}
              className="flex items-center gap-1.5 rounded border border-cyan-400 bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '完整交互式教程' : 'Full interactive tutorial'}</span>
            </a>
            <button
              type="button"
              onClick={onStartDrivingQuick}
              className="flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Car className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '一键进入开放世界驾驶' : 'Launch Free Drive'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenSensorDesigner}
              className="flex items-center gap-1.5 rounded border border-cyan-600/80 bg-cyan-950/60 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60"
            >
              <Radar className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '打开传感器设计器' : 'Open Sensor Designer'}</span>
            </button>
          </div>
        </div>

        {/* Quick-Start 3-Step Workflow */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-1.5">
            <div className="text-xs font-semibold text-cyan-300">
              01. {locale === 'zh' ? '自由驾驶与无人机飞行' : 'Drive & Fly Immediately'}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              {locale === 'zh'
                ? '点击顶部【进入驾驶模式】，使用 W/A/S/D（或方向键、Xbox/PS 游戏手柄）驾驶车辆或按 Q/E 操控 6-DOF 无人机，穿越立交桥、中空隧道与可进入停车楼。'
                : 'Click Drive Mode and use W/A/S/D, Arrow keys, or a standard USB/Bluetooth Gamepad (Q/E for UAV altitude) to drive over bridges, through tunnels, and into the open-bay garage.'}
            </p>
          </div>
          <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-1.5">
            <div className="text-xs font-semibold text-cyan-300">
              02. {locale === 'zh' ? '定制 11 种 LiDAR 扫描模式' : 'Design Your LiDAR Sensor'}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              {locale === 'zh'
                ? '在【传感器设计器】中切换机械旋转、MEMS 李萨如、Risley 花瓣、自适应 ROI 或导入 CSV 轨迹，并在单回波基带 FFT 中验证上/下调频测速。'
                : 'Switch between spinning, MEMS Lissajous, Risley rosette, Adaptive ROI, or custom CSV schedules in Sensor Designer, and inspect up/down-chirp FFT spectra.'}
            </p>
          </div>
          <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-1.5">
            <div className="text-xs font-semibold text-cyan-300">
              03. {locale === 'zh' ? '评估内置与外部 SLAM 算法' : 'Benchmark Built-in & External SLAM'}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              {locale === 'zh'
                ? '在“实验评估”中对比内置算法。上游 DICP（Open3D 0.19）与 Dynamic-ICP 已通过 NDJSON 工作器接入；FMCW-LIO 提供固定版本的 ROS 离线回放流程。从“数据集”下载完整序列，再按 integrations/README.md 安装相应依赖，生成估计 TUM 轨迹与累积 PLY 地图。'
                : 'Compare built-in methods in Benchmarks. Upstream DICP (Open3D 0.19) and Dynamic-ICP use NDJSON workers; pinned FMCW-LIO uses offline ROS replay. Download a complete sequence from Datasets and follow integrations/README.md to install the relevant dependencies and produce estimated TUM trajectories and accumulated PLY maps.'}
            </p>
          </div>
        </div>

        {/* Honest Feature Status Matrix */}
        <div className="rounded border border-slate-800 bg-[#0E131D] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              {locale === 'zh' ? '功能实现状态透明清单' : 'Transparent Feature Status Matrix'}
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              Implemented · Experimental · Planned
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">{locale === 'zh' ? '模块' : 'Module'}</th>
                  <th className="py-2 pr-4 font-medium">{locale === 'zh' ? '状态' : 'Status'}</th>
                  <th className="py-2 font-medium">{locale === 'zh' ? '说明与边界' : 'Scope & Notes'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {FEATURE_MATRIX.map((row) => (
                  <tr key={row.moduleEn}>
                    <td className="py-2.5 pr-4 font-medium text-slate-100">
                      {locale === 'zh' ? row.moduleZh : row.moduleEn}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px]">
                      <span
                        className={
                          row.status === 'Implemented'
                            ? 'text-emerald-400'
                            : row.status === 'Experimental'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-400">{locale === 'zh' ? row.notesZh : row.notesEn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Open Source Repository & Links */}
        <div className="rounded border border-slate-800 bg-[#0E131D] p-4 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-3">
          <div>
            Repository: <strong className="font-mono text-slate-200">https://github.com/Hsief/FMCW-simulator</strong>
            <span className="mx-2">·</span>
            Coordinate Frame: <strong className="font-mono text-slate-200">ROS REP-103 (+X fwd, +Y left, +Z up)</strong>
          </div>
          <a
            href="https://github.com/Hsief/FMCW-simulator"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
          >
            <span>GitHub</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
