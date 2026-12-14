# Standard Export and Native Tools

## 7. Standard Export, Coordinates, and File Purposes

Open **Research → Bridge & Export → Standard sensor and trajectory data export (科研 → 桥接导出 → 标准传感器与轨迹数据导出)**. The page displays the recorded-frame count and current frame number. The export controls have the following scope:

| Button | File | Scope / conditions |
|---|---|---|
| Current-frame point cloud (.pcd v0.7) | `fmcw_frame_N.pcd` | Current frame; disabled when the point count is zero |
| Current-frame point cloud (.ply ASCII) | `fmcw_frame_N.ply` | Current frame in ASCII format |
| Current-frame point cloud (.csv complete columns) | `fmcw_frame_N.csv` | Readable current-frame columns, including nanoseconds and uncertainties |
| High-performance binary frame (.fmcwbin) | `fmcw_frame_N.fmcwbin` | 40 B/point; float32 measurements and int64 nanoseconds |
| Multiple-IMU sequence (.csv · N samples) | `fmcw_imu_SCENE.csv` | IMU from the frames currently retained in the workbench |
| Sensor calibration extrinsics (.json) | `fmcw_calibration_SCENE.json` | Nominal calibration from the current sensor configuration; before using it with an old archive, verify that it belongs to the same acquisition |
| Ground-truth/reference trajectory (TUM .txt) | `gt_trajectory_SCENE.tum.txt` | Requires a valid reference for every frame in the current record |
| Estimated trajectory (TUM .txt) | `est_ALGORITHM_SCENE.tum.txt` | Current built-in algorithm estimate, not an external worker's output |
| Complete experiment report (.json) | `experiment_report_SCENE_ALGORITHM.json` | Configuration, summary metrics, and current frame history; use Dataset Center for a complete point-cloud archive |
| Save project snapshot (.fmcwproj.json) | `fmcw_studio_SCENE_seedSEED.fmcwproj.json` | Configuration snapshot |

Measured points use the LiDAR FLU frame: +X forward, +Y left, and +Z up, in meters. Velocity is in m/s, acceleration in m/s², and angular velocity in rad/s. Each TUM row is `timestamp tx ty tz qx qy qz qw`; quaternion order is xyzw and the quaternion must be unit-normalized. External algorithms return the LiDAR optical-center pose in their own fixed world frame. Nanosecond times are stored as decimal strings. The file's content hash is neither the bytewise SHA-256 of the downloaded file nor a cryptographic signature.

## 9. Native Generator and Web Scan-Table Interchange

### 9.1 Common Native CLI Parameters

```bash
build/p1/fmcw_dataset --out data01 --scene dynamic \
  --trajectory slalom --frames 30 --rate 10 --columns 180 \
  --pattern rotating --level 1 --seed 42 --threads 1
```

| Parameter | Default | Range / meaning |
|---|---|---|
| `--out` | Required | A new directory; an existing directory is rejected |
| `--scene` | street | `street/tunnel/dynamic` |
| `--site-mesh` | None | Replaces the built-in scene with a supplied PLY scene; cannot be combined with `--scene` |
| `--trajectory` | straight | straight is constant-attitude straight motion at 5 m/s; slalom is also available |
| `--trajectory-csv` | None | Header `t,x,y,z,qx,qy,qz,qw`, using the world-from-body pose convention; replaces `--trajectory` |
| `--frames` | 30 | 1–100000 |
| `--rate` | 10 Hz | 1–120 Hz |
| `--columns` | 180 | 1–65536; fixed 16 rows |
| `--pattern` | rotating | rotating/grid/risley; rotating elevations −15° to +15° at 2° intervals; grid is 120°×30° |
| `--rays` | None | Custom nominal scan table, replacing pattern and columns |
| `--threads` | 1 | Must not exceed the runtime maximum thread count; serial builds permit only 1 |
| `--seed` | 42 | Unsigned 64-bit integer |
| `--sync` | 0 s | Emission-clock offset with absolute value no greater than 1 s |
| `--level` | 0 | 0 produces ideal observations; 1 enables statistical observation terms |

Level 1 accepts `--range-sigma` (m, default 0.02), `--doppler-sigma` (m/s, 0.05), `--correlation` (0.25), `--dropout` (0.01), `--outliers`, `--outlier-scale` (10), `--range-step`, `--doppler-step`, `--velocity-limit`, `--accel-sigma`, `--gyro-sigma`, `--accel-walk`, `--gyro-walk`, and `--imu-offset`. Statistical terms without another stated default are zero. These options require `--level 1`. Their ranges and physical interpretation are described in the sensor-error chapter and measurement contract. They are synthetic parameters rather than measured hardware calibration.

Native output includes `config.json`, `obs.csv`, `tof.csv`, `imu.csv`, `poses.csv`, `truth.csv`, and `actors.csv`. Custom scans additionally save `rays.csv`, and a custom trajectory is copied to `trajectory.csv`. `config.json` is written only after the other CSV files close successfully. A missing configuration or abnormal exit indicates incomplete output. Algorithm input consists of observations and nominal calibration; `poses/truth/actors` are reserved for post-run evaluation.

The native CLI uses its own trajectories and geometric measurement scenes and does not run the web application's Rapier driving/collision engine. Importing a web scan table into the native generator transfers only nominal beam directions, times, and channels. It does not transfer Bistro, vehicle collision history, weather, noise, or recorded history.

### 9.2 The Three Alt+K Quick-Action Tabs

**Scene & View (场景与视图):** Selecting a scene switches it and resets the trajectory. One-step actions provide **Scene only / Doppler point cloud / Top-down accumulated map / Single step / Save project configuration (仅三维场景 / 多普勒点云 / 俯视累积地图 / 单步运行 / 保存工程配置)**, or navigate to **Sensor Design / Datasets / Batch Experiments (传感器设计 / 数据集 / 批量实验)**. Opening the panel pauses execution; click Run after closing it to resume.

**Native Experiment (原生实验):** Select `rays.csv · FN · H Hz` to download the current frame's nominal scan table. Its header is `dt_scan,ux,uy,uz,ring`. The scan rate must be within 1–120 Hz, the ray count must not exceed 1,048,576, and timestamps must lie in `[0,T)`. If a ray lies exactly at the period endpoint, the panel rejects it and recommends a half-open interval or a mechanical-scan preset.

```bash
./bin/fmcw_dataset --out run01 --scene street --level 1 --seed 2026 --rate 10 --rays rays.csv
python3 research/kit.py run run01 scores01 --ablation
```

The rate must match the exported scan table. `--rays` cannot be combined with `--columns/--pattern`. On Windows, replace the executable path on the first line with `.\bin\fmcw_dataset.exe`.

**Results Comparison (结果对照):** Select or drag in a native `report.json/summary.json` file, no larger than 8 MiB, with a seed representable as a safe integer. The view displays Scene/Seed/Level/σv/Δt/Model/ATE/RPE/Lag/velocity/Doppler/Hits. It reads a completed report rather than rerunning native algorithms in the browser.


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
