# Availability statements and software metadata

## Data availability

The [FMCW-Sim v1.0.0-rc.2 research package](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2) accompanies the [benchmark sources](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2/benchmarks). The [long-route table](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/scores.csv) covers 18 assignments on three synthetic routes. A [separate Alpine Pass experiment](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/lap.json) used geometry alone over a complete 6.97 km lap. The [recorded-ray tables](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2/docs/p0) include per-seed simulation scores, aggregate measurements and confidence limits. The additional software benchmarks and sensitivity analyses are available in [the accompanying experiment directory](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2/docs/paper). Their experiment descriptions specify the inputs, units, random seeds and aggregation rules.

The recorded-ray experiments use the Aeva measurements, reference navigation solution and calibration files of [Boreas Road Trip](https://doi.org/10.1177/02783649261479362). Obtain these from the [dataset provider](https://www.boreas.utias.utoronto.ca/#/download) under its terms. The [replay instructions](../../docs/p0/README.md) identify the sequences and windows. Public checks recompute the aggregate comparisons. Repeating the per-return analysis and the resampling of time blocks requires the original data. Raw scans, pointwise residuals, empirical sampling banks and reference trajectories from Boreas Road Trip are excluded from the software archives.

## Code availability

FMCW-Sim source code and build instructions are available in the [project repository](https://github.com/Hsief/FMCW-simulator). The article uses [FMCW-Sim v1.0.0-rc.2](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2) with [build and research artifacts](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2). Project-authored software is distributed under the [MIT license](../../LICENSE). Scene assets, linked libraries, external estimators and recorded data retain their [respective terms](../../docs/paper/REDISTRIBUTION.md). The [interactive site](https://hsief.github.io/FMCW-simulator/next/) is a guide to the workflow. Use the archived code and experiment configurations for reproducible results.

## Metadata for the submission form

Verify the target tag and release downloads before submission. Transfer confirmed values into the current journal template. Remove these editorial instructions before submitting.

| Field | Entry |
|---|---|
| Software | FMCW-Sim |
| Article type | Original Software Publication |
| Research candidate | [v1.0.0-rc.2](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2), [distribution](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2) |
| Fixed odometry data | [b4c0692e64111a41e4591095cd61750981785635](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/scores.csv) |
| Long-term archive | [Record persistent identifier only after a successful deposit. Otherwise report that no archive DOI has been issued.] |
| Reproducible capsule | [Enter a verified capsule link if available, otherwise N/A] |
| Version control and support | Git, [issue tracker](https://github.com/Hsief/FMCW-simulator/issues), [confirmed support email if required] |
| License | MIT for project code. Consult the component notice register for other materials. |
| Languages | C++17, TypeScript, Python and supporting shell scripts |
| Platforms | Windows x64 and Linux x86-64 for native experiments. WebGL-capable browsers for interactive use. See the individual build and test records for platform coverage. |
| Core dependencies | CMake 3.20+, Eigen 3.4+, OpenMP for parallel tests. GoogleTest for C++ regression tests. |
| Research environment | Python 3.11 or 3.12 with NumPy 1.26.4 and SciPy 1.13.1 for recorded-ray reproduction. Figure scripts require Matplotlib. Individual odometry recipes specify ROS and estimator dependencies. |
| Browser build | Node.js 22 and Bun with [locked versions](../../bun.lock) |
| Documentation | [English](../../README.md), [Chinese](../../README.zh-CN.md), [measurement contract](../../docs/SPEC_CONTRACT.md), [recorded data](../../docs/REAL_INPUT.md), [external odometry](../../docs/EXTERNAL_ODOMETRY.md) |
| Authors and affiliations | [Use the approved byline, corresponding author, affiliations and contact details] |

Use the tagged source and archived data for citation. Confirm that the release resolves to the tested commit. GitHub Actions retention may expire.
