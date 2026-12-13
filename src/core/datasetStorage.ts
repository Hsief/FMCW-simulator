/** Browser-local IndexedDB archives. Data is scoped to this origin/browser.
 * Frames/maps are separate records; the metadata catalogue never loads point clouds.
 * Completed snapshots use a new generation and publish metadata only after all writes.
 * Recording batches commit frames and their visible count in one transaction.
 */
import { canonicalJson, computeDatasetSha256, DATASET_HASH_PREFIX, newArchiveId, sha256 } from './sequenceArchive';
import type { DatasetSequenceFrame, ManagedDataset } from './types';

export interface StoredDatasetMetadata extends Omit<ManagedDataset, 'frames' | 'accumulatedPointsWorld'> {
  persistedAt: string;
  bytes: number;
  status: 'recording' | 'complete';
  generation: string;
  mapLength: number | null;
  firstTimestamp?: number;
  lastTimestamp?: number;
}
interface StoredFrame { datasetId: string; generation: string; index: number; frame: DatasetSequenceFrame; sha256: string }
interface StoredMap { datasetId: string; generation: string; index: number; data: Float32Array }
// GitHub Pages paths share an origin. Keep the preview's catalogue separate.
const DB_NAME = import.meta.env?.VITE_FMCW_PREVIEW === 'true'
  ? 'fmcw-studio-sequences-next' : 'fmcw-studio-sequences';
const FRAME_BATCH_SIZE = 16;
const MAP_CHUNK_FLOATS = 65536;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
function completion(tx: IDBTransaction): Promise<void> {
  const result = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction was aborted.'));
    tx.onerror = () => { /* abort carries the final transaction failure */ };
  });
  // A request may reject before its enclosing transaction is awaited.
  void result.catch(() => undefined);
  return result;
}
function storageError(error: unknown): Error {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  if (name === 'QuotaExceededError') return new Error('浏览器存储空间不足，数据未保存完成。请下载当前数据并删除旧数据集或释放磁盘空间。');
  return new Error(`浏览器数据保存/读取失败：${error instanceof Error ? error.message : String(error)}`);
}
async function frameDigest(frame: DatasetSequenceFrame): Promise<string> {
  return sha256(canonicalJson(frame));
}

