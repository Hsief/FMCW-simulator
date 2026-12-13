# Recorded-ray audit and sensitivity to time blocks

[Provider format](https://github.com/utiasASRL/pyboreas/blob/8e100ff82ecd4992511da61b016398dbd230f205/DATA_RT_REFERENCE.md) · [Reference rotations](https://github.com/utiasASRL/pyboreas/blob/8e100ff82ecd4992511da61b016398dbd230f205/pyboreas/utils/utils.py) · [Frozen 70% protocol](../../reliability/P0.zh-CN.md) · [Frozen 5% follow-up](../../reliability/P0b.md) · [Sampling and full replay](../../p0/README.md)

## Findings

The primary one-second results reproduced exactly on the original host. All 490 simulated rows matched the two [archived tables](../../p0/) byte for byte after normalizing line endings. The 14 recorded-ray window reports matched all stored numerical values and classification fields. A second bootstrap calculation reproduced all 98 one-second treatment decisions and all 63 one-second contrasts.

Changing the resampling length left two findings intact. The four-drive matched generator reduced the absolute task gap relative to the original angular generator in all seven follow-up windows. The paired intervals excluded zero in the same five windows for every length. Across all lengths, no treatment met both the direction and ±0.05 m/s gap requirements. Some other decisions changed with block length.

| Time per block (s) | Blocks per window | Supported / opposite / unresolved | Median width of G interval (m/s) | Original within-scan contrast below zero | Follow-up within-scan contrast below zero | Follow-up absolute gap change below zero |
|---:|---:|---:|---:|---:|---:|---:|
| 0.5 | 60 | 63 / 4 / 31 | 1.148 | 7/7 | 7/7 | 5/7 |
| **1.0** | **30** | **62 / 5 / 31** | **1.464** | **7/7** | **7/7** | **5/7** |
| 2.0 | 15 | 61 / 5 / 32 | 1.497 | 7/7 | 7/7 | 5/7 |
| 3.0 | 10 | 61 / 6 / 31 | 1.689 | 7/7 | 7/7 | 5/7 |
| 5.0 | 6 | 54 / 6 / 38 | 1.708 | 6/7 | 7/7 | 5/7 |

The original 15-19 window's within-scan contrast had a five-second interval of [−2.914, 0.222] m/s. At all lengths, 14-59 and 15-10 were the two follow-up windows where a reduction in absolute task gap remained unresolved. The temporal control is particularly sensitive. For the follow-up generator compared with a full-window permutation, the negative interval counts were 7, 7, 5, 3 and 4 out of seven, respectively. A full-window permutation changes several associations at once.

### Estimand and uncertainty

Let Δ be the scan-level 3D velocity RMSE over a window under ten Huber iterations minus the corresponding OLS RMSE. A negative value favours Huber. G is the five-seed mean simulated Δ minus the recorded Δ. A supported direction requires both Δ intervals to exclude zero on the same side. Equivalence additionally requires the entire G interval to lie in [−0.05, 0.05] m/s. A negative within-scan contrast means the unshuffled generator favoured Huber more than its permutation. The respective generators are block in the first study and matched4 in the follow-up. The absolute gap change compares |G matched4| with |G block| in the same follow-up window. Counts in the last three columns refer to upper interval endpoints strictly below zero.

For each length, split the 300 scans into equal consecutive blocks starting at the first scan. Draw that many blocks with replacement, 2,000 times with seed 20261213. Each draw uses identical indices for the recorded data, both estimators, all generators and all seeds. Recompute RMSE before averaging seeds and take the 2.5 and 97.5 percentiles of paired contrasts. The donor segments remain ten scans. Only the one-second analysis was prespecified. Other lengths are a post hoc check on sensitivity to serial dependence.

These intervals condition on the window, training data, fixed simulation draws and resampling grid. They preserve dependence within each block but sever it across sampled block boundaries. Longer blocks leave few distinct units. There are only six at five seconds. The results provide window-level sensitivity estimates. They do not quantify cross-route, cross-device or Monte Carlo uncertainty, control a familywise error rate, or assign independent evidence to the 98 combinations.

## Input and physics audit

- Four development drives at 30% and two 300-scan windows per evaluation drive at 70% and 5% were checked. The seven evaluation IDs were distinct from the four development IDs. Absolute UTC intervals, including five context scans on each side, were disjoint across the 18 checked windows. Earlier 30% evaluation indices were recomputed from the complete scan counts and checked for separation. Routes and acquisition conditions may recur. The two extra development drives were used in an earlier pilot evaluation. The 5% windows are new times on known drives.
- The [independent reader](../../../benchmarks/real_data/reference.py) rehashed all 5,580 scan files, including context, and the pose and calibration files. It reconstructed the exact sampled indices and checked raw XYZ, Doppler, intensity, signal quality, reflectivity and time offsets for 5,529,600 returns. The evaluation subset accounts for 4,300,800 returns. The archived 14-34 clock rejection predates these studies and remains documented in the [earlier report](../../reliability/transfer.json).
- The raw 40-byte Aeva record carries an offset in the eighth float32 column. Integer microsecond scan starts are differenced before adding the nanosecond offsets in seconds. The check applies elementary rotations to the ENU velocity components, solves T_BL T_LV = T_BV for the Aeva-to-Applanix transform, adds the body angular velocity crossed with the mount offset, and resolves the result in Aeva axes. Bracketing linear interpolation uses the 200 Hz samples at each point time without clamping. A second calculation used the beam start clock and a third omitted the lever arm to verify both archived controls.
- Across all 18 windows, the peak difference from the stored ideal static prediction was 2.14 × 10⁻¹⁴ m/s rounded upward. The largest per-axis RMS difference against the 10 Hz optical-centre velocity was 0.00969 m/s. The two pose tables share the same POSPac solution. This comparison tests conventions and interpolation.
- The fixed convention assigns positive Doppler to recession. For a stationary reflector, d = −uᵀv. Reversing the measured sign increased the median absolute residual in 17 of 18 windows. In 14-59 at 70%, the median speed was 0.002 m/s and the two medians were 0.09930 and 0.09909 m/s respectively. This check left the original sign and all results unchanged.
- The geometric persistence mask requires a nearby return in both context scans and uses no Doppler. It enters the conditional fit and supplementary distribution diagnostics. All valid sampled returns enter the velocity scores. Static and moving surfaces, reference errors, timing and measurement errors can all contribute to the observed residuals. The simulator's native generation path computes its own scene visibility and object motion. Recorded-ray experiments instead keep the measured ray support and replace the Doppler channel. The model may condition on reference motion. The solver receives only directions and radial observations.
- Seeds 17, 29, 43, 61 and 83 were replayed in the original order. Each within-scan permutation was checked against its source by exact equality of sorted residuals in every scan. Each full-window permutation was checked over all 307,200 values. A within-scan permutation also disrupts relationships with firing order and covariates. The comparison measures sensitivity to assignment, including these effects.

## Files and reproduction

[reference.csv](reference.csv) gives scan manifest hashes and aggregate reference checks. [intervals.csv](intervals.csv) gives real and simulated Δ bounds, G bounds and classifications for each length. [contrasts.csv](contrasts.csv) includes all paired contrasts. The scans column specifies the number of scans per bootstrap block. Every velocity statistic is in m/s.

Use the following commands from the complete repository root. The first three commands need only Python 3.11 or 3.12. They check public tables, including interval decisions, against the recorded figures.

~~~sh
python -B docs/p0/check.py --rerun docs/p0
python -B docs/examples/check_p0.py
python -B benchmarks/real_data/check.py
~~~

For full reproduction obtain the provider files and create the dev, a and b caches with the [exact commands](../../p0/README.md). Reuse DEC4, DEC10 and PRIVATE from those instructions. Run under Bash with NumPy 1.26.4 and SciPy 1.13.1. Choose fresh output directories outside the checkout.

~~~sh
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python -B -m unittest discover -s benchmarks/real_data -v
python -B benchmarks/real_data/replay.py "$PRIVATE/dev" "$PRIVATE/a" "$PRIVATE/b" "$PRIVATE/losses" --workers 2
python -B benchmarks/real_data/sensitivity.py "$PRIVATE/losses" "$PRIVATE/sensitivity"
python -B benchmarks/real_data/reference.py "$DEC4" "$DEC10" "$PRIVATE/dev" "$PRIVATE/a" "$PRIVATE/b" "$PRIVATE/sensitivity/reference.csv"
python -B benchmarks/real_data/check.py --folder "$PRIVATE/sensitivity"
~~~

The replay observes the original scoring function's inputs without changing its return values. It requires exact agreement with the archived one-second reports on the original numerical stack. A different numerical library or tie ordering may fail this strict comparison. Report such a mismatch with the environment details. The public summary check remains available independently. Keep raw files, sampled points, empirical donor banks and frame losses private. Only the aggregate tables accompany this report.

