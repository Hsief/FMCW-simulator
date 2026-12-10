<div align="center">

<img src="docs/media/logo.svg" alt="FMCW-Sim Logo" width="112" height="112" />

<br />

<img src="docs/media/banner.svg" alt="FMCW-Sim Banner" width="100%" />

# FMCW-Sim

### **Drive Anywhere. Scan Everything. Build Your SLAM.**

*An interactive 4D LiDAR simulation platform for open-world exploration, physics-based FMCW sensing, and extensible SLAM development.*

<p>
  <a href="https://github.com/Hsief/FMCW-simulator/stargazers"><img src="https://img.shields.io/github/stars/Hsief/FMCW-simulator?style=flat-square&color=22D3EE" alt="GitHub Stars" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/network/members"><img src="https://img.shields.io/github/forks/Hsief/FMCW-simulator?style=flat-square&color=38BDF8" alt="GitHub Forks" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><img src="https://img.shields.io/github/issues/Hsief/FMCW-simulator?style=flat-square&color=F97316" alt="GitHub Issues" /></a>
  <a href="https://github.com/Hsief/FMCW-simulator/commits"><img src="https://img.shields.io/github/last-commit/Hsief/FMCW-simulator?style=flat-square&color=10B981" alt="Last Commit" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  <br />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Python-3.9%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Rapier3D-120Hz%20Physics-F97316?style=flat-square" alt="Rapier3D" />
</p>

<p>
  <strong>English</strong> | <a href="README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <a href="#live-demonstration"><strong>Live Demo</strong></a> ·
  <a href="#physics-based-world--collision-dynamics"><strong>Physics &amp; CCD</strong></a> ·
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="#documentation"><strong>Documentation</strong></a> ·
  <a href="#highlights"><strong>Features</strong></a> ·
  <a href="#roadmap"><strong>Roadmap</strong></a> ·
  <a href="https://github.com/Hsief/FMCW-simulator/issues"><strong>Issues</strong></a> ·
  <a href="https://github.com/Hsief/FMCW-simulator/discussions"><strong>Discussions</strong></a>
</p>

</div>

---

## Live Demonstration

> *All animations and screenshots below are captured directly from the live running FMCW-Sim application (no pre-rendered mockups or synthetic marketing imagery).*

<div align="center">
  <img src="docs/media/hero-demo.gif" alt="FMCW-Sim Live Driving, 4D FMCW Scanning, and Real-Time SLAM" width="100%" />
  <br />
  <sub><strong>Interactive 120Hz Rapier3D driving in a 5×5 km PBR city with real-time 4D Doppler FMCW scanning and live SLAM trajectory tracking.</strong></sub>
</div>

<br />

<details>
<summary><strong>View Full Platform 4-Panel Overview (Live Software Captures)</strong></summary>
<br />
<div align="center">
  <img src="docs/media/feature-showcase.png" alt="FMCW-Sim Platform Feature Showcase" width="100%" />
</div>
</details>

---

## Overview

**FMCW-Sim** bridges interactive 3D world simulation and reproducible 4D LiDAR-inertial SLAM experimentation in a single zero-setup workspace. Drive ground vehicles or fly 6-DOF UAVs across kilometer-scale PBR environments with true rigid-body physics, generate triangle-accurate 4D point clouds with per-point radial Doppler velocity and nanosecond timestamps across 11 physical scan mechanisms, and benchmark built-in or external Python/C++/ROS2 SLAM pipelines on locked observations without ground-truth leakage.

