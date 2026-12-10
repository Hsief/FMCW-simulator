#!/usr/bin/env bash
# FMCW-Sim — Ultra-Fast Smooth Live Physics GIF Recorder (Playwright CLI video-start/stop + FFmpeg).
#
# Records genuine smooth real-time WebGL + Rapier3D physics videos directly from the live running
# app (http://localhost:3000) and encodes them into crisp palettegen/paletteuse GIFs in docs/media/physics/.
#
# Usage:
#   bash scripts/record_physics_demos.sh [BASE_URL] [SCENARIO_IDS: e.g. "1 2 3" or "all"]

set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
shift || true
IDS=("$@")
if [[ ${#IDS[@]} -eq 0 || "${IDS[0]}" == "all" ]]; then
  IDS=(1 2 3 4 5 6 7 8 9)
fi

OUT_DIR="docs/media/physics"
CHECK_DIR=".playwright-cli/phys_check"
TMP_DIR=".playwright-cli/phys_vid_$$"
SESSION="fmcw_v_$$"

mkdir -p "$OUT_DIR" "$CHECK_DIR" "$TMP_DIR"

cleanup() {
  playwright-cli -s="$SESSION" close >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

webm_to_gif() {
  local in_webm="$1"
  local out_gif="$2"
  local fps="${3:-6}"
  ffmpeg -y -loglevel error -i "$in_webm" \
    -vf "fps=${fps},scale=800:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=96:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3" \
    -loop 0 "$out_gif"
  echo "[record_physics] Wrote $out_gif ($(du -h "$out_gif" | awk '{print $1}'))"
}

open_fresh() {
  playwright-cli -s="$SESSION" close >/dev/null 2>&1 || true
  playwright-cli -s="$SESSION" open "$BASE_URL" >/dev/null
  playwright-cli -s="$SESSION" resize 1280 760 >/dev/null
  sleep 1.2
}

run_js() {
  playwright-cli -s="$SESSION" run-code "$1" >/dev/null
}

setup_wall() {
  local px="$1" py="$2" dx="$3" dy="$4" dz="$5"
  run_js "async (page) => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const clickText = txt => page.evaluate(t => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes(t)); if (b) b.click(); }, txt);
    const setAria = (l, v) => page.evaluate(({l,v}) => { const i = document.querySelector('input[aria-label=\"'+l+'\"]'); if (i) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i, String(v)); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); } }, {l,v});
    await clickText('Editor'); await sleep(200);
    await clickText('+ 墙体'); await sleep(200);
    await clickText('Inspector'); await sleep(200);
    await setAria('Position X', ${px}); await setAria('Position Y', ${py}); await setAria('Position Z', 0);
    await setAria('Dimension X', ${dx}); await setAria('Dimension Y', ${dy}); await setAria('Dimension Z', ${dz});
    await sleep(250);
    await clickText('World');
  }"
}

enter_drive_spawn() {
  local spawn_id="$1"
  local extra_title="${2:-}"
  run_js "async (page) => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const clickText = txt => page.evaluate(t => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes(t)); if (b) b.click(); }, txt);
    const selSpawn = v => page.evaluate(v => { const s = Array.from(document.querySelectorAll('select')).find(x => Array.from(x.options).some(o => o.value===v)); if (s) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,v); s.dispatchEvent(new Event('change',{bubbles:true})); } }, v);
    await clickText('Drive Mode'); await sleep(500);
    await selSpawn('${spawn_id}'); await sleep(400);
    if ('${extra_title}') {
      await page.evaluate(sub => { const b = Array.from(document.querySelectorAll('button')).find(x => (x.getAttribute('title')||'').includes(sub)); if (b) b.click(); }, '${extra_title}');
      await sleep(250);
    }
  }"
}

