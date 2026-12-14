# External LiDAR odometry on native 6-DoF sequences

**Reading order:** check the input filenames and pose origin before rerunning; compare the estimated trajectory and valid output interval before looking at error summaries. For current installation use the [published adapters](../integrations/README.md); the results below belong to the stated native sequences.

These baselines consume the measured range cloud, including the instantaneous XYZ and nominal per-ray acquisition offsets from `tof.csv`. They establish whether a dataset can drive geometric odometry. None uses Doppler, inertial fusion, loop closure or global correction. Performance here cannot establish a benefit of FMCW over ToF.

## Reproduction

Use a new Python 3.11 environment on Linux x86-64. On Windows, use `open3d==0.19.0` in place of `open3d-cpu`. The Python packages remain optional for the simulator.

```bash
python -m pip install numpy==1.26.4 scipy==1.13.1 kiss-icp==1.3.0 open3d-cpu==0.19.0
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
build/fmcw_dataset --trajectory slalom --scene street --level 0 --rate 10 \
  --frames 150 --columns 180 --threads 1 --out slalom
python research/external_odometry.py slalom scored --methods kiss gicp plane --lag 10
python research/external_odometry.py slalom raw --methods kiss gicp plane --lag 10 --no-deskew
```

To generate the Alpine Pass fixture using the web mesh, first install the repository's web dependencies. Use 150 frames for the short example or 1,700 for the 1.02 km test. Use new directories for every invocation.

```bash
node --import tsx scripts/export_site.ts alpine_pass alpine
build/fmcw_dataset --site-mesh alpine/site.ply --trajectory-csv alpine/trajectory.csv \
  --frames 1700 --rate 10 --columns 180 --threads 1 --level 0 --out mountain
python research/external_odometry.py mountain mountain-scored --methods gicp plane --lag 10
python research/external_odometry.py mountain mountain-raw --methods gicp plane --lag 10 --no-deskew
```

## Algorithm and time conventions

