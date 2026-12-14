import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAlgorithmDatasetCompatibility, DEFAULT_ALGORITHM_PLUGINS, isBridgeAlgorithm, parseAlgorithmParameters } from './algorithmRegistry';
import { runExternalDataset } from './externalAlgorithm';
import type { LocalBridgeClient } from './bridgeClient';
import type { DatasetFieldIntegrity, ManagedDataset, SensorCalibration } from './types';

const integrity: DatasetFieldIntegrity = {
  hasXyz: true, hasIntensity: true, hasDoppler: true, hasPerPointTimestamp: true,
  hasRing: true, hasImu: true, hasGroundTruth: false, gtQuality: 'no_gt',
  dopplerSignHint: 'approaching_negative', warnings: [],
};
const plugin = (id: string) => {
  const value = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.id === id);
  assert.ok(value, `Missing registry entry ${id}`);
  return value;
};

test('external Doppler algorithms reject missing measurements instead of accepting ToF zeros', () => {
  for (const id of ['external_doppler_icp', 'external_dynamic_icp', 'external_fmcw_lio', 'ref_external_doppler']) {
    assert.equal(checkAlgorithmDatasetCompatibility(plugin(id), integrity).compatible, true);
    const result = checkAlgorithmDatasetCompatibility(plugin(id), { ...integrity, hasDoppler: false }, 'en');
    assert.equal(result.compatible, false, id);
    assert.match(result.warnings.join(' '), /requires measured Doppler/);
  }
});

test('FMCW-LIO requires IMU and per-point timing; ICP adapters do not claim IMU fusion', () => {
  const lio = plugin('external_fmcw_lio');
  assert.equal(checkAlgorithmDatasetCompatibility(lio, { ...integrity, hasImu: false }).compatible, false);
  assert.equal(checkAlgorithmDatasetCompatibility(lio, { ...integrity, hasPerPointTimestamp: false }).compatible, false);
  for (const id of ['external_doppler_icp', 'external_dynamic_icp']) {
    assert.equal(checkAlgorithmDatasetCompatibility(plugin(id), { ...integrity, hasImu: false }).compatible, true);
  }
});

test('built-in gyro use and fallback are declared without changing the external requirement', () => {
  const reference = plugin('builtin_doppler_ego');
  assert.equal(reference.capabilities.usesImu, true);
  const result = checkAlgorithmDatasetCompatibility(reference, { ...integrity, hasImu: false }, 'en');
  assert.equal(result.compatible, true);
  assert.match(result.warnings.join(' '), /holds orientation fixed/);
  assert.equal(checkAlgorithmDatasetCompatibility(reference, { ...integrity, hasDoppler: false }).compatible, false);
});

test('offline ROS and placeholders are never registered as NDJSON workers', async () => {
  const offline = plugin('external_fmcw_lio');
  assert.equal(offline.status, 'requires_offline');
  assert.equal(isBridgeAlgorithm(offline), false);
  assert.equal(isBridgeAlgorithm(plugin('ext_fast_lio2')), false);
  assert.equal(isBridgeAlgorithm(plugin('external_doppler_icp')), true);
  assert.equal(isBridgeAlgorithm({ ...plugin('external_dynamic_icp'), command: ' ' }), false);
  // An empty client would throw if registration were attempted; rejection must happen first.
  await assert.rejects(runExternalDataset({} as LocalBridgeClient, offline, {} as ManagedDataset, {} as SensorCalibration), /offline ROS runners/);
});

test('adapter parameters preserve nested JSON and reject values that transport would corrupt', () => {
  assert.deepEqual(parseAlgorithmParameters('{"output_map":"outputs/run-2/map.ply","config":{"weight":0.25}}'), {
    output_map: 'outputs/run-2/map.ply', config: { weight: .25 },
  });
  assert.throws(() => parseAlgorithmParameters('[]'), /JSON object/);
  assert.throws(() => parseAlgorithmParameters('{"config":{"weight":1e999}}'), /finite numbers/);
});
