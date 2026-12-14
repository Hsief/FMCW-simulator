# Sensor and Scan Design

<figure class="screenshot"><button type="button" aria-label="Enlarge: Sensor designer: scan geometry and sampling timing above, an independent single-echo signal experiment below. Preview colors encode time, not Doppler."><img src="images/sensor-designer.jpg" alt="Sensor designer: scan geometry and sampling timing above, an independent single-echo signal experiment below. Preview colors encode time, not Doppler." loading="lazy" width="1363" height="936"></button><figcaption>Sensor designer: scan geometry and sampling timing above, an independent single-echo signal experiment below. Preview colors encode time, not Doppler.</figcaption></figure>
## 3. LiDAR Sensor Designer

### 3.1 Standard Procedure and Default Sensor

Open Sensors (「传感器设计」) from the top navigation. Select a LiDAR Preset Selector entry on the left, then verify the Scan Mechanism Selector and modality buttons. The default generic primary sensor uses FMCW, 360° mechanical scanning, 16 channels × 120 azimuth samples, and 10 Hz, with a vertical span from −16° to +14° and a range of 0.6–120 m. Startup does not automatically apply a commercial-brand preset.

The right side reports rays per frame, point rate, coverage, and frame period. The angle plot, ray cone, and single-echo FFT appear below. After changing geometry, verify that beam directions cover the intended region, then select Apply to 3D Simulation (「应用并返回三维仿真」) to inspect actual scene returns. The number of emitted rays differs from the number of received points: rays may miss geometry or be removed by dropout/grazing-incidence loss, while dual return may produce a second echo.

| Top button | Input/output | Operation |
|---|---|---|
| Import JSON (导入 JSON) | `.json` sensor configuration | Accepts a `fmcw-sim-sensor-profile/v1` wrapper or a direct LiDAR configuration object. Omitted fields retain their current values. |
| Export JSON (导出配置) | `fmcw_sim_sensor_<preset或机制>.json` | Saves the current LiDAR configuration and export time; the filename placeholder identifies the preset or mechanism. Scene, trajectory, IMU, and scan history are excluded. |
| Share Link (复制分享链接) | Current application configuration URL | Shares encodable configuration such as scene and sensor settings. It does not upload imported assets, datasets, or recording history. |
| Apply to 3D Simulation (应用并返回三维仿真) | Current shared configuration | Returns to the workbench and resets the simulation, generating a new F0. |

### 3.2 All 14 Presets

The table lists geometry obtained by applying each preset to a fresh default configuration. A preset merges a configuration patch; it does not reset every noise, quantization, or other parameter. Previously modified values may therefore remain. Selecting Custom (「自定义」) is also not a factory reset. Entries carrying commercial names with “style” or “approximate model” describe parameterized approximations in this simulator. They must not be treated as manufacturer hardware specifications or firmware scan schedules.

| Preset ID / name | Modality / mechanism | Horizontal FOV; vertical FOV (°) | Channels × azimuth samples | Hz | Maximum range, m |
|---|---|---|---|---|---|
| `aeva_fmcw_style` · Aeva-style 4D FMCW (approximate model) | FMCW / bidirectional raster | 120; −15 to 15 | 24×140 | 10 | 200 |
| `solid_state_fmcw` · Solid-state 4D FMCW (MEMS Lissajous) | FMCW / MEMS | 110; −16 to 16 | 20×120 | 10 | 160 |
| `long_range_fmcw` · Long-range, high-speed 4D FMCW | FMCW / ROI concentration | 90; −12 to 10 | 24×150 | 10 | 260 |
| `mech_360_16` · 360° 16-channel | ToF / mechanical | 360; −15 to 15 | 16×160 | 10 | 100 |
| `mech_360_32` · 360° 32-channel | ToF / mechanical | 360; −25 to 15 | 32×180 | 10 | 120 |
| `mech_360_64` · 360° 64-channel | ToF / mechanical | 360; −24.5 to 2 | 64×180 | 10 | 140 |
| `mech_360_128` · 360° 128-channel | ToF / mechanical | 360; −22.5 to 22.5 | 128×128 | 10 | 160 |
| `ouster_style` · Ouster OS1 style (approximate model) | ToF / mechanical, simultaneous firing within each column | 360; −22.5 to 22.5 | 32×160 | 10 | 120 |
| `hesai_style` · Hesai nonuniform channels (approximate model) | ToF / mechanical, interleaved firing and a nonuniform elevation table | 360; −25 to 15 | 32×160 | 10 | 180 |
| `livox_avia_style` · Livox Avia rosette (approximate model) | ToF / Risley | 70.4; −38.6 to 38.6 | 18×140 | 10 | 190 |
| `livox_mid360_style` · Livox MID-360 (approximate model) | ToF / Risley | 360; −7 to 52 | 16×150 | 10 | 70 |
| `uav_mapping` · UAV mapping | FMCW / Palmer | 90; −55 to 5 | 16×120 | 15 | 150 |
| `indoor_robot` · Indoor mobile robot | FMCW / mechanical | 360; −18 to 18 | 16×120 | 15 | 45 |
| `custom` · Custom sensor configuration | Sets FMCW; other geometry retains current values | Fresh base: 360; −16 to 14 | Base: 16×120 | Base: 10 | Base: 120 |

