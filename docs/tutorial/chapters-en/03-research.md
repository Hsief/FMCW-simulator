# Research Workbench

<figure class="screenshot"><button type="button" aria-label="Enlarge: Research workbench: world and sensor configuration on the left, observations in the center, evaluation on the right, and frame history and curves at the bottom."><img src="images/research-workbench.jpg" alt="Research workbench: world and sensor configuration on the left, observations in the center, evaluation on the right, and frame history and curves at the bottom." loading="lazy" width="1363" height="936"></button><figcaption>Research workbench: world and sensor configuration on the left, observations in the center, evaluation on the right, and frame history and curves at the bottom.</figcaption></figure>
## 1. Research Mode and Experimental Workflow

After switching from Play Mode to Research Mode, stop driving, confirm the experiment mode at the upper left, and then configure the scene, sensors, and algorithm. To open the research interface directly, add `mode=research` to the application's URL query; use `&mode=research` if the URL already has query parameters. The toolbar provides a control for returning to Play Mode (「体验模式」).

The research navigation bar contains Simulation (「仿真工作台」), Sensors (「传感器设计」), Datasets (「数据集」), Algorithms (「算法中心」), Benchmarks (「实验评估」), Bridge (「桥接导出」), and Docs (「文档」). Leaving the workbench for another page pauses the simulation; an active recording is stopped and saved first. Use the two panel icons at the top to collapse or expand the left and right workbench panels. In a narrow window, opening one side may close the other; a hidden panel does not mean its functions are unavailable. Drag a panel edge to change its width, or the bottom timeline edge to change its height. Double-click an edge to restore its initial size.

For a first reproducible experiment, follow this sequence:

1. In World and Scene (「世界与场景」), select the experimental scene and random seed. Keep an explicit seed value, such as the default `2026`.
2. In Sensors (「传感器设计」), select the FMCW modality, scan mechanism, and point count, then click Apply to 3D Simulation (「应用并返回三维仿真」). This resets the simulation and immediately generates F0.
3. In the right-hand Algorithm and Parameters tab (「算法与参数」), select a built-in algorithm. After setting its parameters, click Reset (「重置」). Switching algorithms already triggers a reset; changing parameters alone does not automatically create a new solver instance.
4. Advance two or three frames with Step (「单步」). Confirm that the carrier moves, the point cloud contains returns, and the Doppler legend and IMU stream behave as expected. Then click Run Simulation (「运行仿真」).
5. Use Metrics (「实时评价」) to inspect errors, degeneracy, and runtime, and the timeline to revisit a frame. For a fair comparison between algorithms, use the batch experiments with locked observations in Benchmarks (「实验评估」).

**When configuration changes take effect.** The workbench LiDAR form updates the current configuration, which subsequent scans read. The IMU simulator and SLAM solver are created from their configuration on reset. Frequency or noise changes during a run prevent the complete trajectory from representing a single experimental condition. In this version, resetting after changes to the sensor, IMU, or solver provides the clearest experimental starting point. Geometry controls in the sensor designer directly update the shared LiDAR configuration; Apply to 3D Simulation returns to the workbench and resets it. It is not a separate mechanism for submitting a configuration draft.

### 1.1 Five Experiment Modes: Data Sources, Ground Truth, and Interpretation

