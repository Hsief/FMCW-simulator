# 科研工作台

<figure class="screenshot"><button type="button" aria-label="放大：科研工作台：左侧配置世界和传感器，中间检查观测，右侧查看评价，底部回看帧与曲线。"><img src="images/research-workbench.jpg" alt="科研工作台：左侧配置世界和传感器，中间检查观测，右侧查看评价，底部回看帧与曲线。" loading="lazy" width="1363" height="936"></button><figcaption>科研工作台：左侧配置世界和传感器，中间检查观测，右侧查看评价，底部回看帧与曲线。 </figcaption></figure>
## 1. 科研模式的入口和工作流程

从体验模式切换到科研模式后，先停下驾驶，确认左上实验模式，再设置场景、传感器和算法。需要直接打开科研界面时，可以在应用 URL 查询参数中加入 `mode=research`；已有查询参数时使用 `&mode=research`。工具栏中可切回「体验模式」。

科研顶部导航实际包含「仿真工作台」「传感器设计」「数据集」「算法中心」「实验评估」「桥接导出」「文档」。离开工作台进入其他页面会暂停仿真；正在录制时会先结束并保存录制。工作台左右面板可以用顶部两个面板图标收起或展开。窄窗口下，打开一侧可能收起另一侧；缺少面板不代表功能消失。面板边缘可拖动调宽，底部时间轴可调高，双击边缘恢复初始大小。

第一次可复现的小实验建议按以下顺序执行：

1. 在「世界与场景」选择实验场景和随机种子，保留一个明确的种子值，例如默认 `2026`。
2. 在「传感器设计」选择 FMCW 模态、扫描机制和点数，点击「应用并返回三维仿真」。这个按钮会重置仿真并立即生成 F0。
3. 在右侧「算法与参数」选择内置算法，设置参数后点击「重置」。算法切换本身会重置；只改参数不会自动创建新求解器实例。
4. 先「单步」两三帧，确认载体移动、点云有回波、Doppler 色标和 IMU 流符合预期，再点「运行仿真」。
5. 通过「实时评价」查看误差、退化与耗时，通过时间轴回看某帧。要公平比较多算法，请使用「实验评估」的锁定观测批量实验。

**配置何时生效。** 工作台的 LiDAR 表单更新当前配置，后续新扫描会读取它；IMU 模拟器和 SLAM 求解器在重置时按配置创建。不得一边运行一边改频率或噪声后，把整条轨迹视为单一条件的结果。改完传感器、IMU 或求解器设置后重置，是本版最明确的实验起点。传感器设计器的几何控件直接更新共享 LiDAR 配置；「应用并返回」负责回到工作台并重置，并不是一个独立的草稿提交机制。

### 1.1 五种实验模式：来源、真值与解释边界

| 界面名称 | 字段值 | 输入和实际行为 | 适用范围 |
|---|---|---|---|
| 模式 E · 全合成仿真 | `synthetic_sim` | 在当前合成/加载的三维场景中，从轨迹或物理驾驶状态生成 LiDAR 和 IMU；默认模式。 | 对模拟器内部运动和点标签可提供 `exact_gt`；精确的是该仿真模型内的真值。 |
| 模式 A · 真实数据回放 | `real_replay` | 使用当前数据集每帧的原始点和 IMU；不重新向当前三维场景发射这些点。没有数据时转到数据集页提示导入。 | 参考轨迹质量由数据集决定。未提供真实参考时 ATE/RPE 为 N/A。 |
| 模式 B · 真实数据扰动 | `real_perturbation` | 回放数据集中心已生成的扰动版本；工作台回放代码与 A 相同。 | 先在数据集中心生成扰动副本；切换为 B 不会自动修改原始观测。 |
| 模式 C · 重建与重扫描 | `reconstruct_rescan` | 以已重建 surfel 世界为扫描几何，当前轨迹重新发射射线；不叠加常规静态场景对象。 | 输出是从重建表面产生的新合成观测。新轨迹可有精确仿真真值，但不能将其视为原实测世界几何无误差。 |
| 模式 D · 虚实融合 | `mixed_reality` | 在重建 surfel 世界中加入当前自定义对象里的动态对象，重新生成观测。 | 静态基础来自重建，运动对象是合成；用于研究动态干扰。它不是把两份原始点云简单拼起来。 |

