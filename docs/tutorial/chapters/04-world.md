# 场景与载体

## 4. 场景、载体、环境与世界编辑

### 4.1 21 个场景预设

默认尺寸是米制场景边界或程序化生成范围，不等于所有区域都有同样密度的障碍物。山路的场景包围尺寸与路线总长度不同；云岭约 6.97 km、松溪约 4.36 km 是路线长度。紧凑网格和 XL/山路场景的尺寸由模型决定，左侧尺寸控件不支持对其任意缩放。

| 场景名称 | ID | 默认宽 × 长（m） | 默认巡航（m/s） | 场景用途 / 特点 |
|---|---|---:|---:|---|
| Bistro · 写实街区 | `bistro_exterior` | 112 × 118 | 3 | 带纹理的三维街区，激光扫描与碰撞使用场景的三角网格。 |
| 云岭 · 高山发卡弯 | `alpine_pass` | 5412 × 4098 | 11 | 沿峡谷发卡弯爬升，穿过落石防护廊，沿山脊返回谷底。斯帕路线改编，合成高程。 |
| 松溪 · 丘陵连弯 | `ridge_loop` | 3114 × 3344 | 10 | 穿越林地与起伏丘陵，连续反向弯连接坡顶与坡底。匈牙利路线改编，合成高程。 |
| P02 · 地下停车场 | `garage_p02` | 48.4 × 18 | 2 | 沿地下车道穿过两排列柱，扫描停放的车辆、吊牌和顶棚管道。 |
| W01 · 物流仓库 | `warehouse_w01` | 48 × 26 | 2 | 沿主通道扫描多层货架、托盘、纸箱和叉车，观察横向通道的遮挡变化。 |
| C03 · 集装箱货场 | `freight_c03` | 58 × 36 | 2 | 穿过露天集装箱堆场，扫描波纹箱壁、门锁和龙门吊。 |
| T04 · 廊道与架空线试验场 | `gallery_t04` | 160 × 44 | 2 | 从装卸区穿过架空线和隧道，比较重复支架、平直廊道与不对称地标的回波。 |
| XL · 城市路网 2 km | `urban_xl` | 2000 × 1000 | 10 | 东西主干道与十一个南北路口，可沿北环路返回，或横穿南侧街区。 |
| XL · 地下车库 600 m | `garage_xl` | 600 × 260 | 4 | 地下长车道、五条横通道与重复柱网，适合长时间室内定位。 |
| XL · 物流中心 600 m | `warehouse_xl` | 600 × 260 | 4 | 跨库区穿行，可由多条联络通道进入北侧或南侧走廊。 |
| XL · 集装箱港 2 km | `port_xl` | 2000 × 800 | 9 | 九条横向通路连接五条货运干道，经堆场和起重机驶向码头。 |
| XL · 长隧道 4 km | `tunnel_xl` | 4000 × 120 | 14 | 连续穿过三段隧道与露天检修场，中心均匀段可测几何退化。 |
| 大型城市 (5×5 km) | `large_city` | 5000 × 5000 | 10.5 | 完整城市路网、商业/住宅建筑群、立交桥、路灯、绿化带与动态交通 |
| 山区盘山路 (10×10 km) | `mountain_terrain` | 10000 × 10000 | 11 | 连续起伏地形、山谷坡道、盘山公路、护栏、岩块与高海拔林木 |
| 高速公路 (15 km) | `highway` | 15000 × 1200 | 22 | 10–30 km 连续多车道、护栏、龙门标志架、桥梁段、匝道与高速车流 |
| 长距离隧道 (3 km) | `tunnel` | 3000 × 400 | 12 | 1–10 km 连续隧道、直道/缓弯/纵坡、重复衬砌结构、紧急停车带与对向车 |
| 工业园区与港口 (3×3 km) | `industrial_port` | 3000 × 3000 | 8.5 | 大型厂房、仓库、架空管廊、堆叠集装箱、龙门吊与港口运输车 |
| 起伏森林环境 (2×2 km) | `forest` | 2000 × 2000 | 6.2 | 多密度针阔叶林木、灌木、起伏自然地形、林间土路与低空无人机 |
| 机场与开阔区 (4×4 km) | `airport_open` | 4000 × 4000 | 14 | 3 km 长跑道、滑行道、停机坪、机库航站楼与极度稀疏几何特征区 |
| 地下车库与室内走廊 | `underground_indoor` | 400 × 400 | 4.8 | 多层承重柱网、连接坡道、狭长走廊翼楼、房间隔断与闭环路线 |
| 无人机三维空域 (3×3 km) | `uav_airspace` | 3000 × 3000 | 10 | 高层建筑群、起伏地形、高压铁塔与架空输电线、自由三维飞行空域 |

顶部快捷按钮可在成对场景间切换：Bistro↔urban_xl、T04↔tunnel_xl、P02↔garage_xl、W01↔warehouse_xl、C03↔port_xl。切换意味着重新生成场景和轨迹；正在录制或正在归档时按钮禁用。研究驾驶 HUD 的 **传送起点...** 按当前场景列出起点：Bistro 街口/街区返程；紧凑场景西端/东端；XL 另有中段/北侧返程；大城市有中心大道、立交桥上桥匝道/下穿通道、停车楼入口、中空隧道入口和无人机起飞点。选择推荐无人机的起点可能同时切换载体。

