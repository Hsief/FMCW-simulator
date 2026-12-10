<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="112" height="112" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

*面向开放世界探索、物理级 FMCW 四维激光雷达仿真与可扩展 SLAM 算法研发的交互式三维平台。*

<p>
  <a href="https://github.com/Hsief/FMCW-simulator/stargazers"><img src="https://img.shields.io/github/stars/Hsief/FMCW-simulator?style=flat-square&color=22D3EE" alt="GitHub Stars" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/network/members"><img src="https://img.shields.io/github/forks/Hsief/FMCW-simulator?style=flat-square&color=38BDF8" alt="GitHub Forks" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><img src="https://img.shields.io/github/issues/Hsief/FMCW-simulator?style=flat-square&color=F97316" alt="GitHub Issues" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/commits"><img src="https://img.shields.io/github/last-commit/Hsief/FMCW-simulator?style=flat-square&color=10B981" alt="Last Commit" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  <br />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Python-3.9%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20Physics-F97316?style=flat-square" alt="Rapier3D" />
</p>

<p>
  <a href="README.md"><strong>English</strong></a> | <strong>简体中文</strong>
</p>

<p>
  <a href="#实机演示"><strong>在线演示</strong></a> ·
  <a href="#physics-based-world--collision-dynamics"><strong>物理与防穿模</strong></a> ·
  <a href="#快速开始"><strong>快速开始</strong></a> ·
  <a href="#文档导航"><strong>文档</strong></a> ·
  <a href="#核心亮点"><strong>核心特性</strong></a> ·
  <a href="#开发路线图"><strong>路线图</strong></a> ·
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><strong>Issues</strong></a> ·
  <a href="https://github.com/Hsief/FMCW-simulator/discussions"><strong>Discussions</strong></a>
</p>

</div>

---

## 实机演示

> *以下全部动画与截图均直接录制自当前可运行的 FMCW-Sim 软件实机画面，未使用任何概念渲染图或第三方仿真截图。*

<div align="center">
  <img src="docs/media/hero-demo.gif" alt="FMCW-Sim 实机驾驶、4D FMCW 扫描与实时 SLAM" width="100%" />
  <br />
  <sub><strong>在 5×5 km PBR 城市中开启 120Hz Rapier3D 物理自由驾驶，同步进行 4D 多普勒 FMCW 激光雷达扫描与实时 SLAM 定位建图。</strong></sub>
</div>

<br />

<details>
<summary><strong>展开查看平台四视图实机总览（Live Software Captures）</strong></summary>
<br />
<div align="center">
  <img src="docs/media/feature-showcase.png" alt="FMCW-Sim 平台功能总览" width="100%" />
</div>
</details>

---

## 项目简介

**FMCW-Sim** 将高沉浸开放世界三维仿真与严谨的四维激光惯性 SLAM 实验融为一体，无需繁琐环境配置即可直接运行。开发者可在公里级 PBR 场景中自由驾驶车辆或操控 6-DOF 无人机，借助 `three-mesh-bvh` 与 11 种物理扫描机制生成带有逐点径向多普勒速度与纳秒时间戳的四维点云，并在真值严格隔离的条件下对比内置算法或通过本地桥接运行外部 Python/C++/ROS2 SLAM 节点。

---

