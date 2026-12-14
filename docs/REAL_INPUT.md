# Boreas-RT Aeva residual extraction

**Before running:** obtain the provider's data under its conditions and prepare a local output directory. Record the exact recording, parser, pose convention, and timestamp path. The tools do not distribute the recorded points. See [reference timing](REAL_TIMING.md) if residuals differ.

This offline validation adapter uses the [Boreas-RT data specification](https://github.com/utiasASRL/pyboreas/blob/master/DATA_RT_REFERENCE.md) and the [Boreas Road Trip dataset](https://doi.org/10.1177/02783649261479362). It reads the original Aeva Aeries II scans, the Applanix solution and the supplied calibration. Keep all data, per-point outputs and individual scan names outside the public repository. Use the resulting NPZ only for offline analysis. A SLAM front end must never consume these references, persistence decisions or residuals.

## Reproduce the pilot

Install NumPy and SciPy. The pilot used NumPy 1.26.4 and SciPy 1.13.1. In the following example `BOREAS` is the parent of the six official sequence directories and `PRIVATE` points to a writable analysis directory outside the checkout. Different local layouts can pass the six directories individually. Time, sample size, seed and partition are fixed before measuring errors.

```sh
python -m unittest discover -s research -p test_realio.py -v
python research/realio.py --out "$PRIVATE/real" --frames 300 --points 1024 \
  --seed 20261213 --start-fraction 0.30 \
  "$BOREAS/boreas-2024-12-04-14-28" "$BOREAS/boreas-2024-12-04-14-44" \
  "$BOREAS/boreas-2024-12-04-14-38" "$BOREAS/boreas-2024-12-04-14-50" \
  "$BOREAS/boreas-2024-12-10-12-24" "$BOREAS/boreas-2024-12-10-12-56"
```

Each window starts at zero-based index `floor(0.30 * number_of_scans)` and spans 300 consecutive scans. Each scan contributes 1,024 unique pre-filter returns selected uniformly without replacement using NumPy's default generator seeded with the experiment seed and the integer scan timestamp in microseconds. The sample is sorted by original point index. No fitted threshold on Doppler, range, signal quality or reflectivity is applied.

| Sequence | Split | First index | Raw returns in window | Persistent sampled returns | Largest velocity axis RMS difference (m/s) | Scan manifest SHA-256 prefix |
|---|---|---:|---:|---:|---:|---|
| boreas-2024-12-04-14-28 | fit | 856 | 6,263,662 | 34,315 | 0.006596 | 0926fb0f9eae49 |
| boreas-2024-12-04-14-44 | fit | 508 | 7,006,185 | 33,230 | 0.002863 | d8c310bda749a9 |
| boreas-2024-12-04-14-38 | same-day test | 746 | 28,500,113 | 132,780 | 0.000809 | bff6d7f9ae3303 |
| boreas-2024-12-04-14-50 | same-day test | 542 | 32,578,021 | 177,721 | 0.005597 | f9166272fd5330 |
| boreas-2024-12-10-12-24 | cross-day test | 2,227 | 14,752,722 | 80,959 | 0.002914 | 3e96be7ec4b0f3 |
| boreas-2024-12-10-12-56 | cross-day test | 2,248 | 13,345,046 | 71,108 | 0.002203 | f083874ad59468 |

These six windows contain 102,445,749 raw returns, 1,843,200 sampled returns with valid observations and references, and 530,113 persistent sampled returns. Counts exclude the five scans on either side used only to check geometry. The two fitting windows cover optical speeds of approximately 19.69–27.40 m/s. The same-day tests include low speeds and sharper turns outside this support. Cross-day tests also change the route. Report each sequence separately. A collection name alone does not establish tunnel occupancy for a window.

## Frames, time and measurement convention

* Every Aeva return is a 40-byte little-endian record containing eight float32 values (XYZ in metres, radial velocity in m/s, intensity, signal quality, calibrated reflectivity, relative time in ns) and a uint64 flag field. Signal quality and reflectivity retain their dataset scales. The flag field is never read as time.
* The filename is the scan **start** in UTC microseconds. Subtract the first filename as an integer before converting to seconds and adding the per-point time. The raw offset scale is checked against the observed 10 Hz period. `gps_post_process.csv` uses seconds, `aeva_poses.csv` uses microseconds. The adapter requires matched pose rows for the complete sequence, strictly increasing clocks, contiguous 10 and 200 Hz reference support, and no extrapolation.
* Denote the world ENU frame by W, Applanix by B, Aeva by L and the conventional lidar by V. A transform named `T_AB` maps B into A. The provided rotations follow the pyboreas convention `R_WB = Rx(-roll) Ry(-pitch) Rz(-heading)`. Form `T_BL = T_applanix_lidar @ inv(T_aeva_lidar)`. The Applanix velocity is in ENU. Angular rates are resolved in B and reordered from z,y,x columns to x,y,z.
* At each 200 Hz reference sample compute `v_L = R_BL.T @ (R_WB.T @ v_WB + cross(omega_B, p_BL))`. Linearly interpolate this optical-centre velocity in the Aeva frame to the actual measurement time. Cross-check against velocity from the 10 Hz Aeva pose table already at the optical centre, with no further lever term. The same POSPac source underlies both tables, so this check detects convention errors but cannot establish independent measurement accuracy.
* The fixed sign convention is receding-positive. For the raw instantaneous unit ray `u = xyz / norm(xyz)`, a static point predicts `ideal = -dot(u, v_L)`. Compute `residual = measured - ideal`. Neither the sign nor a clock shift is fitted to the residuals. No deskewed point is substituted for the instantaneous ray.

## Geometry proxy and saved fields

A return is called persistent when its world-coordinate position has a nearest return within `0.15 m + 0.002 × range` in **both** scans at offsets −5 and +5 (roughly ±0.5 s). The neighbor searches use all finite, nonzero geometry in those scans. The transform to the world uses the 10 Hz Aeva pose table with linear position interpolation and shortest-path quaternion SLERP at each return time. Selection has no access to Doppler values, but does require offline future scans. The threshold is a declared heuristic. It favors overlapping views, repeated surfaces, denser regions and slow motion. Moving objects and correspondences on other surfaces may survive. Revisit rates vary strongly with speed and scene.

Each sequence produces `<sequence>.npz` with flat arrays and `<sequence>.json` with counts, library versions, input hashes, the lever arm, reference timing and consistency checks. The scan hash covers the ordered concatenation of each scan basename encoded in UTF-8 followed by the raw SHA-256 digest of its bytes, including both five-scan context windows. No source files are modified.

| Fields | Meaning |
|---|---|
| `frame`, `point`, `t`, `dt` | Original zero-based indices, seconds since sequence start, seconds since scan start |
| `x,y,z`, `range` | Instantaneous Aeva coordinates and their Euclidean norm, metres |
| `intensity`, `quality`, `reflectivity` | Raw recorded channels, without clipping |
| `vx,vy,vz`, `speed`, `omega` | Optical velocity vector and norm in m/s, angular rate norm in rad/s |
| `ideal`, `measured`, `residual` | Stationary prediction, original Doppler and signed discrepancy in m/s |
| `ideal_no_lever`, `ideal_at_start` | Counterfactual predictions omitting the lever term or freezing motion at scan start |
| `ref_valid`, `valid`, `static` | Finite in-support reference, valid geometry/reference/measurement and condition channels, and geometry persistence proxy |

Use `valid & static` for the primary proxy and `valid` for sensitivity to scene composition. The resulting residuals combine measurement error with trajectory uncertainty, interpolation, synchronization, geometry selection and dynamic contamination. They cannot identify intrinsic sensor noise, absolute range accuracy, dropout probability or a fully calibrated digital twin. The calibration and held-out analyses must not tune thresholds or features on test sequences.