for id in "${IDS[@]}"; do
  case "$id" in
    1)
      echo "=== [1/9] wall-collision.gif ==="
      open_fresh
      setup_wall 16 -4 1.5 14 4.2
      enter_drive_spawn "city_center"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v1.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 8.0
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/01_wall_collision.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      sleep 0.8
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v1.webm" "$OUT_DIR/wall-collision.gif" 6
      ;;
    2)
      echo "=== [2/9] high-speed-ccd.gif ==="
      open_fresh
      setup_wall 32 -4 0.25 14 4.2
      enter_drive_spawn "city_center" "Physics Colliders"
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 5.0
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v2.webm" >/dev/null
      sleep 7.5
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/02_high_speed_ccd.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      sleep 0.8
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v2.webm" "$OUT_DIR/high-speed-ccd.gif" 6
      ;;
    3)
      echo "=== [3/9] vehicle-collision.gif ==="
      open_fresh
      # Place oncoming dynamic vehicle directly ahead in our lane (x=20, y=-4, vx=-8, yaw=180)
      run_js "async (page) => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const clickText = txt => page.evaluate(t => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes(t)); if (b) b.click(); }, txt);
        const setAria = (l, v) => page.evaluate(({l,v}) => { const i = document.querySelector('input[aria-label=\"'+l+'\"]'); if (i) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i, String(v)); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); } }, {l,v});
        await clickText('Editor'); await sleep(200);
        await clickText('+ 动态车'); await sleep(200);
        await clickText('Inspector'); await sleep(200);
        await setAria('Position X', 20); await setAria('Position Y', -4); await setAria('Position Z', 0);
        await page.evaluate(() => {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
          const yawInp = Array.from(document.querySelectorAll('aside input[type=\"number\"]')).find(i => i.getAttribute('step') === '5');
          if (yawInp) { setter.call(yawInp, '180'); yawInp.dispatchEvent(new Event('input',{bubbles:true})); yawInp.dispatchEvent(new Event('change',{bubbles:true})); }
          const cb = document.querySelector('aside input[type=\"checkbox\"]');
          const box = cb ? cb.closest('div') : null;
          const velInps = box ? Array.from(box.querySelectorAll('input[type=\"number\"]')) : [];
          if (velInps[0]) { setter.call(velInps[0], '-8'); velInps[0].dispatchEvent(new Event('input',{bubbles:true})); velInps[0].dispatchEvent(new Event('change',{bubbles:true})); }
        });
        await sleep(250);
        await clickText('World'); await clickText('Metrics');
      }"
      enter_drive_spawn "city_center"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v3.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 5.2
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/03_vehicle_collision.png" >/dev/null
      sleep 1.4
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v3.webm" "$OUT_DIR/vehicle-collision.gif" 6
      ;;
    4)
      echo "=== [4/9] guardrail-collision.gif ==="
      open_fresh
      run_js "async (page) => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes('Expressway')); if (b) b.click(); });
        await sleep(900);
      }"
      enter_drive_spawn "hw_start"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v4.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 1.0
      playwright-cli -s="$SESSION" keydown a >/dev/null
      sleep 1.5
      playwright-cli -s="$SESSION" keyup a >/dev/null
      sleep 1.5
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/04_guardrail_collision.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v4.webm" "$OUT_DIR/guardrail-collision.gif" 6
      ;;
    5)
      echo "=== [5/9] bridge-driving.gif ==="
      open_fresh
      enter_drive_spawn "overpass_approach"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v5.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 4.2
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/05a_bridge_over.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      run_js "async (page) => {
        await page.evaluate(() => { const s = Array.from(document.querySelectorAll('select')).find(x => Array.from(x.options).some(o => o.value==='bridge_underpass')); if (s) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'bridge_underpass'); s.dispatchEvent(new Event('change',{bubbles:true})); } });
      }"
      sleep 0.6
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 2.6
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/05b_bridge_under.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v5.webm" "$OUT_DIR/bridge-driving.gif" 6
      ;;
    6)
      echo "=== [6/9] terrain-driving.gif ==="
      open_fresh
      run_js "async (page) => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes('Mountain Pass')); if (b) b.click(); });
        await sleep(1000);
      }"
      enter_drive_spawn "mtn_base"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v6.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 4.2
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/06_terrain_driving.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v6.webm" "$OUT_DIR/terrain-driving.gif" 6
      ;;
    7)
      echo "=== [7/9] uav-collision.gif ==="
      open_fresh
      # Place a 34m tall building directly along the city_uav_pad flight vector (12,-12,22) yaw=0.4rad
      run_js "async (page) => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const clickText = txt => page.evaluate(t => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent && x.textContent.includes(t)); if (b) b.click(); }, txt);
        const setAria = (l, v) => page.evaluate(({l,v}) => { const i = document.querySelector('input[aria-label=\"'+l+'\"]'); if (i) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i, String(v)); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); } }, {l,v});
        await clickText('Editor'); await sleep(200);
        await clickText('+ 建筑'); await sleep(200);
        await clickText('Inspector'); await sleep(200);
        await setAria('Position X', 22); await setAria('Position Y', -8); await setAria('Position Z', 0);
        await setAria('Dimension X', 10); await setAria('Dimension Y', 14); await setAria('Dimension Z', 34);
        await sleep(250);
        await clickText('World'); await clickText('Metrics');
      }"
      enter_drive_spawn "city_uav_pad"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v7.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 6.5
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/07_uav_collision.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      sleep 0.6
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v7.webm" "$OUT_DIR/uav-collision.gif" 6
      ;;
    8)
      echo "=== [8/9] collision-debug.gif ==="
      open_fresh
      setup_wall 16 -4 1.2 14 4.0
      enter_drive_spawn "city_center" "Physics Colliders"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v8.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 8.0
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/08a_debug_contact.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      run_js "async (page) => {
        await page.evaluate(() => { const s = Array.from(document.querySelectorAll('select')).find(x => Array.from(x.options).some(o => o.value==='overpass_approach')); if (s) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'overpass_approach'); s.dispatchEvent(new Event('change',{bubbles:true})); } });
      }"
      sleep 0.5
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 2.6
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/08b_debug_trimesh.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v8.webm" "$OUT_DIR/collision-debug.gif" 6
      ;;
    9)
      echo "=== [9/9] doppler-response.gif ==="
      open_fresh
      setup_wall 42 -4 1.5 14 4.2
      enter_drive_spawn "city_center" "Triple-Viewport"
      playwright-cli -s="$SESSION" video-start "${TMP_DIR}/v9.webm" >/dev/null
      playwright-cli -s="$SESSION" keydown w >/dev/null
      sleep 2.6
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/09a_doppler_fast.png" >/dev/null
      playwright-cli -s="$SESSION" keyup w >/dev/null
      playwright-cli -s="$SESSION" keydown Space >/dev/null
      sleep 2.0
      playwright-cli -s="$SESSION" screenshot --filename="${CHECK_DIR}/09b_doppler_stop.png" >/dev/null
      playwright-cli -s="$SESSION" keyup Space >/dev/null
      playwright-cli -s="$SESSION" video-stop >/dev/null
      webm_to_gif "${TMP_DIR}/v9.webm" "$OUT_DIR/doppler-response.gif" 6
      ;;
  esac
done

echo "[record_physics] Finished IDs: ${IDS[*]}"