After selecting a preset, the `FMCW (4D Doppler)` and `ToF (Zero Doppler)` buttons remain available to change modality. These buttons update only `modality`; they do not automatically replace the scan structure, noise settings, or complete manufacturer-style model. For ToF, `doppler=0` is a format placeholder; the sensor does not physically measure this velocity quantity.

### 3.3 Geometry and Sampling Parameters

| UI label | Code field | Unit; default | UI range/step | Function and usage |
|---|---|---|---|---|
| H-FOV (°) | `horizontalFovDeg` | °; 360 | 10–360 | Horizontal angular coverage. The designer enforces this range. With a fixed point count, narrowing the FOV usually increases forward angular density while removing side/rear visibility. |
| Frame Rate (Hz) | `scanRateHz` | Hz; 10 | 1–40 | Scan period `T=1/f`. The designer enforces 1–40. A higher frame rate reduces the time span within one frame but increases the ray budget per second. |
| V-FOV Min (°) | `verticalFovMinDeg` | °; −16 | −80–40 | Lower elevation bound. Entering 0 currently falls back to −15; use JSON to specify exactly 0. Keep the lower bound below the upper bound. |
| V-FOV Max (°) | `verticalFovMaxDeg` | °; 14 | −40–80 | Upper elevation bound. Entering 0 currently falls back to 15. UI min/max attributes do not constitute comprehensive import validation. |
| Channels / Rings | `rings` | count; 16 | 1–128, integer | Channel/row count. Some continuous-pattern mechanisms use it to control pattern frequency and total sample budget; it does not necessarily represent a physical count of independent laser emitters. |
| Azimuth Samples | `azimuthSamples` | count; 120 | 16–512, integer | Horizontal sample count in the angular schedule. Total rays are usually the product of this value and the channel count. The engine accepts 8–2048 for imported dense configurations. |
| Firing Order | `firingOrder` | enum; fallback sequential | Sequential / Simultaneous / Interleaved / Dual-Block | Sequential firing, simultaneous firing within a column, even channels followed by odd channels, or two blocks in parallel. Applies only to mechanisms that use this within-column timing. |
| Multi-Return | `multiReturnMode` | enum; fallback strongest | Strongest / Last Return / Dual Return | This version supports a near hit and a second echo for specified vegetation/glass cases. `last` and `strongest` currently have no distinct return-selection branches; their names do not establish a strict implementation of strongest/farthest peak detection. |
| Beam Div. (mrad) | `beamDivergenceMrad` | mrad; field unset in the default configuration | 0–10; 0.1 | Adds angular dispersion and range broadening that grows with distance/incidence angle. **For a fresh base, the UI displays a fallback of 1.0, but the physics engine uses 0 when the field is unset.** Enter and save an explicit value to enable a defined setting. |
| Range Quant. (m) | `rangeQuantizationM` | m; fallback 0 | 0–0.5; 0.005 | Rounds normal range returns to this increment; 0 disables quantization. The handler enforces only nonnegative input, not the upper bound. |

The frame budget is normally `rings × azimuthSamples`; for a custom table, it is the number of valid rows. Point rate = rays per frame × frame rate. The interactive browser target is 120,000 rays/s. Exceeding it produces a notice, but rays are not silently removed. For example, 128×128×10 = 163,840 rays/s exceeds that target. The notice is not a physical hardware limit. Algorithms may internally subsample points to accelerate registration, and displayed rays may also be sampled; these are separate from whether the sensor preserves all emitted rays.

### 3.4 All 11 Scan Mechanisms

