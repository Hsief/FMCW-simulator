/**
 * Custom Route Planning & Physically-Consistent Autopilot Controller
 *
 * Outputs real DrivingInputState (throttle, brake, steer, ascend, descend) directly
 * into Rapier3D 120Hz rigid-body physics so autonomous route-following obeys genuine
 * vehicle Ackermann dynamics, tire friction, slopes, collisions, and 6-DOF UAV flight
 * while generating 100% physically consistent 4D FMCW Doppler and IMU streams.
 */

import { CARRIER_PRESETS, spawnHeight } from './carriers';
import { isPackagedSite, AISLE_SITES } from './modeledSites';
import { createZeroDrivingInput } from './physics';
import type {
  CarrierType,
  DrivingInputState,
  GroundTruthState,
  ScenePresetId,
  Vec3,
} from './types';

export interface RouteAutopilotState {
  active: boolean;
  waypoints: Vec3[];
  closedLoop: boolean;
  targetSpeedMps: number;
  defaultAltitudeM: number;
  currentWaypointIndex: number;
  completed: boolean;
}

export interface RouteAutopilotStepOutput {
  driveInput: DrivingInputState;
  nextWaypointIndex: number;
  completed: boolean;
  distanceToTargetM: number;
  remainingDistanceM: number;
}

export interface RouteTemplatePreset {
  id: string;
  labelZh: string;
  labelEn: string;
  closedLoop: boolean;
  waypoints: Vec3[];
}

function wrapAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function extractYawFromQuat(q: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}

export function computeRouteLengthM(waypoints: Vec3[], closedLoop: boolean): number {
  if (waypoints.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < waypoints.length; i++) {
    total += Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].y - waypoints[i - 1].y,
      waypoints[i].z - waypoints[i - 1].z
    );
  }
  if (closedLoop && waypoints.length >= 3) {
    const first = waypoints[0];
    const last = waypoints[waypoints.length - 1];
    total += Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
  }
  return total;
}

export function buildRouteTemplates(
  scenePreset: ScenePresetId,
  origin: Vec3,
  carrierType: CarrierType
): RouteTemplatePreset[] {
  if (isPackagedSite(scenePreset)) {
    // Start from either authored spawn. Stay beneath the garage signage
    // and the gantry instead of using the city flight altitude.
    const z = carrierType === 'uav' ? spawnHeight(carrierType, scenePreset) : 0.2;
    const direction = origin.x > 0 ? -1 : 1;
    const end = AISLE_SITES[scenePreset].halfRoute * direction;
    const step = (end - origin.x) / 4;
    return [{
      id: 'center_aisle', labelZh: '主通道直行', labelEn: 'Main aisle', closedLoop: false,
      waypoints: [1, 2, 3, 4].map(i => ({ x: origin.x + step * i, y: 0, z })),
    }];
  }
  const z = carrierType === 'uav' ? Math.max(12, origin.z) : Math.max(0.2, origin.z - 1.5);
  const ox = Math.round(origin.x);
  const oy = Math.round(origin.y);

  if (scenePreset === 'tunnel' || scenePreset === 'highway') {
    return [
      {
        id: 'corridor_cruise',
        labelZh: '直线巡航 (240m)',
        labelEn: 'Corridor Cruise (240m)',
        closedLoop: false,
        waypoints: [
          { x: ox + 40, y: oy, z },
          { x: ox + 100, y: oy, z },
          { x: ox + 170, y: oy, z },
          { x: ox + 240, y: oy, z },
        ],
      },
      {
        id: 'lane_slalom',
        labelZh: '变道绕行',
        labelEn: 'Lane Change Slalom',
        closedLoop: false,
        waypoints: [
          { x: ox + 35, y: oy, z },
          { x: ox + 75, y: oy + 3.6, z },
          { x: ox + 120, y: oy + 3.6, z },
          { x: ox + 165, y: oy - 3.6, z },
          { x: ox + 210, y: oy, z },
        ],
      },
    ];
  }

  return [
    {
      id: 'city_block_loop',
      labelZh: '街区闭环',
      labelEn: 'City Block Loop',
      closedLoop: true,
      waypoints: [
        { x: ox + 55, y: oy, z },
        { x: ox + 110, y: oy, z },
        { x: ox + 110, y: oy + 110, z },
        { x: ox, y: oy + 110, z },
        { x: ox, y: oy + 12, z },
      ],
    },
    {
      id: 'avenue_tour',
      labelZh: '大道折线巡航',
      labelEn: 'Avenue L-Tour',
      closedLoop: false,
      waypoints: [
        { x: ox + 45, y: oy, z },
        { x: ox + 110, y: oy, z },
        { x: ox + 110, y: oy - 75, z },
        { x: ox + 180, y: oy - 75, z },
      ],
    },
    {
      id: 'slalom_curve',
      labelZh: 'S型曲线测试',
      labelEn: 'S-Curve Slalom',
      closedLoop: false,
      waypoints: [
        { x: ox + 25, y: oy, z },
        { x: ox + 55, y: oy + 16, z },
        { x: ox + 90, y: oy - 16, z },
        { x: ox + 125, y: oy + 14, z },
        { x: ox + 160, y: oy, z },
      ],
    },
  ];
}

