# 入门驾驶与体验模式

## 2. 初始驾驶与 Doppler 显示

### 2.1 驾驶与录制操作流程

1. 打开工作台，等待 Bistro 模型加载完成。载入失败页有 **重新加载** 和 **打开轻量城市场景**；后一项会切到 `large_city`。
2. 确认左下角显示 **暂停**，表示仿真正在运行；如果显示 **运行**，点击一次。页面运行不代表车辆自动有速度：没有巡航、键盘或手柄输入时，车辆可以静止。
3. 点击画面空白处，让焦点离开输入框。短按 `W` 观察车速从零变大，按 `A/D` 转向，松开后用 `Space` 制动。先确认位置和速度改变，再观察速度着色。
4. 点击左下 **点云** 显示测量点；Bistro 体验模式初始主要展示三维场景，点云可能默认关闭。点击 **盲驾** 会隐藏真实网格并开启 Doppler 点云；再次点击恢复三维场景。
5. 点击顶部 **采集**，驾驶几秒，再点击 **停止 (帧数)**。停止采集会暂停仿真，并保存完整序列。
6. 点击 **保存**，选择 **保存完整 4D 序列数据集 (.fmcw4d.json · N帧)**。在浏览器下载列表确认文件完成，而不只看网页上的下载提示。
7. 点击 **打开科研数据集中心管理已录数据**，检查帧数、点数、Doppler/IMU 字段和本地保存状态。点击 **启动模式 A：观测序列回放** 可以重放原观测。

该流程采集的是本次运动中的传感器观测和仿真参考状态。速度颜色由每个点的有符号径向速度产生；平台速度仪表与点的 Doppler 不是同一个量。静止背景对移动平台也会产生非零径向速度，视线横向的点可能接近零。

### 2.2 键盘与手柄控制

| 输入 | 当前实现的作用 | 条件与细节 |
|---|---|---|
| `W` / `↑` | 油门、向前运动输入 | 需要物理驾驶已启用且仿真运行 |
| `S` / `↓` | 制动或倒车 | 当前前向速度大于 0.6 m/s 时制动；不大于 0.6 m/s 时给倒车输入 |
| `A` / `←` | 左转向输入 | 与 `D` 同时按下会相互抵消 |
| `D` / `→` | 右转向输入 | 无人机使用其控制器将转向输入转为姿态/偏航控制，并非独立“横滚快捷键” |
| `Space` | 手刹/制动输入 | 驾驶期间阻止浏览器页面滚动 |
| `E` | 上升输入 | 主要用于无人机 |
| `Q` | 下降输入 | 主要用于无人机 |
| `C` | 循环相机 | 第三人称 → 第一人称 → 雷达视角 → 俯视 → 全景，再返回第三人称 |
| `R` | 重置载体到该场景默认起点 | 清空碰撞计数并停止路线巡航；录制期间不执行。不是“回到最近一次点击的传送点” |
| `Esc` | 退出科研模式中的驾驶 | 同时暂停仿真；体验模式不会用此键退出整个应用 |
| `Alt+K` | 打开/关闭 **快速操作** | 打开时自动暂停；关闭后需点击 **运行** 继续 |
| `Shift` | 无独立加速功能 | 当前驾驶输入没有读取 Shift；不应将旧说明中的 boost 当作现有功能 |

焦点位于输入框、文本框、下拉框、可编辑文本或打开的对话框时，驾驶快捷键被屏蔽；按住 Alt/Ctrl/Meta 也不会成为驾驶输入。窗口失焦或标签隐藏时会清除按键状态，避免恢复页面时持续施加未释放的油门输入。

HTML5 手柄使用第一个可用设备：左摇杆横轴转向，RT 为油门，LT 为制动/倒车，A 或 B 键为手刹，右摇杆竖轴控制上升/下降。横轴死区 0.12，扳机阈值 0.08，右摇杆竖轴阈值 0.15。浏览器通常需要先在手柄上按一次实体按钮才能看到设备。键盘与手柄输入合并，当前手动输入会暂时覆盖自动巡航；松开后巡航可继续，不等同于点击“停止巡航”。

