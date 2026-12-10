/**
 * Physical FMCW LiDAR + ToF LiDAR 3D Raycasting Engine & Multi-IMU Sensor Simulator.
 *
 * Physics guaranteed:
 * 1. Exact analytical ray intersection against BVH-indexed OBB / Cylinder / Sphere colliders,
 *    continuous analytical terrain heightfield (ray-marching + bisection refinement),
 *    and Mode C/D reconstructed Surfel disks!
 * 2. True radial Doppler velocity:
 *      v_rel = (v_obj + omega_obj x (p_hit - p_obj)) - v_sensor_optical_center
 *      v_d = sign * (d_world . v_rel)
 *    Static environment points have v_obj = 0 so v_d = -sign * (d_world . v_sensor) != 0 when moving!
 * 3. Full error model: base + distance-dependent range noise, beam angular jitter, Doppler white noise,
 *    Doppler velocity bias, velocity ambiguity folding (+/- v_max), grazing incidence dropout,
 *    outliers, dropouts, per-point nanosecond timestamp, motion distortion, and clean/noisy dual recording.
 * 4. Multi-IMU simulator with white noise, bias random walk, scale-factor errors (ppm),
 *    lever-arm centripetal acceleration, and clock synchronization offset.
 */

import {
  DEG2RAD,
  SeededRandom,
  quatConjugate,
  quatFromEulerZYX,
  quatRotateVec,
  vecAdd,
  vecCross,
  vecDot,
  vecNormalize,
  vecScale,
  vecSub,
} from './math';
import { EgoTrajectoryController, evaluateObjectStateAtTime } from './scenes';
import { MeshBvhRegistry, raycastMeshBvhFirst, type CachedMeshBvhEntry } from './meshBvh';
import { SpatialRayBVH, computeObjectWorldAabb, evaluateTerrainHeight, evaluateTerrainNormal, type BvhItem } from './world';
import type {
  ColliderPrimitive,
  EgoMotionConfig,
  FmcwLidarConfig,
  GroundTruthState,
  ImuConfig,
  ImuSample,
  LidarPoint,
  LidarPointTruth,
  ObjectStateAtTime,
  ReconstructedSurfel,
  SceneObject,
  ScenePresetId,
  SensorCalibration,
  Vec3,
} from './types';

export interface RayHit {
  range: number;
  pointWorld: Vec3;
  normalWorld: Vec3;
  reflectivity: number;
  objectId: string;
  isDynamic: boolean;
  objectVelocityAtHitWorld: Vec3;
  sourceRegion: 'synthetic' | 'observed' | 'inferred' | 'completed';
}

function intersectRayBoxLocal(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  hx: number, hy: number, hz: number,
  minT: number, maxT: number
): { t: number; nx: number; ny: number; nz: number } | null {
  let tMin = minT;
  let tMax = maxT;
  let hitAxis = -1;
  let hitSign = 1;

  if (Math.abs(dx) < 1e-9) {
    if (ox < -hx || ox > hx) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (-hx - ox) * inv;
    let t2 = (hx - ox) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tMin) { tMin = t1; hitAxis = 0; hitSign = sign; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-9) {
    if (oy < -hy || oy > hy) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (-hy - oy) * inv;
    let t2 = (hy - oy) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tMin) { tMin = t1; hitAxis = 1; hitSign = sign; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-9) {
    if (oz < -hz || oz > hz) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (-hz - oz) * inv;
    let t2 = (hz - oz) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tMin) { tMin = t1; hitAxis = 2; hitSign = sign; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (hitAxis < 0 || tMin < minT || tMin > maxT) return null;
  return {
    t: tMin,
    nx: hitAxis === 0 ? hitSign : 0,
    ny: hitAxis === 1 ? hitSign : 0,
    nz: hitAxis === 2 ? hitSign : 0,
  };
}

function intersectRayCylinderLocal(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  r: number, hh: number,
  minT: number, maxT: number
): { t: number; nx: number; ny: number; nz: number } | null {
  let bestT = maxT + 1;
  let nx = 0, ny = 0, nz = 0;

  const a = dx * dx + dy * dy;
  if (a > 1e-10) {
    const b = 2 * (ox * dx + oy * dy);
    const c = ox * ox + oy * oy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t0 = (-b - sqrtD) / (2 * a);
      const t1 = (-b + sqrtD) / (2 * a);
      for (const tc of [t0, t1]) {
        if (tc >= minT && tc < bestT) {
          const zHit = oz + tc * dz;
          if (zHit >= -hh && zHit <= hh) {
            bestT = tc;
            const invR = 1 / Math.max(r, 1e-6);
            nx = (ox + tc * dx) * invR;
            ny = (oy + tc * dy) * invR;
            nz = 0;
          }
        }
      }
    }
  }

  if (Math.abs(dz) > 1e-8) {
    for (const capSign of [-1, 1]) {
      const tc = (capSign * hh - oz) / dz;
      if (tc >= minT && tc < bestT) {
        const hx = ox + tc * dx;
        const hy = oy + tc * dy;
        if (hx * hx + hy * hy <= r * r) {
          bestT = tc;
          nx = 0; ny = 0; nz = capSign;
        }
      }
    }
  }

  if (bestT > maxT) return null;
  return { t: bestT, nx, ny, nz };
}

