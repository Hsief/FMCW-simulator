# Developer Guide

This guide covers repository architecture, build commands, unit testing, open-licensed asset verification, and regenerating live software showcase media.

## Repository Layout

```text
FMCW-simulator/
├── assets/                   # CC0 asset manifest (Poly Haven / ambientCG references)
├── bridge/                   # Hardened Python local external SLAM bridge & C++/ROS2 templates
│   ├── bridge_server.py      # Loopback HTTP + 40B binary + subprocess bridge
│   ├── sample_external_slam.py # Verified reference Doppler IRLS external solver
│   ├── example_cpp_adapter.cpp # C++17 binary protocol adapter template
│   ├── ros2_bag_adapter.py   # ROS2 bag ingestion template
│   ├── Dockerfile            # Optional containerized bridge
│   └── test_bridge.py        # 5 security & integration tests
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
│       ├── world.ts          # 9 procedural worlds, chunk streaming, OSM GeoJSON importer
│       ├── scenes.ts         # Presets, spawn points, carrier configs
│       ├── physics.ts        # Rapier3D 120Hz rigid-body vehicle & 6-DOF UAV physics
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
│       ├── slam/             # 7 modular zero-GT-leakage SLAM implementations
│       └── *.test.ts         # Node native unit test suites (28 tests)
├── README.md                 # English GitHub homepage
└── README.zh-CN.md           # Simplified Chinese GitHub homepage
```

## Development Commands

```bash
# Install dependencies
npm install

# Start Vite dev server on http://localhost:3000
npm run dev

# TypeScript strict type-check
npm run lint

# Production Vite build
npm run build
```

## Automated Test Suites

All pure simulation, physics, scan-pattern, and bridge logic is covered by automated tests:

```bash
# Run all 28 TypeScript unit tests (math, core SLAM, Rapier3D physics, 11-pattern LiDAR)
npx tsx --test src/core/*.test.ts

# Run all 5 local bridge security & subprocess integration tests
python3 bridge/test_bridge.py

# Verify open-licensed asset manifest integrity
node scripts/fetch_assets.mjs --verify-only
```

## Architectural Invariants

When contributing to `src/core/`, preserve these five non-negotiable invariants:

1. **Zero Ground-Truth Leakage:** SLAM algorithms in `src/core/slam/` must only accept noisy `LidarFrame` and `ImuSample[]` packets — never `WorldState` or ground-truth poses.
2. **Exact Modality Honesty:** ToF presets (`modality === 'tof'`) must strictly emit `doppler === 0` and never synthesize velocity channels.
3. **No Silent Ray Decimation:** `scanEngine.ts` must strictly preserve `pointsPerSecond = pointsPerFrame * frameRateHz` and report budget warnings rather than silently dropping rays.
4. **Unified Render / Physics / Raycast Geometry:** Bridges, tunnels, and garages must generate matching Three.js visual meshes, Rapier3D colliders, and `three-mesh-bvh` raycast meshes.
5. **Hardened Local Bridge:** Never re-enable wildcard CORS (`*`), unauthenticated execution, `shell=True`, or default `0.0.0.0` binding in `bridge/bridge_server.py`.

## Re-Recording Live Software GIFs

All GIFs in `docs/media/` are captured from the running app using Playwright CLI and FFmpeg:

```bash
# Ensure http://localhost:3000 is running, then run:
bash scripts/record_demos.sh http://localhost:3000
```
