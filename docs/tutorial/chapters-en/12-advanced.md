# Projects, editing and advanced operations

## 2. Adjusting the research workbench layout

The left/right panel icons at the top control the Configuration and Evaluation sidebars. Below a window width of 1380 px, the left sidebar is collapsed by default; opening one sidebar on a narrow screen closes the other. If Scene Editor is not visible, select the left-panel icon at the top first.

| Region | Adjustment | Allowed range | Default | Persistence |
|---|---|---:|---:|---|
| Left configuration sidebar | Drag the divider between the sidebar and central viewport | 276–480 px | 312 px | Local settings for this browser and site |
| Right evaluation sidebar | Drag the divider on its left | 292–500 px | 328 px | Same as above |
| Bottom plots/console | Drag the horizontal divider above the timeline | 132–360 px | 192 px | Same as above |

Use Tab to focus a divider, then adjust it in 12 px increments with the arrow keys. Use Left/Right for the side dividers and Up/Down for the bottom divider. Press Home or double-click the divider to restore its default. The bottom collapse button reduces the panel to a 40 px control strip; it does not stop simulation.

The viewport's Fullscreen/Zen control hides the research sidebars and bottom panel within the web-page layout. It does not enter native browser fullscreen, change scan computation or pause automatically. Select 退出/Exit again to restore the layout.

### 2.1 Alt+K: inspection at a paused frame

Selecting 快速操作 (Quick Actions) or pressing **Alt+K** opens a dialog, pauses the application and clears held driving keys. Closing the dialog leaves the application paused; select 运行 (Run) to continue. Press Esc or select the area outside the dialog to close it.

| Tab | Available operations | Main effect |
|---|---|---|
| 场景与视图 (Scenes and views) | Switch built-in scenes; select 仅三维场景 (3D scene only), 多普勒点云 (Doppler points) or 俯视累积地图 (Top-down accumulated map); step; save a project; open Sensors, Datasets or Batch Experiments | Layer changes do not advance simulation; scene changes reset trajectories. Scene changes and workspace navigation are restricted during recording |
| 原生实验 (Native experiments) | Export the current frame's nominal scan directions, within-frame times and channels as `rays.csv`; copy the corresponding native command | Transfers only the scan schedule; browser geometry, trajectory, noise, extrinsics and historical frames are not transferred automatically |
| 结果对照 (Result comparison) | Select or drop a native `report.json` / `summary.json` | Parsed locally; the file must be no larger than 8 MiB and seeds must be safe integers. Failures and missing fields are displayed without fabricated data |

In Result comparison, `v` and `Doppler` are RMSE values in m/s; `Lag` is the RPE interval in frames, and `Hits` is the count recorded in the result file. The Doppler column contains input-sequence statistics and may repeat across rows for different algorithms on the same sequence. `✕` indicates estimation failure; `—` indicates that the item was not provided.

Ray schedules require a scan rate of 1–120 Hz, 1–1,048,576 rays per table, and times within the half-open interval `[0,T)`. If export reports a ray at the period endpoint, do not silently remove that row or move it earlier. Use a custom schedule satisfying the interval or select a mechanical-spinning preset, then export again. The native program repeats this single-frame table; the cross-frame phase of a nonrepeating scan mechanism is not transferred automatically.

## 3. Editing custom objects and dynamic targets

Open 科研 → 仿真工作台 (Research → Simulation workbench), pause and exit driving. Select 场景编辑器 (Scene Editor) on the left and 对象属性 (Object properties) on the right. Selection from the left object tree is more reliable than direct selection in the 3D view, particularly for small or occluded objects.

### 3.1 Placing and modifying a target

1. Select + 动态车 (+ Dynamic car), + 行人 (+ Pedestrian) or another add button.
2. Confirm that the new object is selected in 自定义与动态对象树 (Custom and dynamic object tree).
3. Enter its position, dimensions, heading and reflectivity in the right-side 对象属性 (Object properties) panel.
4. To enable motion, select 动态运动目标 (Dynamic moving target), choose a motion mode and set velocity components.
5. Step or run briefly to check that the object is inside the visible scene and does not intersect the ground or other objects. Then save the project and begin the intended recording.

Quick Add provides 7 categories: buildings, walls, pillars, dynamic cars, pedestrians, UAVs and trees. Placement is assigned by the program rather than the mouse-click location. Duplicating an object offsets it by X +5 m and Y +4 m from the original position; deletion has no undo history. Save another project version first if the previous state must be retained.

