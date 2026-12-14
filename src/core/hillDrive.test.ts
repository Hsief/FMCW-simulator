import assert from 'node:assert/strict';
import test from 'node:test';
import { CARRIER_PRESETS, spawnHeight } from './carriers';
import { hillGround } from './hillMesh';
import { HILL_SITES, hillRoute, type HillId } from './hillSites';
import { eulerZYXFromQuat } from './math';
import { loadModeledSite } from './modeledSites';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { buildRouteTemplates, computeRouteAutopilotInput, computeRouteLengthM } from './routePlanner';
import { createWallObject } from './scenes';
import type { Vec3 } from './types';
import { SPAWN_POINTS_BY_PRESET } from './world';

const idle = createZeroDrivingInput();
const xy = (a: Vec3, b: Vec3) => Math.hypot(a.x-b.x, a.y-b.y);

// Plan distance to the actual road polyline, independent of the controller
// target, sample index and template waypoint spacing.
function crossTrack(pos: Vec3, road: Vec3[]) {
  let best2 = Infinity;
  for (let j=0; j<road.length; j++) {
    const a = road[j], b = road[(j+1)%road.length];
    const dx = b.x-a.x, dy = b.y-a.y, x = pos.x-a.x, y = pos.y-a.y;
    const t = Math.max(0, Math.min(1, (x*dx+y*dy)/(dx*dx+dy*dy)));
    best2 = Math.min(best2, (x-t*dx)**2 + (y-t*dy)**2);
  }
  return Math.sqrt(best2);
}

test.before(async () => { await initRapierPhysics(); });

