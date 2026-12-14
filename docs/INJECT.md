# Inject a measured residual pattern into an ideal native sequence

**Input boundary.** The procedure expects a locally prepared, authorized recorded-residual library. Verify the partition, frame and sign convention first. Keep measured fragments out of published synthetic datasets. See [recorded input preparation](REAL_INPUT.md).

Use this **private stress test** to ask whether the location of large Doppler errors affects an estimator. It changes just the last field of selected native FMCW returns. A paired run reassigns the same added residuals within each scan. The scorer can then distinguish the effect of angular placement from the effect of how many extreme values occurred.

The donors include all 614,400 valid sampled returns from two Boreas-RT windows. Their discrepancy from a static-scene prediction can contain target motion, time misalignment, reference errors and sensor effects. A moving vehicle in a donor can produce a large Doppler discrepancy on a static wall in the recipient. There is no corresponding vehicle or occlusion in that synthetic scene. Never use this stress test to certify hardware noise, physical target motion, material response or transfer accuracy.

## Private reproduction

Run in the source checkout with Python 3.11 or 3.12, NumPy and SciPy. Build the native generator first. The following shell example assumes a new private working directory outside the repository, a `build/fmcw_dataset` executable, and authorized access to the original data. Substitute the Windows executable when appropriate.

~~~sh
python research/realio.py --out "$PRIVATE/real" --frames 300 --points 1024 \
  --seed 20261213 --start-fraction 0.30 \
  "$BOREAS/boreas-2024-12-04-14-28" "$BOREAS/boreas-2024-12-04-14-44"
python -c "from validation.inject import write_example_rays; import sys; write_example_rays(sys.argv[1])" "$PRIVATE/front.csv"
build/fmcw_dataset --out "$PRIVATE/ideal" --scene street --trajectory slalom \
  --frames 100 --rate 10 --level 0 --rays "$PRIVATE/front.csv" --threads 1
python validation/inject.py "$PRIVATE/ideal" "$PRIVATE/real" "$PRIVATE/delivery/01" \
  --audit "$PRIVATE/scoring/01.json" --seed 17
python validation/inject.py "$PRIVATE/ideal" "$PRIVATE/real" "$PRIVATE/delivery/02" \
  --audit "$PRIVATE/scoring/02.json" --seed 17 --mode spatial_shuffle
python validation/blind.py "$PRIVATE/ideal" "$PRIVATE/delivery/03" --sensor fmcw
python -B -m unittest validation.test_inject -v
~~~

The [input format and reference calculation](REAL_INPUT.md) apply. Use trusted, immutable local caches. The sampler checks the declared raw scan hashes, window metadata, counts, reference availability and Doppler sign consistency. A manifest inside an untrusted cache does not authenticate it. The packaged Windows runtime can use already extracted caches. Raw extraction and the test fixtures require the complete source checkout.

## What the command enforces

1. The [independent native replay](reliability/README.md) must pass for the entire source. Only synchronized 10 Hz Level 0 `street` and `tunnel` are accepted. Explicit dynamic scenes, nonideal sensor settings, edited observations and previously injected blind directories cannot be used as input. The ground-truth tables and the ideal observations stay unchanged.
2. A local FLU direction is eligible only within azimuth [−20°, 20°) and elevation [−8°, 6°). Its 5° by 2° cell must occur in at least 150 of 300 donor scans **in each training window**. This is a conservative engineering screen. It establishes angular coverage alone. Range, speed, traffic, scan order and scene content can be outside training support. In particular, the example moves at about 5 m/s and the training windows were much faster.
3. Default `--coverage strict` checks every emitted direction, including misses. Under explicit `--coverage local`, unsupported returns keep the original ideal Doppler. A mixed sweep is useful for a local perturbation experiment only. Neither mode extends the error process to a 360° field of view. At least one observation must change.
4. Each group of ten scans draws a training drive uniformly and a valid contiguous ten-scan start uniformly with replacement. Empty recipient scans still advance donor time. For each covered hit, resample a residual from the corresponding donor frame and angular cell with replacement. For an empty donor cell, choose the nearest occupied cell in grid-index units with circular azimuth, breaking ties by smallest cell ID. The audit counts such substitutions. No temporal continuity is assumed across block boundaries.
5. For `spatial_shuffle`, independently permute that frame's eligible draws using a separate random stream before addition. The added samples have the same per-frame multiset before final float32 encoding. Rounding can change reconstructed residuals slightly. This comparison disrupts angular association with the residuals, including association with scan order. It cannot isolate a pure spatial mechanism.
6. Only the four [blind export](../validation/BLIND.md) files enter the new delivery directory. The writer checks the SHA-256 of all eight leading CSV fields in order, the row count, IMU and nominal calibration against the clean export. Keep the private audit, exact native inputs, trusted manifest and software revision on the scoring side. Discard incomplete output after I/O errors, and always choose fresh paths.

**Keep donors, caches and injected sequences private.** Individual values can encode real residuals. Mount just one delivery directory read-only for an authorized estimator in an isolated environment. Never provide the paired trial, native source, logs, seed, audit or reference to the estimator. Directory filtering alone cannot isolate a process. No measured data are bundled.

## Measured software checks

On Windows with NumPy 1.26.4, the example emitted 25,600 rays. The 25,238 hits all qualified, including 42 nearest-cell substitutions. Repeated block runs with seed 17 gave byte-identical delivery files. All geometry, ring and timing fields and 2,000 IMU rows were unchanged for both modes. The added Doppler RMS was 6.782 m/s in each mode, illustrating the severity of mixed traffic contamination.

For a direct check, let a tail be an absolute difference from the original observed Doppler above 0.5 m/s. Take adjacent rows with the same frame and ring and consecutive ray IDs. There were 24,286 such ordered pairs. The denominator below counts pairs whose first ray was a tail. The second ray was also a tail much more often in the block run, despite the identical number of tails.

| Trial | Tail returns | Both tails / first tail | Conditional fraction |
|---|---:|---:|---:|
| Block | 1,491 | 869 / 1,469 | 59.16% |
| Within-scan shuffle | 1,491 | 236 / 1,445 | 16.33% |

These are descriptive counts from one synthetic trajectory and one seed. They do not measure agreement with held-out equipment. A second 30-frame rotating scan with 90 columns per revolution was rejected in strict mode. Local mode altered 1,780 of 41,529 hits, retained 39,749 ideal values and made three nearest-cell substitutions.
