# Native experiment kit

**Start small.** Generate a short native sequence, inspect the observed and reference files separately, and run a fixed-output or evaluation check before scaling to long experiments. The [installation guide](getting-started.md) explains how to obtain the executables.

**Before a long run:** follow the [research workflow](EXPERIMENT_WORKFLOW.md) to check one archived return with standard Python, generate a small native dataset, and identify which files should go to the estimator. The checker and the native generator are separate steps. [中文科研流程](EXPERIMENT_WORKFLOW.zh-CN.md)

The C++ command generates paired observations and references. The Python tools
run fixed-orientation translation baselines and score them **after** estimation.
These experiments test data contracts and estimators on synthetic trajectories.
They do not establish the precision of a physical instrument or a six-DoF SLAM system.

## Quick run

Use Python 3.10+ with NumPy 1.23+ from the repository root. SciPy is needed
only for the optional ToF registration baseline. Replace the executable path
with the one built by CMake. Choose a fresh directory for each output.

```sh
python -m pip install numpy scipy
build/fmcw_dataset --out demo-data --frames 30 --scene dynamic --level 1 --seed 42 --threads 1
python research/kit.py run demo-data demo-results --ablation --tof-icp --lag 10
python -m unittest discover -s research -v
python research/validate_native.py build/fmcw_dataset --threads 4
```

For a serial-only build, run the integration command with `--threads 1`.
That checks deterministic replay but cannot validate multithreaded execution.
See [measured validation results](NATIVE_EXPERIMENTS.md) for the recorded runs.

Open `demo-results/report.json` for input SHA-256 hashes, configuration, software
versions, counts, timings and scores. Each requested method has an individual
directory with `status.json` and a full `estimate.csv` on success. The frame clock
starts at zero, in seconds. IMU timestamps retain their own reported clock.
The native measurement contract defines the [axes and sign](SPEC_CONTRACT.md).

## Native generation and custom scanning

The native road fixtures are independent of the browser's rendered locations.
The IMU moves east at 5 m/s, starting at the world origin with identity
attitude. Its optical mount is 1.65 m above the IMU. The ray caster accepts
ranges from 0.05 to 300 m. The scene extends beyond either end of the trajectory
to avoid synthetic end-wall returns.

| Scene | Surface and motion assumptions |
|---|---|
| `street` | Flat two-lane road, raised walks, building masses, columns, canopies, poles and parked vehicles. Metric triangle proxies, with no optical material model. |
| `dynamic` | Same geometry with two moving vehicle proxies. The adjacent-lane vehicle starts at (16, 3.5, 0) m and travels west at 4 m/s. The lead vehicle starts at (11, 0, 0) m and travels east at 5.8 m/s. |
| `tunnel` | Axially invariant 11 m wide corridor. The elliptical arch is a 24-segment approximation, extruded above 2.8 m vertical walls. The maximum cross-sectional interpolation error is bounded by 5.5 × (π/24)² / 8 ≈ 11.8 mm. |

All meshes are sensing fixtures. No collision or vehicle dynamics solver
is active in this CLI. `poses.csv` and `actors.csv` record poses at nominal
frame starts. Actor velocities are in world coordinates, angular rates in
the respective actor frame. `truth.csv` records exact hit positions and
surface velocities evaluated at physical emission times. Keep all three
files separate from algorithm input.

| Native option | Range or convention |
|---|---|
| `--out` | Required new directory. Missing or invalid configuration means the dataset is incomplete. |
| `--frames`, `--rate` | 1 to 100,000 frames, 1 to 120 Hz. Defaults are 30 and 10 Hz. |
| `--columns`, `--pattern` | 1 to 65,536 columns, 180 by default. Rotating uses 16 elevations from −15° to 15° at 2° intervals. Grid uses 120° × 30° raster and 16 rows. Risley uses 16 × columns samples with absolute frame timing. Select `rotating`, `grid` or `risley`. |
| `--sync` | Physical LiDAR emission shift in [−1, 1] s. IMU coverage follows the physical interval. |
| `--threads`, `--seed` | 1 to the OpenMP runtime maximum and unsigned 64-bit integer. Defaults 1 and 42. |
| `--level` | 0 by default. Level 1 enables the statistical settings below, independent of beam pattern. |

