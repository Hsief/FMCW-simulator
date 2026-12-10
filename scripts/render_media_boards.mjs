#!/usr/bin/env node
/**
 * Generate HTML compositor sheets in .playwright-cli/media_boards/ from
 * real captured FMCW-Sim screenshots and logo.svg so Playwright can render
 * crisp PNG assets (logo.png, social-preview.png, scan-pattern-comparison.png,
 * feature-showcase.png).
 */

import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.cwd(), '.playwright-cli/media_boards');
fs.mkdirSync(outDir, { recursive: true });

const b64 = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel)).toString('base64');

const step = process.argv[2] || 'logo';

if (step === 'logo') {
  const svg = fs
    .readFileSync(path.resolve(process.cwd(), 'docs/media/logo.svg'), 'utf8')
    .replace('width="180" height="180"', 'width="512" height="512"');
  fs.writeFileSync(
    path.join(outDir, 'logo.html'),
    `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:transparent;display:flex;align-items:center;justify-content:center;width:512px;height:512px;">${svg}</body></html>`
  );
  console.log('Generated logo.html');
  process.exit(0);
}

const cityB64 = b64('docs/media/screenshots/world-city.png');
const logoB64 = b64('docs/media/logo.png');

fs.writeFileSync(
  path.join(outDir, 'social.html'),
  `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;width:1280px;height:640px;background:#050B16;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#F8FAFC;position:relative;overflow:hidden;">
  <img src="data:image/png;base64,${cityB64}" style="position:absolute;right:-30px;top:0;height:640px;width:960px;object-fit:cover;opacity:0.52;mask-image:linear-gradient(to left, rgba(0,0,0,0.95) 48%, rgba(0,0,0,0) 100%);-webkit-mask-image:linear-gradient(to left, rgba(0,0,0,0.95) 48%, rgba(0,0,0,0) 100%);" />
  <div style="position:relative;z-index:2;padding:58px 68px;max-width:690px;">
    <div style="display:flex;align-items:center;gap:18px;margin-bottom:24px;">
      <img src="data:image/png;base64,${logoB64}" style="width:76px;height:76px;" />
      <span style="background:#082F49;border:1px solid #0E7490;color:#67E8F9;padding:6px 14px;border-radius:6px;font-family:ui-monospace,monospace;font-size:13px;font-weight:700;letter-spacing:1.2px;">OPEN-SOURCE 4D LIDAR SIMULATOR</span>
    </div>
    <div style="font-size:74px;font-weight:800;letter-spacing:-2px;line-height:1.05;">FMCW-Sim</div>
    <div style="font-size:26px;font-weight:600;color:#22D3EE;margin-top:14px;">Drive Anywhere. Scan Everything. Build Your SLAM.</div>
    <div style="font-size:16px;color:#CBD5E1;line-height:1.55;margin-top:18px;">Interactive 4D FMCW LiDAR simulation platform with kilometer-scale PBR worlds, Rapier3D 120Hz rigid-body physics, 11 scan mechanisms, and modular SLAM benchmarking.</div>
    <div style="display:flex;gap:12px;margin-top:32px;font-family:ui-monospace,monospace;font-size:13px;">
      <span style="background:#0F1E36;border:1px solid #1E3A5F;padding:7px 12px;border-radius:6px;color:#67E8F9;">Three.js + mesh-bvh</span>
      <span style="background:#0F1E36;border:1px solid #1E3A5F;padding:7px 12px;border-radius:6px;color:#67E8F9;">Rapier3D 120Hz</span>
      <span style="background:#0F1E36;border:1px solid #F97316;padding:7px 12px;border-radius:6px;color:#FDBA74;">4D Doppler FMCW</span>
    </div>
  </div>
  <div style="position:absolute;bottom:24px;left:68px;font-family:ui-monospace,monospace;font-size:13px;color:#94A3B8;">github.com/Hsief/FMCW-simulator</div>
</body></html>`
);