---

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/open-world.gif" alt="Open-world Exploration" width="100%" />
      <br />
      <strong>Open-world Exploration</strong>
      <br />
      <sub>Explore kilometer-scale chunk-streamed PBR environments with passable overpasses, hollow tunnels, enterable parking garages, and live day/dusk/night weather switching.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics.gif" alt="Physics-based Simulation" width="100%" />
      <br />
      <strong>Physics-based Simulation</strong>
      <br />
      <sub>120Hz Rapier3D rigid-body dynamics with continuous collision detection (CCD), synchronized render/collider/raycast meshes, keyboard &amp; Gamepad support, and real contact forces.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/fmcw-lidar.gif" alt="FMCW LiDAR Sensing" width="100%" />
      <br />
      <strong>FMCW LiDAR Sensing</strong>
      <br />
      <sub>Exact <code>three-mesh-bvh</code> raycasting with per-point radial Doppler velocity, 1550nm/905nm reflectivity tables, intra-frame motion distortion, and synchronized multi-IMU streams.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/scan-patterns.gif" alt="Custom Scan Patterns" width="100%" />
      <br />
      <strong>Custom Scan Patterns</strong>
      <br />
      <sub>Interactive Sensor Designer featuring 11 physical scan mechanisms, 14 LiDAR presets, multi-frame FOV coverage analysis, custom CSV schedules, and a single-echo FMCW FFT baseband model.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/slam-mapping.gif" alt="Real-time SLAM" width="100%" />
      <br />
      <strong>Real-time SLAM</strong>
      <br />
      <sub>Triple-viewport live mapping with 7 built-in modular solvers (P2P/P2Pl ICP, IRLS Doppler ego-velocity, joint geometry+Doppler, dynamic rejection, LiDAR-IMU fusion, and loop PGO).</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/digital-twin.gif" alt="Digital Twin" width="100%" />
      <br />
      <strong>Digital Twin</strong>
      <br />
      <sub>Reconstruct uploaded real scans into raycastable PCA surfels (distinguishing observed, inferred, and completed regions) and run Mode C/D virtual rescanning with mixed-reality traffic.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/dataset-replay.gif" alt="Dataset Management" width="100%" />
      <br />
      <strong>Dataset Management</strong>
      <br />
      <sub>Import PCD, PLY, CSV, 40B binary, and TUM trajectories with strict field-integrity auditing (never fabricating missing Doppler/GT), Drive-to-Dataset recording, and non-destructive Mode B perturbations.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/algorithm-hub.gif" alt="Extensible Algorithms" width="100%" />
      <br />
      <strong>Extensible Algorithms</strong>
      <br />
      <sub>Run locked-observation multi-algorithm benchmarks (ATE/RPE/SE(3) alignment) or plug in local Python, C++, and ROS2 algorithms via the hardened loopback subprocess bridge.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/uav-flight.gif" alt="6-DOF UAV Aerial Flight" width="100%" />
      <br />
      <strong>6-DOF UAV Airspace Flight</strong>
      <br />
      <sub>Switch seamlessly from ground vehicles to 6-DOF aerial drones with configurable collision policies (<code>stop</code> / <code>bounce</code> / <code>crash_fall</code> / <code>abort</code>) for rooftops and urban canyons.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/sensor-designer.gif" alt="Sensor Designer & Signal-Level FMCW FFT" width="100%" />
      <br />
      <strong>Sensor Designer &amp; FMCW Chirp FFT</strong>
      <br />
      <sub>Inspect real-time up-chirp / down-chirp beat waveforms and Radix-2 FFT range-Doppler decoupling alongside exact point-rate budget monitoring (zero silent ray decimation).</sub>
    </td>
  </tr>
</table>

---

### Physics-Based World & Collision Dynamics

FMCW-Sim is not just a LiDAR point-cloud generator — it is a physically interactive open-world simulation platform driven by **120 Hz Rapier3D rigid-body physics** with anti-tunneling protection and strict render/collider/raycast geometry consistency:

