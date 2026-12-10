#!/usr/bin/env bash
# FMCW-Sim — Reproducible Real Software GIF Recorder (Playwright CLI + FFmpeg).
#
# Records all 11 genuine animated GIFs directly from the live running FMCW-Sim app
# (default http://localhost:3000) into docs/media/*.gif using palettegen/paletteuse.
#
# Usage:
#   bash scripts/record_demos.sh [BASE_URL]

set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
OUT_DIR="docs/media"
TMP_DIR=".playwright-cli/demo_capture_$$"
SESSION="fmcw_demo_$$"

mkdir -p "$OUT_DIR" "$TMP_DIR"

cleanup() {
  playwright-cli -s="$SESSION" close >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

convert_frames_to_gif() {
  local prefix="$1"
  local fps="$2"
  local out_gif="$3"
  local scale_w="${4:-920}"
  ffmpeg -y -loglevel error -framerate "$fps" -i "${TMP_DIR}/${prefix}_%03d.png" \
    -vf "fps=${fps},scale=${scale_w}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3" \
    -loop 0 "$out_gif"
  echo "[record_demos] Wrote $out_gif ($(du -h "$out_gif" | awk '{print $1}'))"
}

echo "[record_demos] Launching headless browser against $BASE_URL..."
playwright-cli -s="$SESSION" open "$BASE_URL" >/dev/null
playwright-cli -s="$SESSION" resize 1280 760 >/dev/null
sleep 2

# Verify zero fatal console errors on initial boot
ERR_LOG="$TMP_DIR/console_err.txt"
playwright-cli -s="$SESSION" console error > "$ERR_LOG" || true

# Use DOM click inside page.evaluate to avoid SwiftShader WebGL actionability timeouts
click_text() {
  local txt="$1"
  playwright-cli -s="$SESSION" run-code "async page => {
    await page.evaluate((label) => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes(label));
      if (btn) btn.click();
    }, '${txt}');
  }" >/dev/null
}

select_spawn() {
  local val="$1"
  playwright-cli -s="$SESSION" run-code "async page => {
    await page.evaluate((v) => {
      const sel = document.querySelector('select[aria-label=\"Spawn Point\"]');
      if (sel) {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        setter.call(sel, v);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, '${val}');
  }" >/dev/null
}

capture_burst() {
  local prefix="$1"
  local count="$2"
  local delay_sec="$3"
  for i in $(seq -w 1 "$count"); do
    local idx
    idx=$(printf "%03d" "$((10#$i))")
    playwright-cli -s="$SESSION" screenshot --filename="${TMP_DIR}/${prefix}_${idx}.png" >/dev/null
    sleep "$delay_sec"
  done
}

# 1. hero-demo.gif: Enter Driving Mode, accelerate forward through Large City with live 4D scan & SLAM
echo "[record_demos] 1/11 Capturing hero-demo.gif..."
click_text "Drive Mode"
sleep 1.2
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "hero" 14 0.25
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "hero" 6 "$OUT_DIR/hero-demo.gif" 960

# 2. open-world.gif: Drive across Overpass Ramp + cycle Dusk weather
echo "[record_demos] 2/11 Capturing open-world.gif..."
select_spawn "overpass_approach"
sleep 0.8
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "openworld_a" 7 0.22
click_text "Dusk"
capture_burst "openworld_b" 6 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
n=1
for f in "$TMP_DIR"/openworld_a_*.png "$TMP_DIR"/openworld_b_*.png; do
  cp "$f" "$(printf '%s/openworld_%03d.png' "$TMP_DIR" "$n")"
  n=$((n + 1))
done
convert_frames_to_gif "openworld" 6 "$OUT_DIR/open-world.gif" 920
click_text "Day"

# 3. physics.gif: Toggle Colliders overlay & drive into garage approach
echo "[record_demos] 3/11 Capturing physics.gif..."
select_spawn "garage_entrance"
sleep 0.7
click_text "Colliders"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "phys" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "phys" 6 "$OUT_DIR/physics.gif" 900
click_text "Colliders"

# 4. uav-flight.gif: Teleport to Aerial UAV Pad and fly over city skyline
echo "[record_demos] 4/11 Capturing uav-flight.gif..."
select_spawn "uav_skyline"
sleep 0.8
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); await page.keyboard.down('e'); }" >/dev/null
capture_burst "uav" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); await page.keyboard.up('e'); }" >/dev/null
convert_frames_to_gif "uav" 6 "$OUT_DIR/uav-flight.gif" 900