const scanItems = [
  { file: 'scan-spinning.png', title: 'Mechanical Spinning (360°)', tag: 'Periodic · Multi-Beam' },
  { file: 'scan-raster.png', title: 'Bidirectional Raster (FMCW)', tag: 'Solid-State · Forward FOV' },
  { file: 'scan-mems.png', title: 'MEMS Dual-Axis Lissajous', tag: 'Non-Repetitive · Resonant' },
  { file: 'scan-risley.png', title: 'Risley Prism / Rosette', tag: 'Non-Repetitive · Dual-Wedge' },
  { file: 'scan-conical.png', title: 'Conical / Palmer Scanner', tag: 'Elliptical Sweep · Aerial' },
  { file: 'scan-flash.png', title: 'Flash Array / Solid-State', tag: 'Simultaneous Shutter' },
];
const scanCards = scanItems
  .map(
    (it) => `<div style="background:#0B1324;border:1px solid #1E3A5F;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
  <div style="position:relative;height:266px;overflow:hidden;background:#070D19;">
    <img src="data:image/png;base64,${b64('docs/media/screenshots/' + it.file)}" style="width:155%;max-width:none;transform:translate(-34%,-36%);" />
  </div>
  <div style="padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1E293B;">
    <span style="font-size:13.5px;font-weight:700;color:#F8FAFC;">${it.title}</span>
    <span style="font-family:ui-monospace,monospace;font-size:11px;color:#22D3EE;">${it.tag}</span>
  </div>
</div>`
  )
  .join('');

fs.writeFileSync(
  path.join(outDir, 'scancomp.html'),
  `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;width:1280px;height:740px;background:#050B16;font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:22px;box-sizing:border-box;">
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px;">
    <div style="font-size:20px;font-weight:800;color:#F8FAFC;">FMCW-Sim LiDAR Scan Pattern Library — Live Sensor Designer Captures</div>
    <div style="font-family:ui-monospace,monospace;font-size:12px;color:#94A3B8;">2D Azimuth-Elevation Firing Schedule (Color = Intra-Frame Time) &amp; 3D Ray Cone</div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:15px;">${scanCards}</div>
</body></html>`
);

const panels = [
  { file: 'world-city.png', title: 'Open-World 3D City & Rapier3D Physics', tag: '5x5 km · PBR · 120Hz' },
  { file: 'world-uav.png', title: '6-DOF Aerial UAV Flight & 3D Scanning', tag: 'Airspace · 4D Doppler' },
  { file: 'world-mountain.png', title: '10x10 km Continuous Terrain & SLAM', tag: 'Heightfield · LiDAR-IMU' },
  { file: 'scan-risley.png', title: '11-Pattern Sensor Designer & FMCW FFT', tag: '14 Presets · Custom CSV' },
];
const featCards = panels
  .map(
    (p) => `<div style="background:#0B1324;border:1px solid #1E3A5F;border-radius:10px;overflow:hidden;">
  <img src="data:image/png;base64,${b64('docs/media/screenshots/' + p.file)}" style="width:100%;height:282px;object-fit:cover;display:block;" />
  <div style="padding:9px 14px;display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1E293B;">
    <span style="font-size:14px;font-weight:700;color:#F8FAFC;">${p.title}</span>
    <span style="font-family:ui-monospace,monospace;font-size:11px;color:#F97316;">${p.tag}</span>
  </div>
</div>`
  )
  .join('');

fs.writeFileSync(
  path.join(outDir, 'showcase.html'),
  `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;width:1280px;height:740px;background:#050B16;font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:22px;box-sizing:border-box;">
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px;">
    <div style="font-size:20px;font-weight:800;color:#F8FAFC;">FMCW-Sim — Platform Feature Showcase (Live Software Captures)</div>
    <div style="font-family:ui-monospace,monospace;font-size:12px;color:#22D3EE;">Drive Anywhere. Scan Everything. Build Your SLAM.</div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:15px;">${featCards}</div>
</body></html>`
);

console.log('Generated social.html, scancomp.html, showcase.html');
