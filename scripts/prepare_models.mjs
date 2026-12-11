// Offline preparation for dev and production, including GitHub Pages.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';

const packs = [
  {
    source: 'carriers', dir: 'carriers', prefix: 'sim/',
    names: ['rover', 'scanner', 'pack', 'quadruped', 'wagon', 'hex'],
  },
  {
    source: 'scenes', dir: 'sites', prefix: '',
    names: ['P02_Garage', 'W01_Logistics', 'C03_Freight'],
  },
];

function checksums(text) {
  return new Map(text.trim().split(/\r?\n/).map(line => {
    const [hash, file] = line.split(/\s+/);
    return [file, hash];
  }));
}

function check(data, expected, file) {
  if (!data || createHash('sha256').update(data).digest('hex') !== expected) {
    throw new Error(`Missing or corrupt model pack file: ${file}. Restore asset_packs from Git.`);
  }
}

function save(target, data) {
  if (existsSync(target) && readFileSync(target).equals(data)) return;
  writeFileSync(target, data);
}

export function prepareModels(root) {
  const folder = join(root, 'asset_packs');
  const hashes = checksums(readFileSync(join(folder, 'SHA256SUMS'), 'utf8'));
  for (const { source, dir, prefix, names } of packs) {
    const archive = `FMCW-${source}.zip`;
    const zip = readFileSync(join(folder, archive));
    check(zip, hashes.get(archive), archive);

    // No untrusted archive paths reach the filesystem. In particular, skip
    // generic Y-up models, Blender sources, textures and preview renders.
    const members = new Set(['README.md', 'SHA256SUMS', ...names.map(n => prefix + n + '.glb')]
      .map(file => source + '/' + file));
    const data = unzipSync(zip, { filter: file => members.has(file.name) });
    const text = file => Buffer.from(data[source + '/' + file]).toString('utf8');
    const inner = checksums(text('SHA256SUMS'));
    const out = join(root, 'public', 'assets', dir);
    mkdirSync(out, { recursive: true });
    for (const name of names) {
      const member = prefix + name + '.glb';
      const model = data[source + '/' + member];
      check(model, inner.get(member), member);
      save(join(out, name + '.glb'), model);
    }

    // Preserve the authorship and CC0 source links without publishing
    // manual-import instructions that apply only to the standalone ZIPs.
    const readme = text('README.md');
    const credit = source === 'scenes'
      ? readme.match(/^## 材质来源[\s\S]+/m)?.[0]
      : readme.split('\n').find(line => line.includes('原创静态几何'));
    if (!credit) throw new Error(`Missing attribution in ${archive}`);
    save(join(out, 'ATTRIBUTION.md'), Buffer.from(`# FMCW-Sim · ${archive}\n\n${credit.trim()}\n`));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareModels(resolve(import.meta.dirname, '..'));
}
