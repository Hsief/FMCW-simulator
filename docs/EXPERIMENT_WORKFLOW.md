# Research workflow: from a sensing question to a reproducible dataset

Use [the first experiments](FIRST_EXPERIMENTS.md) for a short browser-only exercise in built-in odometry, object labels and sensor comparison.

[简体中文](EXPERIMENT_WORKFLOW.zh-CN.md) · [English HTML manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) · [v1.0.0 release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0)

FMCW-Sim generates controlled LiDAR test data for research on odometry, mapping and perception. Use it when you need to change a sensing condition and inspect the resulting observations against references kept outside the estimator. For example, hold the sensor trajectory and beam schedule fixed, change which surface is visible along one ray, and inspect how the reported range and radial velocity change.

| Task | Entry point | Result |
|---|---|---|
| Configure, observe and record an interactive scan | [Browser workbench](https://hsief.github.io/FMCW-simulator/?lang=en) | Portable `.fmcw4d.json` recording |
| Generate a dataset with specified motion and scan timing | Native C++17 executable | LiDAR and IMU observations plus separate reference files |
| Check measured fields without building the simulator | Six-beam Python example | Independent prediction checked against the distributed observations |
| Evaluate built-in odometry | Research workbench, metrics panel | Estimated poses, accumulated cloud and available errors |
| Run an external method | [Pinned integration instructions](../integrations/README.md) | Estimated trajectory and, where supported, accumulated map |

The browser and native generator are separate implementations. Browser interaction is useful for inspection; a numerical check of a native fixture is not a claim that every browser scan is identical.

## 1. Record and reopen a browser sequence

1. Select a ground carrier and an FMCW sensor. Confirm that the simulation is running and the carrier responds to **W/A/S/D**. Enable the point-cloud display.
2. Select **Rec**, move the carrier, then select **Stop**. Under **Save**, download **Complete 4D sequence**. Check the download list for a complete `.fmcw4d.json` file.
3. Reopen the archive in **Research → Dataset Center**. Check that the reported frame count is nonzero and that consecutive scans can be replayed. A `.fmcwproj.json` file stores settings, not the recorded sensor stream. See [data formats and browser storage](datasets.md).

### 1.1 Run a built-in method in the browser

Open the Research workbench and switch to the metrics panel. Use the active SLAM algorithm selector to choose a built-in estimator such as **Doppler-Vel**. Inspect the estimated trajectory and accumulated point cloud while running or replaying the sequence. When a reference trajectory is available, the panel reports absolute trajectory error, relative pose error and endpoint drift. Without a reference, unavailable error metrics display N/A. For a method comparison, reuse the same observations and keep the time association and alignment fixed.

To repeat an actor trajectory in a new acquisition, store it under [My scenes](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7). Save the recording separately.

## 2. Check one physical effect before interpreting a sequence

Download the v1.0.0 source archive from the release page or check out its tag. From the directory containing `docs`, run `python docs/reliability/hand_check.py` (Windows can use `py -3`; Ubuntu can use `python3`). No compiled simulator or third-party Python package is required.

The two datasets share a six-beam firing table and a LiDAR moving forward at 5 m/s. In `docs/reliability/street/obs.csv` and `docs/reliability/dynamic/obs.csv`, find `frame=0, ray_id=1`. This is the second emission, not necessarily the second output row: misses produce no observation row.

| Case | First visible surface | Range (m) | Radial velocity (m/s) |
|---|---|---:|---:|
| Street | Stationary wall | 25.86 | −4.80 |
| Dynamic | Approaching vehicle | 15.16 | −8.64 |

The horizontal beam direction is (0.96, 0.28, 0). The wall lies 7.24 m along the lateral axis, so the range is 7.24/0.28 m; the vehicle face lies 14.55 m forward, so the range is 14.55/0.96 m. Along the beam, the relative forward velocities project to (0−5)×0.96 and (−4−5)×0.96 m/s. Negative values indicate closing range under this fixture's convention. A correct run reports **3 hits and 3 misses** for the street and **5 hits and 1 miss** for the dynamic case, checking **20 IMU samples** per case. This check uses the fixture geometry and motion, not a truth CSV, to obtain the expected values. It checks the declared numerical model, not the accuracy of physical hardware. [Full verification protocol](reliability/README.md).

## 3. Generate new native data and identify each output

Extract the [platform-specific release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0). From the directory containing `bin`, choose a fresh output directory and run:

```sh
./bin/fmcw_dataset --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample
```

On Windows PowerShell, replace `./bin/fmcw_dataset` with `.\bin\fmcw_dataset.exe`. This is a new 30-scan dataset, not the six-beam fixture. The documented executable options, error parameters and example scoring commands are in the [native experiment kit](RESEARCH_KIT.md).

- **Observation:** `obs.csv` contains LiDAR points and Doppler; `imu.csv` contains inertial samples on their own time grid. Keep frame and ray IDs and time fields; do not align the streams by row order.
- **Nominal calibration and timing:** provide only the axes, sign, timing and calibration needed by the algorithm. The complete source configuration describes how the data were generated and belongs on the evaluation side.
- **Reference:** `poses.csv` is used for trajectory scoring; `truth.csv` provides return-level reference quantities. Return coordinates in the measurement stream are in the instantaneous LiDAR frame. See the [measurement contract](SPEC_CONTRACT.md) for the transform direction, time convention and Doppler sign.

## 4. Integrate and score without reference leakage

1. Define the question and hold other variables fixed. For a velocity-availability experiment, use the same geometry and firing schedule and remove only Doppler if the estimator supports that input. The paired geometry-only stream is a control, not a separately simulated physical ToF instrument.
2. On the evaluator's side, use the [observation-only export](../validation/BLIND.md) to construct independent algorithm input. Replace `SOURCE` with the complete native output and choose a fresh destination:

   ```sh
   python validation/blind.py SOURCE delivery/01 --sensor fmcw
   ```

3. Expose only that bundle to the estimator. The export selects files and fields; it does not sandbox the estimator. For a browser archive or an existing supported estimator, use the [integration directions](../integrations/README.md). The Python DICP and Dynamic-ICP adapters and the offline ROS 1 FMCW-LIO workflow have different dependencies.
4. Compare outputs after estimation. Match timestamps and pose frames and declare the initial alignment and metrics. TUM trajectories record estimated poses; a PLY assembled from those poses is not evidence of loop closure. Record release revision, configuration, seed, input hashes, metric settings and failures. [Reproduce published benchmark cases](../benchmarks/README.md).

For a first experiment, complete steps 1–2 and inspect one return before using longer sequences or adding a new estimator.