- **Rigid-Body Dynamics** — Full 120 Hz fixed-timestep rigid-body dynamics (`dt = 1/120 s`, up to 12 substeps/frame) with mass, inertia, damping, and gravity constraints.
- **Continuous Collision Detection (CCD)** — Swept anti-tunneling CCD enabled on ego vehicles, UAVs, and dynamic traffic actors to prevent high-speed pass-through against thin walls and guardrails.
- **Collision Response** — Impulse-based contact resolution with velocity change, friction, restitution, live contact manifolds, impulse telemetry (`N·s`), and penetration depth (`cm`) tracking.
- **Vehicle Dynamics** — Ackermann steering, drive/brake longitudinal forces, tire lateral cornering grip, surface friction, and chassis pitch/roll suspension response.
- **6-DOF UAV Dynamics** — Full 6-DOF aerial thrust, yaw control, attitude stabilization, altitude hold, and selectable collision policies (`stop` / `bounce` / `crash_fall` / `abort`).
- **Terrain Interaction** — Live `56 × 56` dynamic Rapier3D terrain Trimesh patches for continuous ground contact, mountain switchbacks, slopes, and gravity constraints.
- **Dynamic Object Interaction** — Real rigid-body momentum transfer and collision response between ego carriers and moving traffic vehicles, trucks, and custom dynamic objects.
- **Sensor–Physics Synchronization** — 4D FMCW LiDAR raycasting, per-point radial Doppler velocity, and 200 Hz 6-axis IMU measurements are strictly driven by the live Rapier3D physics state.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/wall-collision.gif" alt="Frontal Wall Collision & Contact Response" width="100%" />
      <br />
      <strong>Frontal Wall Collision &amp; Contact Response</strong>
      <br />
      <sub>Live impact into a concrete wall (<code>imp = 115.4 N·s</code>, <code>pen = 0.0 cm</code>) with contact point markers and zero pass-through.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/high-speed-ccd.gif" alt="High-Speed Thin-Wall CCD Anti-Tunneling" width="100%" />
      <br />
      <strong>High-Speed Thin-Wall CCD (Anti-Tunneling)</strong>
      <br />
      <sub>High-speed impact against a razor-thin <code>0.25 m</code> wall with Rapier3D CCD enabled (<code>pen = 0.0 cm</code>, zero tunneling).</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/physics/bridge-driving.gif" alt="Passable Overpass Bridge Over and Under" width="100%" />
      <br />
      <strong>Passable Overpass Bridge (Over &amp; Under)</strong>
      <br />
      <sub>Exact non-convex Trimesh collision: climb smoothly over the elevated ramp (<code>pitch = -11°</code>) and drive cleanly underneath the bridge span.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/physics/collision-debug.gif" alt="Live Physics Collider & Contact Point Debug Overlay" width="100%" />
      <br />
      <strong>Live Collider Wireframes &amp; Contact Debug</strong>
      <br />
      <sub>Toggle <code>Phys</code> to inspect real-time OBB colliders, exact emerald Trimesh triangles, and rose-red contact manifolds.</sub>
    </td>
  </tr>
</table>

> **See all 9 live-captured physics verification demos** — including dynamic vehicle-to-vehicle collision (`vehicle-collision.gif`), highway guardrail scraping (`guardrail-collision.gif`), mountain terrain driving (`terrain-driving.gif`), 6-DOF UAV building collision (`uav-collision.gif`), and synchronized 4D Doppler braking (`doppler-response.gif`) — in **[Physics Simulation & Collision Verification (`docs/physics-simulation.md`)](docs/physics-simulation.md)**.

#### 3D Geometry Consistency & Sensor–Physics Pipeline

<div align="center">
  <img src="docs/media/geometry-consistency.svg" alt="3D Geometry Consistency across Render Mesh, Collision Mesh, and LiDAR Mesh" width="100%" />
  <br />
  <sub><strong>One canonical scene entity drives three spatially locked representations — Render Mesh (Three.js PBR), Collision Mesh (Rapier3D 120 Hz CCD), and LiDAR Mesh (<code>three-mesh-bvh</code>) — feeding synchronized 4D FMCW LiDAR &amp; 200 Hz IMU streams into SLAM.</strong></sub>
</div>

---

## Explore the Worlds

FMCW-Sim includes **9 procedural kilometer-scale worlds** (plus custom GLB/OBJ model import and OpenStreetMap GeoJSON footprint loading). Below are live captures of implemented scenes:

<table>
  <tr>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-city.png" alt="Large City 5x5 km" width="100%" /><br />
      <sub><strong>Large City (5×5 km)</strong><br />Grid avenues, overpass, garage &amp; traffic</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-mountain.png" alt="Mountain Pass 10x10 km" width="100%" /><br />
      <sub><strong>Mountain Pass (10×10 km)</strong><br />Continuous heightfield terrain &amp; switchbacks</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-highway.png" alt="Expressway 10-30 km" width="100%" /><br />
      <sub><strong>Expressway (10–30 km)</strong><br />High-speed lanes, guardrails &amp; gantries</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-tunnel.png" alt="Long Tunnel 1-10 km" width="100%" /><br />
      <sub><strong>Long Tunnel (1–10 km)</strong><br />Geometrically degenerate corridor</sub>
    </td>
  </tr>
  <tr>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-industrial.png" alt="Industrial Port 3x3 km" width="100%" /><br />
      <sub><strong>Industrial Port (3×3 km)</strong><br />Warehouses, stacks &amp; pipe racks</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-forest.png" alt="Forest" width="100%" /><br />
      <sub><strong>Forest</strong><br />Unstructured foliage &amp; uneven trails</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-garage.png" alt="Underground Garage" width="100%" /><br />
      <sub><strong>Underground Garage</strong><br />Multi-column indoor GNSS-denied bays</sub>
    </td>
    <td width="25%" align="center">
      <img src="docs/media/screenshots/world-uav.png" alt="UAV Airspace" width="100%" /><br />
      <sub><strong>UAV Airspace</strong><br />3D skyline flight &amp; rooftop mapping</sub>
    </td>
  </tr>