## 核心亮点

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/open-world.gif" alt="开放世界探索" width="100%" />
      <br />
      <strong>开放世界自由探索（Open-world Exploration）</strong>
      <br />
      <sub>支持公里级分块流式加载的 PBR 三维场景，内置可上下通行的立交桥、中空隧道、可驶入停车楼以及实时日夜与雨雾天气切换。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics.gif" alt="物理驱动仿真" width="100%" />
      <br />
      <strong>刚体物理仿真（Physics-based Simulation）</strong>
      <br />
      <sub>基于 Rapier3D 120Hz 刚体动力学与连续碰撞检测（CCD），渲染网格、物理碰撞体与激光求交网格完全同源，支持键盘与游戏手柄操控。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/fmcw-lidar.gif" alt="FMCW 四维激光雷达" width="100%" />
      <br />
      <strong>FMCW 四维雷达感知（FMCW LiDAR Sensing）</strong>
      <br />
      <sub>基于 <code>three-mesh-bvh</code> 精确三角面射线求交，物理计算逐点径向 Doppler 速度、1550nm/905nm 反射率、帧内运动畸变与多 IMU 惯导流。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/scan-patterns.gif" alt="自定义扫描模式" width="100%" />
      <br />
      <strong>自定义扫描模式库（Custom Scan Patterns）</strong>
      <br />
      <sub>内置交互式传感器设计器，覆盖 11 种物理扫描机制、14 套雷达预设、多帧视场覆盖率分析、CSV 自定义扫描时序与单回波 FMCW 拍频 FFT。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/slam-mapping.gif" alt="实时定位与建图" width="100%" />
      <br />
      <strong>实时 SLAM 建图（Real-time SLAM）</strong>
      <br />
      <sub>支持三视口同步可视化与 7 种内置模块化算法（P2P/P2Pl ICP、Doppler IRLS 自运动估计、几何+多普勒联合优化、动态点剔除、激光惯性融合与回环 PGO）。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/digital-twin.gif" alt="数字孪生重建与重扫描" width="100%" />
      <br />
      <strong>数字孪生重建（Digital Twin）</strong>
      <br />
      <sub>将导入的真实点云通过局部 PCA 拟合为可求交 Surfel 面元（明确区分观测区、推估区与补全区），支持模式 C/D 重建重扫描与虚实融合遮挡。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/dataset-replay.gif" alt="数据集管理与回放" width="100%" />
      <br />
      <strong>数据集中心（Dataset Management）</strong>
      <br />
      <sub>支持 PCD、PLY、CSV、40B 二进制及 TUM 轨迹导入与严格字段审计（绝不伪造缺失的多普勒或真值），支持边驾驶边录制与模式 B 无损扰动。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/algorithm-hub.gif" alt="可扩展算法与对比评测" width="100%" />
      <br />
      <strong>可扩展算法中心（Extensible Algorithms）</strong>
      <br />
      <sub>提供锁定观测数据的多算法横向基准评估（ATE/RPE/SE(3) 对齐），并支持经由安全加固本地子进程桥接接入外部 Python、C++ 与 ROS2 算法。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/uav-flight.gif" alt="6-DOF 无人机自由飞行" width="100%" />
      <br />
      <strong>6-DOF 无人机空域飞行（UAV Flight）</strong>
      <br />
      <sub>一键在地面车辆与六自由度无人机之间切换，支持 <code>stop</code> / <code>bounce</code> / <code>crash_fall</code> / <code>abort</code> 碰撞策略，轻松开展楼宇空域三维扫描。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/sensor-designer.gif" alt="传感器设计器与信号级 FMCW FFT" width="100%" />
      <br />
      <strong>传感器设计器与 FMCW 基带 FFT</strong>
      <br />
      <sub>实时查看上下调频拍频波形与基-2 FFT 测距测速解耦曲线，严格计算点频算力预算，绝不静默丢弃射线。</sub>
    </td>
  </tr>
</table>

---

### Physics-Based World & Collision Dynamics

FMCW-Sim 不仅是一个 LiDAR 点云生成工具，更是一个具备 **120 Hz Rapier3D 真实刚体动力学**、连续碰撞防穿模与三维几何同源一致性的开放世界物理仿真平台：

