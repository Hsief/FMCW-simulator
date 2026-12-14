# 数据导入与模式 A–D

<figure class="screenshot"><button type="button" aria-label="放大：数据集中心：选中完整归档后核对帧数、点数、Doppler、IMU 和参考质量，再启动对应模式。"><img src="images/dataset-center.jpg" alt="数据集中心：选中完整归档后核对帧数、点数、Doppler、IMU 和参考质量，再启动对应模式。" loading="lazy" width="1363" height="936"></button><figcaption>数据集中心：选中完整归档后核对帧数、点数、Doppler、IMU 和参考质量，再启动对应模式。 </figcaption></figure>
## 6. 导入数据、字段映射、扰动与重建

### 6.1 选择正确的导入文件

数据集中心点击 **导入完整序列 / 点云 / IMU / TUM**。一次选择一个文件，界面随后显示解析/校验结果。完整原生 JSON v2 的哈希、帧数和有限数值检查通过后才加入数据集；相同 ID 但不同内容会作为“导入副本”处理，避免覆盖本地不同记录。

| 格式 | 实际支持 | 输入注意点 |
|---|---|---|
| `.fmcw4d.json` | 原生 v2、旧 v1 完整序列 | 记录可有 IMU、标定、参考与估计；v1 已丢失的精度和字段不能恢复 |
| `.fmcwbin` | 带原生文件头的一个扫描 | 16 B 文件头、40 B/点、小端；精确保留 int64 纳秒，不含 IMU/标定/位姿 |
| `.bin` | 无文件头 float32 点记录，4/5/6 列 | 若检测到 FMCW 文件头则转原生解码；否则必须先选正确 stride |
| `.pcd` | ASCII PCD | 不支持 binary/compressed PCD |
| `.ply` | ASCII PLY | 一个扫描，按 properties 判断可用字段；外部算法生成的 binary PLY 不是此浏览器导入口的直接支持格式 |
| 点云 `.csv` | 表头识别或默认列位 | 单帧导入，不能仅靠 CSV 中 frame 列自动创建完整多帧序列 |
| IMU `.csv` | 导出列名或旧 7 列数值 | 先选择要挂载的点云序列；文件名含 imu 或使用受支持的 IMU 表头 |
| `.tum` / `.txt` | `timestamp tx ty tz qx qy qz qw` | 数据集中心把它当参考轨迹；算法估计要走桥接页入口 |
| `.bag` / `.db3` / `.mcap` | 浏览器不直接支持 | 需要自己的本地转换器；仓库 ROS2 reader skeleton 不是完成的转换器 |

两项 **生成合成地库演示 (45帧)** 和 **生成合成都市演示 (45帧)** 生成的是合成演示，内部旧 ID 中的 `fmcw_lio_sample` / `boreas_rt_sample` 不代表下载了真实 FMCW-LIO/Boreas 数据。

### 6.2 字段映射与坐标转换

导入前在 **字段映射与坐标系转换 (CSV / BIN)** 选择：

| 控件 | 默认 | 可选值与作用 |
|---|---|---|
| 坐标系转换 | `ROS REP-103 (原样)` | `KITTI Cam → ROS` 做 `(x,y,z)→(z,-x,-y)`；`右手系 Y 翻转` 做 `(x,-y,z)` |
| 时间戳单位 | 秒 | 秒、毫秒、微秒、纳秒，对应乘 1、1e−3、1e−6、1e−9 |
| Doppler 符号翻转 | `+1 (负值=接近)` | `-1 (符号翻转)` 将输入速度乘 −1 |
| BIN 每点 Float32 数 | 6 | 4=`x y z i`；5=`x y z i v_d`；6=`x y z i v_d t` |

当前 UI 只暴露这四项，没有任意列序号编辑表。CSV 无表头时默认 `x,y,z,intensity,doppler,timestamp` 为第 0–5 列，ring 缺省；有表头时自动识别 x/y/z、intensity/reflectivity、doppler/velocity、timestamp/time/t/ts、ring/channel，另识别 `timestamp_ns,time_offset,range_std,doppler_std`。建议给 CSV 写明确表头，避免把不相关的含 vel 字段误作径向速度。