| Mechanism / `scanMechanism` | Angular and temporal behavior | Experimental use |
|---|---|---|
| Mechanical spinning multibeam `mechanical_spinning` | Scans horizontal columns with a uniform or nonuniform elevation table; uses within-column firing order and channel spacing. | Compare channel count, elevation tables, and motion distortion. The 360° endpoint is not emitted twice. |
| Unidirectional raster `raster` | Every row scans in the same direction; active scanning occupies 88% of each row and flyback occupies 12%. | Retain the same total ray count as bidirectional raster to compare temporal arrangement. This mechanism does not automatically produce 12% fewer points. |
| Bidirectional raster `bidirectional_raster` | Alternates row direction in a serpentine scan, without the 12% flyback interval. | Examine distortion direction in adjacent rows during motion. |
| MEMS Lissajous `mems_lissajous` | Dual-axis sinusoidal pattern with a fixed frequency relationship and phase changes between frames. | Examine how angular gaps fill from one frame to multiple frames. The UI does not provide arbitrary independent mirror-frequency controls. |
| Risley rosette `risley_prism` | Two counter-rotating terms and per-frame phase changes; wide FOVs have a nearly full-azimuth branch. | Study cumulative nonrepetitive coverage. A rosette image is not an actual commercial firmware waveform. |
| Oscillating mirror `oscillating_mirror` | Cosine angular sweep with lower angular speed and denser samples at the edges. | Compare center/edge angular density at the same point budget. |
| Rotating polygon mirror `rotating_polygon` | Fixed four-facet segmented scan with small elevation offsets at facet transitions. | Examine segmented timing. The facet count and offsets are not adjustable through the current GUI. |
| Conical/Palmer `conical_palmer` | Conical/elliptical directional paths with radial modulation and per-frame phase changes. | Inspect UAV ground coverage together with a downward vertical FOV. |
| Flash array `flash_array` | Two-dimensional angular grid with `timeOffset=0` for every sample in a frame. | Provides a geometric sampling baseline without intra-frame rolling offsets; it does not imply that all FMCW hardware supports this array architecture. |
| ROI concentration `adaptive_roi` | Nonuniform angular CDF transformation concentrates the same budget around the configured center. | Compare hit density within a small region. It does not run a target detector or track scene objects automatically; ROI parameters require JSON editing. |
| Custom `custom_schedule` | Each row specifies azimuth, elevation, fraction of frame time, and an optional channel. | Reproduce an experimental sampling table. The same table repeats in every frame; a nonrepetitive designation does not imply automatic generation of new tables. |

The legacy `scanPattern` field has only three choices: mechanical, forward solid-state, and nonrepetitive rosette. An explicitly set `scanMechanism` takes precedence. Consequently, changing Scan Pattern (「扫描模式」) on the older Multi-sensor panel (「多传感器」) after selecting a preset may leave the pattern unchanged. Use this page's Scan Mechanism Selector to change the full mechanism.

### 3.5 Preview, Coverage, and A/B Comparison

The preview heading states “Color = Intra-Frame Time.” The horizontal axis of the planar plot is azimuth and the vertical axis is elevation. Colors such as red and blue do not represent object velocity here, because actual scene-hit intersections have not been evaluated. The default accumulation is 3 frames; the slider accepts 1–10 frames. Animate Scan (「动态扫描预览」) advances the preview frame index approximately every 220 ms in a 24-frame cycle. It previews scan-pattern phase and does not advance the 3D carrier's motion.

Select Sync Compare A/B (「同步扫描对比 A/B」) to use the current sensor for A and the same configuration with the selected B mechanism for B; B defaults to Risley. This keeps FOV, budget, and other configuration equal while comparing mechanisms. Disabling comparison restores the ray-cone view.

Coverage divides the FOV into **72×24 angular cells** and computes the fraction occupied by at least one ray. The multi-frame curve accumulates those cells over successive frames. This is not scene-surface coverage, range accuracy, return hit rate, or SLAM map completeness. The current coverage calculation always evaluates at least 5 frames: with the accumulation slider at 1–4, the image shows the selected number of accumulated frames, but the summary/curve still uses 5. Coverage always starts at frame 0 and does not shift its start with the animation's current frame. For comparisons, use an accumulation of 5–10 and report the angular grid and frame count in the caption.

### 3.6 Custom CSV Ray Schedules

Select Custom Scan Schedule (「自定义扫描轨迹」) as the mechanism to display the editor. The following is a minimal example with four valid rays:

```csv
azimuth_deg,elevation_deg,time_frac,channel
-30,-5,0.00,0
-10,0,0.25,1
10,0,0.50,1
30,5,0.75,0
```

