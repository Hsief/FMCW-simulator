# Evaluation Metrics and Batch Experiments

<figure class="screenshot"><button type="button" aria-label="Enlarge: Experiment evaluation: six templates, scene, seed, frame count, alignment protocol, and built-in algorithm selection. A template title does not establish an improvement in performance."><img src="images/experiment-center.jpg" alt="Experiment evaluation: six templates, scene, seed, frame count, alignment protocol, and built-in algorithm selection. A template title does not establish an improvement in performance." loading="lazy" width="1363" height="936"></button><figcaption>Experiment evaluation: six templates, scene, seed, frame count, alignment protocol, and built-in algorithm selection. A template title does not establish an improvement in performance.</figcaption></figure>
## 7. Real-time Evaluation: Definitions and Applicability

### 7.1 Ground-truth Quality and the Statistical Window

`exact_gt` identifies a state known by the simulation. Sequences with an external reference receive a reference-quality classification based on import integrity. `no_gt` means that no reference is available for the evaluation. Without GT, ATE, RPE, velocity error, and related metrics display N/A; comparing an estimated trajectory with itself is not a valid way to obtain zero error. Reference positions/poses alone do not establish the availability of true linear velocity. Velocity RMSE may remain N/A when reference velocity has not been declared.

The right-hand summary covers **all currently retained records**, with `none` as the default alignment mode. After selecting a frame on the timeline, the information matrix, current rejection count, and residual histogram refer to that frame, while summary ATE and similar metrics still cover the entire retained window. The four bottom curves use the same window. The rolling driving window may differ in length from the complete exported sequence; reports must therefore specify the frame count and interval.

### 7.2 Trajectory Accuracy and Velocity Metrics

| UI / exported field | Unit | Definition and interpretation |
|---|---|---|
| ATE 3D RMSE / `ateRmse` | m | Root mean square of the 3D Euclidean error between estimated and reference position at each frame. Batch evaluation may apply the selected alignment first. |
| Horiz / `ateHorizontalRmse` | m | Position-error RMSE using only world X/Y, excluding Z. |
| `ateMean` / `ateMax` | m | Mean/maximum position error, available in outputs such as CSV. |
| `ateRotRmseDeg` | ° | RMSE of the rotational-angle error between the aligned orientation and reference orientation. |
| RPE Trans RMSE / `rpeTransRmse` | m | Relative-motion error between adjacent valid full poses. The first frame has no preceding partner and is not included in the n−1 pairs. |
| `rpeRotRmseDeg` | ° | Rotational component of the same adjacent SE(3) relative-pose error. |
| 10m / `rpe10mTransRmse`, and the corresponding 50m field | m | For each start frame, selects the first endpoint whose reference cumulative arc length reaches at least 10/50 m, without interpolation, and computes the SE(3) segment error. N/A when distance is insufficient. This is not a percentage. |
| `rpe10mRotRmseDeg` / `rpe50mRotRmseDeg` | ° | Rotational RMSE over the corresponding distance segments. Report `rpe10mPairs/rpe50mPairs` as well. |
| Endpoint Drift (终点漂移 Drift) / `endpointDriftM` | m | Distance between the final estimated and reference points in the statistical window, affected by the selected global alignment. |
| `endpointDriftPct` | % | Endpoint drift / cumulative reference travel distance ×100. No percentage is defined when travel distance is 0. |
| Velocity Error (速度误差) / `velocityRmse` | m/s | RMSE of the norm of the **difference between estimated and true world-frame linear-velocity vectors**, rather than the difference between their speed magnitudes. SE(3) alignment also rotates the estimated velocity. |
| Yaw / `finalHeadingDriftDeg` | ° | Absolute final-frame heading difference after wrapping to ±π. This is the value at the end of the window. |
| `angularVelocityVectorRmseDegPerSec` | °/s | RMSE of angular-velocity vector error derived from adjacent pose increments, preserving directional information. |
| Travel Distance (行程) / `totalDistanceM` | m | Accumulated reference-position path length when GT exists; accumulated estimated path length otherwise. |

Relative-pose error uses `E_ij=(T_gt_i⁻¹T_gt_j)⁻¹(T_est_i⁻¹T_est_j)`. The difference between two displacement vectors is therefore not a complete RPE incorporating rotation. After loop correction, the sequence summary recomputes RPE from the supplied corrected poses instead of retaining stale per-frame errors.

### 7.3 Doppler Residuals, Dynamic Detection, and Map Metrics

