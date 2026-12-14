# Follow camera and moving-frame measurements

**Before a capture:** first lock the carrier preset and sensor; use the camera toggle only to change the viewpoint. Check the time and colour convention using [motion-induced Doppler](DOPPLER_MOTION_FIGURE.md) before comparing screenshots.

[Launch the first Alpine Pass bend](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1) · [Submitted-frame summaries](chase-checks.json) · [Browser and deployment checks](https://github.com/Hsief/FMCW-simulator/actions/runs/49107576916)

The old view could submit repeated vehicle transforms while the camera continued to move, then jump to the next scan boundary. The revised [display clock](../src/core/driveView.ts) stores solved physics substeps and interpolates within them. The carrier and chase target move at the same display time, with elapsed-time camera damping. Only the display consumes interpolated values. The cost is roughly a scan period of visual latency. When a new scan is late, the display can still hold. It never extrapolates past the last solved pose. The clock resets on a discontinuity. Numeric spatial keys also reduce time spent on voxel lookups.

## Reproduction

Use Playwright with Chromium, optionally pointing CHROME_PATH at a local Chrome. Build the two revisions separately. Run the [same script](../scripts/benchmark_chase.cjs) from the newer checkout against each build, using a fresh output prefix for each trial. For example, `node scripts/benchmark_chase.cjs dist trial-1`. The script instruments render calls in the Playwright copy only, records frame samples and errors in JSON and saves a screenshot. Verify which GPU is reported.

Three trials per revision on Windows x64 with headless Chrome, RTX 5090 via ANGLE D3D11, 1280 × 720. The local compatibility build used Rapier 0.12. The locked production dependencies are checked separately by CI. The statistics cover 8 to 143 m of accumulated displayed movement under cruise. A moving update requires at least 1 mm of displacement since the previous draw. A duplicate is under that threshold. The pixel metric tracks the projected ego origin in screen coordinates. Values are medians of the three per-trial statistics.

| Statistic | 36451b4 | fb22924 |
|---|---:|---:|
| Moving updates per second | 9.107 | 157.891 |
| P95 gap between moving updates (ms) | 122.3 | 20.3 |
| Duplicate draws (%) | 55.657 | 0 |
| P95 projected ego displacement per draw (px) | 8.217 | 0.001 |

These counts measure scene submissions, without observing display refresh, dropped compositor frames or perceived latency. They combine both scheduling and computation changes. They say nothing about physical acquisition rate. A separate 1440 × 900 fallback check gave about 13.5 draws/s while moving with a 614 × 384 internal image. Low-end hardware and software WebGL can still show visible gaps. Keyboard motion, braking, pause, resume, camera changes, free look and reset were exercised locally. The comparison does not cover all scenes or hardware.