### 4.2 六个设备模型与自定义底盘

| 菜单名称 | ID | 预设巡航速度 m/s | 地面载体光心名义高度 m | 质量 kg |
|---|---|---:|---:|---:|
| 测绘车 | vehicle | 10.5 | 1.80 | 1650 |
| 六旋翼无人机 | uav | 9.5 | 飞行高度随场景；14 为一般场景名义值 | 4.5 |
| 移动机器人 | mobile_robot | 2.8 | 0.95 | 65 |
| 手持扫描仪 | handheld | 1.4 | 1.45 | 70 |
| 四足机器人 | quadruped | 1.8 | 0.80 | 36 |
| 测绘背包 | backpack | 1.4 | 1.72 | 78 |
| 自定义 · 四足底盘 | custom | 1.8 | 0.80 | 36 |

这些是模型配置，不是现实设备性能规格，也不是强制实际速度。场景可以进一步限制初始目标速度，例如 P02/W01/C03/T04 为 2 m/s。手持与背包使用简化的运动代理，没有完整人体骨骼；四足腿部动画不等于逐脚接触求解。自定义项复用四足模型，不是新的第七套三维设备资产。

在 **科研 → 仿真工作台 → 左栏“载体与轨迹”** 可选择 8 种轨迹：**自动路径规划、闭环回环行驶、原地纯旋转、周期启停、往返折返、键盘手动驾驶、自定义控制点轨迹、外部导入 TUM 轨迹**。科研轨迹控制器与体验模式的 Rapier 油门驾驶是两条运行路径；不应将设置目标巡航速度视为“实际已达到该速度”。要进行交互驾驶，使用工作台的驾驶开关或切回体验模式。

| 载体页控件 | 默认 / 范围 | 操作意义 |
|---|---|---|
| 目标巡航速度 | 场景默认；0–35 m/s，步长 0.5 | 科研轨迹参数，不覆盖真实碰撞后的实际速度 |
| 启用 6-DOF 俯仰/横滚/起伏动力学 | 山区、森林、无人机空域默认开启，其他默认关闭 | 开关科研轨迹的相关姿态/起伏项 |
| UAV 物理碰撞响应策略 | `stop` | **受阻减速悬停、弹性碰撞反弹、失控坠落、碰撞中止实验** |
| 杆臂 X/Y/Z (m) | 按载体预设；输入步长 0.05 | 光心与机体参考点间偏移，转动时参与 `ω×r` 光心速度 |
| 振动幅值 (m) | 0；UI 0–0.1，步长 0.002 | 安装振动幅度；基础配置频率为 18 Hz，当前页不单独编辑该频率 |
| 安装角误差 Yaw (°) | 0；步长 0.2 | 安装 yaw 误差参数 |
| 导入 TUM 轨迹文件作为载体真值轨迹 (.txt) | 至少两行有效位姿 | 设置 `imported_trajectory`，供仿真载体运动使用；这不是导入算法估计结果的入口 |

三种 TUM 入口必须区分：载体页用于生成仿真运动；数据集中心用于附加参考轨迹；桥接导出页用于导入外部算法估计。使用错误入口会改变实验的含义。

### 4.3 世界尺寸、随机种子与后端菜单

进入 **科研 → 仿真工作台 → 左栏“世界与场景”**：

| 控件 | UI 范围 / 默认 | 结果 |
|---|---|---|
| 三维场景卡片 | 21 个 | 与顶部场景菜单选择同一预设 |
| 宽度 X / 长度 Y (m) | 200–30000，步长 200 | 程序化世界尺寸；内置网格场景禁用 |
| 地形起伏幅度 (m) | 0–180，步长 2；山区 42、森林 12、无人机空域 18 | 仅对启用程序化地形的场景起效；网格场景禁用 |
| 随机种子 (Seed) | 2026；至少 1 的整数 | 控制生成与随机观测的复现；与完整工程一起保存 |
| 保存项目快照 / 恢复项目快照 | `.fmcwproj.json` | 保存或恢复场景、传感器、载体、对象和算法配置 |

`chunkSizeM` 和密度也在模型配置中，但当前世界页主要展示分块边长，没有独立的密度滑杆。可编辑输入上的 HTML 上下限是操作约束；不应将手工编辑 JSON 后写入任意值视为验证过的配置。

场景由本地 Three.js PBR 渲染与 Rapier3D 物理引擎驱动。可导入 GLTF、GLB 或 OBJ 资产，也可由点云重建 Surfel 场景。本地 NDJSON 桥接用于外部算法回放，场景几何由仿真器提供。

### 4.4 场景编辑入口

