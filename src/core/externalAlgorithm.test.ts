import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalBridgeClient, encodeBridgeFrameEnvelope, validateBridgePose, type BridgeFrameInput } from './bridgeClient';
import { DEFAULT_ALGORITHM_PLUGINS } from './algorithmRegistry';
import { associateExternalTrajectory, externalTrajectoryToTum, parseExternalTum, runExternalDataset } from './externalAlgorithm';
import type { ManagedDataset, SensorCalibration } from './types';

const pose = { position: { x: 1, y: 2, z: 3 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
const calibration: SensorCalibration = {
  extrinsicLidarInImu: { position: { x: 0, y: 0, z: 0 }, quaternion: pose.quaternion },
  nominalTimeOffsetSec: 0, scanPeriodSec: .1, gravity: 9.81, dopplerSignConvention: 'approaching_negative',
};
const sample: BridgeFrameInput = {
  frameIndex: 0, timestamp: 12, dt: 0,
  scan: [{ x: 10, y: 0, z: 0, range: 10, intensity: .6, doppler: -2, ring: 0,
    timestamp: 12.001, timestampNs: '12001000001', timeOffset: .001, rangeStd: .02, dopplerStd: .03 }],
  imuSamples: [{ timestamp: 12, timestampNs: '12000000001', accel: { x: 0, y: 0, z: 9.81 }, gyro: { x: 0, y: 0, z: .3 } }],
};

test('TUM import preserves timestamps and estimates; rejects duplicate times, malformed rows and invalid quaternion', () => {
  const trajectory = [{ timestamp: 10.123456789, pose }, { timestamp: 10.234567891, pose }];
  assert.deepEqual(parseExternalTum(externalTrajectoryToTum(trajectory)), trajectory);
  assert.throws(() => parseExternalTum('1 0 0 0 0 0 0 0'), /Quaternion|quaternion/);
  assert.throws(() => parseExternalTum('1 0 0 0 0 0 0 1\n1 1 2 3 0 0 0 1'), /strictly increase/);
  assert.throws(() => parseExternalTum('1 2 3'), /8 columns/);
  assert.throws(() => parseExternalTum('1 NaN 0 0 0 0 0 1'), /non-finite/);
  assert.throws(() => validateBridgePose({ ...pose, quaternion: { x: 0, y: 0, z: 0, w: 2 } }), /unit norm/);
});

test('binary envelope keeps actual timing, complete IMU and integer nanoseconds', () => {
  const envelope = encodeBridgeFrameEnvelope(sample);
  const view = new DataView(envelope);
  const size = view.getUint32(0, true);
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(envelope, 4, size)));
  assert.deepEqual(metadata.imuSamples, sample.imuSamples);
  assert.equal(metadata.timestamp, 12);
  assert.equal(metadata.dt, 0);
  assert.equal(view.getUint32(4 + size, true), 0x464d4357);
  assert.equal(view.getBigInt64(4 + size + 16 + 32, true).toString(), '12001000001');
});

test('HTTP client sends only measurements and rejects wrong frame identity', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let sent: any;
  globalThis.fetch = (async (_url, init) => {
    sent = JSON.parse(init!.body as string);
    return new Response(JSON.stringify({ ok: true, frameIndex: 999, timestamp: 12, runtimeMs: 1, pose }), { status: 200 });
  }) as typeof fetch;
  const widened = { ...sample, referencePose: pose, scan: [{ ...sample.scan[0], objectId: 'ground-truth-label' }] };
  const result = await new LocalBridgeClient().processFrame('id', widened);
  assert.equal(result.ok, false);
  assert.equal(sent.referencePose, undefined);
  assert.equal(sent.points[0].objectId, undefined);
  assert.deepEqual(sent.imuSamples, sample.imuSamples);
});

function dataset(count: number): ManagedDataset {
  return {
    id: 'complete-sequence', name: 'test', sourceFormat: 'recorded_drive', createdAt: '', readOnly: true,
    dataHash: 'test-hash', frameCount: count, totalPoints: count, durationSec: count * .1,
    integrity: { hasXyz: true, hasIntensity: true, hasDoppler: true, hasPerPointTimestamp: true,
      hasRing: true, hasImu: true, hasGroundTruth: true, gtQuality: 'exact_gt', dopplerSignHint: '', warnings: [] },
    frames: Array.from({ length: count }, (_, i) => ({ frameIndex: i, timestamp: 12 + i * .125,
      points: sample.scan, imuSamples: sample.imuSamples, referencePose: pose })),
  } as ManagedDataset;
}

test('external runner processes all 365 archived frames with backpressure and closes its real session interface', async () => {
  let pending = 0; let stopped = false; const sent: BridgeFrameInput[] = [];
  const client = {
    registerAlgorithm: async () => ({ ok: true }), startExternalSession: async () => ({ ok: true, sessionId: 'test' }),
    stopExternalSession: async () => { stopped = true; return { ok: true }; },
    processFrame: async (_id: string, frame: BridgeFrameInput) => {
      assert.equal(pending++, 0);
      await Promise.resolve(); sent.push(frame); pending--;
      return { ok: true, frameIndex: frame.frameIndex, timestamp: frame.timestamp, pose, runtimeMs: 1 };
    },
  } as unknown as LocalBridgeClient;
  const plugin = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.id === 'ref_external_doppler')!;
  const run = await runExternalDataset(client, plugin, dataset(365), calibration);
  assert.equal(run.processedFrames, 365); assert.equal(run.status, 'completed'); assert.ok(stopped);
  assert.equal(run.command, plugin.command); assert.deepEqual(run.parameters, {});
  assert.equal(sent[0].dt, 0); assert.equal(sent[1].dt, .125);
  assert.equal((sent[0] as any).referencePose, undefined);
  assert.deepEqual(sent[0].imuSamples, sample.imuSamples);
});

