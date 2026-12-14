import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMotionComparison } from './motionComparison';
import { makeZeroTruth } from './replayReference';
import { createDefaultEgoConfig, createDefaultLidarConfig } from './scenes';
import type { RecordedFrame, SceneObject } from './types';

function fixture() {
  const wall: SceneObject = {
    id: 'static_wall', name: 'Reference wall', kind: 'wall', isDynamic: false,
    position: { x: 20, y: 0, z: 2 }, rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: .2, y: 80, z: 20 }, color: '#fff', reflectivity: .8,
    motionPattern: 'static', velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 0 }, size: { x: .1, y: 40, z: 10 }, reflectivity: .8 }],
  };
  const target: SceneObject = {
    ...wall, id: 'moving_target', name: 'Moving target', isDynamic: true,
    position: { x: 9, y: 0, z: 2 }, dimensions: { x: 1, y: 4, z: 4 },
    motionPattern: 'constant_velocity',
    // Deliberately differs from the solved snapshot. Configuration must not
    // overwrite the measured physical state used for this comparison.
    velocity: { x: 99, y: 0, z: 0 },
    colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 0 }, size: { x: .5, y: 2, z: 2 }, reflectivity: .8 }],
  };
  const truth = makeZeroTruth(20, 2, {
    position: { x: 0, y: 0, z: 2 }, quaternion: { x: 0, y: 0, z: 0, w: 1 },
  });
  truth.velocityWorld = { x: 3, y: 0, z: 0 };
  truth.velocityBody = { x: 3, y: 0, z: 0 };
  // The comparison consumes only these frozen fields, not estimator output.
  const frame = {
    frameIndex: 20, timestamp: 2, truth, gtQuality: 'exact_gt',
    dynamicObjectsSnapshot: [{
      id: target.id, isDynamic: true,
      pose: { position: { ...target.position }, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
      linearVelocityWorld: { x: 1, y: 0, z: 0 }, angularVelocityWorld: { x: 0, y: 0, z: 0 },
      colliders: target.colliders,
    }],
  } as RecordedFrame;
  return {
    frame, sceneObjects: [wall, target], egoConfig: createDefaultEgoConfig('bistro_exterior'),
    terrainPreset: 'bistro_exterior' as const, terrainAmpM: 0, seed: 827,
    baseLidarConfig: {
      ...createDefaultLidarConfig(), rangeNoiseStd: 0, rangeNoisePerMeter: 0,
      angleNoiseDeg: 0, dropoutRate: 0,
      // A noisy starting preset must not colour the comparison through noise.
      dopplerNoiseStd: 5, dopplerBiasMps: 8, outlierRate: 1,
      maxUnambiguousVelMps: 1, velocityQuantizationMps: 2,
    },
  };
}