| Object property | UI input and units | Implementation considerations |
|---|---|---|
| World position X/Y/Z | m, input step 0.5 | World axes are X forward/east, Y left/north and Z up. Check the ground elevation in terrain scenes |
| Geometry dimensions L/W/H | m, step 0.1, minimum 0.15 | Simple objects rebuild their corresponding collision descriptions; this field is not a reliable general scaling tool for every imported triangle mesh |
| Heading Yaw | °, step 5 | The right panel has no separate Roll/Pitch fields |
| Laser reflectivity | Labelled 0–1; input-control range 0.05–1, step 0.05 | An object-return model parameter, not measured spectral reflectance automatically calibrated from color textures |
| Dynamic moving target | Checkbox | Enabling it selects ping-pong patrol by default; disabling it selects static motion. A “dynamic” label does not imply nonzero radial velocity at every point |
| Motion mode | Constant-velocity straight line, ping-pong patrol, circular orbit, Bézier curve | Backend-specific trajectory support is described below |
| v_x / v_y / v_z | m/s, step 0.5 | Configured target-velocity components; final velocity during physical driving is determined by dynamics and collisions |

These operations apply to the custom/dynamic object array. Static buildings in procedural chunks may also be selectable in the viewport, but the current update/duplicate/delete handlers traverse only custom objects. The entire chunked world is therefore not an arbitrarily editable entity database.

### 3.2 Motion-menu options and runtime backends

Synthetic trajectory computation outside physical driving provides state functions for straight-line, ping-pong, circular and Bézier motion. Instantaneous ping-pong velocity changes with phase; circular motion uses the object's patrol range as its radius. Bézier mode requires at least 3 path points already present on the object. The current Object properties panel cannot edit those points, so selecting the option does not create a new curve automatically.

Traffic control during physical driving applies bounded forces to objects and reverses ping-pong patrol when its range is reached. It does not provide equivalent tracking for every analytic circular/Bézier trajectory. For target-motion studies, verify motion against actual object states in exported frames rather than treating the menu's target velocity as the solved velocity.

Radial Doppler is the projection of target velocity relative to the optical centre onto the ray direction. A moving platform normally produces Doppler on static buildings; a moving object crossing mainly perpendicular to the line of sight may have near-zero radial velocity. Coloring every vehicle red from its object label does not represent this measurement.

### 3.3 Asset library and external models

The editor's built-in asset library includes glass-curtain skyscrapers, office buildings, brick residences, sedans, SUVs, trucks, traversable overpasses, hollow tunnels, open parking structures and broadleaf trees. Selecting a button adds and selects the corresponding object. Bridges, tunnels and parking structures use meshes with traversable spaces; passage and scanning must still be checked for the selected scene and dimensions.

导入外部 3D 模型 (Import external 3D model) accepts a single `.glb`, `.gltf` or `.obj` file. The initial position is `(24, 8, 0)` m, default reflectivity is 0.78, and the object is initially static. Import extracts a triangle mesh for LiDAR intersection and collision.

Prefer a **GLB with embedded resources**. The file picker reads one file at a time and provides no model-folder/sidecar batch upload or companion-file resolver for external GLTF `.bin`/textures or OBJ `.mtl` files. Complete loading is not guaranteed for models using external relative paths. The interface also lacks general unit conversion, automatic orientation correction, material-category selection and a control to scale all meshes uniformly. Confirm metric scale, axis orientation and embedded resources in modeling software before import. Import errors appear in the bottom 控制台 (Console).

The older `docs/world-editor.md` mentions material categories and scaling configuration; those descriptions do not establish the presence of corresponding panel options. The current interface defines the available controls.

### 6.2 Object-properties Inspector

Select a custom/editable object in the left object tree, or select it in the 3D viewport while not driving, then open 对象属性 (Object properties) on the right. The header shows name, ID and kind; duplicate/delete icons perform the same actions as Scene Editor. Default values depend on the selected object, so properties of an example vehicle are not global defaults.

