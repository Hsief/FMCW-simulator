# 评价指标与批量实验

<figure class="screenshot"><button type="button" aria-label="放大：实验评估：六个模板、场景、种子、帧数、对齐协议与内置算法选择。模板标题本身不代表算法已经取得改善。"><img src="images/experiment-center.jpg" alt="实验评估：六个模板、场景、种子、帧数、对齐协议与内置算法选择。模板标题本身不代表算法已经取得改善。" loading="lazy" width="1363" height="936"></button><figcaption>实验评估：六个模板、场景、种子、帧数、对齐协议与内置算法选择。模板标题本身不代表算法已经取得改善。 </figcaption></figure>
## 7. 实时评价指标与适用条件

### 7.1 参考质量与统计窗口

`exact_gt` 表示仿真已知状态；有外部参考的序列按导入完整性给出参考质量；`no_gt` 表示没有可用于该评价的参考。没有 GT 时 ATE、RPE、速度误差等显示 N/A，不能用估计轨迹自比得出零误差。仅有参考位置/姿态并不自动证明存在真实线速度，参考速度没有声明时速度 RMSE 可以仍是 N/A。

右侧摘要是**当前保留的全部记录**，默认对齐方式 `none`。时间轴选择帧后，信息矩阵、当前剔除数、残差直方图属于选中帧，摘要 ATE 等仍覆盖整个保留窗口。底部四条曲线也用该窗口。驾驶滚动窗口与导出的完整序列长度可能不同，所以报告必须注明帧数和区间。

### 7.2 轨迹精度和速度指标

| UI / 导出字段 | 单位 | 定义与解释 |
|---|---|---|
| ATE 3D RMSE / `ateRmse` | m | 各帧估计位置与参考位置 3D 欧氏误差的均方根；批量可先做指定对齐。 |
| Horiz / `ateHorizontalRmse` | m | 只取世界 X/Y 的位置误差均方根，不含 Z。 |
| `ateMean` / `ateMax` | m | 位置误差平均值/最大值，CSV 等输出可能包含。 |
| `ateRotRmseDeg` | ° | 对齐后的姿态与参考姿态的旋转角误差 RMSE。 |
| RPE Trans RMSE / `rpeTransRmse` | m | 相邻有效完整位姿的相对运动误差；第一帧无配对，不计入 n−1 对。 |
| `rpeRotRmseDeg` | ° | 同一相邻 SE(3) 相对位姿误差的旋转部分。 |
| 10m / `rpe10mTransRmse`，50m 对应字段 | m | 从每个起点寻找参考累计弧长首次达到至少 10/50 m 的终点，不插值，计算 SE(3) 段误差；不足距离则 N/A。它不是百分比。 |
| `rpe10mRotRmseDeg` / `rpe50mRotRmseDeg` | ° | 对应距离段的旋转 RMSE；同时报告 `rpe10mPairs/rpe50mPairs`。 |
| 终点漂移 Drift / `endpointDriftM` | m | 统计窗口最后一个估计点和参考点的距离，受选择的整体对齐方式影响。 |
| `endpointDriftPct` | % | 终点漂移 / 参考累计行程 ×100；行程为 0 时无百分比。 |
| 速度误差 / `velocityRmse` | m/s | 估计和真值**世界线速度向量差**的模长 RMSE，不是两者速度大小的差。SE(3) 对齐时估计速度也旋转。 |
| Yaw / `finalHeadingDriftDeg` | ° | 最后一帧航向差 wrap 到 ±π 后取绝对值；是窗口末值。 |
| `angularVelocityVectorRmseDegPerSec` | °/s | 相邻位姿增量推导的角速度向量误差 RMSE，保留方向信息。 |
| 行程 / `totalDistanceM` | m | 有 GT 时累计参考位置路程；无 GT 时累计估计路程。 |

相对位姿误差使用 `E_ij=(T_gt_i⁻¹T_gt_j)⁻¹(T_est_i⁻¹T_est_j)`，所以不能将“两个位置差向量的差”当作含旋转的完整 RPE。回环修正后，序列摘要会从提供的修正后位姿重算 RPE，避免沿用旧的逐帧误差。

