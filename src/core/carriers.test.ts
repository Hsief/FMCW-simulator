import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CARRIER_PRESETS, CARRIER_TYPES, physicsMount, spawnHeight, switchCarrier } from './carriers';
import { bindCarrier, chaseView } from './carrierMesh';
import { createDefaultEgoConfig, EgoTrajectoryController } from './scenes';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';

test('Six distinct GLBs follow the LiDAR optical centre and fit the chase camera', async () => {
  const types = CARRIER_TYPES.filter(key => key !== 'custom');
  assert.equal(new Set(types.map(key => CARRIER_PRESETS[key].model)).size, 6);
  await Promise.all(types.map(async type => {
    const p = CARRIER_PRESETS[type];
    const bytes = await readFile(new URL('../../public/assets/carriers/' + p.model + '.glb', import.meta.url));
    const data = Uint8Array.from(bytes).buffer;
    const { scene } = await new GLTFLoader().parseAsync(data, '');
    const lidar = scene.getObjectByName('LiDAR_L')!;
    const body = scene.getObjectByName('Body_B')!;
    const delta = lidar.getWorldPosition(new THREE.Vector3()).sub(body.getWorldPosition(new THREE.Vector3()));
    assert.ok(delta.distanceTo(new THREE.Vector3().copy(p.leverArm)) < 1e-6, type);
    const rig = bindCarrier(scene, type);
    // Project real GLB vertices. Keep at least 10% of the viewport clear
    // below the tires or feet, including the 2.5 m garage camera limit.
    rig.group.updateMatrixWorld(true);
    for (const site of ['garage_p02', 'freight_c03'] as const) {
      const z = type === 'uav' ? spawnHeight(type, site) + p.leverArm.z : p.defaultHeightM;
      const view = chaseView(type, site, z);
      const camera = new THREE.PerspectiveCamera(56, 1.6, .2, 2400);
      camera.up.set(0, 0, 1);
      camera.position.set(-view.distance, 0, view.eyeZ - z);
      camera.lookAt(view.ahead, 0, view.targetZ - z);
      camera.updateMatrixWorld();
      let minY = Infinity;
      const vertex = new THREE.Vector3();
      rig.group.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const positions = node.geometry.attributes.position;
        for (let i = 0; i < positions.count; ++i) {
          vertex.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld).project(camera);
          minY = Math.min(minY, vertex.y);
        }
      });
      assert.ok(Number.isFinite(minY) && minY >= -.8, type + ' in ' + site + ': ' + minY);
    }
    const cfg = switchCarrier(createDefaultEgoConfig('bistro_exterior'), type, 'bistro_exterior');
    const ctrl = new EgoTrajectoryController(cfg.customWaypoints, false, 'bistro_exterior', 0);
    for (let frame = 0; frame < 4; ++frame) {
      const state = ctrl.evaluateState(frame * .05, frame, cfg);
      rig.pose(state, 256, -256);
      const actual = lidar.getWorldPosition(new THREE.Vector3());
      const expected = new THREE.Vector3().copy(state.pose.position).add(new THREE.Vector3(-256, 256, 0));
      assert.ok(actual.distanceTo(expected) < 1e-9, type);
      assert.ok(Math.abs(actual.z - p.defaultHeightM) < 1e-9, type);
    }
    const movingPart = ({ vehicle: 'Wheel_FL', mobile_robot: 'Wheel_F_L', uav: 'Rotor_0',
      quadruped: 'Leg_F_L', handheld: '', backpack: '' })[type];
    if (movingPart) assert.notEqual(scene.getObjectByName(movingPart)!.quaternion.w, 1, type);
  }));
});

test('Switching carrier preserves edited paths, sensor errors and tunnel grade', () => {
  const car = createDefaultEgoConfig('tunnel');
  const rover = switchCarrier(car, 'mobile_robot', 'tunnel');
  assert.equal(rover.customWaypoints[3].z - rover.customWaypoints[0].z, 7.5 - 1.75);
  const edited = structuredClone(rover);
  edited.customWaypoints[2].z += .4;
  edited.mount.mountErrorDeg.z = .5;
  const handheld = switchCarrier(edited, 'handheld', 'tunnel');
  assert.deepEqual(handheld.customWaypoints, edited.customWaypoints);
  assert.equal(handheld.mount.mountErrorDeg.z, .5);
});

test('UAV paths, take-off heights and chase framing fit each modeled aisle', () => {
  for (const [scene, altitude, cap] of [
    ['garage_p02', 1.8, 2.5], ['warehouse_w01', 3, 5.5], ['freight_c03', 6, 9.28],
  ] as const) {
    const initial = createDefaultEgoConfig(scene);
    const cfg = switchCarrier(initial, 'uav', scene);
    const ctrl = new EgoTrajectoryController(cfg.customWaypoints, false, scene, 0);
    const state = ctrl.evaluateState(0, 0, cfg);
    assert.equal(state.carrierPose!.position.z, altitude);
    assert.equal(spawnHeight('uav', scene), altitude);
    const cam = chaseView('uav', scene, state.pose.position.z);
    assert.ok(cam.eyeZ <= cap, scene);
    const car = switchCarrier(cfg, 'vehicle', scene);
    assert.deepEqual(car.customWaypoints, initial.customWaypoints);
  }
});

test('Rapier compact profiles settle, accelerate, steer and brake with a consistent optical height', async () => {
  await initRapierPhysics();
  const phys = new PhysicsWorldManager({ terrainPreset: 'garage_p02' });
  const idle = createZeroDrivingInput();
  try {
    for (const type of ['mobile_robot', 'handheld', 'quadruped', 'backpack', 'custom'] as const) {
      const profile = CARRIER_PRESETS[type];
      phys.setCarrierType(type);
      phys.spawnEgo({ x: 0, y: 0, z: spawnHeight(type, 'garage_p02') });
      phys.stepFixedSubsteps(90, idle);
      const truth = phys.getEgoGroundTruthState(0, 0);
      assert.ok(Math.abs(truth.pose.position.z - profile.defaultHeightM) < .01, type);
      assert.ok(Math.abs(truth.pose.position.x - physicsMount(type).x) < .002, type);
      phys.stepFixedSubsteps(240, { ...idle, throttle: 1 });
      const before = phys.getEgoLinearVelocityWorld().x;
      assert.ok(before > .85 * profile.defaultSpeed && before <= profile.defaultSpeed, type + ': ' + before);
      phys.stepFixedSubsteps(120, { ...idle, steer: 1 });
      assert.ok(phys.getEgoAngularVelocityWorld().z > .4, type);
      phys.stepFixedSubsteps(120, { ...idle, handbrake: true });
      assert.ok(phys.getTelemetry().speedMps < .02, type);
    }
  } finally {
    phys.dispose();
  }
});
