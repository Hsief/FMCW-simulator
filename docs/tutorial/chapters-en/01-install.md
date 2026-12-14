# Installation and Startup

## 1. Installation Options

### 1.1 Online Application, Release Packages, and Source Code

| Intended use | Entry point or file | Requirements | Available functions |
|---|---|---|---|
| Drive immediately, design sensors, and record short sequences | [Online workbench](https://hsief.github.io/FMCW-simulator/) | A modern browser with WebGL2 support | Browser physics simulation, built-in reference algorithms, and dataset import/export; no account or API key is required |
| Local web application and native generator on Windows | `FMCW-Sim-Windows-x64.zip` | Python 3.11+; the native programs also require the Microsoft Visual C++ x64 runtime | Compiled web application, Windows x64 native executables, and bridge/adapter source code |
| Local web application and native generator on Ubuntu / WSL | `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04+ x86_64, Python 3.11+, `libgomp1`, and `libstdc++6` | Linux native tools and web application corresponding to the unified release |
| Offline web application only | `FMCW-Sim-Web.zip` | Python; this handbook recommends 3.11+ | Compiled frontend and built-in algorithms; upstream algorithm environments are not included |
| Install upstream algorithms on the local host | `FMCW-Sim-Integrations.zip` or the complete source tree | Git. CPython 3.11 is recommended for DICP and Dynamic-ICP, with 3.12 wheels also available on x86_64. FMCW-LIO uses a separate Linux ROS 1 environment. | Adapters, replay, and map output for the actual DICP, Dynamic-ICP, and FMCW-LIO implementations |
| Modify the code or host a website | Git source tree | Node.js 22.12+, Bun or npm; a separate compiler toolchain for C++ | Development, testing, web builds, and native compilation |

Download release assets from the [v1.0.0 Release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0). File names, source revisions, and integrity information are recorded in `README-RELEASE.txt`, `REVISION.txt`, `build.json`, and `SHA256SUMS.txt`. Upstream dependencies are optional installations. They are neither embedded in the browser nor packaged as a ROS environment running inside the web page.

### 1.2 Windows Release: Extraction and Startup

1. Extract the entire ZIP into a writable directory, such as `D:\FMCW-Sim`. Run the application from the extracted directory rather than the archive preview, and retain all files rather than copying only `index.html`.
2. Install Python 3.11 or later. Verify that PowerShell can find it with `py -3 --version` or `python --version`.
3. Double-click `start.cmd`. The launcher prefers `py -3` and otherwise uses `python`.
4. Keep the terminal window open. The launcher attempts to open `http://127.0.0.1:3000/` automatically; the address can also be entered manually.
5. Press `Ctrl+C` in the terminal to stop the local web server. Closing the browser tab does not stop the server.

The launcher serves static files from `site/` only and binds to `127.0.0.1:3000`. If the port is occupied, stop the existing local service before retrying. Opening `site/index.html` directly through `file://` can prevent JavaScript modules, WASM, and assets from loading correctly.

To run the native tools, open PowerShell in the extracted directory:

```powershell
.\bin\main_smoke.exe --threads 1
.\bin\fmcw_dataset.exe --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample01
```

`sample01` must not already exist. Use a different output directory for each independent experiment. The native measurement generator does not require Node.js. A missing VC++ runtime can cause Windows to report missing DLLs; this is a native startup dependency issue and is independent of whether the vehicle is visible in the web application.

### 1.3 Ubuntu and WSL

Extract the Linux release and run the following command from its directory:

```bash
python3 start.py
```

Example native commands:

```bash
./bin/main_smoke --threads 1
./bin/fmcw_dataset --scene dynamic --frames 30 --rate 10 --columns 180 --level 1 --seed 42 --out sample01
```

Install `libgomp1` and `libstdc++6` on Ubuntu if the system runtime libraries are missing. Use the Linux binaries from the `.tar.gz` package in WSL; the `.exe` files in the Windows `.zip` are Windows programs. Access from a Windows browser to WSL localhost depends on the local WSL networking configuration. If the connection fails, run the frontend and bridge in the same environment, or use the offline file workflow. A browser bridge connection is not required to run the algorithms offline.

### 1.4 Source Installation with the CI Bun Workflow

The locked Vite version is 8.4.2 and requires Node `^20.19.0 || >=22.12.0`. Project CI uses Node 22. Node 22.12+ is recommended; the Node 18 requirement in older documentation does not apply to the current dependency lock. The Bun lockfile is `bun.lock`. Use `--frozen-lockfile` to reproduce the current dependencies.

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
git checkout v1.0.0
bun install --frozen-lockfile
bun run assets:verify
bun run dev
```

Open `http://localhost:3000/`. The development command in `package.json` specifies `--port=3000 --host=0.0.0.0`, whereas the release launcher binds only to the local host. To restrict the development server to the local host, run `bunx vite --port 3000 --host 127.0.0.1`.

The same scripts can be run with npm: `npm install`, `npm run dev`, and `npm run build`. The repository commits a Bun lockfile, however, so npm dependency resolution is not guaranteed to reproduce the validated locked versions exactly. No OpenAI API key is required or supplied.

Common development commands:

| Command | Function | Use |
|---|---|---|
| `bun run dev` | Vite development server on port 3000 | Frontend changes and interactive debugging |
| `bun run lint` / `bun run typecheck` | TypeScript static checking | After changing TS/TSX files |
| `bun run test` | Prepare models, then run `src/core/*.test.ts` | Validate core logic |
| `bun run assets:verify` | Verify the asset manifest | Check asset completeness after obtaining the source |
| `bun run assets:fetch` | Download missing manifest assets | When asset verification specifically reports missing files |
| `bun run build` | Generate `dist/` for deployment with relative paths | Local offline packages or standard static websites |
| `bun run preview --port 4173 --host 127.0.0.1` | Preview an existing `dist/` build | Inspect a production build |
| `VITE_BASE_PATH=/FMCW-simulator/ bun run build` | Build for the GitHub Pages project subpath | Deploy under the repository-named subpath |

In Windows PowerShell, set the Pages base path with `$env:VITE_BASE_PATH='/FMCW-simulator/'`, then run `bun run build`. A standard local release build uses the relative base path `./` and does not require this variable.

### 1.5 Native C++ Compilation

Requirements are CMake 3.20+, a C++17 compiler, and the CMake configuration for Eigen 3.4+. The complete parallel test suite also requires OpenMP. FetchContent downloads GoogleTest 1.15.2 using a fixed SHA-256. On Ubuntu, install `build-essential cmake ninja-build libeigen3-dev`, then run:

```bash
cmake -S cpp_core -B build/p1 -DCMAKE_BUILD_TYPE=Release
cmake --build build/p1 --parallel
ctest --test-dir build/p1 --output-on-failure
build/p1/main_smoke --threads 1
build/p1/main_smoke --threads max
```

For an offline build, specify `-DFETCHCONTENT_SOURCE_DIR_GOOGLETEST=/path/to/googletest-1.15.2`. If GTest 1.12+ is already installed, use `-DFMCWSIM_SYSTEM_GTEST=ON`. To build only the serial library, use `-DFMCWSIM_OPENMP=OFF -DBUILD_TESTING=OFF`. A serial build does not validate parallel determinism. On Windows, use the corresponding Visual Studio CMake toolchain and add `--config Release` during the build. The installation path must match the Eigen3 configuration.


[S01]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx
[S02]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RELEASE-v1.0.0.md
[S03]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_release.py
[S04]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_preview.py
[S05]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/CMakeLists.txt
[S06]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/package.json
[S07]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bun.lock
[S08]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/PlayModeHud.tsx
[S09]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1196-L1410
[S10]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/Viewport3D.tsx
[S11]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/routePlanner.ts
[S12]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L910-L1077
[S13]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/challenges.ts
[S14]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/world.ts
[S15]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/carriers.ts
[S16]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/LeftConfigPanel.tsx
[S17]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/backends.ts
[S18]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DatasetCenterView.tsx
[S19]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/algorithm-integration.md
[S20]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/ExportAndAdapterView.tsx
[S22]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DrivingHudOverlay.tsx
[S23]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1078-L1193
[S24]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/datasets.md
[S25]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1889-L2045
[S26]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/dataset.ts
[S27]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/README.md
[S28]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/requirements.txt
[S29]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/backends.py
[S30]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bridge/bridge_server.py
[S31]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/.github/workflows/release-v1.yml
[S32]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/run_fmcw_lio.py
[S33]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/AlgorithmHubView.tsx
[S34]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/cli/dataset.cpp
[S35]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RESEARCH_KIT.md
[S36]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/StudioTools.tsx
[S37]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/MotionCapturePanel.tsx
[S38]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/motionComparison.ts

## First-launch acceptance check

1. Run the launcher from the extracted application directory and open the address it prints. Do not open the simulator's root `index.html` directly. The standalone offline manual may be opened as a file.
2. Wait for the Bistro blocks to finish loading. If loading remains slow, select the lightweight city scene and start a new recording after the switch. Do not mix frames from separate scenes.
3. Confirm that the viewport, carrier, and current scan have appeared. C++ and ROS are not prerequisites for the online workbench; install them only for native generation or the corresponding upstream integration.
4. Preserve the release archive's directory layout and check `REVISION.txt` and `SHA256SUMS.txt`. Extract upgrades into a new directory so existing recordings and settings are not overwritten. Browser storage is scoped to the site origin. Export any records to retain before switching hosts or ports.
