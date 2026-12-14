import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { sampleTrack, validTrack } from './timedTrack';
import { saveScene, sceneNames, readScene, deleteScene, trackedActor } from './sceneLibrary';
import { parseProjectSnapshotJson, exportProjectSnapshotJson, type ProjectSnapshotFile } from './export';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig, evaluateObjectStateAtTime } from './scenes';
import { WORLD_PRESET_META } from './world';
import { simulateFmcwScan } from './sensor';
import { SeededRandom } from './math';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';

const track = [{t:0,x:10,y:0,z:0,yaw:170},{t:2,x:14,y:2,z:1,yaw:-170},{t:6,x:14,y:2,z:1,yaw:-170}];
const car = () => trackedActor('unique_car', 'vehicle','Car A', structuredClone(track));
const project = (): ProjectSnapshotFile => ({
  schemaVersion:'2.1', sceneName:'Test A', scenePreset:'large_city', experimentMode:'synthetic_sim',
  savedAt:new Date().toISOString(), seed:917, customSceneObjects:[car()],
  worldDims:WORLD_PRESET_META.large_city.defaultDims, egoConfig:createDefaultEgoConfig('large_city'),
  imuConfig:createDefaultImuConfig(), lidarConfig:createDefaultLidarConfig(), algorithmId:'doppler_ego',
  slamParams:{} as ProjectSnapshotFile['slamParams'],
});

test('timed tracks interpolate yaw across ±180, stop at keys and reject malformed times',()=>{
  const sample = sampleTrack(track,1);
  assert.deepEqual(sample.pose.position,{x:12,y:1,z:.5});
  assert.deepEqual(sample.linearVelocityWorld,{x:2,y:1,z:.5});
  assert.ok(Math.abs(sample.pose.quaternion.w)<1e-12);
  assert.ok(Math.abs(sample.angularVelocityWorld.z-Math.PI/18)<1e-12);
  assert.equal(sampleTrack(track,2).linearVelocityWorld.x,0);
  assert.equal(sampleTrack(track,9).pose.position.x,14);
  assert.ok(!validTrack([track[0],track[0]]));
  assert.ok(!validTrack([{...track[0],x:NaN},track[1]]));
  assert.throws(()=>parseProjectSnapshotJson(exportProjectSnapshotJson(project()).replace('"t": 2','"t": 0')));
});

test('named IndexedDB scenes survive a fresh connection; duplicate name never silently overwrites', async()=>{
  Object.defineProperty(globalThis,'indexedDB',{value:new IDBFactory(),configurable:true});
  const snapshot=project();
  await saveScene(snapshot);
  snapshot.customSceneObjects[0].name = 'Changed';
  await assert.rejects(saveScene(snapshot));
  assert.deepEqual(await sceneNames(),['Test A']);
  const original = (await readScene('Test A'))!;
  assert.equal(original.customSceneObjects[0].name,'Car A');
  assert.deepEqual(parseProjectSnapshotJson(exportProjectSnapshotJson(original)).customSceneObjects[0].timedTrack,track);
  await saveScene(snapshot,true);
  assert.equal((await readScene('Test A'))!.customSceneObjects[0].name,'Changed');
  await deleteScene('Test A');
  assert.deepEqual(await sceneNames(),[]);
});

test('kinematic actor follows its custom trajectory at physics ticks', async()=>{
  await initRapierPhysics();
  const sim=new PhysicsWorldManager({enableGroundPlane:true,terrainPreset:'large_city'});
  try {
    sim.spawnEgo({x:0,y:0,z:.86}); sim.syncDynamicActors([car()]);
    sim.stepFixedSubsteps(120,createZeroDrivingInput());
    const [a]=sim.getDynamicObjectStates();
    assert.equal(a.id,'unique_car');
    assert.ok(Math.abs(a.pose.position.x-12)<1e-4 && Math.abs(a.pose.position.y-1)<1e-4);
    assert.ok(Math.abs(a.linearVelocityWorld.x-2)<1e-6);
    assert.ok(Math.abs(a.angularVelocityWorld.z-Math.PI/18)<1e-6);
  } finally {sim.dispose();}
});

test('a within-scan change in velocity produces identical timed labels with and without a physics state',()=>{
  const zero={x:0,y:0,z:0};
  const vehicle=trackedActor('test-1','vehicle','A',[
    {x:9,y:0,z:0,t:0,yaw:0},{x:9.05,y:0,z:0,t:.025,yaw:0},{x:8,y:0,z:0,t:.55,yaw:0}]);
  const scan=(physics:boolean)=>simulateFmcwScan({
    frameIndex:0,frameTimestamp:0,sceneObjects:[vehicle],terrainPreset:'urbanTraffic',disableFlatGround:true,
    lidarConfig:{...createDefaultLidarConfig(),rings:5,azimuthSamples:720,scanRateHz:10,
      verticalFovMinDeg:-5,verticalFovMaxDeg:5,enableMotionDistortion:true,dropoutRate:0,outlierRate:0},
    rng:new SeededRandom(12),egoConfig:createDefaultEgoConfig('large_city'),
    physicsDynamicStates:physics?[evaluateObjectStateAtTime(vehicle,0)]:undefined,
    egoTruthAtStart:{frameIndex:0,timestamp:0,pose:{position:{x:0,y:0,z:.86},quaternion:{x:0,y:0,z:0,w:1}},
      velocityWorld:zero,velocityBody:zero,angularVelocityBody:zero,accelBody:zero,trueImuAccelBias:zero,trueImuGyroBias:zero}
  });
  const result=scan(true);
  assert.deepEqual(result.truth,scan(false).truth);
  assert.ok(result.truth.some(t=>t.objectId==='test-1' && t.isDynamic));
  assert.ok(result.truth.some(t=>t.trueDoppler < -1));
});
