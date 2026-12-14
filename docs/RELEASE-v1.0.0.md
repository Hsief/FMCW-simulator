# FMCW-Sim v1.0.0

[Open the simulator](https://hsief.github.io/FMCW-simulator/) · [Source on main](https://github.com/Hsief/FMCW-simulator/tree/main) · [Algorithm instructions](https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/README.md) · [English manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) · [中文手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html)

## Unified version

The browser simulator, native C++17 measurement core, research and reproduction tools, and moving-platform Doppler visualization now share the `main` branch. The original `/next/` URL redirects to the root workbench. The larger point rendering and signed radial-velocity colors are retained.

## Three upstream integrations

- **FMCW-LIO**: the pinned official IMRL C++ implementation, run through ROS 1 Noetic offline replay. Requires FMCW returns and IMU.
- **Doppler-ICP**: the official Open3D 0.19 implementation of Aeva's method, run through the Python subprocess bridge.
- **Dynamic-ICP**: the pinned JMUWRobotics author implementation, using its NumPy backend through the same bridge.

The integrations produce estimated TUM trajectories and accumulated PLY maps. These are estimated-pose maps; the ICP wrappers do not add loop closure. Missing dependencies and incompatible inputs produce explicit errors. They do not fall back to a differently named demonstration solver. The seven in-browser reference solvers are still available.

## Downloads

| File | Use |
|---|---|
| `FMCW-Sim-Windows-x64.zip` | Windows x64 Release executables, compiled web app and adapter sources |
| `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04+/WSL x86_64 Release executables, compiled web app and adapter sources |
| `FMCW-Sim-Web.zip` | Standalone compiled web app; launch using Python without Node.js |
| `FMCW-Sim-Tutorial.zip` | Complete Chinese and English illustrated HTML user manuals; extract and open `index.html` directly |
| `FMCW-Sim-Integrations.zip` | Pinned upstream installation, adapters, bridge and native data converters |
| `FMCW-Sim-Algorithm-Evidence.zip` | Actual upstream replay outputs, estimated maps and checks from this build |
| `REVISION.txt`, `BUILD-SOURCES.txt`, `SHA256SUMS.txt` | Exact source revision, CI run and asset integrity |

Extract the entire package. Windows: run `start.cmd`. Linux/WSL: `python3 start.py`. The generator is under `bin/`. Windows requires the Visual C++ x64 runtime; Linux targets the standard Ubuntu 22.04 runtime with `libgomp1` and `libstdc++6`. Python 3.11+ is needed for launchers and evaluation. The external algorithms have additional dependencies documented in `integrations/README.md`; the ROS algorithm runs on Linux/Docker.

All compiled assets in this release are built from the commit in `REVISION.txt`. The release workflow requires successful native tests and real upstream replay jobs before publication. The small integration sequences verify execution and data isolation; they are not a new large-scale accuracy comparison.

## Illustrated user manual

The complete [English manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) and [Chinese manual](https://hsief.github.io/FMCW-simulator/tutorial/index.html) cover installation, first drive and controls, the research workbench, scenes and carriers, every sensor/scan/noise/IMU control, recording and recovery, dataset modes A–E, three upstream algorithms, evaluation, exports and native tools, project editing, moving-platform capture and troubleshooting. Both versions include a chapter-preserving language switch, search, chapter menus, copyable commands, parameter tables, real screenshots, image enlargement and print styling. The tutorial works offline without third-party scripts. Manuscript deliverables are supplied separately and are not included in this project or these release assets.

Project code is MIT licensed. Upstream algorithms, dependencies and scene assets retain their own licenses and notices. No calibrated digital twin of a particular commercial sensor is claimed.
