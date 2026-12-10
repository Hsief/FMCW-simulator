# Getting Started with FMCW-Sim

Get **FMCW-Sim** running locally in under two minutes with zero external API keys required.

## Prerequisites

| Requirement | Version | Purpose |
|---|---|---|
| **Node.js** | 18+ (LTS recommended) | Runs the Vite development server and TypeScript build |
| **npm** | 9+ | Installs frontend & WebAssembly physics dependencies |
| **Modern Browser** | Chrome / Edge / Firefox (WebGL2) | Renders PBR 3D scenes and runs in-browser Rapier3D physics |
| **Python** *(optional)* | 3.9+ | Required only if connecting external Python/C++/ROS2 SLAM algorithms via `bridge/bridge_server.py` |

## Installation & Launch

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser. The app starts directly in **Mode E (Full Synthetic Simulation)** inside the **5×5 km Large City** scene.

## Your First Drive & Scan

1. Click **Drive Mode** in the top-right bar of the 3D viewport (or press `Play` for autonomous trajectory tracking).
2. Use **WASD** (or Arrow keys) to accelerate, brake, and steer with 120Hz Rapier3D rigid-body physics.
3. Click **LiDAR View** or **Triple** to inspect the live 4D Doppler point cloud alongside the accumulated SLAM map.
4. Click **Spawn Point** in the toolbar to jump directly to the **Overpass Ramp**, **Underground Garage Entrance**, **Tunnel Approach**, or **Aerial UAV Pad**.

## Controls Reference

### Ground Vehicle Mode (`vehicle`)

| Key / Input | Action |
|---|---|
| `W` / `Up` | Accelerate forward |
| `S` / `Down` | Brake / Reverse |
| `A` / `D` or `Left` / `Right` | Steer left / right |
| `Space` | Handbrake |
| `Shift` | Sport boost |
| `C` | Cycle camera perspective (Chase, Roof, Orbit, First-Person, Top-Down) |
| `R` | Reset vehicle to current spawn point |
| `Esc` | Exit Drive Mode |
| **Gamepad (HTML5)** | Left stick steer, RT accelerate, LT brake |

### 6-DOF Aerial UAV Mode (`uav`)

Switch to the **UAV Airspace** world or select the **Aerial UAV Pad** spawn point to engage 6-DOF flight:

| Key | Action |
|---|---|
| `W` / `S` | Forward / Backward thrust |
| `A` / `D` | Yaw left / right (or strafe depending on control frame) |
| `E` / `Q` | Ascend / Descend altitude |
| `Left` / `Right` | Roll / lateral motion |
| `Shift` | High-speed flight mode |
| `R` | Reset UAV pose |

## Platform-Specific Notes

- **Linux (Ubuntu 20.04 / 22.04 / 24.04):** Native support for the browser simulator, Python bridge, C++ adapters, and ROS2 Humble/Jazzy bag streaming.
- **Windows 10 / 11:** Run `npm install && npm run dev` directly in PowerShell or Git Bash. If integrating Linux-native C++ or ROS2 SLAM systems, run `bridge/bridge_server.py` inside **WSL2 (Ubuntu)** and point the browser Bridge tab to `http://127.0.0.1:8765`.
- **macOS (Apple Silicon & Intel):** Native WebGL2, Rapier3D WASM, and Python bridge support.

## Verify Your Setup

Run the built-in test and type-check suites to confirm everything is healthy:

```bash
# 28 core unit tests (math, Rapier3D physics, 11-pattern LiDAR engine)
npx tsx --test src/core/*.test.ts

# Strict TypeScript check & production bundle
npm run lint && npm run build

# Hardened local bridge security & subprocess tests (5 tests)
python3 bridge/test_bridge.py
```

## Next Steps

- Read the [User Guide](user-guide.md) to explore Modes A–E, multi-viewport layouts, and recording.
- Customize your LiDAR in the [Sensor Designer](sensor-designer.md).
- Connect your own external SLAM pipeline in [Algorithm Integration](algorithm-integration.md).
