# FMCW-Sim · Native LiDAR and IMU simulator

C++17 library for ideal coherent FMCW LiDAR and IMU measurements with an optional [Level 1 observation stage](../docs/MEASUREMENT.md). The `fmcw_dataset` executable generates paired synthetic sequences. [Run an example](../docs/RESEARCH_KIT.md) or [compare individual returns with the web engine](../docs/PARITY.md). The separate [optical edge experiment](../docs/OPTICS.md) is an uncalibrated Level 2 component.
Read the [coordinate, clock and output contract](../docs/SPEC_CONTRACT.md) first.
See [the verification record](../docs/P1_VERIFICATION.md) for the measured results.

## Build and verify from the repository root

Use CMake 3.20+, Eigen 3.4+ with its CMake config, a C++17 compiler and OpenMP
for the full test suite. GoogleTest 1.15.2 is downloaded by FetchContent with
SHA-256 verification. Offline builds may set
`-DFETCHCONTENT_SOURCE_DIR_GOOGLETEST=/path/to/unpacked/googletest-1.15.2`
or use `-DFMCWSIM_SYSTEM_GTEST=ON` with an installed GoogleTest 1.12+.

```sh
cmake -S cpp_core -B build/p1 -DCMAKE_BUILD_TYPE=Release
cmake --build build/p1 --parallel
ctest --test-dir build/p1 --output-on-failure
build/p1/p1_verification --gtest_output=xml:build/p1/results.xml
build/p1/main_smoke --threads 1
build/p1/main_smoke --threads max
```

For use from another CMake project, add this directory with `add_subdirectory`
and link `fmcwsim::fmcwsim`. To build a serial library without the verification
suite, configure `-DFMCWSIM_OPENMP=OFF -DBUILD_TESTING=OFF`. Without OpenMP,
the mandatory thread test fails explicitly. A serial build cannot establish
parallel determinism.

## Minimal example

```cpp
#include <fmcwsim/simulator.hpp>
#include <iostream>

int main() {
    using namespace fmcwsim;
    TriangleMesh wall;
    wall.addQuad({20,-30,-4},{20,30,-4},{20,30,8},{20,-30,8},1);
    Scene scene;
    scene.mesh = SAHBVH(wall);
    auto motion = AnalyticTrajectorySE3::constantVelocity({0,0,0},{3,0,0});
    SimConfig config;
    config.T_BL.p_BL = {0.4,0.0,1.8};
    auto table = SolidStateGrid(0.1,201,31,1.0,0.3);
    auto frame = Simulator(config).simulate(scene,motion,table,0.0,0);
    std::cout << frame.points.size() << " hits, " << frame.imu.size() << " IMU samples\n";
}
```

Build static meshes and local object acceleration structures once. Supply each
moving object's own immutable trajectory and keep all inputs valid throughout
a call. A frame contains two equally sized, ray-ordered arrays. To look up a
beam after a miss use `table.rays()[hit.ray_id]`. The native wire record is
32 bytes. Truth records occupy 120 bytes. No browser binary decoder is involved.

## Scope

The Risley table is an ideal two-deflector pattern, not a calibrated product.
A sphere is an exact primitive. Triangle results describe the supplied mesh.
The smoke program times simulation only, including output allocation, per-ray
motion, hits, stable compaction and IMU sampling. It excludes table and BVH
construction. Its purpose is a reproducible CPU check, not end-to-end scene
performance. There is no calibrated noise, waveform processing or browser binding.