Level 1 defaults to `--range-sigma 0.02 --doppler-sigma 0.05 --correlation 0.25 --dropout 0.01`.
These values are synthetic. Further options are `--range-step` (m),
`--doppler-step` and `--velocity-limit` (m/s), `--outliers` (probability),
`--outlier-scale` (default 10), `--accel-sigma`, `--gyro-sigma` (per-sample
SI units), `--accel-walk`, `--gyro-walk` (SI units per square-root second)
and `--imu-offset` (reported time shift, ±1 s). Their default is zero unless
otherwise specified. See [the measurement model](MEASUREMENT.md).

For a four-beam ground check, use the supplied table.

```sh
build/fmcw_dataset --out beams --rate 20 --frames 3 --rays research/example_rays.csv --sync 0.005
python research/kit.py run beams beams-results
```

A custom file replaces both pattern and columns. Use the exact header
`dt_scan,ux,uy,uz,ring` and up to 1,048,576 numeric rows. Time offsets are in
`[0, 1/rate)` seconds, directions are unit FLU vectors with squared-norm error
at most 1e-12 and rings are unsigned 32-bit integers. The zero-based input
row is the ray ID. Simultaneous or nonmonotonic firing order is allowed.
Use full precision when saving directions. The generator saves a canonical
`rays.csv` and repeats the same table for each frame.

## Controlled comparisons

```sh
python research/kit.py sweep build/fmcw_dataset sweep-01 --scenes street tunnel dynamic --seeds 42 43 --sigmas 0.05 0.2 --frames 60 --lag 10
```

Each scene/seed/sync combination receives a Level 0 control and one Level 1 run per requested
Doppler standard deviation in m/s. Set `--range-sigma` in m, `--dropout` as a
probability, and `--correlation` as the pre-gating coefficient. Use
`--sync 0 0.005` to compare nominal timing against a 5 ms clock shift. A
constant-velocity trajectory may be insensitive to clock shift in the velocity
metric. The sweep keeps
the generated data, command arguments, native log, full reports and a
`summary.json` with every case. The sweep avoids rewriting four point formats
per frame. Use `run` again on a selected case to produce them.

The IRLS example solves `u_L dot v_L = -doppler` with eight least-squares
iterations and Cauchy scale 0.18 m/s. The unweighted OLS ablation uses exactly
the same rays. The reference implementation assumes a constant heading, identity
sensor rotation and zero angular rate, so the lever arm has no velocity contribution.
The initial body position is zero. It integrates each frame's velocity over
the following interval. No IMU update or loop closure is performed. A residual
above 0.5 m/s in magnitude predicts a dynamic point. Tangential motion may be
invisible to this test, while outliers can generate false positives.

The paired ToF file keeps **exactly the same** XYZ, time, range, ray and ring
columns without Doppler. This controls the availability of radial velocity.
It does not simulate separate ToF electronics. The optional ToF baseline
uses a nearest-neighbor tree to align each scan to its predecessor, keeping
the closest 80% of correspondences by distance quantile and solving translation
only. It starts at zero shift and stops at a 1 micrometre update or reports
nonconvergence after 30 iterations. The displacement over each pair gives
forward-difference velocity at the earlier frame, with the final velocity
held for one sample. This is an offline baseline. Repetitive geometry and
large inter-frame motion may cause local minima. Comparing two different
estimators cannot isolate the causal effect of the sensor design.

## Custom algorithm boundary

Run the adapter with access to observation files only. The Python module boundary
prevents accidental label forwarding, but it is not a process or filesystem
sandbox. For an independent algorithm, copy only the appropriate observation,
nominal timing and calibration into its working directory. Add `imu.csv` if
needed. Keep the generated configuration, truth, object IDs and reference poses
with the evaluator. The example can run with no other dataset files present.

```sh
python research/estimate.py demo-data/obs.csv adapter-output --frames 30 --period 0.1 --mode irls
python research/kit.py score demo-data/poses.csv adapter-output/estimate.csv --lag 10
```

Replace the estimator with your own program. Its CSV begins with
`frame,t,x,y,z,qx,qy,qz,qw,vx,vy,vz`. Use one body pose per consecutive
zero-based frame, unit xyzw quaternion mapping body to world, and body-origin
velocity in world axes. Matching uses the original time grid with 1 ns tolerance.
The scorer rejects missing or extra frames and nonfinite records. No alignment,
time shift, scale fit or interpolation is applied. For the browser's independent
NDJSON adapter, see [algorithm integration](algorithm-integration.md).

