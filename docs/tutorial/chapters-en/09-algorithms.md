# Open-source algorithms and custom integration


<figure class="screenshot"><button type="button" aria-label="Enlarge: English Algorithm Hub. Browser references, local NDJSON integrations and offline ROS replay have separate execution routes."><img src="images/en-upstream-algorithms.jpg" alt="English Algorithm Hub. Browser references, local NDJSON integrations and offline ROS replay have separate execution routes." loading="lazy" width="1363" height="936"></button><figcaption>English Algorithm Hub. Browser references, local NDJSON integrations and offline ROS replay have separate execution routes.</figcaption></figure>
## 8. Running three open-source FMCW LiDAR implementations

### 8.1 Execution path selection: browser bridge or offline files

| Method | Actual implementation | Required input | Execution method | Main output |
|---|---|---|---|---|
| Doppler-ICP / DICP | DICP API in official Open3D 0.19.0 | XYZ, per-point radial velocity, scan time, declared sign convention and nominal calibration | NDJSON through the local bridge or offline runner | Optical-centre TUM, PLY accumulated from estimates, run manifest |
| Dynamic-ICP | JMUWRobotics authors' code, pinned to `4e01713e6c74df20dd1ce9c7bebad268f1f96168`, NumPy backend | XYZ, Doppler, original LOS, available per-point times | Same as above | Optical-centre TUM, PLY accumulated from estimates, registration diagnostics |
| FMCW-LIO | Original IMRL C++, pinned to `5c21d1bef29a63946c2ef556dc0882fb7868c57e` | FMCW, per-point times, actual IMU samples, nominal LiDAR→IMU calibration, a sequence satisfying initialization requirements | Independent full-sequence offline replay in ROS1 Noetic | Official body poses, converted optical-centre TUM, PLY accumulated from estimates |

DICP and Dynamic-ICP are registration/odometry backends. This adapter accumulates scans at estimated poses and adds no loop closure. FMCW-LIO includes a native mapping component; the common `map.ply` output is a postprocessed accumulation of raw observations and does not represent the upstream implementation's internal deskewed PCD. All three are FMCW **LiDAR** algorithms.

### 8.2 Installing and checking the two Python upstream implementations

Use CPython 3.11 for the pinned DICP and Dynamic-ICP environment. Open3D 0.19.0 also publishes CPython 3.12 wheels for Linux and Windows x86_64. The pinned stack cannot be installed from stock PyPI with CPython 3.13 or newer. This limit applies to the two Python adapters, not the standalone web launcher or the separate ROS 1 FMCW-LIO workflow.

On Linux/WSL, run the following from the source or integration-package root:

```bash
python3.11 -m venv integrations/.venv
source integrations/.venv/bin/activate
GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt
python3 integrations/fmcw_adapter.py --algorithm doppler_icp --check
python3 integrations/fmcw_adapter.py --algorithm dynamic_icp --check
```

For Windows PowerShell, create and activate the environment as follows:

```powershell
py -3.11 -m venv integrations/.venv
.\integrations\.venv\Scripts\Activate.ps1
$env:GIT_LFS_SKIP_SMUDGE='1'
python -m pip install -r integrations/requirements.txt
python integrations/fmcw_adapter.py --algorithm doppler_icp --check
python integrations/fmcw_adapter.py --algorithm dynamic_icp --check
```

Upstream dependency installation on Windows depends on wheel availability for the selected Python version; completed upstream integration validation has primarily used Linux. If a wheel or local compilation dependency is unavailable, use WSL/Linux. An import failure is not a successful algorithm execution. The pinned dependencies include `numpy 2.3.5`, `scipy 1.17.0`, `scikit-learn 1.6.1`, `hdbscan 0.8.40`, `open3d 0.19.0` and the pinned Git commit of the authors' Dynamic-ICP. Upgrading an individual dependency changes this configuration and must not be reported as an identical environment.

`--check` must print the actual imported version/source; it does not automatically switch to an internal algorithm with the same name. A mismatched Dynamic-ICP commit, modified author core files, or an imported unrelated package with the same name causes an error. Install dependencies and start the bridge in the same Python environment.