| UI label | Field | Units / range / step | Effect |
|---|---|---|---|
| 世界位置 (m), Position X/Y/Z | `position.x/y/z` | m; no UI bounds; 0.5 | Sets the object's base world position; the motion rule adds a time-dependent displacement for moving objects. |
| 几何尺寸 L/W/H (Geometry dimensions L/W/H) | `dimensions.x/y/z` | m; minimum 0.15 per component; 0.1 | Changes dimensions and rebuilds the object collider; L/W/H correspond to local x/y/z. |
| 航向角 Yaw (°) | `rotationEuler.z` | GUI °, stored rad; step 5 | Base orientation; the GUI displays rounded integer degrees. The motion rule may determine current yaw from the direction of travel. |
| 激光反射率 (0–1) (Laser reflectivity) | `reflectivity` | Dimensionless; input 0.05–1; 0.05 | Contributes to LiDAR physical return intensity; not RGB texture brightness. |
| 动态运动目标（产生多普勒频移） (Dynamic target, producing Doppler shift) | `isDynamic` | Boolean | Enabling sets motionPattern to `ping_pong`; disabling sets `static`. The switch does not assign nonzero velocity to a zero-velocity object. |
| 运动模式 (Motion mode) | `motionPattern` | Constant-velocity straight line / ping-pong patrol / circular orbit / Bézier curve | Determines how base position, velocity, patrolRange and waypoints produce object state. |
| v_x/v_y/v_z (m/s) | `velocity.x/y/z` | m/s; no UI bounds; 0.5 | Velocity is configured in world axes; motion modes use its direction or magnitude differently. |
| 复制对象 (Duplicate object) | — | — | Creates a new ID, appends “副本” (copy) to the name and offsets position by +5 m X and +4 m Y; the copy can then be edited independently. |
| 删除对象 (Delete object) | — | — | Removes the object from the custom-object collection. |

The four dynamic rules have distinct meanings. Constant-velocity straight-line motion wraps using modulo after reaching `patrolRange` (default 220 m when the effective value is insufficient), rather than continuing indefinitely in one direction. Ping-pong patrol uses sinusoidal displacement, so velocity falls to zero at reversal points; the input speed magnitude is the motion-speed amplitude, not a constant speed throughout the trajectory. Circular orbit uses `patrolRange` as the radius and a horizontal speed magnitude of at least 1 m/s. Bézier mode requires at least 3 waypoints and falls back to straight-line motion when control points are missing. The Inspector provides no waypoint or patrolRange input, so selecting Bézier alone cannot define a manually drawn curve.

GUI updates write back to the custom-object collection. Objects in a procedurally streamed static world are not general editable, saveable objects even when selectable. To modify that geometry, create/import a custom object or adjust scene-generation parameters.

## 4. Same-frame view inspection and screenshots

Pause before comparing display modes. In Alt+K, 仅三维场景 (3D scene only), 多普勒点云 (Doppler points) and 俯视累积地图 (Top-down accumulated map) change only layers and camera; they do not trigger a new scan.

| Viewport control | Function | Interpretation |
|---|---|---|
| PBR / X-Ray / Wire / Off | Solid, translucent, wireframe or hidden environment | Hiding the rendered mesh does not remove its geometry; scanning still uses the scene |
| Doppler / 高度 Z (Height Z) / 距离 R (Range R) / 强度 I (Intensity I) / 时间 Δt (Time Δt) / 残差 (Residual) | Select the quantity represented by point colors | Only Doppler colors represent signed radial velocity; residuals depend on the current algorithm result |
| 点云 / 地图 / 射线 / 多普勒 (Points / Map / Rays / Doppler) | Show the corresponding layers | The map is accumulated output; the single-frame point cloud contains current observations |
| Phys | Collider-debug wireframe | Inspects physics proxies and visible structures; does not perform another measurement |
| 3-View | Main 3D view with auxiliary point-cloud/map panes | Auxiliary views use the current frame and current accumulated results |
| 测距 / Dist (Distance measurement) | Select A and B on pickable geometry or the current scan to show 3D distance and components | Interactive geometry picking, not a precision statistical tool for exported point clouds |
| PNG | Download the current WebGL canvas | Excludes DOM toolbars, speed HUD, color scale and other panels |

Exit driving before measuring distance; ordinary object picking and distance clicks do not execute while driving. After two points are selected, another click starts a new pair. Disabling distance measurement clears the selection. Camera dragging should not be treated as point selection.

To retain speed, time and the color legend as evidence of platform motion, use a browser/system full-page screenshot. The current PNG button renders and exports only the WebGL canvas; resolution follows its actual size and pixel ratio. There is no separate arbitrary-resolution export setting.

Browsers without WebGL 2 enter software rendering fallback. Existing poses and scans can still be displayed, but tool layout and available interactions differ; WebGL-specific distance/PNG buttons are not guaranteed. The software view provides zoom, carrier following, top-down/perspective switching for some scenes, and a point-cloud visibility toggle.

## 5. Simulation, history inspection and motion replay

### 5.1 Research timeline

The bottom 运行/暂停 (Run/Pause) controls and their top equivalents control simulation scheduling. 单步 (Step) advances one frame. 重置 (Reset) recreates the sequence and solvers. Dragging the frame slider pauses execution and selects an existing in-memory frame for inspection of its scan, pose and frame result.

