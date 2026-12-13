import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnHeight } from './carriers';
import { loadModeledSite } from './modeledSites';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { buildRouteTemplates, computeRouteAutopilotInput, computeRouteLengthM } from './routePlanner';
import { XL_SITES, type XLSite } from './xlSites';

// Full length controls regression, without drawing frames or running a SLAM
// algorithm. 120 Hz integration, 10 Hz control, recorded at the body origin.
for (const id of Object.keys(XL_SITES) as XLSite[]) {
  test(id + ': vehicle drives the through route and a complete circuit', async () => {
    await initRapierPhysics();
    const { object } = await loadModeledSite(id);
    const site = XL_SITES[id];
    const start = { x: -site.halfRoute, y: 0, z: spawnHeight('vehicle', id) };
    const routes = buildRouteTemplates(id, start, 'vehicle');
    assert.deepEqual(routes.map(r => r.id), ['center_aisle','north_loop']);
    for (const route of routes) {
      const { waypoints, closedLoop } = route;
      const length = computeRouteLengthM(waypoints, closedLoop);
      if (!closedLoop) assert.equal(length, 2 * site.halfRoute);
      const physics = new PhysicsWorldManager({ enableGroundPlane: false, terrainPreset: id });
      try {
        physics.spawnEgo(start);
        physics.addStaticObject(object);
        physics.stepFixedSubsteps(180, createZeroDrivingInput());
        const limit = Math.ceil(10 * (length * 1.7 / site.speed + 30));
        let previous = start, travel = 0, target = 0, finished = false, tick = 0;
        for (; tick < limit; ++tick) {
          const egoTruth = physics.getEgoGroundTruthState(tick, tick/10);
          const control = computeRouteAutopilotInput({
            scenePreset: id, egoTruth, carrierType: 'vehicle', waypoints, closedLoop,
            targetSpeedMps: site.speed, currentWaypointIndex: target,
          });
          const current = physics.getEgoBodyPose().position;
          const step = Math.hypot(current.x - previous.x, current.y - previous.y);
          assert.ok(step < 3 && current.z > .3 && current.z < 1.2, 'discontinuous motion or loss of deck');
          travel += step;
          previous = current;
          if (closedLoop ? target === waypoints.length-1 && control.nextWaypointIndex === 0 : control.completed) {
            finished = true;
            break;
          }
          target = control.nextWaypointIndex;
          physics.stepFixedSubsteps(12, control.driveInput);
        }
        const telemetry = physics.getTelemetry();
        console.log(JSON.stringify({ site:id, route:route.id, length, travel, seconds:tick/10,
          events:telemetry.collisionCount, position:previous, target }));
        assert.ok(finished, 'failed to reach the last waypoint');
        assert.ok(Math.abs(travel - length) < 25, 'unexpected travelled distance');
        assert.equal(telemetry.collisionCount, 0);
        assert.ok(telemetry.grounded);
      } finally {
        physics.dispose();
      }
    }
  });
}
