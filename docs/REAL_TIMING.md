# Reference timing, lever arm and sign sensitivity

**Interpretation:** use one recorded stream and alter one declared reference convention at a time. Report how the resulting residual changes; this experiment quantifies sensitivity, not a uniquely identified hardware error.

This offline check fixes all 530,113 geometric persistence candidates from [the six Boreas-RT windows](REAL_INPUT.md). Only the static radial prediction changes. The observations, raw rays, sampling, geometry masks, reference calibration and train/test split remain fixed. No clock offset is estimated. This experiment does not rerun or tune a residual model, deskew, odometry or SLAM.

## Reference perturbations

Let `d = −uᵀv_L(t)` denote the nominal receding-positive prediction for ray `u`. For the eight time shifts, look up the optical-centre velocity at `t + shift` using linear interpolation of the same 200 Hz Applanix reference in sensor axes. A positive shift uses a later velocity. The original ray stays in its original coordinates. Shifts below 5 ms probe the interpolant and cannot establish sub-sample clock accuracy.

The other conditions remove just the rotational lever term, use the frame-start velocity for every point, or negate just the predicted radial velocity. For every condition with prediction `d′`, report the RMS change of the prediction `d′ − d` separately from the RMSE of the residual `measured − d′`. The full [72-row CSV](real/timing.csv) also contains per-sequence biases, absolute-error quantiles, signed RMSE changes and the fraction above 0.5 m/s absolute residual.

### RMS change of the predicted radial velocity (m/s)

Sequence suffixes follow `boreas-2024-`. Offsets in column headings are milliseconds. Each row uses a 300-frame window.

| Sequence | −20 | −10 | −5 | −2 | +2 | +5 | +10 | +20 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 12-04-14-28 | 0.01138 | 0.00609 | 0.00324 | 0.00134 | 0.00135 | 0.00326 | 0.00613 | 0.01144 |
| 12-04-14-44 | 0.01097 | 0.00596 | 0.00319 | 0.00133 | 0.00132 | 0.00319 | 0.00595 | 0.01101 |
| 12-10-12-24 | 0.00792 | 0.00476 | 0.00270 | 0.00116 | 0.00116 | 0.00271 | 0.00482 | 0.00819 |
| 12-10-12-56 | 0.01009 | 0.00581 | 0.00322 | 0.00139 | 0.00138 | 0.00325 | 0.00588 | 0.01013 |
| 12-04-14-38 | 0.01858 | 0.00966 | 0.00498 | 0.00203 | 0.00203 | 0.00499 | 0.00966 | 0.01851 |
| 12-04-14-50 | 0.02211 | 0.01116 | 0.00565 | 0.00228 | 0.00228 | 0.00564 | 0.01117 | 0.02213 |

### Residual RMSE (m/s)

| Sequence | Nominal | −20 ms | +20 ms | No lever | Frame start | Reversed prediction |
|---|---:|---:|---:|---:|---:|---:|
| 12-04-14-28 | 0.11860 | 0.11915 | 0.11918 | 0.11863 | 0.12314 | 45.74553 |
| 12-04-14-44 | 0.12467 | 0.12453 | 0.12578 | 0.12506 | 0.12664 | 49.93511 |
| 12-10-12-24 | 0.15723 | 0.15743 | 0.15746 | 0.15354 | 0.15801 | 41.46560 |
| 12-10-12-56 | 0.16179 | 0.16216 | 0.16201 | 0.15866 | 0.16382 | 42.13014 |
| 12-04-14-38 | 0.16196 | 0.16293 | 0.16314 | 0.16458 | 0.16973 | 18.06118 |
| 12-04-14-50 | 0.21369 | 0.21417 | 0.21548 | 0.21446 | 0.22105 | 11.84542 |

Holding velocity at scan start changes the predictions by 0.01811–0.06527 m/s RMS and raises residual RMSE in all six windows. Negating predictions has a large effect throughout. Omitting the lever term changes predictions by 0.00211–0.05452 m/s RMS. The measured residual RMSE actually falls by approximately 0.003–0.004 m/s in both highway windows under that omission.

This last observation illustrates why minimizing aggregate residual RMSE cannot establish the physically correct sensor origin. With nominal error `e` and perturbation `δ = d′ − d`, the change in mean squared error is `mean(δ²) − 2 mean(eδ)`. Correlation can reverse the effect of a physically incorrect model. Geometry selection, unlabelled motion and reference uncertainty remain possible confounders. No setting was selected from these results.

## Reproduce

Run [the extractor](REAL_INPUT.md) first, then use the same sequence directories and private cache. The script writes just the aggregate CSV. It checks reference hashes, rejects incomplete temporal support and requires agreement with the cached nominal, frame-start and no-lever predictions within 1e−12 m/s. The candidate fingerprint is the SHA-256 of the ordered `(frame, point)` pairs encoded as little-endian signed 64-bit integers. All 12 conditions use the same fingerprint within each sequence. Input cache SHA-256 digests before and after the pilot were identical.

```sh
python research/real_timing.py --cache "$PRIVATE/real" --output "$PRIVATE/timing.csv" \
  "$BOREAS/boreas-2024-12-04-14-28" "$BOREAS/boreas-2024-12-04-14-44" \
  "$BOREAS/boreas-2024-12-04-14-38" "$BOREAS/boreas-2024-12-04-14-50" \
  "$BOREAS/boreas-2024-12-10-12-24" "$BOREAS/boreas-2024-12-10-12-56"
```
