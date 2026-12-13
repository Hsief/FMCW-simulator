# Native dataset performance

[Measured results and timer definitions](../../docs/paper/performance/README.md)

Check the archived comparison with Python 3.9 or later. No C++ compiler, private data or GPU is needed for the check.

~~~sh
python -B benchmarks/performance/check.py
~~~

For a new measurement, use a C++17 toolchain with OpenMP, Eigen 3.4+, CMake 3.20+, Ninja and Python 3.9+. On Windows use an x64 MSVC developer command prompt with the CL environment variable set to /utf-8 /bigobj. If Eigen is outside the CMake package search path pass -DEigen3_DIR=... to configure. Use a single-configuration build. From the checkout root run

~~~sh
cmake -S benchmarks/performance -B build/perf -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build/perf --target fmcw_profile --parallel 2
python -B benchmarks/performance/run.py --build build/perf --out trial-small --frames 4 --repeats 1
python -B benchmarks/performance/check.py trial-small
~~~

The small run covers both built-in scenes. For the full matrix, prepare the [shared Alpine Pass mesh](../../docs/SITE_IMPORT.md) with Node.js 22 and the locked Bun dependencies. Use a new output folder on a local disk. The default configuration generates several GB of CSVs in sequence, checks them and releases each temporary dataset. The underlying filesystem and page cache can affect timing.

~~~sh
bun install --frozen-lockfile
node --import tsx scripts/export_site.ts alpine_pass alpine
python -B benchmarks/performance/run.py --build build/perf --site alpine --out trial-full --frames 120 --repeats 3
python -B benchmarks/performance/check.py trial-full
~~~

The build produces the original CLI and a separate timed copy. The latter uses the same library and data writer. A source anchor mismatch stops generation to prevent a timer from silently moving if the CLI changes. Each configuration first generates an untimed reference with the original executable. Every timed trial verifies all CSV SHA-256 values against its corresponding local reference. A generator failure, a changed stream or a mismatch in hit counts stops the run and leaves the plan and completed rows available. Fresh runs can vary in timing, executable hashes and platform-specific floating-point formatting. The checked-in report uses one host and compiler.
