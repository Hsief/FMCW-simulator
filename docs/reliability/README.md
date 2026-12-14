# Can I use these data to validate my algorithm?

[Documentation](../README.en.md) · [First experiments](../FIRST_EXPERIMENTS.md)

Read the steps in order: verify one fixture first, audit your own native output next, and only then assess whether an algorithmic conclusion transfers. Each step supports a different claim.

[中文实验结论](../DATA_VALIDITY.zh-CN.md) · [Frozen real-data protocol](PROTOCOL.md) · [Numerical checks on Windows](native-windows.json) · [Linux checks](https://github.com/Hsief/FMCW-simulator/actions/runs/49113122562)

Use these checks in order. Each one answers a different question. A pass at one step does not certify the next.

| Question | Supported use | Limit |
|---|---|---|
| Can I check the measurement convention by hand? | Run the two small fixtures below. | One scan per fixture. |
| Does the native writer implement its declared model? | Reconstruct every fired ray, including misses, and both clocks. Check positions, Doppler, labels, IMU, correlated measurement perturbations and missing returns. | Native v1 built-in scenes only. Shared specification, independent implementation. |
| Can I give my algorithm only observations? | Publish the allowlisted directory below. | The evaluator must enforce process isolation. |
| Can I infer how much my method will improve on hardware? | Compare paired changes on separate real records for a predeclared task. | The current conditional model substantially underestimated changes in a velocity solver on the tested windows. Hardware efficacy remains unverified. |

## A six-beam test without the simulator

From the repository root run `python docs/reliability/hand_check.py`. This uses only the Python standard library. It reads the firing table, both measured point streams and IMU, with no native binary, truth CSV, fitted parameters or simulator imports. See [the firing table](rays.csv), [street observations](street/obs.csv) and [dynamic observations](dynamic/obs.csv).

The sensor moves at +5 m/s along x with its optical centre 1.65 m above level ground. Radial velocity is positive for increasing distance. At emission the direction in sensor coordinates is also the direction in world coordinates. Distances below are ideal metres, speeds are m/s. The file stores single precision observations.

| ID | Time (s) | What a reader can check | Street (range, speed) | With moving vehicles |
|---:|---:|---|---|---|
| 0 | 0 | The near face of the lead vehicle is at 11 − 1.35. It moves at 5.8 m/s. | Miss | 9.65, +0.8 |
| 1 | 0 | Beam (0.96, 0.28, 0). Without the vehicle it reaches the façade detail at y = 7.24. With the vehicle it first reaches x = 16 − 1.45. | 25.85714, −4.8 | 15.15625, −8.64 |
| 2 | 0 | Beam (0.6, 0, −0.8) crosses the ground after 1.65 / 0.8. | 2.0625, −3 | Same |
| 3 | 0 | A side post starts at 3.94 − 0.065. Motion orthogonal to the beam gives zero radial speed. | 3.875, 0 | Same |
| 4 | 0 | Open sky | Miss | Miss |
| 5 | 0.05 | The first beam is repeated. The relative displacement is 0.8 × 0.05. | Miss | 9.69, +0.8 |

The IMU produces 20 samples at 0, 0.005, …, 0.095 s with +9.80665 m/s² local z specific force and zero angular velocity. No return is manufactured for a missed ray. A CSV of hits without the firing table is insufficient to check completeness.

## Check your own native dataset

Use Python 3.11 or 3.12, NumPy 1.26.4 and SciPy 1.13.1 for the reference environment. All paths below are relative to the repository root. Run the verifier on a **complete** dataset in the evaluator context before sharing observations. Paths for new outputs must not already exist.

~~~sh
python -m pip install numpy==1.26.4 scipy==1.13.1
python validation/verify.py docs/reliability/dynamic --match docs/reliability/dynamic.json
python validation/verify.py docs/reliability/street --match docs/reliability/street.json
build/fmcw_dataset --scene dynamic --trajectory slalom --frames 50 --columns 43 --out private-run
python validation/verify.py private-run --out trusted.json
python validation/verify.py private-run --match trusted.json
python validation/blind.py private-run delivery/01 --sensor fmcw
python validation/blind.py private-run delivery/02 --sensor tof
~~~

A failing check exits nonzero. The JSON report includes actual stream digests, counters and maximum differences. The optional match flag requires exact SHA-256 identity with an earlier passing report from a trusted source. Line endings can change hashes. Regenerate the small cases with `--rays docs/reliability/rays.csv --frames 1` and either `--scene street` or `--scene dynamic`. The checked-in Windows config JSON uses LF for cross-platform checkout. Numerical verification does not require cross-platform byte equality.

- [Motion and firing](../../validation/oracle_motion.py) are derived from the declared input. The independent slalom solver builds a moving basis from physical tangents and bank, with a complex-step derivative of the rotation matrix. Imported poses use SciPy natural cubic splines and normalized quaternions. Neither saved poses nor point coordinates drive prediction.
- [First surface intersection](../../validation/SCENE.md) uses slabs, planes and chords in a scaled cross section, independent of native triangle BVHs. It generates the expected hits and all misses, following scripted vehicles at each firing. The [measurement check](../../validation/oracle_noise.py) independently implements the same specified counter and error laws. Agreement validates implementation, including repeatability, not the realism of those laws.
- Expected acquisition keys, object and motion labels, row counts, float32 representability, observation time offsets, and paired XYZ must match. The [verifier](../../validation/verify.py) uses absolute numerical budgets of 1e−12 s for times, 1e−9 m for geometry, 1e−10 in SI units for rates and specific force, and 1e−12 for rotation matrix elements. Single precision measured values include their directional half-rounding cell. Values compared with Level 1 predictions include the same error draws. Small discrepancies here are implementation differences, **never** noise estimates.
- A pass is conditional on the stated configuration, scene definitions, trajectory and firing schedule. Keep a trusted immutable reference for these inputs, the report, source commit and executable. No self-generated checksum proves provenance. Different numerical libraries may disagree at exact silhouette, rounding or range boundaries. Investigate failed rows before use. No fallback for unsupported geometry, including arbitrary site meshes and interactive web recordings.
- Deliver only one observation directory to each algorithm, using a read-only mount without source or ground truth. Run scoring separately after the estimator exits. Keep the correspondence table private. [Export contract and limits](../../validation/BLIND.md). ToF here is matched geometry without the velocity column. This test does not model the detection process of a separate physical ToF instrument.

### Rebuild and challenge the validator

~~~sh
cmake -S cpp_core -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build --target fmcw_dataset --config Release
python -m unittest discover -s validation -v
python validation/check_native.py build/fmcw_dataset run-audit.json
~~~

The C++ build requires Eigen 3.4. Use the appropriate executable path for the chosen generator. On Windows the provided native package can be used as the binary source. The audit deliberately corrupts temporary copies, including coordinated corruption of both truth and measurements. A negative test fails if the altered dataset is accepted. All changes remain in throwaway files. This suite exercises four scan modes and three trajectory types. It cannot detect every fault or physically incorrect assumption.

## Does an algorithm decision transfer?

The [protocol](PROTOCOL.md) was committed before this round's extraction. Run the [original six-window extraction](../REAL_INPUT.md) into a private location and fit only the original training pair. The new input root is the parent of the six additional Boreas-RT drives, all from 2024-12-04. New model, cache and result paths must be fresh. Do not publish raw observations, per-point derivatives or the local fitted model.

~~~sh
python research/calibrate.py fit "$PRIVATE/real" "$PRIVATE/model.npz"
python validation/transfer.py "$PRIVATE/real" "$PRIVATE/model.npz" "$PRIVATE/extra" "$PRIVATE/result" --extract-from "$RAW_ROOT"
python docs/examples/recheck_transfer.py "$RAW_ROOT" "$PRIVATE/extra" "$PRIVATE/model.npz" "$PRIVATE/result/summary.json"
~~~

The [independent calculation](../examples/recheck_transfer.py) reads the raw binary samples and reference tables again, uses axis-by-axis rotation and singular value decomposition and compares 105 scalars plus all ten directional classifications. It targets this exact round and checks the observed rejected timestamp set. A new cohort requires its own protocol. To regenerate just the [figure](transfer.svg) from [public scores](transfer.json) use `python docs/examples/plot_transfer.py docs/reliability` with Matplotlib. [Per-seed data](seeds.csv) keep all five draws.

For an actual algorithm claim specify the two versions, the operating conditions, a primary error metric and the largest tolerable difference between the real and simulated change **before** evaluating held-out data. Report the paired gap, failures and uncertainty on both sides. A direction match cannot justify a claim about effect size. This round has no universal practical tolerance and provides no affirmative hardware accuracy certification.
