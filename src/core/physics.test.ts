/**
 * Mandatory 10-Scenario Real Rapier3D Rigid-Body Physics & three-mesh-bvh FMCW LiDAR Acceptance Suite.
 *
 * ZERO mocked physics, ZERO teleported poses:
 * Every test runs real `@dimforge/rapier3d-compat` WASM fixed-timestep rigid-body dynamics with CCD,
 * real synchronized `three-mesh-bvh` triangle raycasting, and real FMCW Doppler + IMU equations,
 * logging quantitative max penetration depth, collision impulses, velocity deltas, and tolerances.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededRandom } from './math';
import {
  buildHollowTunnelTriMesh,
  buildOverpassBridgeTriMesh,
} from './pbrAssets';
import {
  createZeroDrivingInput,
  initRapierPhysics,
  PhysicsWorldManager,
} from './physics';
import {
  createDefaultEgoConfig,
  createDefaultImuConfig,
  createDefaultLidarConfig,
  createVehicleObject,
  createWallObject,
} from './scenes';
import { ImuSimulator, simulateFmcwScan } from './sensor';
import type { SceneObject } from './types';
import { WORLD_PRESET_META, WorldChunkManager } from './world';

test.before(async () => {
  await initRapierPhysics();
});

test('Physics Test 1: Vehicle frontal crash into solid wall (no pass-through, bounded penetration)', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const wall = createWallObject('wall_front', 'Test Concrete Wall', { x: 20, y: 0, z: 0 }, { x: 1.2, y: 14, z: 5 }, 0);
  phys.addStaticObject(wall);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 14, y: 0, z: 0 });

  const drive = { ...createZeroDrivingInput(), throttle: 1.0 };
  phys.stepFixedSubsteps(240, drive); // 2.0 seconds at 120Hz

  const pose = phys.getEgoBodyPose();
  const vel = phys.getEgoLinearVelocityWorld();
  const tel = phys.getTelemetry();

  const wallFrontFaceX = 20 - 0.6; // 19.4 m
  const egoFrontBumperX = pose.position.x + 2.2;
  console.log(
    `[Test 1] Frontal wall crash: egoX=${pose.position.x.toFixed(3)}m (bumper=${egoFrontBumperX.toFixed(3)}m vs wall=${wallFrontFaceX.toFixed(3)}m), vx=${vel.x.toFixed(2)}m/s, collisions=${tel.collisionCount}, maxPen=${tel.maxPenetrationM.toFixed(4)}m`
  );

  assert.ok(tel.collisionCount > 0, 'Expected real Rapier collision event against wall');
  assert.ok(egoFrontBumperX <= wallFrontFaceX + 0.18, `Vehicle passed into wall: bumper=${egoFrontBumperX}`);
  assert.ok(pose.position.x < wallFrontFaceX, `Vehicle center crossed wall: x=${pose.position.x}`);
  assert.ok(vel.x < 2.0, `Expected forward speed to collapse on impact, got vx=${vel.x}`);
  assert.ok(tel.maxPenetrationM < 0.18, `Penetration too deep: ${tel.maxPenetrationM}m`);
  phys.dispose();
});

test('Physics Test 2: High-speed (30 m/s) crash into thin 0.25m wall (CCD anti-tunneling)', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const thinWall = createWallObject('thin_wall', 'Thin 0.25m Barrier', { x: 18, y: 0, z: 0 }, { x: 0.25, y: 16, z: 4.5 }, 0);
  phys.addStaticObject(thinWall);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 30, y: 0, z: 0 });

  const drive = { ...createZeroDrivingInput(), throttle: 1.0 };
  let maxX = -Infinity;
  for (let i = 0; i < 180; i++) {
    phys.stepFixedSubsteps(1, drive);
    const x = phys.getEgoBodyPose().position.x;
    if (x > maxX) maxX = x;
  }

  const vel = phys.getEgoLinearVelocityWorld();
  const tel = phys.getTelemetry();
  console.log(
    `[Test 2] High-speed 30m/s thin-wall CCD: maxX=${maxX.toFixed(3)}m (wall at 18.0m), finalVx=${vel.x.toFixed(2)}m/s, collisions=${tel.collisionCount}, maxPen=${tel.maxPenetrationM.toFixed(4)}m`
  );

  assert.ok(tel.collisionCount > 0, 'CCD must register impact on 0.25m thin wall');
  assert.ok(maxX < 17.85, `Vehicle tunneled through thin wall! maxX=${maxX}`);
  assert.ok(vel.x < 4.0, `Expected velocity drop after high-speed crash, got vx=${vel.x}`);
  phys.dispose();
});

test('Physics Test 3: Vehicle side scrape along guardrail (deflection without crossing rail)', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const rail = createWallObject('guardrail_r', 'Highway Guardrail', { x: 30, y: -2.4, z: 0 }, { x: 80, y: 0.4, z: 1.2 }, 0);
  rail.kind = 'barrier';
  phys.addStaticObject(rail);
  phys.spawnEgo({ x: 0, y: -0.6, z: 0.72 }, -0.1, { x: 12, y: -1.2, z: 0 });

  // Hold slight right steer (-0.25) and throttle to scrape along the right guardrail
  const scrapeInput = { ...createZeroDrivingInput(), throttle: 0.75, steer: -0.22 };
  let minY = Infinity;
  for (let i = 0; i < 240; i++) {
    phys.stepFixedSubsteps(1, scrapeInput);
    const y = phys.getEgoBodyPose().position.y;
    if (y < minY) minY = y;
  }

  const pose = phys.getEgoBodyPose();
  const tel = phys.getTelemetry();
  console.log(
    `[Test 3] Guardrail side scrape: egoX=${pose.position.x.toFixed(2)}m, minY=${minY.toFixed(3)}m (rail at -2.4m), collisions=${tel.collisionCount}, maxPen=${tel.maxPenetrationM.toFixed(4)}m`
  );

  assert.ok(tel.collisionCount > 0, 'Expected guardrail contact events');
  assert.ok(minY > -2.35, `Vehicle crossed through guardrail! minY=${minY}`);
  assert.ok(pose.position.x > 10.0, `Vehicle should scrape forward along rail rather than freezing instantly, x=${pose.position.x}`);
  phys.dispose();
});

test('Physics Test 4: Two dynamic vehicles colliding (momentum exchange, no ghosting)', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const targetCar = createVehicleObject(
    'dyn_car_2',
    'Dynamic Target Sedan',
    { x: 16, y: 0, z: 0 },
    Math.PI,
    { x: -8.0, y: 0, z: 0 },
    'constant_velocity',
    200,
    '#E11D48',
    { x: 0, y: 0, z: 0 },
    'sedan'
  );
  phys.addDynamicActor(targetCar);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 14, y: 0, z: 0 });

  const coast = createZeroDrivingInput();
  let crossedThrough = false;
  for (let i = 0; i < 180; i++) {
    phys.stepFixedSubsteps(1, coast);
    const egoP = phys.getEgoBodyPose().position;
    const otherP = phys.getDynamicActorPosition('dyn_car_2')!;
    if (egoP.x > otherP.x + 0.5) crossedThrough = true;
  }

  const egoVel = phys.getEgoLinearVelocityWorld();
  const otherVel = phys.getDynamicActorVelocity('dyn_car_2')!;
  const tel = phys.getTelemetry();
  console.log(
    `[Test 4] Dynamic vehicle-vehicle crash: egoVx=${egoVel.x.toFixed(2)}m/s (was +14), car2Vx=${otherVel.x.toFixed(2)}m/s (was -8), collisions=${tel.collisionCount}, crossed=${crossedThrough}`
  );

  assert.ok(!crossedThrough, 'Vehicles must NEVER pass through each other');
  assert.ok(tel.collisionCount > 0, 'Expected dynamic collision event');
  assert.ok(14 - egoVel.x > 5.0, `Ego should lose substantial forward velocity on head-on crash, vx=${egoVel.x}`);
  assert.ok(otherVel.x - -8.0 > 4.0, `Target dynamic vehicle must receive real momentum impulse, vx=${otherVel.x}`);
  phys.dispose();
});

test('Physics Test 5: Vehicle drives UP ramp and across elevated overpass bridge deck', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const bridgeMesh = buildOverpassBridgeTriMesh(5.4, 24, 28, 12);
  const bridgeObj: SceneObject = {
    id: 'test_bridge',
    name: 'Drivable Overpass Bridge',
    kind: 'wall',
    isDynamic: false,
    assetPreset: 'overpass_bridge',
    triMeshData: bridgeMesh,
    position: { x: 52, y: 0, z: 0 }, // Ramp A starts at x = 52 - 40 = 12m, deck at x = 40..64m (z = 5.4m)
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: 80, y: 12, z: 6.5 },
    color: '#6D7682',
    reflectivity: 0.76,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [],
  };
  phys.addStaticObject(bridgeObj);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 11, y: 0, z: 0 });

  const drive = { ...createZeroDrivingInput(), throttle: 0.85 };
  let maxZ = 0;
  let reachedDeck = false;
  for (let i = 0; i < 840; i++) {
    phys.stepFixedSubsteps(1, drive);
    const p = phys.getEgoBodyPose().position;
    if (p.z > maxZ) maxZ = p.z;
    if (p.x > 44 && p.x < 62 && p.z > 5.3) reachedDeck = true;
  }

  const finalP = phys.getEgoBodyPose().position;
  console.log(
    `[Test 5] Overpass ramp climb: maxZ=${maxZ.toFixed(3)}m (deck=5.4m + CoM~0.62m), reachedDeck=${reachedDeck}, finalPos=(${finalP.x.toFixed(1)}, ${finalP.y.toFixed(1)}, ${finalP.z.toFixed(2)})`
  );

  assert.ok(maxZ > 5.4, `Vehicle failed to climb onto 5.4m overpass bridge deck! maxZ=${maxZ}`);
  assert.ok(reachedDeck, 'Vehicle did not reach elevated bridge deck span cleanly');
  assert.ok(finalP.x > 64, `Vehicle did not cross across the bridge to descent side, x=${finalP.x}`);
  phys.dispose();
});

test('Physics Test 6: Vehicle drives UNDER overpass bridge and THROUGH hollow tunnel without false collision', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });

  // 1) Overpass bridge rotated 90° so road runs cleanly underneath its 5.4m deck!
  const bridgeObj: SceneObject = {
    id: 'overpass_under',
    name: 'Bridge Spanning Cross Road',
    kind: 'wall',
    isDynamic: false,
    assetPreset: 'overpass_bridge',
    triMeshData: buildOverpassBridgeTriMesh(5.4, 24, 28, 12),
    position: { x: 24, y: 0, z: 0 },
    rotationEuler: { x: 0, y: 0, z: Math.PI / 2 },
    dimensions: { x: 80, y: 12, z: 6.5 },
    color: '#6D7682',
    reflectivity: 0.76,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [],
  };

  // 2) Hollow tunnel segment along X axis from x = 44 to x = 92 (clear opening width 12.4m, height 5.4m)
  const tunnelObj: SceneObject = {
    id: 'hollow_tunnel_test',
    name: 'Hollow Ribbed Tunnel',
    kind: 'wall',
    isDynamic: false,
    assetPreset: 'hollow_tunnel',
    triMeshData: buildHollowTunnelTriMesh(48, 6.2, 5.4),
    position: { x: 68, y: 0, z: 0 },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: 48, y: 14, z: 6.2 },
    color: '#525D6B',
    reflectivity: 0.7,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [],
  };

  phys.addStaticObject(bridgeObj);
  phys.addStaticObject(tunnelObj);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 14, y: 0, z: 0 });

  const drive = { ...createZeroDrivingInput(), throttle: 0.75 };
  let insideTunnelHitCount = 0;
  for (let i = 0; i < 840; i++) {
    phys.stepFixedSubsteps(1, drive);
    const p = phys.getEgoBodyPose().position;
    if (insideTunnelHitCount === 0 && p.x > 55 && p.x < 85) {
      // Verify three-mesh-bvh LiDAR scans interior walls/ceiling while inside the hollow tunnel!
      const scanRes = simulateFmcwScan({
        frameIndex: 1,
        frameTimestamp: phys.getSimTime(),
        egoTruthAtStart: phys.getEgoGroundTruthState(1, phys.getSimTime()),
        egoConfig: createDefaultEgoConfig('large_city'),
        sceneObjects: [bridgeObj, tunnelObj],
        lidarConfig: { ...createDefaultLidarConfig(), rings: 8, azimuthSamples: 72 },
        rng: new SeededRandom(77),
        usePhysicsEgoKinematics: true,
      });
      insideTunnelHitCount = scanRes.truth.filter((tr) => tr.objectId === 'hollow_tunnel_test').length;
    }
  }

  const finalP = phys.getEgoBodyPose().position;
  const tel = phys.getTelemetry();
  console.log(
    `[Test 6] Under bridge + through hollow tunnel: finalX=${finalP.x.toFixed(2)}m, collisions=${tel.collisionCount}, tunnelMeshBvhHits=${insideTunnelHitCount}`
  );

  assert.ok(finalP.x > 96, `Vehicle failed to pass under bridge & through hollow tunnel! finalX=${finalP.x}`);
  assert.equal(tel.collisionCount, 0, `Unexpected false collision under bridge or inside hollow tunnel: ${tel.collisionCount}`);
  assert.ok(insideTunnelHitCount > 80, `Expected three-mesh-bvh LiDAR returns on hollow tunnel interior, got ${insideTunnelHitCount}`);
  phys.dispose();
});

test('Physics Test 7: UAV colliding with building (stop mode & crash_fall mode)', () => {
  // Mode A: stop
  const physStop = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'uav', uavCollisionMode: 'stop' });
  const bld = createWallObject('uav_bld', 'Office Building', { x: 14, y: 0, z: 0 }, { x: 10, y: 14, z: 24 }, 0);
  physStop.addStaticObject(bld);
  physStop.spawnEgo({ x: 0, y: 0, z: 10 }, 0, { x: 9, y: 0, z: 0 });
  physStop.stepFixedSubsteps(240, { ...createZeroDrivingInput(), throttle: 1.0 });

  const pStop = physStop.getEgoBodyPose().position;
  const telStop = physStop.getTelemetry();
  const bldFrontX = 14 - 5; // 9.0m

  // Mode B: crash_fall (heavy collision cuts rotors so gravity drops UAV!)
  const physCrash = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'uav', uavCollisionMode: 'crash_fall' });
  physCrash.addStaticObject(bld);
  physCrash.spawnEgo({ x: 0, y: 0, z: 10 }, 0, { x: 10, y: 0, z: 0 });
  physCrash.stepFixedSubsteps(360, { ...createZeroDrivingInput(), throttle: 1.0 });

  const pCrash = physCrash.getEgoBodyPose().position;
  const telCrash = physCrash.getTelemetry();

  console.log(
    `[Test 7] UAV building crash: stopMode x=${pStop.x.toFixed(2)}m (wall=${bldFrontX}m), col=${telStop.collisionCount} | crashFall crashed=${telCrash.uavCrashed}, z=${pCrash.z.toFixed(2)}m (was 10m)`
  );

  assert.ok(telStop.collisionCount > 0, 'UAV must register building collision');
  assert.ok(pStop.x < bldFrontX, `UAV penetrated inside building! x=${pStop.x}`);
  assert.ok(telCrash.uavCrashed, 'UAV in crash_fall mode must cut rotors upon heavy impact');
  assert.ok(pCrash.z < 5.0, `Crashed UAV should fall under gravity, z=${pCrash.z}`);
  physStop.dispose();
  physCrash.dispose();
});

test('Physics Test 8: UAV descends cleanly onto ground plane without passing through floor', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'uav', uavCollisionMode: 'stop' });
  phys.spawnEgo({ x: 0, y: 0, z: 4.5 }, 0, { x: 0, y: 0, z: -2.0 });

  const descend = { ...createZeroDrivingInput(), descend: 1.0 };
  phys.stepFixedSubsteps(360, descend); // 3.0s descent onto z=0 ground

  const pos = phys.getEgoBodyPose().position;
  const vel = phys.getEgoLinearVelocityWorld();
  const tel = phys.getTelemetry();
  console.log(
    `[Test 8] UAV ground touchdown: z=${pos.z.toFixed(3)}m, vz=${vel.z.toFixed(3)}m/s, grounded=${tel.grounded}, maxPen=${tel.maxPenetrationM.toFixed(4)}m`
  );

  assert.ok(pos.z >= 0.12 && pos.z <= 0.45, `UAV should rest cleanly on ground plane (halfH=0.22m), got z=${pos.z}`);
  assert.ok(Math.abs(vel.z) < 0.35, `UAV vertical velocity should settle near 0 on ground, got vz=${vel.z}`);
  assert.ok(tel.grounded, 'UAV should report grounded === true after landing');
  phys.dispose();
});

test('Physics Test 9: High-speed vehicle crossing chunk boundary into preloaded static obstacle', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const chunkMgr = new WorldChunkManager('large_city', 2026, WORLD_PRESET_META.large_city.defaultDims);
  // Place a static roadblock just across the 120m chunk boundary (x = 128m, y = 0)
  const boundaryBarrier = createWallObject('chunk_boundary_wall', 'Chunk-1 Roadblock', { x: 128, y: 0, z: 0 }, { x: 1.0, y: 14, z: 3.5 }, 0);
  boundaryBarrier.chunkKey = 'large_city_2026_1_0';

  // Start in chunk (0,0) at x = 92m moving at 26 m/s toward chunk (1,0)
  phys.spawnEgo({ x: 92, y: 0, z: 0.72 }, 0, { x: 26, y: 0, z: 0 });
  const drive = { ...createZeroDrivingInput(), throttle: 1.0 };

  let maxX = -Infinity;
  for (let frame = 0; frame < 30; frame++) {
    // Stream chunks dynamically with velocity lookahead every 10Hz frame
    phys.syncStaticWorld(chunkMgr, [boundaryBarrier], 90, 1.5);
    phys.stepFixedSubsteps(12, drive); // 0.1s
    const x = phys.getEgoBodyPose().position.x;
    if (x > maxX) maxX = x;
  }

  const tel = phys.getTelemetry();
  console.log(
    `[Test 9] High-speed chunk boundary crossing: maxX=${maxX.toFixed(2)}m (barrier at 128m), loadedChunks=${tel.loadedChunks}, collisions=${tel.collisionCount}`
  );

  assert.ok(tel.loadedChunks >= 2, `Expected lookahead chunk streaming to load multiple chunks, got ${tel.loadedChunks}`);
  assert.ok(tel.collisionCount > 0, 'Expected collision against next-chunk barrier');
  assert.ok(maxX < 127.6, `Vehicle crossed chunk boundary through unloaded barrier! maxX=${maxX}`);
  phys.dispose();
});

test('Physics Test 10: FMCW Doppler, IMU accel spike & ground truth consistency during collision + MeshBVH vehicle scan', () => {
  const phys = new PhysicsWorldManager({ fixedDt: 1 / 120, carrierType: 'vehicle' });
  const wall = createWallObject('consistency_wall', 'Impact Test Wall', { x: 12, y: 0, z: 0 }, { x: 1.5, y: 16, z: 5 }, 0);
  const parkedSuv = createVehicleObject(
    'parked_suv_bvh',
    'Parked SUV for MeshBVH Scan',
    { x: 6, y: 4.5, z: 0 },
    0,
    { x: 0, y: 0, z: 0 },
    'static',
    0,
    '#2563EB',
    { x: 0, y: 0, z: 0 },
    'suv'
  );
  phys.addStaticObject(wall);
  phys.addStaticObject(parkedSuv);
  phys.spawnEgo({ x: 0, y: 0, z: 0.72 }, 0, { x: 14, y: 0, z: 0 });

  const lidarCfg = {
    ...createDefaultLidarConfig(),
    rings: 12,
    azimuthSamples: 90,
    rangeNoiseStd: 0,
    rangeNoisePerMeter: 0,
    dopplerNoiseStd: 0,
    dopplerBiasMps: 0,
    angleNoiseDeg: 0,
    outlierRate: 0,
    dropoutRate: 0,
    enableMotionDistortion: false,
  };
  const imuSim = new ImuSimulator({
    ...createDefaultImuConfig(),
    accelNoiseStd: 0,
    gyroNoiseStd: 0,
    accelBiasInit: { x: 0, y: 0, z: 0 },
    gyroBiasInit: { x: 0, y: 0, z: 0 },
    accelBiasWalkStd: 0,
    gyroBiasWalkStd: 0,
    accelScaleErrorPpm: 0,
    gyroScaleErrorPpm: 0,
  });
  const egoCfg = createDefaultEgoConfig('large_city');
  const rng = new SeededRandom(42);
  const drive = { ...createZeroDrivingInput(), throttle: 1.0 };

  // Pre-collision scan (at ~14 m/s heading straight toward static wall)
  const truthPre = phys.getEgoGroundTruthState(0, 0);
  const scanPre = simulateFmcwScan({
    frameIndex: 0,
    frameTimestamp: 0,
    egoTruthAtStart: truthPre,
    egoConfig: egoCfg,
    sceneObjects: [wall, parkedSuv],
    lidarConfig: lidarCfg,
    rng,
    usePhysicsEgoKinematics: true,
  });

  // Find forward-looking points hitting the static wall ahead (y near 0, x > 0)
  const wallPrePts = scanPre.scan.filter((p, idx) => scanPre.truth[idx].objectId === 'consistency_wall' && Math.abs(p.y) < 1.2 && Math.abs(p.z) < 0.8);
  assert.ok(wallPrePts.length > 0, 'Expected forward LiDAR rays to hit static wall before crash');
  const preWallDoppler = wallPrePts[0].doppler;

  // Verify three-mesh-bvh returns multiple distinct height hits on multi-part SUV geometry
  const suvHits = scanPre.scan.filter((_, idx) => scanPre.truth[idx].objectId === 'parked_suv_bvh');
  assert.ok(suvHits.length > 5, `Expected multi-triangle MeshBVH returns on parked SUV, got ${suvHits.length}`);

  // Step through impact (1.2s total) and track peak negative IMU longitudinal deceleration
  let minImuAx = Infinity;
  for (let stepIdx = 0; stepIdx < 12; stepIdx++) {
    phys.beginFrameWindow();
    phys.stepFixedSubsteps(12, drive); // 0.1s window
    const truthWin = phys.getEgoGroundTruthState(stepIdx + 1, phys.getSimTime(), true);
    const imuSamples = imuSim.generateSamplesFromPhysicsState(phys.getSimTime() - 0.1, phys.getSimTime(), truthWin, rng);
    for (const s of imuSamples) {
      if (s.accel.x < minImuAx) minImuAx = s.accel.x;
    }
  }

  // Post-collision scan: Doppler on static wall ahead MUST reflect Rapier's post-impact velocity (~0 m/s), NOT +14 m/s throttle!
  const truthPost = phys.getEgoGroundTruthState(13, phys.getSimTime());
  const scanPost = simulateFmcwScan({
    frameIndex: 13,
    frameTimestamp: phys.getSimTime(),
    egoTruthAtStart: truthPost,
    egoConfig: egoCfg,
    sceneObjects: [wall, parkedSuv],
    lidarConfig: lidarCfg,
    rng,
    usePhysicsEgoKinematics: true,
  });
  const wallPostPts = scanPost.scan.filter((p, idx) => scanPost.truth[idx].objectId === 'consistency_wall' && Math.abs(p.y) < 1.2 && Math.abs(p.z) < 0.8);
  assert.ok(wallPostPts.length > 0, 'Expected forward LiDAR rays to hit static wall after crash');
  const postWallDoppler = wallPostPts[0].doppler;
  const expectedPostDoppler = -truthPost.velocityBody.x; // radial approaching_negative for forward beam

  console.log(
    `[Test 10] Sensor consistency: preDoppler=${preWallDoppler.toFixed(2)}m/s (vPre=${truthPre.velocityBody.x.toFixed(2)}), peakImuAx=${minImuAx.toFixed(1)}m/s², postDoppler=${postWallDoppler.toFixed(2)}m/s (expected=${expectedPostDoppler.toFixed(2)}), suvMeshBvhHits=${suvHits.length}`
  );

  assert.ok(Math.abs(preWallDoppler - -truthPre.velocityBody.x) < 0.4, `Pre-crash Doppler mismatch: ${preWallDoppler} vs ${-truthPre.velocityBody.x}`);
  assert.ok(minImuAx < -15.0, `Expected strong negative IMU longitudinal deceleration spike on wall crash, got ${minImuAx} m/s²`);
  assert.ok(
    Math.abs(postWallDoppler - expectedPostDoppler) < 0.45,
    `Post-crash Doppler must match Rapier solved velocity (${expectedPostDoppler.toFixed(2)}), got ${postWallDoppler.toFixed(2)}`
  );
  assert.ok(Math.abs(postWallDoppler) < 3.0, `Post-crash wall Doppler must drop near zero, got ${postWallDoppler}`);
  phys.dispose();
});

test('Static triangle mesh separates road support from walls, ceilings and hard landings', () => {
  // One imported collider can contain both traversable surfaces and obstacles.
  const street: SceneObject = {
    ...createWallObject('street', 'Street mesh', { x: 0, y: 0, z: 0 }, { x: 60, y: 20, z: 8 }, 0),
    kind: 'custom_mesh', colliders: [],
    triMeshData: {
      vertices: new Float32Array([
        -20, -10, 0, 40, -10, 0, 40, 10, 0, -20, 10, 0,
        12, -10, 0, 12, 10, 0, 12, 10, 5, 12, -10, 5,
        -20, -10, 5, 40, -10, 5, 40, 10, 5, -20, 10, 5,
      ]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 7, 6, 4, 6, 5, 8, 10, 9, 8, 11, 10]),
      reflectivity: 0.68,
    },
  };
  const phys = new PhysicsWorldManager({ enableGroundPlane: false, terrainPreset: 'bistro_exterior' });
  try {
    phys.spawnEgo({ x: 0, y: 0, z: 0.86 });
    phys.addStaticObject(street);
    const idle = createZeroDrivingInput();
    phys.stepFixedSubsteps(180, idle);
    assert.ok(phys.getTelemetry().grounded);
    assert.equal(phys.getTelemetry().collisionCount, 0);
    assert.deepEqual(phys.getTelemetry().contactPoints, []);

    phys.stepFixedSubsteps(360, { ...idle, throttle: 1 });
    assert.ok(phys.getTelemetry().recentCollisions.some((c) => c.bodyB === street.id && Math.abs(c.normal.x) > 0.9));

    phys.clearCollisionCounters();
    phys.spawnEgo({ x: 0, y: 0, z: 3 }, 0, { x: 0, y: 0, z: -7 });
    phys.stepFixedSubsteps(100, idle);
    assert.ok(phys.getTelemetry().recentCollisions.some((c) => c.normal.z < -0.9 && c.penetrationDepth > 0));
    assert.ok(Math.abs(phys.getEgoLinearVelocityWorld().z) < 0.5);

    phys.clearCollisionCounters();
    phys.spawnEgo({ x: 0, y: 0, z: 4.3 }, 0, { x: 0, y: 0, z: 6 });
    phys.stepFixedSubsteps(25, idle);
    assert.ok(phys.getTelemetry().recentCollisions.some((c) => c.normal.z > 0.9));
  } finally {
    phys.dispose();
  }
});
