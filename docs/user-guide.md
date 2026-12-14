# User Guide

[Documentation](README.en.md) · [Three first experiments](FIRST_EXPERIMENTS.md) · [Illustrated manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)

Start with the mode matching your input. A replay uses existing observations, a rescan generates new ones, and a reference added later is for evaluation. The [data guide](datasets.md) explains how to save and transfer recordings.

Use **Play** to drive through a scene and record a sequence. Use **Research** to configure scanning, replay recordings and evaluate algorithms. This page explains the research modes and in-browser methods. The [illustrated manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) covers the controls.

## Experiment Modes (Modes A–E)

Select the active mode from the left panel in the **World** view:

| Mode | Identifier | Purpose | Ground-Truth Availability |
|---|---|---|---|
| **Mode A** | `real_replay` | Deterministic playback of imported real LiDAR/IMU datasets (PCD/PLY/CSV/BIN/TUM). | External GT only if explicitly imported (`imported_gt`); never fabricated. |
| **Mode B** | `real_perturbation` | Non-destructive stress testing on real scans (controlled range noise, Doppler jitter, dropout, dynamic object injection). | Same as Mode A (`imported_gt` or `none`). |
| **Mode C** | `reconstruct_rescan` | Builds a raycastable PCA surfel scene from imported scans and performs virtual LiDAR rescanning with new poses or scan patterns. | Synthetic rescan pose (`exact_gt` relative to reconstructed surfel map). |
| **Mode D** | `mixed_reality` | Combines a reconstructed real surfel environment with simulated dynamic vehicles, pedestrians, or drones. | Hybrid (`exact_gt` for rescan ego trajectory & injected dynamic actors). |
| **Mode E** | `synthetic_sim` | Full interactive 3D PBR world simulation with 120Hz Rapier3D physics and `three-mesh-bvh` 4D LiDAR raycasting. | Exact simulation ground truth (`exact_gt`), strictly isolated from SLAM inputs. |

## Viewport & Visualization Controls

Inside the **World** workspace, the viewport toolbar provides live controls:

- **Lighting & Weather:** Switch between `Day`, `Dusk`, and `Night`, plus `Clear`, `Overcast`, `Rain`, and `Fog` atmospheric conditions.
- **View Modes:**
  - **God View:** Interactive 3D orbit/follow camera showing PBR geometry, ego carrier, dynamic traffic, and overlaid 4D returns.
  - **LiDAR View:** High-contrast 4D point cloud view colored by radial Doppler velocity (blue = approaching, red = receding), intensity, ring ID, or timestamp.
  - **Triple View:** Synchronized 3-panel split displaying the 3D PBR world, live 4D scan frame, and accumulated SLAM map + trajectory simultaneously.
- **Debug Overlays:** Toggle **Scan Rays** (live laser beams), **Colliders** (Rapier3D collision shapes verified against visual meshes), and **Minimap / Telemetry HUD**.

## Telemetry & Observability Dashboard

The right-hand SLAM telemetry panel displays live metrics computed against the locked ground-truth reference (when available):

- **ATE 3D (m):** Absolute Trajectory Error RMSE after SE(3) alignment.
- **RPE Translation (m) & Rotation (deg):** Relative Pose Error over local windows.
- **6×6 Information Matrix Observability:** Eigenvalues $\lambda_1 \dots \lambda_6$ and condition number showing geometric degeneracy in tunnels, corridors, or open fields — and how radial Doppler constraints restore longitudinal observability.
- **Doppler Residual Histogram:** Distribution of radial velocity residuals (`0–5 m/s`), useful for diagnosing dynamic object contamination.

## Drive-to-Dataset Recording

You can record any manual driving or UAV flight session into a reusable dataset:

1. Enter **Drive Mode** and click **Record** on the HUD (or use the recording controls in the **Datasets** tab).
2. Drive through the desired route (e.g., city avenue → overpass ramp → underground garage).
3. Stop recording to save the synchronized 4D LiDAR frames, multi-IMU stream, and ground-truth trajectory for offline replay in **Mode A**, batch evaluation in **Benchmarks**, or export as **PCD / CSV / 40B BIN / TUM**.

## Built-In SLAM Algorithms

Switch between 7 modular in-browser algorithms at any time (all strictly obey zero ground-truth leakage):

1. **Point-to-Point ICP**
2. **Point-to-Plane ICP**
3. **Doppler IRLS Ego-Velocity** (Huber/Tukey robust radial velocity solver)
4. **Joint Geometry + Doppler** (coupled point-to-plane + radial velocity Jacobian)
5. **Dynamic Point Rejection** (Doppler-consistency static/dynamic segmentation prior to registration)
6. **LiDAR-IMU Fusion (FMCW-LIO style)** (IMU pre-integration + 4D scan registration)
7. **Submap + Loop Closure PGO** (pose-graph optimization with loop detection)

## Continue with a recorded sequence

Use the [experiment workflow](EXPERIMENT_WORKFLOW.md) to run a built-in method on the same observations or export a recording for a custom method. Reopen the complete `.fmcw4d.json` archive in Dataset Center. A scene project restores settings and actor tracks, not the recorded points. For setup or replay errors see [troubleshooting](troubleshooting.md).