**Doppler residual** measures agreement between observations and the static-world model implied by the algorithm's estimate. It is not the sensor's velocity measurement RMSE. Under the standard convention, the static prediction relation is `u·v_sensor + v_d ≈ 0`. Plain ICP residuals are diagnostic values derived from its estimated velocity; `meanInlierResidual` in the robust Doppler velocity path averages only retained inliers. Consequently, the inlier population underlying “mean Doppler residual” may differ between algorithms. Interpret residuals together with rejection counts and dynamic-detection scores; a lower residual alone does not establish better performance.

The right-hand Doppler Residual Histogram (「Doppler 残差分布直方图 (0–3 m/s)」) uses the absolute per-point residuals of the **selected frame**. It has 12 bins of 0.25 m/s each, with values greater than or equal to 3 placed in the final bin. The adjacent mean, however, is the mean of per-frame means for the current sequence. This histogram is neither a signed velocity legend nor a single-echo FFT spectrum. If a stream has no Doppler measurement, some built-in diagnostics retain zero placeholders; a zero mean does not establish accurate velocity measurement.

Dynamic Precision, Recall, and F1 use **micro-averaging**. TP/FP/FN/TN are first summed over all frames with complete point labels and prediction masks of equal length, then `P=TP/(TP+FP)`, `R=TP/(TP+FN)`, and `F1=2TP/(2TP+FP+FN)` are computed. The positive class is `isDynamic`; measurement outliers are not relabeled as moving-object truth. When labels exist but a denominator is 0, this implementation returns 0. A frame with missing labels or mismatched mask length is not scoreable; if no frames in the sequence are scoreable, the result is N/A. Dynamic F1 is not the arithmetic mean of per-frame F1 values.

The rejection count (「剔除数」) comes from the selected frame's algorithm output and is not the true number of moving points. Sufficiently noisy static points may also be rejected. `outlierRejectionRecall` is a separate output statistic measuring the rejected fraction of true measurement outliers; it differs from recall for dynamic objects.

Map Geometry Error (「地图几何误差」) is currently fixed to `null`, displayed as Not Computed (「未计算」). Map visualization and algorithm artifact export are available, but this version does not evaluate geometric distance between the map surface and an independent reference surface. ATE must not be substituted into this map-error column.

### 7.4 Observability, Runtime, and Memory

The information matrix is the 6×6 matrix constructed by the current algorithm's actual optimization/diagnostic process. Its six eigenvalues are displayed in ascending order. The implementation first symmetrizes the matrix and clips negative eigenvalues to 0, then computes the condition number. Degeneracy is declared if the minimum eigenvalue is `<18` or `λ_min/λ_max <0.0025`. These implementation-specific thresholds depend on residual weights, units, and sample counts. Raw eigenvalues from different algorithms are not uniformly calibrated probabilistic confidence measures. UI bars use logarithmic height scaling; displayed Cond is capped at 9999, and the internal sequence condition number is capped at 1e6.

Degenerate Frames (「退化帧」) is the fraction of frames whose algorithm output has `isDegenerate` set to true. Some algorithms use an initialized diagnostic state for their first frame, so F0 alone is insufficient for assessing scene observability. Per-frame Runtime (「单帧耗时」) is the mean algorithm `runtimeMs`; it excludes complete scene rendering, recording serialization, and per-ray intersection costs. Comparisons require consistent hardware, browser, and algorithm implementation. JS Heap is available only when the browser exposes `performance.memory`. Host GPU VRAM is always N/A in the browser; no inferred value is supplied. The loop-closure count records emitted events, not the number of physically revisitable locations in the scene.

## 8. Batch Experiments and Reproducible Comparisons

### 8.1 Complete Operating Procedure

Configure LiDAR/IMU, carrier trajectory, and solver in the workbench or designer, then open Benchmarks (「实验评估」). Select a template and specify the baseline scene, seed, frame count, and alignment mode. The multi-algorithm template also requires selection of participating algorithms. Run Batch Comparison (「运行批量对比实验」) executes the suite in a Web Worker and displays group count, frame count, and progress. Stop Run (「中止运行」) terminates the current Worker; completed results may remain visible, but incomplete runs must not be reported as complete scores. A model-loading failure during preparation stops execution explicitly rather than substituting an empty scene.

For an identical observation signature—scene, seed, frame count, LiDAR, IMU, trajectory, world dimensions, and dynamic-object configuration—the scans/IMU are generated once and the same sequence is supplied to each algorithm. The hash covers the complete canonical records rather than a small set of rounded statistics. Results using identical observations should have the same `dataHash`. A noise sweep deliberately changes the observations, so different hashes are expected.

