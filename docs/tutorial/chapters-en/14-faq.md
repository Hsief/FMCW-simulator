# Frequently asked questions and troubleshooting

## 11. Troubleshooting and interpretable results

| Symptom | Initial checks | Resolution |
|---|---|---|
| Vehicle does not move | Run/Pause state; focus in an input field; driving mode enabled | Select Run, select an empty area of the view and press W; do not substitute the target-speed setting for actual speed |
| Carrier cannot move after a collision | Continued contact with a wall; route crossing an obstacle | Release throttle, brake with S/Space and reverse away; use R to return to the default start when not recording |
| Point cloud is not visible | Bistro default layers, current return count, scene visibility, sensor type | Enable Points or Blind driving; check FMCW/ToF and FOV on the sensor page. A paused old frame does not update automatically |
| Doppler is entirely zero/gray | ToF modality, missing Doppler input, or an actually zero line-of-sight projection | Inspect the field audit and legend; do not inject random noise solely to produce colors |
| Large scene runs slowly | Rendering FPS, LiDAR/SLAM computation time, sample count | Reduce display quality/layers; if necessary, reduce samples, record shorter segments or use stepping. Retain changes to experiment configuration |
| Bistro fails to load | Asset requests, complete extraction, local server | Reload, check asset verification and temporarily use a lightweight city scene |
| start.cmd does not open the page | Python command availability; port 3000 already in use | Start manually in a terminal to inspect errors; use the printed 127.0.0.1 address |
| Autosave fails / storage quota is insufficient | Storage message, IndexedDB permission, quota | Do not refresh; stop recording and immediately download the complete sequence. Record in segments |
| A recording is listed after refresh but has no points | Only the catalog was restored | Select Open/Restore and wait for validation and loading |
| Recordings disappear after changing browser/port | Origin and browser profile | Export from the original origin, then import the file into the new environment |
| JSON import fails | Project file versus complete sequence; schema/hash | Use project restoration for `.fmcwproj.json`. Do not remove validation fields to force an unknown/corrupted archive through checks |
| IMU or TUM has zero matches | Units, time origin, matching window | Use consistent seconds and time origin; verify ns. Do not attach fabricated data by row number |
| PLY import fails | Binary format | The browser reads ASCII PLY only. Inspect upstream binary PLY with dedicated point-cloud software or convert it explicitly |
| Bridge reports Failed to fetch | Service running, URL, browser local-network permissions | Start the frontend and bridge in the same environment, or use offline execution |
| 401 | Missing or incorrect token | Use the token printed when the current service started; paste it again |
| 403 | Origin absent from the allowlist | Supply the exact `--allowed-origin`, without a URL path |
| 400 command rejected | Shell characters; script path/working directory outside the permitted boundary | Use a plain argv command and place the actual adapter inside the permitted root |
| 413 / limit exceeded | Single-frame request >16MiB or >400000 points | Reduce acquisition density or explicitly split/preprocess the data; points are not silently truncated |
| 409 | Overlapping frame requests in the same session | Wait for the previous frame reply and use a sequential runner |
| External algorithm timeout | Default 5s per worker interaction; slow dependency import/registration | Check stderr, configuration and environment, then reduce per-frame load before retrying. The current runner has no `--timeout` option; do not treat a timed-out trajectory as complete |
| Run button is disabled | Complete sequence, archived calibration, Doppler, required IMU, JSON, connection token | Supply the correct inputs identified by the page. FMCW-LIO requires offline ROS execution |
| Existing-map error | Reused default output paths | Copy the configuration and choose new output_map/output_manifest paths; also update runner output/verification paths |
| Only .partial is present | Upstream failure or user cancellation | Retain logs for analysis; preserve partial-result status and inspect the exit reason |
| FMCW-LIO produces no poses | ROS dependencies, initialization segment, IMU after the final point, subscriptions and node.log | Check against the stationary-start example. `--reserve-tail` handles only the tail and does not repair initialization failure |
| ATE/RPE is N/A | Missing actual/reference trajectory | Retain N/A or import the correct reference; an estimated trajectory must not serve as its own GT |
| External trajectory overlay has an overall offset | Consistent world gauge, extrinsics and time | Check coordinate definitions first. The overlay does not align automatically and cannot alone establish accuracy |
| Selecting CARLA/Isaac produces no new scene | Current implementation is a backend description, not a complete world-stream adapter | Use the implemented local/custom-mesh/surfel paths or develop an actual external-world bridge |

The bridge supports at most 8 concurrent sessions. The process-execution boundary is not an operating-system sandbox. Register only adapters whose behavior is understood and trusted. Inspect explicit errors and logs before changing settings; do not substitute internal reference-algorithm output for a failed upstream method while retaining the upstream name.

## 9. Common issues and resolution methods