### 7.3 Doppler 残差、动态检测与地图

**Doppler 残差**描述测量与算法估计的静态世界模型是否吻合，不等于传感器测量速度 RMSE。标准约定下静态预测关系是 `u·v_sensor + v_d ≈ 0`。纯 ICP 的残差是其估计速度得到的诊断值；Doppler 鲁棒速度路径的 `meanInlierResidual` 只平均其保留内点。因此不同算法显示“平均 Doppler 残差”的具体内点集合可能不同，应同时看剔除数和动态评分，不宜单凭更低残差判定更好。

右侧“Doppler 残差分布直方图 (0–3 m/s)”来自**选中帧**的逐点残差绝对值，12 个格，每格 0.25 m/s，大于等于 3 的值进入最后格；旁边均值却是当前序列逐帧均值的平均。它不是有正负的速度色标，也不是单回波 FFT 频谱。若某流没有 Doppler，部分内置诊断会留零占位，不能据零均值宣称高精度测速。

动态 Precision、Recall、F1 是**微平均**：先把所有具有完整点级标签与等长预测掩码的帧 TP/FP/FN/TN 相加，再计算 `P=TP/(TP+FP)`、`R=TP/(TP+FN)`、`F1=2TP/(2TP+FP+FN)`。正类是 `isDynamic`，异常测量点不会被改成“运动物体”真值。标签存在但分母为 0 时本实现记 0；标签缺失或掩码长度不一致时该帧不可评分，整个序列没有可评分帧则 N/A。注意“动态 F1”不是每帧 F1 的简单平均。

“剔除数”来自选中帧算法输出，不等于真实运动点数量；静态噪声大时也可能被剔除。`outlierRejectionRecall` 是另一个可输出统计量，衡量真实异常测量中被剔除的比例，与动态物体 Recall 不同。

“地图几何误差”当前固定 `null`，界面显示“未计算”。虽然可以看地图、导出算法产物，但本版没有把地图表面和独立参考表面做几何距离评价，不能用 ATE 代替地图误差填该列。

### 7.4 可观测性、耗时和内存

信息矩阵来自当前算法实际求解/诊断构建的 6×6 矩阵，按升序显示六个特征值。程序先对称化，负特征值截到 0，然后计算条件数；判定退化的条件是最小特征值 `<18` 或 `λ_min/λ_max <0.0025`。这是一套实现内阈值，受残差权重、单位和样本数量影响，不能将不同算法原始特征值视为已统一标定的概率置信度。UI 条形高度采用对数缩放；Cond 展示最多 9999，序列内部条件数最多截到 1e6。

“退化帧”是算法输出 `isDegenerate` 为 true 的帧比例；初始化帧的某些算法使用预置状态，不宜只看 F0 判断场景可观测性。“单帧耗时”是算法 `runtimeMs` 的平均，不包含全部场景渲染、录制序列化和每束求交耗时；比较时应固定设备、浏览器和算法实现。JS Heap 只在浏览器提供 `performance.memory` 时有值，Host GPU VRAM 在浏览器中始终 N/A，不估算伪造。回环触发次数统计已输出的事件，不是场景中真实可闭环位置数。

## 8. 批量实验与可复现对照

### 8.1 一次完整的操作

先在工作台或设计器设好 LiDAR/IMU、载体轨迹和求解器，再点「实验评估」。选择模板后设置基准场景、种子、帧数和对齐方式；多算法模板还需勾选参与算法。点击「运行批量对比实验」后，页面用 Web Worker 执行，显示组数、帧数和进度；「中止运行」终止当前 Worker，已完成的结果仍可显示，未完成的不能伪作完整成绩。准备阶段加载模型失败会明确停止，不会用空场景代替。

同一观测签名（场景、种子、帧数、LiDAR、IMU、轨迹、世界尺寸和动态目标配置）只生成一次扫描/IMU，并把同一序列交给各算法。哈希覆盖完整规范记录，不靠四舍五入后的少量统计值。真正相同观测的各结果应具有相同 `dataHash`；噪声扫描刻意改变观测，所以出现不同哈希是正常的。