**Selecting an earlier frame does not roll simulation state back to that frame.** Run or Step continues generating later frames from the current computational state; it does not rerun the physics solver at the historical frame. The full trajectory, accumulated map and bottom plots are not fully rolled back with the slider either. To evaluate again from the start, reset or restart sequence replay from the dataset entry point.

Workbench history during physical driving retains only approximately the most recent 361 frames; formal recording uses a separate sequence-collection path. The bottom timeline is not a long-term recording database. The console displays the latest 60 log entries; the count on its button may exceed the visible row count.

| Control/display | Current meaning |
|---|---|
| 0.25× / 0.5× / 1× / 2× / 4× / 8× | Changes the requested scheduling interval; does not change simulation time defined by the scan rate or the sensor's physical velocity |
| Frame number `F i/N` | Index into the current in-memory history; after driving history rolls over, it does not establish that the full sequence starts at zero |
| ATE plot | Displays the sequence only when every participating frame has a usable reference; otherwise N/A |
| Doppler residual, minimum eigenvalue, solver time | Plots already computed frames; selecting a frame with the slider does not recompute these plots |

The displayed playback multiplier is a target; actual wall-clock speed is limited by per-frame computation and rendering. Scheduling does not accumulate expired ticks for a burst of catch-up scans. The minimum request interval and software-fallback yield time also limit the achievable multiplier.

### 5.2 Three distinct replay operations

| Type | Entry point | Data source | New scan/physics computation |
|---|---|---|---|
| Workbench history inspection | Drag the bottom frame slider | Historical frames retained in memory during this run | Selects an old frame only; does not roll back state |
| Dataset observation replay | Start Mode A from Dataset Center | Complete imported/recorded sequence | Advances algorithms using existing observations; see the datasets chapter |
| Dedicated motion replay | `Replay captured motion` on the `capture=motion` page | Physical frames just captured on that page | Replays captured poses and point clouds without interpolated poses or a new physics run |

## 6. Live dual-sensor pane

Select 双雷达 / Dual in the driving interface or the dual-column icon at the top of the research workbench. A uses the current main sensor; select B from the pane's dropdown. B performs its second actual scan only after physical driving runs for at least one frame. After changing B's preset while paused, Step or Run is required to obtain the new B point cloud.

| B dropdown label | Current preset ID | Actual preset type |
|---|---|---|
| ToF 32线（无多普勒） (32-channel ToF, no Doppler) | `mech_360_32` | ToF |
| 双棱镜非重复扫描（Risley） (Nonrepeating dual-prism scan, Risley) | `livox_avia_style` | ToF |
| 固态 4D FMCW 雷达 (Solid-state 4D FMCW LiDAR) | `solid_state_fmcw` | FMCW, MEMS Lissajous |
| 128线高密机械旋转 (128-channel high-density mechanical spinning) | `mech_360_128` | ToF |
| 远距 MEMS FMCW (Long-range MEMS FMCW) | `aeva_fmcw_style` | FMCW; the current preset implements bidirectional raster, so the menu's MEMS designation is inaccurate |

The current B-menu value encoding for the Risley and 128-channel options is inconsistent with their actual ToF modality and may cause unstable selection-box display. Use the panel's ToF/FMCW indicator and exported configuration as the authoritative type; do not infer a Doppler channel from the name.

The pane is a top-down projection in LiDAR coordinates: forward X points upward and left Y points toward the left of the screen. Range rings are marked at 20, 45 and 75 m, with a displayed scale of approximately 85 m. Points outside the canvas are not drawn, but `PTS/F` still reports the length of the complete scan array.

| Pane statistic | Field meaning |
|---|---|
| PTS/F | Current actual point-array length, not the number of planned emitted rays |
| RATE | Nominal `通道数 × 每通道采样数 × 扫描率` (channels × samples per channel × scan rate); neither measured successful-return throughput nor a CPU performance result |
| DOPPLER | A coarse quantity for visual comparison; ToF displays N/A or NONE. Use exported points for formal velocity statistics |

**The pane uses a different color map from the main viewport.** Its FMCW gradient maps approximately ±12 m/s, while ToF uses cyan/green colors varying with range. The main viewport and dedicated same-frame capture page use a fixed signed ±6 m/s scale and neutral gray for ToF. ToF colors in the dual-sensor pane must not be interpreted as Doppler velocity.

This comparison shares the current physical-frame state but performs two independent scans with different patterns, sample counts and noise draws. B updates only in the physical-driving branch; ordinary analytic synthetic execution, imported-data replay or history-slider changes do not guarantee an update. It also does not automatically save a complete B time-series archive. Use experiments with locked observations for algorithm comparisons; use the next section for five scan types at a fixed common frame.

