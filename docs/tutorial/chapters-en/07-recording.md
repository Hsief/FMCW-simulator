# Recording, Saving, and Recovery


<figure class="screenshot"><button type="button" aria-label="Enlarge: Save menu after recording stops, with 17 frames and 30,675 points. Complete-sequence, single-frame, map, trajectory, and project-snapshot exports are separate."><img src="images/save-recording.jpg" alt="Save menu after recording stops, with 17 frames and 30,675 points. Complete-sequence, single-frame, map, trajectory, and project-snapshot exports are separate." loading="lazy" width="1363" height="936"></button><figcaption>Save menu after recording: 17 frames and 30,675 points. Complete-sequence, single-frame, map, trajectory, and project-snapshot exports are separate.</figcaption></figure>
## 5. Recording, Saving, Recovery, and Project Sharing

### 5.1 Complete Recording Lifecycle

The recommended sequence is **Record → drive/cruise → stop and archive → inspect local save status → download the complete sequence → verify recovery**.

Once recording starts, the application maintains a separate complete recording buffer rather than retaining only the viewport's short history. Every 16 frames, it atomically writes a batch of point clouds, IMU data, and the committed frame count in the catalog to IndexedDB. A normal stop saves the remaining frames and calculates a SHA-256 content manifest. If the page is closed or refreshed during recording, committed batches can be recovered; the tail still held only in memory cannot be recovered from storage. If automatic saving fails, the data may remain in the current page's memory, and the application requests that recording be stopped and a backup downloaded.

During recording, scene/carrier changes, carrier reset, teleportation, algorithm switching, and some configuration operations are restricted. Stop recording and wait for saving to finish before changing those conditions. Switching between Play and Research first ends the current recording. An increasing recording count indicates captured scan frames; clicking **Run** alone does not create a complete recording.

### 5.2 Files Available in the Save Menu

| Button | Saved content | Intended use |
|---|---|---|
| **Save complete 4D sequence dataset (.fmcw4d.json · N frames)** | Complete sequence, point fields, IMU, available references and original estimates, nominal calibration, recording configuration, and integrity metadata | Preferred format for backup, replay, and upstream algorithm input |
| **Current point cloud .PCD (当前点云 .PCD)** | One current scan frame | Inspection in point-cloud tools; not an entire sequence |
| **Current point cloud .CSV (当前点云 .CSV)** | Readable observation columns for the current frame | Spreadsheet inspection and script processing |
| **Accumulated map .PCD (累积建图 .PCD)** | Accumulated map from the current browser built-in algorithm | Inspection of that built-in estimated map; not the external upstream PLY |
| **GT/SLAM trajectories .TUM (轨迹 GT/SLAM .TUM)** | Separate trajectories for frames with references and frames with existing estimates | Timestamped trajectory analysis; the browser may request permission for multiple downloads |
| **IMU inertial data .CSV (IMU 惯导 .CSV)** | IMU sequence from the selected recording | IMU analysis or association |
| **Project snapshot .JSON (工程快照 .JSON)** | `.fmcwproj.json` configuration snapshot | Recreate experimental configuration; does not include the recorded observation sequence |
| **Open Research Dataset Center to manage recorded data** | Navigates to Dataset Center | Recovery, import, download, and replay |

The Save menu prioritizes a complete snapshot of the active recording or the most recently completed recording. If there is no complete recording, it can export the retained execution history. Verify that the “exportable frames” count matches the intended backup duration. The standard single-frame, IMU, and GT/estimate buttons in Research **Bridge & Export (桥接导出)** use the workbench's current `recordedFrames`. Use Dataset Center's **Download complete sequence (下载完整序列)** when complete sequence length is required.

### 5.3 Browser Storage and Recovery

1. Open **Research → Datasets (科研 → 数据集)** and locate **Saved in this browser (此浏览器已保存)**.
2. Inspect the status: **Fully saved (完整保存)** or **Unfinished recording: committed portion recoverable (未结束录制：已落盘部分可恢复)**. Entries for ongoing recordings display only committed frames.
3. Click **Open / Recover (打开 / 恢复)** to load point clouds and verify storage hashes. Startup reads the catalog only; it does not automatically load every large dataset into memory.
4. Select an entry in **Loaded datasets (已加载数据集)**. Check whether its status is **Saved in this browser (已保存到此浏览器)** or **In-memory version · save or download (内存版本 · 请保存或下载)**.
5. For the current entry, select **Save to this browser (保存到此浏览器)** or **Download complete sequence (N frames) (下载完整序列)**. Use **Delete local record / Delete dataset (删除本地记录 / 删除数据集)** when removal is required. Deletion removes the catalog entry and corresponding stored frames; files already downloaded to disk are unaffected.

Browser-local data is isolated by website origin and browser profile. `localhost:3000` and `127.0.0.1:3000` are different origins; changing the port, browser, or profile also prevents direct access to the previous records. Clearing site data, private browsing, or browser storage reclamation can remove records. **Request persistent storage (申请长期保留)** requests a more durable quota policy from the browser, and the interface reports the actual approval result. It is not a disk backup. The quota indicator covers all storage for the website, not the host's remaining disk capacity.

### 5.4 Project Snapshots and Share Links