### 2.3 顶部和底部按钮一览

| 按钮/区域 | 用法与结果 |
|---|---|
| **体验 / 科研** | 体验为全屏驾驶；科研提供工作台、传感器、数据集、算法和导出。切换模式时若正在录制，会先结束并保存该次录制 |
| 场景下拉框 | 按“山路 · 立体环线 / XL · 大场景 / 紧凑场景 / 开放世界”分组；选择后重建场景、清除当前路线/挑战并重置运行状态 |
| **载体模型** | 选择测绘车、六旋翼无人机、移动机器人、手持扫描仪、四足机器人、测绘背包或自定义四足底盘 |
| 视角下拉框/快捷条 | **第一人称、第三人称、雷达视角、自由视角、俯视**；下拉框还有 **全景**。`C` 的循环不含 `free_fly`，自由视角要从菜单选 |
| **盲驾** | 切换真实场景显隐，开启实时点云并使用 Doppler 色；进入时点大小设为 0.42，退出设为 0.28 |
| **双雷达** | 打开/关闭两雷达比较窗口，参数详见传感器章节 |
| **设路线 / 路线 (N) / 巡航 (i/N)** | 打开路线规划窗，按钮文字随航点数与巡航状态变化 |
| **挑战** | 打开六项挑战列表；每项用 **开始挑战** 启动 |
| **采集 / 停止 (N)** | 开始全量录制、停止并归档；保存进行中暂时不可点击 |
| **保存** | 打开数据保存菜单，包括完整序列、单帧、地图、轨迹、IMU、项目快照 |
| **白天 / 黄昏 / 夜间** | 依次循环环境时段，主要影响视觉光照 |
| **分享** | 复制配置分享链接，或导入/导出工程 JSON |
| **FPS / PERF** | 查看实际渲染率、物理/扫描/SLAM 耗时、BVH、资产加载与可用时的 JS 堆占用 |
| **EN / 中文** | 切换界面语言 |
| 底部 **运行 / 暂停** | 开始或停止时间推进，不会自动改变已经保留的点云 |
| 底部 **重置** | 与 `R` 对应的载体重置 |
| 底部 **点云 / 建图 / 射线 / 多普勒 / 碰撞体** | 分别切换实时点、累积地图、扫描射线、Doppler 向量、物理碰撞调试层 |

速度卡显示三维速度模长的 km/h 与 m/s、光心高度 Z 和当前回波数。24 格 `DOPPLER SPECTRUM` 是 ±18 m/s 的直方统计；它和点云图例的固定 ±6 m/s 色域不同，不应将二者的范围视为同一个设置。`WEBGPU Ready (Reserved)` 是能力预留提示，不表示当前扫描已由 GPU 计算。

<figure class="screenshot"><button type="button" aria-label="放大：体验模式：先确认平台速度与位置变化，再检查 Doppler。此图为真实运动后的暂停帧。"><img src="images/driving-recording.jpg" alt="体验模式：先确认平台速度与位置变化，再检查 Doppler。此图为真实运动后的暂停帧。" loading="lazy" width="1363" height="936"></button><figcaption>体验模式：先确认平台速度与位置变化，再检查 Doppler。此图为真实运动后的暂停帧。 </figcaption></figure>
## 3. 自动巡航、山路与挑战

### 3.1 自定义路线：画点 → 定速 → 巡航