</table>

> *Additional preset included: **Airport / Open Field** (long runway & sparse geometric features for Doppler-aided odometry stress tests).*

---

## LiDAR Scan Pattern Library

FMCW-Sim models **11 physical LiDAR scan mechanisms** with deterministic per-ray firing schedules, intra-frame timestamps, and multi-frame angular coverage analytics.

<div align="center">
  <img src="docs/media/scan-pattern-comparison.png" alt="LiDAR Scan Pattern Comparison" width="100%" />
  <br />
  <sub><strong>Live Sensor Designer captures comparing 2D Azimuth-Elevation firing trajectories (color = intra-frame firing time) and 3D ray cones.</strong></sub>
</div>

<br />

| Scan Mechanism | Pattern Type | Firing Characteristics | Support Status |
|---|---|---|---|
| **Mechanical Spinning Multi-Beam** | Periodic (360°) | Multi-ring rotor with sequential, interleaved, or dual-block channel firing | Implemented |
| **Unidirectional Raster** | Periodic (Forward FOV) | Solid-state line-by-line sweep with uniform flyback | Implemented |
| **Bidirectional Raster (FMCW)** | Periodic (Forward FOV) | Serpentine forward/reverse sweep minimizing dead-time | Implemented |
| **MEMS Dual-Axis Lissajous** | Non-Repetitive | Incommensurate resonant X/Y frequencies; progressive multi-frame fill-in | Implemented |
| **Risley Prism / Rosette** | Non-Repetitive | Counter-rotating optical wedges producing dense petal trajectories | Implemented |
| **Oscillating Mirror / Galvo** | Periodic | Sinusoidal azimuth sweep with velocity-dependent edge dwell | Implemented |
| **Rotating Polygon Mirror** | Periodic | Multi-facet high-speed linear swath with inter-facet dead-time | Implemented |
| **Conical / Palmer Scanner** | Quasi-Periodic | Tilted elliptical sweep tailored for aerial UAV & terrain mapping | Implemented |
| **Flash Array / Solid-State** | Global Shutter | Simultaneous frame exposure (zero intra-frame rolling-shutter skew) | Implemented |
| **Adaptive ROI (Foveated)** | Variable Density | High-resolution foveated region of interest with sparse periphery | Implemented |
| **Custom Schedule (CSV / JSON)** | User-Defined | Import custom `(azimuth_deg, elevation_deg, time_frac, channel)` schedules | Implemented |

### FMCW vs. Conventional ToF LiDAR in FMCW-Sim

| Physical Property | 4D FMCW LiDAR (1550 nm) | Conventional ToF LiDAR (905 nm) |
|---|---|---|
| **Radial Velocity (Doppler)** | Direct per-point coherent measurement $v_r = \mathbf{u} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$ | Strictly `0.0 m/s` (never fabricated on ToF presets) |
| **Per-Point Timestamp & Skew** | Exact `int64` nanosecond firing offset + rolling-shutter motion distortion | Exact `int64` nanosecond firing offset + rolling-shutter motion distortion |
| **Material Reflectivity** | Dedicated 1550 nm optical reflectance table (decoupled from sRGB albedo) | Dedicated 905 nm optical reflectance table |
| **Signal-Level Inspection** | Interactive single/selected-echo up/down-chirp beat & Radix-2 FFT workbench | Geometric time-of-flight range & multi-return model |

> **Preset Accuracy Notice (`Approximate Model`):** Commercial-inspired presets in the Sensor Designer (e.g., *Aeva-Style FMCW*, *Ouster-Style*, *Hesai-Style*, *Livox Avia-Style*, *Livox MID-360-Style*) are explicitly labeled **`Approximate Model`**. They approximate public FOV, scan topology, and channel geometry for research experimentation and do not claim exact proprietary hardware replication.

---

## Algorithm Integration

<div align="center">
  <img src="docs/media/architecture.svg" alt="FMCW-Sim Architecture Diagram" width="100%" />
</div>

<details>
<summary><strong>Text / Mermaid Pipeline View</strong></summary>

```mermaid
flowchart LR
  A[3D Open World<br/>Three.js PBR + Chunks] --> B[Physics Engine<br/>Rapier3D 120Hz CCD]
  B --> C[FMCW LiDAR & Multi-IMU<br/>three-mesh-bvh + 11 Patterns]
  C --> D[SLAM Algorithms<br/>7 Built-in / Local Bridge]
  D --> E[Mapping & Evaluation<br/>ATE / RPE / Surfel / Export]
```