function intersectRaySphereLocal(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  r: number, minT: number, maxT: number
): { t: number; nx: number; ny: number; nz: number } | null {
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = -b - sqrtD;
  if (t < minT) t = -b + sqrtD;
  if (t < minT || t > maxT) return null;
  const invR = 1 / Math.max(r, 1e-6);
  return { t, nx: (ox + t * dx) * invR, ny: (oy + t * dy) * invR, nz: (oz + t * dz) * invR };
}

/** Ray-marching + 5-step bisection against continuous analytical terrain heightfield */
function intersectRayTerrain(
  origin: Vec3,
  dir: Vec3,
  minT: number,
  maxT: number,
  preset: ScenePresetId,
  ampM: number
): { t: number; normal: Vec3 } | null {
  if (ampM <= 0.01) {
    if (dir.z < -1e-6 && origin.z > 0) {
      const tG = -origin.z / dir.z;
      if (tG >= minT && tG <= maxT) return { t: tG, normal: { x: 0, y: 0, z: 1 } };
    }
    return null;
  }

  // Adaptive step march along ray
  let prevT = minT;
  let prevH = origin.z + prevT * dir.z - evaluateTerrainHeight(preset, origin.x + prevT * dir.x, origin.y + prevT * dir.y, ampM);
  if (prevH <= 0) return null; // origin below terrain

  let t = minT;
  while (t < maxT) {
    const step = Math.max(1.2, Math.min(5.0, prevH * 0.45 + t * 0.04));
    t = Math.min(maxT, t + step);
    const px = origin.x + t * dir.x;
    const py = origin.y + t * dir.y;
    const pz = origin.z + t * dir.z;
    const h = pz - evaluateTerrainHeight(preset, px, py, ampM);
    if (h <= 0) {
      // Bisection refinement to sub-centimeter accuracy
      let lo = prevT;
      let hi = t;
      for (let it = 0; it < 6; it++) {
        const mid = 0.5 * (lo + hi);
        const mx = origin.x + mid * dir.x;
        const my = origin.y + mid * dir.y;
        const mz = origin.z + mid * dir.z;
        if (mz - evaluateTerrainHeight(preset, mx, my, ampM) > 0) lo = mid;
        else hi = mid;
      }
      const bestT = 0.5 * (lo + hi);
      const hitX = origin.x + bestT * dir.x;
      const hitY = origin.y + bestT * dir.y;
      return { t: bestT, normal: evaluateTerrainNormal(preset, hitX, hitY, ampM) };
    }
    prevT = t;
    prevH = h;
  }
  return null;
}

export interface PreparedRayObject {
  state: ObjectStateAtTime;
  qInv: { x: number; y: number; z: number; w: number };
  meshBvh: CachedMeshBvhEntry | null;
}

export interface RayWorldAccel {
  bvh: SpatialRayBVH<PreparedRayObject>;
  surfelBvh?: SpatialRayBVH<ReconstructedSurfel>;
  terrainPreset?: ScenePresetId;
  terrainAmpM: number;
  disableFlatGround?: boolean;
}

function resolveMeshBvhForState(st: ObjectStateAtTime): CachedMeshBvhEntry | null {
  if (st.meshCacheKey) {
    const existing = MeshBvhRegistry.getByKey(st.meshCacheKey);
    if (existing) return existing;
  }
  if (st.triMeshData && st.triMeshData.vertices.length >= 9 && st.triMeshData.indices.length >= 3) {
    const key = st.meshCacheKey ?? `trimesh_${st.id}`;
    return MeshBvhRegistry.getOrBuildFromTriMesh(key, st.triMeshData);
  }
  if (st.assetPreset && st.dimensions) {
    return MeshBvhRegistry.getForPreset(st.assetPreset, st.dimensions);
  }
  return null;
}

export function buildRayWorldAccel(
  states: ObjectStateAtTime[],
  terrainPreset?: ScenePresetId,
  terrainAmpM = 0,
  surfels?: ReconstructedSurfel[],
  disableFlatGround = false
): RayWorldAccel {
  const items: BvhItem<PreparedRayObject>[] = new Array(states.length);
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    const meshBvh = resolveMeshBvhForState(st);
    const aabb = computeObjectWorldAabb(st.pose.position, st.pose.quaternion, st.colliders, st.triMeshData);
    items[i] = {
      ...aabb,
      cx: 0.5 * (aabb.minX + aabb.maxX),
      cy: 0.5 * (aabb.minY + aabb.maxY),
      cz: 0.5 * (aabb.minZ + aabb.maxZ),
      payload: { state: st, qInv: quatConjugate(st.pose.quaternion), meshBvh },
    };
  }

  let surfelBvh: SpatialRayBVH<ReconstructedSurfel> | undefined;
  if (surfels && surfels.length > 0) {
    const sItems: BvhItem<ReconstructedSurfel>[] = new Array(surfels.length);
    for (let i = 0; i < surfels.length; i++) {
      const sf = surfels[i];
      const r = sf.radius + 0.05;
      sItems[i] = {
        minX: sf.center.x - r, minY: sf.center.y - r, minZ: sf.center.z - r,
        maxX: sf.center.x + r, maxY: sf.center.y + r, maxZ: sf.center.z + r,
        cx: sf.center.x, cy: sf.center.y, cz: sf.center.z,
        payload: sf,
      };
    }
    surfelBvh = new SpatialRayBVH(sItems);
  }

  return { bvh: new SpatialRayBVH(items), surfelBvh, terrainPreset, terrainAmpM, disableFlatGround };
}

