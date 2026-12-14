<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

**An interactive FMCW LiDAR simulator and odometry research workbench.** Drive or fly a sensor platform, inspect range and signed radial velocity, record sequences, compare scanning patterns, and replay observations through reference or external estimators.

<p>
  <a href="https://hsief.github.io/FMCW-simulator/?lang=en">
    <img src="https://img.shields.io/badge/%E2%96%B6%20LAUNCH%20SIMULATOR-Open%20Online%20Sandbox-06B6D4?style=for-the-badge&logo=webgl&logoColor=white" alt="Launch Online Simulator" height="36" />
  </a>
</p>

<sub>Zero installation · Zero registration · Zero API keys · Automated GitHub Pages deployment</sub>

<p>
  <a href="https://github.com/Hsief/FMCW-simulator/stargazers"><img src="https://img.shields.io/github/stars/Hsief/FMCW-simulator?style=flat-square&color=22D3EE" alt="GitHub Stars" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/network/members"><img src="https://img.shields.io/github/forks/Hsief/FMCW-simulator?style=flat-square&color=38BDF8" alt="GitHub Forks" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><img src="https://img.shields.io/github/issues/Hsief/FMCW-simulator?style=flat-square&color=F97316" alt="GitHub Issues" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Three.js-PBR-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20CCD-F97316?style=flat-square" alt="Rapier3D" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p>
  <strong>English</strong> | <a href="README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p><a href="#run-the-workbench"><strong>Install</strong></a> · <a href="#your-first-drive-and-recording"><strong>First Drive</strong></a> · <a href="https://hsief.github.io/FMCW-simulator/tutorial/en/index.html"><strong>User Manual</strong></a> · <a href="https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0"><strong>Release v1.0.0</strong></a></p>

</div>

## Start here

**[English user manual →](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)**

