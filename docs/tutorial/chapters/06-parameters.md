# 误差、IMU 与求解器参数

## 4. 观测模型、误差、运动畸变与 IMU

### 4.1 物理含义：为什么静态环境也有 Doppler

正常符号下的真实径向速度按下式计算：

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="目标与传感器相对速度在射线方向上的投影"><msub><mi>v</mi><mi>r</mi></msub><mo>=</mo><msup><msub><mover accent="true"><mi mathvariant="bold">d</mi><mo>^</mo></mover><mi>W</mi></msub><mi mathvariant="sans-serif">T</mi></msup><mo>(</mo><msub><mi mathvariant="bold">v</mi><mtext>hit,W</mtext></msub><mo>−</mo><msub><mi mathvariant="bold">v</mi><mtext>sensor,W</mtext></msub><mo>)</mo></math></div>

其中视线单位向量从光心指向命中点。刚体目标的命中点速度包括线速度和角速度的杠杆臂项；传感器使用光心速度，而非只取车体质心速度。选择反向符号时输出整体乘 −1。这个数值只是一条视线投影，单个点无法给出目标任意方向的三维速度。

正常 FMCW 回波先加入 Doppler 零偏与高斯噪声，再折叠到速度模糊区间，最后按配置量化。默认模糊上限为 0，表示关闭；如果设 `vMax=5 m/s`，正常测量的 7 m/s 会折到 −3 m/s。这个折叠改变观测值；±6 m/s 的显示色域只改变颜色，二者不得混淆。

ToF 模态不生成 Doppler 测量，输出结构中的零仅为占位。辅助 ToF 点用 `sensorId='tof_aux'` 标记；主 FMCW 用 `fmcw_main`。判断能否运行依赖 Doppler 的算法时，应看模态/流标识与数据契约，而不是检查是否存在一个数值为 0 的 `doppler` 字段。

### 4.2 左侧「多传感器」的全部 LiDAR 控件

该页适合快速调噪声和模糊参数；完整扫描机制和 FOV 请去传感器设计器。这里与设计器共用同一份 `lidarConfig`，不是第二台主雷达。

| 界面名称 | 字段 | 默认；单位 | 界面范围/步长 | 调整后应观察什么 |
|---|---|---|---|---|
| 扫描模式 | `scanPattern` | `mechanical_360` | 机械 / 固态前向 / 非重复花瓣 | 仅旧机制映射；显式 `scanMechanism` 优先。 |
| Doppler 符号约定 | `dopplerSignConvention` | `approaching_negative` | 接近为负 / 接近为正 | 导出数据和色标物理方向；切换后重置并保留标定约定。 |
| 线数 Rings | `rings` | 16 | 4–64 | 回波垂直覆盖与求解约束；比设计器范围窄。 |
| 水平采样数 | `azimuthSamples` | 120 | 36–240；12 | 方位分辨率和计算量。 |
| 最大量程 (m) | `maxRange` | 120 m | 20–300；10 | 远处几何是否有返回；不是保证所有物体在该距离都可见。 |
| 扫描频率 (Hz) | `scanRateHz` | 10 Hz | 5–20 | 每帧时间跨度与每秒计算量；不得在一段已统计轨迹中途改变。 |
| 测距噪声 σ_r (m) | `rangeNoiseStd` | 0.025 m | ≥0；0.01 | 距离散布、几何残差和地图厚度。 |
| 测速噪声 σ_v (m/s) | `dopplerNoiseStd` | 0.04 m/s | ≥0；0.01 | Doppler 速度估计的稳定性、残差与动态误检。 |
| Doppler 零偏 (m/s) | `dopplerBiasMps` | 0 m/s | 无界面上下限；0.05 | 系统性偏移；和随机噪声不同，不会靠平均自然消失。 |
| 速度模糊上限 (0=关) | `maxUnambiguousVelMps` | 0 m/s | ≥0；2 | 正常测量按宽度 2×上限折返；小于实际径向速度时会出现符号折叠。 |
| 异常值比例 | `outlierRate` | 0.01 | 0–0.5；0.01 | 命中后注入异常距离和速度，测试鲁棒性。 |
| 缺失率 Dropout | `dropoutRate` | 0.02 | 0–0.8；0.02 | 射线进入求交前随机缺失；增加它会减少约束。 |
| 运动畸变 + 逐点 ns 时间戳 | `enableMotionDistortion` | true | 开/关 | 实际只开关逐射线位姿变化；`enablePerPointTimestamp` 是另一个字段，当前没有独立复选框。 |
| 启用辅助普通 ToF LiDAR (无 Doppler) | `enableSecondaryTofLidar` | false | 开/关 | 在同一扫描数组追加 48 方向稀疏近水平检查环，零 Doppler、帧起点时刻，最大求交距离为主量程的 0.7 倍；不是双雷达弹窗里的完整 B 设备。 |

