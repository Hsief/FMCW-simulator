import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeLidarFrameBinary } from './bridgeClient';
import { replayReference } from './replayReference';
import { createDefaultPerturbationConfig, createPerturbedDataset, parseBinaryLidar, parseFmcwBinary, parseImuCsv } from './dataset';
import { exportImuToCsv } from './export';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig } from './scenes';
import { computeDatasetSha256, createRecordedDataset, datasetArchiveParts, parseSequenceArchive, serializeDatasetArchive, writeDatasetArchive } from './sequenceArchive';
import type { DatasetSequenceFrame, LidarPoint } from './types';

export function archiveTestFrame(index = 0): DatasetSequenceFrame {
  const timestampNs = (1700000000123456789n + BigInt(index) * 100000000n).toString();
  const p: LidarPoint = { x: 1.23456789012345, y: -2.5, z: 0.3, xComp: 1.23456, yComp: -2.499, zComp: 0.301,
    range: 2.9, intensity: 0.87654321, doppler: -4.987654321, timestamp: index * 0.1 + 0.000123456,
    timestampNs, timeOffset: 0.000123456, ring: 17, rangeStd: 0.00123, dopplerStd: 0.01234, sensorId: 'fmcw_main' };
  const pose = { position: { x: index, y: 2, z: 3 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
  return { frameIndex: index, timestamp: index * 0.1, timestampNs, points: [p],
    imuSamples: [{ timestamp: index * 0.1, timestampNs, accel: { x: 0.1, y: 0.2, z: 9.81 }, gyro: { x: 0.3, y: 0.2, z: 0.1 }, sensorId: 'imu_main' }],
    referencePose: pose, referenceVelocityWorld: { x: 10, y: 0, z: 0 }, estimatedPose: { ...pose, position: { x: index + 0.3, y: 2, z: 3 } } };
}

export function archiveTestDataset(count = 3) {
  return createRecordedDataset({ frames: Array.from({ length: count }, (_, i) => archiveTestFrame(i)), scenePreset: 'large_city', seed: 42,
    lidarConfig: createDefaultLidarConfig(), imuConfig: createDefaultImuConfig(), egoConfig: createDefaultEgoConfig('large_city'), name: 'Archive regression fixture' });
}

test('native sequence round trip retains every field, nanosecond strings, poses and map', async () => {
  const dataset = archiveTestDataset();
  dataset.accumulatedPointsWorld = new Float32Array([0.1, 2, -3]);
  dataset.dataHash = await computeDatasetSha256(dataset);
  const restored = await parseSequenceArchive(serializeDatasetArchive(dataset));
  assert.deepEqual(restored, dataset);
  assert.equal(restored.frames[0].points[0].timestampNs, '1700000000123456789');
});

test('full sequence export is not limited by the 361-frame display buffer', async () => {
  const dataset = archiveTestDataset(425);
  const restored = await parseSequenceArchive(serializeDatasetArchive(dataset));
  assert.equal(restored.frameCount, 425);
  assert.equal(restored.frames.at(-1)!.frameIndex, 424);
  assert.equal(restored.totalPoints, 425);
});

test('optional provenance is not invented during a checksummed round trip', async () => {
  const dataset = archiveTestDataset();
  delete dataset.provenance;
  dataset.dataHash = await computeDatasetSha256(dataset);
  const restored = await parseSequenceArchive(serializeDatasetArchive(dataset));
  assert.equal(restored.provenance, undefined);
  assert.equal(restored.dataHash, dataset.dataHash);
});

test('full-content SHA-256 detects Doppler, IMU, GT and last-point changes', async () => {
  const dataset = archiveTestDataset(5);
  const original = await computeDatasetSha256(dataset);
  for (const change of [
    (ds: typeof dataset) => { ds.frames[4].points[0].doppler += 0.000000001; },
    (ds: typeof dataset) => { ds.frames[2].imuSamples[0].gyro.z += 0.01; },
    (ds: typeof dataset) => { ds.frames[3].referencePose!.position.y += 0.01; },
    (ds: typeof dataset) => { ds.frames[0].points[0].timestampNs = '1700000000123456790'; },
  ]) {
    const modified = structuredClone(dataset);
    change(modified);
    assert.notEqual(await computeDatasetSha256(modified), original);
  }
  const renamed = { ...dataset, name: 'Another display name', id: 'another-id', createdAt: '2020-01-01' };
  assert.equal(await computeDatasetSha256(renamed), original);
});

test('import rejects a modified checksummed archive and numeric nanoseconds', async () => {
  const dataset = archiveTestDataset();
  dataset.dataHash = await computeDatasetSha256(dataset);
  const broken = JSON.parse(serializeDatasetArchive(dataset));
  broken.frames[2].points[0].doppler += 1;
  await assert.rejects(parseSequenceArchive(JSON.stringify(broken)), /SHA-256 mismatch/);
  broken.frames[0].points[0].timestampNs = 1700000000123456789;
  await assert.rejects(parseSequenceArchive(JSON.stringify(broken)), /integer decimal string/);
});

test('legacy v1 imports six fields and original estimate without inventing lost precision', async () => {
  const frame = archiveTestFrame();
  const legacy = { format: 'fmcw-sim-dataset-v1', frameCount: 1,
    frames: [{ frameIndex: 0, timestamp: 0, points: [[1, 2, 3, 0.5, -2.1, 0.01]], pointCount: 1,
      imuSamples: frame.imuSamples, groundTruthPose: frame.referencePose, slamPose: frame.estimatedPose }] };
  const ds = await parseSequenceArchive(JSON.stringify(legacy));
  assert.equal(ds.frames[0].points[0].doppler, -2.1);
  assert.equal(ds.frames[0].points[0].timestampNs, undefined);
  assert.equal(ds.frames[0].points[0].rangeStd, undefined);
  assert.equal(ds.integrity.hasRing, false);
  assert.deepEqual(ds.frames[0].estimatedPose, frame.estimatedPose);
  assert.match(ds.integrity.warnings.join(' '), /cannot be recovered/);
});

test('native 40-byte binary decoder preserves signed nanoseconds and rejects malformed headers', () => {
  const points = [archiveTestFrame().points[0], { ...archiveTestFrame().points[0], timestampNs: '1700000000123456790', ring: 23 }];
  const bytes = encodeLidarFrameBinary(1234, points);
  const parsed = parseFmcwBinary(bytes);
  assert.equal(parsed.frameIndex, 1234);
  assert.equal(parsed.points.length, 2);
  assert.equal(parsed.points[0].timestampNs, points[0].timestampNs);
  assert.equal(parsed.points[1].timestampNs, points[1].timestampNs);
  assert.equal(parsed.points[1].timeOffset, 1e-9);
  assert.equal(parsed.points[1].ring, 23);
  assert.ok(Math.abs(parsed.points[0].doppler - points[0].doppler) < 1e-6);
  assert.throws(() => parseBinaryLidar(bytes), /native FMCW header/);
  assert.throws(() => parseFmcwBinary(bytes.slice(0, -1)), /length/);
  const wrongVersion = bytes.slice(0);
  new DataView(wrongVersion).setUint32(12, 2, true);
  assert.throws(() => parseFmcwBinary(wrongVersion), /version 2/);
});

test('exported IMU CSV imports its exact nanosecond and sensor columns correctly', () => {
  const samples = archiveTestFrame().imuSamples;
  assert.deepEqual(parseImuCsv(exportImuToCsv(samples)), samples);
});

test('chunk writer emits the same valid sequence without building one full JSON string', async () => {
  const ds = archiveTestDataset();
  ds.accumulatedPointsWorld = new Float32Array(65538);
  const parts: string[] = [];
  await writeDatasetArchive(ds, { write: async (part) => { parts.push(part); } });
  assert.ok(parts.length > ds.frameCount);
  assert.equal(parts.join(''), serializeDatasetArchive(ds));
  assert.deepEqual([...datasetArchiveParts(ds)], parts);
  assert.equal((await parseSequenceArchive(parts.join(''))).accumulatedPointsWorld!.length, 65538);
});

test('replay never promotes a display pose or missing reference velocity to ground truth', () => {
  const frame = archiveTestFrame();
  const pose = frame.estimatedPose!;
  const missing = replayReference({ ...frame, referencePose: undefined }, 0, pose, 'exact_gt');
  assert.equal(missing.gtQuality, 'no_gt');
  assert.equal(missing.velocityGroundTruthAvailable, false);
  assert.equal(replayReference(frame, 0, pose, 'no_gt').gtQuality, 'no_gt');
  const reference = replayReference({ ...frame, referenceVelocityWorld: undefined, gtQuality: 'reference_traj' }, 0, pose, 'exact_gt');
  assert.equal(reference.gtQuality, 'reference_traj');
  assert.equal(reference.velocityGroundTruthAvailable, false);
  assert.deepEqual(reference.truth.pose, frame.referencePose);
});

test('point dropout and blackout preserve one-to-one dynamic labels without changing the source', () => {
  const ds = archiveTestDataset(2);
  for (const frame of ds.frames) {
    frame.points = Array.from({length: 50}, (_, ring) => ({...frame.points[0], ring}));
    frame.truthLabels = frame.points.map(p => ({
      objectId: String(p.ring), isDynamic: !!(p.ring % 2), isOutlier: false, trueRange: p.range, trueDoppler: p.doppler,
    }));
  }
  const perturbed = createPerturbedDataset(ds, {
    ...createDefaultPerturbationConfig(), extraDropoutRate: 0.5, extraOutlierRate: 1, blackoutStartFrame: 1, blackoutEndFrame: 1,
  });
  const [first, second] = perturbed.frames;
  assert.ok(first.points.length > 0 && first.points.length < 50);
  assert.deepEqual(first.truthLabels?.map(t => t.objectId), first.points.map(p => String(p.ring)));
  assert.ok(first.truthLabels?.every(t => t.isOutlier));
  assert.deepEqual(second.truthLabels, []);
  assert.equal(ds.frames[0].points.length, 50);
  assert.ok(ds.frames[0].truthLabels?.every(t => !t.isOutlier));
});