C/D 需要先成功重建世界；没有 surfel 时可能没有有效静态回波。原始数据中的孔洞、遮挡和重建误差不会因为「重扫描」自动消失。A/B 改 LiDAR 采样参数不会重新生成导入点；每帧 `dt` 仍采用相邻数据帧时间差。C/D 使用的是新模拟轨迹而非自动复刻导入数据轨迹。

工作台和批量内置算法在初始化时接收初始位姿。全合成批量比较明确给各算法**同一个精确初始位姿先验**，随后 `processFrame()` 只接收扫描、IMU、时间和标定，不接收后续真实位姿、真实速度或动态标签。这是“真值隔离”要同时报告的边界；不能将实验描述为完全未知初始位姿的定位任务。

### 1.2 运行、时间轴、日志与重置

| 控件 | 具体操作 | 实际作用和注意事项 |
|---|---|---|
| 运行仿真 / 暂停；底部运行 / 暂停 | 启停同一个运行状态 | 暂停停止推进新仿真帧；保留当前历史。 |
| 单步 / 底部向前一步图标 | 建议先暂停，再点击一次 | 生成/处理下一帧；不是把历史帧索引加一。 |
| 顶部重置 | 重新开始实验 | 顶部处理器会退出驾驶再重置；底部重置直接调用重置函数。 |
| 播放倍速 | `0.25× / 0.5× / 1× / 2× / 4× / 8×`，默认 1× | 改调度速度，不改扫描物理 `dt=1/scanRateHz`；重场景可能无法达到标称墙钟倍速。 |
| `F i/n` 时间轴 | 拖到已计算的帧 | 自动暂停，改变显示帧；**不回滚求解器、随机数或物理状态**，继续运行接着计算最新状态。 |
| 实验曲线 | 切到底部四个小图 | 显示 ATE 3D 位置误差、平均 Doppler 残差、6×6 最小特征值、单帧求解耗时。 |
| 控制台 | 查看消息 | 包括初始化、运行、指标、警告、错误、回环事件；可见列表保留最近 60 条。 |
| 折叠/展开底部面板 | 点击右端箭头 | 收起曲线和日志，保留运行与时间轴横条。 |

F0 在重置时立即计算，因此即使尚未按运行也会出现点云。F0 没有之前一个扫描周期的 IMU，首帧 RPE 也没有前一帧配对；应从后续帧观察惯导融合的稳定状态。实时物理驾驶的画面历史采用最多 **361 帧**的滚动窗口；非驾驶合成与数据回放的 `recordedFrames` 持续追加。右侧摘要对当前保留的整个记录数组统计，并不因为拖动时间轴而只统计到所选帧。残差直方图和部分单帧值则跟随选中帧。完整录制保存与这个画面窗口是不同路径，见录制章节。

## 2. 视口、图层与点云配色

### 2.1 主图和图层按钮

完整 WebGL 研究视口顶部提供如下控件。若电脑没有可用 WebGL2，程序会使用软件画布，工具栏较少；见本节最后的说明。

