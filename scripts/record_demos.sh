#!/usr/bin/env bash
# FMCW-Sim — Reproducible Real Software GIF Recorder (Playwright CLI + FFmpeg).
#
# Records genuine animated GIFs directly from the live running FMCW-Sim web app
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
  local scale_w="${4:-960}"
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

# Helper to click button by visible text via run-code
click_text() {
  local txt="$1"
  playwright-cli -s="$SESSION" run-code "async page => {
    const btn = page.locator('button', { hasText: '${txt}' }).first();
    if (await btn.count()) await btn.click();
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
echo "[record_demos] 1/10 Capturing hero-demo.gif..."
click_text "Drive Mode"
sleep 1.2
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "hero" 14 0.25
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "hero" 6 "$OUT_DIR/hero-demo.gif" 960

# 2. open-world-driving.gif: Drive across Overpass Ramp + cycle Dusk/Night weather
echo "[record_demos] 2/10 Capturing open-world-driving.gif..."
playwright-cli -s="$SESSION" run-code "async page => {
  const sel = page.locator('select[aria-label=\"Spawn Point\"]').first();
  if (await sel.count()) await sel.selectOption('overpass_approach');
}" >/dev/null
sleep 0.8
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "openworld_a" 7 0.22
click_text "Dusk"
capture_burst "openworld_b" 6 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
# Renumber combined sequence
n=1
for f in "$TMP_DIR"/openworld_a_*.png "$TMP_DIR"/openworld_b_*.png; do
  cp "$f" "$(printf '%s/openworld_%03d.png' "$TMP_DIR" "$n")"
  n=$((n + 1))
done
convert_frames_to_gif "openworld" 6 "$OUT_DIR/open-world-driving.gif" 920
click_text "Day"

# 3. physics-collision.gif: Toggle Colliders overlay & drive into obstacle / garage approach
echo "[record_demos] 3/10 Capturing physics-collision.gif..."
playwright-cli -s="$SESSION" run-code "async page => {
  const sel = page.locator('select[aria-label=\"Spawn Point\"]').first();
  if (await sel.count()) await sel.selectOption('garage_entrance');
}" >/dev/null
sleep 0.7
click_text "Colliders"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "phys" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "phys" 6 "$OUT_DIR/physics-collision.gif" 900
click_text "Colliders"

# 4. uav-flight.gif: Teleport to Aerial UAV Pad and fly over city skyline
echo "[record_demos] 4/10 Capturing uav-flight.gif..."
playwright-cli -s="$SESSION" run-code "async page => {
  const sel = page.locator('select[aria-label=\"Spawn Point\"]').first();
  if (await sel.count()) await sel.selectOption('uav_skyline');
}" >/dev/null
sleep 0.8
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); await page.keyboard.down('e'); }" >/dev/null
capture_burst "uav" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); await page.keyboard.up('e'); }" >/dev/null
convert_frames_to_gif "uav" 6 "$OUT_DIR/uav-flight.gif" 900

# 5. fmcw-scanning.gif: Switch to Scan Rays + LiDAR View showing 4D Doppler returns
echo "[record_demos] 5/10 Capturing fmcw-scanning.gif..."
playwright-cli -s="$SESSION" run-code "async page => {
  const sel = page.locator('select[aria-label=\"Spawn Point\"]').first();
  if (await sel.count()) await sel.selectOption('city_center');
}" >/dev/null
sleep 0.6
click_text "Scan Rays"
click_text "LiDAR View"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "fmcw" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "fmcw" 6 "$OUT_DIR/fmcw-scanning.gif" 900
click_text "Scan Rays"

# 6. realtime-slam.gif: Triple-Viewport split (3D World + Live 4D Scan + Accumulated Map)
echo "[record_demos] 6/10 Capturing realtime-slam.gif..."
click_text "God View"
click_text "Triple"
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.down('w'); }" >/dev/null
capture_burst "slam" 12 0.22
playwright-cli -s="$SESSION" run-code "async page => { await page.keyboard.up('w'); }" >/dev/null
convert_frames_to_gif "slam" 6 "$OUT_DIR/realtime-slam.gif" 920
click_text "Triple"
click_text "Exit Drive"

# 7 & 8. scan-patterns.gif & sensor-designer.gif: Interactive Sensor Designer & Signal-Level FMCW FFT
echo "[record_demos] 7/10 Capturing scan-patterns.gif..."
click_text "Sensors"
sleep 0.8
n=1
for preset in "Aeva" "Livox Avia" "Livox MID-360" "Ouster" "Hesai" "UAV Mapping"; do
  click_text "$preset"
  sleep 0.45
  for rep in 1 2; do
    playwright-cli -s="$SESSION" screenshot --filename="$(printf '%s/scanpat_%03d.png' "$TMP_DIR" "$n")" >/dev/null
    n=$((n + 1))
    sleep 0.2
  done
done
convert_frames_to_gif "scanpat" 3 "$OUT_DIR/scan-patterns.gif" 920

echo "[record_demos] 8/10 Capturing sensor-designer.gif..."
# Scroll down to show Signal-Level FMCW Baseband FFT and sweep target range/velocity
playwright-cli -s="$SESSION" run-code "async page => {
  const sc = page.locator('main > div').first();
  await sc.evaluate(el => el.scrollTo(0, 520));
}" >/dev/null
sleep 0.5
n=1
for val in 18 32 48 64 80 42; do
  playwright-cli -s="$SESSION" run-code "async page => {
    const rng = page.locator('input[type=\"range\"]').first();
    if (await rng.count()) {
      await rng.fill('${val}');
      await rng.dispatchEvent('input');
      await rng.dispatchEvent('change');
    }
  }" >/dev/null
  sleep 0.25
  for rep in 1 2; do
    playwright-cli -s="$SESSION" screenshot --filename="$(printf '%s/sdes_%03d.png' "$TMP_DIR" "$n")" >/dev/null
    n=$((n + 1))
    sleep 0.15
  done
done
convert_frames_to_gif "sdes" 4 "$OUT_DIR/sensor-designer.gif" 920

# 9. digital-twin.gif: Datasets & Mode C/D Reconstruction view
echo "[record_demos] 9/10 Capturing digital-twin.gif..."
click_text "Datasets"
sleep 0.6
capture_burst "dt_a" 4 0.25
click_text "Generate"
sleep 0.8
capture_burst "dt_b" 6 0.25
n=1
for f in "$TMP_DIR"/dt_a_*.png "$TMP_DIR"/dt_b_*.png; do
  cp "$f" "$(printf '%s/dt_%03d.png' "$TMP_DIR" "$n")"
  n=$((n + 1))
done
convert_frames_to_gif "dt" 3 "$OUT_DIR/digital-twin.gif" 900

# 10. algorithm-comparison.gif: Benchmarks suite view
echo "[record_demos] 10/10 Capturing algorithm-comparison.gif..."
click_text "Benchmarks"
sleep 0.6
capture_burst "bench_a" 3 0.25
click_text "Run"
sleep 1.4
capture_burst "bench_b" 7 0.25
n=1
for f in "$TMP_DIR"/bench_a_*.png "$TMP_DIR"/bench_b_*.png; do
  cp "$f" "$(printf '%s/bench_%03d.png' "$TMP_DIR" "$n")"
  n=$((n + 1))
done
convert_frames_to_gif "bench" 3 "$OUT_DIR/algorithm-comparison.gif" 900

echo "[record_demos] Console error check:"
cat "$ERR_LOG"
echo "[record_demos] Done! All 10 real GIFs saved in $OUT_DIR/."