</details>

### Algorithm Support Matrix

| Category | Algorithms / Interfaces | Runtime | Verification Status |
|---|---|---|---|
| **Built-in Browser Solvers** | Point-to-Point ICP, Point-to-Plane ICP, Doppler IRLS Ego-Velocity, Joint Geometry+Doppler, Dynamic Point Rejection, LiDAR-IMU Fusion, Submap + Loop Closure PGO | TypeScript (In-Browser, zero GT leakage) | **Implemented & Unit-Tested** |
| **Verified External Bridge** | `bridge/bridge_server.py` (loopback `127.0.0.1`, Bearer auth, strict `Origin` allowlist, `shell=False` subprocess execution, 40B binary stream) + `bridge/sample_external_slam.py` | Python 3.9+ stdlib | **Implemented & Integration-Tested** |
| **Adapter Templates** | C++ binary protocol adapter (`bridge/example_cpp_adapter.cpp`), ROS2 bag streamer (`bridge/ros2_bag_adapter.py`), Docker container (`bridge/Dockerfile`) | C++17 / ROS2 / Docker | **Provided (User-Compiled Locally)** |
| **Target External Systems** | FMCW-LIO, FAST-LIO2, KISS-ICP | External Local Workstation | **Planned / Community Adapter Guide** |

---

## Quick Start

### Prerequisites

- **Node.js 18+** (with `npm`)
- **Python 3.9+** *(optional — only needed for the local external algorithm bridge)*

### 1. Clone & Launch (3 Commands)

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
npm install && npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in Chrome, Edge, or Firefox. Click **Drive Mode** (`W/A/S/D` or Gamepad) to drive immediately with zero API keys required.

### 2. Optional: Run Automated Verification Suites

```bash
# TypeScript core, Rapier3D physics, and 11-pattern LiDAR unit tests (28 tests)
npx tsx --test src/core/*.test.ts

# TypeScript strict type-check & production build
npm run lint && npm run build

# Verify open-licensed asset manifest
node scripts/fetch_assets.mjs --verify-only

# Verify hardened local external algorithm bridge security & subprocess execution (5 tests)
python3 bridge/test_bridge.py
```

### 3. Optional: Start the Hardened Local Algorithm Bridge

```bash
python3 bridge/bridge_server.py --port 8765
# Copy the startup FMCW_BRIDGE_TOKEN printed in your terminal into the FMCW-Sim -> Bridge tab
```

### Platform Notes

- **Linux (Ubuntu 20.04/22.04/24.04):** Native support for browser app, Python bridge, C++ adapters, and ROS2 Humble/Jazzy bag streaming.
- **Windows 10/11:** Run `npm install && npm run dev` directly in PowerShell or Git Bash. For ROS2 / C++ SLAM adapters, **WSL2 (Ubuntu)** is recommended; connect the browser to `http://127.0.0.1:8765`.
- **macOS (Apple Silicon / Intel):** Full WebGL2 + Rapier3D + Python bridge support natively.

---

## Documentation

| Guide | Description |
|---|---|
| [Getting Started](docs/getting-started.md) | Installation, first drive, and keyboard/gamepad shortcuts |
| [User Guide](docs/user-guide.md) | Modes A–E, multi-viewport layout, Day/Night weather, and recording |
| [World Editor](docs/world-editor.md) | Scene presets, custom GLB/OBJ models, and OSM GeoJSON import |
| [Physics Simulation](docs/physics-simulation.md) | 120 Hz Rapier3D rigid-body dynamics, CCD anti-tunneling, 3D geometry consistency, and all 9 live collision demos |
| [Sensor Designer](docs/sensor-designer.md) | Configuring FOV, noise, 1550nm/905nm reflectivity, and FMCW FFT |
| [Scan Pattern Guide](docs/scan-patterns.md) | Mathematical schedules for all 11 scan mechanisms and CSV format |
| [Dataset Guide](docs/datasets.md) | PCD/PLY/CSV/BIN/TUM ingestion, integrity audit, and surfel rescan |
| [Algorithm Integration](docs/algorithm-integration.md) | Hardened local bridge protocol, Bearer auth, and Python/C++/ROS2 adapters |
| [API Reference](docs/api-reference.md) | 40-byte binary frame spec, stdin/stdout JSON contract, and TypeScript interfaces |
| [Developer Guide](docs/developer-guide.md) | Repository layout, asset pipeline, testing, and recording demos |
| [Troubleshooting](docs/troubleshooting.md) | WebGL performance tiers, WSL2 networking, and common bridge errors |