for (const id of Object.keys(HILL_SITES) as HillId[]) {
  for (const type of ['vehicle', 'uav'] as const) {
    test(id + ': full 3-D loop with 10 Hz commands and 120 Hz physics, ' + type, async () => {
      const { object } = await loadModeledSite(id);
      const physics = new PhysicsWorldManager({ carrierType:type, terrainPreset:id, enableGroundPlane:false });
      try {
        const start = { x:0, y:0, z:spawnHeight(type,id) };
        const height = type === 'uav' ? start.z : CARRIER_PRESETS.vehicle.half.z;
        const road = hillRoute(id);
        const [route] = buildRouteTemplates(id,start,type);
        const {waypoints,closedLoop} = route;
        const length = computeRouteLengthM(waypoints,closedLoop);
        assert.ok(closedLoop && length > 4000);
        assert.equal(xy(waypoints.at(-1)!,start), 0);
        physics.spawnEgo(start);
        physics.addStaticObject(object);
        physics.stepFixedSubsteps(180,idle);
        let last = physics.getEgoBodyPose().position, travel = 0, idx = 0, finished = false;
        let minZ = Infinity, maxZ = -Infinity, peakPitch = 0, peakRoll = 0;
        let maxError = 0, maxHeightError = 0;
        const targetSpeedMps = HILL_SITES[id].speed;
        const maxTicks = Math.ceil(10*length/6);
        let tick = 0;
        for (; tick<maxTicks; tick++) {
          const egoTruth = physics.getEgoGroundTruthState(tick,tick/10);
          const {position:pos,quaternion} = physics.getEgoBodyPose();
          const angles = eulerZYXFromQuat(quaternion);
          const step = Math.hypot(pos.x-last.x,pos.y-last.y,pos.z-last.z);
          assert.ok(step < 1.5, 'discontinuous motion');
          travel += step;
          last = pos;
          const error = crossTrack(pos,road);
          const dh = Math.abs(pos.z-hillGround(id,pos.x,pos.y)-height);
          maxHeightError = Math.max(maxHeightError,dh);
          maxError = Math.max(maxError,error);
          maxZ = Math.max(maxZ,pos.z);
          minZ = Math.min(minZ,pos.z);
          peakPitch = Math.max(peakPitch, Math.abs(angles.y));
          peakRoll = Math.max(peakRoll, Math.abs(angles.x));
          assert.ok(error < (type === 'uav' ? 2.5 : 1), 'left the driving corridor at tick ' + tick);
          assert.ok(dh < (type === 'uav' ? .5 : .1), 'lost deck clearance at tick ' + tick);
          if (type === 'vehicle') assert.ok(physics.getTelemetry().grounded);
          const control = computeRouteAutopilotInput({ scenePreset:id, carrierType:type, egoTruth,
            currentWaypointIndex:idx, targetSpeedMps, waypoints, closedLoop });
          if (idx === waypoints.length-1 && control.nextWaypointIndex === 0) {
            finished = true;
            break;
          }
          idx = control.nextWaypointIndex;
          physics.stepFixedSubsteps(12,control.driveInput);
        }
        const collisions = physics.getTelemetry().collisionCount;
        console.log(JSON.stringify({id,type,length,travel,seconds:tick/10,maxError,maxHeightError,
          minZ,maxZ,peakPitch,peakRoll,collisions}));
        assert.ok(finished && xy(last,start)<1.5, 'failed to pass the start gate');
        assert.ok(Math.abs(travel-length)<.01*length, 'unexpected 3-D distance');
        assert.ok(maxZ-minZ > 70 && peakPitch>.07 && peakRoll>.04);
        assert.equal(collisions,0);
      } finally { physics.dispose(); }
    });
  }

  test(id + ': resume the original loop at each new spawn after a teleport', async () => {
    const { object } = await loadModeledSite(id);
    const physics = new PhysicsWorldManager({terrainPreset:id,enableGroundPlane:false});
    try {
      physics.addStaticObject(object);
      const [{waypoints,closedLoop}] = buildRouteTemplates(id,{x:0,y:0,z:0},'vehicle');
      const road = hillRoute(id);
      let idx = Math.floor(waypoints.length/2);
      for (const {position,yawRad} of SPAWN_POINTS_BY_PRESET[id]!) {
        const {x,y} = position;
        physics.spawnEgo({ x, y, z:hillGround(id,x,y)+spawnHeight('vehicle',id) },yawRad);
        assert.ok(xy(waypoints[idx],position)>20, 'stale target must be far away');
        for (let k=0; k<120; k++) {
          const egoTruth = physics.getEgoGroundTruthState(k,k/10);
          const control = computeRouteAutopilotInput({ scenePreset:id, carrierType:'vehicle', egoTruth,
            currentWaypointIndex:idx, targetSpeedMps:HILL_SITES[id].speed, waypoints, closedLoop });
          assert.ok(control.distanceToTargetM < 8);
          idx = control.nextWaypointIndex;
          physics.stepFixedSubsteps(12,control.driveInput);
          assert.ok(crossTrack(physics.getEgoBodyPose().position,road)<1);
        }
        assert.ok(xy(position,physics.getEgoBodyPose().position)>30);
      }
      assert.equal(physics.getTelemetry().collisionCount,0);
    } finally { physics.dispose(); }
  });

  test(id + ': idle and braking hold on graded spawns, CCD still stops at a barrier', async () => {
    const { object } = await loadModeledSite(id);
    const physics = new PhysicsWorldManager({terrainPreset:id,enableGroundPlane:false});
    try {
      physics.addStaticObject(object);
      const spawns = SPAWN_POINTS_BY_PRESET[id]!;
      assert.ok(spawns.length>=4);
      for (const {position,yawRad} of spawns) {
        const {x,y} = position;
        const start = { x, y, z: hillGround(id,x,y)+spawnHeight('vehicle',id) };
        physics.spawnEgo(start,yawRad);
        physics.stepFixedSubsteps(120*45,idle);
        const pose = physics.getEgoBodyPose();
        assert.ok(xy(start,pose.position)<.01);
        assert.ok(Math.abs(eulerZYXFromQuat(pose.quaternion).z-yawRad)<.001);
        const [route] = buildRouteTemplates(id,start,'vehicle');
        assert.ok(xy(route.waypoints.at(-1)!,start)<.01);
        physics.stepFixedSubsteps(90,{...idle,throttle:.85});
        const before = physics.getEgoBodyPose().position;
        assert.ok(physics.getTelemetry().speedMps>5);
        physics.stepFixedSubsteps(180,{...idle,brake:.8});
        const stopped = physics.getEgoBodyPose().position;
        assert.ok(xy(before,stopped)<3 && physics.getTelemetry().speedMps<.02);
        physics.stepFixedSubsteps(120*15,idle);
        assert.ok(xy(stopped,physics.getEgoBodyPose().position)<.01);
      }
      assert.equal(physics.getTelemetry().collisionCount,0);
      physics.spawnEgo({ x:0, y:0, z:spawnHeight('vehicle',id) });
      physics.addStaticObject(createWallObject('test_barrier', 'Test wall',
        {x:14,y:0,z:hillGround(id,14,0)-.5}, {x:.12,y:12,z:4}, 0));
      physics.stepFixedSubsteps(120*3,{...idle,throttle:1});
      assert.ok(physics.getEgoBodyPose().position.x<14);
      assert.equal(physics.getTelemetry().lastCollision?.bodyB,'test_barrier');
    } finally { physics.dispose(); }
  });
}
