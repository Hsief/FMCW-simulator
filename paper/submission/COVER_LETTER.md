[Date of submission]

Editors, *SoftwareX*

Dear Editors,

Please consider **FMCW-Sim: An Open-Source Simulation and Benchmarking Framework for Doppler LiDAR and LiDAR-Inertial Odometry** for publication as an Original Software Publication.

A developer testing Doppler odometry needs to know which surface a beam reached, how the sensor and that surface moved at the firing time, and which measurements reached the estimator. FMCW-Sim lets the developer reconstruct this sequence, change one experimental condition and replay the resulting observations. A browser workbench supports interactive experiments. A C++17 generator and Python tools support headless runs, independent checks and evaluation with the reference trajectory kept outside the estimator.

Two applications illustrate the value of this workflow. On an uninterrupted 1.045 km tunnel route, enabling the published FMCW-LIO Doppler mode reduced trajectory error under both tested input conditions. Endpoint drift still exceeded 10% of travel. On the 1.074 km mountain route, the same switch increased trajectory error in both cases. In a separate experiment on recorded rays, we reassigned simulated residuals within each scan. Every residual histogram stayed identical, yet the gain from robust velocity estimation changed. Researchers can use these controls to determine which properties of the data matter for their own estimators.

The software is available at [the project repository](https://github.com/Hsief/FMCW-simulator). The accompanying [research candidate v1.0.0-rc.2](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2) includes [versioned source](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2) and [long-route evidence](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/scores.csv). The public examples include a small CPU-only measurement check and synthetic observation streams. The recorded-ray analysis uses Boreas Road Trip data distributed by its providers.

[Confirm author approval, originality and exclusive consideration. Disclose any related manuscripts, preprints, prior versions and relevant editorial correspondence.]

Thank you for considering our manuscript.

Yours sincerely,

[Corresponding author’s full name]
[Department, institution and postal address]
[Institutional email and ORCID, if provided]
