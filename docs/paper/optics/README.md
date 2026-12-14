# Receiver limits and independent physics replay

## Reproduce the synthetic sweep

From the checkout root with Python 3.11 or 3.12 and NumPy 1.26.4, choose an unused directory. The optional native executable adds the beam-footprint experiment. No GPU or external data are needed.

~~~sh
python -B -m unittest validation.test_chirps benchmarks.optics.test_grid -v
python -B benchmarks/optics/run.py --out optical-run --native-optics build/fmcw_optics
~~~

[Source](../../../benchmarks/optics/run.py) · [Model](../../CHIRPS.md) · [Settings and hashes](manifest.json) · [All trials](trials.csv) · [Aggregates](summary.csv) · [Nyquist test](boundary.csv) · [Two-reflector test](pairs.csv) · [Native edge](edge.csv)

The manifest identifies the base checkout during development, the exact SHA-256 of the new driver and receiver, the native executable and all five CSVs. The driver was new in that checkout. For reproduction use the revision containing this report. Two separate invocations on Windows x64 produced byte-identical CSVs. Other platforms can differ in floating-point rounding. The grid scores constant radial motion of a point reflector relative to a stationary transceiver. The signed beat convention is local field times the conjugate of the delayed field. Positive radial velocity indicates recession.

## Single-reflector estimates

For each bandwidth (1, 2, 4 GHz), complex sampling frequency (125, 250, 500 MHz), range (5, 30, 120 m) and radial speed (−15, 0, +15 m/s), the receiver processes a noiseless pair and three noisy conditions with five seeds each (17, 43, 113, 271, 997). Only the additive complex Gaussian noise is random. Each waveform uses the same standard normal draws across SNR levels, scaled to the specified power per sample. A blank SNR field denotes the noiseless condition. Errors are estimate minus reference at the start of the up ramp. The 1,296 rows include 48 rejected configurations, all at 120 m, 4 GHz and 125 MHz. At those settings even the static range contribution is about 64.04 MHz, beyond the 62.5 MHz positive complex Nyquist limit. Signed frequency checks precede acquisition. Rejections stay in the counts and do not contribute zero-valued errors.

| SNR per sample (dB) | Decoded / attempted | Range RMSE (mm) | Radial speed RMSE (mm/s) |
|---|---:|---:|---:|
| No added noise | 78 / 81 | 0.669 | 0.0826 |
| +10 | 390 / 405 | 0.676 | 0.0854 |
| −10 | 390 / 405 | 1.643 | 0.2483 |
| −20 | 390 / 405 | 5.019 | 0.7692 |

These are pooled RMS errors over valid cells and seeds. The isolated-peak estimator uses a Hann window, fourfold zero padding and parabolic interpolation in log magnitude. Range migration occurs over a pair, so the reference epoch matters even without noise. The [separate moving-scene study](../../reliability/chirps.json) uses a different target distribution and one fixed waveform.

## Rejection near the sampling limit

The independent check solves for the reflection time $t_r=(ct-R)/(c+v)$ from receive time $t$. Emission occurred at $t_e=2t_r-t$. Differentiating the phase of the delayed field gives the signed beat

$$
f_b(t)= f_{\rm laser}(t)-\frac{c-v}{c+v} f_{\rm laser}(t_e).
$$

The function uses the instantaneous optical frequencies of both fields. The published synthesizer instead evaluates the baseband phase derivative. A linear sweep and constant speed make the extrema occur at the endpoints of each retained ramp. We bisect over speed magnitude to locate the first point where either ramp reaches $|f_b|=f_s/2$. Both directions, three ranges and three sample rates give 18 limits for a 2 GHz sweep. All 18 probes at 99% of the respective magnitude decoded, and all 18 at 101% were rejected. At 250 MHz the receding limits were approximately 95.84, 90.67 and 72.06 m/s at 5, 30 and 120 m. The software rejects out-of-band synthesis. It cannot recover the true velocity from a folded observation. The Level 1 configurable velocity wrap is a separate statistical model.

## When can two reflectors be distinguished?

For two stationary reflectors in one footprint, we sum equal-magnitude complex fields before transforming either ramp. The nearer range is 30 m. Relative phase replaces the omitted constant optical and scattering phases and spans 16 uniformly spaced angles from 0 to $15\pi/8$. We retain 90% of each 50 µs ramp at 250 MHz. The unpadded range-bin spacing is $c/(2B\cdot0.9)$, or 83.28 mm at 2 GHz. The field sweep contains 336 combinations of bandwidth, separation and phase.

