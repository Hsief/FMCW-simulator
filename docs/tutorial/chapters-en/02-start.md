# Getting Started: Driving and Play Mode

## 2. Initial Operation: Motion and Visible Doppler

### 2.1 A Five-Minute Recording Procedure

1. Open the workbench and wait for the Bistro model to load. The loading-failure page provides **Reload (重新加载)** and **Open lightweight city scene (打开轻量城市场景)**; the latter switches to `large_city`.
2. Verify that the lower-left button reads **Pause (暂停)**, which indicates that the simulation is running. If it reads **Run (运行)**, click it once. A running simulation does not imply vehicle motion: without cruise control, keyboard input, or gamepad input, the vehicle may remain stationary.
3. Click an empty area of the viewport to move focus away from input fields. Briefly press `W` and observe the speed increasing from zero. Steer with `A/D`, then release the keys and brake with `Space`. Confirm a change in position and speed before interpreting velocity colors.
4. Click **Point cloud (点云)** at the lower left to display measured points. Bistro Play mode initially emphasizes the 3D scene, so the point-cloud layer may be disabled. **Blind driving (盲驾)** hides the scene mesh and enables the Doppler point cloud; click it again to restore the 3D scene.
5. Click **Record (采集)** at the top, drive for several seconds, then click **Stop (frame count) (停止)**. Stopping recording pauses the simulation and saves the complete sequence.
6. Click **Save (保存)** and select **Save complete 4D sequence dataset (.fmcw4d.json · N frames)**. Verify completion in the browser's download list, in addition to the notification displayed by the application.
7. Select **Open Research Dataset Center to manage recorded data (打开科研数据集中心管理已录数据)**. Inspect the frame count, point count, Doppler/IMU fields, and local save status. **Start Mode A: observation sequence replay (启动模式 A：观测序列回放)** replays the original observations.

This procedure records sensor observations and simulation reference states from the current motion. Velocity colors are derived from each point's signed radial velocity. The platform speed gauge and point Doppler represent different quantities. A stationary background can produce nonzero radial velocity for a moving platform, while points with motion transverse to the line of sight may have values near zero.

### 2.2 Keyboard and Gamepad Controls

| Input | Implemented action | Conditions and details |
|---|---|---|
| `W` / `↑` | Throttle and forward-motion input | Requires physical driving to be enabled and the simulation to be running |
| `S` / `↓` | Brake or reverse | Brakes when current forward speed exceeds 0.6 m/s; supplies reverse input when it is at or below 0.6 m/s |
| `A` / `←` | Left steering input | Cancels the opposing input when pressed together with `D` |
| `D` / `→` | Right steering input | The UAV controller converts steering into attitude/yaw control; this is not a separate roll shortcut |
| `Space` | Handbrake/brake input | Suppresses browser page scrolling while driving |
| `E` | Ascend input | Primarily for the UAV |
| `Q` | Descend input | Primarily for the UAV |
| `C` | Cycle cameras | Third person → first person → LiDAR view → top-down → overview, then back to third person |
| `R` | Reset the carrier to the scene's default spawn | Clears collision count and stops route cruising; disabled during recording. It does not return to the most recently selected teleport location |
| `Esc` | Exit driving within Research mode | Also pauses simulation; in Play mode this key does not exit the application |
| `Alt+K` | Open/close **Quick actions (快速操作)** | Opening pauses automatically; click **Run (运行)** after closing to continue |
| `Shift` | No separate acceleration function | The current driving input handler does not read Shift; the boost described by older documentation is not implemented |

Driving shortcuts are suppressed while focus is in an input, text area, select control, editable text, or an open dialog. Holding Alt/Ctrl/Meta also prevents the keys from becoming driving inputs. Losing window focus or hiding the tab clears key states to prevent a stale throttle input when returning.

The HTML5 gamepad interface uses the first available device: the left stick's horizontal axis steers, RT supplies throttle, LT supplies braking/reverse, A or B applies the handbrake, and the right stick's vertical axis controls ascent/descent. The horizontal dead zone is 0.12, the trigger threshold is 0.08, and the right-stick vertical threshold is 0.15. Browsers generally require a physical gamepad button press before exposing the device. Keyboard and gamepad inputs are combined. Current manual input temporarily overrides cruise control; cruise can resume when input is released. This does not have the same effect as **Stop cruise**.