测距正常标准差还叠加 `rangeNoisePerMeter × range` 和光束脚印展宽。默认 0.025 m 因而不是所有距离都相同的最终噪声。Doppler 标准差也随入射角增加，最多按公式中的 1.25 系数放大。回波强度结合 905/1550 nm 材质反射率、对象反射率、入射角、距离衰减和 FOV 边缘项，再加入强度噪声；视觉纹理亮不代表该波长高反射率。

`outlierRate` 的异常分支在正常噪声/折叠/量化后覆盖数值：距离从指定随机区间重新选取，Doppler 为真实值加 −12 至 +12 m/s 均匀扰动。异常分支没有再次应用速度折叠和量化。因此即使开启模糊上限，异常点也可能超出它；如果做严格的模糊边界实验，先把异常值比例设 0。

Dual Return 当前只对植被或玻璃类命中尝试在更远处找第二交点，第二回波具有自己的 Doppler 和距离噪声。它不模拟完整多径干涉、相干多峰峰值检测或所有材质的穿透机制。关闭随机 dropout 也不会关闭因入射角导致的损失。

### 4.3 运动畸变与 Deskew 要分开设置

传感器的 `enableMotionDistortion` 决定是否在每束激光真实发射时刻更新平台和目标位姿；算法的 `enableDeskew` 决定是否使用估计的速度/角速度把测点补偿到帧起点。前者控制输入是否带畸变，后者控制算法是否补偿。

一个清晰的两组比较是：相同场景、相同种子、同一份带逐点时间的扫描，分别关闭和开启算法 Deskew。两组实验应保持传感器畸变设置一致，仅改变算法 Deskew 状态。批量消融模板保持观测序列一致，适合这一类比较。

默认扫描求交模式为逐射线 `per_ray`。底层 API 还支持显式 `time_slices` 近似（2–4096 个时间片），并记录最大时间量化误差；当前普通 GUI 没有这个下拉项。物理驾驶路径在扫描周期内按给定刚体状态做常转动外推，轨迹模式按轨迹控制器求各时刻状态。独立点时间写为秒和十进制字符串纳秒；纳秒字段是时间表示精度，不代表模拟器真的每纳秒积分。

### 4.4 IMU 控件、默认值和真实实现范围

| 界面名称 | 字段 | 默认；单位 | 界面范围/步长 | 实际作用 |
|---|---|---|---|---|
| 多 IMU 惯导仿真 | `imuConfig.enabled` | true | 开/关 | 关闭后不生成 IMU 样本。 |
| 频率 (Hz) | `rateHz` | 100 Hz | 50–500；50 | 引擎最低按 20 Hz 计算，再将扫描区间样本数取整均分；实际时刻请读导出。 |
| 同步偏移 Δt (s) | `timeOffsetSec` | 0 s | 无上下限；0.002 | 轨迹生成路径在标记时间 t 采样 `max(0,t+Δt)` 的真实状态，模拟时间不同步；标记时间仍为 t。 |
| 陀螺噪声 (rad/s) | `gyroNoiseStd` | 0.004 rad/s | 无上下限；0.001 | 每轴加性高斯噪声标准差；研究配置应非负。 |
| 尺度误差 (ppm) | `accelScaleErrorPpm` | 250 ppm | 无上下限；100 | **只改加速度计比例误差**；陀螺比例误差另有字段，不共用此控件。 |
| 启用双 IMU 冗余流 (imu_aux) | `enableSecondaryImu` | false | 开/关 | 轨迹生成中每隔一个主样本输出一个辅助样本，辅助噪声为主标准差×1.4；不是两台完全独立同频同参数设备。 |

IMU 配置由模拟器实例持有，修改后请重置。轨迹模式实现噪声、初始偏置、按 `sqrt(dt)` 缩放的偏置随机游走、ppm 比例误差、外参旋转和向心加速度杠杆臂项。加速度字段是 IMU 比力模型输出，不能直接把它当作世界坐标车辆线加速度。默认静止时也会有重力对应项。

**物理驾驶路径限制。** `generateSamplesFromPhysicsState()` 使用当前物理状态生成扫描区间样本，目前没有应用 `timeOffsetSec`，也没有生成 `imu_aux` 分支。因此验证时间同步误差或双 IMU 时，使用科研轨迹生成/批量实验，并查看实际导出的流；不得只勾选开关后就声称驾驶数据含两路 IMU。它也不是对扫描周期内每个 IMU 时刻重新运行完整物理场景。

