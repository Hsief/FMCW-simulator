# Browser timing and verification

[Reproduction instructions](../../../benchmarks/web/README.md) · [Raw build identity](environment.json) · [Screen capture parameters and digests](screens.json)

## Test environment

This test used a local production compatibility build of the [a4d77de source](https://github.com/Hsief/FMCW-simulator/tree/a4d77ded012bc49e3846a3e385d9e2322dbfecc1). Windows 11 Pro 10.0.26200, AMD Ryzen 9 9950X, 32 logical CPUs, NVIDIA RTX 5090, driver 591.74, 32,607 MiB GPU capacity, Chrome 158.0.8127.108 in headless mode. Chrome reported ANGLE D3D11 on the NVIDIA GPU. The viewport was 1280 × 720 CSS pixels. The host also ran other experiments and browser probes. JS engine and WebGL workloads shared host resources. This was an interactive workload test with no timing pass threshold.

The local bundle used Rapier 0.12.0 and Three.js 0.185.1 with three-mesh-bvh 0.10.1. The repository release locks Rapier 0.21.0. Trajectories and timings can change with that build. The following values describe the recorded compatibility build. The benchmark programs use the browser frontend with its own clocks and driving model, independently of the C++ dataset generator.

## Camera and density

The [matrix](matrix.csv) contains 27 of 27 conditions and 20,630 scene draw submissions. Each condition ran once for at least 12 s after warm-up with live point overlay, scanning, automatic driving and estimation. Each row below gives the median rate and the range across nine runs. The three interval columns are medians of the per-run quantiles in milliseconds.

| Camera | Draws/s | Range | P50 | P95 | P99 |
|---|---:|---:|---:|---:|---:|
| Third person | 165.52 | 126.0–177.8 | 5.5 | 16.2 | 20.9 |
| First person | 21.36 | 20.6–22.0 | 6.4 | 108.2 | 112.2 |
| Free, no mouse input | 11.52 | 11.3–11.8 | 94.7 | 113.6 | 116.8 |

Third-person rates and P95 intervals are paired in each cell below, in draws/s and ms. Column headings give nominal emitted rays per scan.

| Scene | 576 | 1,920 | 5,760 |
|---|---:|---:|---:|
| Urban grid | 165.52 / 13.3 | 161.44 / 18.2 | 126.05 / 39.1 |
| XL tunnel | 177.84 / 10.0 | 167.07 / 14.3 | 144.85 / 27.2 |
| Cloud Pass | 172.83 / 11.9 | 167.54 / 16.2 | 138.47 / 34.7 |

The observer timestamps completed JavaScript render calls. Submission rate can exceed the HUD ceiling of 120 or the monitor refresh rate. A submitted scene may reuse the same pose. Third-person playback interpolates physics samples between scan arrivals. First-person and free views redraw on demand. The first-person intervals show short bursts separated by about a scan period. Dense urban scanning lengthens the tail of third-person draw intervals. These frame times include application work and browser scheduling.

Three [download probes](recordings.csv) produced 10 frames with 14,473 observed returns. Every frame included nonempty point and IMU arrays, per-point timestamps, matched label counts, reference and estimated poses. Each recorded archive was downloaded and parsed. The harness inspected the declared data-hash format and computed a separate SHA-256 of the full file. It did not recalculate the application hash from the sample contents.

## Continuous mountain drive

The [single-page session](soak.json) lasted 1801.54 s on the page clock and 1801.61 s on the host monotonic clock, with 277,740 observed draw intervals. All 31 [route samples](route.csv) showed cruise and 1,255–1,722 current returns. The sampled waypoint index wrapped 2 times. The test observed 0 WebGL context losses and 0 page errors. It kept acquisition and rendering active. Continuous archive recording was outside this test.

| Measure | Result |
|---|---:|
| Submitted scene draws per second | 154.17 |
| Interval P50 / P95 / P99 (ms) | 5.5 / 17.4 / 29.4 |
| Maximum interval (ms) | 237.8 |
| Intervals over 50 / 100 ms | 34 / 29 |
| Peak sampled page JS heap (MiB) | 703.7 |
| Median sampled JS heap, first / last 5 min (MiB) | 281.5 / 328.7 |
| Maximum adjacent shift of projected vehicle centre (px) | 0.01477 |
| Maximum adjacent camera-to-vehicle range change (m) | 0.00105 |

The page [heap series](memory.csv) fluctuated under automatic garbage collection. Peaks and changes in window medians cannot distinguish live retained objects from allocation pressure. The metrics cover the page JS heap only. Worker, browser-native and GPU allocations require their own profiling. [Minute summaries](minutes.csv) and [gap histograms](gaps.json) retain the time distribution, including every long interval.

The observer counted 96 local coordinate steps above 128 m. The renderer periodically recentres its coordinates by 256 m. Across these steps the largest projected vehicle shift was 0.00100 px. This metric tests relative chase framing. Scene motion can still appear uneven during a long draw interval. A separate collision test produced [matching hashes](clock.json) with and without display interpolation over 25 scan windows, 28,267 points and 250 IMU samples.

## Capture overhead and failures

In the primary session, 29 of the 29 intervals exceeding 100 ms began within 0.5 s after an image-telemetry trigger. These are [all the stalls](stalls.json). The timing relation led to an exploratory [sequential control](capture.csv) with the long session still running. The 193.58 s image-enabled trial had 5 such long intervals and the 192.19 s trial without image capture had 2. Capture overhead can contribute to the tail. The order and concurrent workloads preclude a causal effect estimate.

[No formal matrix condition failed](failures.json). Two harness checks failed before the final measurements. The first recording pilot toggled an already open Save drawer, leading to a download timeout. A screenshot pilot looked for a wide-screen camera button when the application had rendered a compact selector. The corrected harness waits for the automatic drawer and handles both camera layouts. No simulation logic or timing criterion was changed.
