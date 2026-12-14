# Moving platforms and same-frame screenshots

## 7. Moving platforms and actual Doppler: dedicated same-frame capture

Append **`?capture=motion&lang=en`** to the normal application address to open the dedicated capture page. If the address already has query parameters, merge the parameters rather than introducing a second question mark. This entry loads the bundled Bistro motion-example project by default; offline operation requires the complete asset directory. It is a separate capture page, and its controls currently use English.

### 7.1 Completing a capture

1. Wait for the scene and carrier to load. Confirm that the lower-left status is Ready.
2. Select **Drive for 2 s**. The application advances the actual rigid-body solver with bounded throttle and scans 20 windows at 10 Hz. The 2 s denotes simulation time; completion need not occur within 2 s of wall-clock time.
3. Wait for the automatic stop, then inspect actual optical-centre speed, time, frame number and X/Y/Z at the lower left. A moving-frame comparison cannot be created if speed has not reached 0.5 m/s.
4. Use **Recorded motion frame** to select a captured moving frame if required; F12 can be selected for this demonstration. For other scenes, use actual speed and displacement. Then select **Compare this moving frame** and wait for all five scans to finish. The page retains the carrier and target states from the same physical frame.
5. Select **(a) Moving scene** and **(b)–(f)** in sequence. Retain the same camera and field of view while capturing the dynamic scene and five point clouds separately.
6. Select **Export motion + points** to download the original evidence JSON. Screenshots alone are insufficient to recheck velocities and point counts.

The five panels use the following fixed comparison configurations, all at 10 Hz. They are examples of configurable scan mechanisms, not manufacturer-calibrated replicas of commercial instruments.

| Panel | Scan mechanism / measurement type | Horizontal FOV | Vertical FOV | Channels × samples per channel | Maximum range |
|---|---|---:|---:|---:|---:|
| (a) | Dynamic 3D scene | Same camera | Same camera | No point-cloud statistics | — |
| (b) Mechanical ToF | Mechanical spinning / ToF | 360° | −25°～15° | 32 × 160 | 120 m |
| (c) Raster FMCW | Bidirectional raster / FMCW | 120° | −15°～15° | 24 × 140 | 200 m |
| (d) MEMS FMCW | MEMS Lissajous / FMCW | 110° | −16°～16° | 20 × 120 | 160 m |
| (e) Adaptive ROI FMCW | Adaptive ROI / FMCW | 90° | −12°～10° | 24 × 150 | 260 m |
| (f) Risley ToF | Dual-prism petal pattern / ToF | 70.4° | −38.6°～38.6° | 18 × 140 | 190 m |

“Channels × samples” describes the emission schedule; `returns` is the actual return count for the frame. Occlusion, field of view, range and scene surfaces cause these counts to differ. Different scan mechanisms are not expected to produce identical point counts.

### 7.2 Selecting another captured frame

Select **Replay captured motion** to replay captured frames at the displayed 0.5× rate. The default 10 Hz sequence displays one frame every 200 ms and loops. Adjusting **Recorded motion frame** pauses automatic replay and selects an actual recorded frame. After checking time and speed at the lower left, select **Compare this moving frame** again to generate five scans for that recorded instant.

**Stop motion** stops execution or replay. **Doppler view** hides the solid scene and displays live points. Selecting Drive for 2 s again continues from the current physical state; reload the dedicated page to repeat from identical initial conditions.

### 7.3 Color and noise ranges

The main color scale maps actual signed radial velocity over a fixed −6～+6 m/s range. Under the default sign convention, negative approaching values are blue, zero is white and positive receding values are red. Values outside the scale saturate only in color; exported measurements are not clipped. If the sign convention changes, use the legend's approaching/receding labels and exported `signConvention`.

ToF has no Doppler measurement and is displayed in neutral gray; a zero placeholder in its field must not be interpreted as measured zero velocity. The near-zero classification threshold is ±0.05 m/s, separate from the color-scale range. Dynamic-hit counts are computed from point-level reference labels to verify ray hits on moving targets; labels do not change a point's velocity color.

This demonstration disables Doppler white noise, bias, ambiguity, velocity quantization and injected outliers. The bundled initial project also sets range noise, angular noise and random point dropout to zero. All five scans share the same already solved physical frame; poses are then propagated to each ray's time with an explicit constant-twist model. A new rigid-body solve is not performed for every ray.

A forward-motion segment may legitimately produce mostly negative values. Do not recolor points to produce an equal red/blue distribution, or substitute an object's world velocity or vehicle speedometer reading for a point's radial Doppler.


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