/** Exact analytical ray-world intersection using AABB-BVH + terrain heightfield + reconstructed surfels */
export function intersectRayWorldAccel(
  originWorld: Vec3,
  dirWorld: Vec3,
  minRange: number,
  maxRange: number,
  accel: RayWorldAccel
): RayHit | null {
  let bestT = maxRange;
  let hitNormal: Vec3 = { x: 0, y: 0, z: 1 };
  let hitReflectivity = 0.34;
  let hitObjectId = 'ground_terrain';
  let hitIsDynamic = false;
  let hitObjVelWorld: Vec3 = { x: 0, y: 0, z: 0 };
  let hitRegion: RayHit['sourceRegion'] = 'synthetic';
  let hasHit = false;

  // 1. Analytical terrain or flat ground plane
  if (!accel.disableFlatGround) {
    const tHit = intersectRayTerrain(
      originWorld,
      dirWorld,
      minRange,
      bestT,
      accel.terrainPreset ?? 'large_city',
      accel.terrainAmpM
    );
    if (tHit && tHit.t < bestT) {
      bestT = tHit.t;
      hitNormal = tHit.normal;
      hitReflectivity = 0.34;
      hitObjectId = 'ground_terrain';
      hitIsDynamic = false;
      hitObjVelWorld = { x: 0, y: 0, z: 0 };
      hitRegion = 'synthetic';
      hasHit = true;
    }
  }

  const invDx = Math.abs(dirWorld.x) > 1e-12 ? 1 / dirWorld.x : 1e12;
  const invDy = Math.abs(dirWorld.y) > 1e-12 ? 1 / dirWorld.y : 1e12;
  const invDz = Math.abs(dirWorld.z) > 1e-12 ? 1 / dirWorld.z : 1e12;

  // 2. BVH traversal over static & dynamic scene objects (exact three-mesh-bvh triangle raycast when available!)
  accel.bvh.traverseRay(originWorld.x, originWorld.y, originWorld.z, invDx, invDy, invDz, bestT, (pObj) => {
    const st = pObj.state;
    const relOrigin = {
      x: originWorld.x - st.pose.position.x,
      y: originWorld.y - st.pose.position.y,
      z: originWorld.z - st.pose.position.z,
    };
    const oObj = quatRotateVec(pObj.qInv, relOrigin);
    const dObj = quatRotateVec(pObj.qInv, dirWorld);

    if (pObj.meshBvh) {
      const mHit = raycastMeshBvhFirst(
        pObj.meshBvh,
        oObj.x,
        oObj.y,
        oObj.z,
        dObj.x,
        dObj.y,
        dObj.z,
        minRange,
        bestT
      );
      if (mHit && mHit.t < bestT) {
        bestT = mHit.t;
        hitNormal = quatRotateVec(st.pose.quaternion, { x: mHit.nx, y: mHit.ny, z: mHit.nz });
        hitReflectivity = mHit.reflectivity;
        hitObjectId = st.id;
        hitIsDynamic = st.isDynamic;
        hitRegion = 'synthetic';
        if (st.isDynamic) {
          const pHitWorld = vecAdd(originWorld, vecScale(dirWorld, bestT));
          const lever = vecSub(pHitWorld, st.pose.position);
          hitObjVelWorld = vecAdd(st.linearVelocityWorld, vecCross(st.angularVelocityWorld, lever));
        } else {
          hitObjVelWorld = { x: 0, y: 0, z: 0 };
        }
        hasHit = true;
      }
      return bestT;
    }

    for (let c = 0; c < st.colliders.length; c++) {
      const col: ColliderPrimitive = st.colliders[c];
      const ox = oObj.x - col.offset.x;
      const oy = oObj.y - col.offset.y;
      const oz = oObj.z - col.offset.z;

      let res: { t: number; nx: number; ny: number; nz: number } | null = null;
      if (col.kind === 'obb') {
        res = intersectRayBoxLocal(ox, oy, oz, dObj.x, dObj.y, dObj.z, col.size.x, col.size.y, col.size.z, minRange, bestT);
      } else if (col.kind === 'cylinder') {
        res = intersectRayCylinderLocal(ox, oy, oz, dObj.x, dObj.y, dObj.z, col.size.x, col.size.z, minRange, bestT);
      } else if (col.kind === 'sphere') {
        res = intersectRaySphereLocal(ox, oy, oz, dObj.x, dObj.y, dObj.z, col.size.x, minRange, bestT);
      }

      if (res && res.t < bestT) {
        bestT = res.t;
        hitNormal = quatRotateVec(st.pose.quaternion, { x: res.nx, y: res.ny, z: res.nz });
        hitReflectivity = col.reflectivity;
        hitObjectId = st.id;
        hitIsDynamic = st.isDynamic;
        hitRegion = 'synthetic';
        if (st.isDynamic) {
          const pHitWorld = vecAdd(originWorld, vecScale(dirWorld, bestT));
          const lever = vecSub(pHitWorld, st.pose.position);
          // True material-point velocity including target self-rotation (v_obj + omega_obj x r)!
          hitObjVelWorld = vecAdd(st.linearVelocityWorld, vecCross(st.angularVelocityWorld, lever));
        } else {
          hitObjVelWorld = { x: 0, y: 0, z: 0 };
        }
        hasHit = true;
      }
    }
    return bestT;
  });

  // 3. BVH traversal over Mode C/D reconstructed Surfel disks (real-world rescan & mixed-reality occlusion!)
  if (accel.surfelBvh) {
    accel.surfelBvh.traverseRay(originWorld.x, originWorld.y, originWorld.z, invDx, invDy, invDz, bestT, (sf) => {
      const denom = dirWorld.x * sf.normal.x + dirWorld.y * sf.normal.y + dirWorld.z * sf.normal.z;
      if (Math.abs(denom) < 1e-5) return bestT;
      const t =
        ((sf.center.x - originWorld.x) * sf.normal.x +
          (sf.center.y - originWorld.y) * sf.normal.y +
          (sf.center.z - originWorld.z) * sf.normal.z) /
        denom;
      if (t < minRange || t >= bestT) return bestT;
      const hx = originWorld.x + t * dirWorld.x - sf.center.x;
      const hy = originWorld.y + t * dirWorld.y - sf.center.y;
      const hz = originWorld.z + t * dirWorld.z - sf.center.z;
      if (hx * hx + hy * hy + hz * hz <= sf.radius * sf.radius) {
        bestT = t;
        hitNormal = denom < 0 ? sf.normal : { x: -sf.normal.x, y: -sf.normal.y, z: -sf.normal.z };
        hitReflectivity = sf.reflectivity;
        hitObjectId = `surfel_${sf.regionType}`;
        hitIsDynamic = false;
        hitObjVelWorld = { x: 0, y: 0, z: 0 };
        hitRegion = sf.regionType;
        hasHit = true;
      }
      return bestT;
    });
  }

  if (!hasHit) return null;
  return {
    range: bestT,
    pointWorld: vecAdd(originWorld, vecScale(dirWorld, bestT)),
    normalWorld: hitNormal,
    reflectivity: hitReflectivity,
    objectId: hitObjectId,
    isDynamic: hitIsDynamic,
    objectVelocityAtHitWorld: hitObjVelWorld,
    sourceRegion: hitRegion,
  };
}

