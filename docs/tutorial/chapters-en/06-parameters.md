# Errors, IMU, and Solver Parameters

## 4. Observation Model, Errors, Motion Distortion, and IMU

### 4.1 Physical Definition of Doppler in a Static Environment

Under the normal sign convention, true radial velocity is computed as follows:

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="Radial velocity from relative target and sensor velocity projected onto the ray"><msub><mi>v</mi><mi>r</mi></msub><mo>=</mo><msup><msub><mover accent="true"><mi mathvariant="bold">d</mi><mo>^</mo></mover><mi>W</mi></msub><mi mathvariant="sans-serif">T</mi></msup><mo>(</mo><msub><mi mathvariant="bold">v</mi><mtext>hit,W</mtext></msub><mo>−</mo><msub><mi mathvariant="bold">v</mi><mtext>sensor,W</mtext></msub><mo>)</mo></math></div>

The line-of-sight unit vector points from the optical center to the hit point. For a rigid target, hit-point velocity includes both linear velocity and the angular-velocity lever-arm term. The sensor uses optical-center velocity, rather than only the vehicle center-of-mass velocity. Selecting the reversed convention multiplies the entire output by −1. This quantity is a projection onto a single line of sight; a single point cannot determine the target's velocity in all three spatial directions.

For normal FMCW returns, the implementation first adds Doppler bias and Gaussian noise, then wraps the result into the ambiguity interval, and finally applies the configured quantization. The default ambiguity limit is 0, meaning disabled. With `vMax=5 m/s`, for example, a normal measurement of 7 m/s wraps to −3 m/s. Wrapping changes the observation itself; the ±6 m/s display range changes only its color. These operations have different meanings.

The ToF modality does not produce a Doppler measurement; zero in the output structure is only a placeholder. Auxiliary ToF points are marked with `sensorId='tof_aux'`, while the primary FMCW stream uses `fmcw_main`. Compatibility with an algorithm requiring Doppler must be determined from the modality/stream identifier and data contract, not from the mere presence of a `doppler` field containing 0.

### 4.2 LiDAR Controls in the Left Multi-sensor Panel

The Multi-sensor tab (「多传感器」) supports rapid adjustment of noise and ambiguity parameters. Use the sensor designer for the full set of scan mechanisms and FOV settings. Both interfaces share the same `lidarConfig`; this panel does not configure a second primary LiDAR.

| UI label | Field | Default; unit | UI range/step | Relevant observations |
|---|---|---|---|---|
| Scan Pattern (扫描模式) | `scanPattern` | `mechanical_360` | Mechanical / forward solid-state / nonrepetitive rosette | Legacy mechanism mapping only; explicit `scanMechanism` takes precedence. |
| Doppler Sign Convention (Doppler 符号约定) | `dopplerSignConvention` | `approaching_negative` | Approaching negative / approaching positive (接近为负 / 接近为正) | Affects exported values and the legend's physical direction. Reset after changing it and retain the convention in calibration metadata. |
| Channels / Rings (线数 Rings) | `rings` | 16 | 4–64 | Vertical return coverage and solver constraints. This range is narrower than the designer's. |
| Azimuth Samples (水平采样数) | `azimuthSamples` | 120 | 36–240; 12 | Angular resolution and computational cost. |
| Maximum Range (最大量程 (m)) | `maxRange` | 120 m | 20–300; 10 | Determines whether distant geometry can return points; it does not guarantee visibility of every object at that distance. |
| Scan Rate (扫描频率 (Hz)) | `scanRateHz` | 10 Hz | 5–20 | Time span per frame and computational cost per second. Keep it fixed throughout a trajectory being evaluated. |
| Range Noise σ_r (测距噪声 σ_r (m)) | `rangeNoiseStd` | 0.025 m | ≥0; 0.01 | Range spread, geometric residuals, and apparent map thickness. |
| Velocity Noise σ_v (测速噪声 σ_v (m/s)) | `dopplerNoiseStd` | 0.04 m/s | ≥0; 0.01 | Stability of Doppler velocity estimation, residuals, and false dynamic detections. |
| Doppler Bias (Doppler 零偏 (m/s)) | `dopplerBiasMps` | 0 m/s | No UI lower/upper bounds; 0.05 | Systematic offset. Unlike random noise, it does not naturally disappear through averaging. |
| Unambiguous Velocity Limit, 0 = Off (速度模糊上限 (0=关)) | `maxUnambiguousVelMps` | 0 m/s | ≥0; 2 | Normal measurements wrap over an interval of width 2×the limit. A limit below the actual radial velocity can cause sign folding. |
| Outlier Rate (异常值比例) | `outlierRate` | 0.01 | 0–0.5; 0.01 | Injects abnormal ranges and velocities after a hit to test robustness. |
| Dropout (缺失率 Dropout) | `dropoutRate` | 0.02 | 0–0.8; 0.02 | Randomly discards rays before intersection testing. Increasing it reduces available constraints. |
| Motion Distortion + Per-point ns Timestamps (运动畸变 + 逐点 ns 时间戳) | `enableMotionDistortion` | true | On/off | Actually toggles only pose variation per ray. `enablePerPointTimestamp` is a separate field without a dedicated checkbox in this panel. |
| Enable Auxiliary ToF LiDAR, No Doppler (启用辅助普通 ToF LiDAR (无 Doppler)) | `enableSecondaryTofLidar` | false | On/off | Appends a sparse, nearly horizontal 48-direction check ring to the same scan array, with zero Doppler and frame-start timestamps. Its maximum intersection range is 0.7 times the primary range. This is not the full Sensor B in the dual-LiDAR panel. |

