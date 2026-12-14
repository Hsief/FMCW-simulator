/** Reproducible audit of simulator labels, not detector or tracker performance.
 * Run from the project root:
 * node --import tsx scripts/audit_traffic.ts large_city
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadModeledSite } from '../src/core/modeledSites';
import { SeededRandom } from '../src/core/math';
import { buildDynamicActorsForPreset, createDefaultEgoConfig, createDefaultLidarConfig } from '../src/core/scenes';
import { simulateFmcwScan } from '../src/core/sensor';
import { WORLD_PRESET_META, WorldChunkManager } from '../src/core/world';

const preset = process.argv[2] ?? 'large_city';
assert.ok(preset === 'large_city' || preset === 'urbanTraffic', 'Expected large_city or urbanTraffic');
const seed = 917;
const dims = WORLD_PRESET_META[preset].defaultDims;

const actors = buildDynamicActorsForPreset(preset, dims)
  .filter(o => o.isDynamic && (o.kind === 'vehicle' || o.kind === 'pedestrian'));
const byId = new Map(actors.map(o => [o.id, o]));
assert.equal(byId.size, actors.length);
const lidarConfig = { ...createDefaultLidarConfig(), rings: 8, azimuthSamples: 360,
  scanRateHz: 10, maxRange: 70 };
const position = {x: 30, y: 0, z: 1.65};
const objects = preset === 'large_city'
  ? new WorldChunkManager(preset, seed, dims).getObjectsInRadius(position, lidarConfig.maxRange + dims.chunkSizeM).objects
  : [(await loadModeledSite(preset)).object];
const sceneObjects = [...objects.filter(o => !o.isDynamic), ...actors];
const pose = {position, quaternion: { x: 0, y: 0, z: 0, w: 1 }};
const zero = {x: 0, y: 0, z: 0};
const rng = new SeededRandom(seed);
const counts = new Map(actors.map(o => [o.id, Array<number>(12).fill(0)]));
const frames = [];
const captured = [];
for (let frameIndex = 0; frameIndex < 12; ++frameIndex) {
  const timestamp = frameIndex / lidarConfig.scanRateHz;
  const {scan, truth, dynamicStatesAtFrame} = simulateFmcwScan({
    frameIndex, frameTimestamp: timestamp, sceneObjects, lidarConfig,
    egoConfig: createDefaultEgoConfig(preset), rng, terrainPreset: preset,
    terrainAmpM: dims.terrainAmplitudeM, disableFlatGround: preset !== 'large_city', motionSampling: {mode: 'per_ray'},
    egoTruthAtStart: {frameIndex, timestamp, pose, velocityWorld: zero, velocityBody: zero,
      angularVelocityBody: zero, accelBody: zero, trueImuAccelBias: zero, trueImuGyroBias: zero},
  });
  assert.equal(scan.length, truth.length);
  const snapshots = new Map(dynamicStatesAtFrame.map(o => [o.id, o]));
  assert.equal(snapshots.size, actors.length);
  const row = {frameIndex, returns: scan.length, vehicle: 0, pedestrian: 0, static: 0, outliers: 0};
  scan.forEach((point, i) => {
    const ref = truth[i];
    for (const key of ['objectId', 'isDynamic', 'trueRange', 'trueDoppler', 'isOutlier'])
      assert.ok(!(key in point), key);
    if (ref.isOutlier) ++row.outliers;
    if (!ref.isDynamic) { ++row.static; return; }
    const actor = byId.get(ref.objectId);
    assert.ok(actor && snapshots.get(ref.objectId)?.isDynamic);
    assert.ok(actor.kind === 'vehicle' || actor.kind === 'pedestrian');
    ++row[actor.kind];
    ++counts.get(ref.objectId)![frameIndex];
  });
  assert.equal(row.returns, row.vehicle + row.pedestrian + row.static);
  frames.push(row);
  captured.push({row, timestamp, scan: scan.map((p,i)=>({
    x:p.x, y:p.y, z:p.z, doppler:p.doppler,
    id:truth[i].objectId, kind:byId.get(truth[i].objectId)?.kind ?? 'static',
    outlier:truth[i].isOutlier,
  }))});
}
if (process.env.FIG5_OUT) {
  const frame = captured.filter(x=>x.row.vehicle).sort((a,b)=>b.row.pedestrian-a.row.pedestrian)[0];
  assert.ok(frame.row.pedestrian > 0 && frame.row.vehicle > 0);
  writeFileSync(process.env.FIG5_OUT, JSON.stringify({preset,seed,position,lidarConfig,...frame},null,0)+'\n');
}
const visible = actors.map(({id, kind}) => ({id, kind, hits: counts.get(id)!}))
  .filter(o => o.hits.some(n => n > 0));
const totals = Object.fromEntries((['returns','vehicle','pedestrian','static','outliers'] as const)
  .map(key => [key, frames.reduce((sum, row) => sum + row[key], 0)]));
console.log(JSON.stringify({preset, seed, position, lidarConfig, frames, totals, visible}, null, 2));
for (const kind of ['vehicle','pedestrian']) {
  assert.ok(visible.some(o => o.kind === kind && o.hits.filter(n => n > 0).length >= 10),
    `No ${kind} with returns in at least ten scans`);
}

