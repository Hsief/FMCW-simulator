<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

*打开网址即可自由驾驶、飞行、碰撞、扫描、建图并采集仿真四维激光雷达数据的开源交互式仿真沙盒与 SLAM 科研平台。*

<p>
  <a href="https://hsief.github.io/FMCW-simulator/">
    <img src="https://img.shields.io/badge/%E2%96%B6%20LAUNCH%20SIMULATOR-%E7%AB%8B%E5%8D%B3%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-06B6D4?style=for-the-badge&logo=webgl&logoColor=white" alt="立即在线体验 FMCW-Sim" height="36" />
  </a>
</p>

<sub>无需安装 · 无需注册 · 无需 API Key · GitHub Pages 自动构建部署</sub>

<p>
  <a href="https://github.com/Hsief/FMCW-simulator/stargazers"><img src="https://img.shields.io/github/stars/Hsief/FMCW-simulator?style=flat-square&color=22D3EE" alt="GitHub Stars" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/network/members"><img src="https://img.shields.io/github/forks/Hsief/FMCW-simulator?style=flat-square&color=38BDF8" alt="GitHub Forks" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><img src="https://img.shields.io/github/issues/Hsief/FMCW-simulator?style=flat-square&color=F97316" alt="GitHub Issues" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Three.js-PBR%20%2B%20CC0-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20CCD-F97316?style=flat-square" alt="Rapier3D" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p>
  <a href="README.md"><strong>English</strong></a> | <strong>简体中文</strong>
</p>

<p>
  <a href="#双模式设计体验模式--科研模式"><strong>双模式体验</strong></a> ·
  <a href="#6-大交互式四维激光雷达挑战"><strong>挑战模式</strong></a> ·
  <a href="#physics-based-world--collision-dynamics"><strong>物理与防穿模</strong></a> ·
  <a href="#激光雷达设计器与多雷达对比"><strong>传感器设计</strong></a> ·
  <a href="#快速开始"><strong>快速开始</strong></a> ·
  <a href="#文档导航"><strong>文档</strong></a>
</p>

</div>

## 当前发布版与官方使用手册

