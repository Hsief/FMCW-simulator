#!/usr/bin/env node
/**
 * FMCW-Sim Open-Licensed Asset Fetcher & Integrity Verifier.
 *
 * Reads assets/manifest.json and downloads CC0-1.0 Poly Haven HDRI, PBR Albedo/Normal maps,
 * and complete glTF 3D models (including .bin buffers and PBR textures) into public/assets/cache/.
 *
 * FMCW-Sim also works 100% offline using its procedural PBR fallback even without running
 * this script; run this script locally or during CI/Pages build to bundle real CC0 assets.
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

async function downloadFile(url, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function fetchPolyHavenGltfBundle(item, destPath) {
  const apiRes = await fetch(`https://api.polyhaven.com/files/${item.polyHavenId}`);
  if (!apiRes.ok) throw new Error(`Poly Haven API HTTP ${apiRes.status}`);
  const apiJson = await apiRes.json();
  const gltfSpec = apiJson?.gltf?.['1k']?.gltf;
  if (!gltfSpec?.url) throw new Error(`No 1k gltf entry for ${item.polyHavenId}`);

  let totalBytes = await downloadFile(gltfSpec.url, destPath);
  const modelDir = path.dirname(destPath);
  const includes = gltfSpec.include || {};
  for (const [relPath, meta] of Object.entries(includes)) {
    if (!meta?.url) continue;
    // Prevent path traversal outside modelDir
    const safeRel = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const incDest = path.join(modelDir, safeRel);
    if (!fs.existsSync(incDest)) {
      totalBytes += await downloadFile(meta.url, incDest);
    }
  }
  return totalBytes;
}

/** The bundled street is required for the default scene, including Pages builds. */
function verifyBistro() {
  const base = path.join(repoRoot, 'public', 'assets', 'bistro');
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'metadata.json'), 'utf8'));
  const model = JSON.parse(fs.readFileSync(path.join(base, 'bistro.gltf'), 'utf8'));
  const files = new Map(manifest.files.map(item => [item.filename, item]));
  if (!model.buffers.length || !files.has('bistro.gltf') || !fs.existsSync(path.join(base, 'ATTRIBUTION.md'))) {
    throw new Error('Missing Bistro scene, manifest entry or attribution.');
  }
  for (const { uri, byteLength } of model.buffers) {
    if (files.get(uri)?.bytes !== byteLength) throw new Error(`Unlisted or mismatched Bistro buffer: ${uri}`);
  }
  for (const { filename, bytes, sha256 } of files.values()) {
    if (path.basename(filename) !== filename) throw new Error('Expected a plain Bistro filename');
    const file = path.join(base, filename);
    if (fs.statSync(file).size !== bytes || sha256File(file) !== sha256) {
      throw new Error(`Bistro integrity check failed: ${filename}`);
    }
  }
  console.log(`[assets] Bistro verified: ${files.size} files, ${manifest.finalTriangles} triangles, CC BY 4.0`);
}

async function main() {
  verifyBistro();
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

    try {
      console.log(`[assets] Downloading ${item.id} from ${item.source}...`);
      let bytes = 0;
      if (item.category === 'model_gltf' && item.polyHavenId) {
        bytes = await fetchPolyHavenGltfBundle(item, destPath);
      } else {
        bytes = await downloadFile(item.url, destPath);
      }
      const digest = sha256File(destPath);
      if (item.sha256 && item.sha256 !== digest) {
        fs.unlinkSync(destPath);
        throw new Error(`SHA-256 mismatch (got ${digest})`);
      }
      console.log(`[assets] Saved ${item.file} (${(bytes / 1024).toFixed(1)} KB, sha256=${digest.slice(0, 12)}...)`);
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
