# 标准导出与原生工具

## 7. 标准导出、坐标和文件用途

进入 **科研 → 桥接导出 → 标准传感器与轨迹数据导出**。页面标出已录帧数和当前帧号；按钮范围如下：

| 按钮 | 文件 | 范围 / 条件 |
|---|---|---|
| 当前帧点云 (.pcd v0.7) | `fmcw_frame_N.pcd` | 当前帧，点数为零时禁用 |
| 当前帧点云 (.ply ASCII) | `fmcw_frame_N.ply` | 当前帧 ASCII |
| 当前帧点云 (.csv 完整列) | `fmcw_frame_N.csv` | 当前帧可读列，包含 ns 与不确定度 |
| 高性能二进制帧 (.fmcwbin) | `fmcw_frame_N.fmcwbin` | 40 B/点；测量 float32，纳秒 int64 |
| 多 IMU 序列 (.csv · N条) | `fmcw_imu_SCENE.csv` | 工作台当前保留帧的 IMU |
| 传感器标定外参 (.json) | `fmcw_calibration_SCENE.json` | 当前传感器配置的名义标定；用于旧归档时必须确认确属同次采集 |
| 真值/参考轨迹 (TUM .txt) | `gt_trajectory_SCENE.tum.txt` | 需要当前记录所有帧都有可用参考 |
| 估计轨迹 (TUM .txt) | `est_ALGORITHM_SCENE.tum.txt` | 当前内置算法估计，不是外部 worker 的结果 |
| 完整实验报告 (.json) | `experiment_report_SCENE_ALGORITHM.json` | 配置、摘要指标和当前帧历史；完整点云归档仍用数据集中心 |
| 保存工程快照 (.fmcwproj.json) | `fmcw_studio_SCENE_seedSEED.fmcwproj.json` | 配置快照 |

测量点位于 LiDAR 的 FLU 坐标：+X 前、+Y 左、+Z 上，单位米；速度 m/s、加速度 m/s²、角速度 rad/s。TUM 每行是 `timestamp tx ty tz qx qy qz qw`，四元数顺序 xyzw，需单位归一。外部算法返回的是自身固定世界坐标下的 LiDAR 光心位姿。时间纳秒使用十进制字符串保存，文件的内容哈希不是下载文件字节 SHA-256，也不是签名认证。

## 9. 原生生成器与网页扫描表互通

### 9.1 原生 CLI 的常用参数

```bash
build/p1/fmcw_dataset --out data01 --scene dynamic \
  --trajectory slalom --frames 30 --rate 10 --columns 180 \
  --pattern rotating --level 1 --seed 42 --threads 1
```

| 参数 | 默认 | 范围/含义 |
|---|---|---|
| `--out` | 必填 | 新目录；已存在即拒绝 |
| `--scene` | street | `street/tunnel/dynamic` |
| `--site-mesh` | 无 | 以提供的 PLY 场景代替内置 scene，不能同时指定 `--scene` |
| `--trajectory` | straight | straight 为 5 m/s 固定姿态直行，或 slalom |
| `--trajectory-csv` | 无 | 表头 `t,x,y,z,qx,qy,qz,qw`，世界到身体关系为 world-from-body；代替 `--trajectory` |
| `--frames` | 30 | 1–100000 |
| `--rate` | 10 Hz | 1–120 Hz |
| `--columns` | 180 | 1–65536；固定 16 行 |
| `--pattern` | rotating | rotating/grid/risley；旋转仰角 −15° 到 +15°，间隔 2°；grid 为 120°×30° |
| `--rays` | 无 | 自定义名义扫描表，代替 pattern 和 columns |
| `--threads` | 1 | 不超过运行时最大线程数；串行构建只能 1 |
| `--seed` | 42 | 无符号 64 位整数 |
| `--sync` | 0 s | 发射时钟偏移，绝对值不超过 1 s |
| `--level` | 0 | 0 为理想观测；1 启用统计观测项 |

Level 1 可设 `--range-sigma` (m，默认0.02)、`--doppler-sigma` (m/s，0.05)、`--correlation` (0.25)、`--dropout` (0.01)、`--outliers`、`--outlier-scale` (10)、`--range-step`、`--doppler-step`、`--velocity-limit`、`--accel-sigma`、`--gyro-sigma`、`--accel-walk`、`--gyro-walk`、`--imu-offset`。未特别列出的统计项默认为零；这些选项要求 `--level 1`。范围/物理解释见传感器误差章节和测量契约；它们是合成参数，不是实测硬件标定。

原生输出 `config.json`、`obs.csv`、`tof.csv`、`imu.csv`、`poses.csv`、`truth.csv`、`actors.csv`，自定义扫描还保存 `rays.csv`，自定义轨迹会复制 `trajectory.csv`。`config.json` 在其他 CSV 成功关闭后才写入；缺配置或异常退出表示输出不完整。算法输入用观测和名义标定；`poses/truth/actors` 留给事后评价。

原生 CLI 使用独立的轨迹与几何测量场景，不运行网页 Rapier 驾驶/碰撞引擎。网页扫描表导入原生只传名义光束方向、时间和通道，不会把 Bistro、车辆碰撞过程、天气、噪声或历史录制一并搬过去。

### 9.2 Alt+K 快速操作的三个页签

**场景与视图**：点击即可切场景并重置轨迹；可一键 **仅三维场景 / 多普勒点云 / 俯视累积地图 / 单步运行 / 保存工程配置**，或跳转 **传感器设计 / 数据集 / 批量实验**。打开面板会暂停，关闭后点击运行恢复。

**原生实验**：点击 `rays.csv · FN · H Hz` 下载当前帧的名义扫描表。表头为 `dt_scan,ux,uy,uz,ring`；扫描周期应在 1–120 Hz 范围，射线最多 1,048,576，时间要求 `[0,T)`。若射线恰落在周期终点，面板会拒绝并建议使用半开区间或机械扫描预设。

```bash
./bin/fmcw_dataset --out run01 --scene street --level 1 --seed 2026 --rate 10 --rays rays.csv
python3 research/kit.py run run01 scores01 --ablation
```

这里 rate 必须与导出的扫描表一致。`--rays` 不和 `--columns/--pattern` 混用。Windows 把第一行路径换为 `.\bin\fmcw_dataset.exe`。

**结果对照**：选择或拖入原生 `report.json/summary.json`，最大 8 MiB、seed 必须为安全整数。它显示 Scene/Seed/Level/σv/Δt/Model/ATE/RPE/Lag/速度/Doppler/Hits，读取的是已完成的报告，不在浏览器里重新跑原生算法。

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
