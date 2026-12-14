# 录制、保存与恢复

<figure class="screenshot"><button type="button" aria-label="放大：停止采集后的保存菜单：17 帧、30,675 点。完整序列下载与单帧、地图、轨迹、工程快照分别提供。"><img src="images/save-recording.jpg" alt="停止采集后的保存菜单：17 帧、30,675 点。完整序列下载与单帧、地图、轨迹、工程快照分别提供。" loading="lazy" width="1363" height="936"></button><figcaption>停止采集后的保存菜单：17 帧、30,675 点。完整序列下载与单帧、地图、轨迹、工程快照分别提供。 </figcaption></figure>
## 5. 采集、保存、恢复与工程分享

### 5.1 一次完整录制的生命周期

**采集 → 驾驶/巡航 → 停止并归档 → 检查本地保存状态 → 下载完整序列 → 恢复检查** 是推荐流程。

开始采集后，系统另外维护全量录制缓冲，不只保留视口的短历史。每 16 帧把一批点云、IMU 和目录中的已落盘帧数原子写入 IndexedDB；正常停止后保存剩余帧并计算 SHA-256 内容清单。录制中关闭/刷新页面时可恢复已提交批次，未提交的内存尾部不在恢复范围内。若自动保存失败，数据仍可能在当前页面内存，提示会要求停止录制并下载备份。

录制期间切场景、切载体、载体重置、传送、算法切换与部分配置操作受限。先停止并等待保存完成，再改变这些条件。切换体验/科研模式会先结束当前录制。录制数增加代表获取了扫描帧；单纯点“运行”并不等于已经创建了一份完整录制。

### 5.2 保存菜单中的每种文件

| 按钮 | 保存范围 | 适合用途 |
|---|---|---|
| **保存完整 4D 序列数据集 (.fmcw4d.json · N帧)** | 完整序列、点字段、IMU、可用参考与原估计、名义标定、录制配置和完整性信息 | 备份、回放、上游算法输入；首选格式 |
| **当前点云 .PCD** | 当前一个扫描帧 | 点云工具查看；不是整段序列 |
| **当前点云 .CSV** | 当前帧的可读观测列 | 表格检查、脚本处理 |
| **累积建图 .PCD** | 当前浏览器内置算法的累积地图 | 查看该次内置估计地图；不是外部上游 PLY |
| **轨迹 GT/SLAM .TUM** | 分别下载有参考的帧与原有估计帧的轨迹 | 时间戳轨迹分析；浏览器可能询问是否允许多文件下载 |
| **IMU 惯导 .CSV** | 导出所选录制的 IMU 序列 | IMU 分析或关联 |
| **工程快照 .JSON** | `.fmcwproj.json`，配置快照 | 重建实验配置；不含录制观测序列 |
| **打开科研数据集中心管理已录数据** | 跳转界面 | 恢复、导入、下载与回放 |

保存菜单优先使用当前正在录制的完整快照或最近一次完成的录制；没有完整录制时可导出当前保留的运行历史。因此应检查“可导出帧”是否就是希望备份的长度。科研 **桥接导出** 中的标准单帧、IMU、GT/估计按钮使用工作台当前 `recordedFrames`；需要保证完整长度时使用数据集中心的 **下载完整序列**。

### 5.3 浏览器存储与恢复

1. 点击 **科研 → 数据集**，找到 **此浏览器已保存**。
2. 查看状态：**完整保存**，或 **未结束录制：已落盘部分可恢复**。录制正在进行的条目显示的只是已落盘帧。
3. 点击 **打开 / 恢复**，系统才加载点云并校验存储哈希；启动页面时只读目录，不会自动把所有大数据集放入内存。
4. 在 **已加载数据集** 列表点选条目。检查它是 **已保存到此浏览器**，还是 **内存版本 · 请保存或下载**。
5. 对当前条目可点 **保存到此浏览器** 或 **下载完整序列 (N 帧)**；需要删除时使用 **删除本地记录 / 删除数据集**。删除会移除目录及对应存储帧；已下载到磁盘的文件不受影响。

“浏览器本地”按网址的 origin 与浏览器配置隔离，`localhost:3000` 和 `127.0.0.1:3000` 就是不同来源，更换端口、浏览器或 profile 也不能直接看见原来的记录。清理网站数据、隐私模式或浏览器空间回收都可能丢失记录。**申请长期保留** 只是向浏览器请求更持久的配额策略，界面以实际批准结果为准；它不是磁盘备份。配额条包括本网站全部存储，不是本机剩余硬盘空间。

### 5.4 工程快照与分享链接