test('five profiles use one frozen motion state, with exact signed Doppler and honest ToF absence', () => {
  const input = fixture();
  const bundle = buildMotionComparison(input);
  assert.equal(bundle.opticalSpeedMps, 3);
  assert.equal(bundle.measurementMode, 'noise_free_doppler');
  assert.deepEqual(bundle.display.rangeMps, [-6, 6]);
  assert.equal(bundle.scans.length, 5);
  assert.deepEqual(bundle.scans.map(s => s.id), [
    'mech_360_32', 'aeva_fmcw_style', 'solid_state_fmcw', 'long_range_fmcw', 'livox_avia_style',
  ]);
  for (const sensor of bundle.scans) {
    assert.equal(sensor.frameIndex, 20);
    assert.equal(sensor.timestamp, 2);
    assert.equal(sensor.config.scanRateHz, 10);
    assert.equal(sensor.config.dopplerNoiseStd, 0);
    assert.equal(sensor.config.dopplerBiasMps, 0);
    assert.equal(sensor.config.outlierRate, 0);
    assert.equal(sensor.config.maxUnambiguousVelMps, 0);
    assert.equal(sensor.config.velocityQuantizationMps, 0);
    assert.equal(sensor.motionSampling?.mode, 'per_ray');
    assert.equal(sensor.motionSampling?.egoKinematics, 'constant_twist');
    assert.ok(sensor.scan.length > 0);
    assert.ok(Array.isArray(sensor.sampledRaysWorld));
    assert.equal(sensor.scan.length, sensor.scanTruth.length);
    assert.ok(sensor.stats.dynamicInlierHitsByObjectId.moving_target > 0);
    assert.equal(sensor.stats.outlierPoints, 0);
    assert.equal(sensor.stats.saturatedPoints, 0);
    for (let i = 0; i < sensor.scan.length; i++) {
      const point = sensor.scan[i], label = sensor.scanTruth[i];
      assert.ok(point.timestamp >= 2 && point.timestamp <= 2.1 + 1e-9);
      assert.equal(point.timestamp, 2 + point.timeOffset);
      if (sensor.modality === 'tof') {
        assert.equal(point.doppler, 0);
        assert.equal(point.sensorId, 'tof_aux');
      } else {
        // v_rel=-2 m/s for the moving target, -3 m/s for the static wall.
        const expected = (label.isDynamic ? -2 : -3) * point.x / point.range;
        assert.ok(Math.abs(point.doppler - expected) < 1e-9);
        assert.equal(point.doppler, label.trueDoppler);
      }
    }
    if (sensor.modality === 'tof') {
      assert.equal(sensor.stats.measuredPoints, 0);
      assert.equal(sensor.stats.unavailablePoints, sensor.scan.length);
      assert.equal(sensor.stats.minMps, null);
      assert.equal(sensor.stats.maxMps, null);
      assert.equal(sensor.stats.medianMps, null);
    } else {
      assert.equal(sensor.stats.measuredPoints, sensor.scan.length);
      assert.equal(sensor.stats.unavailablePoints, 0);
      assert.ok(sensor.stats.negativePoints > 0);
      assert.ok(sensor.stats.minMps! <= sensor.stats.p05Mps!);
      assert.ok(sensor.stats.p05Mps! <= sensor.stats.medianMps!);
      assert.ok(sensor.stats.medianMps! <= sensor.stats.p95Mps!);
      assert.ok(sensor.stats.p95Mps! <= sensor.stats.maxMps!);
    }
  }
  assert.deepEqual(bundle, buildMotionComparison(input), 'Fixed-state comparisons are deterministic.');
  assert.equal(input.baseLidarConfig.dopplerNoiseStd, 5, 'Do not edit the user preset.');
  input.frame.truth.velocityWorld.x = -99;
  input.frame.dynamicObjectsSnapshot[0].linearVelocityWorld.x = -99;
  assert.equal(bundle.truth.velocityWorld.x, 3, 'Freeze ego state independently of later updates.');
  assert.equal(bundle.actors[0].linearVelocityWorld.x, 1, 'Freeze actual actor velocity.');
  const parsed = JSON.parse(JSON.stringify(bundle));
  assert.equal(parsed.scans[0].stats.minMps, null);
  assert.ok(Array.isArray(parsed.scans[0].sampledRaysWorld));
});

test('reversed sign convention changes velocity signs without changing scene or motion', () => {
  const input = fixture();
  input.baseLidarConfig.dopplerSignConvention = 'approaching_positive';
  const bundle = buildMotionComparison(input);
  assert.equal(bundle.display.negative, 'receding');
  assert.equal(bundle.display.positive, 'approaching');
  for (const sensor of bundle.scans.filter(s => s.modality === 'fmcw')) {
    assert.ok(sensor.stats.positivePoints > 0);
    for (let i = 0; i < sensor.scan.length; i++) {
      const point = sensor.scan[i], label = sensor.scanTruth[i];
      const expected = (label.isDynamic ? 2 : 3) * point.x / point.range;
      assert.ok(Math.abs(point.doppler - expected) < 1e-9);
    }
  }
});

test('stationary or inconsistent frames cannot produce a claimed moving comparison', () => {
  const input = fixture();
  input.frame.truth.velocityWorld = { x: 0, y: 0, z: 0 };
  assert.throws(() => buildMotionComparison(input), /Drive the carrier first/);
  input.frame.truth.velocityWorld = { x: 3, y: 0, z: 0 };
  input.frame.truth.timestamp = 1;
  assert.throws(() => buildMotionComparison(input), /consistent frame/);
});