/**
 * Pure-Pursuit / 6-DOF Waypoint Autopilot producing real DrivingInputState
 * directly consumed by Rapier3D physics.
 */
export function computeRouteAutopilotInput(params: {
  egoTruth: GroundTruthState;
  carrierType: CarrierType;
  waypoints: Vec3[];
  closedLoop: boolean;
  currentWaypointIndex: number;
  targetSpeedMps: number;
}): RouteAutopilotStepOutput {
  const { egoTruth, carrierType, waypoints, closedLoop, targetSpeedMps } = params;
  const zero = createZeroDrivingInput();

  if (waypoints.length === 0) {
    return {
      driveInput: { ...zero, brake: 0.6 },
      nextWaypointIndex: 0,
      completed: true,
      distanceToTargetM: 0,
      remainingDistanceM: 0,
    };
  }

  let idx = Math.max(0, Math.min(waypoints.length - 1, params.currentWaypointIndex));
  const pos = egoTruth.pose.position;
  const yaw = extractYawFromQuat(egoTruth.pose.quaternion);
  const fwdSpeed = egoTruth.velocityBody.x;
  const compact = carrierType !== 'vehicle' && carrierType !== 'uav';
  const arriveRadius = compact ? 0.55 : carrierType === 'uav' ? 3.8 : 4.6;

  // Advance waypoint if ego is already within arrival radius
  let target = waypoints[idx];
  let distXY = Math.hypot(target.x - pos.x, target.y - pos.y);
  let dist3D = Math.hypot(target.x - pos.x, target.y - pos.y, target.z - pos.z);
  const arrivalMetric = carrierType === 'uav' ? dist3D : distXY;

  if (arrivalMetric <= arriveRadius) {
    if (idx < waypoints.length - 1) {
      idx += 1;
      target = waypoints[idx];
      distXY = Math.hypot(target.x - pos.x, target.y - pos.y);
      dist3D = Math.hypot(target.x - pos.x, target.y - pos.y, target.z - pos.z);
    } else if (closedLoop && waypoints.length >= 2) {
      idx = 0;
      target = waypoints[0];
      distXY = Math.hypot(target.x - pos.x, target.y - pos.y);
      dist3D = Math.hypot(target.x - pos.x, target.y - pos.y, target.z - pos.z);
    } else {
      return {
        driveInput: { ...zero, brake: 1, handbrake: carrierType !== 'uav' },
        nextWaypointIndex: idx,
        completed: true,
        distanceToTargetM: arrivalMetric,
        remainingDistanceM: 0,
      };
    }
  }

  // Remaining path distance from ego through all upcoming waypoints
  let remainingDistanceM = carrierType === 'uav' ? dist3D : distXY;
  for (let i = idx + 1; i < waypoints.length; i++) {
    remainingDistanceM += Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].y - waypoints[i - 1].y,
      carrierType === 'uav' ? waypoints[i].z - waypoints[i - 1].z : 0
    );
  }

  const desiredYaw = Math.atan2(target.y - pos.y, target.x - pos.x);
  const headingErr = wrapAngleRad(desiredYaw - yaw);

  if (carrierType === 'uav') {
    const steer = Math.max(-1, Math.min(1, headingErr * 1.45));
    const dz = target.z - pos.z;
    const ascend = dz > 0.6 ? Math.min(1, dz * 0.25) : 0;
    const descend = dz < -0.6 ? Math.min(1, -dz * 0.25) : 0;
    const desiredSpd = Math.min(targetSpeedMps, Math.max(2.5, distXY * 0.45));
    const alignedFactor = Math.max(0.15, Math.cos(headingErr));
    const throttle =
      Math.abs(headingErr) < 1.25 && fwdSpeed < desiredSpd * alignedFactor
        ? Math.min(1, Math.max(0.25, (desiredSpd - fwdSpeed) * 0.28))
        : 0;
    const brake = fwdSpeed > desiredSpd + 1.5 ? 0.55 : 0;

    return {
      driveInput: {
        ...zero,
        throttle,
        brake,
        steer,
        ascend,
        descend,
      },
      nextWaypointIndex: idx,
      completed: false,
      distanceToTargetM: dist3D,
      remainingDistanceM,
    };
  }

  // Upright platforms accept a normalized speed request and can pivot
  // without driving a car-sized arc through nearby shelving.
  if (compact) {
    const maxSpeed = CARRIER_PRESETS[carrierType].defaultSpeed;
    const approach = !closedLoop && idx === waypoints.length - 1 ? distXY * 1.25 : maxSpeed;
    const speed = Math.max(0, Math.min(maxSpeed, targetSpeedMps, approach));
    const alignment = Math.max(0, Math.cos(headingErr));
    return {
      driveInput: {
        ...zero, throttle: alignment * alignment * speed / maxSpeed,
        steer: Math.max(-1, Math.min(1, headingErr * 1.6)),
      },
      nextWaypointIndex: idx, completed: false, distanceToTargetM: distXY, remainingDistanceM,
    };
  }

  // Ground Vehicle Pure-Pursuit Steering & Curvature-Aware Speed Control
  const steer = Math.max(-1, Math.min(1, headingErr * 1.65));
  const absHeading = Math.abs(headingErr);

  // Slow down smoothly for sharp corners and final destination approach
  let desiredSpd = Math.max(0.5, Math.min(28, targetSpeedMps));
  if (absHeading > 0.35) {
    desiredSpd *= Math.max(0.32, 1 - (absHeading - 0.35) * 0.55);
  }
  if (!closedLoop && idx === waypoints.length - 1 && distXY < 18) {
    desiredSpd = Math.min(desiredSpd, Math.max(2.6, distXY * 0.42));
  }

  let throttle = 0;
  let brake = 0;
  let reverse = 0;

  // If waypoint is directly behind us at close range, turn sharply at low speed
  if (absHeading > 2.35 && distXY < 10 && fwdSpeed < 1.5) {
    reverse = 0.45;
  } else if (fwdSpeed < desiredSpd - 0.4) {
    throttle = Math.min(1, Math.max(0.22, (desiredSpd - fwdSpeed) * 0.26));
  } else if (fwdSpeed > desiredSpd + 1.2) {
    brake = Math.min(1, (fwdSpeed - desiredSpd) * 0.3);
  }

  return {
    driveInput: {
      ...zero,
      throttle,
      brake,
      reverse,
      steer,
    },
    nextWaypointIndex: idx,
    completed: false,
    distanceToTargetM: distXY,
    remainingDistanceM,
  };
}
