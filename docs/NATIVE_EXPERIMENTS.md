# Native validation on Windows x64

**Historical validation record.** These Windows runs establish behaviour for the stated build, seeds and sequences. For a new run, use [the Windows instructions](WINDOWS.md) and preserve the new report rather than substituting these outputs.

This report describes executable runs with MSVC 19.44, CMake Release, Python
3.12.7, NumPy 1.26.4 and SciPy 1.13.1. These are synthetic regression cases
on a fixed-heading trajectory. Each estimator starts at the true origin
with identity orientation by construction. No trajectory alignment was fitted.
See [the kit guide](RESEARCH_KIT.md) for formats, metrics and limitations.

## Build and integration

- All 23 initial GoogleTest cases passed, including the original 15 P1 checks. The integrated build added six optical tests and passed 29/29. Eight
  Python tests passed, including binary layout, timestamp, visibility of
  reference fields, missing data and frame association checks.
- `validate_native.py` verified the analytical range and Doppler of four
  custom rays in nonchronological row order. At 20 Hz and a 5 ms positive
  time offset, the reference and estimated static hits differed by the
  expected 25 mm along the road, within 1 µm. All 30 IMU timestamps matched.
- Replaying five dynamic frames with one and four threads yielded identical
  SHA-256 hashes of observations, ToF, IMU, pose, target and truth CSV files.
  Enabling noise preserved the three reference files. Dropped observations
  reduced the 6,910 ideal hits to 5,564 with dropout probability 0.2.
- Two consecutive scans in the tunnel had matching ideal instantaneous XYZ,
  range and Doppler within 1e-11 in SI units. Grid and Risley runs at 120 Hz
  produced 982 and 989 ideal hits respectively over 1,024 rays. Invalid
  options, exact endpoint times and existing output directories were rejected.
- PCD and PLY headers and binary payloads were checked against the packed
  record definition. Third-party PCL interoperability remains unverified.
  A separate ROS 2 Humble job on Ubuntu 22.04 reopened its SQLite3 bag
  and verified CDR hashes and timestamps for 12 clouds and 240 IMU records.

## Dynamic run

```sh
build/fmcw_dataset --out demo-data --frames 30 --scene dynamic --level 1 --seed 42 --threads 1
python research/kit.py run demo-data demo-results --ablation --tof-icp --lag 10
```

The 30 scan starts span 2.9 s and 14.5 m. The simulator emitted 86,400 rays,
recorded 83,199 ideal hits including 3,931 on moving vehicles, and retained
82,375 paired measurements. Each ToF observation matched all the common
FMCW columns. There were 600 IMU records. The range and Doppler RMSE were
0.019944 m and 0.050045 m/s, with sample error correlation 0.25131.
The corresponding configured parameters were 0.02 m, 0.05 m/s and 0.25.

| Estimator | 3D ATE RMSE (m) | 1 s translation RPE RMSE (m) | Velocity RMSE (m/s) |
|---|---:|---:|---:|
| Doppler IRLS | 0.002395 | 0.003433 | 0.008437 |
| Doppler OLS | 0.238328 | 0.439697 | 0.590612 |
| Range-only trimmed translation ICP | 8.271643 | 4.892803 | 4.892421 |

The range-only baseline converged to small translations with gross trajectory
error. Its zero-shift initialization and repetitive surfaces can admit wrong
correspondences. This result concerns one estimator in this fixture. It cannot
establish a performance gap between physical sensors. The IRLS static map
matched-hit RMSE was 0.020069 m over 78,491 points. The residual classifier
recorded 3,651 true positives, 233 false negatives and no false positives on
this synthetic run. Dynamic labels identify object membership, including
points with little radial motion.

## Noise and estimator ablation

```sh
python research/kit.py sweep build/fmcw_dataset sweep-01 --scenes street tunnel dynamic --frames 15 --lag 10 --sigmas 0.05 0.2 --seeds 42 43
```

All 18 cases completed both Doppler estimators, over 753,050 measured hits.
Each cell is the arithmetic mean of two per-sequence ATE RMSE values in
metres, with IRLS first and OLS second. The ideal runs duplicate a
deterministic control. Each case covers only 7 m between scan starts.

| Scene | Level 0 | Level 1, σv = 0.05 m/s | Level 1, σv = 0.20 m/s |
|---|---:|---:|---:|
| Street | 1.41e-8 / 1.41e-8 | 0.001094 / 0.001039 | 0.006610 / 0.004157 |
| Tunnel | 8.84e-9 / 8.84e-9 | 0.001135 / 0.001087 | 0.005720 / 0.004349 |
| Dynamic | 0.000504 / 0.087660 | 0.001237 / 0.087602 | 0.007724 / 0.086488 |

The robust loss reduced dynamic-scene trajectory error. Ordinary least squares
performed better on the static scenes with Gaussian noise. Two seeds and
short, constant-velocity trajectories do not establish long-term drift
performance. A larger study should separate turning, precise mounting
calibration, scan geometry and temporal alignment.