- `kiss` runs the [KISS-ICP 1.3.0 pipeline](https://github.com/PRBonn/kiss-icp/tree/v1.3.0), including its adaptive threshold, initial guess and local map. We set one registration thread, a 0.45 m voxel and 100 m range. We turn off [its built-in scan-end correction](https://github.com/PRBonn/kiss-icp/blob/v1.3.0/cpp/kiss_icp/core/Preprocessing.cpp) to use our common scan-start convention. This is a configured KISS-ICP baseline. Cite [Vizzo et al., RA-L, 2023](https://doi.org/10.1109/LRA.2023.3236571).
- `gicp` and `plane` call the [Open3D registration library](https://github.com/isl-org/Open3D/tree/v0.19.0) for generalized ICP and point-to-plane ICP. These two baselines use a simple scan-to-previous-scan odometry wrapper. Both use a 0.45 m voxel, normals within 2 m with at most 30 neighbours, a 1.5 m correspondence gate, at most 30 iterations, and the last estimated transform as an initial guess. They have no accumulated reference map.
- Every adapter receives points with measured range in (0, 100) m, their offsets and the previous estimated increment. The adapter interface has no reference pose input. Scoring opens `poses.csv` only after all registration loops have stopped. The reference poses, motion parameters and object labels do not set the initial guess or the deskew transform.
- At frame $i\ge 2$, the common causal deskew transforms a point to scan start using $\exp[(\Delta t/T)\log(\hat T_{i-2}^{-1}\hat T_{i-1})]p$, where the poses are estimated sensor-to-map transforms. The first two scans remain raw. This constant-twist extrapolation can amplify bad prior estimates. The `--no-deskew` control keeps the same timestamps and registration priors while passing raw XYZ. Both variants score on the nominal scan-start grid, so an uncorrected scan can suffer a time-reference bias.
- To score a body trajectory, convert each LiDAR estimate using $T_{BL}\hat T_{WL,0}^{-1}\hat T_{WL,i}T_{BL}^{-1}$. Express reference positions, rotations and velocities in the first reference body frame. No translation, rotation or scale fit uses later frames. Velocity is a post-run finite difference of estimated body positions, centered internally with one-sided endpoints.

## Output and failure handling

`report.json` contains file digests, versions, settings, per-method scores and compute times. ATE is the 3D translational RMSE. The orientation error uses the angle of the relative rotation on SO(3). RPE compares relative transforms at a fixed frame lag, totaling $N-\mathrm{lag}$ pairs. The endpoint translation error divided by the reference path length is dimensionless. The timer includes filtering, deskew and registration, excluding CSV parsing, package initialization, writing and scoring.

Each successful subdirectory contains body poses in `estimate.csv`, TUM, KITTI-style FLU matrices, and per-frame timing. The pose table uses the first body coordinate system. Use the accompanying `reference.tum` or `reference.kitti.txt` for comparisons. A missing dependency, invalid transform, underpopulated scan or failed registration produces an error and null scores rather than scoring a truncated run. The CLI exits with status 2 on such failures. The failure fraction counts failed method invocations in **this** command. A complete but drifting trajectory may still be unusable. Always inspect ATE, RPE and the full trajectory separately.

## Windows pilot results

The local Python 3.12 environment had Open3D 0.19.0, NumPy 1.26.4 and SciPy 1.13.1. We ran both Open3D methods in each mode on identical range files. Each sequence below spans 150 frames at 10 Hz and 2,880 emitted rays per scan. RPE uses 140 one-second intervals. The synthetic Level 0 sensor has no added statistical noise.

| Route | Method | Correction | ATE (m) | Translational RPE (m) | Rotational RPE (deg) |
| --- | --- | --- | ---: | ---: | ---: |
| Slalom 75.18 m | GICP | raw | 1.090 | 0.705 | 1.407 |
| Slalom | GICP | causal | 4.145 | 1.965 | 13.906 |
| Slalom | Plane | raw | 5.796 | 1.578 | 1.369 |
| Slalom | Plane | causal | 230.480 | 75.533 | 40.537 |
| Alpine 89.56 m | GICP | raw | 5.457 | 0.740 | 1.627 |
| Alpine | GICP | causal | 16.664 | 6.651 | 27.273 |
| Alpine | Plane | raw | 5.983 | 0.721 | 2.029 |
| Alpine | Plane | causal | 27.316 | 13.443 | 45.819 |

All eight short runs returned complete trajectories. The slalom plane result with causal correction diverged badly. Retaining that run shows the distinction between completing the API test and accurate tracking. These examples are sensitive to registration, geometry and the motion prior. They do not isolate a physical sensor error. The local KISS-ICP dependency was unavailable. Use the separate CI report for its results.

### Longer Alpine Pass replay

The same settings on 1,700 frames cover 1,020.335 m and 44.234 m of elevation span, with 4,399,937 measured returns. The shared `tof.csv` SHA-256 is `0a29666d9eb17ae1b26d207ba069f811eefc2c3d04121eab9f54888fae73c39f`. The table includes all four method and correction combinations.

| Method | Correction | ATE (m) | 1 s RPE (m) | 1 s RPE (deg) | Velocity RMSE (m/s) | Endpoint error / length |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| GICP | raw | 253.314 | 1.028 | 0.938 | 3.638 | 52.12% |
| GICP | causal | 1092.500 | 43.174 | 29.835 | 50.248 | 134.83% |
| Plane | raw | 278.973 | 0.773 | 0.991 | 3.894 | 56.61% |
| Plane | causal | failed | — | — | — | — |

The causal plane run stopped with insufficient correspondences. Repeating this condition with frame diagnostics located the failure at zero-based frame 409 (40.9 s). This run returns exit code 2, with no partial trajectory score. Even the raw runs drift substantially. Plane has lower translational RPE over 1 s but higher ATE than GICP here. No ranking beyond this controlled case is implied.

### KISS-ICP on the same Alpine segment

The [Linux job](https://github.com/Hsief/FMCW-simulator/actions/runs/49109320616/job/151065195639) ran KISS-ICP 1.3.0 for both 1,700-frame conditions. Use the commands above with the methods argument set to just `kiss`. Both runs reported the same ToF file SHA-256 as the Windows input above. Their poses.csv input hash was `518389645b35315b001a7704f0df86481dc5ce79b3fd83301aa5565dab60e35c`. This checks those files and configurations only.

| Correction | ATE (m) | 1 s RPE (m) | 1 s RPE (deg) | Velocity RMSE (m/s) | Endpoint error / length |
|---|---:|---:|---:|---:|---:|
| Raw | 823.402 | 2.233 | 3.915 | 9.705 | 146.73% |
| Causal | 374.778 | 2.542 | 6.519 | 6.839 | 78.39% |

Both calls completed. Neither tracked this sparse sequence reliably. This case does not evaluate the upstream default deskew or establish a failure rate over independent routes. In the first run the causal variant has lower ATE but higher one-second RPE.

A [second CI execution](https://github.com/Hsief/FMCW-simulator/actions/runs/49110281101/job/151068205009) used the same package versions, settings and input hashes. The raw result agreed at displayed precision. The causal result changed to 633.671 m ATE, 12.030 m and 86.804° RPE, 55.824 m/s velocity RMSE and 112.17% terminal error per path length. See [both sets of unrounded results](official/mountain-kiss.json). Byte-identical synthetic inputs do not imply reproducible external estimates. We have not isolated the first divergent operation or separated hardware effects from estimator sensitivity. Treat this case as an unstable baseline. Do not choose the better run for reporting.

The short ROS 1 study uses a different trajectory, initialization, IMU stream and reference time. It cannot be used as a head-to-head ranking.