`time_frac` is a fraction of the frame period, not seconds; at 10 Hz, 0.25 corresponds to 0.025 s. The first three columns are required and the fourth is optional. Comma, semicolon, and whitespace delimiters are supported. Blank lines and `#` comments are ignored, and the first row may contain a text header. Parsed azimuth is limited to −180° through 180°, elevation to −89° through 89°, and time fraction to 0–1; the channel is a nonnegative integer. At least 4 valid rays are required before application. Invalid rows are skipped and a warning count is displayed; correct them before treating the configuration as an experimental specification.

After Parse & Apply Schedule (「解析并应用自定义轨迹」), `presetId` becomes `custom` and `scanMechanism` becomes `custom_schedule`. The table is reused in subsequent frames. To study per-point motion distortion, retain a nonzero time span and `enablePerPointTimestamp=true`; otherwise all beams use the same frame time. A custom value of `time_frac=1` can lie on the end-of-frame boundary. State this explicitly when comparing implementations across interfaces.

### 3.7 LiDAR JSON Fields Without Separate UI Inputs

Export the current sensor configuration, edit its `lidarConfig` fields, and import it again. Adding similarly named but unimplemented fields has no defined effect. In the table, “fallback” means the value the engine uses when a field is absent; it may differ from a preset patch.

| Field | Unit; default/fallback | Actual function and limits |
|---|---|---|
| `enabled` | boolean; true | false produces an empty LiDAR scan for that invocation. |
| `minRange` | m; 0.6 | Near-range clipping; together with `maxRange`, limits valid intersection distance. |
| `rangeNoisePerMeter` | m/m; 0.0002 | Linear growth of range standard deviation with distance. |
| `angleNoiseDeg` | °; 0.02 | Gaussian angular noise in emitted azimuth/elevation. |
| `incidenceAngleDropoutDeg` | °; 84 | Base threshold for grazing-incidence loss. The engine clamps it to 45–89.5°, combines it with a material factor, and drops qualifying returns with probability 0.72. |
| `enablePerPointTimestamp` | boolean; true | Determines whether the emission schedule retains intra-frame time offsets. false sets every offset to zero; time fields are still written using the frame time. |
| `nonUniformElevationsDeg` | ° array; absent | Overrides the uniform channel-angle table. When its length differs from the channel count, nearest-index resampling is used; this does not interpolate an exact commercial channel table. |
| `interChannelOffsetUs` | µs; fallback 2 | Adds a channel-firing interval in column-based mechanisms that use this parameter. The mechanical branch does not allow within-column offsets to exceed the column period. |
| `velocityQuantizationMps` | m/s; fallback 0 | Quantization increment for normal Doppler returns. Positive values enable it; 0 disables it. |
| `fovEdgeRolloff` | dimensionless; fallback 0.15 | FOV-edge intensity attenuation with an output floor of 0.35. The horizontal edge term is ignored near 360°. |
| `phaseOffsetRad` | rad; fallback 0 | Scan-phase offset for mechanisms with a phase term; its use differs by mechanism. |
| `roiCenterAzDeg` / `roiCenterElDeg` | °; fallback 0 / −1 | Angular center of ROI concentration, not an automatic detection result. |
| `roiHalfWidthDeg` | °; fallback 14 | ROI half-width, with an effective minimum of 4. |
| `roiBoostFactor` | dimensionless; fallback 2.2 | Density-concentration factor, effectively clamped to 1.2–4 while preserving total ray budget. |
| `customSchedule` | object array | Each item uses `azimuthDeg/elevationDeg/timeOffsetFrac/channel?`, corresponding to the CSV columns. |
| `signalModelSpec` | object | Stores parameters for the single-echo signal model. Ordinary scene point clouds do not automatically run an FFT for every ray. |

JSON import limits scan rate to 1–60 Hz, channels to 1–128, and azimuth samples to 8–2048; it does not perform complete semantic validation of every optional field. Designer input ranges, import ranges, and engine ranges are not identical. After manually creating a dense configuration, verify the budget and exported values. Nonfinite numbers, unknown enums, reversed elevation bounds, and negative noise values are invalid experimental inputs.

## 5. Single-Echo FMCW Signal Experiment and Interpretation

The bottom section of the sensor page is titled “Signal-Level FMCW Up/Down-Chirp Beat & Radix-2 FFT (Single-Echo Model)” (「信号级 FMCW 上/下调频拍频与 Radix-2 FFT 频谱（单回波模型）」). From one manually specified range and radial velocity, it synthesizes up/down-chirp cosine beat signals, adds AWGN, applies a Hann window, computes a radix-2 FFT, and decouples range and velocity from the peaks. The random seed is fixed at 2026 for comparisons under identical conditions.