| 工程 JSON 中的 IMU 字段 | 单位；默认值 | 含义 |
|---|---|---|
| `accelNoiseStd` | m/s²；0.06 | 加速度计逐轴高斯噪声。 |
| `accelBiasInit` | m/s²；`{x:0.02,y:-0.015,z:0.03}` | 重置时初始加速度偏置。 |
| `gyroBiasInit` | rad/s；`{x:0.001,y:-0.001,z:0.0015}` | 重置时初始陀螺偏置。 |
| `accelBiasWalkStd` | 加速度偏置随机游走系数；0.002 | 每步增量标准差为系数×√dt。 |
| `gyroBiasWalkStd` | 陀螺偏置随机游走系数；0.0002 | 每步增量标准差为系数×√dt。 |
| `gyroScaleErrorPpm` | ppm；150 | 陀螺尺度因子 `1 + ppm×10⁻⁶`。 |
| `extrinsicTranslation` | m；`{x:0.15,y:0,z:-0.35}` | 标定 `extrinsicLidarInImu.position`，即 LiDAR 在 IMU 中的平移。 |
| `extrinsicRotationDeg` | °；`{x:0,y:0,z:0}` | roll/pitch/yaw 转换为外参四元数。 |

这些项目属于工程的 `imuConfig`，不是传感器设计器导出的 LiDAR profile。保存工程、编辑对应 JSON 后再加载；不应将 IMU 字段塞进 `lidarConfig` 期待生效。名义标定的 `nominalTimeOffsetSec` 当前输出 0，故轨迹路径的非零真实偏移是一个未在标定中补偿的误差条件。

## 6. 右侧「算法与参数」与「对象属性」

### 6.1 内置算法和求解器参数

右侧快速选择器和「算法与参数」只切换内置 TypeScript 参考实现；三个外部真实上游算法通过算法中心/本地适配器运行，不能将它们与这里的简化算法名称混同。内置 7 项包括点到点 ICP、点到平面 ICP、Doppler 自运动、几何与 Doppler 联合、Doppler 动态剔除、Reference Doppler–IMU 和带回环的子图 PGO。外部接入操作见算法集成章节。

以下控件始终显示，但不表示每个算法都会使用所有字段。比如纯几何 ICP 不会因为把 Doppler 权重调高就变成 Doppler 算法；回环半径对不含回环检测的算法没有作用。

| 界面名称 | 字段 | 默认 | 界面范围/步长 | 实际用途/限制 |
|---|---|---|---|---|
| 最大迭代次数 | `maxIterations` | 15 | 2–40 | ICP/联合非线性优化迭代预算；Doppler 速度内部 IRLS 自有 12 次上限，不由此统一控制。 |
| 体素分辨率 (m) | `voxelSize` | 0.75 m | 0.1–3；0.1 | 几何搜索/局部地图体素；过大会损失结构，过小增加负担且可能缺邻域。 |
| Doppler 因子权重 | `dopplerWeight` | 2.4 | 0–20；0.2 | 联合优化的 Doppler 残差权重。联合求解器实际至少使用 0.1，因此输入 0 不是可靠的“完全去掉 Doppler”；应选纯几何算法做无 Doppler 对照。 |
| 动态剔除阈值 (m/s) | `dynamicThreshold` | 0.65 m/s | 0.1–5；0.1 | 静态模型绝对 Doppler 残差超过阈值判为动态/剔除；Doppler 鲁棒速度路径内部至少为 0.15。 |
| IMU 先验权重 | `imuPriorWeight` | 1.5 | 0–10；0.1 | 对使用 IMU 先验的算法起作用。实现中旋转和位移项各有固定倍数，不是通用概率协方差直接值。 |
| 回环半径 (m) | `loopClosureRadius` | 6 m | 1–25；0.5 | 子图回环候选的空间搜索半径；满足半径不保证通过验证或触发修正。 |
| 启用逐点时间运动去畸变 (Deskew) | `enableDeskew` | true | 开/关 | 使用逐点时间和估计运动补偿；对实际调用 Deskew 的算法有效，不为纯 ICP 增加 IMU 输入。 |

修改后点击重置，再从相同种子重新运行。其余已实现但此页无输入框的默认求解器字段是：`maxCorrespondenceDist=1.8 m`、`huberDeltaGeom=0.25`、`huberDeltaDoppler=0.25`、`submapKeyframes=14`、`loopMinFrameGap=35`。`huberDeltaGeom` 对几何残差使用，`huberDeltaDoppler` 对速度残差使用，不应因两者数值相同就认为单位相同。可在完整工程配置中保存/修改它们。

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


当射线由光心指向静止墙面，而光心沿射线向前以 4 m/s 运动时，理想径向速度为 −4 m/s。相同速度若完全垂直于射线，则理想径向读数为零。应先核对数据的符号约定，再根据色标解释接近或远离。
