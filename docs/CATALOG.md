# 文档总索引 / Documentation catalog

[中文入口](README.md) · [English entry](README.en.md) · [发布及下载 / Release](RELEASE-v1.0.0.md)

文档按用途组织。先用当前操作入口跑通流程，再读接口和实验记录。历史记录固定于各自的代码与数据；其中的数字和截图不能替代当前版本的操作说明，也不代表实物精度。

Current guides explain what to run today. Verification and historical records document particular inputs, source revisions, and outputs. Do not use a historical screenshot or result as the specification for a current control.

## 入口与日常使用

| 文档 / Guide | 用途 / Use |
| --- | --- |
| [README.md](README.md) | 按任务查阅中文文档。 |
| [README.en.md](README.en.md) | Task-based English documentation entry. |
| [getting-started.md](getting-started.md) | 选择在线、离线或源码入口，完成第一次录制。 |
| [user-guide.md](user-guide.md) | 查阅五种科研模式、回放和评估界面的用途。 |
| [research-workflow.md](research-workflow.md) | 在浏览器完成采集、恢复、回放和一次受控对比。 |
| [troubleshooting.md](troubleshooting.md) | 根据症状排查启动、录制、参考轨迹和本地桥接。 |
| [WINDOWS.md](WINDOWS.md) | 核对 Windows 原生工具的运行库、路径与命令。 |
| [RELEASE-v1.0.0.md](RELEASE-v1.0.0.md) | 查阅正式发行的安装包、可用平台和内容。 |

## 场景、载体与传感器

| 文档 / Guide | 用途 / Use |
| --- | --- |
| [world-editor.md](world-editor.md) | 选择场景，新增、编辑和保存可重用对象。 |
| [CARRIERS.md](CARRIERS.md) | 查不同载体的运动模型、控制与时序。 |
| [CHASE_VIEW.md](CHASE_VIEW.md) | 区分跟随相机视角与逐点测量坐标。 |
| [HILL_ROUTES.md](HILL_ROUTES.md) | 在山路环线采集并阅读对应跑测记录。 |
| [SITES.md](SITES.md) | 查看 T04 场地的几何、科学用途和许可。 |
| [XL_SITES.md](XL_SITES.md) | 查大场景几何、建模来源和驾驶设置。 |
| [URBAN_RESEARCH.zh-CN.md](URBAN_RESEARCH.zh-CN.md) | 把城市点云分别用于位姿和车辆、行人可见实例评价。 |
| [URBAN_RESEARCH.md](URBAN_RESEARCH.md) | English urban collection and evaluation protocol. |
| [scan-patterns.md](scan-patterns.md) | 选择扫描机制，检查覆盖率或导入逐束扫描表。 |
| [sensor-designer.md](sensor-designer.md) | 设置传感器频率、噪声、IMU 与拍频演示参数。 |
| [physics-simulation.md](physics-simulation.md) | 查看碰撞、渲染与射线模型适用范围和验证图。 |
| [DOPPLER_MOTION_FIGURE.md](DOPPLER_MOTION_FIGURE.md) | 复现运动雷达及点云正负速度着色画面。 |
| [STUDIO.zh-CN.md](STUDIO.zh-CN.md) | 从科研工作台进入自定义扫描、原生生成和回放。 |

## 数据、算法与接口

| 文档 / Guide | 用途 / Use |
| --- | --- |
| [datasets.md](datasets.md) | 辨别工程、完整录制、点文件、时间和参考字段。 |
| [EXPERIMENT_WORKFLOW.zh-CN.md](EXPERIMENT_WORKFLOW.zh-CN.md) | 由问题定义走到录制、六束核验、原生生成和独立评分。 |
| [EXPERIMENT_WORKFLOW.md](EXPERIMENT_WORKFLOW.md) | English recording, native generation and evaluation workflow. |
| [algorithm-integration.md](algorithm-integration.md) | 把同份观测交给本地适配器，再导入估计轨迹。 |
| [api-reference.md](api-reference.md) | 核对桥接请求、二进制点字段和时间精度。 |
| [SPEC_CONTRACT.md](SPEC_CONTRACT.md) | 查询原生坐标系、外参方向、时钟及多普勒符号。 |
| [RESEARCH_KIT.md](RESEARCH_KIT.md) | 在命令行生成原生观测，组织对照、运行和判分。 |
| [MEASUREMENT.md](MEASUREMENT.md) | 区分理想观测与统计测量模型及验证条件。 |
| [NATIVE_TRAJECTORY.md](NATIVE_TRAJECTORY.md) | 选择或导入六自由度轨迹，核对采样与输出。 |
| [EXTERNAL_ODOMETRY.md](EXTERNAL_ODOMETRY.md) | 复查外部里程计在固定原生序列上的设置与结果。 |
| [FMCW_LIO_INPUT.md](FMCW_LIO_INPUT.md) | 生成符合 FMCW-LIO 适配器约定的激光和 IMU 输入。 |
| [OFFICIAL_LIO.md](OFFICIAL_LIO.md) | 复查官方 FMCW-LIO 在匹配模拟输入上的独立回放。 |
| [IMU_START.md](IMU_START.md) | 检查静止初始化样例的前缀和时序。 |
| [IMU_PARITY.md](IMU_PARITY.md) | 区分两套实现的 IMU 时钟和比较范围。 |
| [PARITY.md](PARITY.md) | 复查原生和浏览器在相同受控条件下的已验证一致性。 |

