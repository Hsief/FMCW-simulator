import assert from 'node:assert/strict';
import test from 'node:test';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { createWallObject } from './scenes';
import type { SceneObject } from './types';

function traffic(id: string, kind: 'vehicle' | 'pedestrian', y: number, speed: number): SceneObject {
  const dimensions = kind === 'vehicle' ? { x: 4.55, y: 1.9, z: 1.5 } : { x: .65, y: .48, z: 1.75 };
  return {
    id, name: id, kind, isDynamic: true, position: { x: 0, y, z: 0 },
    rotationEuler: { x: 0, y: 0, z: 0 }, dimensions, massKg: kind === 'vehicle' ? 1550 : 75,
    color: '#fff', reflectivity: .8, motionPattern: 'constant_velocity',
    velocity: { x: speed, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: dimensions.z / 2 },
      size: { x: dimensions.x / 2, y: dimensions.y / 2, z: dimensions.z / 2 }, reflectivity: .8 }],
  };
}

test('slow traffic sustains real motion against road friction and remains blocked by solid obstacles', async () => {
  await initRapierPhysics();
  const physics = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  try {
    physics.spawnEgo({ x: -30, y: 0, z: .8 });
    const car = traffic('slow_car', 'vehicle', -3, 1.8);
    const pedestrian = traffic('walking_pedestrian', 'pedestrian', 3, .85);
    physics.addDynamicActor(car);
    physics.addDynamicActor(pedestrian);
    physics.addStaticObject(createWallObject('traffic_stop_wall', 'Solid wall',
      { x: 7, y: 0, z: 0 }, { x: 1, y: 20, z: 5 }, 0));
    physics.stepFixedSubsteps(240, createZeroDrivingInput());
    const moving = physics.getDynamicObjectStates();
    const actualCar = moving.find(actor => actor.id === car.id)!;
    const actualPedestrian = moving.find(actor => actor.id === pedestrian.id)!;
    assert.ok(actualCar.pose.position.x > 1, 'Low-speed car must travel on the contact plane.');
    assert.ok(actualPedestrian.pose.position.x > .3, 'A walking target must not stop from body-floor friction.');
    assert.ok(actualCar.linearVelocityWorld.x > .3);
    assert.ok(actualPedestrian.linearVelocityWorld.x > .15);
    const q = actualPedestrian.pose.quaternion;
    assert.ok(1 - 2 * (q.x * q.x + q.y * q.y) > Math.cos(25 * Math.PI / 180),
      'A walking target must remain upright under its bounded motor force.');
    assert.equal(car.velocity.x, 1.8, 'Keep the configured velocity separate from solved motion.');
    assert.equal(pedestrian.velocity.x, .85);

    // Bounded motor forces can push against a wall but cannot overwrite the
    // collision-solved pose/velocity to carry the target through it.
    physics.stepFixedSubsteps(2400, createZeroDrivingInput());
    for (const actor of physics.getDynamicObjectStates()) {
      const halfLength = actor.id === car.id ? car.dimensions.x / 2 : pedestrian.dimensions.x / 2;
      assert.ok(actor.pose.position.x + halfLength < 6.7, `${actor.id} must stay before the wall.`);
      assert.ok(actor.pose.position.z > -.15, `${actor.id} must remain supported by the ground.`);
    }
  } finally { physics.dispose(); }
});