- **Rigid-Body Dynamics（刚体动力学）** — 120 Hz 固定步长刚体解算（`dt = 1/120 s`，单帧最高 12 子步），完整建模质量、转动惯量、阻尼与重力约束。
- **Continuous Collision Detection (CCD)（连续碰撞防穿模）** — 为自车、无人机及动态交通流全面启用连续碰撞检测，杜绝高速撞击薄墙或护栏时发生穿透穿模。
- **Collision Response（真实碰撞响应）** — 基于冲量的接触约束解算，产生真实速度衰减与反弹，实时监测接触点、碰撞冲量（`N·s`）与最大穿透深度（`cm`）。
- **Vehicle Dynamics（车辆动力学）** — 阿克曼转向、油门/制动纵向力、轮胎侧向抓地力、摩擦约束及坡道俯仰/侧倾悬挂姿态响应。
- **6-DOF UAV Dynamics（六自由度无人机动力学）** — 完整三维推力、偏航控制、姿态自稳与高度保持，支持 `stop` / `bounce` / `crash_fall` / `abort` 碰撞策略。
- **Terrain Interaction（连续地形交互）** — 围绕载体动态构建 `56 × 56` 高分辨率 Rapier3D 地形 Trimesh，实现盘山坡道行驶、连续贴地与重力约束。
- **Dynamic Object Interaction（动态目标交互）** — 自车与动态行驶车辆、卡车及自定义移动目标之间具备真实动量交换与刚体碰撞响应。
- **Sensor–Physics Synchronization（感知-物理同步）** — 4D FMCW LiDAR 射线求交、逐点径向 Doppler 速度与 200 Hz 六轴 IMU 均直接由实时物理状态驱动。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/wall-collision.gif" alt="车辆正面撞墙与接触响应" width="100%" />
      <br />
      <strong>正面撞墙与接触响应（Frontal Wall Collision）</strong>
      <br />
      <sub>实车直撞混凝土墙体（<code>imp = 115.4 N·s</code>，<code>pen = 0.0 cm</code>），实时生成接触点与零穿模刹停。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/high-speed-ccd.gif" alt="高速薄墙 CCD 防穿模验证" width="100%" />
      <br />
      <strong>高速薄墙 CCD 防穿模（High-Speed CCD）</strong>
      <br />
      <sub>高速撞击 <code>0.25 m</code> 超薄墙体，开启 Rapier3D 连续碰撞检测实现 <code>pen = 0.0 cm</code> 零穿模阻停。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/bridge-driving.gif" alt="可通行立交桥桥上与桥下行驶" width="100%" />
      <br />
      <strong>可通行立交桥：桥上爬坡与桥下穿行（Bridge Driving）</strong>
      <br />
      <sub>精确非凸 Trimesh 碰撞网格：平顺驶上立交坡道（<code>pitch = -11°</code>）并可无障碍穿越桥底通道。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/collision-debug.gif" alt="碰撞体线框与接触点实时调试视图" width="100%" />
      <br />
      <strong>碰撞体线框与接触点实时调试（Collision Debug）</strong>
      <br />
      <sub>一键开启 <code>Phys</code> 覆盖层，实时核验 OBB 碰撞盒、精确绿色 Trimesh 三角网格与玫红接触点。</sub>
    </td>
  </tr>
</table>

> **查看全部 9 组实机物理碰撞演示 GIF** —— 包含动态双车相撞（`vehicle-collision.gif`）、高速护栏侧向刮擦（`guardrail-collision.gif`）、盘山地形行驶（`terrain-driving.gif`）、6-DOF 无人机撞楼（`uav-collision.gif`）及急停多普勒瞬时归零（`doppler-response.gif`）—— 请参阅 **[物理仿真与防穿模验证文档（`docs/physics-simulation.md`）](docs/physics-simulation.md)**。

#### 三维几何一致性与感知-物理同步架构

<div align="center">
  <img src="docs/media/geometry-consistency.svg" alt="渲染网格、碰撞网格与激光雷达网格三维几何一致性架构图" width="100%" />
  <br />
  <sub><strong>同一场景实体统一驱动三套空间锁定的几何表示 —— Render Mesh（Three.js PBR）、Collision Mesh（Rapier3D 120 Hz CCD）与 LiDAR Mesh（<code>three-mesh-bvh</code>），持续向 SLAM 输出严格同步的 4D FMCW 点云与 200 Hz IMU 数据流。</strong></sub>
</div>

---

## 探索三维世界