## 测量验证与实验记录

| 文档 / Guide | 用途 / Use |
| --- | --- |
| [DATA_VALIDITY.zh-CN.md](DATA_VALIDITY.zh-CN.md) | 区分数值核验、仿真下游实验与实测外推。 |
| [VALIDATION.zh-CN.md](VALIDATION.zh-CN.md) | 定位早期工程核验的版本和适用范围。 |
| [P1_VERIFICATION.md](P1_VERIFICATION.md) | 复查原生 CTest、误差和 CPU 基准记录。 |
| [CONTROLLED.md](CONTROLLED.md) | 复跑在相同原生点集上切换多普勒观测的对照。 |
| [NATIVE_BENCH.md](NATIVE_BENCH.md) | 查询原生发射与求交吞吐的同数据计时。 |
| [NATIVE_EXPERIMENTS.md](NATIVE_EXPERIMENTS.md) | 复查 Windows 生成、噪声和估计验证记录。 |
| [CHIRPS.md](CHIRPS.md) | 从选定原生回波生成复基带样本并检查峰值。 |
| [OPTICS.md](OPTICS.md) | 复查有限光束、不同反射体和接收机近似。 |
| [REAL_INPUT.md](REAL_INPUT.md) | 了解本地提取 Boreas-RT Aeva 残差的输入边界。 |
| [REAL_TIMING.md](REAL_TIMING.md) | 检查参考时序、杆臂和符号的敏感性试验。 |
| [RESIDUAL_PILOT.zh-CN.md](RESIDUAL_PILOT.zh-CN.md) | 复查逐回波分布和留出序列结果。 |
| [INJECT.md](INJECT.md) | 以本地已授权残差库运行仿真压力测试。 |
| [SITE_IMPORT.md](SITE_IMPORT.md) | 查看山路网格进入原生生成器的两条环线验证。 |
| [SITE_PARITY.md](SITE_PARITY.md) | 复查 T04 网格迁移后逐束对照。 |
| [SITE_PERFORMANCE.md](SITE_PERFORMANCE.md) | 解释山路数据生成的计时边界与同一性。 |
| [SOFTWAREX_PILOT.zh-CN.md](SOFTWAREX_PILOT.zh-CN.md) | 回顾定位、残差和物理实验的早期运行记录。 |
| [SOFTWAREX_FINAL_REPORT.zh-CN.md](SOFTWAREX_FINAL_REPORT.zh-CN.md) | 查历史实验结论和固定源码，不把候选构建当作当前发行。 |
| [VERIFIED_KIT.zh-CN.md](VERIFIED_KIT.zh-CN.md) | 识别旧 Windows 离线核验包的三入口及预期输出。 |

## 维护、构建和许可

| 文档 / Guide | 用途 / Use |
| --- | --- |
| [developer-guide.md](developer-guide.md) | 选择构建、测试及手册再生成命令。 |
| [INTEGRATION.md](INTEGRATION.md) | 区分浏览器、C++ 原生生成、本地桥接和外部运行方式。 |
| [RESOURCES.md](RESOURCES.md) | 核对场景、纹理、代码和其他依赖的来源与许可。 |

## 演示与复现记录 / Examples and verification

### `evidence/softwarex/`

- [FMCW-Sim: data and reproducibility examples](evidence/softwarex/README.md) · `evidence/softwarex/README.md`
- [FMCW-Sim：应用实例与复现证据](evidence/softwarex/README.zh-CN.md) · `evidence/softwarex/README.zh-CN.md`
- [Figure 4 | First return on the same beam](evidence/softwarex/fig4/README.md) · `evidence/softwarex/fig4/README.md`
- [Figure 5: Urban traffic acquisition / 都市交通采集](evidence/softwarex/fig5/README.md) · `evidence/softwarex/fig5/README.md`
- [FMCW-Sim visual workflow examples](evidence/softwarex/visual-examples/README.md) · `evidence/softwarex/visual-examples/README.md`
- [Five simulated LiDAR profiles in a moving street scene](evidence/softwarex/visual-examples/lidars/README.md) · `evidence/softwarex/visual-examples/lidars/README.md`
- [Urban point cloud mapping, coloured by Doppler](evidence/softwarex/visual-examples/mapping-doppler/README.md) · `evidence/softwarex/visual-examples/mapping-doppler/README.md`
- [Urban point cloud mapping with Doppler odometry](evidence/softwarex/visual-examples/mapping/README.md) · `evidence/softwarex/visual-examples/mapping/README.md`

