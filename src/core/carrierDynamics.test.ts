import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compactDrive, dynamicsLimits, GaitState, multicopterControl, scanSubsteps, steeringRate, tireContact,
} from './carrierDynamics';

const idle = { throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false, ascend: 0, descend: 0 };
const zero = { x: 0, y: 0, z: 0 };
const up = { ...zero, z: 1 };
const fwd = { ...zero, x: 1 };
const dt = 1 / 120;

test('Scan clock remains within half a 120 Hz tick at non-integer step ratios over 100k frames', () => {
  for (const hz of [7, 10, 13, 17, 29.97, 60]) {
    let ticks = 0;
    for (let i = 0; i < 100_000; ++i) {
      const n = scanSubsteps(i, 1 / hz, dt);
      assert.ok(n >= 0 && n <= Math.ceil(120 / hz));
      ticks += n;
      assert.ok(Math.abs(ticks - i * 120 / hz) <= .5 + 1e-8);
    }
  }
  assert.throws(() => scanSubsteps(1, 0, dt), RangeError);
});

test('Tyre envelope preserves demand direction, rate changes sign in reverse, inputs are validated', () => {
  const f = tireContact(300, -400, 200, .5);
  assert.deepEqual(f, { longitudinal: 60, lateral: -80 });
  assert.deepEqual(tireContact(5, 3, 10, .7), { longitudinal: 5, lateral: 3 });
  const cfg = dynamicsLimits({ tireMu: .45 });
  assert.equal(steeringRate(0, .5, 9.81, cfg), 0);
  assert.equal(steeringRate(-4, .5, 9.81, cfg), -steeringRate(4, .5, 9.81, cfg));
  assert.ok(Math.abs(steeringRate(25, .5, 9.81, cfg) * 25 - .45 * 9.81) < 1e-12);
  assert.throws(() => dynamicsLimits({ tireMu: -1 }), RangeError);
  assert.throws(() => dynamicsLimits({ motorTimeConstantS: NaN }), RangeError);
  assert.throws(() => dynamicsLimits({ wheelbaseM: 0 }), RangeError);
});

test('Rover obeys wheel speed limits and walking platforms have distinct bounded commands', () => {
  const turn = { ...idle, throttle: 1, steer: -1 };
  const rover = compactDrive('mobile_robot', turn, 2.8, .47, 0, 0);
  for (const side of [-1, 1]) assert.ok(Math.abs(rover.targetSpeed + side * .47 * rover.yawRate) <= 2.8 + 1e-12);
  const walking = (['handheld', 'backpack', 'quadruped'] as const)
    .map(type => compactDrive(type, turn, 1.4, .3, 0, 1));
  assert.equal(new Set(walking.map(p => p.yawRate)).size, 3);
  for (const p of walking) assert.ok(p.ax > 0 && p.ay < 0 && Math.hypot(p.ax, p.ay) <= 3.4 + 1e-12);
});

test('Gait modifies optical position and velocity coherently, stops at rest and can be disabled', () => {
  for (const type of ['handheld', 'backpack', 'quadruped', 'mobile_robot'] as const) {
    const gait = new GaitState();
    let peak = 0;
    for (let i = 0; i < 480; i++) {
      const z = gait.z;
      gait.advance(type, 1.3, dt, 1);
      assert.ok(Math.abs(gait.z - z - gait.vz * dt) < 1e-14);
      peak = Math.max(peak, Math.abs(gait.z));
    }
    if (type === 'mobile_robot') assert.equal(peak, 0);
    else assert.ok(peak > .01 && peak <= .032);
    for (let i = 0; i < 360; i++) gait.advance(type, 0, dt, 1);
    assert.ok(Math.abs(gait.vz) < 1e-10 && Math.abs(gait.z) < 1e-10);
    gait.advance(type, 1.3, dt, 0);
    assert.equal(Math.abs(gait.z), 0);
  }
});

test('Multicopter thrust follows measured orientation, has motor lag, bounded collective and hover equilibrium', () => {
  const mass = 4.5;
  const weight = mass * 9.81;
  const cfg = dynamicsLimits();
  const hover = multicopterControl(idle, cfg, up, fwd, zero, zero, mass, weight, dt);
  assert.equal(hover.thrust, weight);
  assert.equal(hover.torque.y, 0);
  const accelerate = multicopterControl({ ...idle, throttle: 1 }, cfg, up, fwd, zero, zero, mass, weight, dt);
  assert.ok(accelerate.torque.y > 0);
  assert.equal(accelerate.force.x, 0);
  const tilted = { x: .6, y: 0, z: .8 };
  const climb = multicopterControl({ ...idle, ascend: 1 }, cfg, tilted, fwd, zero, zero, mass, weight, dt);
  assert.ok(climb.thrust > weight && climb.thrust < cfg.thrustToWeight * weight);
  assert.ok(Math.abs(climb.force.x / climb.force.z - .75) < 1e-13);
  assert.ok(climb.torque.y < 0);
});