This is an independent teaching and analysis section. `Target R` and `Radial v` do not automatically select a vehicle or current laser hit from the workbench. Changes to wavelength, bandwidth, chirp duration, and SNR update only the section's local `signalCfg`; **they currently do not write back to the shared `lidarConfig.signalModelSpec` and are not included in the Export JSON file**. Leaving and reopening the page reinitializes local parameters from the current LiDAR configuration. This FMCW single-echo experiment remains operational even if the primary sensor is configured as ToF; that does not establish a Doppler capability for ToF.

| UI label | Local field | Initial value | UI range/step | Use and limits |
|---|---|---|---|---|
| Target R (m) | `echoRangeM` | 42.5 m | 2–220; 0.5 | Increasing range raises the range beat frequency. The handler enforces a minimum of 2 but does not clamp the upper bound. |
| Radial v (m/s) | `echoVelMps` | −11.4 m/s | −40–40; 0.5 | Controls the up/down beat-frequency difference. A value of 0 is accepted normally. |
| λ (nm) | `signalCfg.wavelengthNm` | Default configuration: 1550 nm | 905–1600 | Changes the scale of the optical Doppler shift. |
| BW (GHz) | `chirpBandwidthGHz` | 1.5 GHz | 0.2–5; 0.1 | Greater bandwidth increases chirp slope and decreases ideal range resolution `c/(2B)`. |
| Chirp T (µs) | `chirpDurationUs` | 20 µs | 5–100; 1 | Determines slope B/T; interpret it together with sample rate and FFT size. |
| SNR (dB) | `snrDb` | 22 dB | 0–45 | Controls additive noise. Entering 0 currently reverts to 22 because of the fallback expression; the UI therefore does not establish that a 0 dB experiment was run. |

`adcSampleRateMHz=160` and `fftSize=512` come from configuration, but this page has no separate inputs for them. To change them, edit the LiDAR profile and re-enter the designer so that the local experiment reads it. The engine normalizes FFT size to a power of 2 within 64–2048 and uses a sample rate of at least 10 MHz; the spectrum does not have unlimited precision.

Under the normal `approaching_negative` convention, the implementation uses `f_D=−2v_r/λ`, range term `f_R=2SR/c`, and up/down beat frequencies `|f_R−f_D|` and `|f_R+f_D|`. The current simple decoupling assumes **`f_R > |f_D|`** and also requires attention to Nyquist sampling limits; estimates may be distorted outside these conditions. A controlled procedure is to fix a low velocity and vary range to verify peak location, then vary velocity within the valid range to examine the peak difference. The presence of numerical Est. Range/Est. Doppler outputs alone does not demonstrate that the assumptions hold.

On the right, `Chirp Slope`, `Range Beat f_R`, and `Doppler Shift f_D` are theoretical quantities corresponding to the specified inputs; `Est. Range`, `Est. Doppler`, and Δ are recovered from FFT peaks. The displayed ΔR, Δv, and Nyquist R at the bottom are quantities derived for this simplified model, not guarantees of actual measurement accuracy in a complete scene. Ordinary point clouds still use an observation-level noise model. They do not synthesize coherent received signals for every scene ray or implement full multipath optical propagation.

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

## Scan-configuration verification

1. Select FMCW or time-of-flight (ToF), then choose the scanning mechanism. Hold carrier pose, scene, and range fixed when comparing coverage. Use only sequences with the Doppler field when comparing radial velocity.
2. Inspect **rays per frame, scan rate, and field-of-view coverage**. For example, 1,920 rays per frame at 10 Hz schedules approximately 19,200 emissions per second. Misses, occlusion, range limits and dropout can reduce the number of returned points.
3. Apply the configuration to the 3D simulation. Start verification at a new frame. Do not treat display settings on an older recording as its original acquisition parameters. Save the sensor configuration and record the units, field of view, rate and modality.
4. When importing a custom schedule, verify each emission offset and ray direction. Preview one frame before recording a full sequence. The emission time below is the frame start plus the in-scan offset; document any synchronization offset separately.

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="Scheduled rays per second equal rays per frame times scan frequency"><msub><mi>R</mi><mi>rays</mi></msub><mo>=</mo><msub><mi>N</mi><mi>rays</mi></msub><msub><mi>f</mi><mi>scan</mi></msub></math></div>

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="Emission time equals frame start plus in-scan offset"><msub><mi>t</mi><mi>i</mi></msub><mo>=</mo><msub><mi>t</mi><mi>frame</mi></msub><mo>+</mo><msub><mi>Δt</mi><mi>i</mi></msub></math></div>
