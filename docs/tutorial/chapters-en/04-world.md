# Scenes and Carriers

## 4. Scenes, Carriers, Environment, and World Editing

### 4.1 The 21 Scene Presets

Default dimensions describe scene bounds or procedural generation extents in meters. They do not imply uniform obstacle density throughout the area. A mountain scene's bounding dimensions differ from its total route length: approximately 6.97 km for Cloud Pass and 4.36 km for Pine Creek are route lengths. Compact mesh scenes and XL/mountain scenes have model-defined dimensions and cannot be stretched arbitrarily from the left panel.

| Scene name | ID | Default width × length (m) | Default cruise (m/s) | Purpose / characteristics |
|---|---|---:|---:|---|
| Bistro · Detailed Street | `bistro_exterior` | 112 × 118 | 3 | Textured 3D street scene; laser scanning and collision use the scene triangle mesh |
| Cloud Pass · Alpine Hairpins | `alpine_pass` | 5412 × 4098 | 11 | Climb canyon hairpins, pass through a rockfall shelter, and return to the valley along the ridge. Adapted from the Spa layout with synthetic elevation |
| Pine Creek · Rolling Bends | `ridge_loop` | 3114 × 3344 | 10 | Traverse woodland and rolling hills, with successive reverse bends connecting crests and valleys. Adapted from the Hungarian layout with synthetic elevation |
| P02 · Underground Garage | `garage_p02` | 48.4 × 18 | 2 | Follow an underground aisle through two rows of columns, scanning parked vehicles, suspended signs, and ceiling pipes |
| W01 · Logistics Warehouse | `warehouse_w01` | 48 × 26 | 2 | Scan multilevel racks, pallets, boxes, and forklifts along the main aisle; observe changing occlusion at cross aisles |
| C03 · Container Yard | `freight_c03` | 58 × 36 | 2 | Traverse an open container yard and scan corrugated container walls, door locks, and gantry cranes |
| T04 · Gallery and Overhead-Line Test Site | `gallery_t04` | 160 × 44 | 2 | Travel from a loading area through overhead lines and a tunnel; compare returns from repeated supports, straight galleries, and asymmetric landmarks |
| XL · Urban Road Network, 2 km | `urban_xl` | 2000 × 1000 | 10 | East–west arterial road with eleven north–south intersections; return along the northern loop or traverse southern blocks |
| XL · Underground Garage, 600 m | `garage_xl` | 600 × 260 | 4 | Long underground aisles, five cross passages, and a repeated column grid for extended indoor localization |
| XL · Logistics Center, 600 m | `warehouse_xl` | 600 × 260 | 4 | Traverse warehouse zones and use connecting passages to enter the northern or southern corridor |
| XL · Container Port, 2 km | `port_xl` | 2000 × 800 | 9 | Nine cross passages connect five freight roads, leading past yards and cranes toward the quay |
| XL · Long Tunnel, 4 km | `tunnel_xl` | 4000 × 120 | 14 | Traverse three tunnel sections and open maintenance yards; the uniform central sections support geometric-degeneracy experiments |
| Large City (5×5 km) | `large_city` | 5000 × 5000 | 10.5 | Complete urban road network, commercial/residential blocks, interchanges, streetlights, landscaped strips, and dynamic traffic |
| Mountain Roads (10×10 km) | `mountain_terrain` | 10000 × 10000 | 11 | Continuous rolling terrain, valley slopes, winding mountain roads, guardrails, rocks, and high-altitude trees |
| Highway (15 km) | `highway` | 15000 × 1200 | 22 | 10–30 km of continuous multilane road, guardrails, sign gantries, bridge sections, ramps, and fast traffic |
| Long-Distance Tunnel (3 km) | `tunnel` | 3000 × 400 | 12 | 1–10 km of continuous tunnel, straight/gently curved/graded sections, repeated lining structures, emergency bays, and oncoming vehicles |
| Industrial Park and Port (3×3 km) | `industrial_port` | 3000 × 3000 | 8.5 | Large factories, warehouses, overhead pipe galleries, stacked containers, gantry cranes, and port vehicles |
| Rolling Forest (2×2 km) | `forest` | 2000 × 2000 | 6.2 | Coniferous and broadleaf trees at varying densities, shrubs, rolling natural terrain, dirt tracks, and low-flying UAVs |
| Airport and Open Area (4×4 km) | `airport_open` | 4000 × 4000 | 14 | A 3 km runway, taxiways, aprons, hangars/terminal buildings, and regions with extremely sparse geometric features |
| Underground Garage and Indoor Corridors | `underground_indoor` | 400 × 400 | 4.8 | Multilevel structural column grids, connecting ramps, narrow corridor wings, room partitions, and looping routes |
| UAV 3D Airspace (3×3 km) | `uav_airspace` | 3000 × 3000 | 10 | High-rise buildings, rolling terrain, high-voltage towers and overhead transmission lines, with free 3D flight space |

