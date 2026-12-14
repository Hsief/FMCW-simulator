# Uninterrupted odometry on prescribed routes

[All 18 scores](scores.csv) · [Complete lap](lap.json) · [Frozen protocol](https://github.com/Hsief/FMCW-simulator/blob/7cf69e4c811652cb5423e505d9df6a8c57b66939/benchmarks/odometry/PROTOCOL.md) · [Paired run 49118995788](https://github.com/Hsief/FMCW-simulator/actions/runs/49118995788) · [Lap run 49119079330](https://github.com/Hsief/FMCW-simulator/actions/runs/49119079330) · [Rescore 49121231514](https://github.com/Hsief/FMCW-simulator/actions/runs/49121231514)

## Experimental unit

Each trial starts from rest once and follows one continuous trajectory. There are six pairs of official FMCW-LIO runs and six accompanying geometry-only baselines. The same motion and observation settings apply to both members of each pair. A separate test covers one complete Alpine Pass loop. No segment is reinitialized or concatenated.

| Route | Native scans | Delivered to LIO | LIO poses | KISS poses | Motion and records |
|---|---:|---:|---:|---:|---|
| Street | 1,200 | 1,199 | 1,193 | 1,200 | Prescribed shallow turns among street features. [Ideal](street-ideal.json) and [seed 17](street-17.json) |
| Tunnel | 2,150 | 2,149 | 2,143 | 2,150 | Same motion law in an axially extruded tunnel. [Ideal](tunnel-ideal.json) and [seed 17](tunnel-17.json) |
| Alpine | 1,850 | 1,849 | 1,843 | 1,850 | First portion of the shared mountain mesh and banked route. [Ideal](alpine-ideal.json) and [seed 17](alpine-17.json) |

The [trajectory generator](../../../benchmarks/odometry/run.py) prescribes four stationary seconds and four seconds of acceleration. The street and tunnel use 5 m/s axial cruise, a lateral sinusoid of 0.8 m amplitude and 92 m spatial period, heave, roll, pitch and heading changes. Alpine uses the [web mesh and route exporter](../../../scripts/export_site.ts). These paths test six-degree-of-freedom observations under known motion independently of vehicle contact dynamics.

Each 10 Hz sweep has 16 rings and 180 columns. The sensor is mounted 1.65 m above the body origin, with identity relative orientation, zero synchronization offset and positive recession. The IMU is ideal at 200 Hz. Level 0 uses ideal measurements. Level 1 uses seed 17, independent range and radial-speed standard deviations of 0.02 m and 0.1 m/s, no dropout and no injected outliers. We fixed the first noisy seed from the [short five-seed study](../../OFFICIAL_LIO.md) before running the long matrix to bound runner storage and ROS replay time. Each noisy result is one realization.

## Inputs and scoring

- [FMCW-LIO](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e) was built from unmodified upstream sources with the [pinned Livox messages](https://github.com/Livox-SDK/livox_ros_driver/tree/3d240d5666129e1a3052e78ee8487a04b08fdda3). The two ROS 1 processes use the structured Aeva configuration, initialization method 2, identical extrinsics and separate ROS masters. The shared serialized bundle contains the same measured geometry, Doppler and IMU in both arms. The workflow compares the bytes before bag generation, then verifies the source SHA-256, counts, mode and output epochs. The switch affects the overall Doppler mode, including compensation, rejection and map updates.
- [KISS-ICP 1.3.0](https://github.com/PRBonn/kiss-icp/tree/b16835283aee62f7d5e2bdf6c1c3bb2930de74ff) reads only geometry and point times from the corresponding ToF export. The [adapter](../../../research/external_odometry.py) keeps ranges strictly between 0 and 100 m, uses 0.45 m voxels and one registration thread, and disables internal scan-end deskew. Starting with the third scan, it compensates to scan start using the previous estimated increment. Known mounting geometry converts scanner poses to body poses. This is an independent baseline with different observations.
- The ROS container has no mounted truth directory. Registration reads its observation file. Scoring starts after estimation. LIO reserves the unsupported final scan while retaining all IMU samples. Its first output is at 0.69944444 s, and each last output precedes the last delivered scan boundary by 0.00055556 s. KISS reports every scan start from zero. Pose coverage divides output count by delivered scans. After initialization, LIO must retain every epoch, with consecutive gaps strictly between 0.09 and 0.11 s. See [acceptance rules](../../../benchmarks/odometry/PROTOCOL.md).
- The [reference](../../../research/score_lio.py) uses natural cubic interpolation of position and sign-consistent quaternion components, renormalizing the quaternion. Each estimate is aligned to its first reference body pose at its own timestamp. There is no trajectory-wide fitting or scale correction. Distances cover the scored reference samples. The slight differences between KISS and LIO arise from the clocks.
- [Scoring](../../../research/evaluate.py) uses 3D position RMSE for ATE, ENU horizontal and height RMSE, and finite-difference velocity versus the analytical position derivative. RPE compares relative transforms over all overlapping 10- and 100-frame intervals. Rotation uses the angle of the relative rotation discrepancy. Endpoint drift in m/km is 1,000 times final position error divided by traversed distance. Severe drift means strictly more than 100 m/km. Finite results remain in the table.
- LIO wall time includes bag preparation, process startup and half-speed playback. KISS wall time includes file ingestion, registration and output. Registration-only seconds appear in each JSON. These wall times measure different workflows.

## Results

RPE columns report translation in metres and rotation in degrees. Values are rounded from [scores.csv](scores.csv), which includes job IDs, coverage, velocity, vertical and horizontal RMSE, endpoint orientation error and TUM hashes.

| Scene | Input | Method | Path m | ATE m | 1 s m | 1 s ° | 10 s m | 10 s ° | End m | m/km | Wall s | Severe |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| street | ideal | LIO-off | 569.920 | 0.594 | 0.016 | 0.048 | 0.060 | 0.124 | 1.001 | 1.756 | 251.299 | no |
| street | ideal | LIO-on | 569.920 | 0.494 | 0.015 | 0.047 | 0.054 | 0.124 | 0.810 | 1.421 | 251.133 | no |
| street | ideal | KISS-ICP | 569.923 | 315.694 | 11.304 | 113.577 | 50.631 | 117.800 | 565.440 | 992.135 | 466.911 | yes |
| street | 17 | LIO-off | 569.920 | 0.323 | 0.022 | 0.049 | 0.062 | 0.101 | 0.355 | 0.623 | 251.916 | no |
| street | 17 | LIO-on | 569.920 | 0.320 | 0.021 | 0.049 | 0.061 | 0.105 | 0.356 | 0.625 | 251.884 | no |
| street | 17 | KISS-ICP | 569.923 | 8274.161 | 203.989 | 45.974 | 1971.732 | 125.578 | 18420.417 | 32320.898 | 84.795 | yes |
| tunnel | ideal | LIO-off | 1045.285 | 596.266 | 5.056 | 0.030 | 50.971 | 0.074 | 1032.124 | 987.410 | 442.582 | yes |
| tunnel | ideal | LIO-on | 1045.285 | 86.950 | 1.362 | 1.480 | 8.640 | 5.970 | 154.484 | 147.792 | 442.739 | yes |
| tunnel | ideal | KISS-ICP | 1045.288 | 596.633 | 5.041 | 10.260 | 49.783 | 19.603 | 1046.673 | 1001.326 | 482.060 | yes |
| tunnel | 17 | LIO-off | 1045.285 | 603.285 | 6.017 | 0.038 | 60.524 | 0.178 | 837.952 | 801.650 | 441.880 | yes |
| tunnel | 17 | LIO-on | 1045.285 | 82.297 | 0.620 | 0.612 | 5.939 | 4.049 | 159.742 | 152.822 | 441.899 | yes |
| tunnel | 17 | KISS-ICP | 1045.288 | 604.507 | 7.636 | 115.368 | 50.585 | 118.516 | 1054.781 | 1009.082 | 547.226 | yes |
| alpine | ideal | LIO-off | 1074.343 | 3.797 | 0.023 | 0.094 | 0.081 | 0.262 | 4.939 | 4.597 | 381.977 | no |
| alpine | ideal | LIO-on | 1074.343 | 4.708 | 0.021 | 0.084 | 0.083 | 0.285 | 7.009 | 6.524 | 381.988 | no |
| alpine | ideal | KISS-ICP | 1074.346 | 447.108 | 2.716 | 10.994 | 15.429 | 27.191 | 916.941 | 853.487 | 268.826 | yes |
| alpine | 17 | LIO-off | 1074.343 | 7.619 | 0.021 | 0.084 | 0.094 | 0.228 | 12.263 | 11.414 | 381.812 | no |
| alpine | 17 | LIO-on | 1074.343 | 8.723 | 0.017 | 0.088 | 0.106 | 0.228 | 14.424 | 13.425 | 381.803 | no |
| alpine | 17 | KISS-ICP | 1074.346 | 473.162 | 2.749 | 9.089 | 16.366 | 24.116 | 964.331 | 897.598 | 269.150 | yes |

### Failures and interpretation

All 18 assignments produced continuous, finite tracks. All six LIO pairs passed the input and time checks. Execution failures were 0/18. Severe drift occurred in 10/18 assignments, including 2/6 LIO-off, 2/6 LIO-on and 6/6 KISS runs. Pose coverage is a completion measure.

In the tunnel, enabling Doppler reduced ATE in both conditions while increasing rotational RPE. Both LIO modes still exceeded the severe-drift threshold. On Alpine, ATE increased in both conditions despite smaller one-second translational RPE. On the street the noisy pair differed by only 0.003 m in ATE. This matrix permits within-input comparisons. One noisy realization gives little information on seed variability.

The geometry baseline showed several failure patterns. Its ideal street and tunnel estimated positions remained near the start relative to the path traversed. In the noisy street case, the position discrepancy already reached 0.777 m among sampled plot epochs before the four-second standstill ended, then grew to 18.42 km at the endpoint. This early discrepancy cannot be attributed solely to later scene changes. The public plot series is sampled near 1 Hz plus the endpoint. To inspect the stationary phase, decode the JSON series with [check.decode](../../../benchmarks/odometry/check.py), select the KISS rows with time below four seconds and inspect the error column. Use the archived TUM data for a full-rate diagnosis. No initialization or parameter changes were made in response. These observations identify failure cases for this configuration without identifying a unique cause or ranking the methods generally.

## Separate full-loop experiment

The [lap generator](../../../benchmarks/odometry/lap.py) schedules 11,686 ideal scans at 10 Hz, with a stationary start and symmetric four-second acceleration and braking ramps. The reference returns to its starting position within one micrometre. The 16 × 96 scan pattern bounds storage for one uninterrupted geometry-only run. It differs from the paired 16 × 180 pattern. No loop closure is applied.

KISS returned all 11,686 poses over 1,168.5 s and 6,971.471 m. ATE was 1,243.748 m, final position error 725.719 m and drift 104.098 m/km, exceeding the same threshold. One-second RPE was 4.816 m and 7.831°, and ten-second RPE was 45.231 m and 38.114°. Wall time was 777.066 s, with 737.707 s in the registration loop. This additional failure is separate from the 18 assignments. See [full scores and input hashes](lap.json) and [plot samples](lap.csv).

## Reproduction and provenance

The [paired workflow at 57ce86b](https://github.com/Hsief/FMCW-simulator/blob/57ce86b543877f24cecf5bde77b1e1d3f7236c21/.github/workflows/long-pairs.yml) and [lap workflow at 38b7d13](https://github.com/Hsief/FMCW-simulator/blob/38b7d137a7825ae6c8d6c00b9c6acbdd7615066e/.github/workflows/lap.yml) give complete generation and execution commands, dependencies and container digest. For a fresh run, use Ubuntu 24.04, Node 22, Bun, Python 3.11 and a clean checkout per condition. Run the workflow shell steps in order, including the two upstream checkouts for LIO. Set SCENE to street, tunnel or alpine and TRIAL to ideal or 17. Use FRAMES=11686 for the separate lap. The workflows save environment versions, hardware reports, route and input hashes, estimated trajectories and logs. Runtime and estimator repeatability may vary across machines.

The [rescore workflow](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/.github/workflows/rescore.yml) verified seven archive digests and repeated all full-rate scores from stored trajectories. [Job 151102781582](https://github.com/Hsief/FMCW-simulator/actions/runs/49121231514/job/151102781582) passed three scoring tests, all 18 assignments and the complete lap. This reruns scoring with the original implementation, without rerunning registration. The [workflow artifact](https://github.com/Hsief/FMCW-simulator/actions/runs/49121231514/artifacts/16679450800) contains FMCW-Sim-Tracks.zip, associated with the [fixed RC2 source](https://github.com/Hsief/FMCW-simulator/tree/2ac48ab5a7aa7473867cb317d0463fbbebb0cbec). This historical release is not the current installation package.

From the repository root, run the public checks without any private inputs. For the second block, place the inner FMCW-Sim-Tracks.zip at the root and use a fresh raw directory.

~~~sh
python -m pip install numpy==1.26.4 scipy==1.13.1
python -B benchmarks/odometry/test_score.py -v
python -B benchmarks/odometry/check.py
~~~

~~~sh
unzip -q FMCW-Sim-Tracks.zip -d raw
(cd raw && sha256sum -c FULL_SHA256SUMS.txt)
python -B benchmarks/odometry/check.py --raw raw
python -B - <<'PY'
import json, math, sys
from pathlib import Path
sys.path.insert(0, "benchmarks/odometry")
from run import score
p = Path("raw/alpine-lap")
m, _, _ = score(p/"route.csv", p/"blind/kiss.tum", 11686, True)
old = json.loads(Path("docs/paper/long/lap.json").read_text())
for k, v in m.items():
    if isinstance(v, float):
        assert math.isclose(v, old[k], rel_tol=1e-9, abs_tol=1e-9), k
    else:
        assert v == old[k], k
print("Verified full lap", m["poses"], m["path_m"])
PY
~~~

## Independent full-rate implementation

[Job 151106191052](https://github.com/Hsief/FMCW-simulator/actions/runs/49122315973/job/151106191052) additionally ran [a second scorer](../../../benchmarks/odometry/independent.py) with no imports from the simulation or the original evaluator. It fits the natural spline in a B-spline basis, aligns the estimated increments to reference world axes, uses relative quaternion magnitudes for rotation errors and differentiates the local position interpolants via weighted secants. It verified input digests and 14 quantities on 19 trajectories. Maximum absolute ATE difference was 1.82e-12 m. The additional log is in independent.txt in the release tracks archive. After extracting the archive as raw, run the following from the release checkout.

~~~sh
python -B benchmarks/odometry/independent.py raw
~~~