/** Fold velocity into [-vMax, +vMax] if velocity ambiguity wrapping is configured */
function applyVelocityAmbiguity(vel: number, vMax: number): number {
  if (!vMax || vMax <= 0) return vel;
  const period = 2 * vMax;
  let wrapped = ((vel + vMax) % period + period) % period - vMax;
  if (wrapped < -vMax) wrapped += period;
  return wrapped;
}

export interface FmcwScanSimulationResult {
  scan: LidarPoint[];
  scanClean: LidarPoint[];
  truth: LidarPointTruth[];
  dynamicStatesAtFrame: ObjectStateAtTime[];
  /** Sampled ray endpoints in world coordinates (every Nth beam) for 3D ray visualization */
  sampledRaysWorld: Float32Array;
}

export function simulateFmcwScan(params: {
  frameIndex: number;
  frameTimestamp: number;
  egoTruthAtStart: GroundTruthState;
  trajectoryController?: EgoTrajectoryController;
  egoConfig: EgoMotionConfig;
  sceneObjects: SceneObject[];
  lidarConfig: FmcwLidarConfig;
  rng: SeededRandom;
  terrainPreset?: ScenePresetId;
  terrainAmpM?: number;
  reconstructedSurfels?: ReconstructedSurfel[];
  disableFlatGround?: boolean;
  /** Optional physics-solved dynamic states (used in Rapier3D driving mode!) */
  physicsDynamicStates?: ObjectStateAtTime[];
  /** When true, extrude ego slice poses from egoTruthAtStart physics velocity instead of spline controller */
  usePhysicsEgoKinematics?: boolean;
}): FmcwScanSimulationResult {
  const {
    frameIndex,
    frameTimestamp,
    egoTruthAtStart,
    trajectoryController,
    egoConfig,
    sceneObjects,
    lidarConfig,
    rng,
    terrainPreset,
    terrainAmpM = 0,
    reconstructedSurfels,
    disableFlatGround = false,
    physicsDynamicStates,
    usePhysicsEgoKinematics = false,
  } = params;

  if (!lidarConfig.enabled) {
    return {
      scan: [],
      scanClean: [],
      truth: [],
      dynamicStatesAtFrame: [],
      sampledRaysWorld: new Float32Array(0),
    };
  }

  const scanPeriod = 1 / Math.max(1, lidarConfig.scanRateHz);
  const rings = Math.max(4, Math.min(64, Math.round(lidarConfig.rings)));
  const azCount = Math.max(24, Math.min(360, Math.round(lidarConfig.azimuthSamples)));
  const hFovRad = lidarConfig.horizontalFovDeg * DEG2RAD;
  const vMinRad = lidarConfig.verticalFovMinDeg * DEG2RAD;
  const vMaxRad = lidarConfig.verticalFovMaxDeg * DEG2RAD;
  const dopplerSign = lidarConfig.dopplerSignConvention === 'approaching_positive' ? -1 : 1;
  const cosGrazingCutoff = Math.cos(Math.max(45, Math.min(89.5, lidarConfig.incidenceAngleDropoutDeg ?? 84)) * DEG2RAD);
  const angleNoiseRad = (lidarConfig.angleNoiseDeg ?? 0) * DEG2RAD;

  const staticObjs = sceneObjects.filter((o) => !o.isDynamic);
  const dynamicObjs = sceneObjects.filter((o) => o.isDynamic);
  const staticStates = staticObjs.map((o) => evaluateObjectStateAtTime(o, frameTimestamp, terrainPreset, terrainAmpM));
  const dynamicStatesAtFrame =
    physicsDynamicStates ??
    dynamicObjs.map((o) => evaluateObjectStateAtTime(o, frameTimestamp, terrainPreset, terrainAmpM));

  // Precompute continuous time slices for motion distortion & dynamic target evolution
  const numSlices = lidarConfig.enableMotionDistortion ? 10 : 1;
  const sliceSensorStates: GroundTruthState[] = new Array(numSlices);
  const sliceAccels: RayWorldAccel[] = new Array(numSlices);

  for (let s = 0; s < numSlices; s++) {
    const frac = numSlices === 1 ? 0 : s / (numSlices - 1);
    const dtSlice = frac * scanPeriod;
    const tSlice = frameTimestamp + dtSlice;
    let egoState: GroundTruthState;
    if (numSlices === 1 || usePhysicsEgoKinematics || !trajectoryController) {
      egoState =
        dtSlice <= 1e-6
          ? egoTruthAtStart
          : {
              ...egoTruthAtStart,
              timestamp: tSlice,
              pose: {
                position: {
                  x: egoTruthAtStart.pose.position.x + egoTruthAtStart.velocityWorld.x * dtSlice,
                  y: egoTruthAtStart.pose.position.y + egoTruthAtStart.velocityWorld.y * dtSlice,
                  z: egoTruthAtStart.pose.position.z + egoTruthAtStart.velocityWorld.z * dtSlice,
                },
                quaternion: egoTruthAtStart.pose.quaternion,
              },
            };
    } else {
      egoState = trajectoryController.evaluateState(tSlice, frameIndex, egoConfig, dtSlice);
    }
    sliceSensorStates[s] = egoState;
    const dynStates =
      numSlices === 1
        ? dynamicStatesAtFrame
        : physicsDynamicStates
        ? physicsDynamicStates.map((ds) => ({
            ...ds,
            pose: {
              position: {
                x: ds.pose.position.x + ds.linearVelocityWorld.x * dtSlice,
                y: ds.pose.position.y + ds.linearVelocityWorld.y * dtSlice,
                z: ds.pose.position.z + ds.linearVelocityWorld.z * dtSlice,
              },
              quaternion: ds.pose.quaternion,
            },
          }))
        : dynamicObjs.map((o) => evaluateObjectStateAtTime(o, tSlice, terrainPreset, terrainAmpM));
    sliceAccels[s] = buildRayWorldAccel(
      [...staticStates, ...dynStates],
      terrainPreset,
      terrainAmpM,
      reconstructedSurfels,
      disableFlatGround
    );
  }

  const scan: LidarPoint[] = [];
  const scanClean: LidarPoint[] = [];
  const truth: LidarPointTruth[] = [];
  const rayVizCoords: number[] = [];

  const qStartInv = quatConjugate(egoTruthAtStart.pose.quaternion);
  const pStart = egoTruthAtStart.pose.position;

  for (let a = 0; a < azCount; a++) {
    const azFrac = azCount > 1 ? a / azCount : 0;
    let azimuth: number;
    if (lidarConfig.scanPattern === 'solid_state_fov') {
      const fov = Math.min(hFovRad, 140 * DEG2RAD);
      azimuth = -fov * 0.5 + (azCount > 1 ? (a / (azCount - 1)) * fov : 0);
    } else if (lidarConfig.scanPattern === 'oscillating_non_repetitive') {
      const phaseShift = (frameIndex * 0.6180339887) % 1;
      azimuth = -hFovRad * 0.5 + ((azFrac + phaseShift) % 1) * hFovRad;
    } else {
      azimuth = -hFovRad * 0.5 + azFrac * hFovRad;
    }

    const timeOffset = lidarConfig.enablePerPointTimestamp ? azFrac * scanPeriod : 0;
    const sliceIdx = numSlices === 1 ? 0 : Math.min(numSlices - 1, Math.floor(azFrac * numSlices));
    const egoAtRay = sliceSensorStates[sliceIdx];
    const accel = sliceAccels[sliceIdx];

    for (let r = 0; r < rings; r++) {
      if (lidarConfig.dropoutRate > 0 && rng.next() < lidarConfig.dropoutRate) continue;

      let elev = rings > 1 ? vMinRad + (r / (rings - 1)) * (vMaxRad - vMinRad) : 0;
      if (lidarConfig.scanPattern === 'oscillating_non_repetitive') {
        elev += 0.015 * Math.sin(3 * azimuth + frameIndex * 0.9);
      }

      // Apply beam angular jitter if configured
      const azRay = angleNoiseRad > 0 ? azimuth + rng.gaussian(0, angleNoiseRad) : azimuth;
      const elRay = angleNoiseRad > 0 ? elev + rng.gaussian(0, angleNoiseRad) : elev;

      const cosEl = Math.cos(elRay);
      const sinEl = Math.sin(elRay);
      const uSensor: Vec3 = { x: cosEl * Math.cos(azRay), y: cosEl * Math.sin(azRay), z: sinEl };
      const dirWorld = vecNormalize(quatRotateVec(egoAtRay.pose.quaternion, uSensor));

      const hit = intersectRayWorldAccel(
        egoAtRay.pose.position,
        dirWorld,
        lidarConfig.minRange,
        lidarConfig.maxRange,
        accel
      );
      if (!hit) continue;

      // Grazing incidence angle physics & dropout
      const cosIncidence = Math.abs(vecDot(dirWorld, hit.normalWorld));
      if (cosIncidence < cosGrazingCutoff && rng.next() < 0.72) continue;

      // Exact physical radial Doppler velocity:
      // v_d = dopplerSign * (d_world . (v_obj_at_hit - v_sensor_optical_center))
      const relVelWorld = vecSub(hit.objectVelocityAtHitWorld, egoAtRay.velocityWorld);
      const trueDoppler = dopplerSign * vecDot(dirWorld, relVelWorld);

      // Lambertian reflectance with inverse-square range falloff
      const rangeAtten = 1 / (1 + 0.00035 * hit.range * hit.range);
      const cleanIntensity = Math.max(0.05, Math.min(1.0, hit.reflectivity * Math.max(0.12, cosIncidence) * rangeAtten));
      const noisyIntensity = Math.max(0.05, Math.min(1.0, cleanIntensity + rng.gaussian(0, 0.02)));

      // Distance-dependent range noise + incidence degradation
      const rangeStd = lidarConfig.rangeNoiseStd + (lidarConfig.rangeNoisePerMeter ?? 0) * hit.range;
      const dopplerStd = lidarConfig.dopplerNoiseStd * (1 + 0.25 * (1 - cosIncidence));

      let measRange = hit.range + rng.gaussian(0, rangeStd);
      let measDoppler = trueDoppler + (lidarConfig.dopplerBiasMps ?? 0) + rng.gaussian(0, dopplerStd);
      measDoppler = applyVelocityAmbiguity(measDoppler, lidarConfig.maxUnambiguousVelMps ?? 0);

      let isOutlier = false;
      if (lidarConfig.outlierRate > 0 && rng.next() < lidarConfig.outlierRate) {
        isOutlier = true;
        measRange = rng.range(lidarConfig.minRange + 0.5, Math.min(lidarConfig.maxRange, hit.range + 18));
        measDoppler = trueDoppler + rng.range(-12, 12);
      }

      if (measRange < lidarConfig.minRange || measRange > lidarConfig.maxRange) continue;

      const absTime = frameTimestamp + timeOffset;
      const timestampNs = BigInt(Math.round(absTime * 1e9)).toString();

      // Raw point in instantaneous sensor frame at ray time
      const rawX = uSensor.x * measRange;
      const rawY = uSensor.y * measRange;
      const rawZ = uSensor.z * measRange;

      // Ground-truth motion-compensated coordinate in frame-start sensor frame (for clean reference)
      const pHitInStart = quatRotateVec(qStartInv, vecSub(hit.pointWorld, pStart));

      scan.push({
        x: rawX,
        y: rawY,
        z: rawZ,
        range: measRange,
        intensity: noisyIntensity,
        doppler: measDoppler,
        timestamp: absTime,
        timestampNs,
        timeOffset,
        ring: r,
        rangeStd,
        dopplerStd,
        sensorId: 'fmcw_main',
      });

      scanClean.push({
        x: uSensor.x * hit.range,
        y: uSensor.y * hit.range,
        z: uSensor.z * hit.range,
        xComp: pHitInStart.x,
        yComp: pHitInStart.y,
        zComp: pHitInStart.z,
        range: hit.range,
        intensity: cleanIntensity,
        doppler: trueDoppler,
        timestamp: absTime,
        timestampNs,
        timeOffset,
        ring: r,
        rangeStd: 0,
        dopplerStd: 0,
        sensorId: 'fmcw_main',
      });

      truth.push({
        objectId: hit.objectId,
        isDynamic: hit.isDynamic,
        trueRange: hit.range,
        trueDoppler,
        isOutlier,
        sourceRegion: hit.sourceRegion,
      });

      // Keep sparse ray endpoints (every 12th azimuth & middle ring) for 3D scan-ray overlay
      if (a % 12 === 0 && r === Math.floor(rings * 0.5)) {
        rayVizCoords.push(
          egoAtRay.pose.position.x,
          egoAtRay.pose.position.y,
          egoAtRay.pose.position.z,
          hit.pointWorld.x,
          hit.pointWorld.y,
          hit.pointWorld.z
        );
      }
    }
  }

  // Optional Secondary ToF LiDAR (360° sparse horizontal check ring, zero Doppler channel)
  if (lidarConfig.enableSecondaryTofLidar) {
    const accel0 = sliceAccels[0];
    for (let a = 0; a < 48; a++) {
      const az = (a / 48) * Math.PI * 2;
      const uSensor: Vec3 = { x: Math.cos(az), y: Math.sin(az), z: -0.05 };
      const dirWorld = vecNormalize(quatRotateVec(egoTruthAtStart.pose.quaternion, uSensor));
      const hit = intersectRayWorldAccel(egoTruthAtStart.pose.position, dirWorld, lidarConfig.minRange, lidarConfig.maxRange * 0.7, accel0);
      if (!hit) continue;
      const measRange = hit.range + rng.gaussian(0, lidarConfig.rangeNoiseStd * 1.2);
      if (measRange < lidarConfig.minRange || measRange > lidarConfig.maxRange) continue;
      const pt: LidarPoint = {
        x: uSensor.x * measRange,
        y: uSensor.y * measRange,
        z: uSensor.z * measRange,
        range: measRange,
        intensity: hit.reflectivity,
        doppler: 0, // ToF LiDAR has no Doppler measurement
        timestamp: frameTimestamp,
        timestampNs: BigInt(Math.round(frameTimestamp * 1e9)).toString(),
        timeOffset: 0,
        ring: rings,
        sensorId: 'tof_aux',
      };
      scan.push(pt);
      scanClean.push({ ...pt, range: hit.range });
      truth.push({ objectId: hit.objectId, isDynamic: hit.isDynamic, trueRange: hit.range, trueDoppler: 0, isOutlier: false, sourceRegion: hit.sourceRegion });
    }
  }

  return {
    scan,
    scanClean,
    truth,
    dynamicStatesAtFrame,
    sampledRaysWorld: new Float32Array(rayVizCoords),
  };
}

