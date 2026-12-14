# v1.0.0 — 2026-12-14

- Add a dynamic urban traffic corridor with scripted vehicles and pedestrians.
- Save named browser scenes, export and import projects, and edit actor trajectories.
- Organize the bilingual documentation and provide reproducible mapping and multi-LiDAR examples.
- Build the web application and offline packages from the same `main` revision.

## Core platform and algorithm integrations

- Consolidate the simulator, C++ physics core, release experiments and moving-platform Doppler figures on main.
- Add genuine FMCW-LIO, Open3D Doppler-ICP and author Dynamic-ICP adapters with estimated trajectories and PLY maps.
- Distinguish browser, subprocess and offline ROS execution in the algorithm UI; enforce input compatibility and report actual artifacts.
- Build Windows x64, Ubuntu 22.04 x86_64 and standalone browser packages from one revision.
- Publish the main workbench at the root URL and redirect previous preview entry points.
- Provide complete Chinese and English menu-based HTML user manuals, including installation, driving, research, parameters and real upstream replay.

# Changes

## 1.0.0-rc.2 · 2026-12-13

Research candidate. Version labels here identify complete research distributions. The package manager and core build retain their component versions.

- Freeze a three-route experiment before estimation. Publish the full set of scores, estimator inputs by digest, continuous pose outputs, failure analysis and an extra 6.97 km circuit.
- Separate scaled point-to-plane and optical velocity experiments. Add optical ambiguity, two-reflector and footprint cases.
- Audit the recorded inputs and residual controls using an independent motion reader. Retain all 490 runs and five time-block lengths.
- Separate traversal and end-to-end performance. Add 27 browser settings, export probes, display clock checks and continuous monitoring.
- Provide a unified CPU replay, bilingual manuscript, source comparison and evidence register. Update notices for the standalone browser build.
- No changes to the public stable entry point, legacy data formats or core motion, sign and clock conventions.

## [1.0.0-rc.1](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.1)

Initial research preview with browser and desktop builds, independent native verification, measured-ray experiments and short paired odometry trials.
