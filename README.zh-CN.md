<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

**交互式 FMCW 激光雷达仿真与里程计研究工作台。** 驾驶或飞行搭载传感器的平台，观察距离与带符号径向速度，录制序列、比较扫描方式，并将观测送入参考算法或真实上游估计器。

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
  <img src="https://img.shields.io/badge/Three.js-PBR-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20CCD-F97316?style=flat-square" alt="Rapier3D" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p>
  <a href="README.md"><strong>English</strong></a> | <strong>简体中文</strong>
</p>

<p><a href="#启动工作台"><strong>安装</strong></a> · <a href="#第一次驾驶与采集"><strong>驾驶与采集</strong></a> · <a href="https://hsief.github.io/FMCW-simulator/tutorial/index.html"><strong>使用手册</strong></a> · <a href="https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0"><strong>v1.0.0 发布版</strong></a></p>

</div>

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
