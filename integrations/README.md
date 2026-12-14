# Published FMCW LiDAR algorithms

This directory connects the simulator's **observations and nominal calibration**
to real upstream implementations. It does not rename the browser's internal
estimators after published algorithms. Missing dependencies, missing Doppler,
invalid calibration, and failed registration are errors; there is no substitute
estimator or ground-truth pose fallback.

## Implementations and scope

| Integration | Actual implementation | Inputs | Outputs and scope |
|---|---|---|---|
| DICP / Doppler-ICP | Official [Open3D v0.19.0](https://github.com/isl-org/Open3D/tree/v0.19.0), `open3d.t.pipelines.registration.icp` with `TransformationEstimationForDopplerICP` | XYZ, per-return radial velocity, scan timestamps | Consecutive registration, accumulated optical poses in TUM, adapter-accumulated PLY; no loop closure |
| Dynamic-ICP | Authors' [JMUWRobotics/Dynamic-ICP](https://github.com/JMUWRobotics/Dynamic-ICP/tree/4e01713e6c74df20dd1ce9c7bebad268f1f96168), commit `4e01713e6c74df20dd1ce9c7bebad268f1f96168`, package 0.1.0, NumPy backend | XYZ, radial velocity, original line of sight, optional point time offsets | Authors' dynamic-aware registration, accumulated optical poses in TUM, adapter-accumulated PLY; no loop closure |
| FMCW-LIO | Unmodified [IMRL/FMCW-LIO](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e), commit `5c21d1bef29a63946c2ef556dc0882fb7868c57e`, through existing ROS1 build/replay scripts | Aeva-compatible PointCloud2 with XYZ/velocity/time_offset_ns, real IMU, nominal LiDAR-in-IMU transform | Native Doppler LiDAR-inertial odometry/static mapping; this adapter exposes body-to-optical TUM conversion and an observation-accumulated PLY |

These are **FMCW LiDAR**, not microwave-radar algorithms. DICP and Dynamic-ICP are
registration/odometry backends, not complete loop-closing SLAM systems. Their PLY
maps here are produced by placing measured scans at their **estimated** poses.
They may contain moving-object trails and scan distortion; they are not labelled
as a guaranteed static or globally optimized map. FMCW-LIO itself has a native
mapping component, but the common PLY output below is explicitly postprocessed
from its estimated trajectory and the observations.

DICP is the method of [Hexsel, Vhavle and Chen, RSS 2022](https://www.roboticsproceedings.org/rss18/p015.html).
Its original [Aeva repository](https://github.com/aevainc/Doppler-ICP) describes an
old Open3D fork. The implementation was subsequently merged into official Open3D
in [v0.18, PR #5237](https://github.com/isl-org/Open3D/releases/tag/v0.18.0).
This adapter uses the [official 0.19 API](https://www.open3d.org/docs/release/python_api/open3d.t.pipelines.registration.TransformationEstimationForDopplerICP.html),
so compiling that old fork is unnecessary.

Open3D/DICP and Dynamic-ICP carry MIT licenses. FMCW-LIO declares MIT in its
[package.xml](https://github.com/IMRL/FMCW-LIO/blob/5c21d1bef29a63946c2ef556dc0882fb7868c57e/package.xml)
and author source headers; the repository has no top-level LICENSE file at this
revision. Third-party map structures retain their own notices. No upstream code
or upstream demonstration dataset is vendored by this integration.

An additional candidate was evaluated: [STEAM-ICP, `picking_up_speed`](https://github.com/utiasASRL/steam_icp/tree/picking_up_speed),
commit `cbbcb1724aae88f0bd985526f65ebb3bc052a8a1`, MIT. That branch's Aeva dataset
reader and `use_rv=true` implement continuous-time Doppler **LiDAR** odometry.
The broader repository also contains radar odometry; these must not be confused.
It needs its C++/ROS2/STEAM/lgmath toolchain and is **not an enabled integration**
in this release.

## Install the two NDJSON backends

Use CPython 3.11 for the pinned DICP and Dynamic-ICP environment. Open3D 0.19.0 also publishes CPython 3.12 wheels for Linux and Windows x86_64. The pinned stack cannot be installed from stock PyPI with CPython 3.13 or newer. This limit applies to the two Python adapters, not the standalone web launcher or the separate ROS 1 FMCW-LIO workflow. Install Git and use a dedicated virtual environment. See the [Open3D 0.19.0 wheel list](https://pypi.org/project/open3d/0.19.0/#files).
The scikit-learn pin avoids an incompatible HDBSCAN `force_all_finite` API change.

```bash
python3.11 -m venv integrations/.venv
source integrations/.venv/bin/activate
GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt
python3 integrations/fmcw_adapter.py --algorithm doppler_icp --check
python3 integrations/fmcw_adapter.py --algorithm dynamic_icp --check
```

The checks report the real import/version/revision. Dynamic-ICP must be installed
from the pinned author commit; an unrelated module with the same name is not an
accepted backend. Open3D is pinned to 0.19.0, rather than silently using another
API revision. These adapters were exercised locally on Linux/Python 3.12; the
release workflow repeats the checks on Ubuntu/Python 3.11.

Activate the same venv before starting the browser's local bridge. The bridge
uses its own Python interpreter to launch workers. Installing dependencies into
a different interpreter does not make them available to the bridge.

## Archive → genuine estimator → TUM and PLY

Download a complete `.fmcw4d.json` archive from Dataset Center. A `.fmcwproj.json`
is only a project configuration and is not a measurement sequence. The archive
must declare nominal calibration and its Doppler sign. Older archives can use
the bridge runner's explicit `--calibration nominal.json` option; current
simulator settings are never silently substituted for archived calibration.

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

Choose new output paths for every run. Existing maps/manifests cause an explicit
error, so a stale file cannot be mistaken for a new algorithm result. The
runner waits for the worker's shutdown acknowledgement, then checks the actual
artifacts and records their size and SHA-256. TUM can be imported as an external
estimated trajectory; PLY can be viewed by an ordinary point-cloud viewer.

### Parameters

Both workers receive the bridge's protocol-v2 initialization and frame messages.
They use the same JSON parameters in browser replay and offline replay:

```json
{
  "output_map": "outputs/dynamic_icp/map.ply",
  "output_manifest": "outputs/dynamic_icp/map.ply.run.json",
  "map_voxel_size": 0.15,
  "sensor_id": "fmcw_main",
  "config": {}
}
```

`config` is the estimator configuration, not an initial/reference trajectory.
Dynamic-ICP forwards it to the authors' `Config` with the NumPy backend. For
example, `deskew: true` enables the authors' estimated-motion deskew option;
it does not use simulator motion truth. DICP accepts the explicit options listed
in `backends.py`: voxel size, correspondence gate, iteration/tolerance, normal
estimation, Doppler weight, robust kernels and dynamic-outlier rejection. Its
default numerical settings are recorded in every run manifest. Downsampling
keeps original returns, so Doppler and original line of sight are not averaged
into artificial observations. Unknown configuration keys fail.

`shutdown` writes the PLY and manifest completely, then responds with
`{ok:true, artifacts:[...]}`. Failed sessions do not publish a completed map.
The manifest records upstream implementation/revision, numerical parameters,
dependency versions, estimated trajectory, per-pair diagnostics, nominal
calibration, point counts, map policy and artifact hashes.

### Frames, signs and observability

- Input points remain in the raw LiDAR FLU frame. Only `fmcw_main` measurements
  are used; ToF is rejected as a Doppler source.
- Both methods use positive-away radial velocity internally. An archive declaring
  `approaching_positive` is sign-converted once. Measured zero is valid and is not
  replaced with noise or a configured target speed.
- Upstream relative transforms map the previous scan to the current scan.
  The accumulated pose is therefore `T_world_current = T_world_previous @ inverse(T_current_previous)`.
  The initial optical pose is identity to fix the estimator's world gauge.
- Open3D DICP uses the optical frame as its virtual vehicle frame, with identity
  vehicle/sensor transform. This avoids injecting carrier motion or an unknown
  lever arm. Geometry and Doppler are consistently expressed in that frame.
- Optional `velocityBody` is the interval-mean optical-centre velocity from the
  estimated pair transform, expressed in nominal IMU/body axes when calibrated.
  It is not the body-origin velocity after an angular lever-arm correction.
- DICP uses raw scans as rigid clouds. Dynamic-ICP can use its own estimated
  deskew, but the common PLY accumulator still places the raw scan at its
  estimated optical pose. This limitation is recorded rather than hidden.
- Reference trajectories, object labels and simulator truth are not sent to the
  estimator. Missing correspondences, degenerate Dynamic-ICP systems, nonfinite
  transforms or missing dependencies fail explicitly.
- A finite solution at the iteration limit is recorded as such. Open3D's raw
  convergence flag is preserved without interpreting `false` alone as iteration
  exhaustion; neither flag nor a successful process exit is an accuracy claim.

## FMCW-LIO: real ROS1 replay

FMCW-LIO is an **offline ROS1 Noetic workflow**, not a synchronous NDJSON worker.
It needs IMU measurements after a scan's final return. It also needs the
initialization segment required by the upstream configuration; the existing
validated replay uses initialization method 2 and a stationary prefix. Do not
invent IMU packets or substitute a reference pose to make a short sequence run.

The repository already provides:

- `research/fmcw_lio.py`: verified PointCloud2/Imu serialization and bag readback;
- `scripts/build_lio.sh`: builds the pinned unmodified estimator and official
  Livox message definitions;
- `scripts/replay_lio.sh`: isolates a ROS master, replays observations, and saves
  the official body/IMU trajectory;
- `.github/workflows/odometry-validation.yml`: the original native ROS replay
  validation, including identical-observation Doppler on/off runs.

The native build requires ROS Noetic/catkin, PCL, Eigen, TBB/OpenMP and Livox
message definitions. The existing validation disables optional Free-Init/Ceres
with `BUILD_FREE_INIT=OFF`. A ROS container is needed on hosts without these
dependencies; the lightweight NDJSON requirements above do not install ROS.

In a sourced, built ROS workspace, use a complete archive with real IMU, or the
native simulator directory containing `config.json`, `obs.csv`, and `imu.csv`:

```bash
python3 integrations/run_fmcw_lio.py --input recording.fmcw4d.json \
  --output-dir outputs/fmcw_lio --upstream-dir /odometry/src/FMCW-LIO \
  --reserve-tail
```

`--reserve-tail` explicitly omits scans without a following real IMU sample and
records them. Without that flag, insufficient IMU coverage is an error.
`--prepare-only` writes the ROS wire bundle but clearly reports `prepared_not_run`.
No output trajectory or map is claimed before native execution. Archive fields
use the author's Aeva parser names: float32 XYZ/velocity and int32
`time_offset_ns`. Frame and IMU clocks are shifted by a common constant only;
the measured timing discrepancy is not replaced with perfect synchronization.

For release CI, the existing ROS container can finish first, and a plain
Python/NumPy/SciPy host can then perform the map conversion:

```bash
python3 integrations/run_fmcw_lio.py --input native-data \
  --estimated-tum runs/true/results/estimated.tum \
  --output-dir outputs/fmcw-lio --postprocess-only
```

This reads only `config.json`, `obs.csv`, and the **estimated** TUM, never native
`trajectory.csv` or `truth.csv`. It produces:

- `estimated.tum`: LiDAR optical poses, `T_world_lidar = T_world_body @ T_body_lidar`;
- `map.ply`: observations placed with matched estimated scan-end optical poses;
- `run.json`: input/estimate hashes, calibration, timestamp matches, skipped
  initialization frames, output artifacts and map limitations.

The input official TUM must already have the source time origin restored, as
`scripts/replay_lio.sh` does. Its original world gauge is preserved; no reference
alignment is applied. Uninitialized scans without an estimated pose are reported
and skipped, not filled from ground truth. The PLY is a scan-end rigid
accumulation, not the native algorithm's internally deskewed PCD map.

## Verification

```bash
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 -m unittest integrations.test_contracts -v
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 integrations/smoke.py \
  --output-dir outputs/upstream-smoke
```

The smoke generates eight frames of analytical moving-sensor observations and
runs both **real workers** through `bridge/run_dataset.py`, including parameter
files and both artifact checks. After the workers exit, it checks motion
direction and rough magnitude against the analytical trajectory. It repeats
each method after poisoning archived reference poses and object labels, requiring
the estimated TUM and PLY to remain unchanged. This is software/coordinate
validation, not a research performance benchmark.

The small contract tests verify Doppler sign conversion, rejection of ToF,
body-to-optical extrinsics, timestamp matching and map construction without any
reference files. `validation.json` records the local smoke and the actual
21-frame browser-observation replay. Large recordings and generated maps are
not committed; release CI saves fresh reports and outputs as artifacts.
