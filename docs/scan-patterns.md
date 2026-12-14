# LiDAR Scan Pattern Guide

**Check a pattern before collecting.** Choose a scan mechanism, inspect the angular coverage and firing time within the frame, then check the resulting measured points. Emitted rays and returned points are different quantities. See [sensor configuration](sensor-designer.md) and [the native timing contract](SPEC_CONTRACT.md).

FMCW-Sim implements **11 physical LiDAR scan mechanisms** in `src/core/scanEngine.ts`. Every mechanism generates a deterministic list of `ScanRaySpec` entries containing `(azimuthRad, elevationRad, timeFraction, channelIndex)` for each frame index $k$.

![LiDAR Scan Pattern Comparison](media/scan-pattern-comparison.png)

## Supported Scan Mechanisms

| # | Mechanism ID | Display Name | Pattern Type | Key Characteristics |
|---|---|---|---|---|
| 1 | `mechanical_spinning` | Mechanical Spinning Multi-Beam | Periodic (360°) | Multi-ring rotor supporting uniform or horizon-dense vertical angles and `sequential`, `interleaved`, or `dual_block` firing orders |
| 2 | `raster` | Unidirectional Raster | Periodic | Left-to-right row-by-row sweep with horizontal flyback retrace dead-time |
| 3 | `bidirectional_raster` | Bidirectional Serpentine Raster | Periodic | Alternating L→R / R→L serpentine rows eliminating flyback dead-time; exhibits alternating row motion skew |
| 4 | `mems_lissajous` | MEMS Dual-Axis Lissajous | Non-Repetitive | Coupled resonant harmonic X/Y micro-mirror ($\theta_x = A_x \sin(\omega_x t + \phi_x)$, $\theta_y = A_y \sin(\omega_y t + \phi_y)$) with progressive multi-frame phase precession |
| 5 | `risley_prism` | Risley Prism / Rosette | Non-Repetitive | Dual counter-rotating optical wedges generating dense petal/rosette trajectories whose angular FOV coverage grows across accumulated frames |
| 6 | `oscillating_mirror` | Oscillating Mirror (Galvo) | Periodic | Single-axis sinusoidal mirror sweeping a vertical beam array; higher angular dwell near horizontal FOV edges |
| 7 | `rotating_polygon` | Rotating Polygon Mirror | Periodic | Multi-facet polygon mirror sweeping linear angular swaths with inter-facet switching dead-time |
| 8 | `conical_palmer` | Conical / Palmer Scanner | Quasi-Periodic | Tilted nutating mirror tracing circular/elliptical cones tailored for aerial UAV corridor and terrain mapping |
| 9 | `flash_array` | Flash / 2D Array Sampling | Global Shutter | Simultaneous 2D angular grid with `timeFraction = 0` for all pixels (zero intra-frame rolling-shutter skew) |
| 10 | `adaptive_roi` | Adaptive ROI Concentration | Variable Density | Non-uniform angular warping concentrating ray density around a configurable `(roiAzimuthDeg, roiElevationDeg)` center |
| 11 | `custom_schedule` | Custom Schedule (CSV / JSON) | User-Defined | Loads arbitrary user-authored firing tables |

## Multi-Frame FOV Coverage Analysis

Non-repetitive patterns (`mems_lissajous`, `risley_prism`, `conical_palmer`) progressively fill angular space over multiple frames. In the **Sensor Designer**, use the **Accum Frames** slider (`1–5+` frames) to inspect:

- **2D Azimuth–Elevation Plot:** Colored by intra-frame firing time (`timeFraction` from 0.0 to 1.0).
- **3D Ray Cone Preview:** Live interactive spatial distribution in ROS REP-103 sensor coordinates (`+X` forward, `+Y` left, `+Z` up).
- **Coverage vs. Frame Readout:** Exact percentage of discretized angular bins hit after `F1, F2, F3, F4, F5`.

## Custom CSV Scan Schedule Format

To load your own scan pattern, select **`Custom Schedule (CSV / Parametric)`** in the **Sensor Designer** and paste or upload a CSV file with the following columns:

```csv
azimuth_deg,elevation_deg,time_frac,channel
-45.0,10.0,0.000,0
-44.0,10.0,0.005,0
-43.0,10.0,0.010,0
-45.0,8.0,0.015,1
```

### Column Specification

| Column | Required | Range / Units | Description |
|---|---|---|---|
| `azimuth_deg` | Yes | `[-180, 180]` deg | Horizontal angle in ROS REP-103 sensor frame (`0°` = `+X` forward, `+` = left) |
| `elevation_deg` | Yes | `[-90, 90]` deg | Vertical angle (`0°` = horizon, `+` = up) |
| `time_frac` | Yes | `[0.0, 1.0]` | Normalized firing time within the scan period (`timestampNs = frameStartNs + time_frac * periodNs`) |
| `channel` | Optional | Integer `>= 0` | Laser ring / channel ID (defaults to `0` if omitted) |

Header lines are detected automatically; invalid or NaN rows are rejected with explicit parse feedback.
