import test from 'node:test';
import assert from 'node:assert/strict';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { createVehicleObject } from './scenes';
import { quatRotateVec, vecCross, vecSub, vecAdd, vecNorm } from './math';
import { physicsMount } from './carriers';

const idle = createZeroDrivingInput();
test.before(async () => { await initRapierPhysics(); });

test('Dynamic target Doppler pivot translates with the velocity of the published pose origin', () => {
  const world = new PhysicsWorldManager({ enableGroundPlane: false });
  try {
    const target = createVehicleObject('rotating', 'Target', { x: 12, y: 1, z: 10 },
      .25, { x: 1, y: 2, z: 3 }, 'constant_velocity', 20, '#333333', { x: .2, y: -.8, z: .5 });
    target.rotationEuler.x = .35;
    world.addDynamicActor(target);
    const initial = world.getDynamicObjectStates()[0];
    assert.ok(vecNorm(vecSub(initial.linearVelocityWorld, target.velocity)) < 1e-6);
    assert.ok(vecNorm(vecSub(initial.angularVelocityWorld, target.angularVelocity)) < 1e-6);
    world.stepFixedSubsteps(1, idle);
    const state = world.getDynamicObjectStates()[0];
    const com = world.getDynamicActorPosition(target.id)!;
    const expected = world.getDynamicActorVelocity(target.id)!;
    const mapped = vecAdd(state.linearVelocityWorld,
      vecCross(state.angularVelocityWorld, vecSub(com, state.pose.position)));
    assert.ok(vecNorm(vecSub(mapped, expected)) < 1e-6);
  } finally { world.dispose(); }
});

test('Walking height enters the optical velocity and acceleration, with a configurable rigid control', () => {
  for (const gaitScale of [0, 1]) {
    const world = new PhysicsWorldManager({ carrierType: 'backpack', dynamics: { gaitScale } });
    try {
      world.stepFixedSubsteps(120, idle);
      let previous = world.getEgoGroundTruthState(0, world.getSimTime());
      let peak = 0;
      for (let i = 1; i <= 300; ++i) {
        world.stepFixedSubsteps(1, { ...idle, throttle: 1 });
        const state = world.getEgoGroundTruthState(i, world.getSimTime());
        const delta = state.pose.position.z - state.carrierPose!.position.z - physicsMount('backpack').z;
        peak = Math.max(peak, Math.abs(delta));
        const expected = state.velocityWorld.z - previous.velocityWorld.z;
        const acceleration = quatRotateVec(state.pose.quaternion, state.accelBody);
        assert.ok(Math.abs(acceleration.z * world.fixedDt - expected) < 1e-9);
        previous = state;
      }
      if (gaitScale === 0) assert.ok(peak < 1e-10);
      else assert.ok(peak > .018 && peak <= .019 + 1e-10);
    } finally { world.dispose(); }
  }
});

test('Rapier hexacopter pitches into forward flight and brakes to a hover', () => {
  const world = new PhysicsWorldManager({ carrierType: 'uav' });
  try {
    world.stepFixedSubsteps(240, idle);
    assert.ok(Math.abs(world.getEgoBodyPose().position.z - 12) < .01);
    world.stepFixedSubsteps(60, { ...idle, throttle: 1 });
    const axis = quatRotateVec(world.getEgoBodyPose().quaternion, { x: 0, y: 0, z: 1 });
    assert.ok(axis.x > .2 && axis.z > .7);
    assert.ok(world.getEgoLinearVelocityWorld().x > .5);
    world.stepFixedSubsteps(480, { ...idle, handbrake: true });
    assert.ok(vecNorm(world.getEgoLinearVelocityWorld()) < .05);
    assert.ok(Math.abs(world.getEgoBodyPose().position.z - 12) < .25);
  } finally { world.dispose(); }
});

test('Reduced tyre friction increases stopping distance under identical braking', () => {
  function stoppingDistance(tireMu: number) {
    const world = new PhysicsWorldManager({ carrierType: 'vehicle', dynamics: { tireMu } });
    try {
      world.stepFixedSubsteps(90, idle);
      world.setEgoInitialVelocity({ x: 12, y: 0, z: 0 });
      const x0 = world.getEgoBodyPose().position.x;
      world.stepFixedSubsteps(600, { ...idle, brake: 1 });
      assert.ok(world.getTelemetry().speedMps < .1);
      return world.getEgoBodyPose().position.x - x0;
    } finally { world.dispose(); }
  }
  const wet = stoppingDistance(.35), dry = stoppingDistance(.95);
  assert.ok(dry > 0 && wet > dry * 1.3, JSON.stringify({ wet, dry }));
});