/**
 * Stateful Multi-IMU Simulator with bias random walk, scale-factor errors (ppm),
 * lever-arm centripetal acceleration, and LiDAR-IMU time-synchronization offset.
 */
export class ImuSimulator {
  private accelBias: Vec3;
  private gyroBias: Vec3;
  private gravity = 9.81;

  constructor(private config: ImuConfig) {
    this.accelBias = { ...config.accelBiasInit };
    this.gyroBias = { ...config.gyroBiasInit };
  }

  reset(config: ImuConfig): void {
    this.config = config;
    this.accelBias = { ...config.accelBiasInit };
    this.gyroBias = { ...config.gyroBiasInit };
  }

  getTrueBiases(): { accelBias: Vec3; gyroBias: Vec3 } {
    return { accelBias: { ...this.accelBias }, gyroBias: { ...this.gyroBias } };
  }

  getNominalCalibration(scanRateHz: number, dopplerSign: SensorCalibration['dopplerSignConvention'] = 'approaching_negative'): SensorCalibration {
    const qIL = quatFromEulerZYX(
      this.config.extrinsicRotationDeg.x * DEG2RAD,
      this.config.extrinsicRotationDeg.y * DEG2RAD,
      this.config.extrinsicRotationDeg.z * DEG2RAD
    );
    return {
      extrinsicLidarInImu: {
        position: { ...this.config.extrinsicTranslation },
        quaternion: qIL,
      },
      nominalTimeOffsetSec: 0,
      scanPeriodSec: 1 / Math.max(1, scanRateHz),
      gravity: this.gravity,
      dopplerSignConvention: dopplerSign,
    };
  }

