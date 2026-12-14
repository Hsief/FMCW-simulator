# Native Level 0 benchmark and regression

**What to report:** source revision, build mode, CPU, threads, identical input workload, elapsed-time boundary and output identity. The recorded timing below is a result for the listed machine, not a throughput guarantee.

The original P1 baseline is `2991abf543a83a3bbdf75a702ce5dc50a578e465`. All
18 files under its `cpp_core` were checked against their Git blob IDs.
The benchmark uses the unchanged `cli/main_smoke.cpp` in both builds.

## Workload and optimization

A rotating scanner fires 64 beams simultaneously at each of 1,000 columns.
Evaluating body motion, sensor origin and lever-arm velocity at every beam
repeated identical work. Each OpenMP worker now keeps its latest exact
emission time and LiDAR pose inputs for the duration of one call. A different
time, even a one-ULP difference, triggers a fresh evaluation. Column boundaries
crossing worker partitions may duplicate that evaluation. Ray direction,
occlusion, target motion, radial velocity and the random stream remain per ray.

The serial test uses 43 columns of 17 beams. The grouped order needs 43
trajectory evaluations for rays, the interleaved order needs 731, and both
also sample the IMU. After undoing the permutation of ray IDs, all point and
truth bytes agree. Another test exercises adjacent representable timestamps.
Scanners with a unique emission time per ray get no reuse from this cache.

## Measured elapsed time

Windows x64, AMD Ryzen 9 9950X, MSVC 19.44.35228, OpenMP, CMake 3.31.6,
Ninja 1.12.1, Eigen 3.4.90 and GoogleTest 1.15.2. Release builds used
`/O2 /Ob2 /DNDEBUG /MD /utf-8 /bigobj`. The same machine ran both versions.
Each row is the median of six process medians per version. Consecutive
pairs alternate A/B and B/A to reduce order effects. Each process discards
two warm-up frames and times 31 repeats of the same frame. A lower time is
better. Reduction is 100 × (before − after) / before.

| Threads | P1 (ms) | Integrated Level 0 (ms) | Time reduction |
|---:|---:|---:|---:|
| 1 | 22.82790 | 19.22275 | 15.79% |
| 8 | 4.13715 | 3.65695 | 11.61% |
| 32 | 3.98470 | 3.57490 | 10.28% |

The instrumented region includes allocation, scan simulation, compaction
and IMU generation. It excludes BVH and scan-table construction, rendering,
I/O, SLAM and Level 1 noise. The scene has 1,464 triangles and a moving
rigid box. Each run produced 64,000 hits including 2,607 moving hits and
20 IMU samples, checksum 1241018.946307. The host was shared with development
tasks. Scheduling and clock variation affect the medians, especially at 32
threads. These figures describe this workload only.

## Independent byte comparison

A separate program rebuilt both source trees and wrote the complete first
measured frame in the same order. Each stream contains all 32-byte Point4D
records, then all 120-byte Point4DGT records, then IMU time, body specific
force XYZ and angular rate XYZ as seven doubles per sample. The program
compares bytes directly. All four streams (baseline and candidate, 1 and 8
threads) contained 9,729,120 bytes and matched exactly on this host.

```text
SHA-256  999095f18b37c1d25db2a1cbef88c111743e195a1b540061bbdaee89a719144e
```

Floating-point library implementations can differ across platforms. Use
same-host paired comparisons and the analytic P1 thresholds when porting.

## Reproduction

From the repository root use a C++17 environment with Ninja, CMake 3.20+,
Eigen 3.4+, OpenMP, Python 3.9+ and GoogleTest. On Windows start an x64
MSVC developer shell. Set `CL=/utf-8 /bigobj` and `CMAKE_GENERATOR=Ninja`
in the environment. Set `Eigen3_DIR` to the directory containing
`Eigen3Config.cmake` if needed. For an offline CTest build append
`-DFETCHCONTENT_SOURCE_DIR_GOOGLETEST=/absolute/path/to/googletest-1.15.2`
to both configure commands. Use an unused path for the detached worktree.

```sh
git worktree add --detach ../fmcw-p1 2991abf543a83a3bbdf75a702ce5dc50a578e465
cmake -S ../fmcw-p1/cpp_core -B build/base -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release
cmake -S cpp_core -B build/new -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release
cmake --build build/base --parallel 8
cmake --build build/new --parallel 8
ctest --test-dir build/base --output-on-failure --no-tests=error
ctest --test-dir build/new --output-on-failure --no-tests=error
python cpp_core/tools/paired_smoke.py build/base/main_smoke.exe build/new/main_smoke.exe --threads 1 8 max --pairs 6 --repeats 31
python cpp_core/tools/compare_records.py ../fmcw-p1/cpp_core cpp_core --threads 1 8
```

Remove the executable suffix on Linux. On machines with fewer than eight
workers choose a supported count. The comparison script creates temporary
standalone probes from matching smoke sources and builds the library twice.
Its extra I/O is isolated from the timing benchmark. Run CTest separately
as shown above to exercise every required physical check.
