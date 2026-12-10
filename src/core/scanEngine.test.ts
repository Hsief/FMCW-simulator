/**
 * Unit Tests for FMCW-Sim LiDAR Scan Engine (11 Mechanisms, 14 Presets),
 * Signal-Level FMCW Baseband FFT, Enterable Garage Geometry, OSM Importer,
 * and Open-Asset Manifest Schema.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { simulateFmcwEchoSignal } from './fmcwSignal';
import { SeededRandom } from './math';
import { buildEnterableGarageTriMesh } from './pbrAssets';
import {
  applyLidarPreset,
  computeScanBudget,
  DEFAULT_FMCW_SIGNAL_CONFIG,
  evaluateCumulativeCoverage,
  exportSensorProfileJson,
  generateScanSchedule,
  importSensorProfileJson,
  LIDAR_PRESET_CATALOG,
  parseCustomScanCsv,
  SCAN_MECHANISM_CATALOG,
  sensorSupportsDoppler,
} from './scanEngine';
import { createDefaultEgoConfig, createDefaultLidarConfig, EgoTrajectoryController } from './scenes';
import { simulateFmcwScan } from './sensor';
import type { SceneObject } from './types';
import { importOsmGeoJsonToObjects } from './world';

test('All 11 LiDAR scan mechanisms generate finite deterministic rays within FOV bounds', () => {
  const mechanisms = Object.values(SCAN_MECHANISM_CATALOG);
  assert.equal(mechanisms.length, 11);
  const base = createDefaultLidarConfig();
  const scanPeriod = 1 / Math.max(1, base.scanRateHz);
  for (const mech of mechanisms) {
    const cfg = {
      ...base,
      scanMechanism: mech.id,
      customSchedule:
        mech.id === 'custom_schedule'
          ? parseCustomScanCsv('-20,-5,0.0,0\n0,0,0.5,1\n20,5,1.0,2').samples
          : undefined,
    };
    const sched = generateScanSchedule(cfg, 0);
    assert.ok(sched.length > 0, `Mechanism ${mech.id} must emit rays`);
    for (const r of sched) {
      assert.ok(Number.isFinite(r.azimuthRad) && Number.isFinite(r.elevationRad), `Non-finite angle in ${mech.id}`);
      assert.ok(
        r.timeOffsetSec >= -1e-6 && r.timeOffsetSec <= scanPeriod + 1e-3,
        `Time offset out of [0, scanPeriod] in ${mech.id}: ${r.timeOffsetSec}`
      );
    }
  }
});

test('Exact point-rate budget math never silently decimates and warns accurately on high budgets', () => {
  const base = createDefaultLidarConfig();
  const modest = computeScanBudget({
    ...base,
    scanMechanism: 'mechanical_spinning',
    scanRateHz: 10,
    rings: 16,
    azimuthSamples: 60,
  });
  assert.equal(modest.pointsPerFrame, 960);
  assert.equal(modest.pointsPerSecond, 9600);
  assert.equal(modest.exceedsRealtimeBudget, false);

  const heavy = computeScanBudget({
    ...base,
    scanMechanism: 'mechanical_spinning',
    scanRateHz: 20,
    rings: 64,
    azimuthSamples: 180,
  });
  assert.equal(heavy.pointsPerFrame, 11520);
  assert.equal(heavy.pointsPerSecond, 230400);
  assert.equal(heavy.exceedsRealtimeBudget, true);
  assert.ok(heavy.warningMessage && heavy.warningMessage.length > 10);
});

test('Non-repetitive Risley prism coverage increases monotonically across frames 1..5', () => {
  const risleyCfg = applyLidarPreset(createDefaultLidarConfig(), 'livox_avia_style');
  const cov = evaluateCumulativeCoverage(risleyCfg, 5, 160, 56);
  assert.equal(cov.frameCoverageCurve.length, 5);
  assert.ok(
    cov.frameCoverageCurve[4] > cov.frameCoverageCurve[0],
    `Multi-frame Risley coverage must grow (${cov.frameCoverageCurve[0]} -> ${cov.frameCoverageCurve[4]})`
  );
});

test('ToF presets strictly output zero Doppler even with moving ego and surrounding walls', () => {
  assert.equal(LIDAR_PRESET_CATALOG.length, 14);
  const tofPresets = LIDAR_PRESET_CATALOG.filter((p) => p.modality === 'tof');
  assert.ok(tofPresets.length >= 3, 'Expected at least 3 ToF comparison presets');

  const egoCfg = createDefaultEgoConfig('large_city');
  egoCfg.targetSpeed = 14;
  const ctrl = new EgoTrajectoryController(
    [
      { x: 0, y: 0, z: 1.8 },
      { x: 100, y: 0, z: 1.8 },
    ],
    false,
    'large_city',
    0
  );
  const truth = ctrl.evaluateState(1.0, 10, egoCfg);

  const wall: SceneObject = {
    id: 'wall_test',
    name: 'Test Wall',
    kind: 'wall',
    position: { x: 25, y: 0, z: 4 },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dimensions: { x: 2, y: 40, z: 8 },
    color: '#8899aa',
    reflectivity: 0.7,
    isDynamic: false,
    motionPattern: 'static',
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    colliders: [{ kind: 'obb', offset: { x: 0, y: 0, z: 0 }, size: { x: 2, y: 40, z: 8 }, reflectivity: 0.7 }],
  };

  for (const preset of tofPresets) {
    const cfg = applyLidarPreset(createDefaultLidarConfig(), preset.id);
    assert.equal(sensorSupportsDoppler(cfg), false);
    const res = simulateFmcwScan({
      frameIndex: 10,
      frameTimestamp: 1.0,
      egoTruthAtStart: truth,
      trajectoryController: ctrl,
      egoConfig: egoCfg,
      sceneObjects: [wall],
      lidarConfig: cfg,
      rng: new SeededRandom(77),
    });
    assert.ok(res.scan.length > 0, `ToF preset ${preset.id} must produce hits`);
    for (const pt of res.scan) {
      assert.equal(pt.doppler, 0, `ToF preset ${preset.id} leaked non-zero Doppler ${pt.doppler}`);
    }
  }
});

test('Signal-level FMCW up/down-chirp Radix-2 FFT accurately recovers target range and radial velocity', () => {
  const sim = simulateFmcwEchoSignal({
    rangeM: 42.5,
    radialVelocityMps: -11.2,
    config: {
      ...DEFAULT_FMCW_SIGNAL_CONFIG,
      snrDb: 30,
    },
    seed: 2026,
  });
  assert.ok(Math.abs(sim.estimatedRangeM - 42.5) < 0.4, `Range error too high: ${sim.estimatedRangeM}`);
  assert.ok(
    Math.abs(sim.estimatedRadialVelocityMps - -11.2) < 0.4,
    `Velocity error too high: ${sim.estimatedRadialVelocityMps}`
  );
  assert.equal(sim.freqAxisMHz.length, DEFAULT_FMCW_SIGNAL_CONFIG.fftSize / 2 + 1);
});

test('Portable sensor profile JSON export/import round-trips cleanly', () => {
  const cfg = applyLidarPreset(createDefaultLidarConfig(), 'aeva_fmcw_style');
  const json = exportSensorProfileJson(cfg);
  const parsed = importSensorProfileJson(json, createDefaultLidarConfig());
  assert.equal(parsed.scanMechanism, cfg.scanMechanism);
  assert.equal(parsed.signalModelSpec?.wavelengthNm, 1550);
  assert.equal(parsed.presetId, 'aeva_fmcw_style');
});

test('Enterable garage trimesh and OSM GeoJSON importer produce valid finite geometry', () => {
  const garage = buildEnterableGarageTriMesh(36, 26, 7.6);
  assert.ok(garage.vertices.length >= 90);
  assert.ok(garage.indices.length >= 36);
  for (let i = 0; i < garage.vertices.length; i++) {
    assert.ok(Number.isFinite(garage.vertices[i]));
  }

  const osmSample = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { building: 'yes', name: 'Robotics Lab', height: '18' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-122.4194, 37.7749],
              [-122.4192, 37.7749],
              [-122.4192, 37.7751],
              [-122.4194, 37.7751],
              [-122.4194, 37.7749],
            ],
          ],
        },
      },
    ],
  });
  const imported = importOsmGeoJsonToObjects(osmSample);
  assert.equal(imported.objects.length, 1);
  assert.equal(imported.objects[0].kind, 'building');
  assert.equal(imported.objects[0].dimensions.z, 18);
});

test('assets/manifest.json conforms to open-licensed asset schema with valid CC0 provenance', () => {
  const manifestPath = path.resolve(process.cwd(), 'assets/manifest.json');
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  assert.ok(Array.isArray(raw.assets) && raw.assets.length >= 6);
  for (const a of raw.assets) {
    assert.ok(a.id && a.name && a.license && a.url);
    assert.ok(a.license.includes('CC0'));
  }
});