The diagnostic selects the two strongest local maxima in each signed power spectrum. Both ramps must have a valley at least 3 dB below the weaker maximum and at most 6 dB imbalance between maxima. Scoring also requires each maximum to lie within half an unpadded bin of its corresponding frequency after sorting. Truth is used only in this final score. The mask in the data table lists successes by phase index. These counts describe spectral separability under a chosen criterion. The normal single-reflector decoder still returns one range and one speed.

| Separation (bins) | Physical gap at 2 GHz (mm) | Successes at 1 GHz | At 2 GHz | At 4 GHz |
|---:|---:|---:|---:|---:|
| 0.5 | 41.64 | 0/16 | 0/16 | 0/16 |
| 1.0 | 83.28 | 1/16 | 0/16 | 0/16 |
| 1.5 | 124.91 | 3/16 | 3/16 | 3/16 |
| 2.0 | 166.55 | 5/16 | 5/16 | 5/16 |
| 2.5 | 208.19 | 16/16 | 16/16 | 16/16 |
| 3.0 | 249.83 | 16/16 | 16/16 | 16/16 |
| 4.0 | 333.10 | 16/16 | 16/16 | 16/16 |

The physical gap scales inversely with bandwidth in each row. The small difference at one bin also depends on the alignment of the tones with the sampled spectral grid. A precise estimate of one isolated peak therefore provides insufficient evidence for separating two nearby surfaces.

## Native footprint, measurements and timing

The [C++ edge experiment](../../OPTICS.md) uses a different approximation. It groups first hits from weighted sub-rays by signed frequency spans and averages frequencies by power. It assumes correct up/down association. The central pencil ray sees only the panel at 25 m. At 1 mrad half-angle 14 rays hit the near panel at 10 m and 19 hit the far panel. A separate [native unit test](../../../cpp_core/tests/test_optics.cpp) moves the far panel to 10.01 m and verifies one blended estimate strictly between the two true ranges. The numerical integration uses 33 sub-rays for each nonzero half-angle here. The discrete contributor count changes with quadrature and alignment, especially at the 0.05 mrad grazing boundary.

[Regression log](regression.txt) · [Detailed independent reconstruction](../../reliability/native-windows.json) · [Timing convention](../../IMU_PARITY.md)

We reran the Windows Release verification binary (32 tests), six published IQ tests, the independent six-case reconstruction and the 512-hit optical experiment. The two aggregate JSONs matched the archived bytes. The regression log removes the build-machine directory prefix from the GoogleTest banner. The three new grid tests check static and moving limits, rejection accounting and peak scoring. To repeat the native checks after a test-enabled C++ build, adjust executable paths for the generator in use and choose unused output paths.

~~~sh
build/p1_verification
python -B validation/check_native.py build/fmcw_dataset verify.json
build/fmcw_dataset --out sample --scene dynamic --trajectory slalom --frames 30 --rate 10 --level 0 --columns 180 --threads 1
python -B validation/chirps.py sample --count 512 --seed 42 --snr-db -10 --out iq.json
~~~

- Level 0 uses double precision for truth and single precision for point observations. The static analytic range checks produced maximum errors of 2.345 × 10⁻¹³ m and 1.809 × 10⁻⁶ m respectively. The rerun includes Doppler sign, rotating lever arms, moving surfaces, visibility, rolling acquisition, IMU specific force, angular rates, fourth-order integration and exact same-host thread comparisons. The separate verifier reconstructed 1,233,664 emissions and rejected all 15 deliberate data corruptions.
- Emission time equals scan origin plus ray offset plus synchronization shift. The observation stores the ray offset. IMU sampling uses a half-open interval on its physical clock. The Level 1 reporting offset changes the IMU stamp after sampling. The grid reconstruction includes −12 ms synchronization and +5 ms IMU reporting offsets. The two offsets affect different operations.
- The 100,000-point Level 1 moment test retained 80,154 observations under 20% dropout. Measured range and radial standard deviations were 0.03999 m and 0.20021 m/s, with correlation −0.65075 against the configured 0.04, 0.2 and −0.65. The test also checks both standardized sample means against zero.
- Each IQ pair occupies 100 µs and is processed offline on one chosen return. This excludes parallel receiver scheduling, laser phase noise, detector electronics and multipath. Absolute hardware accuracy, material calibration, beam-pointing errors and false-association rates require separate measurement references.
