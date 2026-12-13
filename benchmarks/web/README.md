# Browser measurements

These programs run a local production build under headless Chrome using Playwright. The browser reads local static files through a test-only HTTPS route, with no requests to the deployed site. Performance results cover scene drawing, motion, scan generation, the built-in estimator and the HUD together. Native ray rates are a separate measurement.

## Run from a clean checkout

Use Node 22 or 24, Bun, a Python 3.11+ interpreter and Playwright. The optional Chrome executable must be selected explicitly to reproduce a particular driver and GPU path. The GPU reported in environment.json is the renderer actually selected by the browser.

```sh
bun install --frozen-lockfile
bun run assets:verify
bun run build
node --import tsx benchmarks/web/clock.ts

# Keep optional browser tools outside the checkout.
npm install --prefix ../browser-tools playwright@1.62.1
export NODE_PATH="$(cd ../browser-tools/node_modules && pwd)"
export CHROME_PATH="/path/to/chrome"
node benchmarks/web/soak.cjs dist ../run 1800
node benchmarks/web/matrix.cjs dist ../run/matrix
node benchmarks/web/screens.cjs dist ../run/screens
# Optional, in pairs
node benchmarks/web/soak.cjs dist ../run/with-images 190
node benchmarks/web/soak.cjs dist ../run/no-images 190 no-images
python -B benchmarks/web/summarize.py ../report --raw ../run
```

Use new run and report directories. The locked Vite release and local compatibility build have different dependencies. Check bundle digests, OS, drivers and configurations before comparing. The recorded matrix and screenshot diagnostic ran as separate browser processes while the 30-minute session was open. To repeat this load pattern start that session in a separate terminal. Start the matrix about 4.5 minutes in, then the capture diagnostic pair at 15 minutes. Concurrent jobs on the same workstation were not CPU- or GPU-isolated.

Check the published histograms without Chrome or external Python packages.

```sh
python -B benchmarks/web/summarize.py docs/paper/web
```

The offline check recalculates all draw rates, interval quantiles, maxima and long-interval counts, verifies agreement between minute and whole-run intervals, checks duration, memory summary and event counts, and checks coverage of the planned matrix. To regenerate screen-relative movement metrics, run the browser harness and use its frame-level logs.

## Protocol

* **Clock.** Two Rapier runs share initial speed, commands, barrier collision, random streams and LiDAR/IMU settings. Only one retains substep samples and reads an interpolated pose seven times per 100 ms scan. Compare SHA-256 of the serialized scan-boundary truth, acquired points, labels and inertial samples. This checks interpolation isolation under prescribed commands. It does not imply equality of independent human drives.
* **Observer.** Following [the chase benchmark](../../scripts/benchmark_chase.cjs), the test router adds an observation after perspective scene draws to the connected main canvas, ignoring render targets. Each row stores browser monotonic time (ms), local ego step (m), camera distance (m), projected vehicle centre (CSS px) and canvas dimensions. The scene capture program serves the unmodified scripts. No observer ships in the application.
* **Matrix.** Run three scenes and three grids at 10 Hz, vehicle, 11 m/s target, daytime, clear weather, seed 2026. Use the first preset route offered by each scene, enable the point overlay, change view, warm up for 3.5 s and sample for at least 12 s. Rotate view order across batches. Free view receives no mouse movements. Each condition has one fresh browser context. After the timing window for each 16-ring third-person case, record a short driving segment, download its v2 archive and inspect all frames, labels, point timestamps, IMU and poses. Check the format of the application hash and compute the SHA-256 of the downloaded file.
* **Long session.** Start the alpine preset in third-person automatic cruise with its default 16 × 120 pattern and 10 Hz scans. The HUD displays current returns and Doppler spectra while the point overlay is initially off. Flush observations about every 10 s, sample heap via Chrome DevTools and capture an image and HUD text every sixth flush. No scripted page reload, forced garbage collection, time acceleration or pause. Keep every gap between recorded draws, including image capture stalls.
* **Capture diagnostic.** Two further 190 s runs use the same alpine configuration and trigger schedule. Suppress only PNG capture for the second run. This exploratory check followed long intervals near the initial capture triggers in the main session. Order, host load and path progress can also influence the comparison.
* **Screenshots.** Capture unedited 1440 × 840 JPEG files at quality 89. The page selects English. Some research labels remain bilingual. The Doppler and map quick actions freeze the current scan for inspection. The built-in fusion view displays the current map-frame projection with trajectory overlays. These panels do not visualize the external odometry trials.

## Measurement definitions

For N successive submitted perspective draws with timestamps t, the rate is (N−1)/(t_last−t_first) in seconds. Quantiles use nearest ranks of all consecutive submission gaps. The on-screen FPS indicator is clipped at 120 and the monitor refresh rate was not measured. A submitted frame can repeat a pose. The third-person view interpolates visual samples, while the other views redraw on demand. A stationary-step count compares ego centres less than 1 mm apart, and held_shift_px1 counts such pairs whose projected centre still shifts by at least one pixel. Large local steps over 128 m flag possible 256 m floating-origin changes. Projected pixel deltas and camera distance are independent of common coordinate translations. Never interpret the sum of locally rebased position changes as physical mileage.

The first draw initializes the interval series. Minute bins assign a gap to the minute containing its later draw and include the last flush in minute 30. Heap figures refer to sampled JS heap usage for the page. They exclude native browser allocations, independent workers and GPU memory. The recording probes are short exports and the soak does not continuously record to disk.