| Symptom | Initial checks | Next action |
|---|---|---|
| 场景编辑器 (Scene Editor) is not visible | Research workbench selected; left sidebar collapsed | Select the top left-panel icon, then 场景编辑器 (Scene Editor) |
| Vehicle remains stopped after closing Alt+K | Quick Actions deliberately pauses execution | Select Run after closing the dialog |
| Selecting an object does not permit editing | Driving remains enabled; route-point or distance-picking mode active | Exit driving and other picking modes; select the object directly from the tree |
| Changing a selected building's values has no effect | Static object in a procedural chunk | Only custom entities in the object tree have the current update path |
| Newly imported model lacks textures or fails to load | External GLTF dependencies, OBJ MTL, units/orientation | Use a self-contained GLB, inspect the console and preprocess in modeling software |
| Model is incomplete after project restoration | Snapshots do not package all model resources or completely restore mesh types | Retain and re-import the original model; verify it before recording |
| Recipient restores a different route or noise configuration | Share links contain only compact fields | Transfer the project configuration; transfer the complete sequence for algorithm reproduction |
| Sensor B is empty or still uses the previous preset | B updates only during physical-driving ticks | Enter driving and Step/Run; do not use the history slider to establish a same-frame B scan |
| ToF has colors in the dual-sensor pane | The pane colors ToF by range | These colors do not represent Doppler; use ToF/N/A and exported modality |
| Doppler image contains only blue | Current motion may mainly approach visible surfaces | Inspect actual signed values and the color scale; do not add red artificially |
| Compare this moving frame is disabled | Running, computation in progress, or optical-centre speed below 0.5 m/s | Complete the motion and stop; select an actual captured moving frame |
| PNG lacks speed and legend | Export contains only the WebGL canvas | Use a browser full-page screenshot and also save the original JSON |
| Map does not return to its earlier state after selecting an old frame | History slider changes only the active frame | Restart dataset replay; accumulated results are not exclusive results for the selected frame |
| 8× does not achieve eight times speed | Computation, rendering and scheduling limits constrain wall-clock speed | Inspect computation time; use the offline workflow for batch processing |

---

### 9.4 Common observations and appropriate checks

| Observation | Cause and resolution |
|---|---|
| F0 point cloud exists before Run is selected | Reset generates the first frame immediately; this is expected behavior. |
| IMU/SLAM parameter changes do not update results | Reset to create instances using the new configuration; confirm that the current algorithm uses the field. |
| Changing the older 扫描模式 (Scan mode) does not change the pattern | Explicit `scanMechanism` takes precedence; select the mechanism in Sensor Designer. |
| All ToF points have zero velocity/gray color | ToF has no Doppler; do not pass placeholder zeros to algorithms requiring actual velocity measurements. |
| Velocity values >6 m/s all use endpoint colors | ±6 is the display-saturation range; original values are retained. |
| Entire frame is blue/white | All valid radial velocities may have the same negative sign; verify the values and do not add artificial colors. |
| Cannot enter a 0° vertical bound or 0 dB | The current control's `||` fallback imposes this limitation. Use JSON for vertical bounds; the SNR area is a local experiment, so do not assume 0 was applied. |
| Beam Div. displays 1 but does not produce the expected spread | The new base configuration leaves this field unset; its physical default is 0. Enter it explicitly and verify the export. |
| Dual-sensor B does not update | Continuous B intersection currently runs only in physical driving. Enter driving and Run; historical-frame inspection does not recompute B. |
| Map error displays 未计算 (Not computed) | Use the trajectory metrics for the current evaluation. Treat an empty map-error cell as N/A, not as zero. |
| RPE 10m/50m is N/A | Insufficient trajectory distance, incomplete reference poses or no valid pairs; inspect actual travel distance and pair count. |
| Reference trajectory exists but velocity error is N/A | A reference trajectory is not actual linear velocity; check whether reference velocity was declared and imported. |
| Running after selecting a historical frame does not resume evolution from that time | The timeline only inspects history; solver state was not rolled back. Reset to repeat the experiment. |
| PNG has no velocity color scale or panels | The PNG button exports only the WebGL canvas; use a browser screenshot for the complete interface. |
| PNG/distance buttons are absent | Software-canvas fallback does not display the complete WebGL toolbar; use Quick Actions and external screenshots. |
| Batch Long tunnel/Loop closure selection does not follow the scene dropdown | The template fixes its corresponding scene; use the actual generated spec and result CSV as the record. |
| Increasing point count slows execution | All rays are retained, increasing actual computation. Reduce playback rate/sample budget or use offline experiments; lowering display quality does not reduce physical sample count. |

These procedures reflect the implementation in this version. Tutorial examples and parameter descriptions support experiment design. Claims about accuracy, robustness or superiority to another algorithm require explicit inputs, failure records and reproducible results.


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
