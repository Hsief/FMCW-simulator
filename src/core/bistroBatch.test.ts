import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBatchSpecsFromTemplate, generateLockedObservationSequence, runLockedBatchSuite } from './experimentRunner';
import { createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig, createDefaultSlamParams } from './scenes';
import type { SceneObject, ScenePresetId } from './types';

function batch(scene: ScenePresetId) {
  return buildBatchSpecsFromTemplate({
    templateId: 'multi_algo_compare', currentScene: scene, seed: 327, frames: 2,
    selectedAlgorithms: ['p2p_icp', 'doppler_ego'],
    lidarConfig: { ...createDefaultLidarConfig(), rings: 4, azimuthSamples: 32, dropoutRate: 0, outlierRate: 0,
      rangeNoiseStd: 0, rangeNoisePerMeter: 0, angleNoiseDeg: 0, dopplerNoiseStd: 0 },
    imuConfig: createDefaultImuConfig(), egoConfig: createDefaultEgoConfig(scene), slamParams: createDefaultSlamParams(),
  });
}

/** Analytic test wall, not the production Bistro asset. Includes no floor, so all returns must hit the wall. */
function wall(): SceneObject {
  return {
    id: 'batch_mesh_fixture', name: 'test wall', kind: 'custom_mesh', isDynamic: false,
    position: { x: 0, y: 0, z: 0 }, rotationEuler: { x: 0, y: 0, z: 0 }, dimensions: { x: .01, y: 64, z: 30 },
    velocity: { x: 0, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 },
    motionPattern: 'static', color: '#fff', reflectivity: .7, colliders: [],
    triMeshData: {
      vertices: new Float32Array([8, -32, -15, 8, 32, -15, 8, 32, 15, 8, -32, 15]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]), reflectivity: .7,
    },
  };
}

test('Bistro batch rejects absent scene geometry rather than measuring an empty procedural world', () => {
  const spec = batch('bistro_exterior')[0];
  assert.throws(() => generateLockedObservationSequence(spec), /Bistro.*triangle mesh/);
  assert.throws(() => generateLockedObservationSequence(spec, { ...wall(), triMeshData: undefined }), /Bistro.*triangle mesh/);
});

test('Bistro batch uses the cloned measurement mesh, does not inject a ground plane, and locks algorithm inputs', () => {
  const specs = batch('bistro_exterior');
  const original = wall();
  const cloned = structuredClone(original);
  const observations = generateLockedObservationSequence(specs[0], cloned);
  for (const frame of observations.frames) {
    assert.ok(frame.scan.length > 0);
    assert.ok(frame.scanTruth.every((p) => p.objectId === original.id));
  }
  const results = runLockedBatchSuite(specs, undefined, cloned);
  assert.equal(results.length, 2);
  assert.ok(results.every((r) => r.status === 'completed' && r.dataHash === observations.dataHash));
  assert.equal(original.triMeshData!.vertices.byteLength, 48);
  assert.equal(original.triMeshData!.indices.byteLength, 24);
});

test('unused Bistro object does not change a procedural benchmark', () => {
  const spec = batch('tunnel')[0];
  assert.equal(generateLockedObservationSequence(spec).dataHash, generateLockedObservationSequence(spec, wall()).dataHash);
});
