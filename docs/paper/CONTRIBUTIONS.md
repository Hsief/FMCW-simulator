# Scope of the software contribution

[Related work and evidence](RELATED_WORK.md) · [Feature matrix](FEATURE_COMPARISON.csv)

**Research question.** Which properties of a Doppler LiDAR observation must a synthetic stream preserve to support a particular motion-estimation experiment?

## 1. Trace each return from emission to observation

FMCW-Sim evaluates an optical centre, its velocity, the nearest visible surface and the velocity of its material point at a common firing time. An IMU is sampled on the same research clock. The native path generates large geometric datasets. A selected hit can be propagated through a signed, complex up/down-chirp receiver model offline. An independent implementation reconstructs reference cases and checks corruptions of geometry, timing, labels and the observation channel.

MVSim already supplies timed surveys and inertial streams. HELIOS++ addresses full-waveform ranging. The openMSL model and MitsubaOHD demonstrate prior optical signal modelling. The software contribution here is the verifiable link between an individual firing and the inputs used by a motion estimator. The rigid-body projection is established kinematics. The point-source receiver model has a narrower scope than optical transport or a hardware-calibrated sensor.

**Evidence.** See the [clock comparison](../IMU_PARITY.md), [hand-checkable rays](../reliability/hand_check.py), [native checks](../reliability/native-windows.json) and [optical receiver](../CHIRPS.md).

## 2. Change the measurement structure under explicit controls

The recorded-ray workflow preserves measured geometry, covariates and timestamps. It compares independent and structured residual samplers and checks exact equality of the empirical residual multiset during each within-scan permutation. The intervention changes which beam receives each simulated residual. It therefore changes associations with direction, firing order and signal covariates together. A separate synthetic workflow changes geometric support along a prescribed route while holding sensor motion fixed.

The comparison shows why matching the residual histogram alone cannot ensure the same response to robust weighting. The position of individual residuals in the observation matrix matters. The [prespecified application criterion](../reliability/P0.zh-CN.md) combines direction and a bound on the effect gap. No tested window–condition combination met that criterion. Real residuals include moving targets, timing and reference error. The result applies to the evaluated velocity solver on recorded ray support.

**Evidence.** See the [two-stage study](../p0/RESULTS.zh-CN.md), [block-length sensitivity](residuals/README.md) and [per-seed arithmetic check](../examples/check_p0.py).

## 3. Connect interchangeable inputs to reproducible external evaluation

The web workbench exports scanning tables and selected route geometry. The C++ simulator evaluates prescribed trajectories. Python tools check files and expose only the selected observations and nominal calibration to external estimators. Paired FMCW-LIO trials preserve identical message bytes and alter the upstream Doppler mode. Geometry-only registration supplies a separate baseline with different information. Initial-pose alignment preserves accumulated drift.

This workflow makes a controlled comparison repeatable without an algorithm-specific simulator. Differences in translation and rotation remain visible. Identical inputs isolate a mode switch affecting multiple estimator components, so the result cannot identify a particular implementation update as the cause.

**Evidence.** See [observation-only export](../../validation/BLIND.md), [external replay](../OFFICIAL_LIO.md), [recorded-ray reproduction](../p0/README.md) and [release asset notices](../RESOURCES.md).

## Recommended framing

Describe the work as an open experimental framework joining time-resolved measurement generation, independent verification and controlled downstream tests. Prior art supports neither a blanket priority claim nor an inference of superior accuracy from a count of features. Numerical agreement, synthetic estimator behaviour, hardware comparison and cross-device transfer should remain separate claims.