The normal range standard deviation also includes `rangeNoisePerMeter × range` and beam-footprint broadening. The default 0.025 m is therefore not the same final noise level at every distance. Doppler standard deviation also increases with incidence angle, by up to the formula's factor of 1.25. Return intensity combines material reflectivity at 905/1550 nm, object reflectivity, incidence angle, distance attenuation, and the FOV-edge term, then adds intensity noise. A visually bright texture does not imply high reflectivity at the LiDAR wavelength.

The `outlierRate` branch overwrites values after normal noise, wrapping, and quantization. It resamples range from the specified random interval and sets Doppler to the true value plus uniform perturbation from −12 to +12 m/s. It does not reapply velocity wrapping or quantization. Outliers may therefore exceed an enabled ambiguity limit. Set the outlier rate to 0 for a strict experiment on ambiguity boundaries.

Dual Return currently attempts a farther second intersection only after vegetation or glass hits. The second echo has its own Doppler and range noise. This does not model complete multipath interference, coherent multi-peak detection, or transmission through every material. Disabling random dropout also does not disable incidence-related loss.

### 4.3 Separate Configuration of Motion Distortion and Deskew

The sensor's `enableMotionDistortion` determines whether platform and target poses are updated at each beam's actual emission time. The algorithm's `enableDeskew` determines whether estimated linear/angular velocity is used to compensate points back to the frame start. The former controls distortion in the input; the latter controls algorithmic compensation.

A controlled two-group comparison uses the same scene, seed, and scan with per-point timing, with algorithm Deskew disabled in one group and enabled in the other. Disabling sensor distortion in one group and enabling algorithmic compensation in the other does not constitute a Deskew-only ablation. The batch ablation template keeps the observation sequence fixed and supports comparisons of this type.

The default scan-intersection mode is per-ray `per_ray`. The underlying API also supports an explicit `time_slices` approximation with 2–4096 slices and records its maximum time-quantization error; the standard GUI currently has no dropdown for this setting. Within a scan interval, the physics driving path extrapolates the supplied rigid-body state using constant-twist motion, while trajectory mode evaluates the controller's state at each time. Per-point times are written in seconds and as decimal nanosecond strings. The nanosecond field describes time representation precision; it does not imply that the simulator integrates every nanosecond.

### 4.4 IMU Controls, Defaults, and Implementation Scope

