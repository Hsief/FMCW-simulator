<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

[统一发布版 v1.0.0](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [直接进入工作台](https://hsief.github.io/FMCW-simulator/) · [一键复核](benchmarks/README.md) · [公里级定位](docs/paper/long/README.md) · [论文证据索引](docs/paper/CLAIM_EVIDENCE_MATRIX.md)

**统一发布版** · [Windows 运行手册](docs/VERIFIED_KIT.zh-CN.md) · [物理模型与实测结果](docs/p0/RESULTS.zh-CN.md) · [实验复现](docs/p0/README.md) · [完整交互式教程](https://hsief.github.io/FMCW-simulator/tutorial/)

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

## 综合开发版

**用自己的算法做实验前，请先查看 [数据适用范围与实测复核](docs/DATA_VALIDITY.zh-CN.md)。** 目前可以复核规定场景中的理想测量和受控误差，不能据此推断换装真实设备后的算法收益。用 Python 运行 `python docs/reliability/hand_check.py` 即可从六条射线检查距离、遮挡、速度和时钟，无需安装仿真器。参见 [全量验算与盲测导出](docs/reliability/README.md)。

**科研复现** · [中文版验证报告](docs/SOFTWAREX_PILOT.zh-CN.md) · [六自由度轨迹](docs/NATIVE_TRAJECTORY.md) · [山路网格互通](docs/SITE_IMPORT.md) · [IMU 时间约定](docs/IMU_PARITY.md)

- [真实数据验证](docs/RESIDUAL_PILOT.zh-CN.md)使用六个 Boreas-RT 短窗口。条件模型缩小了边际分布差异，仍低估长尾和弱约束方向的等效速度扰动。
- [官方 FMCW-LIO 配对实验](docs/OFFICIAL_LIO.md)包含 12 对输入。隧道中平移改善而旋转 RPE 变差，街道上 ATE 改善不稳定。[KISS-ICP 与 Open3D](docs/EXTERNAL_ODOMETRY.md)在稀疏山路序列上出现明显漂移。
- [平移受控实验](docs/CONTROLLED.md)与完整六自由度里程计分开评价。[原生生成性能](docs/SITE_PERFORMANCE.md)和[第三人称跟车测试](docs/CHASE_VIEW.md)分别记录生成吞吐量和显示更新间隔。

[云岭 6.97 km · 发卡弯自动驾驶](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1) · [松溪 4.36 km · 丘陵连弯](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1) · [高程、来源与测试](docs/HILL_ROUTES.md) · [公网实测截图](https://github.com/Hsief/FMCW-simulator/actions/runs/49107576916/artifacts/16674165069)

两条山路改编自开放路线数据，采用合成高程。点击高程图可在不同坡段试车，WASD 随时接管。跳转会重置轨迹，采集期间锁定。

[直接驾驶 2 公里城市路网](https://hsief.github.io/FMCW-simulator/?scene=urban_xl) · [五个大场景、环线与测试](docs/XL_SITES.md)

[本轮验证报告与未完成项](docs/VALIDATION.zh-CN.md) · [T04 三角网格逐点核验](docs/SITE_PARITY.md)

在线工作台统一由 `main` 构建。当前版本把网页工作台、C++17 双精度物理核心和 Python 评价程序放在同一仓库。启动后按 **Alt+K** 暂停，选择场景、切换点云视图、下载名义扫描表或查看原生实验结果。

| 我想做什么 | 从哪里开始 |
|---|---|
| 驾驶、采集和回放 | [中文使用手册](docs/STUDIO.zh-CN.md) · [T04 试验场](docs/SITES.md) · [载体模型](docs/CARRIERS.md) |
| 编译 C++ 或运行示例 | [构建方法](cpp_core/README.md) · [Windows 使用说明](docs/WINDOWS.md) · [坐标与符号](docs/SPEC_CONTRACT.md) |
| 生成数据并接入算法 | [实验工具](docs/RESEARCH_KIT.md) · [合成实验结果](docs/NATIVE_EXPERIMENTS.md) |
| 核对传感器误差 | [统计模型](docs/MEASUREMENT.md) · [实验性光学模型](docs/OPTICS.md) |
| 复现验证与检查许可 | [开发者指南](docs/INTEGRATION.md) · [逐点对照](docs/PARITY.md) · [原生基准](docs/NATIVE_BENCH.md) · [资源许可](docs/RESOURCES.md) |

网页与原生端仍各自运行。网页传给原生端的是单帧扫描表，原生端使用独立场景和轨迹。两端的 IMU 时窗与重力常数存在明确差异。所有新增误差参数均为仿真设定，尚未用真实设备标定。

## 6 个载体模型和 21 个场景预设

[载体与场景说明](asset_packs/README.md) · 顶部菜单可以切换测绘车、六旋翼无人机、移动机器人、手持扫描仪、四足机器人和测绘背包。新增地下停车场、物流仓库及集装箱货场，网格参与扫描、碰撞和批量实验。T04 增加了厂区、廊道与三种线径的悬空线。

[中文运行指南与截图](docs/research-workflow.md) · [数据存储与格式](docs/datasets.md) · [自有算法接入](docs/algorithm-integration.md)

`main` 以 Bistro 写实街区为默认场景，包含完整序列录制、浏览器本地恢复、外部算法回放与同输入对比。原 `/next/` 入口重定向到同一个主站。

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

[移动平台多普勒演示](https://hsief.github.io/FMCW-simulator/?capture=motion) · [截图配置与观测来源](docs/DOPPLER_MOTION_FIGURE.md)

## 开源 FMCW 定位建图算法

三个适配器调用各自真实的上游程序。在科研模式打开**算法中心**，可以查看依赖、输入条件和运行命令。先录制并导出完整 `.fmcw4d.json` 序列，再在本地回放。网页中的七个参考求解器继续保留。

| 算法 | 实际运行环境 | 输出 |
|---|---|---|
| [FMCW-LIO](https://github.com/IMRL/FMCW-LIO) | 固定提交的 ROS 1 Noetic C++ 程序；Linux/Docker 整段回放 | 估计轨迹与累积点云地图 |
| [Doppler-ICP](https://github.com/aevainc/Doppler-ICP) | 官方 Open3D 0.19 实现；Python worker | TUM 轨迹、PLY 地图 |
| [Dynamic-ICP](https://github.com/JMUWRobotics/Dynamic-ICP) | 固定提交的作者 NumPy 实现；Python worker | TUM 轨迹、PLY 地图 |

算法输入只包含观测与标定，参考轨迹和真实速度不参与求解。地图由估计位姿累积生成，两个 ICP 适配器不增加闭环功能。**[安装、执行命令、许可证与适用范围](integrations/README.md)** 中给出了完整用法。[Release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) 提供 Windows、Ubuntu/WSL 可执行程序及独立网页包。

## 快速开始

### 方式一：浏览器直接在线体验（推荐）

直接打开 **[https://hsief.github.io/FMCW-simulator/](https://hsief.github.io/FMCW-simulator/)** —— 使用 `W/A/S/D` 立即驾驶，体验**纯点云盲驾**、**双雷达对比**、**6 大挑战**与**实时数据采集保存**，或一键切入**科研模式**。

### 方式二：本地 3 条命令运行

```bash
git clone --single-branch --branch main https://github.com/Hsief/FMCW-simulator.git FMCW-simulator
cd FMCW-simulator
bun install --frozen-lockfile
bun run dev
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