### 8.3 Offline execution: complete archive to TUM + PLY

Download `recording.fmcw4d.json` from Dataset Center and verify that usable Doppler and nominal calibration are present. This is the recommended initial workflow and does not require an HTTP server.

```bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json \
  --output outputs/doppler_icp/estimated.tum \
  --command "python3 integrations/fmcw_adapter.py --algorithm doppler_icp" \
  --params integrations/configs/doppler_icp.json \
  --artifact outputs/doppler_icp/map.ply \
  --artifact outputs/doppler_icp/map.ply.run.json

python3 bridge/run_dataset.py --input recording.fmcw4d.json \
  --output outputs/dynamic_icp/estimated.tum \
  --command "python3 integrations/fmcw_adapter.py --algorithm dynamic_icp" \
  --params integrations/configs/dynamic_icp.json \
  --artifact outputs/dynamic_icp/map.ply \
  --artifact outputs/dynamic_icp/map.ply.run.json
```

In PowerShell, place each complete command on one line or use backticks for continuation; do not copy Bash backslash continuations directly. `python3` may not exist in the activated Windows environment and can be replaced consistently with `python`.

The default parameter file is shown below. Use the corresponding directory name for Dynamic-ICP:

```json
{
  "output_map": "outputs/doppler_icp/map.ply",
  "output_manifest": "outputs/doppler_icp/map.ply.run.json",
  "map_voxel_size": 0.15,
  "sensor_id": "fmcw_main",
  "config": {}
}
```

| Parameter / option | Description |
|---|---|
| `--input` | Complete browser observation archive, not a project snapshot |
| `--output` | Estimated TUM; the report uses the same name with `.run.json`, for example `estimated.tum.run.json` |
| `--command` | Actual NDJSON subprocess command, not a shell-script string |
| `--params` | JSON object file or inline JSON, passed unchanged to `init.parameters` |
| `--artifact` | Repeatable; after upstream shutdown acknowledgement, verifies that the specified file was created/updated during this run; does not itself generate a map |
| `--exec-dir` / `--working-dir` | Permitted execution root and relative working directory; consult `--help` for exact usage |
| `--calibration nominal.json` | Explicitly supplies verified nominal calibration for an older archive without calibration; current UI parameters are not substituted automatically |
| `output_map` / `output_manifest` | Local paths where the worker actually writes the PLY and manifest |
| `map_voxel_size` | Map voxel size, 0.15 m by default, affecting point count; retains original observed points in each cell rather than replacing them with ground truth |
| `sensor_id` | Defaults to and currently accepts only `fmcw_main`; ToF cannot supply Doppler |
| `config` | Numerical configuration of the actual upstream implementation; unknown keys cause errors, and reference trajectories or ground-truth initial values are not accepted |

**Doppler-ICP `config` parameters**: the following table contains every key accepted by this adapter. Empty `{}` selects the listed defaults; the actual values are recorded in the run manifest. `voxel_size` controls registration-input downsampling separately from the outer `map_voxel_size` used for output-map processing.

| `config` key | Default | Purpose and accepted range |
|---|---:|---|
| `voxel_size` | 0.15 m | Nonnegative; voxel-selects registration observations while retaining original returns |
| `max_correspondence_distance` | 0.3 m | Positive; geometric correspondence-distance threshold |
| `max_iterations` | 100 | Positive integer; iteration limit |
| `tolerance` | 1e-6 | Positive; convergence tolerance |
| `normal_radius` | 10.0 m | Positive; neighborhood radius for target-normal estimation |
| `normal_max_nn` | 30 | Positive integer; maximum neighbor count for normal estimation |
| `lambda_doppler` | 0.01 | Strictly between 0 and 1; Doppler-term weight |
| `reject_dynamic_outliers` | true | Boolean; enables Doppler-based dynamic-outlier rejection |
| `doppler_outlier_threshold` | 2.0 m/s | Positive; Doppler-outlier threshold |
| `outlier_rejection_min_iteration` | 2 | Nonnegative integer; iteration at which rejection starts |
| `geometric_robust_loss_min_iteration` | 0 | Nonnegative integer; iteration at which the geometric robust loss starts |
| `doppler_robust_loss_min_iteration` | 2 | Nonnegative integer; iteration at which the Doppler robust loss starts |
| `geometric_k` | 0.5 | Positive; geometric robust-kernel scale |
| `doppler_k` | 0.2 | Positive; Doppler robust-kernel scale |