# 5. fmcw-lidar.gif: Switch to Scan Rays + LiDAR View showing 4D Doppler returns
echo "[record_demos] 5/11 Capturing fmcw-lidar.gif..."
select_spawn "city_center"
sleep 0.6
click_text "Scan Rays"
click_text "LiDAR View"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "fmcw" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "fmcw" 6 "$OUT_DIR/fmcw-lidar.gif" 900
click_text "Scan Rays"

# 6. slam-mapping.gif: Triple-Viewport split (3D World + Live 4D Scan + Accumulated Map)
echo "[record_demos] 6/11 Capturing slam-mapping.gif..."
click_text "God View"
click_text "Triple"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "slam" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "slam" 6 "$OUT_DIR/slam-mapping.gif" 920
click_text "Triple"
click_text "Exit Drive"

# 7. scan-patterns.gif: Cycle real <select> mechanism dropdown across 6 physical scan patterns
echo "[record_demos] 7/11 Capturing scan-patterns.gif..."
click_text "Sensors"
sleep 0.8
n=1
for mech in "mechanical_spinning" "bidirectional_raster" "mems_lissajous" "risley_prism" "conical_palmer" "flash_array"; do
  playwright-cli -s="$SESSION" run-code "async page => {
    await page.evaluate((m) => {
      const sels = Array.from(document.querySelectorAll('select'));
      const target = sels.find(s => Array.from(s.options).some(o => o.value === m));
      if (target) {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        setter.call(target, m);
        target.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, '${mech}');
  }" >/dev/null
  sleep 0.5
  for rep in 1 2; do
    playwright-cli -s="$SESSION" screenshot --filename="$(printf '%s/scanpat_%03d.png' "$TMP_DIR" "$n")" >/dev/null
    n=$((n + 1))
    sleep 0.2
  done
done
convert_frames_to_gif "scanpat" 3 "$OUT_DIR/scan-patterns.gif" 920

# 8. sensor-designer.gif: Signal-Level FMCW Baseband FFT range/velocity sweep
echo "[record_demos] 8/11 Capturing sensor-designer.gif..."
playwright-cli -s="$SESSION" run-code "async page => {
  await page.evaluate(() => {
    const sc = document.querySelector('main > div');
    if (sc) sc.scrollTo(0, 560);
  });
}" >/dev/null
sleep 0.5
n=1
for val in 18 32 48 64 80 42; do
  playwright-cli -s="$SESSION" run-code "async page => {
    await page.evaluate((v) => {
      const rng = document.querySelector('input[type=\"range\"]');
      if (rng) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(rng, String(v));
        rng.dispatchEvent(new Event('input', { bubbles: true }));
        rng.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, ${val});
  }" >/dev/null
  sleep 0.25
  for rep in 1 2; do
    playwright-cli -s="$SESSION" screenshot --filename="$(printf '%s/sdes_%03d.png' "$TMP_DIR" "$n")" >/dev/null
    n=$((n + 1))
    sleep 0.15
  done
done
convert_frames_to_gif "sdes" 4 "$OUT_DIR/sensor-designer.gif" 920

# 9. dataset-replay.gif: Dataset Center view
echo "[record_demos] 9/11 Capturing dataset-replay.gif..."
click_text "Datasets"
sleep 0.7
capture_burst "ds" 8 0.25
convert_frames_to_gif "ds" 3 "$OUT_DIR/dataset-replay.gif" 900

# 10. digital-twin.gif: Digital Twin Surfel Reconstruction view
echo "[record_demos] 10/11 Capturing digital-twin.gif..."
click_text "Digital Twin"
sleep 0.7
capture_burst "dt" 8 0.25
convert_frames_to_gif "dt" 3 "$OUT_DIR/digital-twin.gif" 900

# 11. algorithm-hub.gif: Benchmarks & Algorithm Hub view
echo "[record_demos] 11/11 Capturing algorithm-hub.gif..."
click_text "Benchmarks"
sleep 0.7
capture_burst "bench_a" 3 0.25
click_text "Run"
sleep 1.4
capture_burst "bench_b" 7 0.25
n=1
for f in "$TMP_DIR"/bench_a_*.png "$TMP_DIR"/bench_b_*.png; do
  cp "$f" "$(printf '%s/bench_%03d.png' "$TMP_DIR" "$n")"
  n=$((n + 1))
done
convert_frames_to_gif "bench" 3 "$OUT_DIR/algorithm-hub.gif" 900

echo "[record_demos] Console error check:"
cat "$ERR_LOG"
echo "[record_demos] Done! All 11 real GIFs saved in $OUT_DIR/."