---

## Roadmap

### Implemented
- [x] 9 kilometer-scale procedural PBR 3D worlds with chunk streaming, passable overpass, hollow tunnel, and enterable parking garage
- [x] Unified Rapier3D 120Hz rigid-body physics for ground vehicles & 6-DOF UAVs (keyboard + Gamepad API)
- [x] `three-mesh-bvh` triangle-level 4D FMCW & ToF LiDAR raycasting + synchronized multi-IMU simulation
- [x] Interactive LiDAR Sensor Designer (11 physical scan mechanisms, 14 presets, custom CSV/JSON, single-echo FMCW Radix-2 FFT)
- [x] 7 built-in modular SLAM algorithms with zero ground-truth leakage & locked-observation batch benchmarking
- [x] Dataset Center (Modes A–E, strict missing-field honesty, PCA surfel reconstruction & virtual rescanning)
- [x] Security-hardened local Python external algorithm bridge (`127.0.0.1`, Bearer auth, `Origin` allowlist, `shell=False` subprocess runner)

### Experimental
- [ ] Optional CC0 Poly Haven / ambientCG high-res asset cache downloader (`scripts/fetch_assets.mjs`)
- [ ] OpenStreetMap GeoJSON building importer (`importOsmGeoJsonToObjects`)
- [ ] ROS2 bag (`.db3` / `.mcap`) streaming adapter (`bridge/ros2_bag_adapter.py`)

### Planned
- [ ] Turnkey community adapters for FMCW-LIO, FAST-LIO2, and KISS-ICP
- [ ] Multi-LiDAR & camera-LiDAR extrinsic calibration benchmarks
- [ ] Live WebSocket telemetry streaming & hosted online demo deployment
- [ ] WebGPU compute raytracing backend for >1M pts/s real-time scanning

---

## Contributing

Contributions are warmly welcomed from robotics engineers, SLAM researchers, 3D technical artists, and sensor developers! You can help by contributing:

- **SLAM Algorithms & Adapters** (TypeScript, Python, C++, ROS2)
- **LiDAR Scan Mechanisms & Sensor Profiles** (CSV schedules & realistic noise models)
- **Open-Licensed 3D Assets & Worlds** (CC0 / MIT GLB/OBJ buildings, vehicles, props)
- **Real Datasets, Benchmarks & Unit Tests**

Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a [Pull Request](https://github.com/Hsief/FMCW-simulator/pulls) or [Issue](https://github.com/Hsief/FMCW-simulator/issues).

---

## Acknowledgements

Created and maintained by **[@Hsief](https://github.com/Hsief)**.

### Core Open-Source Libraries Used
- [Three.js](https://threejs.org/) — WebGL 3D PBR rendering engine
- [Rapier3D](https://rapier.rs/) (`@dimforge/rapier3d-compat`) — Cross-platform Rust/WASM 3D rigid-body physics
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) — High-speed triangle BVH spatial raycasting
- [React](https://react.dev/), [Vite](https://vite.dev/), and [Tailwind CSS](https://tailwindcss.com/) — Interactive studio UI

### Inspirations, Open Asset Libraries & Target Ecosystem
- [Poly Haven](https://polyhaven.com/) & [ambientCG](https://ambientcg.com/) — CC0 PBR textures and HDRI lighting referenced in `assets/manifest.json`
- [CARLA](https://carla.org/), [Open3D](https://www.open3d.org/), and [HELIOS++](https://github.com/3dgeo-heidelberg/helios) — Architectural inspiration for open-world simulation and scientific laser scanning *(not embedded dependencies)*
- [FMCW-LIO](https://github.com/tiev-tongji/FMCW-LIO) — Target external 4D Doppler SLAM ecosystem *(planned adapter integration)*

---

## License

This project is licensed under the **[MIT License](LICENSE)** — Copyright (c) 2026 Hsief. You are free to use, modify, distribute, and build upon FMCW-Sim for academic, personal, and commercial projects under the terms of the MIT License.

---

## Star History

<div align="center">
  <a href="https://star-history.com/#Hsief/FMCW-simulator&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Hsief/FMCW-simulator&type=Date" width="85%" />
    </picture>
  </a>

  <br /><br />

  ### **If you find FMCW-Sim useful, consider giving it a star!**
</div>
