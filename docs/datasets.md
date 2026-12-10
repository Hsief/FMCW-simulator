# Dataset Guide & Digital Twin Reconstruction

FMCW-Sim treats real and recorded sensor data with strict scientific discipline: **missing channels are never silently fabricated**.

## Supported Input Formats

Open the **Datasets** workspace to import real or externally recorded sequences (`src/core/dataset.ts`):

| Format | Extensions | Supported Fields | Notes |
|---|---|---|---|
| **Point Cloud Data (ASCII)** | `.pcd` | `x, y, z`, optional `intensity`, `doppler` / `velocity` / `radial_velocity`, `ring`, `timestamp` / `t` | Header fields parsed dynamically; missing Doppler stays absent |
| **Polygon File Format (ASCII)** | `.ply` | `x, y, z`, optional `intensity`, `doppler` / `velocity`, `ring`, `t` | Standard vertex property parsing |
| **Delimited Table** | `.csv`, `.txt` | Named columns (`x,y,z,intensity,doppler,ring,timestamp_ns`) | Auto-detects header aliases |
| **FMCW-Sim 40B Binary** | `.bin` | Exact 40-byte point records (`float32 × 7 + uint32 + int64`) | Lossless nanosecond timestamp preservation |
| **TUM Trajectory** | `.tum`, `.txt` | `timestamp tx ty tz qx qy qz qw` | Imported as `imported_gt` reference trajectory |

## Field Integrity & Ground-Truth Audit

Upon upload, FMCW-Sim runs an automatic **Dataset Integrity Audit** reporting:

- **`hasDoppler`:** `true` only if an explicit radial velocity column exists in the source file. Algorithms requiring Doppler (e.g., Doppler IRLS) explicitly warn or degrade gracefully when `hasDoppler` is `false`.
- **`hasPerPointTimestamp`:** `true` only if per-point timestamps exist; motion-deskew stages inspect this flag before deskewing.
- **`groundTruthSource`:** Explicitly labeled as `'exact_gt'` (synthetic Mode E), `'imported_gt'` (external TUM file provided), or `'none'` (no GT metrics computed — ATE/RPE show `N/A` instead of fake numbers).

## Non-Destructive Mode B Perturbations

In **Mode B (`real_perturbation`)**, original uploaded scans remain immutable in memory while controlled stress perturbations are applied dynamically on playback:

- Additive Gaussian range noise ($\sigma_r$) and Doppler velocity noise ($\sigma_v$)
- Uniform random point dropout and sector occlusion
- Synthetic dynamic actor injection (moving vehicles/pedestrians raycasted into the real scan)

## Digital Twin Surfel Reconstruction (Modes C & D)

In the **Digital Twin** workspace (`src/core/reconstruction.ts`), multi-frame scans can be fused into a raycastable **PCA Surfel Scene**:

1. **Voxel Downsampling & Covariance PCA:** Estimates local surface normal $\mathbf{n}_i$, planarity, and surfel radius $r_i$ for every populated voxel.
2. **Explicit Provenance Tagging:** Every surfel tracks whether it is **`observed`** (directly supported by input points), **`inferred`** (interpolated across small local gaps), or **`completed`** (ground/structural completion), preventing confusion between raw sensor observations and geometric assumptions.
3. **Virtual Rescanning (Mode C) & Mixed Reality (Mode D):** Drive or fly a new trajectory through the reconstructed surfel world with any of the 11 LiDAR scan mechanisms, optionally adding simulated moving vehicles to test dynamic-object rejection on real environments.

## Exporting Recorded & Simulated Data

Use the export controls (`src/core/export.ts`) to save your experiments:

- **Point Clouds:** `.pcd`, `.csv`, and `.bin` (40-byte binary format)
- **Trajectories:** `.tum` (`timestamp tx ty tz qx qy qz qw`) for evaluation in `evo` or `rpg_trajectory_evaluation`
- **Benchmark Reports:** `.json` and `.csv` containing ATE/RPE metrics, observability eigenvalues, runtime, and sensor metadata
