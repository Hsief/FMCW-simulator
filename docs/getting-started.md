# Getting Started with FMCW-Sim

[Documentation index](README.en.md) · [简体中文](README.md) · [Illustrated English manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)

Choose the entry point by the result you need. You can use the browser without installing Node.js, Python, or ROS.

| Goal | Start here | Requirements |
| --- | --- | --- |
| Drive, configure a sensor, record, and replay | [Open online](https://hsief.github.io/FMCW-simulator/) | A recent browser. Hardware-accelerated WebGL2 is recommended. A software-rendered fallback is available with visual and performance differences. |
| Run the web application offline | [Download the Web package](RELEASE-v1.0.0.md); extract the whole archive and use its launcher | Python 3.11+; no Node.js for packaged web use. Open the local HTTP address printed by the launcher. |
| Generate a native dataset | Download the [Windows or Ubuntu package](RELEASE-v1.0.0.md), then run the generator under `bin/` | The corresponding operating system and runtime libraries. No ROS for the native generator. |
| Build from source or modify code | Use the commands below | Git, Node.js 22.12+ and Bun. Use Python 3.11+ for the optional bridge and Python tools. |
| Read offline without the simulator | Open the extracted tutorial `index.html` | A browser. In contrast, open the simulator through HTTP, not `file://`. |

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

### Aerial UAV controls (`uav`)

Switch to the **UAV Airspace** world or select the **Aerial UAV Pad** spawn point to engage 6-DOF flight:

| Key | Action |
|---|---|
| `W` / `S` | Forward / Backward thrust |
| `A` / `D` | Steering input mapped by the UAV controller |
| `E` / `Q` | Ascend / Descend altitude |
| `Left` / `Right` | Same steering input as A/D |
| `R` | Reset UAV pose |

Use the controls listed above for UAV movement. `Alt+K` opens quick actions and pauses the simulation. Input fields, dialogs and lost focus suppress driving keys. The free camera is selected from the menu, not the `C` cycle.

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

The [current HTML manual](https://hsief.github.io/FMCW-simulator/tutorial/) is the primary user guide. Use the current manual when a historical screenshot shows a different control label. For a complete short recording and verification, follow [three first experiments](FIRST_EXPERIMENTS.md). Read the [coordinate contract](SPEC_CONTRACT.md) and [data validity guide](reliability/README.md) before interpreting experiments.

- Read the [User Guide](user-guide.md) to explore Modes A–E, multi-viewport layouts, and recording.
- Customize your LiDAR in the [Sensor Designer](sensor-designer.md).
- Connect your own external SLAM pipeline in [Algorithm Integration](algorithm-integration.md).