| UI label | Field | Default; unit | UI range/step | Actual function |
|---|---|---|---|---|
| Multi-IMU Inertial Simulation (多 IMU 惯导仿真) | `imuConfig.enabled` | true | On/off | Disabling it prevents IMU sample generation. |
| Frequency (频率 (Hz)) | `rateHz` | 100 Hz | 50–500; 50 | The engine uses a minimum of 20 Hz, then rounds the sample count for the scan interval and spaces samples evenly. Read exported timestamps for the actual sample times. |
| Synchronization Offset Δt (同步偏移 Δt (s)) | `timeOffsetSec` | 0 s | No lower/upper bounds; 0.002 | In the trajectory-generation path, a sample marked with time t uses the true state at `max(0,t+Δt)` to simulate time misalignment. Its marked time remains t. |
| Gyroscope Noise (陀螺噪声 (rad/s)) | `gyroNoiseStd` | 0.004 rad/s | No lower/upper bounds; 0.001 | Per-axis additive Gaussian noise standard deviation. Experimental configurations should use nonnegative values. |
| Scale Error (尺度误差 (ppm)) | `accelScaleErrorPpm` | 250 ppm | No lower/upper bounds; 100 | **Changes only the accelerometer scale error.** Gyroscope scale error has a separate field and does not share this control. |
| Enable Redundant IMU Stream (启用双 IMU 冗余流 (imu_aux)) | `enableSecondaryImu` | false | On/off | Trajectory generation emits one auxiliary sample for every second primary sample, with auxiliary noise at 1.4×the primary standard deviation. This is not a model of two fully independent devices with identical rates and parameters. |

The simulator instance holds the IMU configuration; reset after modifications. Trajectory mode implements noise, initial bias, bias random walk scaled by `sqrt(dt)`, ppm scale error, extrinsic rotation, and the centripetal-acceleration lever-arm term. The acceleration field is the output of an IMU specific-force model; it must not be treated directly as vehicle linear acceleration in world coordinates. A gravity-related term remains even at rest with the default configuration.

**Physics driving path limitation.** `generateSamplesFromPhysicsState()` generates samples for the scan interval from the current physical state. It currently does not apply `timeOffsetSec` or implement a branch that emits `imu_aux`. Use research trajectory generation or batch experiments when validating synchronization errors or dual IMUs, and inspect the exported streams. Enabling a checkbox alone does not establish that driving data contain two IMU streams. This function also does not rerun the complete physical scene at every IMU sample time within the scan interval.

| IMU field in project JSON | Unit; default | Meaning |
|---|---|---|
| `accelNoiseStd` | m/s²; 0.06 | Per-axis Gaussian accelerometer noise. |
| `accelBiasInit` | m/s²; `{x:0.02,y:-0.015,z:0.03}` | Initial accelerometer bias on reset. |
| `gyroBiasInit` | rad/s; `{x:0.001,y:-0.001,z:0.0015}` | Initial gyroscope bias on reset. |
| `accelBiasWalkStd` | Accelerometer-bias random-walk coefficient; 0.002 | Increment standard deviation per step is coefficient×√dt. |
| `gyroBiasWalkStd` | Gyroscope-bias random-walk coefficient; 0.0002 | Increment standard deviation per step is coefficient×√dt. |
| `gyroScaleErrorPpm` | ppm; 150 | Gyroscope scale factor `1 + ppm×10⁻⁶`. |
| `extrinsicTranslation` | m; `{x:0.15,y:0,z:-0.35}` | Calibration field `extrinsicLidarInImu.position`: the LiDAR translation expressed in the IMU frame. |
| `extrinsicRotationDeg` | °; `{x:0,y:0,z:0}` | Roll/pitch/yaw converted to the extrinsic quaternion. |

These fields belong to the project's `imuConfig`, not the LiDAR profile exported by the sensor designer. Save the project, edit the corresponding JSON, and reload it; placing IMU fields inside `lidarConfig` will not activate them. The nominal calibration currently reports `nominalTimeOffsetSec` as 0, so a nonzero true offset in the trajectory path is an error condition that is not compensated in the calibration.

## 6. Right-hand Algorithm and Parameters and Object Properties Panels

### 6.1 Built-in Algorithms and Solver Parameters

The right-hand quick selector and Algorithm and Parameters tab (「算法与参数」) select only built-in TypeScript reference implementations. The three external upstream algorithms run through Algorithm Center/local adapters and must not be confused with the simplified implementations listed here. The 7 built-in implementations comprise point-to-point ICP, point-to-plane ICP, Doppler ego-motion, joint geometry and Doppler, Doppler dynamic rejection, Reference Doppler–IMU, and submap PGO with loop closure. External integration procedures are documented in the algorithm integration chapter.