| UI name | Field value | Input and actual behavior | How to interpret it |
|---|---|---|---|
| Mode E · Fully Synthetic Simulation (模式 E · 全合成仿真) | `synthetic_sim` | Generates LiDAR and IMU observations from a trajectory or a physics driving state in the current synthetic/loaded 3D scene. This is the default mode. | Can provide `exact_gt` for the simulator's internal motion and point labels. The truth is exact within that simulation model. |
| Mode A · Real Data Replay (模式 A · 真实数据回放) | `real_replay` | Uses each frame's original points and IMU from the current dataset; it does not recast these points into the current 3D scene. If no data are available, it opens the dataset page and prompts for an import. | Reference trajectory quality is determined by the dataset. ATE/RPE are N/A when no genuine reference is supplied. |
| Mode B · Real Data Perturbation (模式 B · 真实数据扰动) | `real_perturbation` | Replays a perturbed version already created in Dataset Center. Its workbench replay code is the same as Mode A. | Create a perturbed copy in Dataset Center first. Merely switching to B does not add a new noise process to the original file. |
| Mode C · Reconstruction and Rescanning (模式 C · 重建与重扫描) | `reconstruct_rescan` | Uses an already reconstructed surfel world as scan geometry and casts new rays along the current trajectory, without adding the usual static scene objects. | The output consists of new synthetic observations of a reconstructed surface. The new trajectory may have exact simulation truth, but that does not make the geometry of the original measured world error-free. |
| Mode D · Mixed Reality (模式 D · 虚实融合) | `mixed_reality` | Adds dynamic objects from the current custom-object collection to the reconstructed surfel world and generates new observations. | The static base comes from reconstruction and the moving objects are synthetic, supporting studies of dynamic interference. This is not simply concatenating two raw point clouds. |

C/D require a successfully reconstructed world; without surfels, there may be no valid static returns. Holes, occlusion, and reconstruction errors in the original data do not automatically disappear through rescanning. In A/B, changing LiDAR sampling parameters does not regenerate imported points; each frame's `dt` still uses the time difference between adjacent dataset frames. C/D use a new simulated trajectory rather than automatically reproducing the imported trajectory.

The built-in algorithms in the workbench and batch runner receive an initial pose during initialization. Fully synthetic batch comparisons explicitly give every algorithm **the same exact initial-pose prior**. After that, `processFrame()` receives only scans, IMU, time, and calibration, without subsequent true poses, true velocities, or dynamic labels. This boundary must be reported alongside any claim of ground-truth isolation; the experiment should not be described as localization with a completely unknown initial pose.

### 1.2 Execution, Timeline Navigation, Logs, and Reset

| Control | Operation | Actual behavior and caveats |
|---|---|---|
| Run Simulation / Pause (运行仿真 / 暂停); bottom Run / Pause (运行 / 暂停) | Start or stop the same run state | Pausing stops new simulation frames from advancing and preserves the existing history. |
| Step (单步) / bottom step-forward icon | Pause first, then click once | Generates/processes the next frame; it does not increment the historical-frame index. |
| Top Reset (重置) | Restart the experiment | The top handler exits driving before resetting; the bottom Reset directly calls the reset function. |
| Playback speed | `0.25× / 0.5× / 1× / 2× / 4× / 8×`, default 1× | Changes scheduling speed, not the physical scan interval `dt=1/scanRateHz`. Heavy scenes may not achieve the nominal wall-clock speed. |
| `F i/n` timeline | Drag to an already computed frame | Automatically pauses and changes the displayed frame. It **does not roll back the solver, random-number state, or physics state**. Resuming continues computation from the latest state. |
| Experiment Curves (实验曲线) | Open the four bottom charts | Displays ATE 3D position error, mean Doppler residual, the minimum 6×6 eigenvalue, and per-frame solver runtime. |
| Console (控制台) | Inspect messages | Includes initialization, run, metric, warning, error, and loop-closure events. The visible list retains the latest 60 entries. |
| Collapse/Expand Bottom Panel (折叠/展开底部面板) | Click the arrow at the right end | Hides the charts and logs while keeping the run controls and timeline bar. |

F0 is computed immediately on reset, so a point cloud appears before Run is selected. F0 has no IMU samples from a preceding scan interval, and the first frame has no previous-frame partner for RPE. Observe subsequent frames when examining the settled behavior of inertial fusion. The display history for live physics driving uses a rolling window of at most **361 frames**; non-driving synthetic simulation and dataset replay continuously append to `recordedFrames`. The right-hand summary evaluates the entire retained record array, rather than stopping at the frame selected in the timeline. The residual histogram and some per-frame values do follow the selected frame. Saving a complete recording uses a different path from this display window; see the recording chapter.

