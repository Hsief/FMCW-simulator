# Contributing to FMCW-Sim

Thank you for your interest in contributing to **FMCW-Sim**! We welcome contributions from robotics engineers, SLAM researchers, sensor physicists, 3D technical artists, and open-source developers.

## Ways to Contribute

- **SLAM Algorithms & External Adapters:** Add new in-browser TypeScript solvers under `src/core/slam/` or external Python/C++/ROS2 adapters under `bridge/`.
- **LiDAR Scan Patterns & Sensor Models:** Contribute new physical scan mechanisms, realistic noise models, or custom CSV scan schedules.
- **Open-Licensed 3D Worlds & Assets:** Submit CC0 or MIT-licensed GLB/OBJ models, PBR materials, or procedural world generators.
- **Datasets, Benchmarks & Tests:** Expand unit test coverage (`src/core/*.test.ts`, `bridge/test_bridge.py`) or report reproducible benchmark edge cases.
- **Documentation & Translations:** Improve guides in `docs/` or refine English / Simplified Chinese documentation.

## Development Workflow

1. **Fork & Branch:** Fork [Hsief/FMCW-simulator](https://github.com/Hsief/FMCW-simulator) and create a descriptive feature branch from `main` (e.g., `feat/kiss-icp-adapter` or `fix/risley-coverage`).
2. **Install & Run:**
   ```bash
   npm install
   npm run dev
   ```
3. **Follow Engineering Invariants:**
   - **Zero Ground-Truth Leakage:** SLAM algorithms must consume only sensor observations (`LidarFrame`, `ImuSample[]`).
   - **Scientific Honesty:** Never fabricate missing Doppler/GT fields on ToF presets or real datasets; explicitly mark commercial-inspired presets as `isApproximateModel: true`.
   - **Asset Licensing:** Only submit 3D models/textures with clear open licenses (CC0, MIT, Apache-2.0) and record provenance in `assets/manifest.json`.
   - **Bridge Security:** Preserve loopback binding, Bearer auth, `Origin` allowlist, and `shell=False` subprocess hardening in `bridge/bridge_server.py`.
4. **Verify Before Opening a Pull Request:**
   ```bash
   npx tsx --test src/core/*.test.ts
   npm run lint
   npm run build
   node scripts/fetch_assets.mjs --verify-only
   python3 bridge/test_bridge.py
   ```
5. **Open a Pull Request:** Include a concise summary of changes, verification output, and screenshots/GIFs for UI or 3D visual changes.

## Reporting Bugs & Requesting Features

Please open an [Issue](https://github.com/Hsief/FMCW-simulator/issues) with:
- OS, browser version, and GPU (or WSL2/Python version for bridge issues)
- Steps to reproduce or minimal sensor/dataset config
- Console output or relevant test failure logs

## Code of Conduct

All contributors and community members are expected to uphold our [Code of Conduct](CODE_OF_CONDUCT.md).
