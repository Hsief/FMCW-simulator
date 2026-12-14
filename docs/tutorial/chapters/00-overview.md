# FMCW-Sim 使用手册

<div class="tag-row"><span class="tag">21 个场景</span><span class="tag">14 个传感器预设</span><span class="tag">11 种扫描机制</span><span class="tag">3 个上游算法</span><span class="tag">图文操作 / 离线可读</span></div>

FMCW-Sim 是一个 FMCW 激光雷达仿真与定位建图实验平台。平台支持汽车、无人机等载体的交互驾驶，在三维场景中产生带逐点时间和径向速度的点云；支持设计扫描方式、配置误差和 IMU、录制完整序列，并将同一份观测输入不同算法。

本手册依据当前版本的界面和实现编写。第二章提供“驾驶 → 点云显示 → 采集 → 保存”的完整操作流程，其余章节提供各模块的功能与参数说明。界面处于不同模式时，按钮名称和显示位置会变化；操作步骤都注明了入口与生效条件。

<div class="cards"><a class="card" href="#ch-install"><strong>安装与配置</strong><span>在线体验、Windows / Ubuntu Release、源码开发与 C++ 编译。</span></a><a class="card" href="#ch-start"><strong>驾驶入门</strong><span>驾驶按键、真实 Doppler、路线巡航、盲驾与六项挑战。</span></a><a class="card" href="#ch-algorithms"><strong>算法运行</strong><span>导出完整序列，运行 DICP、Dynamic-ICP 或官方 FMCW-LIO。</span></a></div>

## 工作流程选择

| 使用目的 | 操作路径 | 输出文件或记录 |
|---|---|---|
| 运动平台 Doppler 观测 | 入门操作 → 点云/盲驾，或同帧捕获 | 带速度和色标的截图、原始速度数据 |
| 得到可复用的驾驶数据 | 录制与保存 → 数据集中心 | 完整 `.fmcw4d.json`，而不是仅保存工程 |
| 比较扫描模式与参数 | 传感器设计 → 科研工作台 → 实验评估 | 完整配置、输入哈希、有效帧数、轨迹与汇总 |
| 测试开源建图算法 | 完整序列 → 算法接入 → 轨迹导入 | 实际估计 TUM、PLY、运行清单 |
| 使用真实数据 | 数据集导入 → 字段核验 → 模式 A/B | 原始记录、派生版本、参考质量和处理参数 |
| 搭建自定义世界 | 场景与载体 → 场景编辑 → 工程快照 | 配置和原始模型文件；注意模型恢复边界 |

## 数据类别与术语

**观测**是算法能够接收的点云、Doppler、逐点时间和 IMU；**参考/真值**用于仿真核验或评分；**估计**是算法从观测计算的位姿和地图。外部适配器不会把仿真真值当作估计结果。内置合成实验的共同初始位姿先验会在实验章节明确说明。

点的 Doppler 是目标相对于光心、沿该点视线的速度分量，不是车速仪表，也不是整点的三维运动速度。移动平台扫描静态建筑时会产生非零 Doppler；只旋转观看相机不会改变平台速度。

## 手册导航与检索

- 左侧菜单选择章节，再点该章的小目录直接定位功能。每页底部可前后翻章。
- 顶部搜索支持中文标签、英文名称、参数 ID、扩展名和命令；多个词用空格分隔。按 `/` 聚焦搜索，`Esc` 返回阅读。
- 命令块右上角可复制；先按自己的环境改文件路径。Bash 与 PowerShell 的续行符不同。
- 所有截图都来自实际应用操作，点击可以放大。它们展示功能位置，不作为新算法精度或 GPU 性能证明。
- **打印手册**会打印全部章节；离线 ZIP 解压后直接打开 `index.html`。这份教程无需网络依赖。模拟器本体仍须通过本地 HTTP 服务启动。

## 版本与实现范围

本手册对应统一的 **v1.0.0 / main**。更新后的站点入口是 [在线工作台](https://hsief.github.io/FMCW-simulator/)，软件与离线教程见 [Release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0)。源代码 [GitHub 仓库](https://github.com/Hsief/FMCW-simulator) 保留实验协议、结果来源和许可说明。

模拟器包含可配置物理与统计模型，商业风格预设是近似模型。真实传感器噪声、材料和系统误差仍需独立标定。软件回退截图可能与本机 WebGL 画面不同，功能是否依赖 WebGL 会在相应步骤说明。

<figure class="screenshot"><button type="button" aria-label="放大：真实驾驶与录制示例：载体经过物理运动后暂停，画面保留 2.2 m/s 速度、17 帧录制和带符号 Doppler 点云。"><img src="images/driving-recording.jpg" alt="真实驾驶与录制示例：载体经过物理运动后暂停，画面保留 2.2 m/s 速度、17 帧录制和带符号 Doppler 点云。" loading="lazy" width="1363" height="936"></button><figcaption>真实驾驶与录制示例：载体经过物理运动后暂停，画面保留 2.2 m/s 速度、17 帧录制和带符号 Doppler 点云。 </figcaption></figure>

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