在 **分享** 菜单点击 **复制可复现分享链接 (#share=...)**，链接保存场景、seed、时段、天气、载体、轨迹类型、目标速度、算法 ID、部分雷达扫描字段和盲驾状态。它不包含录制点云、IMU、全部高级噪声参数或导入的外部资源；需要完整配置用 **导出工程 JSON**，需要数据用 `.fmcw4d.json`。

`.fmcwproj.json` v2.1 包含实验模式、场景与尺寸、环境、自定义对象、载体/雷达/IMU 配置、第二雷达、算法 ID 与参数。恢复它会重建场景并重置模拟，不是继续保存时的运行帧。**导入工程 JSON / 恢复项目快照** 才是工程文件入口；数据集中心不接受项目文件作为观测序列。

## 1. 保存方式与数据范围

**分享链接、工程快照、观测序列和截图保存的是不同内容。** 要复现算法输入，应保存完整观测序列；要继续修改场景配置，应另存工程快照。

| 使用目的 | 应使用的入口与产物 | 能保留的主要内容 | 不会保留的内容 |
|---|---|---|---|
| 共享基本场景与雷达配置 | 顶部“分享”；驾驶界面“分享 → 复制可复现分享链接” | 场景、种子、载体类型、轨迹模式、目标速度、主雷达的部分扫描参数、光照、天气、算法 ID、是否隐藏场景 | 当前车辆位姿、已行驶轨迹、观测帧、编辑对象、完整噪声/标定参数、IMU、自定义扫描表、当前镜头与全部图层 |
| 保存后继续调整自己的工程 | “保存项目快照”或“导出工程 JSON”；文件扩展名 `.fmcwproj.json` | 工程配置、主/次雷达配置、IMU、载体与轨迹配置、自定义对象字段、算法与参数、环境、世界尺度和种子 | 已录观测、求解器内部状态、完整纹理资源包、当前物理状态、桥接令牌 |
| 给算法重新运行完全相同的观测 | “采集/录制序列 → 停止”，然后下载完整 `.fmcw4d.json` | 逐帧观测、时间、校准信息，以及档案内明确分离的参考字段 | 用工程文件代替序列不能补回这些观测 |
| 留存某个时刻的画面 | 视口“PNG”或浏览器整页截图 | 当时可见画面 | 原始点数据、逐点时间、真实速度数组、算法可执行输入 |
| 留存专用运动捕获页的五种扫描与运动证据 | “Export motion + points” → `FMCW-Sim-motion-fN.json` | 运动帧、同帧五种扫描、配置、物体状态、点级参考与数值统计 | 它不是数据集中心的标准 `.fmcw4d.json` 文件，不得仅改后缀后交给序列导入器 |

### 1.1 保存并恢复工程

1. 若正在录制，先停止录制并导出完整序列。
2. 在科研界面进入“仿真工作台”，打开左侧“世界与场景”，滚动到“保存项目快照”。驾驶界面也可以从“分享 → 导出工程 JSON”或“保存 → 工程快照 .JSON”保存。
3. 浏览器请求下载 `fmcw_studio_场景_seed种子.fmcwproj.json`。
4. 恢复时，在“世界与场景 → 恢复项目快照”或驾驶界面“分享 → 导入工程 JSON”选择该文件。
5. 检查场景、主雷达、载体和对象树，再开始新的运行。恢复会重新建立仿真和轨迹，不会接着旧录制的最后一帧继续。

快照当前写出 schema `2.1`。其中虽记录了 `appMode`，恢复函数没有根据它切换“驾驶/科研”界面；恢复后仍应检查当前所在界面。侧栏大小、双雷达小窗是否打开、镜头、图层和桥接连接状态也不属于完整恢复范围。

**外部模型要单独保留原文件。** 快照中会写入自定义对象及网格字段，但当前 JSON 解析没有恢复 `Float32Array`/`Uint32Array` 网格缓冲，也不会打包 GLB/GLTF 的材质与纹理缓存。跨会话恢复自导模型、桥梁或隧道资产时，不能保证几何与外观完整还原。保留原模型，在新会话重新导入并检查后再采集。

### 1.2 分享链接的范围

链接使用 `#share=...` 携带 JSON 编码的配置，没有把完整工程或点云上传成云端项目。接收者仍需能够访问链接指向的同一网页版本和场景资源。

分享中实际保存的主雷达字段是：预设 ID、FMCW/ToF 类型、扫描机制与模式、扫描率、通道数、每通道采样数、水平视场、上下垂直视场和最大量程。完整噪声参数、外参、逐点时序开关、自定义 CSV 扫描表并不在其中。因此，两个相同的分享链接不等于两份逐点完全一致的观测档案。

点击后应检查浏览器是否允许复制。若没有得到可用剪贴板内容，可以从地址栏复制已经更新的 `#share` 地址。分享 URL 由当前网站的域名和路径构成，不包含语言、`capture=motion` 等查询参数；这些特殊入口应直接分享完整入口地址。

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

## 录制前后核对表

| 阶段 | 应核对 | 未通过时的处理 |
|---|---|---|
| 开始前 | 场景、载体、传感器体制、记录目的；测试一次暂停与恢复 | 如果将进行算法对比，先保存传感器配置，并为每个条件新建独立录制。 |
| 录制中 | 帧数持续增加，仿真时间前进；若测试载体运动，位姿和车速亦应变化 | 若时间或帧数不变，恢复仿真并重新验证。速度着色本身不能证明载体正在运动。 |
| 停止后 | 等待保存提示；确认完整序列导出项的帧数 | 打开下载列表确认文件已写入。单帧 PCD/CSV、地图和工程快照均不能替代完整输入。 |
| 重新打开 | 在数据集中心导入成品，核对帧数、点数、时间顺序及 Doppler、IMU、参考状态 | 若缺少参考，保留该事实。不要补零或将估计轨迹作为真值。 |

建议在验证完成前保留原始录制与原始配置。转移到其他设备时优先复制完整归档，而不是仅导出可视化截图。
