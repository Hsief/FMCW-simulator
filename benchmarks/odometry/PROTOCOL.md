# L1K · uninterrupted odometry protocol

Frozen before running the new estimates. Development baseline 9ab19e0. The earlier 20 s comparison and its five seeds remain unchanged.

| Route | Frames at 10 Hz | Motion after stationary start |
|---|---:|---|
| street | 1200 | 5 m/s axial speed, gently alternating lateral and attitude motion through the native shopping street |
| tunnel | 2150 | Same motion law in the native extruded tunnel |
| alpine | 1850 | First part of the exported Alpine Pass centreline, 0.5 s per station, grade and bank |

All routes have a four-second standstill and four-second smooth acceleration. Use one continuous trajectory, one initialization and one process per estimator and condition. No concatenation. The two road fixtures exercise lateral turns inside a corridor. The hill supplies sustained turns and elevation. The sensor path is prescribed. The short paired study covers multiple seeds. Here six independent CI jobs limit ROS playback, data volume and time. Fix two conditions per route now, ideal and the first previous noisy seed 17 (range SD 0.02 m, radial SD 0.1 m/s, zero correlation, dropout and injected outliers). No seed selection or retuning. 16 × 180 rotating rays, mount (0,0,1.65) m, FLU, identity, 200 Hz ideal IMU, zero offset.

## Paired replay

Pin IMRL/FMCW-LIO at 5c21d1bef29a63946c2ef556dc0882fb7868c57e. Use the structured Aeva configuration, static initialization 2 and the same ROS 1 conversion as the short trial. Reserve any unsupported tail scan. Compare SHA-256 of wire messages and compare time grids exactly. The mode flag affects the full Doppler pipeline. Do not expose truth to the process. Also run KISS-ICP 1.3.0, geometry and point times only, previous-motion compensation, existing configuration. Its scan-start trajectory includes the complete native frame grid. It is a separate baseline.

Report errors after a single rigid initial body alignment, no fitted scale or trajectory adjustment. Evaluate the natural reference spline at actual output times. Measure 3-D, horizontal and vertical position RMSE, velocity RMSE from position differences, 1 s and 10 s relative translation and rotation RMSE at 10 and 100 frames, endpoint displacement, m/km, pose coverage and elapsed time. Record elapsed wall time including bag preparation and replay separately from KISS registration time. Archive all estimates, inputs by hash, diagnostics and trajectories. Reduce the plotting series to 1 Hz plus endpoints only after full-rate scoring.

## Failure handling

For LIO require a finite normalized pose series, start in [0,2.5] s, final pose within 0.11 s of the end of the last delivered scan, positive consecutive intervals in (0.09,0.11) s and no missing output epochs after initialization. Report delivered trajectory coverage and emitted pose counts. KISS requires every scan. Missing outputs, runtime errors and invalid coverage count as execution failures. Unpaired runs are excluded from paired effects and logged. Additionally flag endpoint drift above 10% of traversed length as severe drift, retaining all finite metrics. Both failure rates use the full assigned denominator, with unscored trials reported separately for drift. Keep unsuccessful runs. A retry after an infrastructure repair must be identified separately, preserving the same data and parameters. Do not substitute other routes or trials.