需注意实现范围：坐标转换和所选时间单位由 CSV 解析器使用；无头 BIN 的解码调用只接收 stride 与 Doppler 符号，不能假定同一面板上的坐标/单位设置会再转换 BIN。原生 `.fmcwbin` 直接遵循自身纳秒布局。纳秒字符串不得先转 JavaScript Number，否则大整数可能失去精度。

字段审计卡显示 **XYZ、Intensity、Doppler、Timestamp、Ring、IMU、GT/Ref**。缺失 Doppler 不能视为测得零速；导入几何点云中的数字占位不使外部 FMCW 算法自动具备可用 Doppler。没有参考轨迹时 ATE/RPE 显示 N/A 是正确结果。

### 6.3 关联 IMU 与参考轨迹

**IMU**：先点选数据集，再上传 IMU CSV。样本按 `(上一帧时间戳, 当前帧时间戳]` 分配，首帧使用一个名义扫描周期作为左边界。界面报告挂载数/总样本数；区间外样本不分配至最后一帧。没有时间重叠会报错。输入时间必须同一基准；加一份不匹配的 IMU 文件不能修复时间同步。

**参考 TUM**：先点选数据集，再从数据集中心上传 `.tum/.txt`。按最近时间匹配，容差为半个名义扫描周期、至少 0.01 s；没有扫描周期时默认容差 0.05 s。匹配不到的帧保留无参考状态，不进行按行号关联。两个操作都会创建派生数据集，原始只读记录保留。

### 6.4 模式 B：生成扰动副本再启动

1. 在 **已加载数据集** 选中原始数据。
2. 修改 **模式 B · 真实数据非破坏性扰动** 中的参数。
3. 点击 **生成扰动副本**。新数据集有新版本标签、哈希与派生来源，并自动选中。
4. 再点击 **启动模式 B** 回放这个副本。仅点“启动模式 B”不会自动把当前输入框中的扰动重新加一次。

| 可见控件 | 默认 | 输入步长/范围 |
|---|---:|---|
| 附加测距噪声 σ (m) | 0.04 | 0.01 |
| 附加 Doppler 噪声 (m/s) | 0.08 | 0.02 |
| Doppler 零偏 (m/s) | 0 | 0.05 |
| 额外点云缺失率 | 0.05 | UI 0–0.9，步长 0.05 |
| 时间偏移 Δt (s) | 0 | 0.005 |
| 失锁起始帧 (-1关) | −1 | 整数输入；−1 关闭 |
| 失锁结束帧 | −1 | 与起始帧共同定义窗口 |
| 版本标签 | `v1` | 文本，用于区分副本 |

默认扰动配置还有未在该页单独显示的 `seed=4242`、`extraOutlierRate=0.02`、`addImuAccelBias=0.05`、`addImuGyroBias=0.005`。因此“可见噪声格都填零”不自动意味着所有扰动都关闭；以派生记录中的完整配置为准，严格理想对照应使用原始理想数据或明确设置完整配置。

### 6.5 模式 C / D：先重建，再重扫描

1. 选择包含足够几何覆盖的观测数据集。
2. 设置 **体素(m)**：默认 1.1 m，UI 范围 0.5–3.0、步长 0.1。
3. 点击 **执行 Surfel 重建**。检查 **总重建面元** 与 **真实观测区 observed / 稀疏推估区 inferred / 地面补全区 completed** 数量。
4. 选择 **进入模式 C：重建环境重扫描**；需要叠加虚拟动态物体和遮挡时选 **进入模式 D：虚实融合 (叠加虚拟动态目标 + 遮挡)**。
5. 回工作台设置新传感器与运动，再运行/录制新扫描。

重建几何的依据和推断区比例要保留在报告中。C/D 产生的是基于重建环境的新仿真观测，不能称为换装传感器后采到了原来的现实世界。不同源数据重建后要重新检查面元计数，避免误用上一份数据生成的重建结果。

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