| 名称 | 字段 / 默认 | 操作与用途 |
|---|---|---|
| Camera Mode | `cameraMode='god'` | 上帝视角 `god`、第三人称 `third_person`、第一人称 `first_person`、雷达视角 `lidar_view`、俯视地图 `top_down`、自由漫游 `free_fly`。它改变观看相机，不改变传感器安装位姿。 |
| Scene Display Mode | `sceneMode='solid'` | PBR `solid`、X-Ray `translucent`、Wire `wireframe`、Off `hidden`；Off 用于隔离点云显示，场景仍参与物理测量。 |
| Visual Quality Tier | `qualityTier='high'` | 低/中/高/极致；调整视觉像素比、阴影等，不减少 LiDAR 物理射线。 |
| Point Color Mode | `colorMode='doppler'` | Doppler、高度 Z、距离 R、强度 I、时间 Δt、残差。每种颜色含义不同，截图应保留模式说明。 |
| 点云 | `showLiveScan=true` | 当前帧扫描点。 |
| 地图 | `showAccumulatedMap=true` | 当前内置算法返回的累积地图，不等于已实现地图几何评分。 |
| 射线 | `showScanRays=false` | 抽样射线路径用于观察发射/命中，显示线数不是总发射光束数。 |
| 多普勒 | `showDopplerField=false` | 径向速度线段。绘制对部分点抽样、跳过 ToF 和绝对速度不超过 0.35 m/s 的点；不是全三维速度矢量场。 |
| GT / EST | 默认都开启 | 控制真值/参考轨迹和估计轨迹。没有参考轨迹时不制造 GT。 |
| Phys | `showPhysicsColliders=false` | Rapier3D 碰撞体调试线框，便于查碰撞几何。 |
| 3-View | `multiViewportMode='single'` | 切到 `triple_split`：主视口 + 当前帧点云俯视 + SLAM 地图/轨迹。 |
| 测距 | `measureMode=false` | 暂停并退出驾驶后依次选点 A、B，显示 3D 距离和 ΔX/ΔY/ΔZ；第三次点击开始新的一对。再点按钮或关闭标记退出。 |
| PNG | — | 导出 WebGL 画布 `fmcw_studio_<scene>_f<frame>.png`。它只导出画布，不包含 DOM 工具栏、面板和 DOM 速度色标；带色标的完整界面图请用浏览器截图。 |
| 全屏 / 退出 | `zenMode` | 收起侧栏和底部面板，扩大工作视口；这里是应用内布局切换。 |

「测距」实际对可见当前点云、静态场景和地形做射线拾取，得到场景距离；它不是传感器噪声标定器。动态目标或累积地图不在此拾取列表里。视觉相机移动不会使载体产生速度，不能用转动相机代替让平台运动。

「快速操作」（Alt+K）先暂停仿真，可快速选择「仅三维场景」「多普勒点云」「俯视累积地图」「单步运行」「保存工程配置」。其中三种视图是组合修改相机和图层；它们不会重新采样当前物理帧。关闭快速操作后点运行才继续。

### 2.2 Doppler 色标和其他颜色模式

主图、软件主视口和三分屏 Aux 点云的 Doppler 色图共享固定范围：**−6 m/s 为蓝色，0 为白色，+6 m/s 为红色；超过 ±6 只在颜色上饱和，不截断导出速度。无 Doppler 测量用灰色并标识无测量。** 动态类别不会把点强行涂橙红。选择「接近为负」时蓝色通常对应距离减小；选择「接近为正」时物理含义反转，但负蓝正红的数值配色不变。箭头方向会按符号约定还原为物理距离变化方向。

径向速度是目标相对雷达沿视线的速度。平台向前行驶时，前方静态墙也会出现负速度；横向快速移动的目标可能恰好径向速度很小。因此“蓝色是静态、红色是动态”是错误读法；点颜色也不是物体完整速度大小。若一帧所有有效点的径向速度均为负，整帧蓝白是合理结果，没有必要为了颜色丰富添加红点。