## 8. Performance information, resource provenance and help

### 8.1 Performance-panel field definitions

Select FPS/PERF at the top right of the driving interface to expand 实时性能与真实资产状态 (Live performance and actual asset status).

| Item | Current display source | Does not establish |
|---|---|---|
| RENDER FPS | Frame-refresh statistics measured by the renderer | The number of LiDAR scans completed successfully per second |
| PHYSICS (CCD) 120 Hz | Nominal frequency of the physics solver's fixed timestep | That 120 updates/s are being achieved in wall-clock time |
| LIDAR SCAN, SLAM SOLVER | Configured scan rate and most recent computation duration | Long-duration benchmark results or guaranteed sustained throughput |
| Worker / BVH | Analysis-worker status and mesh-cache count | That all ray computation runs on a GPU or in a Worker |
| WEBGPU COMPUTE Ready (Reserved) | Browser-capability detection and reserved status | That WebGPU LiDAR computation is enabled |
| HDRI / PBR Maps / glTF Models Loaded | Counts of corresponding assets loaded by the resource manager | The total scene-asset count, a license inventory or complete provenance verification |
| JS Heap | JS heap usage when supported by the browser | Total GPU memory or whole-computer memory use |

For a fixed comparison, record the scene, scan configuration, browser backend and computation duration. Lower display quality can change pixel ratio, shadows and other rendering settings without automatically reducing physical ray count. Reducing scan density changes the observations and must not be described only as a display-quality adjustment.

### 8.2 Resource-specific provenance and licensing

| Resource | Provenance and terms recorded in the repository | Scope of use |
|---|---|---|
| Bistro exterior | Amazon Lumberyard Bistro / ORCA, CC BY 4.0 | Retain attribution and derivative-change descriptions; this is a synthetic scene model, not real LiDAR scan data |
| Cloud Pass and Pine Creek planar routes | Tomislav Bacinger `f1-circuits`, MIT | Route coordinates are adapted; elevation, grade and terrain are synthetic and do not represent surveyed terrain of the original circuits |
| HDRI, road/wall textures and related assets | Listed Poly Haven resources, CC0 1.0 | Color, lighting and texture are not measured, calibrated LiDAR returns; the sky does not generate solid-surface echoes |
| P02, W01, C03, T04 and carriers | Project-authored geometry/model packs with accompanying descriptions; some use CC0 textures | Carrier collision uses proxy bodies; handheld and backpack carriers lack a complete human-body self-occlusion model |
| User-imported GLB/GLTF/OBJ | Determined by the model's original source | Importing a model does not change its third-party license to MIT or CC0 |

Consult the [resource provenance guide](https://github.com/Hsief/FMCW-simulator/blob/main/docs/RESOURCES.md), [itemized asset manifest](https://github.com/Hsief/FMCW-simulator/blob/main/assets/manifest.json), [Bistro attribution](https://github.com/Hsief/FMCW-simulator/blob/main/public/assets/bistro/ATTRIBUTION.md) and [mountain-route provenance](https://github.com/Hsief/FMCW-simulator/blob/main/public/assets/hills/NOTICE.txt). The loading page also provides scene-specific attribution links. License status follows the notices retained with each resource; the performance panel's “CC0 Assets Loaded” covers only the resource group counted by that field.

### 8.3 Documentation page and feature status

The 文档 (Docs) view in the top Research navigation contains quick links, a capability matrix and GitHub links. The **完整交互式教程 / Full interactive tutorial** link opens the current site's `tutorial/` and is available from that documentation view.

Read Implemented, Experimental and Planned statuses together with their adjacent descriptions. CARLA/Isaac backend options and connection status do not prove an external world is connected; a local algorithm-bridge health check likewise cannot verify an external simulator's data link. An OSM GeoJSON parser exists in source, but the editor has no file-import button for it. OpenDRIVE/DEM and online tiles also must not be described as completed UI workflows.

The upstream integration guide covers Open3D 0.19 DICP, the authors' Dynamic-ICP NDJSON worker and pinned FMCW-LIO offline ROS replay. Exact dependencies and actual validation status are recorded in [integrations/README.md](https://github.com/Hsief/FMCW-simulator/blob/main/integrations/README.md) and [validation.json](https://github.com/Hsief/FMCW-simulator/blob/main/integrations/validation.json). Outputs include estimated trajectories and accumulated maps; this does not establish newly added global loop-closing SLAM.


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