Top shortcut buttons switch between paired scenes: Bistro↔urban_xl, T04↔tunnel_xl, P02↔garage_xl, W01↔warehouse_xl, and C03↔port_xl. Switching regenerates the scene and trajectory; these controls are disabled during recording or archiving. The Research driving HUD's **Teleport to spawn... (传送起点...)** lists locations for the current scene: Bistro entry/return street; west/east ends in compact scenes; additional middle/northern-return locations in XL scenes; and the central avenue, interchange entry ramp/underpass, parking-building entrance, hollow-tunnel entrance, and UAV takeoff point in the large city. A spawn that recommends a UAV may also change the carrier.

### 4.2 Six Equipment Models and a Custom Chassis

| Menu name | ID | Preset cruise speed, m/s | Nominal optical-center height for ground carriers, m | Mass, kg |
|---|---|---:|---:|---:|
| Survey vehicle | vehicle | 10.5 | 1.80 | 1650 |
| Hexacopter UAV | uav | 9.5 | Flight height depends on scene; 14 is the nominal value for general scenes | 4.5 |
| Mobile robot | mobile_robot | 2.8 | 0.95 | 65 |
| Handheld scanner | handheld | 1.4 | 1.45 | 70 |
| Quadruped robot | quadruped | 1.8 | 0.80 | 36 |
| Survey backpack | backpack | 1.4 | 1.72 | 78 |
| Custom · Quadruped chassis | custom | 1.8 | 0.80 | 36 |

These are model configurations, not real equipment performance specifications or enforced actual speeds. Scenes may further restrict the initial target speed; P02/W01/C03/T04 use 2 m/s. Handheld and backpack carriers use simplified motion proxies without a complete human skeleton. Quadruped leg animation does not imply individual foot-contact solving. The custom option reuses the quadruped model rather than supplying a seventh distinct 3D equipment asset.

Under **Research → Simulation → left panel “Carrier & Trajectory” (科研 → 仿真工作台 → 载体与轨迹)**, eight trajectory types are available: **automatic path planning, closed-loop driving, rotation in place, periodic stop-and-go, back-and-forth motion, keyboard manual driving, custom control-point trajectory, and imported TUM trajectory**. The Research trajectory controller and Play mode's Rapier throttle-based driving are separate execution paths. A configured target cruise speed does not establish that the carrier has reached that speed. For interactive driving, use the workbench driving control or return to Play mode.

| Carrier-page control | Default / range | Operational meaning |
|---|---|---|
| Target cruise speed | Scene default; 0–35 m/s, step 0.5 | Research trajectory parameter; does not override actual velocity after a physical collision |
| Enable 6-DOF pitch/roll/heave dynamics | Enabled by default in mountain, forest, and UAV airspace scenes; disabled elsewhere | Enables the corresponding attitude/heave components of Research trajectories |
| UAV physical collision response policy | `stop` | **Slow and hover when obstructed, elastic rebound, uncontrolled fall, or abort experiment on collision** |
| Lever arm X/Y/Z (m) | Carrier preset; input step 0.05 | Offset between the optical center and body reference point; contributes `ω×r` to optical-center velocity during rotation |
| Vibration amplitude (m) | 0; UI 0–0.1, step 0.002 | Mount vibration amplitude; the base configuration frequency is 18 Hz and is not separately editable on this page |
| Mount yaw error (°) | 0; step 0.2 | Mount yaw-error parameter |
| Import TUM trajectory as carrier ground-truth trajectory (.txt) | At least two valid pose rows | Sets `imported_trajectory` for simulated carrier motion; this is not the entry point for importing algorithm estimates |

The three TUM import routes have distinct purposes: the carrier page generates simulated motion, Dataset Center attaches a reference trajectory, and Bridge & Export imports external algorithm estimates. Selecting the wrong route changes the meaning of the experiment.

### 4.3 World Dimensions, Random Seed, and Backend Selection

Open **Research → Simulation → left panel “World & Scene” (科研 → 仿真工作台 → 世界与场景)**:

| Control | UI range / default | Result |
|---|---|---|
| 3D scene cards | 21 | Selects the same presets as the top scene menu |
| Width X / length Y (m) | 200–30000, step 200 | Procedural world dimensions; disabled for built-in mesh scenes |
| Terrain amplitude (m) | 0–180, step 2; mountain 42, forest 12, UAV airspace 18 | Applies only to scenes with procedural terrain enabled; disabled for mesh scenes |
| Random seed | 2026; integer of at least 1 | Controls reproducibility of generation and random observations; save it with the complete project |
| Save project snapshot / restore project snapshot | `.fmcwproj.json` | Saves or restores scene, sensor, carrier, object, and algorithm configuration |

`chunkSizeM` and density also exist in model configuration, but the current World page primarily displays chunk side length and has no independent density slider. HTML input limits constrain interactive entry; arbitrary values inserted by manually editing JSON are not thereby validated configurations.

The world uses local Three.js PBR rendering with Rapier3D physics. Build scenes with imported GLTF/GLB/OBJ assets or with surfels reconstructed from point clouds. The local NDJSON bridge replays observations through external algorithms; it does not supply scene geometry.

