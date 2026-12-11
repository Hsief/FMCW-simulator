/** Versioned, lossless-at-JavaScript-precision 4D sequence archives.
 * Point/IMU nanoseconds remain decimal strings. Ground truth and original
 * estimates are archive metadata; neither is added to algorithm inputs.
 */
import { Sha256 } from './observationHash';
import { inspectDatasetIntegrity } from './dataset';
import { DEG2RAD, quatFromEulerZYX } from './math';
import type {
  DatasetSequenceFrame, EgoMotionConfig, FmcwLidarConfig, ImuConfig, ImuSample,
  LidarPoint, ManagedDataset, Pose6D, RecordedFrame, ScenePresetId,
} from './types';

export const SEQUENCE_ARCHIVE_FORMAT = 'fmcw-sim-dataset';
export const SEQUENCE_ARCHIVE_VERSION = 2;
export const DATASET_HASH_PREFIX = 'sha256-frames-v1:';
const MAP_CHUNK_FLOATS = 65536;

type ArchiveFrame = DatasetSequenceFrame & {
  estimatedPose?: Pose6D;
  timestampNs?: string;
  groundTruthState?: RecordedFrame['truth'];
  truthLabels?: RecordedFrame['scanTruth'];
  gtQuality?: RecordedFrame['gtQuality'];
};