test('cancelled external runs report partial status and stop the session', async () => {
  const controller = new AbortController(); let stopped = false;
  const client = {
    registerAlgorithm: async () => ({ ok: true }), startExternalSession: async () => ({ ok: true, sessionId: 'test' }),
    stopExternalSession: async () => { stopped = true; return { ok: true }; },
    processFrame: async (_id: string, frame: BridgeFrameInput) => ({ ok: true, frameIndex: frame.frameIndex, timestamp: frame.timestamp, pose, runtimeMs: 1 }),
  } as unknown as LocalBridgeClient;
  const plugin = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.id === 'ref_external_doppler')!;
  const run = await runExternalDataset(client, plugin, dataset(10), calibration, {
    signal: controller.signal, onProgress: (count) => { if (count === 3) controller.abort(); },
  });
  assert.equal(run.processedFrames, 3); assert.equal(run.status, 'cancelled'); assert.ok(stopped);
});

test('IMU adapters accept an empty initial interval but reject missing subsequent packets', async () => {
  const observations = dataset(3);
  observations.frames[0].imuSamples = [];
  const base = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.id === 'ref_external_doppler')!;
  const plugin = { ...base, capabilities: { ...base.capabilities, usesImu: true } };
  const client = {
    registerAlgorithm: async () => ({ ok: true }), startExternalSession: async () => ({ ok: true, sessionId: 'test' }),
    stopExternalSession: async () => ({ ok: true }),
    processFrame: async (_id: string, frame: BridgeFrameInput) => ({ ok: true, frameIndex: frame.frameIndex, timestamp: frame.timestamp, pose, runtimeMs: 1 }),
  } as unknown as LocalBridgeClient;
  assert.equal((await runExternalDataset(client, plugin, observations, calibration)).processedFrames, 3);
  observations.frames[1].imuSamples = [];
  await assert.rejects(runExternalDataset(client, plugin, observations, calibration), /IMU samples/);
});

test('timestamp nearest matching ignores row order, allows nonuniform intervals, and never reuses observations', () => {
  const source = dataset(3);
  source.frames[0].timestamp = 100;
  source.frames[1].timestamp = 100.153;
  source.frames[2].timestamp = 100.901;
  const estimates = [
    { timestamp: 100.902, pose, frameIndex: 999 },
    { timestamp: 99.997, pose },
    { timestamp: 100.001, pose }, // wins frame 0, closer than 99.997
    { timestamp: 100.173, pose }, // inclusive 20 ms boundary
    { timestamp: 101.5, pose },
  ];
  const result = associateExternalTrajectory(estimates, source);
  assert.deepEqual(result.matched.map((r) => r.frameIndex), [0, 1, 2]);
  assert.deepEqual(result.matched.map((r) => r.timestamp), [100.001, 100.173, 100.902]);
  assert.equal(result.unmatchedCount, 2);
  assert.ok(Math.abs(result.maxTimeDifferenceSec - .02) < 1e-12);
  assert.deepEqual(source.frames[0].referencePose, pose);
  assert.throws(() => associateExternalTrajectory([{ timestamp: 100.03, pose }], source), /No trajectory timestamps/);
  assert.throws(() => associateExternalTrajectory(estimates, source, -1), /tolerance/);
});

test('bridge availability check validates the full set of fields used in the UI before reporting success', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = (async () => Response.json({ status: 'ok', platform: 'x', pythonVersion: '3', ros2Available: false })) as typeof fetch;
  const result = await new LocalBridgeClient().checkHealth();
  assert.ok(!result.ok);
  assert.match(result.error, /Unexpected FMCW bridge/);
});

test('binary format excludes wider IMU fields and rejects integer rollover', () => {
  const imu = { ...sample.imuSamples[0], truth: pose, gyro: { ...sample.imuSamples[0].gyro, objectId: 2 } };
  const envelope = encodeBridgeFrameEnvelope({ ...sample, imuSamples: [imu] });
  const size = new DataView(envelope).getUint32(0, true);
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(envelope, 4, size)));
  assert.deepEqual(metadata.imuSamples, sample.imuSamples);
  assert.throws(() => encodeBridgeFrameEnvelope({ ...sample, frameIndex: 2 ** 32 }), /uint32/);
  assert.throws(() => encodeBridgeFrameEnvelope({ ...sample, scan: [{ ...sample.scan[0], ring: -1 }] }), /ring/);
  assert.throws(() => encodeBridgeFrameEnvelope({ ...sample, scan: [{ ...sample.scan[0], timestampNs: '9223372036854775808' }] }), /int64/);
});

test('cancelling registration does not launch the configured subprocess', async () => {
  const controller = new AbortController();
  const client = {
    registerAlgorithm: async () => { controller.abort(); return { ok: true }; },
    startExternalSession: async () => assert.fail('Cancelled request must not start a worker'),
  } as unknown as LocalBridgeClient;
  const plugin = DEFAULT_ALGORITHM_PLUGINS.find((p) => p.id === 'ref_external_doppler')!;
  await assert.rejects(runExternalDataset(client, plugin, dataset(1), calibration, { signal: controller.signal }), /cancelled/);
});