结果区显示指标表、俯视 XY 轨迹（绿虚线为参考）和逐帧位置误差图。可导出「轨迹 SVG」和「CSV 汇总表」。SVG 是轨迹图；CSV 包含参数、数据哈希和评价字段，不包含完整点云或可重新运行的整个观测包。改变模板、场景、种子、帧数、对齐方式或参与算法会清除旧结果，防止用新设置的标题标记旧图。

| 配置项 | 字段 | 默认 | 合法值/范围与意义 |
|---|---|---|---|
| 科研实验模板 | `templateId` | `multi_algo_compare` | 六模板见下表。 |
| 基准场景 | `batchScene` | 进入页时当前场景 | 当前世界预设；某些模板会固定覆盖这个选择。 |
| 随机种子（锁定观测） | `batchSeed` | 当前 seed（首次通常 2026） | 必须安全整数，运行前验证；同种子不同配置仍不代表同观测。 |
| 序列帧数 | `batchFrames` | 45 | 15–250 整数；地下车库闭环模板至少 110。 |
| 轨迹评价对齐方式 | `alignmentMode` | `none` | 无对齐、起点对齐、SE(3) 刚体对齐。 |
| 多算法选择 | `selectedAlgos` | P2P、P2Pl、几何+Doppler、动态剔除、Reference Doppler–IMU | 只在多算法模板显示；至少一项。 |

### 8.2 六个模板实际改了什么

| 模板名称 / ID | 实际算法与配置 | 用途和解释限制 |
|---|---|---|
| 同场景多算法锁定数据公平对比 / `multi_algo_compare` | 当前选择的内置算法；当前场景、LiDAR、IMU、轨迹、求解器参数。 | 最直接的同输入比较；可选择 7 个内置算法，此流程不调用外部 ROS/Python 后端。 |
| 长隧道几何退化对比 / `geometric_degeneracy` | 强制 `tunnel` 场景和该场景默认轨迹/默认 IMU；P2P、P2Pl、几何+Doppler、Reference Doppler–IMU。 | 标题 3 km 是场景尺度，不代表 45 帧一定走了 3 km；要看实际行程。 |
| 测距 / Doppler 噪声与零偏敏感性 / `noise_sensitivity` | 只跑 Reference Doppler–IMU；四组 `(σr,σv,bias)`：`(0.01,0.02,0)`、`(0.03,0.05,0)`、`(0.10,0.20,0)`、`(0.03,0.05,0.35)`，单位 m/m·s⁻¹/m·s⁻¹。 | 不是任意网格搜索；其他继承的 dropout、角噪声等仍可能存在。四组输入本来不同，不能要求同哈希。 |
| 高动态都市交通鲁棒性 / `dynamic_environment` | 强制 `large_city` 和该场景默认轨迹；额外增加 5 辆动态车；P2Pl、几何+Doppler、动态剔除、Reference Doppler–IMU。 | 研究剔除行为；是否“提升”必须由结果决定，模板名称不保证算法更优。 |
| 地下车库闭环漂移与 PGO / `long_drift_loop` | 强制 `underground_indoor`，目标速度 6.5 m/s，至少 110 帧；P2Pl、Reference Doppler–IMU、Submap PGO；求解器用默认参数并改 gap=30、半径=7 m。 | 会覆盖工作台当前求解器设置；并不保证短序列一定经过并成功验证回环。 |
| 模块消融 / `ablation_study` | A0 P2Pl、Deskew关；A1几何+Doppler、Deskew关；A2动态剔除、Deskew开；A3Reference Doppler–IMU、Deskew开。 | 同观测，但某一步同时改变算法结构/多个模块。A1→A2包含去畸变和动态剔除，不能称严格只改一个因素。 |

批量生成器按场景预设重新构建动态对象和几何，不直接复制工作台的任意自定义物体、天气、手动驾驶状态或已录制帧。UI 传给批量页的配置包括 LiDAR、IMU、egoConfig、SLAM 参数；并未传整个编辑器世界。需要比较自己手动驾驶录制的数据，使用导出的观测包和外部 runner 路径。切换 batch 场景时也会换成该场景默认轨迹，防止沿用另一个世界的路线。