/** Factory injection allows the same transaction code to be exercised in tests. */
export function createDatasetStorage(factory: IDBFactory | undefined = globalThis.indexedDB, name = DB_NAME) {
  let connection: Promise<IDBDatabase> | null = null;
  const pending = new Map<string, Promise<unknown>>();
  function open(): Promise<IDBDatabase> {
    if (!factory) return Promise.reject(new Error('此浏览器环境不能使用 IndexedDB。数据仍在内存，请下载备份。'));
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const req = factory.open(name, 1);
      let rejected = false;
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('datasets', { keyPath: 'id' });
        for (const storeName of ['frames', 'maps']) {
          const store = db.createObjectStore(storeName, { keyPath: ['datasetId', 'generation', 'index'] });
          store.createIndex('datasetId', 'datasetId');
        }
      };
      req.onerror = () => { connection = null; reject(storageError(req.error)); };
      req.onblocked = () => { rejected = true; connection = null; reject(new Error('数据存储升级被另一个页面阻塞，请关闭其他平台页面后重试。')); };
      req.onsuccess = () => {
        if (rejected) { req.result.close(); return; }
        req.result.onversionchange = () => { req.result.close(); connection = null; };
        resolve(req.result);
      };
    });
    return connection;
  }
  function serial<T>(id: string, action: () => Promise<T>): Promise<T> {
    const next = (pending.get(id) ?? Promise.resolve()).catch(() => undefined).then(action);
    pending.set(id, next);
    void next.finally(() => { if (pending.get(id) === next) pending.delete(id); }).catch(() => undefined);
    return next;
  }
  async function getMetadata(db: IDBDatabase, id: string): Promise<StoredDatasetMetadata | undefined> {
    const tx = db.transaction('datasets', 'readonly');
    const done = completion(tx);
    const result = await request(tx.objectStore('datasets').get(id));
    await done;
    return result;
  }
  async function removeGeneration(db: IDBDatabase, id: string, generation: string): Promise<void> {
    const tx = db.transaction(['frames', 'maps'], 'readwrite');
    const done = completion(tx);
    for (const storeName of ['frames', 'maps']) {
      const cursor = tx.objectStore(storeName).index('datasetId').openCursor(id);
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (row) { if (row.value.generation === generation) row.delete(); row.continue(); }
      };
    }
    await done;
  }
  async function publish(dataset: ManagedDataset, status: StoredDatasetMetadata['status']): Promise<StoredDatasetMetadata> {
    const db = await open();
    const prior = await getMetadata(db, dataset.id);
    const generation = newArchiveId();
    const snapshot = { ...dataset, frames: dataset.frames.slice() };
    let bytes = 0;
    try {
      const hash = await computeDatasetSha256(snapshot);
      for (let start = 0; start < snapshot.frames.length; start += FRAME_BATCH_SIZE) {
        const rows: StoredFrame[] = [];
        for (let i = start; i < Math.min(start + FRAME_BATCH_SIZE, snapshot.frames.length); i++) {
          const frame = snapshot.frames[i];
          bytes += new TextEncoder().encode(canonicalJson(frame)).byteLength;
          rows.push({ datasetId: dataset.id, generation, index: i, frame, sha256: await frameDigest(frame) });
        }
        const tx = db.transaction('frames', 'readwrite');
        const done = completion(tx);
        for (const row of rows) tx.objectStore('frames').put(row);
        await done;
      }
      const map = snapshot.accumulatedPointsWorld;
      if (map) for (let start = 0, index = 0; start < map.length; start += MAP_CHUNK_FLOATS, index++) {
        const tx = db.transaction('maps', 'readwrite');
        const done = completion(tx);
        tx.objectStore('maps').put({ datasetId: dataset.id, generation, index, data: map.slice(start, start + MAP_CHUNK_FLOATS) } satisfies StoredMap);
        await done;
      }
      bytes += map?.byteLength ?? 0;
      const { frames, accumulatedPointsWorld: _map, ...base } = snapshot;
      const metadata: StoredDatasetMetadata = {
        ...base, dataHash: hash, frameCount: frames.length, totalPoints: frames.reduce((n, f) => n + f.points.length, 0),
        persistedAt: new Date().toISOString(), bytes, status, generation, mapLength: map?.length ?? null,
        firstTimestamp: frames[0]?.timestamp, lastTimestamp: frames.at(-1)?.timestamp,
      };
      const tx = db.transaction('datasets', 'readwrite');
      const done = completion(tx);
      tx.objectStore('datasets').put(metadata);
      await done;
      // New generation is now visible. Cleanup failure must not disguise a successful commit.
      if (prior) await removeGeneration(db, dataset.id, prior.generation).catch(() => undefined);
      return metadata;
    } catch (error) {
      await removeGeneration(db, dataset.id, generation).catch(() => undefined);
      throw storageError(error);
    }
  }

  const persistDataset = (dataset: ManagedDataset) => serial(dataset.id, () => publish(dataset, 'complete'));
  const beginRecording = (template: ManagedDataset) => serial(template.id, () => publish(template, 'recording'));
  const finalizeRecording = persistDataset;

  function appendRecordingFrames(id: string, frames: DatasetSequenceFrame[]): Promise<StoredDatasetMetadata> {
    const batch = frames.slice();
    return serial(id, async () => {
      try {
        const db = await open();
        const current = await getMetadata(db, id);
        if (!current || current.status !== 'recording') throw new Error('录制存储未初始化或已经结束。');
        if (batch.length === 0) return current;
        if (current.lastTimestamp !== undefined && batch[0].timestamp < current.lastTimestamp) throw new Error('录制批次时间顺序错误。');
        for (let i = 1; i < batch.length; i++) if (batch[i].timestamp < batch[i - 1].timestamp) throw new Error('录制批次内时间顺序错误。');
        const rows: StoredFrame[] = [];
        let bytes = current.bytes;
        for (let i = 0; i < batch.length; i++) {
          bytes += new TextEncoder().encode(canonicalJson(batch[i])).byteLength;
          rows.push({ datasetId: id, generation: current.generation, index: current.frameCount + i, frame: batch[i], sha256: await frameDigest(batch[i]) });
        }
        const totalPoints = current.totalPoints + batch.reduce((n, f) => n + f.points.length, 0);
        const hasGroundTruth = (current.frameCount === 0 || current.integrity.hasGroundTruth) && batch.every((f) => !!f.referencePose);
        const hasImu = current.integrity.hasImu || batch.some((f) => f.imuSamples.length > 0);
        const metadata: StoredDatasetMetadata = {
          ...current, bytes, dataHash: 'pending_full_sha256', frameCount: current.frameCount + batch.length, totalPoints,
          persistedAt: new Date().toISOString(), firstTimestamp: current.firstTimestamp ?? batch[0].timestamp,
          lastTimestamp: batch.at(-1)!.timestamp,
          durationSec: batch.at(-1)!.timestamp - (current.firstTimestamp ?? batch[0].timestamp),
          integrity: {
            ...current.integrity, hasXyz: totalPoints > 0, hasImu, hasGroundTruth,
            gtQuality: hasGroundTruth ? (current.provenance === 'recorded_simulation' ? 'exact_gt' : 'reference_traj') : 'no_gt',
            warnings: current.integrity.warnings.filter((w) => !(hasImu && w.startsWith('未关联 IMU')) && !(hasGroundTruth && w.startsWith('无真值/参考轨迹'))),
          },
        };
        // Atomically publish the exact number of durable frames in this batch.
        const tx = db.transaction(['frames', 'datasets'], 'readwrite');
        const done = completion(tx);
        try {
          for (const row of rows) tx.objectStore('frames').put(row);
          tx.objectStore('datasets').put(metadata);
        } catch (error) {
          tx.abort();
          await done.catch(() => undefined);
          throw error;
        }
        await done;
        return metadata;
      } catch (error) { throw storageError(error); }
    });
  }

  async function loadPersistedDatasets(): Promise<StoredDatasetMetadata[]> {
    const db = await open();
    const tx = db.transaction('datasets', 'readonly');
    const done = completion(tx);
    const rows = await request(tx.objectStore('datasets').getAll()) as StoredDatasetMetadata[];
    await done;
    return rows.sort((a, b) => b.persistedAt.localeCompare(a.persistedAt));
  }

  async function loadPersistedDataset(id: string): Promise<ManagedDataset | null> {
    try {
      const db = await open();
      // Catalogue and records are read in one transaction to avoid mixed generations.
      const tx = db.transaction(['datasets', 'frames', 'maps'], 'readonly');
      const done = completion(tx);
      const metaPromise = request(tx.objectStore('datasets').get(id)) as Promise<StoredDatasetMetadata | undefined>;
      const framesPromise = request(tx.objectStore('frames').index('datasetId').getAll(id)) as Promise<StoredFrame[]>;
      const mapsPromise = request(tx.objectStore('maps').index('datasetId').getAll(id)) as Promise<StoredMap[]>;
      const [meta, allFrames, allMaps] = await Promise.all([metaPromise, framesPromise, mapsPromise]);
      await done;
      if (!meta) return null;
      const rows = allFrames.filter((r) => r.generation === meta.generation).sort((a, b) => a.index - b.index);
      if (rows.length !== meta.frameCount || rows.some((r, i) => r.index !== i)) throw new Error('录制帧缺失；该数据集未通过完整性检查。');
      for (const row of rows) if (await frameDigest(row.frame) !== row.sha256) throw new Error(`第 ${row.index} 帧 SHA-256 校验失败。`);
      const { persistedAt: _at, bytes: _bytes, status: _status, generation: _gen, mapLength, firstTimestamp: _first, lastTimestamp: _last, ...base } = meta;
      const dataset: ManagedDataset = { ...base, frames: rows.map((r) => r.frame) };
      if (mapLength !== null) {
        const maps = allMaps.filter((r) => r.generation === meta.generation).sort((a, b) => a.index - b.index);
        if (maps.reduce((n, r) => n + r.data.length, 0) !== mapLength) throw new Error('地图分块缺失。');
        const map = new Float32Array(mapLength);
        let offset = 0;
        for (const row of maps) { map.set(row.data, offset); offset += row.data.length; }
        dataset.accumulatedPointsWorld = map;
      }
      const hash = await computeDatasetSha256(dataset);
      if (meta.dataHash.startsWith(DATASET_HASH_PREFIX) && hash !== meta.dataHash) throw new Error('数据集全量 SHA-256 校验失败。');
      dataset.dataHash = hash;
      return dataset;
    } catch (error) { throw storageError(error); }
  }

  function deleteDataset(id: string): Promise<void> {
    return serial(id, async () => {
      const db = await open();
      const tx = db.transaction(['datasets', 'frames', 'maps'], 'readwrite');
      const done = completion(tx);
      tx.objectStore('datasets').delete(id);
      for (const storeName of ['frames', 'maps']) {
        const cursor = tx.objectStore(storeName).index('datasetId').openCursor(id);
        cursor.onsuccess = () => { const row = cursor.result; if (row) { row.delete(); row.continue(); } };
      }
      await done;
    });
  }

  async function close(): Promise<void> { if (connection) (await connection).close(); connection = null; }
  return { persistDataset, beginRecording, appendRecordingFrames, finalizeRecording, loadPersistedDatasets, loadPersistedDataset, deleteDataset, close };
}

const defaultStorage = createDatasetStorage();
export const { persistDataset, beginRecording, appendRecordingFrames, finalizeRecording, loadPersistedDatasets, loadPersistedDataset, deleteDataset } = defaultStorage;

export async function datasetStorageEstimate(): Promise<{ usage: number | null; quota: number | null; persistent: boolean | null; canRequest: boolean }> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage) return { usage: null, quota: null, persistent: null, canRequest: false };
  const [estimate, persistent] = await Promise.all([
    typeof storage.estimate === 'function' ? storage.estimate().catch(() => ({} as StorageEstimate)) : Promise.resolve({} as StorageEstimate),
    typeof storage.persisted === 'function' ? storage.persisted().catch(() => null) : Promise.resolve(null),
  ]);
  return { usage: estimate.usage ?? null, quota: estimate.quota ?? null, persistent, canRequest: typeof storage.persist === 'function' };
}

export async function requestPersistentDatasetStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.persist !== 'function') throw new Error('当前浏览器不支持请求长期保留网站数据。请下载文件备份。');
  return navigator.storage.persist();
}