要添加、导入、选择或修改自定义物体，请按[工程与场景编辑](#ch-advanced)中的完整流程操作。

### 4.5 日夜、天气与画质

体验模式顶部 **白天/黄昏/夜间** 循环光照；科研驾驶 HUD 直接提供 **白天、黄昏、夜间** 与 **晴朗、阴天、雨天、大雾** 按钮。默认 `day/clear`。这些 `environment` 状态进入渲染、材质和天空；当前传感器调用不读取天气状态，因此不能声称“下雨按钮”已经自动注入经过物理验证的雨雾传播误差。需要受控测量误差时，应在传感器/扰动参数中明确设置并记录。

科研视口的 **低画质 / 中画质 / 高画质 / 极致** 默认高画质，调整显示开销；它不更改 LiDAR 的物理扫描参数。性能不够时先降低画质、减少显示层，再按实验目的减少扫描样本或使用单步；不应将渲染 FPS 等同于模拟扫描率。鼠标拖动可查看场景，选择不同相机模式会改变跟随/轨道行为；不会给载体施加运动。

### 4.6 浏览器版都市交通走廊

除第 4.1 节列出的 21 个基础预设外，网页版还可通过 **XL · 大场景 → 都市交通走廊**（`urbanTraffic`）进入动态场景。该预设仅适用于浏览器版，沿用 `urban_xl` 的 2 km × 1 km 合成城市路网，加入双向行驶的 76 辆车和沿人行道往返的 80 名行人。这些数字是全场景总数，不是单帧可见目标数。交通参与者沿预设轨迹运动，不会主动避让自车。

1. 在游玩模式中选择该场景和 FMCW 激光雷达。在进入路口前单击**采集**，使用 **W/A/S/D** 驾驶，连续扫描数帧后单击**停止**。
2. 选择**保存 → 保存完整 4D 序列数据集**，下载 `.fmcw4d.json` 归档。比较不同算法时，回放同一份文件。
3. 评价定位结果时，以 `referencePose` 为参考。评价感知结果时，在筛选点云之前将 `points[i]` 与 `truthLabels[i]` 配对，按 `objectId` 汇总各实例的可见回波。参考位姿和标签不作为待测算法的输入。

归档检查示例、目标运动设置、传感器对比和跟踪评价方法见[都市交通走廊：数据采集与算法验证](https://github.com/Hsief/FMCW-simulator/blob/main/docs/URBAN_RESEARCH.zh-CN.md)。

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

### 4.7 保存并复用自定义场景

网页版支持在内置场景上添加车辆和行人。每个物体有独立的实例编号和时间轨迹。场景保存的是仿真条件，再次打开时从仿真时刻 0 开始，不接续上次关闭时的画面。原预设保持不变。

1. 在顶部场景选择器中选择“大型城市 (5×5 km)”。停止录制，单击“我的场景”。填写场景名称“路口横穿 01”，单击“+ 车辆”，将物体命名为“车辆 A”。
2. 按照 **t、X、Y、Z、航向** 的顺序，将前两行设为 **(0, 9, −4, 0, 0)** 和 **(3, 15, −4, 0, 0)**。时间单位为秒，位置单位为米，航向单位为度。车辆以 2 m/s 沿世界坐标系的 +X 方向行驶，3 s 后停在终点。
3. 单击“+ 行人”，以相同顺序设置 **(0, 18, −8, 0, 90)** 和 **(6, 18, 0, 0, 90)**。在物体列表中切换轨迹，拖动预览滑块检查平面位置和速率。“+ 轨迹点”默认在上一点后 1 s 复制其位置和航向，可用于设置停留。修改新行即可添加下一段运动。
4. 单击“保存并应用”。刷新网页，再次进入“我的场景”，在“路口横穿 01”旁单击“打开”。此时已载入预设、传感器配置及物体轨迹。单击“录制”开始采集。需要更改某一物体时，再次进入“我的场景”，选中物体并编辑。输入新场景名可另存副本；同名保存需要确认覆盖。“仅应用”不会写入场景库。
5. 选择“导出工程”下载 `.fmcwproj.json`。在另一台计算机上选择“我的场景 → 导入工程”，检查轨迹后单击“保存并应用”。本地场景按浏览器、用户配置及站点来源隔离；清除网站数据前请备份。工程文件不包含录制的点云、外部网格资源或其他数据集。完整录制请另存为 `.fmcw4d.json`。

**轨迹约定。** 时间从仿真启动时刻算起，不从按下录制键算起。每条轨迹包含 2 至 256 个点，首点为 0 s，其后时间严格递增，最小间隔为 0.001 s，末点不超过 86400 s。位置是物体底面中心的世界坐标，Z 不自动贴合地形。航向从 +X 轴逆时针计算，在相邻点之间沿最短角度插值。位置分段线性插值，拐点采用下一段速度，末点后速度为零。轨迹物体按给定路径运动，不自动避障。应先在三维视图核对地面高度、墙体及其他交通参与者的位置。

**录制核对。** 在完整录制文件中，`metadata.recordingConfig.timedActors` 列出自定义物体的名称、编号、类型和轨迹。使用实例编号关联每帧的 `groundTruthState.dynamicObjectsSnapshot` 和逐点标签 `truthLabels[i].objectId`。上述车辆在仿真时刻 1.5 s 的底面中心为 (12, −4, 0) m。若没有恰好对应的帧，请使用帧时间计算参考位置。轨迹存在并不保证每帧均有回波，统计命中时应排除异常回波。
