/// <reference types="node" />
/** Isolate scan storage from the renderer, SLAM, IMU and dataset recorder. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SeededRandom, quatIdentity } from '../src/core/math';
import { loadModeledSite } from '../src/core/modeledSites';
import { createDefaultEgoConfig, createDefaultLidarConfig } from '../src/core/scenes';
import { simulateFmcwScan } from '../src/core/sensor';

const mode = process.argv[2];
if (mode !== 'full' && mode !== 'live') throw new Error('Supply full or live.');
if (!global.gc) throw new Error('Run Node with --expose-gc.');
const { object } = await loadModeledSite('gallery_t04');
const ego = createDefaultEgoConfig('gallery_t04');
const lidar = createDefaultLidarConfig();
const zero = { x: 0, y: 0, z: 0 };
const rng = new SeededRandom(2026);
function scan(i: number) {
  const timestamp = i / lidar.scanRateHz;
  const result = simulateFmcwScan({
    frameIndex: i, frameTimestamp: timestamp, egoTruthAtStart: {
      frameIndex: i, timestamp, pose: { position: { x: -69, y: 0, z: 0.8 }, quaternion: quatIdentity() },
      velocityWorld: zero, velocityBody: zero, angularVelocityBody: zero, accelBody: zero,
      trueImuAccelBias: zero, trueImuGyroBias: zero,
    },
    egoConfig: ego, sceneObjects: [object], lidarConfig: lidar, rng, disableFlatGround: true,
    usePhysicsEgoKinematics: true, includeCleanScan: mode === 'full',
  });
  assert.equal(result.truth.length, result.scan.length);
  assert.equal(result.scanClean.length, mode === 'full' ? result.scan.length : 0);
  return { scan: result.scan, labels: result.truth, clean: result.scanClean };
}
for (let i = 0; i < 5; i++) scan(i);
global.gc();
const initial = process.memoryUsage();
const frames = Array.from({ length: 361 }, (_, i) => scan(i + 5));
global.gc();
const end = process.memoryUsage();
const hash = createHash('sha256');
let points = 0;
for (const { scan, labels } of frames) {
  points += scan.length;
  hash.update(JSON.stringify([scan, labels]));
}
assert(points > 0);
console.log(JSON.stringify({ mode, node: process.version, points, frames: frames.length,
  measuredAndLabelSha256: hash.digest('hex'), initial, end,
  retainedHeapMiB: (end.heapUsed - initial.heapUsed) / 1048576 }, null, 2));