The results area contains a metric table, top-down XY trajectories with a green dashed reference, and per-frame position-error plots. Export Trajectory SVG (「导出轨迹 SVG」) and Export CSV Summary (「导出 CSV 汇总表」) are available. SVG contains the trajectory plot. CSV contains parameters, observation hashes, and evaluation fields; it does not contain the complete point cloud or an entire rerunnable observation archive. Changing the template, scene, seed, frame count, alignment, or participating algorithms clears previous results so that a plot from an earlier configuration is not labeled with new settings.

| Setting | Field | Default | Valid values/range and meaning |
|---|---|---|---|
| Research Experiment Template (科研实验模板) | `templateId` | `multi_algo_compare` | Six templates are specified in the following table. |
| Baseline Scene (基准场景) | `batchScene` | Current scene when entering the page | Current world preset; some templates override this selection. |
| Random Seed, Locked Observations (随机种子（锁定观测）) | `batchSeed` | Current seed, usually 2026 initially | Must be a safe integer, validated before running. The same seed with a different configuration does not imply identical observations. |
| Sequence Frames (序列帧数) | `batchFrames` | 45 | Integer from 15–250. The underground-garage loop template uses at least 110. |
| Trajectory Evaluation Alignment (轨迹评价对齐方式) | `alignmentMode` | `none` | No alignment, origin alignment, or SE(3) rigid alignment. |
| Algorithm Selection (多算法选择) | `selectedAlgos` | P2P, P2Pl, geometry+Doppler, dynamic rejection, Reference Doppler–IMU | Displayed only for the multi-algorithm template; at least one algorithm is required. |

### 8.2 Configuration Changes Made by the Six Templates

| Template name / ID | Actual algorithms and configuration | Purpose and interpretation limits |
|---|---|---|
| Same-scene Multi-algorithm Comparison with Locked Data (同场景多算法锁定数据公平对比) / `multi_algo_compare` | Currently selected built-in algorithms; current scene, LiDAR, IMU, trajectory, and solver parameters. | Direct comparison on identical input. A total of 7 built-in algorithms are selectable; the browser Worker does not invoke external ROS/Python backends. |
| Long-tunnel Geometric Degeneracy Comparison (长隧道几何退化对比) / `geometric_degeneracy` | Forces the `tunnel` scene and its default trajectory/default IMU; P2P, P2Pl, geometry+Doppler, Reference Doppler–IMU. | The 3 km title refers to scene scale. It does not imply that a 45-frame sequence travels 3 km; use actual travel distance. |
| Range/Doppler Noise and Bias Sensitivity (测距 / Doppler 噪声与零偏敏感性) / `noise_sensitivity` | Runs only Reference Doppler–IMU, with four `(σr,σv,bias)` settings: `(0.01,0.02,0)`, `(0.03,0.05,0)`, `(0.10,0.20,0)`, and `(0.03,0.05,0.35)`, in m, m/s, and m/s respectively. | This is not an arbitrary grid search. Inherited dropout, angular noise, and other settings may remain. The four inputs differ by design and are not expected to share a hash. |
| Highly Dynamic Urban Traffic Robustness (高动态都市交通鲁棒性) / `dynamic_environment` | Forces `large_city` and its default trajectory; adds 5 extra dynamic vehicles; P2Pl, geometry+Doppler, dynamic rejection, Reference Doppler–IMU. | Examines rejection behavior. Any improvement must be established by the results; the template name does not guarantee superior performance. |
| Underground-garage Loop Drift and PGO (地下车库闭环漂移与 PGO) / `long_drift_loop` | Forces `underground_indoor`, target speed 6.5 m/s, and at least 110 frames; P2Pl, Reference Doppler–IMU, Submap PGO. Uses default solver parameters with gap=30 and radius=7 m. | Overrides the current workbench solver settings. A short sequence is not guaranteed to revisit a location and successfully verify a loop closure. |
| Module Ablation (模块消融) / `ablation_study` | A0: P2Pl, Deskew off; A1: geometry+Doppler, Deskew off; A2: dynamic rejection, Deskew on; A3: Reference Doppler–IMU, Deskew on. | Observations are identical, but a step may change algorithm structure/multiple modules. A1→A2 adds both deskewing and dynamic rejection and is not a strictly single-factor change. |