### 2.3 Top and Bottom Controls

| Button/area | Operation and result |
|---|---|
| **Play / Research (体验 / 科研)** | Play provides full-screen driving; Research provides the workbench, sensors, datasets, algorithms, and export. Switching modes during recording first ends and saves the recording |
| Scene selector | Groups scenes as mountain 3D loops, XL large scenes, compact scenes, and open worlds. Selecting a scene rebuilds it, clears the current route/challenge, and resets execution state |
| **Carrier model (载体模型)** | Select the survey vehicle, hexacopter, mobile robot, handheld scanner, quadruped, survey backpack, or custom quadruped chassis |
| Camera selector/shortcut bar | **First person, third person, LiDAR view, free view, top-down**; the selector also offers **Overview**. The `C` cycle excludes `free_fly`, which must be selected from the menu |
| **Blind driving (盲驾)** | Toggles scene visibility, enables live points, and uses Doppler colors. Point size becomes 0.42 on entry and 0.28 on exit |
| **Dual LiDAR (双雷达)** | Opens/closes the two-LiDAR comparison window; parameters are documented in the sensor chapter |
| **Plan route / Route (N) / Cruise (i/N) (设路线 / 路线 / 巡航)** | Opens route planning; the label changes with waypoint count and cruise state |
| **Challenges (挑战)** | Opens six challenges; select **Start challenge (开始挑战)** to begin one |
| **Record / Stop (N) (采集 / 停止)** | Starts complete recording or stops and archives it; temporarily disabled while saving |
| **Save (保存)** | Opens the save menu for complete sequences, individual frames, maps, trajectories, IMU, and project snapshots |
| **Day / Dusk / Night (白天 / 黄昏 / 夜间)** | Cycles the time of day, primarily affecting visual lighting |
| **Share (分享)** | Copies a configuration share link or imports/exports project JSON |
| **FPS / PERF** | Displays measured render rate, physics/scan/SLAM times, BVH status, loaded assets, and JS heap usage where available |
| **EN / 中文** | Switches interface language |
| Bottom **Run / Pause (运行 / 暂停)** | Starts or stops time advancement; does not automatically alter retained point clouds |
| Bottom **Reset (重置)** | Performs the carrier reset corresponding to `R` |
| Bottom **Points / Mapping / Rays / Doppler / Colliders (点云 / 建图 / 射线 / 多普勒 / 碰撞体)** | Toggles live points, the accumulated map, scan rays, Doppler vectors, and the physics collision-debug layer |

The speed card shows the magnitude of 3D velocity in km/h and m/s, optical-center height Z, and current return count. The 24-bin `DOPPLER SPECTRUM` is a histogram over ±18 m/s. It differs from the point-cloud legend's fixed ±6 m/s color range; these are separate display ranges. `WEBGPU Ready (Reserved)` indicates reserved capability and does not mean that scanning is currently computed on the GPU.


<figure class="screenshot"><button type="button" aria-label="Enlarge: English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification."><img src="images/en-driving-recording.jpg" alt="English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification." loading="lazy" width="1363" height="936"></button><figcaption>English Play mode during a live recording. The Stop control shows the recording frame count; the speed readout and radial-velocity legend support motion verification.</figcaption></figure>
## 3. Automatic Cruising, Mountain Routes, and Challenges

### 3.1 Custom Routes: Waypoints, Speed, and Cruise

1. In Play mode, click **Plan route (设路线)**.
2. Add waypoints by clicking the 2D map, or select **Pick in 3D (在 3D 画面点选)** and click the ground in the 3D scene. During 3D selection, the top bar shows the point count and provides **Undo (撤销)** and **Finish picking (完成点选)**.
3. **Undo** removes the last waypoint. **Clear (清空)** removes all waypoints and stops cruise control. The map displays passed waypoints, the current target, route length, and standby/arrival status.
4. Preset routes are also available. Mountain scenes provide **Undulating mountain loop (山路起伏环线)**. XL scenes provide **Long straight route (长距离直行)** and, where applicable, **Northern outer loop (北侧大环线)**. Compact scenes provide **Main aisle straight route (主通道直行)**. Other scene types provide **Straight cruise (240m) (直线巡航)**, **Lane-change detour (变道绕行)**, **Block loop (街区闭环)**, **Avenue polyline cruise (大道折线巡航)**, or **S-curve test (S型曲线测试)**.
5. Set **Target speed (目标速度)** and choose whether to enable **Closed-loop cruise (闭环循环巡航)**. At least one waypoint is required before **Start physical route driving (Rapier3D) (开始沿路线物理自动驾驶)** becomes available.
6. Cruise control uses actual throttle, braking, and steering forces. Select an unobstructed route; a drawn straight segment does not guarantee road planning or obstacle avoidance. Data can be recorded during the run. WASD temporarily takes control, while **Stop cruise (停止巡航)** disables cruising. A non-looping route automatically stops at its endpoint.