/** Used by both JSON export and full-content hashes. Typed arrays become arrays. */
export function canonicalJson(value: unknown): string {
  const normalize = (v: unknown): unknown => {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Archive contains a non-finite number.');
    if (typeof v === 'bigint') return v.toString();
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return Array.from(v as unknown as ArrayLike<number>, normalize);
    if (Array.isArray(v)) return v.map(normalize);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = Object.create(null);
      for (const k of Object.keys(v).sort()) {
        if ((v as Record<string, unknown>)[k] !== undefined) out[k] = normalize((v as Record<string, unknown>)[k]);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(normalize(value));
}

function datasetMetadata(dataset: ManagedDataset): Omit<ManagedDataset, 'frames' | 'accumulatedPointsWorld'> {
  const { frames: _frames, accumulatedPointsWorld: _map, ...metadata } = dataset;
  return { ...metadata, frameCount: dataset.frames.length, totalPoints: dataset.frames.reduce((n, f) => n + f.points.length, 0) };
}

/** Each yielded string is at most one frame or map chunk, not a full sequence. */
export function* datasetArchiveParts(dataset: ManagedDataset): Generator<string> {
  yield `{"format":"${SEQUENCE_ARCHIVE_FORMAT}","schemaVersion":${SEQUENCE_ARCHIVE_VERSION},"coordinateFrame":"ROS REP-103 (+X forward, +Y left, +Z up)","metadata":`;
  yield canonicalJson(datasetMetadata(dataset));
  yield ',"frames":[';
  for (let i = 0; i < dataset.frames.length; i++) {
    if (i) yield ',';
    yield canonicalJson(dataset.frames[i]);
  }
  yield ']';
  const map = dataset.accumulatedPointsWorld;
  if (map) {
    yield ',"mapPointsWorld":[';
    for (let i = 0; i < map.length; i += MAP_CHUNK_FLOATS) {
      if (i) yield ',';
      yield canonicalJson(Array.from(map.subarray(i, i + MAP_CHUNK_FLOATS))).slice(1, -1);
    }
    yield ']';
  }
  yield '}';
}

/** Compatibility for callers that explicitly need a string. Prefer Blob/stream export. */
export function serializeDatasetArchive(dataset: ManagedDataset): string {
  return Array.from(datasetArchiveParts(dataset)).join('');
}

export function createDatasetArchiveBlob(dataset: ManagedDataset): Blob {
  return new Blob(Array.from(datasetArchiveParts(dataset)), { type: 'application/json' });
}

/** True incremental writer for a File System Access writable stream or other sink. */
export async function writeDatasetArchive(dataset: ManagedDataset, sink: { write(data: string): Promise<unknown> }): Promise<void> {
  for (const part of datasetArchiveParts(dataset)) await sink.write(part);
}

/** Requests a browser download; does not claim that the user finished saving it. */
export function downloadDatasetArchive(dataset: ManagedDataset): void {
  const blob = createDatasetArchiveBlob(dataset);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${dataset.name.replace(/[^\p{L}\p{N}_.-]+/gu, '_').slice(0, 100)}_${dataset.frames.length}frames.fmcw4d.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Immediate revocation can cancel a pending download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** LAN HTTP origins may have getRandomValues but no randomUUID or subtle. */
export function newArchiveId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const words = globalThis.crypto.getRandomValues(new Uint32Array(4));
  return Array.from(words, (n) => n.toString(16).padStart(8, '0')).join('');
}

export async function sha256(value: string | Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) return new Sha256().update(value).hex();
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A documented SHA-256 manifest root, NOT a sampled fingerprint or a raw-file hash.
 * All frame fields and every map byte are covered, with frame order and metadata.
 * The largest transient hash buffer is one frame/map chunk.
 */
export async function computeDatasetSha256(dataset: ManagedDataset): Promise<string> {
  const metadata = datasetMetadata(dataset) as unknown as Record<string, unknown>;
  for (const field of ['id', 'name', 'createdAt', 'readOnly', 'dataHash']) delete metadata[field];
  const frameHashes: string[] = [];
  for (const frame of dataset.frames) frameHashes.push(await sha256(canonicalJson(frame)));
  const mapHashes: string[] = [];
  const map = dataset.accumulatedPointsWorld;
  // Hash canonical numeric chunks, independent of platform byte order.
  if (map) for (let i = 0; i < map.length; i += MAP_CHUNK_FLOATS) {
    mapHashes.push(await sha256(canonicalJson(Array.from(map.subarray(i, i + MAP_CHUNK_FLOATS)))));
  }
  return DATASET_HASH_PREFIX + await sha256(canonicalJson({ version: 1, metadata, frameHashes, mapHashes, mapLength: map?.length ?? null }));
}

export function createRecordedDataset(params: {
  frames: readonly (RecordedFrame | DatasetSequenceFrame)[];
  scenePreset: ScenePresetId;
  seed: number;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  name?: string;
}): ManagedDataset {
  const frames: ArchiveFrame[] = params.frames.map((frame) => 'scan' in frame ? {
    frameIndex: frame.frameIndex,
    timestamp: frame.timestamp,
    points: frame.scan,
    imuSamples: frame.imuSamples,
    referencePose: frame.gtQuality === 'no_gt' ? undefined : frame.truth.pose,
    referenceVelocityWorld: frame.gtQuality === 'no_gt' || frame.gtQuality === 'reference_traj' ? undefined : frame.truth.velocityWorld,
    estimatedPose: frame.slamOutput.pose,
    groundTruthState: frame.gtQuality === 'no_gt' || frame.gtQuality === 'reference_traj' ? undefined : frame.truth,
    truthLabels: frame.gtQuality === 'no_gt' || frame.gtQuality === 'reference_traj' ? undefined : frame.scanTruth,
    gtQuality: frame.gtQuality,
  } : { ...frame });
  const integrity = inspectDatasetIntegrity({ frames, hasIntensity: true, hasDoppler: params.lidarConfig.modality !== 'tof', hasPerPointTimestamp: params.lidarConfig.enablePerPointTimestamp, hasRing: true });
  integrity.gtQuality = integrity.hasGroundTruth ? frames.some((f) => f.gtQuality === 'reference_traj') ? 'reference_traj' : 'exact_gt' : 'no_gt';
  return {
    id: `ds_recording_${newArchiveId()}`,
    name: params.name ?? `FMCW_${params.scenePreset}_${frames.length}frames`,
    sourceFormat: 'recorded_drive',
    provenance: frames.some((f) => f.gtQuality === 'no_gt' || f.gtQuality === 'reference_traj') ? 'derived' : 'recorded_simulation',
    createdAt: new Date().toISOString(),
    readOnly: true,
    dataHash: 'pending_full_sha256',
    frameCount: frames.length,
    totalPoints: frames.reduce((n, f) => n + f.points.length, 0),
    durationSec: frames.length < 2 ? 0 : frames.at(-1)!.timestamp - frames[0].timestamp,
    integrity,
    frames,
    calibration: {
      extrinsicLidarInImu: {
        position: { ...params.imuConfig.extrinsicTranslation },
        quaternion: quatFromEulerZYX(params.imuConfig.extrinsicRotationDeg.x * DEG2RAD, params.imuConfig.extrinsicRotationDeg.y * DEG2RAD, params.imuConfig.extrinsicRotationDeg.z * DEG2RAD),
      },
      nominalTimeOffsetSec: 0,
      scanPeriodSec: 1 / Math.max(1, params.lidarConfig.scanRateHz),
      gravity: 9.81,
      dopplerSignConvention: params.lidarConfig.dopplerSignConvention,
    },
    recordingConfig: { scenePreset: params.scenePreset, seed: params.seed, lidarConfig: params.lidarConfig, imuConfig: params.imuConfig, egoConfig: params.egoConfig },
  };
}

function record(value: unknown, label: string): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, any>;
}
function finite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number.`);
  return value;
}
function nanoseconds(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) throw new Error(`${label} must be an integer decimal string.`);
  return value;
}
function vector(value: unknown, label: string) {
  const v = record(value, label);
  return { x: finite(v.x, `${label}.x`), y: finite(v.y, `${label}.y`), z: finite(v.z, `${label}.z`) };
}
function pose(value: unknown, label: string): Pose6D | undefined {
  if (value === undefined) return undefined;
  const v = record(value, label);
  const q = record(v.quaternion, `${label}.quaternion`);
  const quaternion = { ...vector(q, `${label}.quaternion`), w: finite(q.w, `${label}.quaternion.w`) };
  const norm = Math.hypot(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  if (Math.abs(norm - 1) > 1e-3) throw new Error(`${label}: quaternion is not normalized.`);
  return { position: vector(v.position, `${label}.position`), quaternion };
}
function point(value: unknown, label: string): LidarPoint {
  const p = record(value, label);
  const parsed: LidarPoint = {
    x: finite(p.x, `${label}.x`), y: finite(p.y, `${label}.y`), z: finite(p.z, `${label}.z`),
    range: finite(p.range, `${label}.range`), intensity: finite(p.intensity, `${label}.intensity`),
    doppler: finite(p.doppler, `${label}.doppler`), timestamp: finite(p.timestamp, `${label}.timestamp`),
    timeOffset: finite(p.timeOffset, `${label}.timeOffset`), ring: finite(p.ring, `${label}.ring`),
  };
  if (!Number.isInteger(parsed.ring) || parsed.ring < 0) throw new Error(`${label}.ring must be a non-negative integer.`);
  for (const key of ['xComp', 'yComp', 'zComp', 'rangeStd', 'dopplerStd'] as const) {
    if (p[key] !== undefined) parsed[key] = finite(p[key], `${label}.${key}`);
  }
  if ((parsed.rangeStd ?? 0) < 0 || (parsed.dopplerStd ?? 0) < 0) throw new Error(`${label}: uncertainty must be non-negative.`);
  if (p.timestampNs !== undefined) parsed.timestampNs = nanoseconds(p.timestampNs, `${label}.timestampNs`);
  if (p.sensorId !== undefined) {
    if (!['fmcw_main', 'tof_aux'].includes(p.sensorId)) throw new Error(`${label}: unsupported sensorId.`);
    parsed.sensorId = p.sensorId;
  }
  return parsed;
}
function imu(value: unknown, label: string): ImuSample {
  const s = record(value, label);
  const parsed: ImuSample = { timestamp: finite(s.timestamp, `${label}.timestamp`), accel: vector(s.accel, `${label}.accel`), gyro: vector(s.gyro, `${label}.gyro`) };
  if (s.timestampNs !== undefined) parsed.timestampNs = nanoseconds(s.timestampNs, `${label}.timestampNs`);
  if (s.sensorId !== undefined) {
    if (!['imu_main', 'imu_aux'].includes(s.sensorId)) throw new Error(`${label}: unsupported sensorId.`);
    parsed.sensorId = s.sensorId;
  }
  return parsed;
}

/** Accept native v2 and the older six-column v1 export. Project JSON is rejected. */
export async function parseSequenceArchive(text: string, filename = 'Imported sequence'): Promise<ManagedDataset> {
  const archive = record(JSON.parse(text), 'archive');
  const legacy = archive.format === 'fmcw-sim-dataset-v1';
  if (!legacy && (archive.format !== SEQUENCE_ARCHIVE_FORMAT || archive.schemaVersion !== SEQUENCE_ARCHIVE_VERSION)) {
    throw new Error('Unsupported sequence format/version. A .fmcwproj.json file contains settings, not recorded data.');
  }
  if (!Array.isArray(archive.frames) || archive.frames.length === 0) throw new Error('Sequence must contain at least one frame.');
  if (archive.coordinateFrame && !String(archive.coordinateFrame).startsWith('ROS REP-103')) throw new Error('Unsupported coordinate frame; expected ROS REP-103.');
  const meta = legacy ? {} : record(archive.metadata, 'metadata');
  const frames: ArchiveFrame[] = archive.frames.map((raw: unknown, i: number) => {
    const f = record(raw, `frames[${i}]`);
    if (!Array.isArray(f.points) || !Array.isArray(f.imuSamples)) throw new Error(`Frame ${i}: points and imuSamples must be arrays.`);
    const timestamp = finite(f.timestamp, `frames[${i}].timestamp`);
    const points = legacy ? f.points.map((row: unknown, j: number) => {
      if (!Array.isArray(row) || row.length !== 6) throw new Error(`Legacy frame ${i} point ${j} must have six columns.`);
      const values = row.map((n, k) => finite(n, `frames[${i}].points[${j}][${k}]`));
      return { x: values[0], y: values[1], z: values[2], range: Math.hypot(...values.slice(0, 3)), intensity: values[3], doppler: values[4], timestamp: values[5], timeOffset: values[5] - timestamp, ring: 0 };
    }) : f.points.map((p: unknown, j: number) => point(p, `frames[${i}].points[${j}]`));
    const frame: ArchiveFrame = {
      frameIndex: finite(f.frameIndex, `frames[${i}].frameIndex`), timestamp, points,
      imuSamples: f.imuSamples.map((s: unknown, j: number) => imu(s, `frames[${i}].imuSamples[${j}]`)),
    };
    if (!Number.isInteger(frame.frameIndex) || frame.frameIndex < 0) throw new Error(`Frame ${i}: invalid frameIndex.`);
    const ref = pose(legacy ? f.groundTruthPose : f.referencePose, `frames[${i}].referencePose`);
    const est = pose(legacy ? f.slamPose : f.estimatedPose, `frames[${i}].estimatedPose`);
    if (ref) frame.referencePose = ref;
    if (est) frame.estimatedPose = est;
    const velocity = legacy ? f.groundTruthVelocityWorld : f.referenceVelocityWorld;
    if (velocity !== undefined) frame.referenceVelocityWorld = vector(velocity, `frames[${i}].referenceVelocityWorld`);
    if (!legacy) {
      if (f.timestampNs !== undefined) frame.timestampNs = nanoseconds(f.timestampNs, `frames[${i}].timestampNs`);
      if (f.gtQuality !== undefined) {
        if (!['exact_gt', 'reference_traj', 'no_gt'].includes(f.gtQuality)) throw new Error(`Frame ${i}: invalid gtQuality.`);
        frame.gtQuality = f.gtQuality;
      }
      if (f.truthLabels !== undefined) {
        if (!Array.isArray(f.truthLabels) || (f.truthLabels.length && f.truthLabels.length !== points.length)
          || f.truthLabels.some((t: any) => !t || typeof t.isDynamic !== 'boolean' || typeof t.isOutlier !== 'boolean')) {
          throw new Error(`Frame ${i}: invalid or misaligned truthLabels.`);
        }
        frame.truthLabels = f.truthLabels;
      }
      if (f.groundTruthState !== undefined) {
        const state = record(f.groundTruthState, `frames[${i}].groundTruthState`);
        for (const key of ['velocityWorld', 'velocityBody', 'angularVelocityBody', 'accelBody', 'trueImuAccelBias', 'trueImuGyroBias']) {
          vector(state[key], `frames[${i}].groundTruthState.${key}`);
        }
        if (!pose(state.pose, 'groundTruthState.pose')) throw new Error(`Frame ${i}: missing ground-truth pose.`);
        pose(state.carrierPose, 'groundTruthState.carrierPose');
        frame.groundTruthState = f.groundTruthState;
      }
    }
    if (legacy && f.pointCount !== undefined && f.pointCount !== points.length) throw new Error(`Frame ${i}: pointCount mismatch.`);
    return frame;
  });
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].timestamp < frames[i - 1].timestamp) throw new Error('Frame timestamps must be non-decreasing.');
  }
  const totalPoints = frames.reduce((n, f) => n + f.points.length, 0);
  const expectedCount = legacy ? archive.frameCount : meta.frameCount;
  if (expectedCount !== undefined && expectedCount !== frames.length) throw new Error('Archive frameCount does not match the recorded frames.');
  if (meta.totalPoints !== undefined && meta.totalPoints !== totalPoints) throw new Error('Archive totalPoints does not match the recorded points.');
  const flags = meta.integrity ?? {};
  const integrity = inspectDatasetIntegrity({
    frames, hasIntensity: flags.hasIntensity !== false, hasDoppler: flags.hasDoppler !== false,
    hasPerPointTimestamp: flags.hasPerPointTimestamp !== false, hasRing: !legacy && flags.hasRing !== false,
  });
  if (!legacy && meta.integrity) {
    // Keep honest declared availability/GT quality, but always recompute frame-derived facts.
    const declared = record(meta.integrity, 'metadata.integrity');
    for (const flag of ['hasIntensity', 'hasDoppler', 'hasPerPointTimestamp', 'hasRing']) {
      if (typeof declared[flag] !== 'boolean') throw new Error(`metadata.integrity.${flag} must be boolean.`);
    }
    if (integrity.hasGroundTruth && ['exact_gt', 'reference_traj', 'no_gt'].includes(declared.gtQuality)) integrity.gtQuality = declared.gtQuality;
    if (typeof declared.dopplerSignHint === 'string') integrity.dopplerSignHint = declared.dopplerSignHint;
    if (Array.isArray(declared.warnings) && declared.warnings.every((w: unknown) => typeof w === 'string')) integrity.warnings = declared.warnings;
  }
  if (legacy) integrity.warnings.push('Legacy v1: ring, uncertainty, sensor IDs and exact nanosecond timestamps were not recorded; they cannot be recovered.');
  const ds: ManagedDataset = {
    id: typeof meta.id === 'string' && meta.id ? meta.id : `ds_import_${newArchiveId()}`,
    name: typeof meta.name === 'string' ? meta.name : filename,
    sourceFormat: legacy ? 'fmcw4d' : (meta.sourceFormat ?? 'fmcw4d'),
    provenance: legacy ? 'recorded_simulation' : meta.provenance,
    createdAt: typeof meta.createdAt === 'string' ? meta.createdAt : new Date().toISOString(),
    readOnly: true, dataHash: 'pending_full_sha256', frameCount: frames.length, totalPoints,
    durationSec: !legacy && meta.durationSec !== undefined ? finite(meta.durationSec, 'metadata.durationSec') : frames.length < 2 ? 0 : frames.at(-1)!.timestamp - frames[0].timestamp,
    integrity, frames,
  };
  if (meta.calibration) ds.calibration = meta.calibration;
  if (legacy) ds.recordingConfig = { scenePreset: archive.scenePreset, seed: archive.seed, lidarConfig: archive.lidarConfig, imuConfig: archive.imuConfig, egoConfig: archive.egoConfig };
  else if (meta.recordingConfig) ds.recordingConfig = meta.recordingConfig;
  if (archive.mapPointsWorld !== undefined) {
    if (!Array.isArray(archive.mapPointsWorld) || archive.mapPointsWorld.length % 3 !== 0) throw new Error('mapPointsWorld must be XYZ triples.');
    ds.accumulatedPointsWorld = Float32Array.from(archive.mapPointsWorld.map((n: unknown, i: number) => finite(n, `mapPointsWorld[${i}]`)));
  }
  ds.dataHash = await computeDatasetSha256(ds);
  if (typeof meta.dataHash === 'string' && meta.dataHash.startsWith(DATASET_HASH_PREFIX) && meta.dataHash !== ds.dataHash) {
    throw new Error('Full-content SHA-256 mismatch: archive data or metadata has changed.');
  }
  return ds;
}
