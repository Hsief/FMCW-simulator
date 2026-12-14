# Developer Guide

This guide covers repository architecture, build commands, unit testing, open-licensed asset verification, and regenerating live software showcase media.

## Repository layout and runtime boundaries

```text
FMCW-simulator/
├── assets/                   # CC0 asset manifest (Poly Haven / ambientCG references)
├── bridge/                   # Hardened Python local external SLAM bridge & C++/ROS2 templates
│   ├── bridge_server.py      # Loopback HTTP + 40B binary + subprocess bridge
│   ├── sample_external_slam.py # Verified reference Doppler IRLS external solver
│   ├── example_cpp_adapter.cpp # C++17 binary protocol adapter template
│   ├── ros2_bag_adapter.py   # ROS2 bag ingestion template
│   ├── Dockerfile            # Optional containerized bridge
│   └── test_bridge.py        # Bridge auth, validation, and worker checks
├── docs/                     # Documentation & live-captured showcase media
│   ├── media/                # Logo, banner, architecture SVG, 11 real GIFs, world screenshots
│   └── *.md                  # User, sensor, dataset, algorithm, and developer guides
├── scripts/
│   ├── fetch_assets.mjs      # Asset manifest validator & optional CC0 asset fetcher
│   ├── record_demos.sh       # Reproducible Playwright + FFmpeg live GIF recorder
│   └── render_media_boards.mjs # Multi-panel media board composer
├── src/
│   ├── components/           # React UI workspaces (Viewport3D, SensorDesignerView, HUD, etc.)
│   └── core/                 # Pure TypeScript simulation, physics, sensor & SLAM engines
│       ├── world.ts          # Authored and procedural scene geometry
│       ├── scenes.ts         # Presets, spawn points, carrier configs
│       ├── physics.ts        # Rapier carrier and collider integration
│       ├── meshBvh.ts        # three-mesh-bvh triangle BVH raycaster
│       ├── scanEngine.ts     # 11 scan mechanisms, 14 presets, coverage & CSV parser
│       ├── sensor.ts         # 4D FMCW/ToF LiDAR & multi-IMU observation generator
│       ├── fmcwSignal.ts     # Single-echo up/down-chirp waveform & Radix-2 FFT
│       ├── pbrAssets.ts      # Procedural PBR texture generator & material library
│       ├── dataset.ts        # PCD/PLY/CSV/BIN/TUM parser & field integrity audit
│       ├── reconstruction.ts # PCA surfel reconstruction & provenance tagging
│       ├── evaluation.ts     # SE(3) Umeyama alignment, ATE, RPE, observability
│       ├── experimentRunner.ts # Locked-observation multi-algorithm benchmark runner
│       ├── bridgeClient.ts   # Browser client for local Python bridge
│       ├── slam/             # In-browser reference solvers
│       └── *.test.ts         # Node test suites
├── README.md                 # English GitHub homepage
└── README.zh-CN.md           # Simplified Chinese GitHub homepage
```

## Development Commands

Run these commands at the repository root with Node.js 22.12+ and Bun. Use the checked-in lockfile for installation. The preview server and native C++ generator are separate entry points.

```bash
bun install --frozen-lockfile
bun run typecheck
bun run assets:verify
bun run dev
```

For a local-only listener use `bunx vite --port 3000 --host 127.0.0.1`. A source Vite build runs with `bun run build`; use `bun run build:pages` when checking the GitHub Pages base path.

## Run the check that covers your change

| Change | Check from the repository root | Expected result |
| --- | --- | --- |
| TypeScript, sensor controls, scene logic | `bun run typecheck` and `bun run test` | Exit 0. The package test command prepares bundled model fixtures before starting the Node suite. |
| Public assets or provenance | `bun run assets:verify` | The declared manifest checks pass. Review asset licences separately. |
| NDJSON worker or HTTP bridge | `python3 bridge/test_bridge.py` and `bun run validate:external` | Bridge and offline replay checks exit 0. Upstream adapters additionally need the dependencies in [the integration instructions](../integrations/README.md). |
| Data archive, recording or research settings | `bun run validate:research`, then follow [the browser smoke test](research-workflow.md#验证) | The scripted round trip restores frames and parameters. |
| Native generator | Follow [the native build and test guide](INTEGRATION.md#build-and-test) | Compile the C++ targets and run CTest. Web tests are not a substitute. |
| Illustrated manual | [Regenerate both languages](tutorial/README.md) | Verify both chapter counts, local image links and rendered equations. Do not patch generated HTML alone. |

`package.json` and the workflows define the actual commands. Do not copy historical test counts into a new verification report; report the output for the revision you ran.

## Architectural Invariants

When contributing to `src/core/`, preserve these five non-negotiable invariants:

1. **Zero Ground-Truth Leakage:** SLAM algorithms in `src/core/slam/` must only accept noisy `LidarFrame` and `ImuSample[]` packets — never `WorldState` or ground-truth poses.
2. **Exact Modality Honesty:** ToF presets (`modality === 'tof'`) must strictly emit `doppler === 0` and never synthesize velocity channels.
3. **No Silent Ray Decimation:** `scanEngine.ts` must strictly preserve `pointsPerSecond = pointsPerFrame * frameRateHz` and report budget warnings rather than silently dropping rays.
4. **Unified Render / Physics / Raycast Geometry:** Bridges, tunnels, and garages must generate matching Three.js visual meshes, Rapier3D colliders, and `three-mesh-bvh` raycast meshes.
5. **Hardened Local Bridge:** Never re-enable wildcard CORS (`*`), unauthenticated execution, `shell=True`, or default `0.0.0.0` binding in `bridge/bridge_server.py`.

## Re-Recording Live Software GIFs

The demo GIFs regenerated by this procedure are captured from the running app using Playwright CLI and FFmpeg:

```bash
# Ensure http://localhost:3000 is running, then run:
bash scripts/record_demos.sh http://localhost:3000
```
