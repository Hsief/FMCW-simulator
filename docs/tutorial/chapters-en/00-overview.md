# FMCW-Sim User Manual


<div class="tag-row"><span class="tag">21 scenes</span><span class="tag">14 sensor presets</span><span class="tag">11 scan mechanisms</span><span class="tag">3 upstream algorithms</span><span class="tag">Illustrated instructions / readable offline</span></div>

FMCW-Sim is a platform for FMCW LiDAR simulation and localization/mapping experiments. It supports interactive driving of cars, UAVs and other carriers to generate point clouds with per-point timestamps and radial velocity in a three-dimensional scene. It also supports scan-pattern design, error and IMU configuration, complete sequence recording, and evaluation of different algorithms using the same observations.

This manual follows the interface and implementation of the current version. Chapter 2 provides the complete “driving → point-cloud display → recording → saving” workflow; subsequent chapters describe each module and its parameters. Button names and positions change between interface modes; each procedure identifies its entry point and the conditions under which it takes effect.

<div class="cards"><a class="card" href="#ch-install"><strong>Installation and configuration</strong><span>Online use, Windows / Ubuntu releases, source development and C++ builds.</span></a><a class="card" href="#ch-start"><strong>Driving fundamentals</strong><span>Driving keys, actual Doppler, route cruise, blind driving and six challenges.</span></a><a class="card" href="#ch-algorithms"><strong>Algorithm execution</strong><span>Export a complete sequence and run DICP, Dynamic-ICP or official FMCW-LIO.</span></a></div>

## Workflow selection

| Purpose | Procedure | Output files or records |
|---|---|---|
| Observe Doppler from a moving platform | Getting started → Points / Blind driving, or same-frame capture | Screenshots with speed and color scale, and the original velocity data |
| Collect reusable driving data | Recording and saving → Dataset Center | The complete `.fmcw4d.json`, rather than only a saved project |
| Compare scan patterns and parameters | Sensor design → Research workbench → Evaluation | Complete configuration, input hash, valid frame count, trajectories and summary |
| Test an open-source mapping algorithm | Complete sequence → Algorithm integration → Trajectory import | Actual estimated TUM, PLY and run manifest |
| Use real data | Dataset import → Field verification → Mode A/B | Original recording, derived versions, reference quality and processing parameters |
| Build a custom world | Scenes and carriers → Scene editor → Project snapshot | Configuration and original model files; observe the model-restoration limits |

## Data categories and terminology

**Observations** are the point clouds, Doppler, per-point times and IMU that an algorithm may receive; **reference/ground truth** is used for simulation checks or scoring; **estimates** are the poses and maps an algorithm computes from observations. External adapters do not use simulator ground truth as estimated output. The common initial-pose prior in built-in synthetic experiments is explicitly described in the experiments chapter.

A point's Doppler is the component of the target's velocity relative to the optical centre along that point's line of sight. It is neither the vehicle speedometer reading nor the point's full three-dimensional velocity. A moving platform produces nonzero Doppler when scanning static buildings; rotating only the viewing camera does not change the platform's velocity.

## Manual navigation and search

- Select a chapter from the left menu, then use its local contents list to jump to a feature. Previous/next chapter controls appear at the bottom of each page.
- The search at the top accepts Chinese labels, English names, parameter IDs, file extensions and commands; separate multiple words with spaces. Press `/` to focus search and `Esc` to return to reading.
- Use the copy control at the top right of a command block; first adapt file paths to your environment. Bash and PowerShell use different line-continuation characters.
- All screenshots come from actual application operation and can be clicked to enlarge. They show where features are located, rather than proving new algorithm accuracy or GPU performance.
- **Print manual** prints all chapters. Extract the offline ZIP and open `index.html` directly; this tutorial has no network dependencies. The simulator itself must still be started through a local HTTP server.

## Version and implementation scope

This manual corresponds to the unified **v1.0.0 / main** version. The updated site entry is the [online workbench](https://hsief.github.io/FMCW-simulator/); software and the offline tutorial are available from the [release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0). The [GitHub source repository](https://github.com/Hsief/FMCW-simulator) retains experimental protocols, result provenance and licensing information.

The simulator includes configurable physical and statistical models; commercial-style presets are approximations. Real sensor noise, materials and systematic errors still require independent calibration. Screenshots using software rendering fallback may differ from local WebGL output. Any feature that requires WebGL is identified in its corresponding procedure.

<figure class="screenshot"><button type="button" aria-label="Enlarge: English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification."><img src="images/en-driving-recording.jpg" alt="English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification." loading="lazy" width="1363" height="936"></button><figcaption>English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification.</figcaption></figure>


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