### 8.3 对齐方式的选择

| 选项 | 数学行为 | 什么时候使用 |
|---|---|---|
| 无对齐（绝对坐标） | `none`，不变换估计轨迹 | 需要保留全局初始误差/航向偏差，或已共享同一世界坐标。实时工作台使用此方式。 |
| 起点对齐（Origin） | `origin_align`，只平移使首点重合 | 起始位置不同但方向坐标已一致；**不旋转**、不调整尺度。 |
| SE(3) Umeyama 刚体对齐 | `se3_umeyama`，统一旋转和平移使轨迹与参考最匹配 | 比较相对形状，消除整体坐标差；不估计尺度，不是 Sim(3)。 |

同一结果的 ATE 随对齐方式可能明显改变，这是评价协议变化，不是算法重新变好。批量图和相应位置误差使用结果自己的对齐方式；速度与姿态统计也处理旋转。报告应写出算法、传感器配置、种子、有效帧数、行程、GT 质量、初始位姿先验、对齐方式、哈希和失败数，不仅贴一张 ATE 排名表。

## 9. 研究操作示例与故障定位

### 9.1 平台运动与径向速度观测实验

选择 FMCW、标准符号和一个含静态墙面的场景，设定非零轨迹速度；保持传感器畸变和逐点时间开启。重置后单步，显示「多普勒点云」，确认时间和帧号改变、载体位姿改变，再观察前方墙面由相对运动产生的颜色。给场景加入横向/对向目标后，检查其测得径向速度与邻近背景的差异；动态类别只用于后验评价，不能仅依据物体显示颜色判断。截图应同时注明帧时间、模态、符号约定和 ±6 m/s 显示饱和范围。

### 9.2 隔离测距噪声、测速噪声和系统偏置

先固定场景、轨迹、种子、扫描预算和算法，逐项改变一个参数。测距噪声观察几何厚度与 ATE；测速噪声观察 Doppler 残差、动态误检和速度 RMSE；零偏观察系统性速度误差。保留 `outlierRate/dropoutRate` 和入射损失的原始值在报告中，或明确设置为零/受控条件。完成一组后导出配置，再重置下一组，不把中途变参数据混在一条曲线里。

### 9.3 相同采样预算下的扫描机制比较

在设计器固定同一 FOV、通道×水平采样和 Hz，打开 A/B 比较、累积帧数设 5–10。先比较角度覆盖曲线，再分别应用到同一场景产生真实回波。图样覆盖较高不保证几何注册更好；场景遮挡、可视平面方向、动态目标和点时间都会影响求解。若选择 custom CSV，应按表行数而非 rings×samples 报告预算。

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

## 结果验收与复现实验记录

1. 对同数据多算法实验，先核对参与比较的各条结果具有相同 `dataHash`、参考质量与有效帧口径。噪声扫描故意改变观测，应分别保存其哈希。
2. 在报告中列出场景、传感器/IMU 配置、载体路径、随机种子、帧数、行程、参考质量、对齐协议和失败数。报告分段 RPE 时，应同时报告距离阈值及有效段数。
3. 报告 ATE 时给出对齐协议。设对齐后的估计位置及对应参考位置为式中的两个位置向量，N 为有效配对数。N 为零时不计算指标。以两帧位置误差 0.3 m、0.4 m 为例，ATE 约为 0.354 m。
4. 如重跑，先确认归档的哈希和原运行一致，再比较 CSV 汇总。算法未完成、参考缺失，以及有效段不足须分别记录，不合并为零误差。

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="绝对轨迹误差，按对齐后的位置误差计算均方根"><mtext>ATE</mtext><mo>=</mo><msqrt><mfrac><mn>1</mn><mi>N</mi></mfrac><munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi></munderover><msup><mrow><mo>‖</mo><msub><mi>p</mi><mi>est,i</mi></msub><mo>−</mo><msub><mi>p</mi><mi>ref,i</mi></msub><mo>‖</mo></mrow><mn>2</mn></msup></msqrt></math></div>
