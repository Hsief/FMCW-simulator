import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRouteTemplates,
  computeRouteAutopilotInput,
  computeRouteLengthM,
} from './routePlanner';
import type { GroundTruthState } from './types';

function makeTruth(x: number, y: number, z: number, yawRad = 0, vx = 0): GroundTruthState {
  return {
    frameIndex: 0,
    timestamp: 0,
    pose: {
      position: { x, y, z },
      quaternion: { x: 0, y: 0, z: Math.sin(yawRad * 0.5), w: Math.cos(yawRad * 0.5) },
    },
    velocityWorld: { x: vx * Math.cos(yawRad), y: vx * Math.sin(yawRad), z: 0 },
    velocityBody: { x: vx, y: 0, z: 0 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    accelBody: { x: 0, y: 0, z: 0 },
    trueImuAccelBias: { x: 0, y: 0, z: 0 },
    trueImuGyroBias: { x: 0, y: 0, z: 0 },
  };
}

test('computeRouteLengthM sums open and closed loop routes accurately', () => {
  const pts = [
    { x: 0, y: 0, z: 0 },
    { x: 30, y: 0, z: 0 },
    { x: 30, y: 40, z: 0 },
  ];
  assert.equal(computeRouteLengthM(pts, false), 70);
  assert.equal(computeRouteLengthM(pts, true), 120);
});

test('vehicle autopilot steers left (+steer) toward +Y waypoint and accelerates cleanly', () => {
  const out = computeRouteAutopilotInput({
    egoTruth: makeTruth(0, 0, 1.5, 0, 0),
    carrierType: 'vehicle',
    waypoints: [
      { x: 30, y: 15, z: 0.2 },
      { x: 60, y: 15, z: 0.2 },
    ],
    closedLoop: false,
    currentWaypointIndex: 0,
    targetSpeedMps: 12,
  });
  assert.equal(out.completed, false);
  assert.equal(out.nextWaypointIndex, 0);
  assert.ok(out.driveInput.throttle > 0.2, 'should apply forward throttle');
  assert.ok(out.driveInput.steer > 0.2, 'should steer left (+steer) toward +Y waypoint');
});

test('autopilot advances waypoint on arrival and completes open route or wraps closed loop', () => {
  const openEnd = computeRouteAutopilotInput({
    egoTruth: makeTruth(29, 0.5, 1.5, 0, 4),
    carrierType: 'vehicle',
    waypoints: [{ x: 30, y: 0, z: 0.2 }],
    closedLoop: false,
    currentWaypointIndex: 0,
    targetSpeedMps: 10,
  });
  assert.equal(openEnd.completed, true);
  assert.equal(openEnd.driveInput.brake, 1);

  const loopWrap = computeRouteAutopilotInput({
    egoTruth: makeTruth(0.5, 29, 1.5, Math.PI, 4),
    carrierType: 'vehicle',
    waypoints: [
      { x: 40, y: 0, z: 0.2 },
      { x: 0, y: 30, z: 0.2 },
    ],
    closedLoop: true,
    currentWaypointIndex: 1,
    targetSpeedMps: 10,
  });
  assert.equal(loopWrap.completed, false);
  assert.equal(loopWrap.nextWaypointIndex, 0);
});

test('UAV autopilot climbs toward higher waypoint and route templates return valid presets', () => {
  const uavOut = computeRouteAutopilotInput({
    egoTruth: makeTruth(0, 0, 8, 0, 0),
    carrierType: 'uav',
    waypoints: [{ x: 40, y: 0, z: 22 }],
    closedLoop: false,
    currentWaypointIndex: 0,
    targetSpeedMps: 12,
  });
  assert.ok(uavOut.driveInput.ascend > 0.5, 'UAV should ascend to reach higher waypoint');
  assert.ok(uavOut.driveInput.throttle > 0.2, 'UAV should thrust forward toward aligned waypoint');

  const templates = buildRouteTemplates('large_city', { x: 0, y: 0, z: 1.5 }, 'vehicle');
  assert.ok(templates.length >= 2);
  assert.ok(templates[0].waypoints.length >= 3);
});

test('compact carriers follow short indoor waypoints and can pivot in place', () => {
  const route = {
    egoTruth: makeTruth(0, 0, .95), carrierType: 'mobile_robot' as const,
    closedLoop: false, currentWaypointIndex: 0, targetSpeedMps: 1.4,
  };
  const forward = computeRouteAutopilotInput({ ...route, waypoints: [{ x: 2, y: 0, z: .2 }] });
  assert.equal(forward.completed, false);
  assert.equal(forward.driveInput.throttle, .5);
  const turn = computeRouteAutopilotInput({ ...route, waypoints: [{ x: -2, y: 0, z: .2 }] });
  assert.equal(turn.driveInput.throttle, 0);
  assert.equal(Math.abs(turn.driveInput.steer), 1);
  const stop = computeRouteAutopilotInput({ ...route, waypoints: [{ x: .3, y: 0, z: .2 }] });
  assert.equal(stop.completed, true);
  assert.equal(stop.driveInput.brake, 1);
});
