import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOPPLER_DISPLAY_LIMIT_MPS, dopplerDirections, dopplerDisplayColor, dopplerRangeRate,
  hasDopplerMeasurement, pointDopplerDisplayColor, summarizeDopplerDisplay,
} from './dopplerDisplay';

test('Signed Doppler uses a fixed symmetric scale, preserving measured sign and zero', () => {
  assert.equal(DOPPLER_DISPLAY_LIMIT_MPS, 6);
  assert.deepEqual(dopplerDisplayColor(0), [1, 1, 1]);
  for (const speed of [.01, .6, 1, 3, 6, 14]) {
    const approaching = dopplerDisplayColor(-speed), receding = dopplerDisplayColor(speed);
    assert.ok(approaching[2] > approaching[0], 'Negative velocity must stay blue, including dynamic returns');
    assert.ok(receding[0] > receding[2], 'Positive velocity must stay red');
  }
  assert.deepEqual(dopplerDisplayColor(-60), dopplerDisplayColor(-6));
  assert.deepEqual(dopplerDisplayColor(60), dopplerDisplayColor(6));
});

test('ToF and invalid observations never acquire a measured zero or a fabricated velocity colour', () => {
  const tof = { sensorId: 'tof_aux' as const, doppler: -3 };
  const zeroFmcw = { sensorId: 'fmcw_main' as const, doppler: 0 };
  assert.equal(hasDopplerMeasurement(tof), false);
  assert.equal(hasDopplerMeasurement(zeroFmcw), true);
  assert.notDeepEqual(pointDopplerDisplayColor(tof), pointDopplerDisplayColor(zeroFmcw));
  assert.deepEqual(pointDopplerDisplayColor(tof), pointDopplerDisplayColor({ doppler: 0 }, 'tof'));
  assert.deepEqual(pointDopplerDisplayColor(tof), pointDopplerDisplayColor({ doppler: NaN }));
  assert.deepEqual(summarizeDopplerDisplay([tof, zeroFmcw, { doppler: -7 }, { doppler: Infinity }]),
    { measured: 2, unavailable: 2, saturated: 1 });
});

test('Reversing the sensor convention reverses physical direction and labels without altering data', () => {
  const measured = { sensorId: 'fmcw_main' as const, doppler: -2 };
  assert.equal(dopplerDirections('approaching_negative').negative, 'approaching');
  assert.equal(dopplerDirections('approaching_positive').negative, 'receding');
  assert.equal(dopplerRangeRate(measured.doppler, 'approaching_negative'), -2);
  assert.equal(dopplerRangeRate(measured.doppler, 'approaching_positive'), 2);
  pointDopplerDisplayColor(measured);
  assert.equal(measured.doppler, -2);
});
