<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="108" height="108" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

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

## Current release and official manual

[v1.0.0 release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) · [English user manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) · [中文使用手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html)

Use the release and manual above for current installation and operation. The original demonstrations, feature descriptions and branch previews below are retained as project history; their version-specific counts and instructions may differ from v1.0.0.

## Research branch preview

[Setup and screenshots (中文)](docs/research-workflow.md) · [Data storage and formats](docs/datasets.md) · [External algorithms](docs/algorithm-integration.md)

This branch starts in the Bistro street scene. It adds recoverable local recordings, portable archives, external replay and shared-input benchmarks. The online button above opens the main deployment. Use the branch checkout below for this preview.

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

## Quick Start

### Option 1: Play Online Immediately (Recommended)

Open **[https://hsief.github.io/FMCW-simulator/](https://hsief.github.io/FMCW-simulator/)** directly in Chrome, Edge, or Firefox — drive with `W/A/S/D`, toggle **Blind Drive**, try the **6 Challenges**, hit **Rec / Save** to export real 4D datasets, or switch to **Research Mode** anytime.

### Option 2: Run Locally (3 Commands)

```bash
git clone --single-branch --branch feat/reproducible-fmcw-research https://github.com/Hsief/FMCW-simulator.git FMCW-preview
cd FMCW-preview
npm install && npm run dev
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

---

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