| Route parameter/button | Default and range | Meaning |
|---|---|---|
| Target speed | Uses scene/carrier speed when the scene loads; Bistro starts at 3 m/s | Slider minimum 0.5 m/s; maximum 24 m/s for the vehicle/UAV and the carrier's default speed for other carriers; step 0.1 |
| Closed-loop cruise | Initially off; enabled when loading a loop template | Returns from the last waypoint to the first |
| **Full map / Follow (全场 / 跟随)** | XL/mountain scenes initially use full map | Full map supports long-route selection; follow supports fine adjustment. Points can snap near blue traversable route lines |
| UAV waypoint altitude | Initially 14 m in ordinary scenes; indoor/mountain scenes use clearance-specific values | Ordinary scenes: 6–40 m, step 2. Covered/mountain scenes: minimum 0.8 m, step 0.1. Garage maximum: 2.2 m; other covered scenes: maximum 5 m |
| Ground clearance for selected points | Used by the UAV in mountain scenes | Adds clearance to the selected ground's actual height rather than assigning every mountain waypoint the same world Z |

Click the elevation profile in a mountain scene to move to the corresponding slope segment. This resets the trajectory and time so that instantaneous relocation is not treated as odometry or IMU excitation. Teleportation is disabled while recording. The URLs `?scene=alpine_pass&cruise=1` and `?scene=ridge_loop&cruise=1` start the respective preset mountain cruise.

### 3.2 Completion Criteria for the Six Challenges

**Challenges → Start challenge (挑战 → 开始挑战)** configures the designated scene, carrier, spawn, and layers. The active banner displays progress, distance, covered cells, collisions, time, and ATE when reference data is available. Use **Restart / Retry (重开 / 再试一次)** to restart or `×` to exit.

| Challenge | Scene / carrier | Actual objective and time limit |
|---|---|---|
| Point-cloud-only blind driving | `large_city` / vehicle | Travel a cumulative 150 m within 120 s with no more than 3 collisions; the environment mesh is initially hidden |
| SLAM loop localization challenge | `large_city` / vehicle | Within 180 s, visit checkpoints `(115,-4)`, `(115,115)`, and `(0,115)` in order, each within 22 m, then return within 20 m of the start |
| Degenerate tunnel traversal | `tunnel` / vehicle | Advance 240 m in the start location's +X direction within 120 s with no more than 5 collisions. The criterion is forward progress, not accumulated back-and-forth distance |
| UAV airspace exploration | `large_city` / UAV | Scan 30 distinct 20×20 m XY cells within 150 s; initial altitude 22 m |
| Timed environment mapping challenge | `large_city` / vehicle | 90 s, with a target of 45 distinct 12×12 m XY cells. The current code also ends with completed status at timeout if at least one cell has been scanned; use the progress value to determine whether 45 cells were reached |
| Multi-sensor configuration comparison challenge | `large_city` / vehicle | Travel a cumulative 100 m within 150 s; switch among `mech_360_32`, `solid_state_fmcw`, and `livox_avia_style` and retain actual point-count/coverage/collision/ATE records |

Coverage is the number of discrete XY cells observed, computed by sampling returns. It is not a percentage of complete surface area or visible 3D volume. Collision count measures significant physical contact events rather than unique accidents; sustained contact with a wall can generate multiple events. The challenge term “loop” describes the driving route and does not imply that the selected algorithm performs loop-closure detection or global optimization. Changing the challenge sensor restarts that sensor's measurement stage. This feature does not replace a batch ablation with strictly fixed inputs.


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