### 4.4 Scene Editing Entry Point

To add, import, select, or modify custom objects, follow the complete procedure in [Projects and Scene Editing](#ch-advanced).

### 4.5 Time of Day, Weather, and Render Quality

In Play mode, the top **Day/Dusk/Night (白天/黄昏/夜间)** control cycles lighting. The Research driving HUD directly provides **Day, Dusk, Night** and **Clear, Overcast, Rain, Fog (晴朗、阴天、雨天、大雾)** buttons. The default is `day/clear`. These `environment` states affect rendering, materials, and sky. The current sensor call does not read weather state, so selecting rain does not automatically inject physically validated rain/fog propagation errors. Configure and record sensor/perturbation parameters explicitly when controlled measurement errors are required.

The Research viewport offers **Low / Medium / High / Ultra (低画质 / 中画质 / 高画质 / 极致)**, with High as the default. These settings adjust display cost rather than physical LiDAR scan parameters. If performance is insufficient, first reduce render quality and visible layers; then reduce scan samples or use single-step execution according to the experimental objective. Render FPS is not the simulated scan rate. Mouse dragging changes the scene view, and camera modes change follow/orbit behavior; neither applies motion to the carrier.


### 4.6 Urban traffic corridor in the browser

In addition to the 21 base presets listed in Section 4.1, the web application offers **XL · Large sites → Urban traffic corridor** (`urbanTraffic`). This browser-only preset uses the 2 km × 1 km synthetic road network of `urban_xl`. It adds 76 vehicles in two-way traffic and 80 pedestrians on the sidewalks. These are scene totals, not the number visible in a scan. Actors follow prescribed paths and do not yield to the sensor vehicle.

1. In Play mode, select the corridor and an FMCW LiDAR. Choose **Rec** before an intersection, drive with **W/A/S/D**, and select **Stop** after several scans.
2. Select **Save → Save Full 4D Sequence** to download the `.fmcw4d.json` archive. Replay the same file when comparing algorithms.
3. Evaluate localization against `referencePose`. For perception, pair each `points[i]` with `truthLabels[i]` before filtering and use `objectId` to group visible returns by instance. Keep reference poses and labels out of algorithm inputs.

See [Urban traffic: recording and evaluation](https://github.com/Hsief/FMCW-simulator/blob/main/docs/URBAN_RESEARCH.md) for an archive check, motion controls, sensor comparisons and tracking evaluation.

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

### 4.7 Save and reuse a custom scene

The web application adds vehicles and pedestrians to a built-in scene. Each actor has an independent ID and timed trajectory. Opening a saved scene restores the simulation settings at time zero rather than resuming a previous session. The original preset remains unchanged.

1. Select **Large City (5×5 km)** in the top toolbar. Stop recording, open **My scenes**, and enter **Crossing 01**. Select **+ Vehicle** and name it **Car A**.
2. In **t, X, Y, Z, Yaw** order, enter **(0, 9, −4, 0, 0)** and **(3, 15, −4, 0, 0)**. Time is in seconds, position in metres and yaw in degrees. The car travels along world +X at 2 m/s for 3 s and then stops.
3. Select **+ Pedestrian**. Enter **(0, 18, −8, 0, 90)** and **(6, 18, 0, 0, 90)**. Switch between actors and drag the preview slider to inspect horizontal position and speed. **+ Keyframe** copies the previous pose one second later to insert a dwell. Edit the new row to define another segment.
4. Select **Save & apply**. Reload the page and select **My scenes → Open** next to **Crossing 01**. The preset, sensor settings and actor tracks are restored. Select **Rec** to collect a sequence. To edit a track, return to **My scenes** and select the actor. Enter a new scene name to save a copy. Replacing a scene of the same name requires confirmation. **Apply only** does not write to the library.
5. Select **Export project** to download a `.fmcwproj.json` file. On another device, use **My scenes → Import project**, inspect the tracks and select **Save & apply**. The local library is specific to the browser profile and site origin. Back up projects before clearing site data. A project does not contain recorded scans, external mesh assets or datasets. Save full recordings separately as `.fmcw4d.json`.

**Trajectory conventions.** Time refers to simulation start, not recording start. Each track has 2–256 keys, begins at 0 s and increases by at least 0.001 s between keys, up to 86400 s. Coordinates specify the centre of the actor base in the world frame. Z does not follow terrain automatically. Yaw is measured counterclockwise from +X and interpolated along the shortest arc. Position is piecewise linear. Velocity at a key is that of the following segment and is zero at and after the last key. Scripted actors do not avoid obstacles. Inspect the road height, walls and other actors in the 3D view.

**Recording check.** In a full recording, `metadata.recordingConfig.timedActors` lists the custom actor names, IDs, types and trajectories. Match these IDs to each frame's `groundTruthState.dynamicObjectsSnapshot` and per-point `truthLabels[i].objectId`. The example car has base coordinates (12, −4, 0) m at 1.5 s. If there is no frame at exactly this time, compute the reference position at the available frame timestamp. An actor can be present without returning a point. Exclude flagged outliers when counting returns.