The batch generator rebuilds dynamic objects and geometry from the scene preset. It does not directly copy arbitrary custom workbench objects, weather, manual-driving state, or recorded frames. The configuration passed by the UI includes LiDAR, IMU, egoConfig, and SLAM parameters, not the entire editor world. For comparisons on a manually driven recording, use the exported observation archive and external runner path. Changing the batch scene also selects that scene's default trajectory, preventing reuse of a route from a different world.

### 8.3 Selecting an Alignment Protocol

| Option | Mathematical operation | Application |
|---|---|---|
| No Alignment, Absolute Coordinates (无对齐（绝对坐标）) | `none`; no transformation of the estimated trajectory | Preserve global initial-position/heading error, or evaluate trajectories already sharing the same world frame. This is the live workbench protocol. |
| Origin Alignment (起点对齐（Origin）) | `origin_align`; translation only, making the first positions coincide | Initial positions differ but axis directions already agree. **No rotation** or scale adjustment is performed. |
| SE(3) Umeyama Rigid Alignment (SE(3) Umeyama 刚体对齐) | `se3_umeyama`; one rotation and translation best match the trajectory to the reference | Compare relative shape while removing a global coordinate-frame difference. Scale is not estimated; this is not Sim(3). |

ATE for the same result may change substantially with alignment mode. That reflects a different evaluation protocol, not an improvement in the algorithm. Batch plots and corresponding position errors use the alignment associated with each result; velocity and orientation statistics also account for rotation. A report should state the algorithm, sensor configuration, seed, valid frame count, travel distance, GT quality, initial-pose prior, alignment mode, hash, and failure count, rather than presenting only an ATE ranking.

## 9. Research Procedures and Diagnostics

### 9.1 Platform Motion and Radial Velocity

Select FMCW, the standard sign convention, and a scene containing a static wall, then configure a nonzero trajectory speed. Keep sensor distortion and per-point timing enabled. After resetting, advance one frame and display Doppler Scan (「多普勒点云」). Verify changes in time, frame number, and carrier pose, then examine the wall colors produced by relative motion. After adding crossing/oncoming targets, compare their measured radial velocities with the adjacent background. Dynamic classes are used only for subsequent evaluation; object appearance is not a substitute for measurement. Screenshots should state frame time, modality, sign convention, and the ±6 m/s display saturation range.

### 9.2 Isolating Range Noise, Velocity Noise, and Systematic Bias

Fix the scene, trajectory, seed, scan budget, and algorithm, then vary one parameter at a time. For range noise, examine geometric thickness and ATE. For velocity noise, examine Doppler residuals, false dynamic detections, and velocity RMSE. For bias, examine systematic velocity error. Report the original `outlierRate/dropoutRate` and incidence-loss conditions, or explicitly set them to zero/controlled conditions. Export the configuration after each group, then reset for the next group; do not combine data from settings changed during a run into a single-condition curve.

### 9.3 Scan-mechanism Comparisons at a Defined Point Budget

In the designer, fix the same FOV, channel count × azimuth samples, and Hz; enable A/B comparison and set accumulation to 5–10 frames. Compare the angular coverage curves first, then apply each mechanism to the same scene to generate actual returns. Higher pattern coverage does not guarantee better geometric registration. Scene occlusion, visible plane orientations, dynamic targets, and point timing all affect estimation. For a custom CSV, report the budget from the table's row count rather than rings×samples.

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

## Acceptance and reproducibility record

1. For a shared-input comparison, verify that the runs use the same `dataHash`, reference quality and valid-frame criterion. A noise sweep changes observations intentionally; retain a separate hash for each input.
2. Record the scene, sensor and IMU configuration, path, seed, frame count, travel distance, reference quality, alignment protocol and failure count. For segment RPE, include the distance threshold and number of valid segments.
3. State the alignment protocol with every ATE result. In the equation, the position vectors are the aligned estimates and matching references, and N is the valid-pair count. ATE is undefined for N = 0. With two position errors of 0.3 m and 0.4 m, ATE is approximately 0.354 m.
4. Before comparing a repeated run's CSV, verify its input hash against the original. Record incomplete runs, missing references, and insufficient segments separately; none implies zero error.

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="Absolute trajectory error, position RMSE after alignment"><mtext>ATE</mtext><mo>=</mo><msqrt><mfrac><mn>1</mn><mi>N</mi></mfrac><munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi></munderover><msup><mrow><mo>‖</mo><msub><mi>p</mi><mi>est,i</mi></msub><mo>−</mo><msub><mi>p</mi><mi>ref,i</mi></msub><mo>‖</mo></mrow><mn>2</mn></msup></msqrt></math></div>
