# Getting Started with FMCW-Sim

**Choose the first workflow by the result you need.** Use the hosted browser for recording and replay, the release binary for a prescribed native dataset, or the six-beam example to verify released observations with standard Python. The [research workflow](EXPERIMENT_WORKFLOW.md) gives the steps and expected output for each path. [中文科研流程](EXPERIMENT_WORKFLOW.zh-CN.md)

**Start with the [illustrated HTML tutorial](https://hsief.github.io/FMCW-simulator/tutorial/).** It covers each control, parameter, workflow and file format. The checked-in entry is [`public/tutorial/index.html`](../public/tutorial/index.html). The standalone tutorial ZIP opens directly; the simulator itself must be served over HTTP. No account or API key is needed.

## Prerequisites

| Requirement | Version | Purpose |
|---|---|---|
| **Node.js** | 22.12+ (CI uses Node 22) | Runs the Vite development server and TypeScript build |
| **Bun** | Current stable | Installs the committed frozen `bun.lock` |
| **Modern Browser** | Chrome / Edge / Firefox (WebGL2) | Renders PBR 3D scenes and runs in-browser Rapier3D physics |
| **Python** *(optional)* | 3.11+ | Required only if connecting external Python/C++/ROS2 SLAM algorithms via `bridge/bridge_server.py` |

## Installation & Launch

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
git checkout v1.0.0
bun install --frozen-lockfile
bun run assets:verify
bun run dev
```

Open **[http://localhost:3000](http://localhost:3000)**. The default is **Bistro street, Play mode, mapping car**. The development server binds to all local interfaces; use `bunx vite --port 3000 --host 127.0.0.1` for a local-only listener. Release launchers bind to localhost.

## Your first drive and recording

1. Wait for the scene, ensure simulation is running, then click a non-input area.
2. Use `W` and `A/D`. Check that speed and position actually change.
3. Toggle **Points / 点云** or **Blind / 盲驾**. Main-view Doppler colors use fixed signed −6 to +6 m/s; ToF has no measured Doppler.
4. Click **Rec / 采集**, drive, then **Stop / 停止**. The application archives the recording.
5. Use **Save / 保存 → Complete 4D sequence** to download `.fmcw4d.json`. Check frame counts in Research → Dataset Center.
6. Keep the downloaded archive. A `.fmcwproj.json` project stores settings and does not replace observations.

## Controls Reference

### Ground Vehicle Mode (`vehicle`)

| Key / Input | Action |
|---|---|
| `W` / `Up` | Accelerate forward |
| `S` / `Down` | Brake / Reverse |
| `A` / `D` or `Left` / `Right` | Steer left / right |
| `Space` | Handbrake |
| `C` | Third person → first person → LiDAR → top down → overview |
| `R` | Reset to scene default start; blocked while recording |
| `Esc` | Exit Research driving and pause |
| **Gamepad (HTML5)** | Left stick steer, RT accelerate, LT brake |

### 6-DOF Aerial UAV Mode (`uav`)

Switch to the **UAV Airspace** world or select the **Aerial UAV Pad** spawn point to engage 6-DOF flight:

| Key | Action |
|---|---|
| `W` / `S` | Forward / Backward thrust |
| `A` / `D` | Steering input mapped by the UAV controller |
| `E` / `Q` | Ascend / Descend altitude |
| `Left` / `Right` | Same steering input as A/D |
| `R` | Reset UAV pose |

There is no implemented Shift boost. `Alt+K` opens quick actions and pauses the simulation. Input fields, dialogs and lost focus suppress driving keys. The free camera is selected from the menu, not the `C` cycle.

## Release packages and upstream algorithms

Download [v1.0.0](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0). Extract all files, then run `start.cmd` on Windows or `python3 start.py` on Ubuntu/WSL. Native executables are under `bin/`; Windows requires the Visual C++ x64 runtime, Ubuntu requires `libgomp1` and `libstdc++6`. Python 3.11+ is the unified recommended runtime. Do not open the simulator `index.html` through `file://`.

Doppler-ICP and Dynamic-ICP use separately installed pinned Python backends; FMCW-LIO uses ROS **1** Noetic offline. Generic ROS2 examples are not ready-made FMCW-LIO runtimes. See [integration instructions](../integrations/README.md). macOS can run the browser/source frontend, but this release does not provide a native macOS binary.

## Verify Your Setup

Run the built-in test and type-check suites to confirm everything is healthy:

```bash
# Core tests
bun run test

# Strict TypeScript check & production bundle
bun run lint
bun run build

# Local bridge and subprocess checks
python3 bridge/test_bridge.py
```

## Next steps

The [current HTML manual](https://hsief.github.io/FMCW-simulator/tutorial/) is the primary user guide. Focused older notes below may describe earlier interfaces. Read the [coordinate contract](SPEC_CONTRACT.md) and [data validity guide](reliability/README.md) before interpreting experiments.

- Read the [User Guide](user-guide.md) to explore Modes A–E, multi-viewport layouts, and recording.
- Customize your LiDAR in the [Sensor Designer](sensor-designer.md).
- Connect your own external SLAM pipeline in [Algorithm Integration](algorithm-integration.md).