[Launch the workbench](https://hsief.github.io/FMCW-simulator/?lang=en) · [Release v1.0.0](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [Setup guide](docs/getting-started.md) · [Issues](https://github.com/Hsief/FMCW-simulator/issues)

The complete manual is available in [English](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) and [简体中文](https://hsief.github.io/FMCW-simulator/tutorial/index.html), with matching chapters, controls, parameters, commands and figures. Its source entry is [`public/tutorial/en/index.html`](public/tutorial/en/index.html); a running local build serves it at `/tutorial/en/index.html`. This README is the starting point; the tutorial is the operating manual.

![Driving and recording in the running workbench](public/tutorial/images/driving-recording.jpg)

The browser application uses Three.js, Rapier and mesh raycasting. The repository also provides a **separate C++17 measurement generator** and Python replay/evaluation tools. The browser does not run the native C++ engine. Development and documentation use `main`; `v1.0.0` identifies the release source.

## Run the workbench

### Download a release

Choose an asset from the [release page](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0):

| Package | Contents |
| --- | --- |
| `FMCW-Sim-Windows-x64.zip` | Windows native tools, local web application and replay/integration scripts |
| `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04+ x86_64 native tools, local web application and scripts |
| `FMCW-Sim-Web.zip` | Local web application and launcher; no native generator or upstream algorithm environment |
| `FMCW-Sim-Integrations.zip` | Adapters and replay scripts; upstream dependencies are installed separately |
| `FMCW-Sim-Algorithm-Evidence.zip` | Release integration checks and their recorded outputs |

Extract the **whole archive**. Use Python 3.11+ for the local launcher: double-click `start.cmd` on Windows, or run `python3 start.py` on Linux/macOS. Open the printed address, normally `http://127.0.0.1:3000/`, and keep the terminal open. Serve the simulator over HTTP rather than opening `index.html` directly.

Windows native tools need the Microsoft Visual C++ x64 runtime. Linux native tools need `libgomp1` and `libstdc++6`; no native macOS binary is supplied. Check `REVISION.txt`, `BUILD-SOURCES.txt` and `SHA256SUMS.txt` to identify the source and downloaded artifacts. The web package can run on macOS with its local launcher.

### Run from source

Install Node.js 22.12+ and Bun, then:

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000/`. To reproduce the release, run `git checkout v1.0.0` before installing dependencies. Use `bun run build` for a production bundle and `bun run preview` to inspect it. The development server listens on local network interfaces; `bunx vite --port 3000 --host 127.0.0.1` restricts it to this computer.

For native generation, follow the [C++ build guide](cpp_core/README.md). A packaged executable can generate a small sequence with:

```bash
bin/fmcw_dataset --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample
```

Use `bin/fmcw_dataset.exe` on Windows and choose an output directory that does not already exist. The native output contains observations, calibration, IMU and separate reference files; see the [research kit](docs/RESEARCH_KIT.md).

## Your first drive and recording

1. Open the workbench and wait for the default Bistro scene. Click a non-input area and make sure the simulation is running.
2. Drive with `W/A/S/D`. Watch the speed and position change, then enable the point-cloud or blind-driving view.
3. Click **Rec / 采集**, drive a short segment, and click **Stop / 停止**.
4. Download **Complete 4D sequence** from Save, or use **Research → Datasets**. Keep the resulting `.fmcw4d.json` archive.
5. Open **Research → Sensors** to change a preset, or **Algorithms / Benchmarks** to replay the recorded observations.

| Input | Action |
| --- | --- |
| `W/S` or `↑/↓` | Accelerate; brake/reverse |
| `A/D` or `←/→` | Steer |
| `Space` | Brake |
| `E/Q` | Ascend/descend for the UAV |
| `C` | Cycle driving camera views |
| `R` | Reset the carrier; blocked during recording |
| `Esc` | Leave driving and pause in Research mode |
| `Alt+K` | Pause and open Quick Actions; resume explicitly after closing |

Typing into a field, an open dialog or loss of window focus suppresses driving keys. Use the menus for free camera, scene/carrier selection and Research mode. The tutorial covers gamepad controls, panel resizing, playback and challenges.

## What is available

| Area | Current functionality |
| --- | --- |
| Worlds and carriers | **21 scenes** and **6 carrier models**: mapping car, UAV, rover, handheld scanner, quadruped and backpack; dynamic actors, editable objects and collision inspection |
| Sensor design | **14 presets**, including Custom, and **11 scan mechanisms**; FMCW/ToF modality, timing, range, noise and mounting parameters; synchronized A/B comparison |
| Observation views | Live and accumulated point clouds, Doppler colors, trajectories, inspection tools and selected-echo FMCW signal analysis |
| Datasets | Recording, local recovery, complete archives, point/trajectory imports and exports, frame playback and reference availability checks |
| Algorithms and experiments | Seven browser reference estimators, external adapters, shared-input batch evaluation and exportable reports |
| Project tools | Scene editing, project configurations, compact share links, native schedule export and reproducible motion captures |

Research mode has Simulation, Sensors, Datasets, Algorithms, Benchmarks, Bridge/Export and Docs views. Some advanced labels remain in Chinese. Detailed controls are in the [tutorial](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html).

![Sensor designer in the running workbench](public/tutorial/images/sensor-designer.jpg)

### Motion, Doppler and scanning

FMCW returns contain **signed radial velocity**, derived from the hit point's motion relative to the moving sensor optical centre, projected onto the beam direction. With the default sign convention, approaching returns are blue, near-zero returns white, and receding returns red. The main/capture view uses a fixed **−6 to +6 m/s** color range; display saturation does not truncate stored velocities. ToF returns use a neutral color because ToF provides **no measured Doppler**.

A stationary wall can have nonzero Doppler when the platform moves. A moving object can have little radial velocity when its motion is nearly perpendicular to the beam. Read the [coordinate and measurement contract](docs/SPEC_CONTRACT.md) before comparing estimators or importing data.

The scan catalog includes mechanical spinning, raster, bidirectional raster, MEMS Lissajous, Risley prism, oscillating mirror, rotating polygon, conical/Palmer, flash array, adaptive ROI and custom schedules. Presets with manufacturer-style names are configurable approximations, not calibrated replicas of commercial sensors. See [sensor design](docs/sensor-designer.md), [scan patterns](docs/scan-patterns.md) and the [motion-capture guide](docs/DOPPLER_MOTION_FIGURE.md).

## Data modes A–E

| Mode | Input and operation | Reference interpretation |
| --- | --- | --- |
| **A — Real replay** | Replay imported or recorded observations | External ground truth only when supplied; otherwise unavailable |
| **B — Real perturbation** | Apply controlled perturbations to imported observations | Retains the source reference availability; experimental workflow |
| **C — Reconstruct/rescan** | Reconstruct a surfel world from observations and simulate a new scan path | Synthetic reference inside the reconstructed world |
| **D — Mixed reality** | Add simulated dynamic objects to a reconstructed world and rescan | Synthetic reference for that rescan; experimental workflow |
| **E — Synthetic simulation** | Generate observations from a simulated scene and trajectory | Simulator reference, kept separate from estimator observations |

Modes C/D do not create external real-world ground truth. Metrics requiring a missing reference are **N/A**, not zero. See [datasets](docs/datasets.md) and [real-input evaluation](docs/REAL_INPUT.md).

## Algorithms: three upstream integrations and seven references

The three integrations below invoke their actual upstream implementations. Install their dependencies separately and follow [`integrations/README.md`](integrations/README.md) for pinned environments, calibration requirements and complete commands.

| Integration | Implementation used | Execution and common output |
| --- | --- | --- |
| **Doppler-ICP / DICP** | Official [Open3D 0.19.0](https://github.com/isl-org/Open3D/tree/v0.19.0), implementing [Aeva's Doppler-ICP](https://github.com/aevainc/Doppler-ICP) | Python NDJSON adapter; estimated optical-centre TUM and accumulated PLY |
| **Dynamic-ICP** | Authors' [JMUWRobotics/Dynamic-ICP](https://github.com/JMUWRobotics/Dynamic-ICP/tree/4e01713e6c74df20dd1ce9c7bebad268f1f96168), pinned `4e01713` | Python NDJSON adapter using the authors' NumPy backend; estimated TUM and accumulated PLY |
| **FMCW-LIO** | Authors' [IMRL/FMCW-LIO](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e), pinned `5c21d1b` | Offline ROS **1 Noetic** replay with IMU; estimated optical-centre TUM and postprocessed PLY |

DICP and Dynamic-ICP provide consecutive registration/odometry. The common PLY writer accumulates observations at estimated poses; it does not add loop closure or guarantee a globally consistent static map. FMCW-LIO has its own mapping component, while the common exported PLY is a documented postprocessing product. All three operate on **FMCW LiDAR**, not microwave radar.

The **seven browser reference implementations** cover point-to-point ICP, point-to-plane ICP, Doppler ego velocity, joint geometry/Doppler estimation, dynamic rejection, LiDAR/IMU fusion and submap/loop pose-graph estimation. They are project implementations, distinct from the named upstream methods. Template or reserved registry entries are not additional installed algorithms.

The external interface passes observations and nominal calibration, excluding reference poses and object labels. Browser batch comparisons initialize the reference solvers from the same first-frame reference pose, then estimate subsequent motion from observations; the initial pose is not an estimated result. Check the [integration validation record](integrations/validation.json) for tested scope. Software integration checks are not a general accuracy benchmark.

## Save the right file

| File or location | What it preserves |
| --- | --- |
| `.fmcw4d.json` | Complete recorded sequence: observations, IMU, calibration, separate references/labels and any stored estimates |
| `.fmcwproj.json` | Project settings and supported scene configuration; **not** a recorded measurement sequence or an exact live-state snapshot |
| `#share=…` URL | Compact configuration; not a dataset or a complete project backup |
| PCD / PLY / CSV / BIN | Point-data exchange through the relevant import/export tools; fields vary by format |
| TUM / IMU CSV | Trajectory or inertial-data exchange; estimated and reference trajectories have different roles |
| Browser IndexedDB | Local recordings under the current browser profile and site origin; clearing site data removes them |
| Native output directory | `obs.csv`, `imu.csv`, `config.json` and separate reference/scene files; see the research kit |
| `outputs/<run>/` | Typical external-run destination for estimated trajectories, maps and manifests |

Download the full archive before moving to another computer or clearing browser data. `localhost`, `127.0.0.1` and the hosted site have separate storage. Preserve imported model assets separately; project JSON does not guarantee complete mesh/texture round trips. See the [data-format guide](docs/datasets.md).

## Validation and reproducibility

Use the [data-validity guide](docs/reliability/README.md) before interpreting results. Synthetic consistency tests establish behavior for their tested fixtures; they do not establish real-sensor fidelity or universal Doppler accuracy improvements. Retained experiments include drift, degeneracy and mixed outcomes.

```bash
bun run lint
bun run test
bun run build
python3 bridge/test_bridge.py
```

| Evidence | Entry points |
| --- | --- |
| Measurement conventions and independent checks | [Contract](docs/SPEC_CONTRACT.md) · [Parity](docs/PARITY.md) · [IMU timing](docs/IMU_PARITY.md) · [Held-out validity](docs/DATA_VALIDITY.zh-CN.md) |
| Reproduction and controlled experiments | [P0 reproduction](docs/p0/README.md) · [Controlled interventions](docs/CONTROLLED.md) · [CPU replay](benchmarks/README.md) |
| External estimation | [Official FMCW-LIO study](docs/OFFICIAL_LIO.md) · [External odometry](docs/EXTERNAL_ODOMETRY.md) · [Upstream integration checks](integrations/validation.json) |
| Long runs and performance | [Uninterrupted odometry](docs/paper/long/README.md) · [Native performance](docs/SITE_PERFORMANCE.md) · [Web measurements](benchmarks/web/README.md) |
| Evidence boundaries | [Claim/evidence index](docs/paper/CLAIM_EVIDENCE_MATRIX.md) · [Validation and outstanding work](docs/VALIDATION.zh-CN.md) |

The native and browser runtimes have their own fixtures, clocks and implementations. A shared nominal beam schedule is not a claim that every runtime or sensor mode produces identical data. Follow the linked protocol for each comparison.

## Scope and limitations

- Scene geometry, return strength, noise and optical models are synthetic or approximate. No commercial instrument has been fitted as a calibrated digital twin.
- The signal inspector analyzes selected echoes; it is not a full-scene coherent wave-optics solver. Physics update frequency is not a display frame-rate guarantee.
- Reconstruction/rescanning and some external interfaces remain experimental. A registry entry for a reserved accelerator or a simulator connector does not establish a working connection.
- Imported trajectories need consistent frames, timestamps and calibration. Missing reference data prevents reference-based accuracy scoring; a successful estimator process is not evidence of accurate motion.
- Browser-local storage, long recordings, external model serialization and available rendering backends have practical limits described in the tutorial and [troubleshooting](docs/troubleshooting.md).

## Explore further

[Scene and carrier packs](asset_packs/README.md) · [Carrier models](docs/CARRIERS.md) · [Mountain routes](docs/HILL_ROUTES.md) · [Five XL sites](docs/XL_SITES.md) · [Native mesh import](docs/SITE_IMPORT.md) · [Developer guide](docs/INTEGRATION.md)

Try [Cloud Pass](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1&lang=en), [Pine Creek](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1&lang=en) or the [XL city](https://hsief.github.io/FMCW-simulator/?scene=urban_xl&lang=en). Mountain routes use adapted open route coordinates and synthetic terrain; their geometry and provenance are documented above.

## License and attribution

Project code is [MIT licensed](LICENSE). Dependencies and assets retain their own terms: the Bistro derivative requires [Amazon Lumberyard/ORCA attribution under CC BY 4.0](public/assets/bistro/ATTRIBUTION.md); listed Poly Haven assets use CC0; adapted mountain-route coordinates retain the upstream MIT notice. Project scene/carrier packs and upstream algorithm dependencies have their own included notices.

Read the [resource and dependency notices](docs/RESOURCES.md) and [asset manifest](assets/manifest.json) before redistribution. Keep upstream credits with the content. Contributions are welcome through [CONTRIBUTING.md](CONTRIBUTING.md); report reproducible issues with the version, scene, sensor settings and relevant archive or logs.