## 2. Viewport, Point Clouds, and Color Interpretation

### 2.1 Main View and Layer Controls

The full WebGL research viewport provides the following controls at the top. If the computer has no usable WebGL2, the application uses a software canvas with fewer toolbar controls; see the explanation at the end of this section.

| Name | Field / default | Operation and purpose |
|---|---|---|
| Camera Mode | `cameraMode='god'` | God view (上帝视角) `god`, third person (第三人称) `third_person`, first person (第一人称) `first_person`, LiDAR view (雷达视角) `lidar_view`, top-down map (俯视地图) `top_down`, and free fly (自由漫游) `free_fly`. This changes the viewing camera, not the sensor's mounting pose. |
| Scene Display Mode | `sceneMode='solid'` | PBR `solid`, X-Ray `translucent`, Wire `wireframe`, and Off `hidden`. Off isolates the point-cloud display; the scene still participates in physical measurement. |
| Visual Quality Tier | `qualityTier='high'` | Low/Medium/High/Ultra (低/中/高/极致). Adjusts visual pixel ratio, shadows, and related settings without reducing physical LiDAR rays. |
| Point Color Mode | `colorMode='doppler'` | Doppler, Height Z (高度 Z), Range R (距离 R), Intensity I (强度 I), Time Δt (时间 Δt), and Residual (残差). Each mode has a distinct meaning; screenshot captions must identify the selected mode. |
| Scan (点云) | `showLiveScan=true` | Scan points from the current frame. |
| Map (地图) | `showAccumulatedMap=true` | The accumulated map returned by the current built-in algorithm. A map display does not imply that a map geometry score has been implemented. |
| Rays (射线) | `showScanRays=false` | Sampled ray paths for inspecting emission and hits. The number of lines displayed is not the total number of emitted beams. |
| Doppler (多普勒) | `showDopplerField=false` | Radial-velocity line segments. Drawing samples a subset of points and skips ToF points and points with an absolute velocity no greater than 0.35 m/s. This is not a full 3D velocity vector field. |
| GT / EST | Both enabled by default | Controls the ground-truth/reference and estimated trajectories. No GT trajectory is fabricated when no reference exists. |
| Phys | `showPhysicsColliders=false` | Rapier3D collider debug wireframes for inspecting collision geometry. |
| 3-View | `multiViewportMode='single'` | Switches to `triple_split`: main viewport + top-down current-frame point cloud + SLAM map/trajectory. |
| Measure Distance (测距) | `measureMode=false` | After pausing and exiting driving, select points A and B in sequence to show 3D distance and ΔX/ΔY/ΔZ. A third click starts a new pair. Click the button again or close the marker to exit. |
| PNG | — | Exports the WebGL canvas as `fmcw_studio_<scene>_f<frame>.png`. It exports only the canvas, excluding DOM toolbars, panels, and the DOM velocity legend. Use a browser screenshot for a complete interface image with the legend. |
| Zen / Exit (全屏 / 退出) | `zenMode` | Collapses the sidebars and bottom panel to enlarge the work viewport. This is an application layout switch. |

Measure Distance (「测距」) ray-picks the visible current point cloud, static scene, and terrain to obtain a scene distance; it is not a sensor-noise calibrator. Dynamic targets and the accumulated map are not in its picking list. Moving the viewing camera does not give the carrier a velocity: rotating the camera cannot substitute for moving the platform.

Quick Actions (「快速操作」, Alt+K) first pauses the simulation and offers 3D Environment (「仅三维场景」), Doppler Scan (「多普勒点云」), Accumulated Map (「俯视累积地图」), Advance One Step (「单步运行」), and Save Project (「保存工程配置」). The three view presets change combinations of camera and layer settings; they do not resample the current physical frame. After closing Quick Actions, click Run to continue.

### 2.2 The Doppler Legend and Other Color Modes

