# What limits offline dataset generation?

[Build and replay](../../../benchmarks/performance/README.md) · [Input and binary digests](plan.json) · [36 trial records](runs.csv) · [12 group summaries](summary.csv) · [Earlier Alpine Pass benchmark](../../SITE_PERFORMANCE.md)

At 180 columns and four requested threads, the Alpine Pass intersector handled 2.418 million queries/s. The same firing schedule produced a complete offline dataset at 0.260 million emitted rays/s. The difference matters when choosing a batch size. Over this 12 s simulated interval, the static index took 477.5 ms to build once and output took 500.5 ms. The measurement stage took 37.0 ms. A faster traversal alone would leave the cost of indexing the mountain and writing the data.

## Design

The timing build uses the C++ core from the [recorded checkout](https://github.com/Hsief/FMCW-simulator/tree/7cf69e4c811652cb5423e505d9df6a8c57b66939/cpp_core). The newly written probe and CLI file hashes are also in [plan.json](plan.json). The host was an AMD Ryzen 9 9950X (16 cores, 32 logical CPUs) running Windows 11 x64 build 26200, Python 3.12.7, MSVC 19.44.35228 C++17 Release (/O2 /Ob2 /DNDEBUG /MD), Eigen 3.4.90 and OpenMP 2.0. The simulator uses double precision for geometric truth, float for point observations and buffered round-trip CSV formatting. Jobs ran serially with other development and browser experiments on the same machine. CPU affinity, clocks, scheduler and cache state were uncontrolled.

Each job spans 120 scans at 10 Hz with 16 rings, 60 or 180 columns (115,200 or 345,600 emissions), a 200 Hz IMU and a 1.65 m vertical lever arm. Level 1 seed 42 uses 0.02 m range and 0.05 m/s velocity standard deviations, 0.25 correlation and 1% dropout. The tunnel and street share 5 m/s straight motion. The mountain uses the first 12 seconds of the exported 6-DoF trajectory. Complexity and ray geometry both vary by scene. A triangle-count effect alone cannot be inferred. Each of three blocks uses an independently shuffled order of the same 12 conditions, drawn from the same Python RNG stream initialized at 731. The probe requests one or four OpenMP threads with dynamic teams disabled.

## Measurements

Each group has three trials. Rates divide total work by median elapsed time. Acceleration divides the one-thread median by the four-thread median at equal density. Memory is the largest process peak in each group. The table shows both thread counts for throughput and the four-thread stage medians per complete batch. Q measures queries, E measures end-to-end emissions, both in millions per second.

| Scene | Triangles | Columns | Q 1 / 4 | E 1 / 4 | Full speedup | BVH ms | Output ms | Peak MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Tunnel | 54 | 60 | 9.902 / 24.567 | 0.571 / 0.537 | 0.940 | 0.037 | 174.7 | 6.66 |
| Tunnel | 54 | 180 | 8.796 / 22.844 | 0.489 / 0.555 | 1.135 | 0.039 | 532.4 | 7.07 |
| Street | 9,770 | 60 | 2.061 / 5.946 | 0.364 / 0.491 | 1.348 | 10.952 | 156.6 | 10.23 |
| Street | 9,770 | 180 | 2.417 / 6.011 | 0.507 / 0.491 | 0.969 | 9.512 | 541.2 | 9.60 |
| Alpine Pass | 337,008 | 60 | 0.952 / 2.636 | 0.129 / 0.144 | 1.118 | 430.685 | 174.7 | 96.62 |
| Alpine Pass | 337,008 | 180 | 0.918 / 2.418 | 0.208 / 0.260 | 1.246 | 477.497 | 500.5 | 96.72 |

The intersection speedup ranged from 2.48 to 2.89. Full generation ranged from 0.94 to 1.35. Street at 180 columns and tunnel at 60 columns were slower by the median with four threads. The small number of repeats and overlapping ranges constrain timing comparisons. The raw rows retain every trial. See [summary.csv](summary.csv) for min–max wall time, ms/frame, offline frames/s and each stage. These runs exclude graphics, SLAM, Python postprocessing and optical IQ synthesis.

## Timer boundaries and integrity checks

* **Traversal.** A separate process precomputes origin, unit direction and time from the same pose function for one scan at a time. The timed section includes the parallel loop, Scene::intersect on each query and one range store per ray. The accumulated hit count must match full simulation. A serial checksum of hit ranges outside timing must repeat across thread counts. This process contributes no time or memory to the full-pipeline column.
* **Full pipeline.** Python perf_counter spans CLI launch to process exit. It includes input loading, construction, computation, CSV writing, metadata and file close. The OS can defer physical writes. Timing excludes SHA-256 computation and temporary dataset cleanup.
* **Stages.** The C++ steady clock measures SAHBVH construction and assignment after mesh loading, scan simulation with truth and IMU, statistical measurement and output. Output includes directory setup, stream creation, optional trajectory copy, pose evaluation for export, formatting, CSV writes, file close and config output. It measures application output rather than durable disk bandwidth. The shorter legacy field elapsed_s_including_io starts after file setup. The four stage totals exclude startup and loading. Each median is computed separately, so the medians do not generally sum to wall time.
* **Memory.** Windows reports the kernel peak working set of the full CLI process through file close. The Linux implementation reads ru_maxrss. The earlier [five-thread-count study](../../SITE_PERFORMANCE.md) used sampled RSS and a different executable. Its times and memory are reported separately.
* **Verification.** Six untimed production-CLI runs supplied one reference per scene and density. Every timed run checked all six output CSV hashes (seven on Alpine Pass, including trajectory.csv). Config JSON retains the requested threads and is excluded from byte equality. The 36 timed jobs processed 8,294,400 emissions. The Alpine Pass observation hashes also matched the corresponding 30 archived trials. The stand-alone check recomputes the summaries, checks the saved observation hashes and rechecks the historical join. Checking all stream bytes again requires running the generators.