| 其他模式 | 当前映射 | 解释边界 |
|---|---|---|
| 高度 Z | `colorTurbo((point.z+2.5)/18)` | 使用点的传感器坐标 Z，不是直接使用世界海拔。 |
| 距离 R | `colorTurbo(1-min(1,range/110))` | 110 m 是显示归一化尺度，不是当前传感器的最大量程。 |
| 强度 I | 由 intensity 线性缩放再截断 | 显示回波强度代理量，不是照片的 RGB 色值。 |
| 时间 Δt | `timeOffset/scanPeriod` | 主视口当前调用传入 0.1 s 的显示尺度；非 10 Hz 时不能据色条反推精确时偏，应读导出 `timeOffset`。 |
| 残差 | 非动态预测点按 `residual/1.5` 映射；预测动态点突出显示 | 是算法相对于静态 Doppler 模型的残差/预测结果，不是原始测得速度，也不是 GT 标签。 |

三分屏上方是传感器坐标的点云俯视图（+X 向屏幕上、+Y 向屏幕左）；下方是世界坐标中的地图和 GT/EST/EXT 轨迹。上图缩放默认范围 85 m，每次改变 20 m，限制 30–180 m；下图地图缩放默认 1，按 1.35 倍缩放，限制 0.35–4。这些操作只改变显示。

无 WebGL2 时，软件主视口提供放大、缩小、跟随载体、适用场景的俯视/三维切换和实时点云按钮；完整 WebGL 工具栏中的 PNG、测距、相机菜单不一定出现。可用「快速操作」切换预设视图，科研配置、物理测量、录制和导出仍可使用。不应将缺少 WebGL 工具栏误判成没进入科研模式。

### 2.3 双雷达比较与设计器 A/B 不是同一个功能

科研顶栏的「双雷达同步对比」打开 Sensor A/B BEV 弹窗。A 是主传感器，B 可选 ToF 32 线、Risley、固态 FMCW、128 线机械和 Aeva 风格条目。B 的回波是实际调用扫描引擎计算的；目前这个更新在**物理驾驶分支**里执行，所以要进入驾驶并运行才持续获得新 B 帧。普通轨迹仿真或历史回看不保证同步更新 B。

这个旧弹窗目前使用独立的颜色实现：FMCW 归一化范围 ±12 m/s，ToF 使用距离相关绿蓝色，和主图 ±6 m/s 色标不同。弹窗的平均 Doppler 数字也不是正式全点平均统计：它只累计落在画布内的点，再除以整帧点数。因此适合交互检查形状和覆盖，不宜用它制作统一色标的定量比较图。正式径向速度判断请使用主图固定色标与导出点值。

传感器设计器里的「同步扫描对比 A/B」则只比较两个**名义发射角度/时间表**：B 复制 A 的其他配置，仅改变扫描机制，没有第二个真实场景回波求交。这两种 A/B 需要在图注里明确区分。

[S01]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx
[S02]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RELEASE-v1.0.0.md
[S03]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_release.py
[S04]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_preview.py
[S05]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/CMakeLists.txt
[S06]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/package.json
[S07]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bun.lock
[S08]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/PlayModeHud.tsx
[S09]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1196-L1410
[S10]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/Viewport3D.tsx
[S11]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/routePlanner.ts
[S12]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L910-L1077
[S13]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/challenges.ts
[S14]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/world.ts
[S15]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/carriers.ts
[S16]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/LeftConfigPanel.tsx
[S17]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/backends.ts
[S18]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DatasetCenterView.tsx
[S19]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/algorithm-integration.md
[S20]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/ExportAndAdapterView.tsx
[S22]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DrivingHudOverlay.tsx
[S23]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1078-L1193
[S24]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/datasets.md
[S25]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1889-L2045
[S26]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/dataset.ts
[S27]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/README.md
[S28]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/requirements.txt
[S29]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/backends.py
[S30]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bridge/bridge_server.py
[S31]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/.github/workflows/release-v1.yml
[S32]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/run_fmcw_lio.py
[S33]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/AlgorithmHubView.tsx
[S34]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/cli/dataset.cpp
[S35]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RESEARCH_KIT.md
[S36]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/StudioTools.tsx
[S37]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/MotionCapturePanel.tsx
[S38]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/motionComparison.ts
