# Observation-only inputs for external estimators

Run on the trusted evaluator's machine using Python 3.9+ and the standard library. Each invocation takes a native v1 sequence and creates one fresh, separate directory. Choose opaque trial identifiers unrelated to the scene, trajectory, condition or reference. Share only the contents of one completed directory per trial.

```sh
python validation/blind.py SOURCE delivery/01 --sensor fmcw
python validation/blind.py SOURCE delivery/02 --sensor tof
python -m unittest discover -s validation -p test_blind.py -v
```

| File | Contents |
| --- | --- |
| `obs.csv` **or** `tof.csv` | Exact selected observation bytes, including the existing frame, ray, ring and relative timing fields. Only FMCW contains Doppler. |
| `imu.csv` | Exact reported timestamps, specific force in m/s² and angular rates in rad/s. |
| `config.json` | Native v1 subset with frame count and period, scan and IMU rates, axes, nominal T_BL and, for FMCW only, sign. |
| `manifest.json` | Blind schema, modality, row counts and SHA-256 hashes of the three files above. |

Use the manifest as a completion marker and verify the file set and digests before running. Keep a separate trusted copy of the manifest. A hash without a trusted reference cannot authenticate a submission. Full-dataset tools that require truth or simulation parameters must run separately in the evaluator context. Missing simulator settings are withheld, not zero-valued. The native ToF file is the paired geometry-only observation stream.

## Time and inclusion policy

The blind nominal LiDAR time in seconds is `frame * frame_period + dt_scan`. Native `--sync` shifts both physical beam times and the physical half-open window used to select IMU ticks. IMU ticks lie on a common zero-epoch grid. `--imu-offset` then shifts reported IMU timestamps only. Neither injected parameter is written. No stamp is recentered, reconstructed or corrected. Negative timestamps can be legitimate. Changing either setting can alter apparent alignment. A sync sweep is not a pure IMU clock ablation.

The validator checks the original IMU grid and count to 1 ns using private settings. It rejects invalid rotations, nonnumeric or nonfinite measurements, mismatched or extra columns, invalid identifiers, duplicate rays, inconsistent XYZ and range, and beam times outside the nominal scan. Native output can contain missing beams or completely empty scans. Frame count is preserved. Beam order follows ray ID and can differ from time order on custom schedules. An offset rounded by the producer to the excluded upper endpoint fails validation. The exporter never clamps it. Only the selected sensor stream is read.

## Isolation boundary

The exporter prevents accidental transfer via filenames and metadata. It does not sandbox an estimator. Run untrusted code with only the selected directory mounted read-only at a neutral path, a separate writable output, no network, no host credentials, no host or evaluator process access and no source, sibling trial, reference or manifest mapping mounted. Score outputs only after collection. Never share the source parent, shell commands containing private names, or path-bearing logs.

Use trusted, immutable, local inputs and a private destination parent. Overwrites, nested exports and linked input files are refused. This is not a defense against concurrent filesystem manipulation, arbitrary mount aliases, or covert data in valid numeric observations. Measurement values, timing, point counts, dropped rays and repeated hashes can still reveal information about the simulation. Strict statistical blindness cannot be guaranteed. Validation stages bytes in a private temporary directory. Provide space for two copies and discard incomplete output after an I/O failure.

## Local verification

Both modalities exported 415,437 observations and 3,000 IMU rows from a 150-frame slalom. A separate 35-frame, 7 Hz Level 1 run with −12 ms physical sync and +5 ms IMU reporting offset exported 96,036 observations and 1,000 IMU samples per modality. The paired IMU digests matched in each run. Synthetic tests include invalid fields, clocks, mounting calibration, overwrite attempts and byte preservation. No OS-level sandbox was exercised.
