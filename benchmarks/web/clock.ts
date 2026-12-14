/** Browser engine. Run with node --import tsx benchmarks/web/clock.ts */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DriveView, stepDriveWindow } from '../../src/core/driveView';
import { SeededRandom } from '../../src/core/math';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from '../../src/core/physics';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig, createWallObject } from '../../src/core/scenes';
import { ImuSimulator, simulateFmcwScan } from '../../src/core/sensor';

function trial(visual: boolean) {
  const sim = new PhysicsWorldManager({fixedDt:1/120, carrierType:'vehicle'});
  const view = new DriveView();
  const rng = new SeededRandom(2026);
  const egoConfig = createDefaultEgoConfig('urban_xl');
  const lidarConfig = createDefaultLidarConfig();
  const imu = new ImuSimulator(createDefaultImuConfig());
  const wall = createWallObject('wall','Barrier',{x:17,y:0,z:0},{x:.25,y:20,z:5},0);
  const data = createHash('sha256');
  let points = 0, ticks = 0, interposed = 0;
  try {
    sim.addStaticObject(wall);
    sim.spawnEgo({x:0,y:0,z:.72},0,{x:13,y:0,z:0});
    for (let i = 1; i <= 25; i++) {
      sim.beginFrameWindow();
      const input = {...createZeroDrivingInput(), throttle:i <= 14 ? .7 : 0,
        steer:i < 8 ? .05 : 0, brake:i > 14 ? .8 : 0};
      const t = i / 10;
      const {truth,samples} = stepDriveWindow(sim, 12, input, i, t, .1, visual);
      assert.equal(samples.length, visual ? 12 : 0);
      const scan = simulateFmcwScan({frameIndex:i,frameTimestamp:t,egoTruthAtStart:truth,egoConfig,
        sceneObjects:[wall], lidarConfig, rng, usePhysicsEgoKinematics:true, includeCleanScan:false});
      const readings = imu.generateSamplesFromPhysicsState(Math.max(0,t-.1), t, truth, rng);
      if (visual) {
        view.update(truth, i*100, true, 'test/vehicle/100', 100, samples);
        for (const dt of [0, 8, 17, 25, 50, 81, 99]) {
          const rendered = view.sample(i*100+dt);
          if (rendered.timestamp < t) interposed++;
        }
      }
      assert.ok(scan.scan.length && readings.length);
      points += scan.scan.length;
      ticks += readings.length;
      data.update(JSON.stringify([truth, scan.scan, scan.truth, readings]));
    }
    assert.ok(sim.getTelemetry().collisionCount > 0);
    if (visual) assert.ok(interposed > 0);
    return {frames:25, points, imu_samples:ticks, sha256:data.digest('hex')};
  } finally {
    sim.dispose();
  }
}

await initRapierPhysics();
const control = trial(false), interpolated = trial(true);
assert.deepEqual(interpolated, control);
console.log(JSON.stringify({seed:2026,control,interpolated},null,2));