The main view, software main viewport, and Aux point cloud in the three-view layout share a fixed Doppler range: **−6 m/s is blue, 0 is white, and +6 m/s is red. Values beyond ±6 saturate only the color; exported velocities are not clipped. Points without a Doppler measurement are gray and identified as unavailable.** A dynamic class does not force a point to orange/red. With Approaching Negative (「接近为负」), blue usually means decreasing range. With Approaching Positive (「接近为正」), the physical meaning reverses, but the numerical mapping remains negative-blue and positive-red. Arrow direction is converted back to the physical direction of range change according to the sign convention.

Radial velocity is the target's velocity relative to the LiDAR along the line of sight. When the platform drives forward, a stationary wall ahead can also have negative velocity; a target moving quickly across the line of sight may have very little radial velocity. Reading blue as static and red as dynamic is therefore incorrect. Point color is also not the target's full speed magnitude. If all valid points in a frame have negative radial velocities, an entirely blue/white frame is a reasonable result; color diversity must not be introduced by adding unsupported positive-velocity points.

| Other mode | Current mapping | Interpretation limits |
|---|---|---|
| Height Z (高度 Z) | `colorTurbo((point.z+2.5)/18)` | Uses the point's sensor-frame Z coordinate, not world altitude directly. |
| Range R (距离 R) | `colorTurbo(1-min(1,range/110))` | 110 m is the display normalization scale, not the current sensor's maximum range. |
| Intensity I (强度 I) | Linear scaling of intensity followed by clipping | Shows a return-intensity proxy, not photographic RGB values. |
| Time Δt (时间 Δt) | `timeOffset/scanPeriod` | The main viewport currently passes a 0.1 s display scale. At rates other than 10 Hz, do not infer an exact time offset from color; read the exported `timeOffset`. |
| Residual (残差) | Points not predicted dynamic use `residual/1.5`; points predicted dynamic are highlighted | This is the algorithm's residual/prediction relative to the static Doppler model, not the raw measured velocity or a GT label. |

In the three-view layout, the upper auxiliary panel is a sensor-frame top-down point cloud (+X points up on screen, +Y points left); the lower panel shows the world-frame map and GT/EST/EXT trajectories. The upper view starts with an 85 m range, changes by 20 m per zoom action, and is limited to 30–180 m. The lower map starts at zoom 1, changes by a factor of 1.35, and is limited to 0.35–4. These operations affect only the display.

Without WebGL2, the software main viewport provides Zoom In, Zoom Out, Follow Carrier, an overhead/3D switch for applicable scenes, and a Live Scan button. PNG, distance measurement, and camera menus from the full WebGL toolbar may not appear. Quick Actions can switch view presets; research configuration, physical measurement, recording, and export remain available. The absence of the WebGL toolbar does not mean Research Mode failed to open.

### 2.3 Scope of Dual-LiDAR Comparison and Designer A/B

Dual-LiDAR Comparison (「双雷达同步对比」) in the research top bar opens the Sensor A/B bird's-eye-view panel. A is the primary sensor; B offers ToF 32-channel, Risley, solid-state FMCW, 128-channel mechanical, and Aeva-style entries. B returns are actually computed by the scan engine. This update currently runs in the **physics driving branch**, so enter driving and run the simulation to obtain new B frames continuously. Ordinary trajectory simulation or historical scrubbing does not guarantee synchronized B updates.

This older panel currently has an independent color implementation: FMCW uses a normalized range of ±12 m/s, while ToF uses range-dependent green/blue colors. These differ from the main view's ±6 m/s legend. The panel's mean Doppler value is not a formal full-cloud average: it sums only points inside the canvas and divides by the total frame point count. It is therefore useful for interactive inspection of shape and coverage, but should not be used to make quantitative comparison figures with a common legend. Use the main view's fixed legend and exported point values for formal radial-velocity interpretation.

Sync Compare A/B (「同步扫描对比 A/B」) in the sensor designer compares only two **nominal emission angle/time schedules**. B copies A's other settings and changes only the scan mechanism; it does not perform a second set of scene-return intersections. Figure captions should distinguish these two kinds of A/B comparison.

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
