import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createDatasetStorage } from './datasetStorage';
import { createRecordedDataset } from './sequenceArchive';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig } from './scenes';
import type { DatasetSequenceFrame } from './types';

function fixture(count: number) {
  const frames: DatasetSequenceFrame[] = Array.from({ length: count }, (_, i) => ({ frameIndex: i, timestamp: i * 0.1,
    points: [{ x: i, y: 2, z: 3, range: Math.hypot(i, 2, 3), intensity: 0.5, doppler: -i, ring: 7, timeOffset: 0.001,
      timestamp: i * 0.1 + 0.001, timestampNs: (1700000000000000001n + BigInt(i) * 100000000n).toString() }],
    imuSamples: [], referencePose: { position: { x: i, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } }));
  return createRecordedDataset({ frames, name: 'storage fixture', scenePreset: 'large_city', seed: 7,
    lidarConfig: createDefaultLidarConfig(), imuConfig: createDefaultImuConfig(), egoConfig: createDefaultEgoConfig('large_city') });
}

test('IndexedDB restores metadata lazily and full data only when explicitly loaded', async () => {
  const factory = new IDBFactory();
  const storage = createDatasetStorage(factory, 'lazy-restore');
  const ds = fixture(34);
  ds.accumulatedPointsWorld = new Float32Array([1, 2, 3, 4, 5, 6]);
  const saved = await storage.persistDataset(ds);
  assert.equal(saved.status, 'complete');
  assert.ok(saved.bytes > 0);
  const catalogue = await storage.loadPersistedDatasets();
  assert.equal(catalogue.length, 1);
  assert.equal('frames' in catalogue[0], false);
  assert.equal('accumulatedPointsWorld' in catalogue[0], false);
  await storage.close();
  const afterRefresh = createDatasetStorage(factory, 'lazy-restore');
  const restored = await afterRefresh.loadPersistedDataset(ds.id);
  assert.deepEqual(restored, { ...ds, dataHash: saved.dataHash });
  await afterRefresh.deleteDataset(ds.id);
  assert.equal(await afterRefresh.loadPersistedDataset(ds.id), null);
  assert.deepEqual(await afterRefresh.loadPersistedDatasets(), []);
  await afterRefresh.close();
});

test('recording batches survive refresh and concurrent appends retain their order', async () => {
  const factory = new IDBFactory();
  const storage = createDatasetStorage(factory, 'recording-recovery');
  const full = fixture(40);
  const template = { ...full, frames: [], frameCount: 0, totalPoints: 0, durationSec: 0 };
  await storage.beginRecording(template);
  await Promise.all([
    storage.appendRecordingFrames(full.id, full.frames.slice(0, 16)),
    storage.appendRecordingFrames(full.id, full.frames.slice(16, 32)),
  ]);
  assert.equal((await storage.loadPersistedDatasets())[0].frameCount, 32);
  await storage.close();
  const next = createDatasetStorage(factory, 'recording-recovery');
  const recovered = await next.loadPersistedDataset(full.id);
  assert.equal(recovered!.frames.length, 32);
  assert.deepEqual(recovered!.frames, full.frames.slice(0, 32));
  assert.equal((await next.loadPersistedDatasets())[0].status, 'recording');
  const completed = await next.finalizeRecording(full);
  assert.equal(completed.status, 'complete');
  assert.equal(completed.frameCount, 40);
  assert.deepEqual((await next.loadPersistedDataset(full.id))!.frames, full.frames);
  await next.close();
});

test('a quota failure during replacement leaves the previous complete archive readable', async () => {
  const storage = createDatasetStorage(new IDBFactory(), 'quota-rollback');
  const old = fixture(2);
  await storage.persistDataset(old);
  const replacement = { ...fixture(36), id: old.id };
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function(value: any, key?: IDBValidKey) {
    if (this.name === 'frames' && value.datasetId === old.id && value.index === 17) throw new DOMException('quota exhausted', 'QuotaExceededError');
    return originalPut.call(this, value, key);
  };
  try { await assert.rejects(storage.persistDataset(replacement), /存储空间不足/); }
  finally { IDBObjectStore.prototype.put = originalPut; }
  assert.deepEqual((await storage.loadPersistedDataset(old.id))!.frames, old.frames);
  assert.equal((await storage.loadPersistedDatasets())[0].frameCount, 2);
  await storage.close();
});

test('a failed incremental batch never advertises frames which were not committed', async () => {
  const storage = createDatasetStorage(new IDBFactory(), 'append-rollback');
  const full = fixture(20);
  await storage.beginRecording({ ...full, frames: [], frameCount: 0, totalPoints: 0 });
  await storage.appendRecordingFrames(full.id, full.frames.slice(0, 10));
  await assert.rejects(storage.appendRecordingFrames(full.id, [full.frames[1]]), /时间顺序/);
  assert.equal((await storage.loadPersistedDatasets())[0].frameCount, 10);
  assert.equal((await storage.loadPersistedDataset(full.id))!.frames.length, 10);
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function(value: any, key?: IDBValidKey) {
    if (this.name === 'frames' && value.datasetId === full.id && value.index === 11) throw new DOMException('quota exhausted', 'QuotaExceededError');
    return originalPut.call(this, value, key);
  };
  try { await assert.rejects(storage.appendRecordingFrames(full.id, full.frames.slice(10)), /存储空间不足/); }
  finally { IDBObjectStore.prototype.put = originalPut; }
  assert.equal((await storage.loadPersistedDatasets())[0].frameCount, 10);
  assert.deepEqual((await storage.loadPersistedDataset(full.id))!.frames, full.frames.slice(0, 10));
  await storage.close();
});

test('missing IndexedDB rejects visibly instead of claiming data is saved', async () => {
  const storage = createDatasetStorage(undefined, 'unsupported');
  await assert.rejects(storage.persistDataset(fixture(1)), /IndexedDB/);
});

test('finalization waits for queued appends and a late append cannot change its hash or count', async () => {
  const storage = createDatasetStorage(new IDBFactory(), 'finalize-order');
  const full = fixture(20);
  await storage.beginRecording({ ...full, frames: [], frameCount: 0, totalPoints: 0, durationSec: 0 });
  const append = storage.appendRecordingFrames(full.id, full.frames.slice(0, 16));
  const finalize = storage.finalizeRecording(full);
  const late = assert.rejects(storage.appendRecordingFrames(full.id, full.frames.slice(16)), /已经结束/);
  await append;
  const completed = await finalize;
  await late;
  const catalogue = await storage.loadPersistedDatasets();
  assert.equal(catalogue[0].frameCount, 20);
  assert.equal(catalogue[0].dataHash, completed.dataHash);
  assert.equal(catalogue[0].status, 'complete');
  assert.deepEqual((await storage.loadPersistedDataset(full.id))!.frames, full.frames);
  await storage.close();
});