## Metrics and failure handling

- ATE is root mean squared Euclidean position error in metres. Velocity RMSE
  uses the vector norm in m/s. Absolute orientation and relative rotation
  errors use the SO(3) geodesic angle in degrees.
- RPE compares the two body-relative transforms over every frame pair separated
  by `--lag`. Translation is the norm of the difference of the relative
  translation vectors. The angle is evaluated on the relative rotation error.
  The report includes pair count, endpoint errors and endpoint translation
  divided by reference path length.
- Observations are joined to ideal returns by frame and ray ID, with ring
  validation. Hit retention divides measured returns by ideal hits, excluding
  rays that miss the scene. Range and Doppler statistics use surviving pairs.
  After dropout, folding, gating or quantization the sample correlation may
  differ from the noise model's input coefficient.
- Motion scores report pointwise precision, recall and F1 against dynamic
  object membership on measured rays. These are not object-level tracking scores.
- With a three-element `p_BL` mount vector and successful IRLS, static map
  RMSE compares estimated world hits to their exact per-ray reference hits.
  A fixed attitude, identity mount rotation, nominal per-ray time and the
  estimated intra-frame velocity produce each world point. Reference object
  labels select static points only during scoring. This metric measures
  observed-point placement, excluding any unobserved surfaces.
- Timings include the estimator's CSV reads and result writes, excluding
  simulation, export and scoring. The first optional ICP run includes the
  SciPy import. Use a separate benchmark for algorithm-only throughput.
- Undefined metrics are JSON null. Rank loss, empty observations and failed
  registration are explicit failures. The method receives no partial trajectory
  score. Exit status 2 identifies an estimator failure in an otherwise generated
  report. Invalid input or native errors halt processing. Only use a sweep
  summary after the command completes.

## Export and interoperability

The original CSV files retain reference precision and label separation.
Per-frame observation exports live under `clouds/`, with zero-padded frame
numbers. XYZ use instantaneous LiDAR coordinates. The nominal point time is
`frame * frame_period + dt_scan`. A hidden simulation sync error belongs to
the reference time model.

| File | Representation |
|---|---|
| PCD | v0.7 unorganized binary, float32 and unsigned 32-bit fields |
| PLY | Little-endian binary vertex list, additional scalar properties |
| BIN | Packed little-endian 32 bytes per point, Python struct `<ffffffII` |
| NPZ | Named NumPy arrays, load with `allow_pickle=False` |
| TUM | Seconds, XYZ, quaternion xyzw, whitespace separated |
| KITTI-style trajectory | Twelve row-major values per body-to-world 3x4 transform, original ENU/FLU axes |

The point order is `x y z range doppler dt_scan ray_id ring`. This BIN has its
own documented layout, distinct from web archives and KITTI XYZI. Generic
viewers may ignore extra properties or reject an empty point cloud. Use the
original CSV or NPZ for quantitative work. TUM and KITTI-style references and
estimates are exported separately.

## Optional ROS 2 Humble writer

In a ROS 2 Humble shell with NumPy, rosbag2_py, the sqlite3 storage plugin,
rclpy and sensor_msgs, run the following commands.

```sh
python3 research/ros2_export.py demo-data demo-bag
ros2 bag info demo-bag
```

The writer requests a real SQLite3 bag through rosbag2, serializes
`/fmcw/points` as PointCloud2 and `/imu/data` as Imu, then reopens the bag
to verify CDR message hashes, timestamps and counts. The cloud stamp is the
nominal scan start, each point has `dt_scan` in seconds, and the IMU uses
its reported stamp. Both topics use nonnegative ROS timestamps. Frame IDs are
`lidar` and `imu`. Orientation is marked unavailable and no truth or TF
topic is added. Supply the mount transform from the dataset calibration.
A ROS 2 Humble check on Ubuntu 22.04 wrote and reopened a 12-frame dynamic sequence with 12 PointCloud2 and 240 Imu messages. The CDR hashes, timestamps and counts matched, and `ros2 bag info` reported 252 messages. This does not exercise a live subscriber or hardware clock.