Dynamic-ICP passes `config` to `Config` in the pinned author version. For example, `{"deskew": true}` enables the authors' deskewing based on estimated motion. Its fields are not interchangeable with DICP fields, and unknown keys cause errors. Reproduce a run using the author defaults recorded in its manifest, without using simulator ground truth as an initial value. FMCW-LIO uses official ROS parameter files and the offline entry point, rather than this JSON registration-parameter page.

For each subsequent run, choose a new output directory and update both output paths in the parameter file as well as `--output/--artifact`. The worker refuses to overwrite an existing map, and the runner refuses to treat stale files as new results.

After successful completion, check the TUM, PLY, both run JSON files and terminal exit code. `.partial` indicates an interruption or failure and must not be described as a complete result. Keep the PLY locally and inspect it with point-cloud software supporting binary little-endian PLY; return the trajectory to the browser through the entry described below. Maps may contain moving-object trails and scan distortion; interpret them together with the manifest's limitations.

### 8.4 Connecting the browser to the local algorithm service

1. Activate the virtual environment containing the installed upstream dependencies, then start the service from the project root:

```bash
python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --exec-dir . --allowed-origin https://hsief.github.io
```

2. Copy `FMCW_BRIDGE_TOKEN` from the startup terminal. Under **桥接导出 → 本地科研桥接服务 (Bridge/Export → Local research bridge service)**, enter URL `http://127.0.0.1:8765` and the token, then select **检测连接 (Check connection)**.
3. Once `CONNECTED` appears, verify Platform, Python and the registered IDs. ROS2/GPU detection reports the environment only; it does not establish that the selected algorithm uses those components.
4. Select the loaded complete archive on the **数据集 (Datasets)** page. Open **算法 (Algorithms)** and select **选中并打开数据集运行 (Select and open dataset runner)** on the DICP or Dynamic-ICP card. The **选择已实现的外部适配器 (Select an implemented external adapter)** dropdown on the export page provides the same selection.
5. Check field warnings and **当前运行参数 JSON（记录在运行报告中） (Current run parameters JSON, recorded in the run report)**. Choose new local filenames for `output_map/output_manifest` on every run.
6. Select **运行选中的完整数据集 (Run the selected complete dataset)**. The page sends frames in actual timestamp order, waits for each reply before sending the next frame, and displays the completed frame count.
7. Select **停止 (Stop)** if cancellation is required. Received estimates are retained as partial results; forced termination does not guarantee that map writing finishes.
8. After completion, select **下载估计 TUM (Download estimated TUM)** and **下载运行记录 (Download run record)** before **在工作台叠加轨迹 (Overlay trajectory in the workbench)**; the overlay action changes the page.

Ports 3000 and 5173 on `localhost/127.0.0.1` are allowed by default. For another site, specify the exact `--allowed-origin`, including only scheme/host/port and excluding the `/FMCW-simulator/` path. The correct option is `--allowed-origin`, not the `--allow-origin` used in older instructions. The token remains in page memory only and must be re-entered after a refresh; do not include it in share links. Browser local-network permissions may block an online HTTPS page from accessing a local HTTP service. In that case, use the local frontend or offline workflow.

### 8.5 Importing external estimates into the workbench

