# Three first experiments

[Documentation](README.en.md) · [简体中文](FIRST_EXPERIMENTS.zh-CN.md) · [Open Research](https://hsief.github.io/FMCW-simulator/?mode=research&lang=en)

Use a short recording to check the entire workflow before increasing its length. The browser configures scenes, records data, replays observations, and runs built-in odometry. External algorithms operate on exported observations.

## 1. Record, reopen, and run built-in odometry

1. Select a ground vehicle, the Bistro street or Urban Traffic Corridor, and an FMCW sensor. Turn on the point cloud. Collect 5–10 seconds using **W/A/S/D** and stop.
2. In **Save**, download the complete 4D sequence as `.fmcw4d.json`. A separate `.fmcwproj.json` stores configuration, not recorded observations.
3. In **Research → Dataset Center**, import the recording. Check for a nonzero frame count, increasing timestamps, and continuous playback.
4. From the metrics panel in the Research workbench, choose **Doppler-Vel** and replay. Inspect the estimated trajectory and accumulated map. ATE, RPE, and endpoint error require a usable reference and enough matched poses. Leave unavailable results as N/A.
5. Save the archive, solver name, alignment choice, and valid pose count. When comparing solvers, replay the **same file**. Manual driving a second time is not an input lock.

The [Doppler-coloured mapping example](evidence/softwarex/visual-examples/mapping-doppler/README.md) shows the expected type of visual output. An accumulated map does not establish loop closure.

## 2. Save a scripted car and a pedestrian, then inspect return identity

1. Open **My scenes** on the Urban Traffic Corridor preset. Add a vehicle and a pedestrian. Enter at least two key times with positions and headings for each object, following [manual section 4.7](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7).
2. Choose **Save and apply**. Refresh, reopen the named scene, and verify the trajectories are restored. Export the project for transfer to a different device. Save a full recording separately.
3. Find the actor IDs in `metadata.recordingConfig.timedActors`. Check frame states in `groundTruthState.dynamicObjectsSnapshot`. For each point, pair `points[i]` with `truthLabels[i]` before cropping, sorting, or downsampling. Retain the original index mapping. A scripted actor can be present without a return. Check visibility, occlusion, and time before treating the lack of a return as a detection issue.
4. Give the external algorithm only the intended observations and nominal calibration. Keep instance labels and reference states for scoring. Define the matching rule and the set of eligible objects before reporting recall. See [urban collection and evaluation](URBAN_RESEARCH.md).

Success means the scene reopens, the observations replay, and returns from visible actors can be traced to their instances. It does not mean the platform has run an object detector or tracker.

## 3. Compare sensors or the use of Doppler

| Question | Keep fixed | Change | Compare |
| --- | --- | --- | --- |
| Does Doppler help on the same input? | Archive, points, timestamps, calibration, initialization, scoring | Whether the estimator uses Doppler | Input identity, pose errors, valid pose count |
| How do two scan settings observe the same actors? | Preset, ego and object motion, time window, mounting, seed | One scan parameter, or a documented whole-profile change | Visible points and frames with hits for each instance |

For the first comparison, remove the Doppler observation term rather than substituting zero. For the second, record each configuration separately, check the common time interval and reference motions, and align by time rather than frame number. If several sensor properties change together, report a comparison of configurations, not the effect of one parameter. See the [five LiDAR profiles on a moving street](evidence/softwarex/visual-examples/lidars/README.md).

For external runs, use the [pinned algorithm adapters](../integrations/README.md) and import the TUM output as an **external estimate**. Do not attach it as reference truth or use it as the prescribed carrier trajectory. For independent native measurement checks, follow the [research workflow](EXPERIMENT_WORKFLOW.md).
