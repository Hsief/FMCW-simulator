# Timing the full native dataset pipeline on Alpine Pass

**Read the timer boundaries first.** Distinguish native generation from writing, bridge processing and browser display. The Alpine Pass timing below is a measured run, not a performance target for other hardware.

[Per-run records](hill_benchmark.csv) · [Mesh and route contract](SITE_IMPORT.md)

## Protocol

```sh
node --import tsx scripts/export_site.ts alpine_pass alpine
python -m pip install psutil
python scripts/export_site_benchmark.py build/fmcw_dataset alpine alpine-perf \
  --frames 120 --repeats 3 --columns 60 180 --threads 1 2 4 8 16
```

Each trial launches a separate CLI process using the same 337,008-triangle
mesh, 6-DoF pose CSV and first 12 simulated seconds of the route. This is
a short segment of a large scene. The experiment uses rotating scans,
16 rings, 10 Hz, native default Level 1 noise and seed 42. The script
shuffles the ten combinations once per block using order seed 731. All
three blocks are included. No trial was dropped. The timer starts immediately
before process launch and ends on return. This includes PLY input, BVH
construction, pose interpolation, simulation and dataset output through
file close. The OS may cache writes. Mesh export, SHA-256 verification and
temporary directory cleanup are outside this interval.

Recorded hardware was a Ryzen 9 9950X with 32 logical CPUs on Windows x64.
The binary used MSVC 19.44 Release with OpenMP. Python 3.12.7 and psutil
5.9.0 sampled the child's resident memory approximately every 5 ms, subject
to Windows timer granularity. RSS below is the maximum sample across three
trials. Short peaks can be missed. Polling can also delay detection of
process exit. No GPU or rendering was used in this workload.

| Columns | Threads | Median s | Min–max s | Frames/s | Thousand emitted rays/s | Speedup | RSS MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 60 | 1 | 0.818 | 0.810–1.288 | 146.7 | 140.8 | 1.000 | 93.5 |
| 60 | 2 | 0.793 | 0.791–1.009 | 151.3 | 145.2 | 1.032 | 95.2 |
| 60 | 4 | 0.769 | 0.688–0.883 | 156.1 | 149.9 | 1.065 | 96.5 |
| 60 | 8 | 0.823 | 0.775–1.088 | 145.8 | 139.9 | 0.994 | 95.7 |
| 60 | 16 | 0.799 | 0.791–0.893 | 150.3 | 144.2 | 1.025 | 97.0 |
| 180 | 1 | 1.404 | 1.350–1.840 | 85.4 | 246.1 | 1.000 | 91.0 |
| 180 | 2 | 1.377 | 1.236–1.788 | 87.1 | 250.9 | 1.020 | 96.3 |
| 180 | 4 | 1.355 | 1.122–1.399 | 88.6 | 255.1 | 1.036 | 96.2 |
| 180 | 8 | 1.292 | 1.186–1.526 | 92.9 | 267.5 | 1.087 | 95.2 |
| 180 | 16 | 1.345 | 1.274–1.740 | 89.2 | 257.0 | 1.044 | 95.1 |

Frames/s and rays/s divide the work by the median wall time. Speedup
divides the single-thread median by the corresponding thread-count median.
Concurrent development work and filesystem caching were uncontrolled.
The timing intervals overlap. These results support only modest observed
differences in full-pipeline throughput. They do not identify an optimal
thread count, isolate BVH traversal performance, establish sustained
throughput or test long-run stability.

## Data identity

Each 60-column run emitted 115,200 rays, measured 105,971 returns and
wrote about 44.46 MiB. Each 180-column run emitted 345,600 rays, measured
317,735 returns and wrote about 133.89 MiB. For each density all seven CSV
streams were byte-identical across the 15 trials as checked by SHA-256.
The JSON config records the requested thread count and is excluded from
byte identity. This test applies to the same executable and inputs.

The script creates `platform.json`, `runs.jsonl` with all per-stream hashes,
and `summary.json`. The raw benchmark CSV here includes the observed stream
hash per run. Fresh benchmark inputs and outputs must use new directories.
The binary, mesh and trajectory SHA-256 values recorded for this run are

```text
binary     b100bb94d490592f55f779f98ae9002494e9661ed83cab7103dcffd79a3d2bf1
site.ply   9c071192260551a83f846f208a133f1c60c6062014570d3d9bcc69a9d152ae92
trajectory afda2dc1e8ddcdb42110c7ece69c7d6ce5e29b3ca3b4ca89dd936e9d0708f7b8
```

## Continuous native lap

A separate [one-process run](alpine-long.json) doubled all pose knot times for a full lap at about 3 m/s. The 2,321 seconds of simulation took 70.78 seconds of wall time on the same Windows CPU and binary. At 10 Hz, 16 × 60 rays, seed 42, Level 1 and eight threads, this produced 23,210 frames, 22,281,600 emissions, 18,972,335 ideal hits, 18,782,459 measured returns, 464,200 IMU samples and 8,378,384,969 CSV bytes. All stream row counts agreed with the counters. Every IMU and pose row was finite and the timestamp grids passed an absolute tolerance of 1 ps. The script hashes all CSV files after the timed interval.

The OS resident set peaked at 70.65 MiB or less **among 700 samples**. Medians over ten consecutive equal sample groups ranged from 46.75 to 46.82 MiB. This is a large-output functional test. It neither rules out slow leaks nor exercises a renderer for 30 wall-clock minutes. Acquisition settings and timing differ from the three-block benchmark above.

~~~sh
python -m pip install numpy psutil
python docs/examples/long_hill.py build/fmcw_dataset alpine long-test
~~~