1. In Dataset Center, select the same observation archive used to produce the estimate.
2. Open **桥接导出 (Bridge/Export)** and select **导入离线算法的估计轨迹 (.tum / .txt) (Import an offline algorithm's estimated trajectory)**.
3. Select `estimated.tum`. Trajectory timestamps must be strictly increasing; positions and quaternions must be finite and valid.
4. The system performs one-to-one nearest-time association within 20 ms and reports matched and unmatched frames. A trajectory with no matches is rejected.
5. Inspect the external-trajectory overlay in the workbench. This view does not automatically apply SE(3) alignment or replace reference ground truth. Different algorithm world origins may produce an overall offset; the overlay itself is not an ATE/RPE score.

Do not import algorithm output through Dataset Center's TUM input: that entry declares the trajectory as a reference. If the archive contents or hash change, select the input again and rerun the algorithm; an old result must not be presented as a result for the new input.

### 8.6 FMCW-LIO: full-sequence offline ROS1 replay

FMCW-LIO does not run through the synchronous NDJSON path. Selecting it displays **离线 ROS · 本地运行后导入 (Offline ROS · Run locally, then import)** and **查看离线运行与导入 (View offline execution and import instructions)**. It requires ROS1 Noetic/catkin, PCL, Eigen, TBB/OpenMP and official Livox message definitions. The existing build script disables optional Free-Init/Ceres; replay uses initialization method 2 and a stationary prefix. A short continuous-driving sequence may be registerable by DICP yet fail to satisfy FMCW-LIO initialization requirements.

In a terminal where the original workspace has already been built and sourced:

```bash
python3 integrations/run_fmcw_lio.py --input recording.fmcw4d.json \
  --output-dir outputs/fmcw_lio \
  --upstream-dir /odometry/src/FMCW-LIO \
  --reserve-tail
```

`--reserve-tail` omits only final scans without subsequent actual IMU support and records those omissions. Without this option, insufficient coverage causes an error. `--prepare-only` prepares only the wire bundle, explicitly reports `prepared_not_run`, and does not claim completed odometry. Do not fabricate IMU samples or use reference poses to supply initialization.

**The native example matching release CI** applies to Linux/WSL development environments with Docker. First check out the following pinned upstream versions into the current directory. For existing directories, verify their versions rather than overwriting them:

```bash
git clone https://github.com/IMRL/FMCW-LIO.git upstream
git -C upstream checkout 5c21d1bef29a63946c2ef556dc0882fb7868c57e
git clone https://github.com/Livox-SDK/livox_ros_driver.git livox
git -C livox checkout 3d240d5666129e1a3052e78ee8487a04b08fdda3

build/p1/fmcw_dataset --trajectory-csv cpp_core/cli/imu_start.csv \
  --scene street --frames 200 --rate 10 --columns 180 --threads 1 \
  --level 0 --out native-data
python3 research/fmcw_lio.py native-data runs/true --reserve-tail
cp -r runs/true runs/false
```

When using a Release package, replace the generator path with `./bin/fmcw_dataset`. `runs/true` and `runs/false` share the same observations; the script enables/disables the upstream Doppler term respectively:

```bash
image=osrf/ros@sha256:7dbfb9576d8e6d226c31e06129a82aaab8702695f38eca2116918cb9b9308797
docker pull "$image"
docker run --rm --network none \
  -v "$PWD/research:/code/research:ro" \
  -v "$PWD/scripts:/code/scripts:ro" \
  -v "$PWD/livox:/livox:ro" \
  -v "$PWD/upstream:/upstream:ro" \
  -v "$PWD/runs:/runs" \
  "$image" bash /code/scripts/build_lio.sh
```

The container compiles the original node, generates/verifies the ROS bag, waits for subscriptions, isolates the ROS master, executes replay and writes the body trajectory. Perform postprocessing in the host Python environment:

```bash
python3 integrations/run_fmcw_lio.py --postprocess-only \
  --estimated-tum runs/true/results/estimated.tum \
  --input native-data --output-dir outputs/fmcw-lio
```

The result directory contains optical-centre `estimated.tum`, `map.ply` and `run.json`. `runs/true/results/estimated.tum` contains the original IMU/body poses; the common output converts these to optical-centre poses using nominal `T_body_lidar`. Postprocessing reads only `config.json`, `obs.csv` and the estimated TUM, not ground-truth files. Frames not covered during initialization are explicitly skipped, and timestamps are matched at scan end. The input TUM must already have its original time origin restored, as performed by `replay_lio.sh`. Nonzero nominal time offsets are not silently inferred by the current adapter; treat the reported error accordingly.

### 8.7 Registering a custom algorithm adapter

1. Place an executable NDJSON adapter within the directory allowed by `--exec-dir` and verify it in the terminal first.
2. Under **算法中心 → 注册自定义算法插件 (Algorithm Hub → Register custom algorithm plugin)**, enter **算法名称 (Algorithm name), 短名称 (Short name), 运行后端 (Runtime backend), NDJSON 适配器命令 (NDJSON adapter command), 工作目录 (Working directory), 使用 Doppler / 使用 IMU (Uses Doppler / Uses IMU), 超参数 JSON (Hyperparameters JSON)**.
3. Available backends are **Python 本地进程 (Local Python process), C++ 本地可执行程序 (Local C++ executable), ROS / Docker（需要用户提供 NDJSON 包装器） (ROS / Docker, requiring a user-supplied NDJSON wrapper)**. Selecting a backend does not compile or generate a wrapper automatically.
4. An example command is `python3 bridge/my_adapter.py`; the default working directory is `.`. Pipes `|`, separators `;`, `&&` and redirection strings are prohibited; the bridge starts an argv command with `shell=False`.
5. Select **保存并注册 (Save and register)**. With a bridge connection, select **推送注册 (Push registration)** on the card. Then select **选中并打开数据集运行 (Select and open dataset runner)** and run a complete archive.

Custom plugins default to `usesDoppler=true`, `usesImu=false` and parameters `{}`. Declare the actual input requirements; do not deselect required fields to bypass validation. Algorithm name and NDJSON command are mandatory, and hyperparameters must be a valid JSON object. The short name may be empty, in which case the first 14 characters of the algorithm name are used. Bundled upstream integrations are Doppler-ICP, Dynamic-ICP, and offline FMCW-LIO. A custom entry requires an executable adapter supplied by its operator.

**NDJSON protocol v2**: stdin/stdout carry one JSON object per line; flush each reply and write logs to stderr.

```json
{"cmd":"init","protocolVersion":2,"calibration":{},"parameters":{}}
```

This illustrates the structure. `calibration` must contain the actual nominal extrinsics, scan period, gravity, time offset and Doppler sign. A successful reply is `{"ok":true}`. Frame messages contain `cmd:"frame"`, `frameIndex`, `timestamp`, `dt`, fixed calibration, `pointFields`, `points` and complete `imuSamples`. The first frame has `dt=0`; subsequent frames use their actual time intervals.

```text
x, y, z, intensity, doppler, ring, timestampNs,
rangeStd, dopplerStd, timestamp, timeOffset, range, sensorId
```

This is the column order of each point array. Missing uncertainty is null, and nanoseconds are decimal strings. IMU entries are `{timestamp,timestampNs,accel:{x,y,z},gyro:{x,y,z},sensorId}`. A frame reply must contain the actual estimated optical-centre pose:

```json
{"ok":true,"pose":{"position":{"x":0,"y":0,"z":0},"quaternion":{"x":0,"y":0,"z":0,"w":1}},"inlierRatio":0.9}
```

The identity pose above illustrates the format only and is not a fabricated result to return on failure. `velocityBody` and `inlierRatio` are optional; finite pose values, unit quaternions and ratio bounds are checked. Return `{"ok":false,"error":"具体原因"}` on failure, specifying the actual reason. A worker producing files must finish writing the map and manifest after receiving `shutdown`, then reply `{"ok":true}`. Maps and covariance are not returned to the browser through the current trajectory protocol.


<figure class="screenshot"><button type="button" aria-label="Enlarge: English external replay and export view. Select a complete sequence and a compatible adapter. Local service connection and offline estimation are separate workflows."><img src="images/en-bridge-runner.jpg" alt="English external replay and export view. Select a complete sequence and a compatible adapter. Local service connection and offline estimation are separate workflows." loading="lazy" width="1363" height="936"></button><figcaption>English external replay and export view. Select a complete sequence and a compatible adapter. Local service connection and offline estimation are separate workflows.</figcaption></figure>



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
