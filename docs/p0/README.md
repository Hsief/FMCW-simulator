# Reproducing the recorded-ray experiments

Start with the included public comparison to inspect procedure and results. A fresh run from recorded rays requires the separately obtained provider input; retain the original provenance and licence constraints.

[中文解释与数据表](RESULTS.zh-CN.md) · [Original protocol](../reliability/P0.zh-CN.md) · [Follow-up protocol](../reliability/P0b.md)

## Public comparison

Run `python docs/p0/check.py` from the checkout. It computes paired contrasts and medians from the rounded tables. Run `python docs/p0/check.py --rerun docs/p0` to compare those tables with the archived unrounded reports. Run `python docs/examples/check_p0.py` to recompute the means from all 490 simulation records, the 98 direction and tolerance decisions using the reported intervals, and the separation of the 14 evaluation windows. Reconstructing a bootstrap interval from scratch requires the provider files. The line for each drive gives the median optical-centre speed, then **changes in velocity RMSE** (Huber minus OLS, m/s). `within` permutes residuals inside a scan, with original blocks in the first study and matched4 in the second. `global` in the first table permutes across scans. `change` is the difference between two absolute gaps from the recorded change. For original.csv compare block with conditional, for matched.csv compare matched4 with block. `lo` and `hi` are paired 2.5 and 97.5 percentiles, calculated from unrounded scores. Published values are rounded independently, so differences may not agree in the last digit.

`dependence.csv` contains medians of seven windows. Near, far and lag are conditional probabilities of a second exceedance when the first return exceeds 0.5 m/s in magnitude. Near uses the closest other sampled direction within one degree, far draws a uniform same-scan return once and retains it if at least twenty degrees away, lag uses the closest direction in the next scan within one degree. Signed Pearson coefficients use clipping at ±0.5 m/s. The event rate and quantiles use the original unclipped data. Simulated scores are averaged over five seeds before taking medians.

## Full reproduction from the provider's files

Obtain the [Boreas Road Trip](https://doi.org/10.1177/02783649261479362) Aeva, Applanix and calibration files. See [reference frames and timing](../REAL_INPUT.md). Use Python 3.11 or 3.12 with NumPy 1.26.4 and SciPy 1.13.1. Run under Bash in the checkout. Set DEC4 and DEC10 to the parents of the respective sequence directories. PRIVATE must be a fresh working directory outside the repository.

~~~bash
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
mkdir -p "$PRIVATE"
train=("$DEC4"/boreas-2024-12-04-{14-28,14-38,14-44,14-50})
test=("$DEC4"/boreas-2024-12-04-{14-59,15-04,15-10,15-19,15-24} "$DEC10"/boreas-2024-12-10-{12-24,12-56})
common=(--frames 300 --points 1024 --seed 20261213)
python research/realio.py --out "$PRIVATE/dev" --start-fraction .30 "${common[@]}" "${train[@]}"
python research/realio.py --out "$PRIVATE/a" --start-fraction .70 "${common[@]}" "${test[@]}"
python research/realio.py --out "$PRIVATE/b" --start-fraction .05 "${common[@]}" "${test[@]}"
python validation/p0.py "$PRIVATE/dev" "$PRIVATE/a" "$PRIVATE/original" --workers 4
python validation/p0.py "$PRIVATE/dev" "$PRIVATE/b" "$PRIVATE/matched" --study matched --workers 4
python docs/p0/check.py --rerun "$PRIVATE"
~~~

Full runs write results.json and seeds.csv under each output directory. The validator compares the rounded public values to the full rerun, including the paired intervals. The recorded per-point arrays and empirical donors stay private. All seven windows in each study passed the original clock and sample checks. The two studies use 175 and 315 simulation runs, respectively. Each run scores 300 scans. Repeats with different worker counts produced identical JSON and CSV bytes on the same host. Reproduction on other platforms may differ in the last floating-point digits or nearest-neighbor ties.

## Reading the comparison

The original arm uses the 14-28 and 14-44 windows. The matched2 arm selects from the same two windows. The matched4 arm adds 14-38 and 14-50, both previously used for evaluation in a different study. No development ID occurs among the seven test drives. The conditional fallback is fixed across both studies. The first study compared original blocks to that conditional model. The second compared matched4 against original blocks on a new segment of each test drive. Keep the signed changes and the magnitudes of the discrepancies separate. For example, a negative Δ identifies an improvement even when the simulated improvement differs substantially from the measured one.

Only the direction and Doppler reach the two velocity estimators. Recorded covariates and the reference speed used by the generator are unavailable to them. The native scene replay and the unmodified FMCW-LIO trials use synthetic observations, separately from these experiments.
