/** Simulator -> browser archive serializer -> Python CLI -> strict TUM importer.
 * Run: node --import tsx scripts/validate_external_replay.mjs [output-directory]
 * This exercises synthetic data interoperability, not sensor/SLAM real-world accuracy.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { buildBuiltInSampleDataset } from '../src/core/dataset.ts';
import { computeDatasetSha256, serializeDatasetArchive, parseSequenceArchive } from '../src/core/sequenceArchive.ts';
import { parseExternalTum, runExternalDataset } from '../src/core/externalAlgorithm.ts';
import { LocalBridgeClient } from '../src/core/bridgeClient.ts';
import { DEFAULT_ALGORITHM_PLUGINS } from '../src/core/algorithmRegistry.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = process.argv[2] ? path.resolve(process.argv[2]) : await mkdtemp(path.join(tmpdir(), 'fmcw-external-replay-'));
await mkdir(directory, { recursive: true });
const dataset = buildBuiltInSampleDataset('fmcw_lio_sample');
dataset.dataHash = await computeDatasetSha256(dataset);
const json = serializeDatasetArchive(dataset);
const source = path.join(directory, 'synthetic.fmcw4d.json');
const output = path.join(directory, 'reference.tum');
await writeFile(source, json);
const restored = await parseSequenceArchive(json);
assert.equal(restored.frames.length, dataset.frames.length);

const result = spawnSync(process.env.FMCW_PYTHON || 'python3', [
  'bridge/run_dataset.py', '--input', source, '--output', output,
], { cwd: root, encoding: 'utf8', timeout: 120000 });
assert.equal(result.status, 0, result.stderr || result.error?.message);
const report = JSON.parse(await readFile(output + '.run.json', 'utf8'));
const estimates = parseExternalTum(await readFile(output, 'utf8'));
assert.equal(report.status, 'completed');
assert.equal(report.processedFrames, dataset.frameCount);
assert.equal(estimates.length, dataset.frames.length);
for (let i = 0; i < estimates.length; i++) assert.ok(Math.abs(estimates[i].timestamp - dataset.frames[i].timestamp) < 1e-8);
// Run the same archive via the browser's actual client, using a real loopback server.
// A dynamic port keeps the check independent of any locally running bridge.
const token = randomUUID();
const bridge = spawn(process.env.FMCW_PYTHON || 'python3', [
  'bridge/bridge_server.py', '--port', '0', '--data-dir', directory,
], { cwd: root, env: { ...process.env, FMCW_BRIDGE_TOKEN: token }, stdio: ['ignore', 'pipe', 'inherit'] });
const logs = createInterface({ input: bridge.stdout });
const exited = once(bridge, 'exit');
const timeout = setTimeout(() => bridge.kill(), 120000);
let online;
try {
  const ready = new Promise((resolve) => logs.on('line', (line) => {
    const match = line.match(/listening on (http:\/\/127\.0\.0\.1:\d+)$/);
    if (match) resolve(match[1]);
  }));
  const url = await Promise.race([ready, exited.then(() => { throw new Error('Bridge exited before startup'); })]);
  const client = new LocalBridgeClient(url + '/', token);
  const health = await client.checkHealth(5000);
  assert.ok(health.ok, health.error);
  const plugin = DEFAULT_ALGORITHM_PLUGINS.find((entry) => entry.id === 'ref_external_doppler');
  online = await runExternalDataset(client, plugin, restored, restored.calibration);
  assert.equal(online.status, 'completed');
  assert.deepEqual(online.warnings, []);
  assert.equal(online.processedFrames, estimates.length);
  for (const [i, estimate] of estimates.entries()) {
    const actual = online.trajectory[i];
    assert.equal(actual.frameIndex, restored.frames[i].frameIndex);
    assert.ok(Math.abs(actual.timestamp - estimate.timestamp) < 1e-8);
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(Math.abs(actual.pose.position[axis] - estimate.pose.position[axis]) < 1e-8);
    }
    assert.deepEqual(actual.pose.quaternion, estimate.pose.quaternion);
  }
} finally {
  clearTimeout(timeout);
  logs.close();
  bridge.kill();
  await exited;
}
const summary = {
  status: 'PASS', scenario: 'synthetic indoor demo', exportedFrames: dataset.frameCount,
  exportedPoints: dataset.totalPoints,
  imuSamples: dataset.frames.reduce((n, f) => n + f.imuSamples.length, 0),
  importedEstimatePoses: estimates.length, matchedHttpPoses: online.processedFrames,
  sourceFileSha256: report.sourceFileSha256, estimateFileSha256: report.estimateFileSha256,
  outputDirectory: directory,
  limitation: 'Reference fixed-orientation Doppler translation adapter; this is an interoperability check.',
};
await writeFile(path.join(directory, 'validation.json'), JSON.stringify(summary, null, 2) + '\n');
process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
