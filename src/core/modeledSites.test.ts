import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildBatchSpecsFromTemplate, generateLockedObservationSequence } from './experimentRunner';
import { MeshBvhRegistry, raycastMeshBvhFirst } from './meshBvh';
import { SITE_MODELS, builtInAssetId, isIndoorSite, loadModeledSite, registerSiteModel } from './modeledSites';
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './physics';
import { buildRouteTemplates } from './routePlanner';
import {
  buildDynamicActorsForPreset, createDefaultEgoConfig, createDefaultImuConfig,
  createDefaultLidarConfig, createDefaultSlamParams,
} from './scenes';
import { SPAWN_POINTS_BY_PRESET, WORLD_PRESET_META, WorldChunkManager } from './world';

test('Procedural worlds cannot accidentally load the default mesh street', async () => {
  assert.equal(builtInAssetId('large_city'), undefined);
  await assert.rejects(loadModeledSite('large_city'), /No authored mesh/);
});

for (const id of Object.keys(SITE_MODELS) as (keyof typeof SITE_MODELS)[]) {
  test(`${id}: complete GLB, traversable aisle, collision support and actual batch returns`, async () => {
    // Node lacks an image decoder. Keep every original indexed primitive,
    // hierarchy and transform. Only replace materials in this geometry test.
    const site = SITE_MODELS[id];
    const data = await readFile(new URL(`../../public/assets/sites/${site.file}`, import.meta.url));
    const loader = new GLTFLoader().register(() => ({
      name: 'HeadlessMaterial', loadMaterial: async () => new MeshStandardMaterial(),
    }));
    const model = await loader.parseAsync(Uint8Array.from(data).buffer, '');
    const { object, root } = registerSiteModel(id, model.scene);
    assert.equal(object.importedAssetId, builtInAssetId(id));
    assert.equal(root.name, object.id);
    assert.equal(object.triMeshData!.indices.length, 3 * site.triangles);
    const bvh = MeshBvhRegistry.getByKey(`imported_${object.id}`)!;
    assert.equal(bvh.triangleCount, site.triangles);

    const meta = WORLD_PRESET_META[id], spawns = SPAWN_POINTS_BY_PRESET[id]!;
    assert.equal(meta.isEnclosed, isIndoorSite(id));
    assert.equal(spawns.length, 2);
    assert.deepEqual(buildDynamicActorsForPreset(id), []);
    const stream = new WorldChunkManager(id, 1, meta.defaultDims);
    for (const { position } of spawns) {
      assert.deepEqual(stream.getObjectsInRadius(position, 120).objects, []);
      const route = buildRouteTemplates(id, position, 'uav')[0];
      assert.equal(route.waypoints.at(-1)!.x, -position.x);
      assert.equal(route.closedLoop, false);
      assert.ok(route.waypoints.every(point => point.y === 0 && point.z <= (id === 'garage_p02' ? 2 : 6)));
    }
    // An injected horizontal plane or box proxy would miss these checks.
    for (const { x, y, z } of meta.defaultWaypoints) {
      const floor = raycastMeshBvhFirst(bvh, x, y, z, 0, 0, -1, 0, 3);
      assert.ok(floor && Math.abs(floor.t - z) < 0.03);
    }
    assert.equal(raycastMeshBvhFirst(bvh, -site.halfRoute, 0, 1.8, 1, 0, 0, .1, 2 * site.halfRoute), null);
    const ceiling = raycastMeshBvhFirst(bvh, -site.halfRoute, 0, 1.8, 0, 0, 1, .1, 12);
    assert.equal(!!ceiling, site.indoor);

    const [spec] = buildBatchSpecsFromTemplate({
      templateId: 'multi_algo_compare', currentScene: id, seed: 94, frames: 2,
      selectedAlgorithms: ['p2p_icp'], egoConfig: createDefaultEgoConfig(id),
      imuConfig: createDefaultImuConfig(), slamParams: createDefaultSlamParams(),
      lidarConfig: { ...createDefaultLidarConfig(), azimuthSamples: 48, rings: 4, outlierRate: 0, dropoutRate: 0 },
    });
    assert.throws(() => generateLockedObservationSequence(spec), /requires its loaded triangle mesh/);
    assert.throws(() => generateLockedObservationSequence(spec, {
      ...object, importedAssetId: builtInAssetId('bistro_exterior'),
    }), /wrong scene mesh/);
    const seq = generateLockedObservationSequence(spec, structuredClone(object));
    for (const frame of seq.frames) {
      assert.ok(frame.scanTruth.length > 40);
      assert.ok(frame.scanTruth.every(hit => hit.objectId === object.id));
    }

    await initRapierPhysics();
    const physics = new PhysicsWorldManager({ enableGroundPlane: false, terrainPreset: id });
    try {
      physics.spawnEgo(spawns[0].position);
      physics.addStaticObject(object);
      physics.stepFixedSubsteps(180, createZeroDrivingInput());
      assert.ok(physics.getTelemetry().grounded, 'the actual floor mesh must support the vehicle');
    } finally {
      physics.dispose();
    }
  });
}