FMCW-Sim 内置 **9 类公里级程序化三维世界**（同时支持本地 GLB/OBJ 模型导入与 OpenStreetMap GeoJSON 建筑加载），以下均为软件实机截图：

<table>
  <tr>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-city.png" alt="大型城市 5x5 km" width="100%" /><br />
      <sub><strong>大型城市（5×5 km）</strong><br />完整路网、立交桥、停车楼与交通流</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-mountain.png" alt="盘山公路 10x10 km" width="100%" /><br />
      <sub><strong>盘山公路（10×10 km）</strong><br />连续高程地形、山谷与弯道坡道</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-highway.png" alt="高速公路 10-30 km" width="100%" /><br />
      <sub><strong>高速公路（10–30 km）</strong><br />多车道护栏、龙门架与高速车流</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-tunnel.png" alt="长隧道 1-10 km" width="100%" /><br />
      <sub><strong>长隧道（1–10 km）</strong><br />典型几何退化重复结构长廊</sub>
    </td>
  </tr>
  <tr>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-industrial.png" alt="工业园区 3x3 km" width="100%" /><br />
      <sub><strong>工业园区与港口（3×3 km）</strong><br />厂房仓库、集装箱堆场与管廊</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-forest.png" alt="森林场景" width="100%" /><br />
      <sub><strong>自然森林</strong><br />非结构化林木植被与起伏土路</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-garage.png" alt="地下停车场" width="100%" /><br />
      <sub><strong>地下车库与室内</strong><br />多柱体结构与无 GNSS 室内环境</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-uav.png" alt="无人机空域" width="100%" /><br />
      <sub><strong>无人机空域</strong><br />高楼峡谷与三维屋顶测绘视角</sub>
    </td>
  </tr>
</table>

> *另内置 **机场与开阔区域** 预设，用于稀疏几何特征下的多普勒辅助里程计极限测试。*

---

## 激光雷达扫描模式库

FMCW-Sim 完整实现了 **11 种物理扫描机制**，支持精确逐点发射时序、帧内时间戳与多帧视场累积覆盖率分析。

<div align="center">
  <img src="docs/media/scan-pattern-comparison.png" alt="激光雷达扫描模式实机对比图" width="100%" />
  <br />
  <sub><strong>来自 Sensor Designer 的实机截图：2D 方位-俯仰扫描轨迹（颜色代表帧内发射时间）与 3D 激光射线锥对比。</strong></sub>
</div>

<br />

| 扫描机制 | 模式类型 | 扫描与时序特性 | 支持状态 |
|---|---|---|---|
| **机械多线旋转（Mechanical Spinning）** | 周期性（360°） | 多线转子扫描，支持顺序、交错或双块激光发射次序 | 已实现 |
| **单向光栅扫描（Unidirectional Raster）** | 周期性（前向 FOV） | 固态逐行光栅扫描，含均匀回扫间隔 | 已实现 |
| **双向蛇形光栅（Bidirectional Raster）** | 周期性（前向 FOV） | 往复蛇形扫描，降低固态 FMCW 回扫死区时间 | 已实现 |
| **MEMS 双轴利萨如（MEMS Lissajous）** | 非重复扫描 | 非整数倍谐振频率比，多帧累积快速填满视场 | 已实现 |
| **双棱镜花瓣扫描（Risley Prism / Rosette）** | 非重复扫描 | 反向旋转双光学楔形棱镜，生成高覆盖率玫瑰花瓣轨迹 | 已实现 |
| **摆镜 / 振镜扫描（Oscillating Mirror）** | 周期性 | 正弦摆动方位扫描，边缘驻留密度更高 | 已实现 |
| **多面转镜（Rotating Polygon）** | 周期性 | 多反射面高速线性扫频，含面间切换死区 | 已实现 |
| **圆锥 / 帕尔默扫描（Conical / Palmer）** | 准周期性 | 倾斜椭圆圆锥扫描，适配无人机与地形测绘 | 已实现 |
| **面阵闪光（Flash Array）** | 全局快门 | 整帧同步曝光，零卷帘运动畸变 | 已实现 |
| **自适应感兴趣区（Adaptive ROI）** | 变密度扫描 | 中央高密度凝视区叠加外围稀疏覆盖 | 已实现 |
| **自定义时序表（Custom CSV / JSON）** | 用户自定义 | 直接导入 `(azimuth_deg, elevation_deg, time_frac, channel)` 轨迹 | 已实现 |