In **Share (分享)**, select **Copy reproducible share link (#share=...) (复制可复现分享链接)**. The link stores scene, seed, time of day, weather, carrier, trajectory type, target speed, algorithm ID, selected LiDAR scan fields, and blind-driving state. It does not contain recorded point clouds, IMU, every advanced noise parameter, or imported external resources. Use **Export project JSON (导出工程 JSON)** for complete configuration and `.fmcw4d.json` for observations.

`.fmcwproj.json` v2.1 contains experiment mode, scene and dimensions, environment, custom objects, carrier/LiDAR/IMU configuration, secondary LiDAR, algorithm ID, and parameters. Restoring it rebuilds the scene and resets simulation rather than resuming the frame active when it was saved. **Import project JSON / Restore project snapshot (导入工程 JSON / 恢复项目快照)** are the correct project-file entry points. Dataset Center does not accept a project file as an observation sequence.

## 1. Selecting the Appropriate Save Format

**Share links, project snapshots, observation sequences, and screenshots preserve different content.** Save a complete observation sequence to reproduce algorithm inputs. Save a separate project snapshot to continue editing scene configuration.

| Objective | Entry point and output | Main content retained | Content not retained |
|---|---|---|---|
| Allow another user to open the same basic scene and LiDAR configuration | Top **Share** control; driving interface **Share → Copy reproducible share link** | Scene, seed, carrier type, trajectory mode, target speed, selected primary-LiDAR scan parameters, lighting, weather, algorithm ID, and scene-hidden state | Current vehicle pose, traveled trajectory, observation frames, edited objects, complete noise/calibration parameters, IMU, custom scan tables, current camera, and all layers |
| Save a project for further editing | **Save project snapshot** or **Export project JSON**; `.fmcwproj.json` | Project configuration, primary/secondary LiDAR, IMU, carrier/trajectory configuration, custom-object fields, algorithm/parameters, environment, world dimensions, and seed | Recorded observations, solver internal state, complete texture resource bundles, current physical state, and bridge token |
| Rerun an algorithm on exactly the same observations | **Record / Record sequence → Stop**, then download the complete `.fmcw4d.json` | Per-frame observations, timing, calibration, and explicitly separated reference fields in the archive | A project file cannot substitute for the sequence or recover these observations |
| Preserve the appearance of a particular instant | Viewport **PNG** or a full-page browser screenshot | The visible image at that instant | Raw points, per-point times, actual velocity arrays, and executable algorithm input |
| Preserve five scans and motion evidence from the dedicated motion-capture page | **Export motion + points** → `FMCW-Sim-motion-fN.json` | Motion frames, five scans at the same frame, configurations, object states, point-level references, and numerical statistics | This is not Dataset Center's standard `.fmcw4d.json` format; changing its extension does not make it valid sequence-import input |

### 1.1 Saving and Restoring a Project

1. If recording is active, stop it and export the complete sequence first.
2. In Research, open **Simulation (仿真工作台)**, select **World & Scene (世界与场景)** in the left panel, and scroll to **Save project snapshot (保存项目快照)**. The driving interface also provides **Share → Export project JSON (分享 → 导出工程 JSON)** and **Save → Project snapshot .JSON (保存 → 工程快照 .JSON)**.
3. The browser initiates the download of `fmcw_studio_场景_seed种子.fmcwproj.json`, where the filename includes the scene and seed.
4. To restore, select the file using **World & Scene → Restore project snapshot (世界与场景 → 恢复项目快照)** or the driving interface's **Share → Import project JSON (分享 → 导入工程 JSON)**.
5. Inspect the scene, primary LiDAR, carrier, and object tree before starting another run. Restoration recreates simulation and trajectory state; it does not continue from the last frame of the old recording.

The current snapshot schema is `2.1`. Although it records `appMode`, the restore handler does not use that value to switch between Play and Research. Check the active interface after restoration. Sidebar sizes, whether the dual-LiDAR window is open, camera, layers, and bridge connection state are also outside complete restoration coverage.

**Retain original external-model files separately.** Snapshots include custom-object and mesh fields, but the current JSON parser does not reconstruct `Float32Array`/`Uint32Array` mesh buffers or bundle GLB/GLTF material and texture caches. Complete geometry and appearance cannot be guaranteed when restoring imported models, bridge assets, or tunnel assets across sessions. Retain the originals, reimport them in the new session, and inspect them before recording.

### 1.2 Share-Link Coverage

A share link carries JSON-encoded configuration in `#share=...`. It does not upload a complete project or point cloud as a cloud project. The recipient still needs access to the same web application version and scene assets referenced by the link.

The primary-LiDAR fields actually preserved are preset ID, FMCW/ToF modality, scan mechanism and pattern, scan rate, channel count, samples per channel, horizontal field of view, upper/lower vertical fields of view, and maximum range. Complete noise parameters, extrinsics, the per-point timing switch, and custom CSV scan tables are excluded. Identical share links therefore do not establish point-for-point identical observation archives.

Check whether the browser permits copying after selecting the command. If no usable clipboard content is available, copy the updated `#share` address from the address bar. The share URL uses the current website domain and path and excludes query parameters such as language and `capture=motion`. Share the complete entry URL directly when those special parameters are required.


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

## Recording acceptance checklist

| Stage | Check | If the check fails |
|---|---|---|
| Before recording | Scene, carrier, sensor modality and objective; verify pause and resume | For comparisons, save the sensor configuration and start a separate recording per condition. |
| During recording | Frame counter and simulation time advance; when testing motion, pose and speed change | Resume the simulation and verify again. Display colour alone does not prove carrier motion. |
| After stopping | Wait for the save status, then check the full-sequence count | Confirm the file exists in the browser's downloads. A single-frame PCD/CSV, map, or project snapshot is not an equivalent input. |
| Reopening | Import the archive in Datasets and verify counts, timestamp order, Doppler, IMU and reference status | If a reference is missing, report it as unavailable. Do not substitute zeros or the estimated trajectory. |

Retain the original recording and configuration until these checks pass. Transfer the complete archive, not only screenshots, when moving the experiment to another computer.