[v1.0.0 软件发布版](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [中文使用手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html) · [English User Manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)

当前安装、参数配置和操作流程以以上发布版及手册为准。下文保留原有演示、功能说明和分支预览，早期版本中的功能数量与操作路径可能不同。

## 功能分支预览

[中文运行指南与截图](docs/research-workflow.md) · [数据存储与格式](docs/datasets.md) · [自有算法接入](docs/algorithm-integration.md)

本分支以 Bistro 写实街区为默认场景，支持完整序列录制、浏览器本地恢复、外部算法回放与同输入对比。上方在线链接指向主分支的部署版本。要复现以下界面，请按运行指南启动功能分支。

[![Bistro 街区驾驶实机截图](docs/media/screenshots/bistro-drive.jpg)](docs/research-workflow.md)

街区为 Amazon Lumberyard 的三维美术场景，适用 [CC BY 4.0 和衍生作品署名](public/assets/bistro/ATTRIBUTION.md)。截图取自软件渲染环境。后文的城市演示使用可选的大型城市预设。

---

## 实机交互沙盒演示

> *以下全部截图与动画均直接采集自当前运行的 FMCW-Sim 软件实机画面，绝无概念渲染图或虚构数据。*

<div align="center">
  <img src="docs/media/play-mode-sandbox.png" alt="FMCW-Sim 体验模式全屏四维激光雷达驾驶沙盒" width="100%" />
  <br />
  <sub><strong>体验模式（Play Mode）：</strong> 大型城市预设的全屏 5×5 km 驾驶视角，真实接入 CC0 Poly Haven PBR 沥青/砖墙贴图、glTF 路灯/护栏与 HDRI 光照，配备速度表、24 通道实时多普勒频谱、雷达小地图、一键采集与保存数据，并可随时无缝切换科研模式。</sub>
</div>

<br />

<div align="center">
  <img src="docs/media/hero-demo.gif" alt="FMCW-Sim 实机驾驶、4D FMCW 扫描与实时 SLAM" width="100%" />
  <br />
  <sub>120 Hz Rapier3D 物理自由驾驶，同步生成 4D 多普勒激光点云与实时 SLAM 定位轨迹。</sub>
</div>

---

## 双模式设计（体验模式 & 科研模式）

一键在**驾驶游戏级简洁体验模式**与**完整科研工作台模式**之间无缝切换，保持当前场景、轨迹与传感器配置连续不丢失：

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/blind-driving.png" alt="纯点云盲驾模式" width="100%" />
      <br />
      <strong>纯点云盲驾模式（Blind Driving）</strong>
      <br />
      <sub>一键隐藏真实三维网格，在深空雷达网格与 10/25/50/80 m 同心测距环中，完全依靠实时 4D 多普勒点云与 SLAM 轨迹驾驶穿行。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/dual-lidar-compare.png" alt="实时双雷达同步对比" width="100%" />
      <br />
      <strong>实时双雷达对比（FMCW vs ToF）</strong>
      <br />
      <sub>同步运行两路独立物理射线追踪：实时同屏对比 4D FMCW 多普勒雷达与传统 905 nm ToF（严格无多普勒）或不同扫描机制的成像差异。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/play-mode-save.png" alt="实时数据采集与本地一键保存" width="100%" />
      <br />
      <strong>边开边采集 &amp; 本地一键保存数据</strong>
      <br />
      <sub>驾驶或飞行途中点击顶部 <strong>采集</strong> 即可录制 4D 点云 + 多普勒 + IMU + 物理真值，点击 <strong>保存数据</strong> 一键导出 <code>.fmcw4d.json</code>、<code>.pcd</code>、<code>.csv</code>、<code>.tum</code>、IMU <code>.csv</code> 及 <code>#share=...</code> 分享链接。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/sensor-ab-compare.png" alt="科研模式传感器设计器 A/B 扫描模式同步对比" width="100%" />
      <br />
      <strong>科研模式 &amp; 扫描模式 A/B 同步对比</strong>
      <br />
      <sub>完整保留全部科研能力：11 种物理扫描机制 A/B 同步视场覆盖对比、单回波 FMCW 基-2 FFT、7 种内置 SLAM 算法、数据集中心、批量基准实验与 Python/C++/ROS2 本地桥接。</sub>
    </td>
  </tr>
</table>

---

## 6 大交互式四维激光雷达挑战

全部挑战均严格使用**真实物理计算指标**（真实行驶里程、真实三维网格探索覆盖率、真实 Rapier3D 碰撞次数与 SLAM ATE 定位误差，绝不使用虚构分数）：

| 挑战项目 | 场景与载体 | 真实物理任务目标 |
|---|---|---|
| **纯点云盲驾（Blind Driving）** | 大型城市 · 车辆 | 自动隐藏三维环境，仅依靠实时 4D 多普勒点云通过全部检查点 |
| **SLAM 闭环挑战（SLAM Loop）** | 大型城市 · 车辆 | 沿指定闭环路线返回起点，实测轨迹定位漂移（ATE RMSE）与闭环效果 |
| **隧道逃生（Tunnel Escape）** | 长隧道 · 车辆 | 穿越无纹理几何退化长隧道，验证 4D 多普勒自运动估计的抗退化能力 |
| **无人机三维探索（Drone Exploration）** | 无人机空域 · 6-DOF UAV | 自由操控无人机在建筑峡谷与屋顶间飞行，最大化空间网格探索覆盖率 |
| **限时建图挑战（Mapping Challenge）** | 工业港口 · 车辆 | 在限定时间内扫描并覆盖目标建图空间网格数 |
| **雷达方案对比挑战（Sensor Challenge）** | 高速公路 · 车辆 | 在同一路线上实时切换旋转式、MEMS、棱镜与面阵雷达完成相同扫描任务 |

---

## Physics-Based World & Collision Dynamics

FMCW-Sim 由 **120 Hz Rapier3D 刚体物理引擎**（`dt = 1/120 s`）与连续碰撞检测（CCD）驱动，严格保持 **渲染网格 === 碰撞网格 === LiDAR 扫描网格** 三网同源：

- **车辆与 6-DOF 无人机动力学** — 完整建模转向、油门/制动、轮胎摩擦、坡道悬挂及无人机六自由度推力与碰撞策略（`stop` / `bounce` / `crash_fall` / `abort`），支持键盘、手柄及 5 种相机视角（第一人称 / 第三人称 / 雷达视角 / 自由视角 / 俯视）。
- **连续碰撞检测（CCD 防穿模）** — 彻底杜绝高速撞击 `0.25 m` 薄墙、护栏、动态车流或跨地图分块时的穿模现象。
- **感知-物理严格同步** — 4D FMCW 射线求交、逐点径向多普勒速度与 200 Hz 六轴 IMU 均由实时物理状态直接驱动。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/wall-collision.gif" alt="车辆正面撞墙与接触响应" width="100%" />
      <br />
      <strong>正面撞墙阻停</strong> · <sub>真实冲量响应（<code>pen = 0.0 cm</code>），零穿模刹停并实时标记接触点。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/high-speed-ccd.gif" alt="高速薄墙 CCD 防穿模验证" width="100%" />
      <br />
      <strong>高速薄墙 CCD 防穿模</strong> · <sub>30 m/s 高速撞击 <code>0.25 m</code> 薄墙实现零穿透阻停。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/bridge-driving.gif" alt="立交桥桥上爬坡与桥下穿行" width="100%" />
      <br />
      <strong>可通行立交桥（桥上 &amp; 桥下）</strong> · <sub>精确非凸 Trimesh 碰撞支持平顺爬坡与桥底无障碍穿行。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/collision-debug.gif" alt="碰撞体线框与接触点实时调试" width="100%" />
      <br />
      <strong>碰撞体与接触点调试视图</strong> · <sub>一键开启 <code>CCD</code> 图层核验 OBB、Trimesh 三角网与实时接触流形。</sub>
    </td>
  </tr>
</table>

> 查看全部 9 组物理碰撞实机演示 GIF（双车相撞、护栏刮擦、盘山地形、无人机撞楼、急停多普勒响应），请参阅 **[`docs/physics-simulation.md`](docs/physics-simulation.md)**。

<details>
<summary><strong>展开查看三维几何一致性与系统架构图</strong></summary>
<br />
<div align="center">
  <img src="docs/media/geometry-consistency.svg" alt="三维几何一致性管线" width="100%" />
  <br /><br />
  <img src="docs/media/architecture.svg" alt="FMCW-Sim 系统架构" width="100%" />
</div>
</details>

---

## 真实 CC0 资产与 9 类公里级三维世界

内置 **11 项经 SHA-256 校验的 Poly Haven CC0-1.0 开源资产**（`assets/manifest.json`，开箱自动加载进默认场景，零 404）——涵盖昼夜 1K HDRI、沥青/混凝土/红砖/岩石 PBR 法线贴图、glTF 真实路灯与防撞墩——覆盖 **9 类公里级地图**（另支持自定义 GLB/OBJ、OpenStreetMap GeoJSON 建筑导入及工业港/山地动态水面）：

<table>
  <tr>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-city.png" alt="大型城市" width="100%" /><br /><sub><strong>大型城市（5×5 km）</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-mountain.png" alt="盘山公路" width="100%" /><br /><sub><strong>盘山公路（10×10 km）</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-highway.png" alt="高速公路" width="100%" /><br /><sub><strong>高速公路（10–30 km）</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-tunnel.png" alt="长隧道" width="100%" /><br /><sub><strong>长隧道（1–10 km）</strong></sub></td>
  </tr>
  <tr>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-industrial.png" alt="工业港口" width="100%" /><br /><sub><strong>工业港口（3×3 km）</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-forest.png" alt="自然森林" width="100%" /><br /><sub><strong>自然森林</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-garage.png" alt="地下车库" width="100%" /><br /><sub><strong>地下车库</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-uav.png" alt="无人机空域" width="100%" /><br /><sub><strong>无人机空域</strong></sub></td>
  </tr>
</table>

---

## 激光雷达设计器与多雷达对比

自由设计、对比并分享自定义 4D FMCW 或 ToF 激光雷达，内置 **11 种物理扫描机制**（机械多线旋转、单/双向光栅、MEMS 利萨如、双棱镜花瓣、振镜摆镜、多面转镜、圆锥帕尔默、闪光面阵、自适应 ROI 与自定义 CSV 时序表）：

- **绝不暗中降采样** — 严格执行用户配置的实际扫描点数，彻底解耦渲染帧率、120 Hz 物理步进、LiDAR 扫描与 SLAM 频率，通过 Web Worker 异步计算多普勒频谱与 BVH 缓存（并内置真实 WebGPU Compute 硬件能力探测接口）。
- **严格区分 FMCW 与 ToF** — 1550 nm FMCW 物理计算逐点径向多普勒 $v_r = \mathbf{u} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$ 与单回波拍频基-2 FFT；905 nm ToF 预设严格输出 `0.0 m/s` 多普勒。
- **一键工程分享** — 支持导出/导入 `.fmcwproj.json` 快照，或复制 `#share=...` 直达链接，他人打开即可完整复现场景、扫描方式、传感器参数与光照配置。

---

## 快速开始

### 方式一：浏览器直接在线体验（推荐）

直接打开 **[https://hsief.github.io/FMCW-simulator/](https://hsief.github.io/FMCW-simulator/)** —— 使用 `W/A/S/D` 立即驾驶，体验**纯点云盲驾**、**双雷达对比**、**6 大挑战**与**实时数据采集保存**，或一键切入**科研模式**。

### 方式二：本地 3 条命令运行

```bash
git clone --single-branch --branch feat/reproducible-fmcw-research https://github.com/Hsief/FMCW-simulator.git FMCW-preview
cd FMCW-preview
npm install && npm run dev
```

打开 **[http://localhost:3000](http://localhost:3000)** 即可运行（需 Node.js 22.12+，无需任何 API Key）。

### 自动化验证与构建

```bash
npm test                      # 核心、物理、扫描、录制和算法测试
npm run lint && npm run build # TypeScript 严格类型检查与生产构建
npm run build:pages           # GitHub Pages 子路径构建（/FMCW-simulator/）
npm run assets:verify         # 校验 Bistro 和 Poly Haven 资产
python3 bridge/test_bridge.py # 本地桥接与子进程集成测试
npm run validate:external
npm run validate:research
```

如需接入本地 Python / C++ / ROS2 外部 SLAM 算法：

```bash
python3 bridge/bridge_server.py --port 8765
```

---

## 文档导航

| 文档 | 内容说明 |
|---|---|
| [快速入门（Getting Started）](docs/getting-started.md) | 安装启动、首次驾驶体验与键鼠/手柄快捷键 |
| [用户指南（User Guide）](docs/user-guide.md) | 双模式切换、模式 A–E、多视口与数据录制 |
| [物理仿真与防穿模（Physics Simulation）](docs/physics-simulation.md) | 120 Hz Rapier3D 刚体动力学、CCD 防穿模与全部 9 组碰撞实机演示 |
| [场景编辑器（World Editor）](docs/world-editor.md) | 9 类程序生成世界、CC0 资产、GLB/OBJ 与 OSM GeoJSON 导入 |
| [传感器设计器（Sensor Designer）](docs/sensor-designer.md) | 11 种扫描机制、视场/噪声/反射率与单回波 FMCW FFT |
| [扫描模式手册（Scan Pattern Guide）](docs/scan-patterns.md) | 扫描时序数学模型与自定义 CSV 格式 |
| [数据集指南（Dataset Guide）](docs/datasets.md) | 实时采集导出、PCD/PLY/CSV/BIN/TUM 导入与 Surfel 重建 |
| [算法接入指南（Algorithm Integration）](docs/algorithm-integration.md) | 安全加固本地桥接协议、Bearer 鉴权与 Python/C++ 适配协议 |
| [接口规范（API Reference）](docs/api-reference.md) | 40 字节二进制协议、JSON 契约与核心类型 |
| [开发者指南（Developer Guide）](docs/developer-guide.md) | 代码架构、资产下载脚本、CI 工作流与测试 |
| [常见问题（Troubleshooting）](docs/troubleshooting.md) | WebGL 性能优化、WSL2 端口转发与桥接排查 |

---

## 开发路线图

- [x] **在线体验与 GitHub Pages 自动化部署**（`.github/workflows/deploy-pages.yml` 与 `ci.yml`）
- [x] **双模式设计（体验模式 & 科研模式）** — 全屏驾驶沙盒 + 完整 SLAM 科研工作台
- [x] **真实 CC0 Poly Haven 资产内置集成** — HDRI、PBR 贴图与 glTF 场景构件直连 9 类世界
- [x] **6 大游戏化挑战模式** — 真实里程、建图覆盖率、碰撞与 ATE 定位误差
- [x] **实时采集与多格式本地保存** — `.fmcw4d.json`、`.pcd`、`.csv`、`.tum`、IMU `.csv` 与 `#share=...` 分享链接
- [x] **双雷达实时对比与扫描模式 A/B 同步对比** — 双路物理射线追踪 + Web Worker 频谱分析
- [ ] FMCW-LIO、FAST-LIO2、KISS-ICP 开箱即用外部适配器
- [ ] 原生 WebGPU Compute 并行射线追踪后端（硬件探测接口已预留）

---

## 参与贡献与开源协议

欢迎提交 Issue 与 Pull Request，请参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

- **源代码**：采用 **[MIT License](LICENSE)** 开源协议（Copyright (c) 2026 Hsief）。
- **Bistro 街区**由 Amazon Lumberyard 提供，适用 [CC BY 4.0](public/assets/bistro/ATTRIBUTION.md)。
- **Poly Haven 三维模型、PBR 贴图与 HDRI**：采用 **CC0-1.0（公共领域）** 授权，来源于 [Poly Haven](https://polyhaven.com/)（完整来源与 SHA-256 校验记录见 `assets/manifest.json`）。

<div align="center">
  <a href="https://star-history.com/#Hsief/FMCW-simulator&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" width="80%" />
    </picture>
  </a>
</div>

---

## 从这里开始

**[打开完整图文交互式教程 →](https://hsief.github.io/FMCW-simulator/tutorial/index.html)**

[打开在线工作台](https://hsief.github.io/FMCW-simulator/) · [v1.0.0 发布版](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [安装指南](docs/getting-started.md) · [问题反馈](https://github.com/Hsief/FMCW-simulator/issues)

教程提供[中文版](https://hsief.github.io/FMCW-simulator/tutorial/index.html)与[英文版](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)，完整说明控件、参数、采集步骤、文件格式和算法接入，支持按当前章节切换语言。源码入口是 [`public/tutorial/index.html`](public/tutorial/index.html)，本地运行后也可访问 `/tutorial/index.html`。本页用于快速了解项目和开始操作，具体操作以完整教程为入口。

![实际运行页面中的驾驶与录制](public/tutorial/images/driving-recording.jpg)

浏览器程序使用 Three.js、Rapier 和网格射线求交；仓库还提供**独立的 C++17 测量生成器**与 Python 回放、评估工具。网页没有运行原生 C++ 引擎。开发与文档统一在 `main`，`v1.0.0` 标记发布版源码。

## 启动工作台

### 下载发布包

在[发布页面](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0)选择需要的文件：

| 文件 | 内容 |
| --- | --- |
| `FMCW-Sim-Windows-x64.zip` | Windows 原生工具、本地网页和回放、接入脚本 |
| `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04+ x86_64 原生工具、本地网页和脚本 |
| `FMCW-Sim-Web.zip` | 本地网页与启动器；不含原生生成器或上游算法环境 |
| `FMCW-Sim-Integrations.zip` | 算法适配器和回放脚本；上游依赖需另行安装 |
| `FMCW-Sim-Algorithm-Evidence.zip` | 发布流程中的算法接入检查及其输出记录 |

先**完整解压**。本地启动器建议使用 Python 3.11+：Windows 双击 `start.cmd`，Linux/macOS 执行 `python3 start.py`。打开终端显示的地址，通常是 `http://127.0.0.1:3000/`，并保留终端窗口。仿真器需要通过 HTTP 服务访问，请勿直接双击其 `index.html`。

Windows 原生工具需要 Microsoft Visual C++ x64 运行库；Linux 原生工具需要 `libgomp1` 与 `libstdc++6`。本次没有原生 macOS 二进制包，macOS 可运行网页包。通过 `REVISION.txt`、`BUILD-SOURCES.txt` 和 `SHA256SUMS.txt` 核对源码版本、构建来源和文件摘要。

### 从源码运行

安装 Node.js 22.12+ 与 Bun，然后执行：

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
bun install --frozen-lockfile
bun run dev
```

打开 `http://localhost:3000/`。复现发布版时，在安装依赖前执行 `git checkout v1.0.0`。`bun run build` 生成生产构建，`bun run preview` 预览构建结果。开发服务器默认监听本机网络接口；仅需本机访问时可使用 `bunx vite --port 3000 --host 127.0.0.1`。

原生引擎编译见 [C++ 指南](cpp_core/README.md)。发布包中的可执行文件可直接生成一个短序列：

```bash
bin/fmcw_dataset --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample
```

Windows 使用 `bin/fmcw_dataset.exe`，输出目录必须尚不存在。原生输出包含观测、标定、IMU 与单独保存的参考数据，目录结构见[研究工具包](docs/RESEARCH_KIT.md)。

## 第一次驾驶与采集

1. 打开工作台，等待默认 Bistro 街区加载。点击非输入区域，确认仿真正在运行。
2. 用 `W/A/S/D` 驾驶，观察速度和位置确实变化，再开启点云或盲驾视图。
3. 点击 **采集 / Rec**，驾驶一小段后点击 **停止 / Stop**。
4. 从“保存”下载**完整 4D 序列**，或进入**科研 → 数据集**下载。保留得到的 `.fmcw4d.json` 文件。
5. 进入**科研 → 传感器**修改预设，或进入**算法 / 实验评估**回放已录制的观测。

| 按键 | 操作 |
| --- | --- |
| `W/S` 或 `↑/↓` | 加速；制动或倒车 |
| `A/D` 或 `←/→` | 转向 |
| `Space` | 制动 |
| `E/Q` | 无人机上升／下降 |
| `C` | 循环切换驾驶视角 |
| `R` | 重置载体；录制期间禁用 |
| `Esc` | 在科研模式中退出驾驶并暂停 |
| `Alt+K` | 暂停并打开快速操作；关闭后需手动恢复运行 |

输入框获得焦点、对话框打开或窗口失去焦点时，驾驶按键会受到抑制。自由相机、场景、载体和科研模式通过菜单选择。手柄、面板拖拽调整、回放与挑战任务的操作见完整教程。

## 功能概览

| 区域 | 当前功能 |
| --- | --- |
| 场景与载体 | **21 个场景**、**6 个载体模型**：测绘车、无人机、移动机器人、手持扫描器、四足机器人和背包；动态目标、对象编辑与碰撞检查 |
| 传感器设计 | **14 个预设**（含 Custom 自定义）和 **11 种扫描机制**；FMCW/ToF 模态、时序、距离、噪声、安装参数与同步 A/B 比较 |
| 观测显示 | 实时点云、累积点云、多普勒配色、轨迹、检查工具和选定回波的 FMCW 信号分析 |
| 数据集 | 录制、本地恢复、完整归档、点云与轨迹导入导出、逐帧回放和参考数据可用性检查 |
| 算法与实验 | 七个浏览器参考估计器、外部算法适配、同输入批量评估和报告导出 |
| 项目工具 | 场景编辑、项目配置、精简分享链接、原生扫描表导出和可复现运动截图 |

科研模式包含仿真工作台、传感器设计器、数据集、算法、实验评估、桥接／导出、帮助文档七个视图。部分高级界面仍使用中文标签。逐项控件说明见[完整教程](https://hsief.github.io/FMCW-simulator/tutorial/index.html)。

![实际运行页面中的传感器设计器](public/tutorial/images/sensor-designer.jpg)

### 平台运动、多普勒与扫描

FMCW 点包含**带符号径向速度**：将命中点相对移动传感器光心的速度投影到光束方向。默认约定下，接近为蓝色，接近零为白色，远离为红色。主视图与运动截图使用固定 **−6 至 +6 m/s** 色域；颜色饱和不会截断文件中保存的速度。ToF 使用中性色，因为它**没有测得多普勒速度**。

平台在运动时，静止墙面也可能具有非零多普勒；目标在移动时，如果运动方向近乎垂直于光束，径向速度也可能很小。导入数据或比较算法前，请先阅读[坐标与测量约定](docs/SPEC_CONTRACT.md)。

扫描机制包括机械旋转、栅格、双向栅格、MEMS 李萨如、Risley 棱镜、摆镜、旋转多面镜、圆锥／Palmer、Flash 阵列、自适应 ROI 和自定义调度。带有厂商风格名称的预设是可调近似模型，并非经过实物标定的商用传感器复制品。详见[传感器设计](docs/sensor-designer.md)、[扫描模式](docs/scan-patterns.md)与[运动截图说明](docs/DOPPLER_MOTION_FIGURE.md)。

## A–E 数据模式

| 模式 | 输入与操作 | 参考数据的含义 |
| --- | --- | --- |
| **A — 真实数据回放** | 回放导入或录制的观测 | 只有明确提供外部真值时才有外部参考，否则不可用 |
| **B — 真实数据扰动** | 对导入观测施加受控扰动 | 参考可用性沿用源数据；属于实验性流程 |
| **C — 重建再扫描** | 从观测重建 surfel 场景，再按新轨迹合成扫描 | 重建场景内部的合成参考 |
| **D — 混合现实** | 在重建场景中加入模拟动态对象，再扫描 | 本次再扫描的合成参考；属于实验性流程 |
| **E — 完全合成仿真** | 从模拟场景与轨迹生成观测 | 仿真参考，与估计器观测分开保存 |

C/D 模式不会生成外部真实世界真值。需要参考但没有参考的指标显示为 **N/A**，不能当作零误差。详见[数据集说明](docs/datasets.md)与[真实输入评估](docs/REAL_INPUT.md)。

## 算法：三个真实上游接入与七个参考实现

下列三个接入调用相应的真实上游实现。依赖需要另行安装；固定版本、标定要求、环境准备和完整命令见 [`integrations/README.md`](integrations/README.md)。

| 接入 | 实际实现 | 运行方式与统一输出 |
| --- | --- | --- |
| **Doppler-ICP / DICP** | 官方 [Open3D 0.19.0](https://github.com/isl-org/Open3D/tree/v0.19.0) 中的 [Aeva Doppler-ICP](https://github.com/aevainc/Doppler-ICP) 方法 | Python NDJSON 适配器；估计光心 TUM 轨迹与累积 PLY |
| **Dynamic-ICP** | 作者 [JMUWRobotics/Dynamic-ICP](https://github.com/JMUWRobotics/Dynamic-ICP/tree/4e01713e6c74df20dd1ce9c7bebad268f1f96168)，固定 `4e01713` | Python NDJSON 适配器，使用作者 NumPy 后端；估计 TUM 与累积 PLY |
| **FMCW-LIO** | 作者 [IMRL/FMCW-LIO](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e)，固定 `5c21d1b` | ROS **1 Noetic** 离线回放，需要 IMU；估计光心 TUM 与后处理 PLY |

DICP 和 Dynamic-ICP 执行相邻帧配准／里程计。统一 PLY 写出器按估计位姿累积观测，不会额外提供回环，也不保证地图静态或全局一致。FMCW-LIO 自身含建图模块，但统一导出的 PLY 是文档明确说明的后处理产物。这些方法处理的是 **FMCW 激光雷达**，不是微波雷达。

**七个浏览器参考实现**覆盖点到点 ICP、点到面 ICP、多普勒自运动速度、几何与多普勒联合估计、动态点剔除、LiDAR/IMU 融合、局部子图与回环位姿图估计。它们是本项目的实现，与上表作者算法分开标识。注册表中的模板或预留条目不等于已经安装的其他算法。

外部接口只传递观测与名义标定，不传参考位姿或对象标签。浏览器批量评估用同一个首帧参考位姿初始化各参考算法，再由观测估计后续运动；该初始位姿不是算法估计结果。实际检查范围见[接入验证记录](integrations/validation.json)；软件接入检查不代表通用精度基准。

## 保存正确的数据

| 文件或位置 | 保存内容 |
| --- | --- |
| `.fmcw4d.json` | 完整录制序列：观测、IMU、标定、分离的参考／标签，以及已保存的估计结果 |
| `.fmcwproj.json` | 项目设置与受支持的场景配置；**不是**录制观测，也不是运行中所有状态的精确快照 |
| `#share=…` 链接 | 精简配置；不包含数据集，也不是完整项目备份 |
| PCD / PLY / CSV / BIN | 对应工具中的点数据交换格式；具体字段随格式变化 |
| TUM / IMU CSV | 轨迹或惯性数据交换；估计轨迹与参考轨迹用途不同 |
| 浏览器 IndexedDB | 当前浏览器配置与站点地址下的本地录制；清理站点数据会删除它们 |
| 原生输出目录 | `obs.csv`、`imu.csv`、`config.json` 及分开保存的参考／场景文件 |
| `outputs/<run>/` | 外部算法常用输出目录，包含估计轨迹、地图与运行清单 |

换电脑或清理浏览器前，先下载完整序列。`localhost`、`127.0.0.1` 和线上网站各有独立存储。导入模型的源资产也应单独保留，项目 JSON 不保证完整往返保存所有网格与贴图。详细字段和操作见[数据格式指南](docs/datasets.md)。

## 验证与复现

解释结果前先阅读[数据有效性指南](docs/reliability/README.md)。合成一致性检查说明被测样例中的行为，不能证明实物传感器保真度，也不能推导多普勒在所有数据上必然改善精度。保留的实验中包含漂移、退化和效果不一致的情况。

```bash
bun run lint
bun run test
bun run build
python3 bridge/test_bridge.py
```

| 验证内容 | 入口 |
| --- | --- |
| 测量约定与独立检查 | [契约](docs/SPEC_CONTRACT.md) · [一致性](docs/PARITY.md) · [IMU 时序](docs/IMU_PARITY.md) · [留出数据有效性](docs/DATA_VALIDITY.zh-CN.md) |
| 实验复现与受控干预 | [P0 复现](docs/p0/README.md) · [受控实验](docs/CONTROLLED.md) · [CPU 回放](benchmarks/README.md) |
| 外部估计器 | [官方 FMCW-LIO 实验](docs/OFFICIAL_LIO.md) · [外部里程计](docs/EXTERNAL_ODOMETRY.md) · [上游接入检查](integrations/validation.json) |
| 长序列与性能 | [连续里程计](docs/paper/long/README.md) · [原生性能](docs/SITE_PERFORMANCE.md) · [网页测量](benchmarks/web/README.md) |
| 结论边界 | [结论与证据索引](docs/paper/CLAIM_EVIDENCE_MATRIX.md) · [验证与待办](docs/VALIDATION.zh-CN.md) |

原生与浏览器运行路径各有样例、时钟和实现。共享名义扫描表不意味着各运行路径、各传感器模式都生成完全相同的数据。比较时应遵循对应文档的实验协议。

## 适用范围与限制

- 场景几何、回波强度、噪声和光学模型采用合成或近似描述，未针对商用仪器拟合标定数字孪生。
- 信号检查器分析选定回波，不是完整场景的相干波动光学求解器；物理更新频率也不等于显示帧率保证。
- 重建再扫描和部分外部接口仍属实验性功能。预留加速器或模拟器连接器出现在注册表中，不代表已连接可用。
- 导入轨迹需要匹配坐标系、时间戳与标定。缺少参考时无法计算依赖参考的精度；估计器正常退出也不代表运动估计正确。
- 浏览器存储、长时间录制、外部模型序列化和渲染后端存在实际限制，详见教程与[故障排查](docs/troubleshooting.md)。

## 继续探索

[场景与载体资源包](asset_packs/README.md) · [载体模型](docs/CARRIERS.md) · [山路](docs/HILL_ROUTES.md) · [五个 XL 场景](docs/XL_SITES.md) · [原生网格导入](docs/SITE_IMPORT.md) · [开发集成](docs/INTEGRATION.md)

可直接体验 [Cloud Pass](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1)、[Pine Creek](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1) 或 [XL 城市](https://hsief.github.io/FMCW-simulator/?scene=urban_xl)。山路使用改编的开放路线坐标与合成地形，其几何和来源均有单独记录。

## 许可与署名

项目代码采用 [MIT 许可](LICENSE)。依赖与资产保留各自条款：Bistro 衍生场景需遵守 [Amazon Lumberyard／ORCA 的 CC BY 4.0 署名要求](public/assets/bistro/ATTRIBUTION.md)；清单中的 Poly Haven 资产采用 CC0；改编山路坐标保留上游 MIT 声明。项目场景／载体包和上游算法依赖也附有各自声明。

再分发前请阅读[资源与依赖说明](docs/RESOURCES.md)和[资产清单](assets/manifest.json)，并随内容保留原作者署名。贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)；反馈问题时请附版本、场景、传感器设置，以及可复现的归档或日志。