### FMCW 与传统 ToF 激光雷达的物理区别

| 物理特性 | 4D FMCW 激光雷达（1550 nm） | 传统 ToF 激光雷达（905 nm） |
|---|---|---|
| **逐点径向速度（Doppler）** | 相干测速直接输出 $v_r = \mathbf{u} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$ | 严格输出 `0.0 m/s`（ToF 预设绝不伪造多普勒） |
| **逐点时间戳与运动畸变** | 精确 `int64` 纳秒级发射偏移 + 真实卷帘运动畸变 | 精确 `int64` 纳秒级发射偏移 + 真实卷帘运动畸变 |
| **材质反射率建模** | 独立 1550 nm 光学反射率表（与视觉 sRGB 解耦） | 独立 905 nm 光学反射率表 |
| **信号级基带分析** | 内置单/选定回波上下调频拍频波形与基-2 FFT 分析器 | 几何飞行时间测距与双回波模型 |

> **商用风格预设说明（`Approximate Model`）：** 传感器设计器中参考公开参数的预设（如 *Aeva-Style FMCW*、*Ouster-Style*、*Hesai-Style*、*Livox Avia-Style*、*Livox MID-360-Style*）均明确标注为 **`Approximate Model`（近似模型）**，仅用于科研算法对比，不代表对厂商私有硬件的完全复刻。

---

## 算法接入与架构

<div align="center">
  <img src="docs/media/architecture.svg" alt="FMCW-Sim 系统架构图" width="100%" />
</div>

<details>
<summary><strong>查看 Mermaid 流程架构</strong></summary>

```mermaid
flowchart LR
  A[三维开放世界<br/>Three.js PBR + 分块流式加载] --> B[物理引擎<br/>Rapier3D 120Hz CCD]
  B --> C[FMCW 雷达与多 IMU<br/>three-mesh-bvh + 11 种扫描模式]
  C --> D[SLAM 算法模块<br/>7 种内置 / 本地桥接子进程]
  D --> E[建图与指标评估<br/>ATE / RPE / Surfel / 多格式导出]
```

</details>

### 算法与接口支持矩阵

| 类别 | 算法 / 接口 | 运行环境 | 验证状态 |
|---|---|---|---|
| **内置实时 SLAM 算法** | Point-to-Point ICP、Point-to-Plane ICP、Doppler IRLS 自运动估计、几何+Doppler 联合优化、Doppler 动态点剔除、LiDAR-IMU 耦合融合、子图+回环 PGO | TypeScript（浏览器本地，真值零泄漏） | **已实现并通过单元测试** |
| **已验证外部算法桥接** | `bridge/bridge_server.py`（仅绑定 `127.0.0.1`、Bearer Token 鉴权、严格 `Origin` 白名单、`shell=False` 子进程隔离、40B 二进制流）+ `bridge/sample_external_slam.py` | Python 3.9+ 标准库 | **已实现并通过集成测试** |
| **多语言适配器模板** | C++ 二进制协议示例（`bridge/example_cpp_adapter.cpp`）、ROS2 bag 解析脚本（`bridge/ros2_bag_adapter.py`）、Docker 配置（`bridge/Dockerfile`） | C++17 / ROS2 / Docker | **已提供（本地自行编译）** |
| **待接入外部生态** | FMCW-LIO、FAST-LIO2、KISS-ICP | 本地科研工作站 | **计划中 / 提供接入文档** |

---

## 快速开始

### 环境要求

- **Node.js 18+**（自带 `npm`）
- **Python 3.9+** *（可选，仅在使用本地外部算法桥接时需要）*

