<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

[Release v1.0.0](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [Open the workbench](https://hsief.github.io/FMCW-simulator/) · [CPU replay](benchmarks/README.md) · [Uninterrupted odometry](docs/paper/long/README.md) · [Evidence index](docs/paper/CLAIM_EVIDENCE_MATRIX.md)

**Unified release** · [Run the Windows kit](docs/VERIFIED_KIT.zh-CN.md) · [Physical model](docs/CHIRPS.md) · [Reproduce the experiments](docs/p0/README.md) · [Interactive tutorial](https://hsief.github.io/FMCW-simulator/tutorial/)

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

*An interactive 4D LiDAR simulation sandbox & SLAM research workbench — play instantly in your browser or benchmark full 4D Doppler LiDAR-inertial pipelines.*

<p>
  <a href="https://hsief.github.io/FMCW-simulator/">
    <img src="https://img.shields.io/badge/%E2%96%B6%20LAUNCH%20SIMULATOR-Open%20Online%20Sandbox-06B6D4?style=for-the-badge&logo=webgl&logoColor=white" alt="Launch Online Simulator" height="36" />
  </a>
</p>

<sub>Zero installation · Zero registration · Zero API keys · Automated GitHub Pages deployment</sub>

<p>
  <a href="https://github.com/Hsief/FMCW-simulator/stargazers"><img src="https://img.shields.io/github/stars/Hsief/FMCW-simulator?style=flat-square&color=22D3EE" alt="GitHub Stars" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/network/members"><img src="https://img.shields.io/github/forks/Hsief/FMCW-simulator?style=flat-square&color=38BDF8" alt="GitHub Forks" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><img src="https://img.shields.io/github/issues/Hsief/FMCW-simulator?style=flat-square&color=F97316" alt="GitHub Issues" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Three.js-PBR%20%2B%20CC0-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20CCD-F97316?style=flat-square" alt="Rapier3D" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p>
  <strong>English</strong> | <a href="README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <a href="#play-mode--research-mode"><strong>Dual Mode</strong></a> ·
  <a href="#6-interactive-4d-lidar-challenges"><strong>Challenges</strong></a> ·
  <a href="#physics-based-world--collision-dynamics"><strong>Physics &amp; CCD</strong></a> ·
  <a href="#lidar-sensor-designer--comparison"><strong>Sensor Designer</strong></a> ·
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="#documentation"><strong>Docs</strong></a>
</p>

</div>

## Unified simulator on main

**Before testing a new algorithm, read the [data validity and reproduction guide](docs/reliability/README.md).** The built-in native measurements can be checked against a second implementation. The tested statistical model did not reproduce the magnitude of the improvements measured on real Doppler data. Run `python docs/reliability/hand_check.py` to verify both six-ray examples without simulator dependencies. See the [held-out evaluation](docs/DATA_VALIDITY.zh-CN.md).

**Research validation** · [Chinese evidence report](docs/SOFTWAREX_PILOT.zh-CN.md) · [Native 6-DoF tracks](docs/NATIVE_TRAJECTORY.md) · [Shared mountain meshes](docs/SITE_IMPORT.md) · [IMU clocks](docs/IMU_PARITY.md)

- [Real data protocol](docs/REAL_INPUT.md) and [held-out errors](docs/RESIDUAL_PILOT.zh-CN.md) cover six short Boreas-RT windows. Conditional resampling reduced marginal distribution distance while underestimating tail risk and equivalent velocity disturbances.
- [Official FMCW-LIO](docs/OFFICIAL_LIO.md) ran 12 matched pairs. Translation improved consistently in the extruded tunnel while rotational RPE worsened. Street ATE effects varied. [KISS-ICP and Open3D](docs/EXTERNAL_ODOMETRY.md) show substantial drift on a sparse mountain sequence.
- [Controlled interventions](docs/CONTROLLED.md) isolate translation-only mechanisms. [Native performance](docs/SITE_PERFORMANCE.md) and [chase camera measurements](docs/CHASE_VIEW.md) separate data generation from display timing.

[Drive Cloud Pass · 6.97 km](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1&lang=en) · [Drive Pine Creek · 4.36 km](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1&lang=en) · [Terrain, data provenance and checks](docs/HILL_ROUTES.md) · [Live screenshots](https://github.com/Hsief/FMCW-simulator/actions/runs/49107576916/artifacts/16674165069)

The two banked loops use adapted open route coordinates with synthetic elevations. Click the profile to start at a crest or dip. Finish recording before changing position. Use WASD for manual control.

[Drive the XL city](https://hsief.github.io/FMCW-simulator/?scene=urban_xl&lang=en) · [Five XL sites, circuits and geometry checks](docs/XL_SITES.md)

[Validation and outstanding work (中文)](docs/VALIDATION.zh-CN.md) · [T04 mesh parity](docs/SITE_PARITY.md)

The online workbench is built from `main`. This release includes the interactive Three.js/Rapier simulator, a separate C++17 measurement library and the Python evaluation kit. Use **Alt+K** to pause, switch views, download the active frame’s nominal beam schedule or inspect a native report. For English navigation append `?lang=en` to the local URL. Some advanced views still use Chinese labels.

| Task | Entry point |
| --- | --- |
| Drive through the street or try the overhead wire course | [Studio guide (中文)](docs/STUDIO.zh-CN.md) · [T04 geometry and probes](docs/SITES.md) · [Motion models](docs/CARRIERS.md) |
| Build and exercise the C++ engine | [Build](cpp_core/README.md) · [Windows package](docs/WINDOWS.md) · [Conventions](docs/SPEC_CONTRACT.md) |
| Generate measurements and score an external estimator | [Research kit](docs/RESEARCH_KIT.md) · [Synthetic study](docs/NATIVE_EXPERIMENTS.md) |
| Understand uncertainty | [Level 1](docs/MEASUREMENT.md) · [Experimental optics](docs/OPTICS.md) |
| Reproduce the validation | [Development guide](docs/INTEGRATION.md) · [Parity](docs/PARITY.md) · [Native benchmark](docs/NATIVE_BENCH.md) · [Resource notices](docs/RESOURCES.md) |

The CLI operates on independent test fixtures. The exchange transfers one nominal scan schedule, with its ordering and offsets. Historical web IMU timing and gravity differ from native P1. The tests describe synthetic behavior. There is no fitted digital twin of a physical instrument.

## Web preview with six carrier models and 21 scenes

[Carrier and scene guide](asset_packs/README.md) · The vehicle menu now includes a mapping car, hexacopter, rover, handheld scanner, quadruped and backpack. Three additional textured meshes cover a parking garage, logistics warehouse and freight yard. Each contributes geometry to scanning, physics and batch evaluation. Open the online workbench or run `main` locally. T04 adds a fourth site with a covered section, industrial yards and suspended cables.

[Setup and screenshots (中文)](docs/research-workflow.md) · [Data storage and formats](docs/datasets.md) · [External algorithms](docs/algorithm-integration.md)

The unified `main` version starts in Bistro and includes recoverable recordings, portable archives, external replay and shared-input benchmarks. The old `/next/` address redirects to the same deployment.

[![Bistro driving view](docs/media/screenshots/bistro-drive.jpg)](docs/research-workflow.md)

The synthetic street is derived from Amazon Lumberyard Bistro under [CC BY 4.0](public/assets/bistro/ATTRIBUTION.md). The screenshot was captured using software rendering. The city demos below use the optional Large City preset.

---

## Live Interactive Sandbox

> *All screenshots and animations below are captured directly from the live running FMCW-Sim application.*

<div align="center">
  <img src="docs/media/play-mode-sandbox.png" alt="FMCW-Sim Play Mode Full-Screen 4D LiDAR Driving Sandbox" width="100%" />
  <br />
  <sub><strong>Play Mode:</strong> Full-screen 120 Hz Rapier3D driving in a 5×5 km city powered by bundled CC0 Poly Haven PBR textures, glTF street lamps/barriers, and HDRI lighting — with live 4D Doppler spectrum, tactical minimap, 1-click data recording/export, and seamless switch to Research Mode.</sub>
</div>

<br />

<div align="center">
  <img src="docs/media/hero-demo.gif" alt="FMCW-Sim Live Driving, 4D FMCW Scanning, and Real-Time SLAM" width="100%" />
  <br />
  <sub>Real-time 4D Doppler FMCW scanning and live SLAM trajectory tracking while driving through urban traffic.</sub>
</div>

---

## Play Mode & Research Mode

Switch seamlessly between an immediately playable **driving-game sandbox** and a full **scientific SLAM studio** without losing your active scene or sensor state:

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/blind-driving.png" alt="Pure Point-Cloud Blind Driving Mode" width="100%" />
      <br />
      <strong>Pure Point-Cloud Blind Driving</strong>
      <br />
      <sub>Hide all 3D world geometry and navigate purely by real-time 4D Doppler LiDAR rings, concentric 10/25/50/80 m radar range markers, and live SLAM trajectories.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/dual-lidar-compare.png" alt="Live Dual-LiDAR Side-by-Side Comparison" width="100%" />
      <br />
      <strong>Live Dual-LiDAR Comparison (FMCW vs ToF)</strong>
      <br />
      <sub>Run two independent physical raycasters side by side in real time — compare 4D FMCW Doppler against conventional 905 nm ToF (strictly zero Doppler) or different scan patterns.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/play-mode-save.png" alt="Live Data Recording and One-Click Local Export" width="100%" />
      <br />
      <strong>Live Data Collection &amp; One-Click Export</strong>
      <br />
      <sub>Hit <strong>Rec</strong> while driving or flying to capture synchronized 4D LiDAR + IMU + physics ground truth, then save directly as <code>.fmcw4d.json</code>, <code>.pcd</code>, <code>.csv</code>, <code>.tum</code>, IMU <code>.csv</code>, or reproducible <code>#share=...</code> URLs.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/sensor-ab-compare.png" alt="Research Mode Sensor Designer Sync Compare A/B" width="100%" />
      <br />
      <strong>Research Mode &amp; Sync Scan Pattern A/B</strong>
      <br />
      <sub>Full scientific workbench preserved: 11 physical scan mechanisms with synchronized A vs B FOV coverage curves, single-echo FMCW Radix-2 FFT, 7 built-in SLAM solvers, Dataset Center, Batch Benchmarks, and Python/C++/ROS2 bridge.</sub>
    </td>
  </tr>
</table>

---

## 6 Interactive 4D LiDAR Challenges

All challenges compute **real physical metrics** (actual driven distance, real voxel exploration coverage, real Rapier3D collision counts, and live SLAM ATE RMSE — zero fabricated scores):

| Challenge | World & Carrier | Real Physical Objective |
|---|---|---|
| **Blind Driving** | Large City · Vehicle | World mesh hidden — reach checkpoints driving purely by live 4D Doppler point clouds |
| **SLAM Loop Challenge** | Large City · Vehicle | Complete a closed urban loop and evaluate real SLAM ATE drift & loop closure |
| **Tunnel Escape** | Long Tunnel · Vehicle | Traverse a geometrically degenerate tunnel relying on 4D Doppler ego-velocity |
| **Drone Exploration** | UAV 3D Airspace · 6-DOF UAV | Fly in full 6-DOF around rooftops & canyons to maximize real voxel exploration coverage |
| **Mapping Challenge** | Industrial Port · Vehicle | Scan and map target spatial grid coverage within a strict time limit |
| **Sensor Challenge** | Expressway · Vehicle | Switch live between Spinning, MEMS, Risley, and Flash presets on the same route |

---

## Physics-Based World & Collision Dynamics

FMCW-Sim is driven by **120 Hz Rapier3D rigid-body physics** (`dt = 1/120 s`), swept **Continuous Collision Detection (CCD)**, and strict **Visual Mesh === Collision Mesh === LiDAR Mesh** consistency:

- **Rigid-Body & Vehicle Dynamics** — Ackermann steering, longitudinal drive/brake forces, tire lateral grip, surface friction, and slope pitch/roll response (`WASD`, `Space`, Gamepad API, 5 camera modes: `1st`, `3rd`, `LiDAR`, `Free`, `Top`).
- **6-DOF UAV Dynamics** — Full aerial thrust, altitude hold, yaw control, and selectable collision policies (`stop` / `bounce` / `crash_fall` / `abort`).
- **Continuous Collision Detection (CCD)** — Prevents high-speed pass-through against thin `0.25 m` walls, highway guardrails, moving traffic, and chunk boundaries.
- **Sensor–Physics Synchronization** — 4D FMCW raycasting, per-point radial Doppler velocity, and 200 Hz 6-axis IMU streams are driven directly by the live Rapier3D state.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/wall-collision.gif" alt="Frontal Wall Collision & Contact Response" width="100%" />
      <br />
      <strong>Frontal Wall Collision</strong> · <sub>Real impulse response (<code>pen = 0.0 cm</code>) with contact points and zero pass-through.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/high-speed-ccd.gif" alt="High-Speed Thin-Wall CCD Anti-Tunneling" width="100%" />
      <br />
      <strong>High-Speed Thin-Wall CCD</strong> · <sub>30 m/s impact against a <code>0.25 m</code> wall with zero tunneling.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/bridge-driving.gif" alt="Passable Overpass Bridge Over and Under" width="100%" />
      <br />
      <strong>Passable Overpass (Over &amp; Under)</strong> · <sub>Exact non-convex Trimesh collision for ramps, decks, and underpasses.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/collision-debug.gif" alt="Live Physics Collider & Contact Debug Overlay" width="100%" />
      <br />
      <strong>Live Collider &amp; Contact Debug</strong> · <sub>Inspect OBB boxes, emerald Trimesh triangles, and live contact manifolds.</sub>
    </td>
  </tr>
</table>

> See all 9 live physics verification GIFs (vehicle-to-vehicle impact, guardrail scrape, mountain terrain, UAV crash, Doppler braking) in **[`docs/physics-simulation.md`](docs/physics-simulation.md)**.

<details>
<summary><strong>View 3D Geometry Consistency &amp; System Architecture Diagrams</strong></summary>
<br />
<div align="center">
  <img src="docs/media/geometry-consistency.svg" alt="3D Geometry Consistency Pipeline" width="100%" />
  <br /><br />
  <img src="docs/media/architecture.svg" alt="FMCW-Sim Architecture" width="100%" />
</div>
</details>

---

## Real CC0 Worlds & Bundled PBR Assets

FMCW-Sim ships with **11 verified CC0-1.0 Poly Haven assets** (`assets/manifest.json`, hydrated automatically into default worlds with zero 404s) — including Day/Night 1K HDRIs, Asphalt/Concrete/Brick/Rock PBR maps, and glTF street lamps & concrete barriers — across **9 kilometer-scale worlds** (plus custom GLB/OBJ & OpenStreetMap GeoJSON import and animated coastal/alpine water):

<table>
  <tr>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-city.png" alt="Large City" width="100%" /><br /><sub><strong>Large City (5×5 km)</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-mountain.png" alt="Mountain Pass" width="100%" /><br /><sub><strong>Mountain Pass (10×10 km)</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-highway.png" alt="Expressway" width="100%" /><br /><sub><strong>Expressway (10–30 km)</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-tunnel.png" alt="Long Tunnel" width="100%" /><br /><sub><strong>Long Tunnel (1–10 km)</strong></sub></td>
  </tr>
  <tr>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-industrial.png" alt="Industrial Port" width="100%" /><br /><sub><strong>Industrial Port (3×3 km)</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-forest.png" alt="Forest" width="100%" /><br /><sub><strong>Forest Terrain</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-garage.png" alt="Underground Garage" width="100%" /><br /><sub><strong>Underground Garage</strong></sub></td>
    <td width="25%" align="center"><img src="docs/media/screenshots/world-uav.png" alt="UAV Airspace" width="100%" /><br /><sub><strong>UAV 3D Airspace</strong></sub></td>
  </tr>
</table>

---

## LiDAR Sensor Designer & Comparison

Design, inspect, compare, and share custom 4D FMCW or ToF sensors across **11 physical scan mechanisms** (`Mechanical Spinning`, `Unidirectional/Bidirectional Raster`, `MEMS Lissajous`, `Risley Prism / Rosette`, `Oscillating Mirror`, `Rotating Polygon`, `Conical / Palmer`, `Flash Array`, `Adaptive ROI`, and `Custom CSV/JSON`):

- **Zero Silent Ray Decimation** — Exact user-configured ray budgets are always preserved; decoupled Render FPS, 120 Hz Physics, LiDAR Hz, and SLAM Hz with Web Worker Doppler analytics and cached `three-mesh-bvh` trees (plus an honest WebGPU compute probe for future GPU raytracing).
- **Strict FMCW vs ToF Separation** — 4D FMCW (1550 nm) computes physical radial velocity $v_r = \mathbf{u} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$ and single-echo up/down-chirp Radix-2 FFT; ToF presets (905 nm) strictly output `0.0 m/s` Doppler.
- **Reproducible Project Sharing** — Export/import `.fmcwproj.json` snapshots or share instant `#share=...` links that restore world, scan pattern, sensor config, lighting, and mode.

<details>
<summary><strong>View All 11 Scan Mechanisms &amp; Algorithm Integration Matrix</strong></summary>

| Scan Mechanism | Pattern Type | Support |
|---|---|---|
| Mechanical Spinning / Unidirectional & Bidirectional Raster | Periodic | Implemented |
| MEMS Lissajous / Risley Prism Rosette | Non-Repetitive | Implemented |
| Oscillating Mirror / Rotating Polygon / Conical Palmer | Periodic / Quasi-Periodic | Implemented |
| Flash Array / Adaptive ROI / Custom CSV Schedule | Global / Variable / User | Implemented |

| Algorithm Layer | Capabilities | Runtime | Status |
|---|---|---|---|
| **7 Built-in Browser Solvers** | P2P/P2Pl ICP, Doppler IRLS, Joint Geo+Doppler, Dynamic Rejection, LiDAR-IMU Fusion, Loop PGO | TypeScript (Zero GT Leakage) | **Implemented & Tested** |
| **Hardened Local Bridge** | `bridge/bridge_server.py` (`127.0.0.1`, Bearer auth, `Origin` allowlist, `shell=False`, 40B binary) | Python 3.9+ stdlib | **Implemented & Tested** |
| **External Templates** | C++17 (`example_cpp_adapter.cpp`), ROS2 bag (`ros2_bag_adapter.py`), Docker | Local Workstation | **Provided** |

</details>

---

[Moving-platform Doppler demonstration](https://hsief.github.io/FMCW-simulator/?capture=motion&lang=en) · [Capture settings and provenance](docs/DOPPLER_MOTION_FIGURE.md)

## Open-source FMCW odometry and mapping

Three adapters run the actual upstream algorithms. They are separate from the seven browser reference solvers. Open **Algorithms** in Research Mode to see the runtime, input requirements and command for each adapter. Export the complete `.fmcw4d.json` sequence to replay it locally.

| Algorithm | Runtime | Outputs |
|---|---|---|
| [FMCW-LIO](https://github.com/IMRL/FMCW-LIO) | Pinned ROS 1 Noetic C++ implementation; offline Linux/Docker replay | Estimated trajectory and accumulated map |
| [Doppler-ICP](https://github.com/aevainc/Doppler-ICP) | Official Open3D 0.19 implementation; Python worker | TUM trajectory and PLY map |
| [Dynamic-ICP](https://github.com/JMUWRobotics/Dynamic-ICP) | Pinned author implementation, NumPy backend; Python worker | TUM trajectory and PLY map |

The adapters use observations and calibration. Reference trajectories and true velocities are excluded from estimator input. Map points are transformed by estimated poses; the ICP adapters do not add loop closure. See **[installation, replay commands, licenses and limits](integrations/README.md)**. Download the [compiled release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) for Windows or Ubuntu/WSL, or the standalone web package.

## Quick Start

### Option 1: Play Online Immediately (Recommended)

Open **[https://hsief.github.io/FMCW-simulator/](https://hsief.github.io/FMCW-simulator/)** directly in Chrome, Edge, or Firefox — drive with `W/A/S/D`, toggle **Blind Drive**, try the **6 Challenges**, hit **Rec / Save** to export real 4D datasets, or switch to **Research Mode** anytime.

### Option 2: Run Locally (3 Commands)

```bash
git clone --single-branch --branch main https://github.com/Hsief/FMCW-simulator.git FMCW-simulator
cd FMCW-simulator
bun install --frozen-lockfile
bun run dev
```

Open **[http://localhost:3000](http://localhost:3000)** (Node.js 22.12+ required; zero API keys).

### Automated Tests & Builds

```bash
npm test                      # Core, physics, scan, recording and algorithm tests
npm run lint && npm run build # TypeScript strict check + production bundle
npm run build:pages          # GitHub Pages base-path build (/FMCW-simulator/)
npm run assets:verify         # Verify Bistro and Poly Haven assets
python3 bridge/test_bridge.py # Bridge and subprocess tests
npm run validate:external
npm run validate:research
```

Optional local external SLAM bridge:

```bash
python3 bridge/bridge_server.py --port 8765
```

---

## Documentation

| Guide | Description |
|---|---|
| [Getting Started](docs/getting-started.md) | Installation, first drive, and keyboard/gamepad shortcuts |
| [User Guide](docs/user-guide.md) | Dual modes, Modes A–E, multi-viewport layout, and recording |
| [Physics Simulation](docs/physics-simulation.md) | 120 Hz Rapier3D rigid-body dynamics, CCD anti-tunneling, and all 9 live collision demos |
| [World Editor](docs/world-editor.md) | 9 procedural worlds, CC0 Poly Haven assets, GLB/OBJ models, and OSM GeoJSON import |
| [Sensor Designer](docs/sensor-designer.md) | 11 scan mechanisms, FOV/noise/reflectivity, and single-echo FMCW FFT |
| [Scan Pattern Guide](docs/scan-patterns.md) | Mathematical firing schedules and custom CSV format |
| [Dataset Guide](docs/datasets.md) | Recording, PCD/PLY/CSV/BIN/TUM export & import, and surfel rescan |
| [Algorithm Integration](docs/algorithm-integration.md) | Hardened local bridge protocol, Bearer auth, and Python/C++ adapter protocol |
| [API Reference](docs/api-reference.md) | 40-byte binary frame spec, JSON contract, and TypeScript interfaces |
| [Developer Guide](docs/developer-guide.md) | Architecture, asset scripts, CI workflows, and testing |
| [Troubleshooting](docs/troubleshooting.md) | WebGL performance, WSL2 networking, and bridge troubleshooting |

---

## Roadmap

- [x] **Online Sandbox & GitHub Pages CI/CD** — automated `.github/workflows/deploy-pages.yml` & `ci.yml`
- [x] **Dual Mode (`Play Mode` & `Research Mode`)** — full-screen driving sandbox + complete SLAM workbench
- [x] **Bundled CC0 Poly Haven Assets** — real HDRIs, PBR textures, and glTF props hydrated directly into 9 worlds
- [x] **6 Gamified 4D LiDAR Challenges** — real distance, voxel coverage, collision, and ATE tracking
- [x] **Live Data Recording & Multi-Format Export** — `.fmcw4d.json`, `.pcd`, `.csv`, `.tum`, IMU `.csv`, and `#share=...` URLs
- [x] **Dual-LiDAR Live Comparison & Sync Scan Pattern A/B** — physical raycast comparison + Web Worker analytics
- [ ] Turnkey community adapters for FMCW-LIO, FAST-LIO2, and KISS-ICP
- [ ] Native WebGPU compute raytracing backend (hardware capability probe already integrated)

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

- **Code**: Licensed under the **[MIT License](LICENSE)** — Copyright (c) 2026 Hsief.
- **Amazon Lumberyard Bistro** is provided under [CC BY 4.0](public/assets/bistro/ATTRIBUTION.md).
- **Poly Haven models, PBR textures & HDRIs**: Licensed under **CC0-1.0 (Public Domain)** via [Poly Haven](https://polyhaven.com/) (full provenance & SHA-256 manifest in `assets/manifest.json`).

<div align="center">
  <a href="https://star-history.com/#Hsief/FMCW-simulator&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" width="80%" />
    </picture>
  </a>
</div>
