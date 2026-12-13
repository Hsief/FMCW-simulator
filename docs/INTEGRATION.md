# Building and extending the integrated branch

## Runtime boundary

The Vite entry point is `src/main.tsx`. The React workbench calls the existing TypeScript scanner and the Rapier world. Physics controls are integrated at a nominal 120 Hz, with one fixed-step accumulator derived from the rounded absolute scan boundary. The C++ library evaluates a continuous body trajectory at each emission. The Python tools estimate using observation files, then join references for evaluation. All three paths work without a GPU. WebGL and the software fallback differ visually.

The [measurement contract](SPEC_CONTRACT.md) defines FLU, ENU, the velocity sign, sensor mounting, and seconds on the trajectory clock. The nominal beam CSV is an explicit boundary. The browser continues to use its own clock and IMU semantics. A native library, JavaScript library and Python package do not share a single process or binary here. A WASM build would also need ownership rules for exact geometry, timestamp precision, memory growth and worker cancellation. Keep the current reference tests as a gate for any replacement.

## Build and test

On Ubuntu with Eigen 3.4+, CMake 3.20+, Ninja, OpenMP and GoogleTest 1.12+ installed, use the following commands from a checkout of `feat/next-gen-fmcw-simulator`. The [Windows guide](WINDOWS.md) describes the precompiled distribution. When no system GoogleTest is available omit `-DFMCWSIM_SYSTEM_GTEST=ON` to use the pinned archive.

~~~sh
cmake -S cpp_core -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DFMCWSIM_SYSTEM_GTEST=ON
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure --no-tests=error
python3 -m pip install numpy scipy
python3 -m unittest discover -s research -v
python3 research/validate_native.py build/fmcw_dataset --threads 2
python3 bridge/test_bridge.py
python3 bridge/test_inprocess.py
~~~

Use Node 22+ with Bun for the locked browser build. The release checks use the same model preparation routine as Vite. Install Playwright outside the project and make the package available to the CommonJS scripts through NODE_PATH.

~~~sh
bun install --frozen-lockfile
bun run assets:verify
bun run lint
bun run test
bun run validate:research
bun run validate:external
bun run validate:parity build/fmcw_parity
node --import tsx scripts/site_parity.ts build/fmcw_site_parity build/t04-run
bun run build
python3 scripts/package_preview.py FMCW-Sim-Web.zip
bun run preview --port 4173 --host 127.0.0.1
~~~

In a second terminal set `FMCW_PREVIEW_URL=http://127.0.0.1:4173/`, then run `node scripts/validate_browser.cjs`, `node scripts/validate_sites.cjs` and `node scripts/validate_studio.cjs evidence metrics/report.json`. The last argument is optional and comes from the [experiment kit](RESEARCH_KIT.md). The studio test exports a real browser schedule to `evidence/rays.csv`. Run the dataset CLI using that file and the same rate to exercise the full exchange. Consult the [independent CI workflow](../.github/workflows/next-validation.yml) for exact commands and the Ubuntu 22.04 ROS 2 build. This workflow has read-only repository permissions and no Pages deployment step.

## Sensor and algorithm extensions

The [T04 mesh verifier](SITE_PARITY.md) transfers a static, indexed web mesh
and three moving-sensor schedules to the native BVH. Choose a new directory
for each run. This is a separate check from the single-frame CSV exchange.

- **Custom firing.** Try `build/fmcw_dataset --scene street --rate 20 --frames 3 --rays research/example_rays.csv --out mydata`. Order defines `ray_id`. The CSV columns are seconds, three components of a unit vector and the ring number. The sample points downwards on purpose. A time exactly at T is invalid. Use `ScanTable` directly when each frame has its own schedule. The CLI preserves the custom CSV in its output.
- **Custom trajectory and dynamic objects.** Implement `ITrajectorySE3::evaluate(t)` as an immutable deterministic function, or use `CubicBSplineSE3` within its declared support. The trajectory provides body orientation, world position/velocity/acceleration and body angular velocity. Use `SimConfig::T_BL` once. Construct a local `SAHBVH` for each rigid target and attach its own trajectory. Use the [native example](../cpp_core/README.md) and [optical example](../cpp_core/cli/optics.cpp) as starting points.
- **Multiple sensors.** For native experiments make a separate simulator and measurement state per sensor, all querying the same immutable world and absolute trajectory. Give independent stochastic streams distinct seeds. Deduplicate common IMU ticks when two sensors share a physical IMU. The ready-made CLI generates one LiDAR and one IMU, plus the paired range-only ablation.
- **External estimates.** See [the observation-only example](../research/estimate.py), [post-run evaluator](../research/evaluate.py), [legacy web bridge](../bridge/README.md) and [adapter documentation](algorithm-integration.md). Web 40-byte packets, native 32-byte observations and fp64 labels are separate formats. Treat a 32-byte raw file as little-endian. A TUM trajectory is not a point cloud. Keep the pose and time grid exact when scoring a new algorithm.
- **Validation.** Run [paired performance measurements](NATIVE_BENCH.md), [per-ray checks](PARITY.md), [carrier tests](CARRIERS.md) and [site probes](SITES.md). Retain negative cases in the logs. A test that passes only after changing signs or dropping boundary returns does not establish equivalence.

## Limits and next work

Use deployment-specific hardware counters for GPU utilization. A WebGPU capability bit is not a measurement of GPU running time. The browser and native microbenchmarks isolate different workloads. Do not compare their throughput directly. Current long-sequence tests use a prescribed straight trajectory, without feedback from an estimator. Future work should validate turning and rotating targets on held-out measurements, add shared scene streaming, quantify plant and wire model errors, and calibrate optical residuals on disjoint sensor runs before making hardware claims.