### 1. 三条命令启动软件

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
npm install && npm run dev
```

在浏览器打开 **[http://localhost:3000](http://localhost:3000)**，点击右上角 **Drive Mode（进入驾驶模式）** 即可直接使用 `W/A/S/D` 或手柄驾驶扫描，全程无需任何 API Key。

### 2. 可选：运行自动化测试与校验

```bash
# 运行核心数学、Rapier3D 物理碰撞与 11 种扫描模式单元测试（28 项）
npx tsx --test src/core/*.test.ts

# TypeScript 严格类型检查与生产构建
npm run lint && npm run build

# 校验开源资产清单
node scripts/fetch_assets.mjs --verify-only

# 运行本地桥接安全与真实子进程执行集成测试（5 项）
python3 bridge/test_bridge.py
```

### 3. 可选：启动安全加固本地外部算法桥接

```bash
python3 bridge/bridge_server.py --port 8765
# 将终端打印的临时 FMCW_BRIDGE_TOKEN 粘贴至 FMCW-Sim -> Bridge 页面即可连接
```

### 平台适配说明

- **Linux（Ubuntu 20.04/22.04/24.04）：** 原生完整支持前端仿真、Python 桥接、C++ 适配器与 ROS2 Humble/Jazzy 数据流。
- **Windows 10/11：** 可在 PowerShell 或 Git Bash 中直接运行 `npm install && npm run dev`；如需运行 C++ / ROS2 外部算法，推荐配合 **WSL2（Ubuntu）** 连接 `http://127.0.0.1:8765`。
- **macOS（Apple Silicon / Intel）：** 原生支持 WebGL2、Rapier3D 与 Python 桥接服务。

---

## 文档导航

| 文档 | 内容说明 |
|---|---|
| [快速入门（Getting Started）](docs/getting-started.md) | 环境安装、首次驾驶体验与键鼠/手柄快捷键 |
| [用户指南（User Guide）](docs/user-guide.md) | 实验模式 A–E、三视口切换、日夜天气与驾驶录制 |
| [场景编辑器（World Editor）](docs/world-editor.md) | 9 类预设世界、自定义 GLB/OBJ 模型与 OSM GeoJSON 导入 |
| [物理仿真与防穿模（Physics Simulation）](docs/physics-simulation.md) | 120 Hz Rapier3D 刚体动力学、CCD 防穿模、三维几何一致性与全部 9 组碰撞实机演示 |
| [传感器设计器（Sensor Designer）](docs/sensor-designer.md) | 视场角、噪声、1550nm/905nm 反射率与 FMCW 拍频 FFT 配置 |
| [扫描模式手册（Scan Pattern Guide）](docs/scan-patterns.md) | 11 种物理扫描机制数学模型与自定义 CSV 规范 |
| [数据集指南（Dataset Guide）](docs/datasets.md) | PCD/PLY/CSV/BIN/TUM 导入、字段审计与 Surfel 面元重建 |
| [算法接入指南（Algorithm Integration）](docs/algorithm-integration.md) | 本地桥接安全机制、Bearer 鉴权与 Python/C++/ROS2 接入 |
| [接口规范（API Reference）](docs/api-reference.md) | 40 字节二进制点云协议、子进程 JSON 协议与核心类型定义 |
| [开发者指南（Developer Guide）](docs/developer-guide.md) | 代码架构、开源资产管线、测试体系与演示素材录制 |
| [常见问题（Troubleshooting）](docs/troubleshooting.md) | 渲染画质档位、WSL2 端口转发与桥接连接排查 |

---

## 开发路线图

### 已实现（Implemented）
- [x] 9 类公里级 PBR 三维世界（分块流式加载、可通行立交桥、中空隧道与可进入停车楼）
- [x] 地面车辆与 6-DOF 无人机统一的 Rapier3D 120Hz 刚体物理与碰撞检测（支持键盘与游戏手柄）
- [x] 基于 `three-mesh-bvh` 的 4D FMCW / ToF 物理射线求交与多 IMU 惯导仿真
- [x] 交互式 LiDAR 传感器设计器（11 种扫描机制、14 套预设、自定义 CSV/JSON、单回波 FMCW Radix-2 FFT）
- [x] 7 种内置模块化 SLAM 算法（真值零泄漏）与锁定观测基准对比套件
- [x] 数据集中心（模式 A–E、缺失字段诚实审计、PCA Surfel 重建与虚实融合重扫描）
- [x] 安全加固本地外部算法桥接（`127.0.0.1`、Bearer Token、严格 `Origin` 白名单、`shell=False` 子进程执行）

### 实验性功能（Experimental）
- [ ] 可选 CC0 Poly Haven / ambientCG 高清资产缓存拉取脚本（`scripts/fetch_assets.mjs`）
- [ ] OpenStreetMap GeoJSON 建筑导入器（`importOsmGeoJsonToObjects`）
- [ ] ROS2 bag（`.db3` / `.mcap`）流式解析脚本（`bridge/ros2_bag_adapter.py`）

### 未来计划（Planned）
- [ ] FMCW-LIO、FAST-LIO2、KISS-ICP 开箱即用外部适配器
- [ ] 多激光雷达与相机-雷达联合外参标定基准
- [ ] WebSocket 实时遥测推流与公开在线体验部署
- [ ] 基于 WebGPU Compute Shader 的百万点/秒级实时射线追踪后端

---

## 参与贡献

热忱欢迎机器人开发者、SLAM 研究者、三维美术与传感器工程师共同建设 FMCW-Sim！欢迎提交：

- **SLAM 算法与外部桥接适配器**（TypeScript、Python、C++、ROS2）
- **新型激光雷达扫描机制与噪声预设**（自定义 CSV 时序与硬件近似模型）
- **开源许可三维模型与场景**（CC0 / MIT 协议 GLB/OBJ 建筑、车辆与道路资产）
- **实测数据集样例、基准场景与自动化测试用例**

提交 [Pull Request](https://github.com/Hsief/FMCW-simulator/pulls) 或 [Issue](https://github.com/Hsief/FMCW-simulator/issues) 前，请参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [行为准则](CODE_OF_CONDUCT.md)。

---

## 致谢

本项目由 **[@Hsief](https://github.com/Hsief)** 发起并维护。

### 实际使用的核心开源库
- [Three.js](https://threejs.org/) — WebGL 三维 PBR 渲染引擎
- [Rapier3D](https://rapier.rs/)（`@dimforge/rapier3d-compat`）— 跨平台 Rust/WASM 三维刚体物理引擎
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) — 高性能三角面 BVH 空间射线加速结构
- [React](https://react.dev/)、[Vite](https://vite.dev/) 与 [Tailwind CSS](https://tailwindcss.com/) — 交互式科研工作台界面

### 参考项目、开源资产库与目标生态
- [Poly Haven](https://polyhaven.com/) 与 [ambientCG](https://ambientcg.com/) — `assets/manifest.json` 引用的 CC0 协议 PBR 贴图与 HDRI 环境光资源
- [CARLA](https://carla.org/)、[Open3D](https://www.open3d.org/) 与 [HELIOS++](https://github.com/3dgeo-heidelberg/helios) — 开放世界驾驶仿真与科研激光扫描设计理念参考（*非内嵌依赖*）
- [FMCW-LIO](https://github.com/tiev-tongji/FMCW-LIO) — 目标外部四维多普勒 SLAM 生态（*计划接入适配器*）

---

## 开源许可证

本项目采用 **[MIT License](LICENSE)** 开源协议（Copyright (c) 2026 Hsief）。在遵循 MIT 协议条款的前提下，您可以自由使用、修改、分发并将 FMCW-Sim 用于学术研究、个人项目及商业应用。

---

## Star History

<div align="center">
  <a href="https://star-history.com/#Hsief/FMCW-simulator&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" width="85%" />
    </picture>
  </a>

  <br /><br />

  ### **If you find FMCW-Sim useful, consider giving it a star!**
</div>