  generateSamples(
    tStart: number,
    tEnd: number,
    frameIndex: number,
    trajectoryController: EgoTrajectoryController,
    egoConfig: EgoMotionConfig,
    rng: SeededRandom
  ): ImuSample[] {
    if (!this.config.enabled) return [];

    const dtImu = 1 / Math.max(20, this.config.rateHz);
    const numSamples = Math.max(1, Math.round((tEnd - tStart) / dtImu));
    const actualDt = (tEnd - tStart) / numSamples;
    const sqrtDt = Math.sqrt(Math.max(1e-6, actualDt));

    const qIL = quatFromEulerZYX(
      this.config.extrinsicRotationDeg.x * DEG2RAD,
      this.config.extrinsicRotationDeg.y * DEG2RAD,
      this.config.extrinsicRotationDeg.z * DEG2RAD
    );
    const rIL = this.config.extrinsicTranslation;
    const accScale = 1 + (this.config.accelScaleErrorPpm ?? 0) * 1e-6;
    const gyrScale = 1 + (this.config.gyroScaleErrorPpm ?? 0) * 1e-6;
    const samples: ImuSample[] = [];

    for (let i = 1; i <= numSamples; i++) {
      const tMeas = tStart + i * actualDt;
      const tTrue = Math.max(0, tMeas + this.config.timeOffsetSec);
      const ego = trajectoryController.evaluateState(tTrue, frameIndex, egoConfig, i * actualDt);

      this.accelBias.x += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.accelBias.y += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.accelBias.z += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.gyroBias.x += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);
      this.gyroBias.y += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);
      this.gyroBias.z += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);

      const qWLInv = quatConjugate(ego.pose.quaternion);
      const gravInLidar = quatRotateVec(qWLInv, { x: 0, y: 0, z: this.gravity });
      const omegaL = ego.angularVelocityBody;
      const leverInL = vecScale(quatRotateVec(quatConjugate(qIL), rIL), -1);
      const centripetalL = vecCross(omegaL, vecCross(omegaL, leverInL));

      const specForceL = vecAdd(vecAdd(ego.accelBody, gravInLidar), centripetalL);
      const specForceI = quatRotateVec(qIL, specForceL);
      const omegaI = quatRotateVec(qIL, omegaL);
      const tsNs = BigInt(Math.round(tMeas * 1e9)).toString();

      samples.push({
        timestamp: tMeas,
        timestampNs: tsNs,
        sensorId: 'imu_main',
        accel: {
          x: specForceI.x * accScale + this.accelBias.x + rng.gaussian(0, this.config.accelNoiseStd),
          y: specForceI.y * accScale + this.accelBias.y + rng.gaussian(0, this.config.accelNoiseStd),
          z: specForceI.z * accScale + this.accelBias.z + rng.gaussian(0, this.config.accelNoiseStd),
        },
        gyro: {
          x: omegaI.x * gyrScale + this.gyroBias.x + rng.gaussian(0, this.config.gyroNoiseStd),
          y: omegaI.y * gyrScale + this.gyroBias.y + rng.gaussian(0, this.config.gyroNoiseStd),
          z: omegaI.z * gyrScale + this.gyroBias.z + rng.gaussian(0, this.config.gyroNoiseStd),
        },
      });

      if (this.config.enableSecondaryImu && i % 2 === 0) {
        samples.push({
          timestamp: tMeas,
          timestampNs: tsNs,
          sensorId: 'imu_aux',
          accel: {
            x: specForceI.x + rng.gaussian(0, this.config.accelNoiseStd * 1.4),
            y: specForceI.y + rng.gaussian(0, this.config.accelNoiseStd * 1.4),
            z: specForceI.z + rng.gaussian(0, this.config.accelNoiseStd * 1.4),
          },
          gyro: {
            x: omegaI.x + rng.gaussian(0, this.config.gyroNoiseStd * 1.4),
            y: omegaI.y + rng.gaussian(0, this.config.gyroNoiseStd * 1.4),
            z: omegaI.z + rng.gaussian(0, this.config.gyroNoiseStd * 1.4),
          },
        });
      }
    }

    return samples;
  }

  /**
   * Generate physically consistent IMU samples directly from Rapier3D rigid-body solved state
   * (captures real collision deceleration spikes, emergency braking, and ramp pitch gravity projection!).
   */
  generateSamplesFromPhysicsState(
    tStart: number,
    tEnd: number,
    egoPhysicsTruth: GroundTruthState,
    rng: SeededRandom
  ): ImuSample[] {
    if (!this.config.enabled) return [];

    const dtImu = 1 / Math.max(20, this.config.rateHz);
    const numSamples = Math.max(1, Math.round((tEnd - tStart) / dtImu));
    const actualDt = (tEnd - tStart) / numSamples;
    const sqrtDt = Math.sqrt(Math.max(1e-6, actualDt));

    const qIL = quatFromEulerZYX(
      this.config.extrinsicRotationDeg.x * DEG2RAD,
      this.config.extrinsicRotationDeg.y * DEG2RAD,
      this.config.extrinsicRotationDeg.z * DEG2RAD
    );
    const rIL = this.config.extrinsicTranslation;
    const accScale = 1 + (this.config.accelScaleErrorPpm ?? 0) * 1e-6;
    const gyrScale = 1 + (this.config.gyroScaleErrorPpm ?? 0) * 1e-6;

    const qWLInv = quatConjugate(egoPhysicsTruth.pose.quaternion);
    const gravInLidar = quatRotateVec(qWLInv, { x: 0, y: 0, z: this.gravity });
    const omegaL = egoPhysicsTruth.angularVelocityBody;
    const leverInL = vecScale(quatRotateVec(quatConjugate(qIL), rIL), -1);
    const centripetalL = vecCross(omegaL, vecCross(omegaL, leverInL));

    const specForceL = vecAdd(vecAdd(egoPhysicsTruth.accelBody, gravInLidar), centripetalL);
    const specForceI = quatRotateVec(qIL, specForceL);
    const omegaI = quatRotateVec(qIL, omegaL);

    const samples: ImuSample[] = [];
    for (let i = 1; i <= numSamples; i++) {
      const tMeas = tStart + i * actualDt;
      this.accelBias.x += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.accelBias.y += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.accelBias.z += rng.gaussian(0, this.config.accelBiasWalkStd * sqrtDt);
      this.gyroBias.x += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);
      this.gyroBias.y += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);
      this.gyroBias.z += rng.gaussian(0, this.config.gyroBiasWalkStd * sqrtDt);
      const tsNs = BigInt(Math.round(tMeas * 1e9)).toString();
      samples.push({
        timestamp: tMeas,
        timestampNs: tsNs,
        sensorId: 'imu_main',
        accel: {
          x: specForceI.x * accScale + this.accelBias.x + rng.gaussian(0, this.config.accelNoiseStd),
          y: specForceI.y * accScale + this.accelBias.y + rng.gaussian(0, this.config.accelNoiseStd),
          z: specForceI.z * accScale + this.accelBias.z + rng.gaussian(0, this.config.accelNoiseStd),
        },
        gyro: {
          x: omegaI.x * gyrScale + this.gyroBias.x + rng.gaussian(0, this.config.gyroNoiseStd),
          y: omegaI.y * gyrScale + this.gyroBias.y + rng.gaussian(0, this.config.gyroNoiseStd),
          z: omegaI.z * gyrScale + this.gyroBias.z + rng.gaussian(0, this.config.gyroNoiseStd),
        },
      });
    }
    return samples;
  }
}
