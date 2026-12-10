#!/usr/bin/env node
/**
 * FMCW-Sim Open-Licensed Asset Fetcher & Integrity Verifier.
 *
 * Reads assets/manifest.json and downloads optional CC0 Poly Haven / ambientCG
 * HDRI, PBR texture, and GLB assets into public/assets/cache/ with SHA-256 verification.
 *
 * FMCW-Sim works 100% offline using its procedural PBR fallback even without running
 * this script; run this script locally if you want external CC0 HDRI/GLB packs cached.
 *
 * Usage:
 *   node scripts/fetch_assets.mjs               # Download missing assets & compute SHA-256
 *   node scripts/fetch_assets.mjs --verify-only # Audit manifest schema & cached files offline
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const manifestPath = path.join(repoRoot, 'assets', 'manifest.json');
const verifyOnly = process.argv.includes('--verify-only');

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

async function main() {
  if (!fs.existsSync(manifestPath)) {
    console.error(`[assets] Missing manifest: ${manifestPath}`);
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const cacheRoot = path.join(repoRoot, manifest.cacheDirectory || 'public/assets/cache');
  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];

  console.log(`[assets] FMCW-Sim Asset Manifest v${manifest.schemaVersion} (${assets.length} entries)`);
  console.log(`[assets] Cache dir: ${path.relative(repoRoot, cacheRoot)}`);

  let okCount = 0;
  let cachedCount = 0;
  let failedCount = 0;

  for (const item of assets) {
    if (!item.id || !item.file || !item.license || !item.url) {
      console.error(`[assets] Invalid manifest entry: ${JSON.stringify(item)}`);
      failedCount++;
      continue;
    }

    const destPath = path.join(cacheRoot, item.file);
    const exists = fs.existsSync(destPath);

    if (exists) {
      const digest = sha256File(destPath);
      if (item.sha256 && item.sha256 !== digest) {
        console.error(`[assets] SHA-256 mismatch for ${item.id}: expected ${item.sha256}, got ${digest}`);
        failedCount++;
        continue;
      }
      console.log(`[assets] OK (cached) ${item.id} [${item.license}] sha256=${digest.slice(0, 12)}...`);
      cachedCount++;
      okCount++;
      continue;
    }

    if (verifyOnly) {
      console.log(`[assets] NOT CACHED (procedural fallback active) ${item.id} [${item.source} · ${item.license}]`);
      okCount++;
      continue;
    }

    // Download only direct non-archive HDR/JPG/GLB assets automatically
    if (item.url.endsWith('.zip')) {
      console.log(`[assets] SKIP archive ${item.id} — download manually from ${item.url} if desired.`);
      okCount++;
      continue;
    }

    try {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      console.log(`[assets] Downloading ${item.id} from ${item.source}...`);
      const res = await fetch(item.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(destPath, buf);
      const digest = sha256File(destPath);
      if (item.sha256 && item.sha256 !== digest) {
        fs.unlinkSync(destPath);
        throw new Error(`SHA-256 mismatch (got ${digest})`);
      }
      console.log(`[assets] Saved ${item.file} (${(buf.length / 1024).toFixed(1)} KB, sha256=${digest.slice(0, 12)}...)`);
      cachedCount++;
      okCount++;
    } catch (err) {
      console.warn(`[assets] Download skipped for ${item.id} (procedural PBR fallback remains active): ${err.message}`);
      failedCount++;
    }
  }

  console.log(`[assets] Summary: valid=${okCount}/${assets.length}, cached=${cachedCount}, warnings=${failedCount}`);
  if (verifyOnly && failedCount > 0) {
    process.exit(1);
  }
}

main();