### `reliability/`

- [FMCW-Sim P0 实验协议 · 从回波到速度估计](reliability/P0.zh-CN.md) · `reliability/P0.zh-CN.md`
- [Motion and angular support experiment](reliability/P0b.md) · `reliability/P0b.md`
- [External check of a downstream decision, round 1](reliability/PROTOCOL.md) · `reliability/PROTOCOL.md`
- [Can I use these data to validate my algorithm?](reliability/README.md) · `reliability/README.md`

### `p0/`

- [Reproducing the recorded-ray experiments](p0/README.md) · `p0/README.md`
- [FMCW-Sim · 物理验证与实测对照](p0/RESULTS.zh-CN.md) · `p0/RESULTS.zh-CN.md`

### `paper/`

- [FMCW-Sim manuscript evidence index](paper/CLAIM_EVIDENCE_MATRIX.md) · `paper/CLAIM_EVIDENCE_MATRIX.md`
- [Scope of the software contribution](paper/CONTRIBUTIONS.md) · `paper/CONTRIBUTIONS.md`
- [Redistribution and provenance review](paper/REDISTRIBUTION.md) · `paper/REDISTRIBUTION.md`
- [Related work and evidence notes](paper/RELATED_WORK.md) · `paper/RELATED_WORK.md`
- [Why an extruded tunnel constrains motion differently from a street](paper/geometry/README.md) · `paper/geometry/README.md`
- [Uninterrupted odometry on prescribed routes](paper/long/README.md) · `paper/long/README.md`
- [Receiver limits and independent physics replay](paper/optics/README.md) · `paper/optics/README.md`
- [What limits offline dataset generation?](paper/performance/README.md) · `paper/performance/README.md`
- [Recorded-ray audit and sensitivity to time blocks](paper/residuals/README.md) · `paper/residuals/README.md`
- [Browser timing and verification](paper/web/README.md) · `paper/web/README.md`

## 双语手册源码 / Bilingual manual sources

从[手册说明](tutorial/README.md)进入，读网页成品请使用[中文](https://hsief.github.io/FMCW-simulator/tutorial/index.html)或[English](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)。下表用于维护和比对章节。

| 章节 | 中文源码 | English source |
| --- | --- | --- |
| FMCW-Sim 使用手册 | [中文](tutorial/chapters/00-overview.md) | [English](tutorial/chapters-en/00-overview.md) |
| 安装与启动 | [中文](tutorial/chapters/01-install.md) | [English](tutorial/chapters-en/01-install.md) |
| 入门驾驶与体验模式 | [中文](tutorial/chapters/02-start.md) | [English](tutorial/chapters-en/02-start.md) |
| 科研工作台 | [中文](tutorial/chapters/03-research.md) | [English](tutorial/chapters-en/03-research.md) |
| 场景与载体 | [中文](tutorial/chapters/04-world.md) | [English](tutorial/chapters-en/04-world.md) |
| 传感器与扫描设计 | [中文](tutorial/chapters/05-sensors.md) | [English](tutorial/chapters-en/05-sensors.md) |
| 误差、IMU 与求解器参数 | [中文](tutorial/chapters/06-parameters.md) | [English](tutorial/chapters-en/06-parameters.md) |
| 录制、保存与恢复 | [中文](tutorial/chapters/07-recording.md) | [English](tutorial/chapters-en/07-recording.md) |
| 数据导入与模式 A–D | [中文](tutorial/chapters/08-datasets.md) | [English](tutorial/chapters-en/08-datasets.md) |
| 开源算法与自定义接入 | [中文](tutorial/chapters/09-algorithms.md) | [English](tutorial/chapters-en/09-algorithms.md) |
| 评价指标与批量实验 | [中文](tutorial/chapters/10-evaluation.md) | [English](tutorial/chapters-en/10-evaluation.md) |
| 标准导出与原生工具 | [中文](tutorial/chapters/11-export.md) | [English](tutorial/chapters-en/11-export.md) |
| 工程、编辑与进阶操作 | [中文](tutorial/chapters/12-advanced.md) | [English](tutorial/chapters-en/12-advanced.md) |
| 运动平台与同帧截图 | [中文](tutorial/chapters/13-motion.md) | [English](tutorial/chapters-en/13-motion.md) |
| 常见问题与排查 | [中文](tutorial/chapters/14-faq.md) | [English](tutorial/chapters-en/14-faq.md) |
| 功能索引与来源 | [中文](tutorial/chapters/15-reference.md) | [English](tutorial/chapters-en/15-reference.md) |