1. 在体验模式点击 **设路线**。
2. 可直接点击二维地图添加航点，也可点 **在 3D 画面点选**，再点击三维地面。三维点选期间顶部显示已放置点数，并提供 **撤销**、**完成点选**。
3. 点击 **撤销** 删除最后一个点，**清空** 删除全部航点并停止巡航。地图显示已过点、当前目标点、路线长度和待命/到达状态。
4. 也可使用一键预设。山路是 **山路起伏环线**；XL 提供 **长距离直行**、适用时的 **北侧大环线**；紧凑场景为 **主通道直行**；其他场景按类型提供 **直线巡航 (240m)**、**变道绕行**、**街区闭环**、**大道折线巡航**、**S型曲线测试**。
5. 设定 **目标速度**，决定是否勾选 **闭环循环巡航**。至少有一个点时，才能点击 **开始沿路线物理自动驾驶 (Rapier3D)**。
6. 巡航使用真实油门、制动与转向力，需自行选择无障碍路线；画出的直线不是道路规划或自动避障保证。途中可采集数据。按 WASD 可暂时接管，点击 **停止巡航** 才会关闭巡航状态；非闭环路线到达终点会自动驻停。

| 路线参数/按钮 | 默认与范围 | 解释 |
|---|---|---|
| 目标速度 | 加载场景时取场景/载体速度；Bistro 初始 3 m/s | 滑杆下限 0.5 m/s；车/无人机上限 24 m/s，其他载体上限为该载体默认速度；步长 0.1 |
| 闭环循环巡航 | 初始关闭；载入闭环模板时开启 | 末航点返回首航点 |
| **全场 / 跟随** | XL/山路默认全场 | 全场适合选长路线，跟随适合细调；靠近蓝色通路线时可吸附 |
| 无人机航点高度 | 普通场景初始 14 m；室内/山路根据净空设定 | 普通场景 6–40 m，步长 2；有顶棚/山路下限 0.8 m，步长 0.1；车库上限 2.2 m，其他有顶棚场景上限 5 m |
| 自选点离地高度 | 山路无人机使用 | 基于选中地面的真实高度加离地高度，而非把所有山路航点放在同一世界 Z |

山路界面的高程图可点击跳到对应坡段。跳转会重置轨迹与时间，以免把瞬间位移视为里程计或 IMU 激励；录制时禁止跳转。URL 的 `?scene=alpine_pass&cruise=1` 或 `?scene=ridge_loop&cruise=1` 可进入山路预设巡航。

### 3.2 六项挑战的真实判定条件

进入 **挑战 → 开始挑战** 会设置指定场景、载体、起点和图层。已开始的横幅显示进度、里程、覆盖格数、碰撞、时间和有参考时的 ATE。可用 **重开 / 再试一次** 重启，用 `×` 退出挑战。

| 挑战 | 场景 / 载体 | 实际目标与时限 |
|---|---|---|
| 纯点云盲驾 | `large_city` / 车 | 120 s 内累计行驶 150 m，碰撞不超过 3 次；初始隐藏环境网格 |
| SLAM 闭环定位挑战 | `large_city` / 车 | 180 s 内依次经过 `(115,-4)`、`(115,115)`、`(0,115)` 三个检查点；每点接受距离为 22 m，然后返回起点 20 m 内 |
| 退化隧道穿越 | `tunnel` / 车 | 120 s 内沿起点 +X 方向推进 240 m，碰撞不超过 5 次；判定使用前进量，不是来回累积里程 |
| 无人机空域探索 | `large_city` / 无人机 | 150 s 内扫描到 30 个不同的 20×20 m XY 网格；初始高度 22 m |
| 限时环境建图挑战 | `large_city` / 车 | 90 s，目标 45 个 12×12 m XY 网格。当前代码到时若已扫描至少一个格，也结束为 completed；是否达到 45 格需结合进度读数判断 |
| 多传感器配置对比挑战 | `large_city` / 车 | 150 s 内累计 100 m；可切换 `mech_360_32`、`solid_state_fmcw`、`livox_avia_style`，保存真实点数/覆盖/碰撞/ATE 记录 |

覆盖是已扫描到的离散 XY 网格数，代码对回波做抽样统计，并不是完整表面积或三维可见体积百分比。碰撞数来自显著物理接触事件，不是唯一事故次数；持续顶墙可累计多个事件。挑战的“闭环”描述驾驶路线，不代表选中的算法一定做了回环检测或全局优化。切换挑战传感器会重新开始当前传感器计量阶段，不能将这一功能代替严格固定输入的批量消融。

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