The following controls remain visible, but not every algorithm uses every field. Increasing Doppler weight does not turn purely geometric ICP into a Doppler algorithm. Similarly, loop-closure radius has no effect on an algorithm without loop detection.

| UI label | Field | Default | UI range/step | Actual use/limits |
|---|---|---|---|---|
| Maximum Iterations (最大迭代次数) | `maxIterations` | 15 | 2–40 | Iteration budget for ICP/joint nonlinear optimization. Doppler velocity IRLS has a separate limit of 12 iterations and is not uniformly controlled by this setting. |
| Voxel Resolution (体素分辨率 (m)) | `voxelSize` | 0.75 m | 0.1–3; 0.1 | Geometric-search/local-map voxels. Excessively large voxels lose structure; excessively small voxels increase cost and may provide insufficient neighborhoods. |
| Doppler Factor Weight (Doppler 因子权重) | `dopplerWeight` | 2.4 | 0–20; 0.2 | Doppler residual weight in joint optimization. The joint solver uses at least 0.1, so entering 0 does not reliably remove Doppler completely. Select a purely geometric algorithm for a no-Doppler baseline. |
| Dynamic Rejection Threshold (动态剔除阈值 (m/s)) | `dynamicThreshold` | 0.65 m/s | 0.1–5; 0.1 | Points exceeding the threshold in absolute static-model Doppler residual are classified/rejected as dynamic. The robust Doppler velocity path uses an internal minimum of 0.15. |
| IMU Prior Weight (IMU 先验权重) | `imuPriorWeight` | 1.5 | 0–10; 0.1 | Affects algorithms using an IMU prior. Rotation and translation terms have fixed internal multipliers; this is not a direct, general probabilistic covariance value. |
| Loop-closure Radius (回环半径 (m)) | `loopClosureRadius` | 6 m | 1–25; 0.5 | Spatial search radius for submap loop candidates. A candidate inside the radius is not guaranteed to pass verification or trigger correction. |
| Enable Per-point Motion Deskew (启用逐点时间运动去畸变 (Deskew)) | `enableDeskew` | true | On/off | Compensates using per-point times and estimated motion. It affects algorithms that actually call Deskew and does not add IMU integration to plain ICP. |

After modifications, select Reset and rerun with the same seed. Other implemented solver defaults without inputs on this page are `maxCorrespondenceDist=1.8 m`, `huberDeltaGeom=0.25`, `huberDeltaDoppler=0.25`, `submapKeyframes=14`, and `loopMinFrameGap=35`. `huberDeltaGeom` applies to geometric residuals, while `huberDeltaDoppler` applies to velocity residuals; equal numerical values do not imply equal units. These settings can be saved and edited in the complete project configuration.

[S01]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx
[S02]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RELEASE-v1.0.0.md
[S03]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_release.py
[S04]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_preview.py
[S05]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/CMakeLists.txt
[S06]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/package.json
[S07]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bun.lock
[S08]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/PlayModeHud.tsx
[S09]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1196-L1410
[S10]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/Viewport3D.tsx
[S11]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/routePlanner.ts
[S12]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L910-L1077
[S13]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/challenges.ts
[S14]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/world.ts
[S15]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/carriers.ts
[S16]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/LeftConfigPanel.tsx
[S17]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/backends.ts
[S18]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DatasetCenterView.tsx
[S19]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/algorithm-integration.md
[S20]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/ExportAndAdapterView.tsx
[S22]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DrivingHudOverlay.tsx
[S23]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1078-L1193
[S24]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/datasets.md
[S25]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1889-L2045
[S26]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/dataset.ts
[S27]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/README.md
[S28]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/requirements.txt
[S29]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/backends.py
[S30]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bridge/bridge_server.py
[S31]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/.github/workflows/release-v1.yml
[S32]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/run_fmcw_lio.py
[S33]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/AlgorithmHubView.tsx
[S34]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/cli/dataset.cpp
[S35]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RESEARCH_KIT.md
[S36]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/StudioTools.tsx
[S37]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/MotionCapturePanel.tsx
[S38]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/motionComparison.ts


With the beam directed from the sensor toward a stationary wall and an optical-centre velocity of 4 m/s along the beam, the ideal return is −4 m/s. The same motion perpendicular to the beam yields zero in this ideal model. Check the measurement convention rather than assigning a direction from colour alone.
