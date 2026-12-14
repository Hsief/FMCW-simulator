/**
 * Independent 3D Rigid-Body Physics Engine powered by `@dimforge/rapier3d-compat` (WASM).
 *
 * Architecture guarantees:
 * 1. ROS REP-103 Z-up coordinate system (gravity = [0, 0, -9.81] m/s²), matching Three.js & LiDAR/SLAM.
 * 2. Fixed-timestep simulation (120 Hz default) completely decoupled from render FPS and LiDAR scan rate.
 * 3. Continuous Collision Detection (CCD) enabled on ego vehicle, ego UAV, and dynamic traffic vehicles
 *    to prevent high-speed tunneling through thin walls or guardrails.
 * 4. Exact Rapier Trimesh colliders for complex passable geometry (overpass bridges with ramps & underpasses,
 *    hollow tunnels, imported GLTF/OBJ models) and compound colliders for multi-part structures.
 * 5. Ego vehicle and dynamic traffic vehicles are driven purely by physical forces/torques solved by Rapier —
 *    NEVER by directly teleporting coordinates!
 * 6. Velocity-lookahead static chunk streaming so high-speed vehicles never cross chunk boundaries into
 *    unloaded colliders.
 */

import { sampleTrack } from './timedTrack';
import { hillRoute, isHillSite } from './hillSites';
import { sampleUrbanRoute } from './urbanTraffic';
import { isXLSite, XL_SITES } from './xlSites';
import { CARRIER_PRESETS, physicsMount, spawnHeight } from './carriers';
import {
  compactDrive, dynamicsLimits, GaitState, multicopterControl,
  steeringRate, tireContact, type DynamicsLimits,
} from './carrierDynamics';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  quatConjugate,
  quatFromEulerZYX,
  quatMultiply,
  quatNormalize,
  quatRotateVec,
  vecCross,
  vecAdd,
  vecDot,
  vecNorm,
  vecNormalize,
  vecSub,
} from './math';
import type {
  CarrierType,
  DrivingInputState,
  GroundTruthState,
  ObjectStateAtTime,
  PhysicsColliderDebugItem,
  PhysicsCollisionEvent,
  PhysicsTelemetry,
  Pose6D,
  Quat,
  SceneObject,
  ScenePresetId,
  UavCollisionMode,
  Vec3,
} from './types';
import { evaluateTerrainHeight, type WorldChunkManager } from './world';

let rapierInitPromise: Promise<void> | null = null;
let rapierReady = false;

/** Initialize `@dimforge/rapier3d-compat` WASM module once (works in both Node.js & Browser). */
export async function initRapierPhysics(): Promise<void> {
  if (rapierReady) return;
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => {
      rapierReady = true;
    });
  }
  await rapierInitPromise;
}

export function isRapierPhysicsReady(): boolean {
  return rapierReady;
}

export function createZeroDrivingInput(): DrivingInputState {
  return {
    throttle: 0,
    brake: 0,
    reverse: 0,
    steer: 0,
    handbrake: false,
    ascend: 0,
    descend: 0,
  };
}

interface StaticBodyRecord {
  id: string;
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  debugItems: PhysicsColliderDebugItem[];
  chunkKey?: string;
  signature: string;
}

function staticObjSignature(obj: SceneObject): string {
  return `${obj.position.x.toFixed(3)},${obj.position.y.toFixed(3)},${obj.position.z.toFixed(3)},${obj.dimensions.x.toFixed(3)},${obj.dimensions.y.toFixed(3)},${obj.dimensions.z.toFixed(3)},${obj.rotationEuler.x.toFixed(3)},${obj.rotationEuler.y.toFixed(3)},${obj.rotationEuler.z.toFixed(3)}`;
}

interface DynamicActorRecord {
  obj: SceneObject;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  halfExtents: Vec3;
  baseSpeed: number;
  startPos: Vec3;
  dirVec: Vec3;
  patrolRange: number;
}

export interface PhysicsWorldOptions {
  fixedDt?: number; // default 1 / 120 s
  carrierType?: CarrierType;
  uavCollisionMode?: UavCollisionMode;
  sensorMountOffset?: Vec3; // LiDAR optical center relative to the Rapier body COM
  terrainPreset?: ScenePresetId;
  terrainAmpM?: number;
  enableGroundPlane?: boolean;
  dynamics?: Partial<DynamicsLimits>;
}

/**
 * Full 3D Rigid-Body Physics World Manager (Rapier3D).
 */
export class PhysicsWorldManager {
  public readonly fixedDt: number;
  private world: RAPIER.World;
  private carrierType: CarrierType;
  private uavCollisionMode: UavCollisionMode;
  private sensorMountOffset: Vec3;
  private terrainPreset: ScenePresetId;
  private terrainAmpM: number;

  private groundBody: RAPIER.RigidBody | null = null;
  private terrainPatchBody: RAPIER.RigidBody | null = null;
  private lastTerrainCenter: { x: number; y: number } | null = null;

  private egoBody!: RAPIER.RigidBody;
  private egoCollider!: RAPIER.Collider;
  private egoHalfExtents: Vec3 = { x: 2.2, y: 0.95, z: 0.62 };
  private egoMassKg = 1650;
  readonly dynamics: Readonly<DynamicsLimits>;
  private gait = new GaitState();
  private collectiveN = 0;

  private staticBodies = new Map<string, StaticBodyRecord>();
  private siteDecks = new Set<number>();
  private dynamicActors = new Map<string, DynamicActorRecord>();
  private colliderHandleToId = new Map<number, string>();

  // Runtime state & telemetry
  private simTime = 0;
  private accumulator = 0;
  private steeringAngleRad = 0;
  private grounded = true;
  private uavCrashed = false;
  private uavAborted = false;
  private collisionEventSeq = 1;
  private totalCollisions = 0;
  private maxPenetrationM = 0;
  private recentCollisions: PhysicsCollisionEvent[] = [];
  private latestContactPoints: Vec3[] = [];
  private frameContactPoints: Vec3[] = [];
  private lastStepTimeMs = 0;
  private loadedChunkCount = 0;

  // Acceleration tracking across substeps (captures true collision / hard braking IMU spikes!)
  private lastAccelWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private peakFrameAccelWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private peakFrameAccelMag = 0;

  constructor(options: PhysicsWorldOptions = {}) {
    if (!rapierReady) {
      throw new Error('Rapier3D WASM not initialized. Call await initRapierPhysics() before constructing PhysicsWorldManager.');
    }
    this.fixedDt = options.fixedDt ?? 1 / 120;
    if (!Number.isFinite(this.fixedDt) || this.fixedDt <= 0) throw new RangeError('Invalid physics timestep');
    this.dynamics = dynamicsLimits(options.dynamics);
    this.carrierType = options.carrierType ?? 'vehicle';
    this.uavCollisionMode = options.uavCollisionMode ?? 'stop';
    this.terrainPreset = options.terrainPreset ?? 'large_city';
    this.terrainAmpM = options.terrainAmpM ?? 0;
    this.sensorMountOffset = options.sensorMountOffset ?? physicsMount(this.carrierType);

    this.world = new RAPIER.World({ x: 0.0, y: 0.0, z: -9.81 });
    this.world.timestep = this.fixedDt;

    if (options.enableGroundPlane !== false) {
      this.createFlatGroundPlane();
    }

    this.spawnEgo({ x: 0, y: 0, z: spawnHeight(this.carrierType, this.terrainPreset, 12) }, 0);
  }

  dispose(): void {
    this.siteDecks.clear();
    this.staticBodies.clear();
    this.dynamicActors.clear();
    this.colliderHandleToId.clear();
    this.world.free();
  }

  private createFlatGroundPlane(): void {
    if (this.groundBody) {
      this.world.removeRigidBody(this.groundBody);
      this.groundBody = null;
    }
    // Thick static ground slab whose top surface lies cleanly at z = 0.0 m
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, -1.0);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(25000, 25000, 1.0)
      .setFriction(0.75)
      .setRestitution(0.02);
    const col = this.world.createCollider(colDesc, body);
    this.colliderHandleToId.set(col.handle, 'ground_plane');
    this.groundBody = body;
  }

  /** Build/update local terrain trimesh patch for mountain/forest/uav scenes so vehicles & UAVs collide with real hills */
  public syncTerrainPatch(center: Vec3): void {
    if (this.terrainAmpM <= 0.05) return;
    if (
      this.lastTerrainCenter &&
      Math.hypot(center.x - this.lastTerrainCenter.x, center.y - this.lastTerrainCenter.y) < 35
    ) {
      return;
    }
    this.lastTerrainCenter = { x: center.x, y: center.y };

    if (this.groundBody) {
      this.world.removeRigidBody(this.groundBody);
      this.groundBody = null;
    }
    if (this.terrainPatchBody) {
      this.world.removeRigidBody(this.terrainPatchBody);
      this.terrainPatchBody = null;
    }

    const halfSize = 140;
    const segs = 56;
    const step = (halfSize * 2) / segs;
    const ox = Math.round(center.x / 20) * 20;
    const oy = Math.round(center.y / 20) * 20;
    const verts = new Float32Array((segs + 1) * (segs + 1) * 3);
    const indices = new Uint32Array(segs * segs * 6);

    let vi = 0;
    for (let iy = 0; iy <= segs; iy++) {
      for (let ix = 0; ix <= segs; ix++) {
        const wx = ox - halfSize + ix * step;
        const wy = oy - halfSize + iy * step;
        const wz = evaluateTerrainHeight(this.terrainPreset, wx, wy, this.terrainAmpM);
        verts[vi++] = wx;
        verts[vi++] = wy;
        verts[vi++] = wz;
      }
    }
    let ii = 0;
    const stride = segs + 1;
    for (let iy = 0; iy < segs; iy++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iy * stride + ix;
        const b = a + 1;
        const c = (iy + 1) * stride + ix;
        const d = c + 1;
        indices[ii++] = a;
        indices[ii++] = b;
        indices[ii++] = d;
        indices[ii++] = a;
        indices[ii++] = d;
        indices[ii++] = c;
      }
    }

    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, indices).setFriction(0.75).setRestitution(0.02),
      body
    );
    this.colliderHandleToId.set(col.handle, 'terrain_heightfield');
    this.terrainPatchBody = body;
  }

  public setCarrierType(carrierType: CarrierType, uavCollisionMode?: UavCollisionMode): void {
    const pos = this.egoBody ? this.getEgoBodyPose().position : { x: 0, y: 0, z: 1.0 };
    const q = this.egoBody ? this.getEgoBodyPose().quaternion : { x: 0, y: 0, z: 0, w: 1 };
    const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
    this.carrierType = carrierType;
    if (uavCollisionMode) this.uavCollisionMode = uavCollisionMode;
    this.sensorMountOffset = physicsMount(carrierType);
    const floor = evaluateTerrainHeight(this.terrainPreset, pos.x, pos.y, this.terrainAmpM);
    const spawnZ = floor + spawnHeight(carrierType, this.terrainPreset, Math.max(pos.z - floor, 8));
    this.spawnEgo({ x: pos.x, y: pos.y, z: spawnZ }, yaw);
  }

  public setUavCollisionMode(mode: UavCollisionMode): void {
    this.uavCollisionMode = mode;
    if (this.carrierType === 'uav' && this.egoCollider) {
      this.egoCollider.setRestitution(mode === 'bounce' ? 0.62 : 0.08);
    }
  }

  /** Spawn or reset the dynamic Ego carrier rigid body with CCD enabled */
  public spawnEgo(position: Vec3, yawRad = 0, initialLinVel: Vec3 = { x: 0, y: 0, z: 0 }): void {
    if (this.egoBody) {
      this.colliderHandleToId.delete(this.egoCollider.handle);
      this.world.removeRigidBody(this.egoBody);
    }

    if (this.terrainAmpM > 0.05) {
      this.syncTerrainPatch(position);
    }

    let q = quatFromEulerZYX(0, 0, yawRad);
    if (this.carrierType === 'vehicle' && isHillSite(this.terrainPreset)) {
      // Initialize on the local road plane so the nose does not intersect
      // the upslope. All subsequent attitudes come from integrated torques.
      let nearest = 6;
      for (const p of hillRoute(this.terrainPreset)) {
        const d = Math.hypot(p.x-position.x, p.y-position.y);
        if (d >= nearest) continue;
        nearest = d;
        const angle = yawRad - Math.atan2(p.ty,p.tx);
        const g = p.grade * Math.cos(angle) + p.bank * Math.sin(angle);
        const b = p.bank * Math.cos(angle) - p.grade * Math.sin(angle);
        q = quatFromEulerZYX(Math.atan(b / Math.hypot(1,g)), -Math.atan(g), yawRad);
      }
    }
    const profile = CARRIER_PRESETS[this.carrierType];
    this.egoHalfExtents = { ...profile.half };
    this.egoMassKg = profile.mass;
    const suspended = this.carrierType === 'vehicle' && isHillSite(this.terrainPreset);
    this.gait = new GaitState();
    this.collectiveN = this.egoMassKg * 9.81;
    if (this.carrierType === 'uav') {
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(q)
        .setLinvel(initialLinVel.x, initialLinVel.y, initialLinVel.z)
        .setLinearDamping(0.45)
        .setAngularDamping(3.5)
        .setCcdEnabled(true);
      this.egoBody = this.world.createRigidBody(bodyDesc);
      const colDesc = RAPIER.ColliderDesc.roundCuboid(profile.half.x - .05, profile.half.y - .05, profile.half.z - .05, .05)
        .setMass(this.egoMassKg)
        .setFriction(0.35)
        .setRestitution(this.uavCollisionMode === 'bounce' ? 0.62 : 0.08);
      this.egoCollider = this.world.createCollider(colDesc, this.egoBody);
    } else {
      // Compact ground platforms use an upright proxy. For the backpack
      // and handheld this includes the implicit operator's occupied space.
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(q)
        .setLinvel(initialLinVel.x, initialLinVel.y, initialLinVel.z)
        .setLinearDamping(0.12)
        // The angular servo already damps yaw-rate error. The historical
        // 2.6 s^-1 passive term prevents the XL car taking the 12 m corners.
        // Leave compact carriers and pre-XL recording physics unchanged.
        .setAngularDamping(suspended || (this.carrierType === 'vehicle' && isXLSite(this.terrainPreset)) ? .35 : 2.6)
        .setCcdEnabled(true);
      if (this.carrierType !== 'vehicle') bodyDesc.enabledRotations(false, false, true);
      this.egoBody = this.world.createRigidBody(bodyDesc);
      const rBorder = this.carrierType === 'vehicle' ? .14 : .055;
      // An upright person's support should not depend on the yaw of four
      // proxy corners. Align Rapier's Y-axis capsule with the vertical.
      const radius = Math.max(profile.half.x, profile.half.y);
      const human = this.carrierType === 'handheld' || this.carrierType === 'backpack';
      if (human) this.egoHalfExtents = { x: radius, y: radius, z: profile.half.z };
      // On graded roads spring-loaded wheel contacts carry the vehicle.
      // The CCD hull retains the same roof and footprint with 16 cm of
      // clearance underneath. The mass centre and optical mount stay fixed.
      const lift = suspended ? .08 : 0;
      const shape = human
        ? RAPIER.ColliderDesc.capsule(profile.half.z - radius, radius)
            .setRotation(quatFromEulerZYX(Math.PI / 2, 0, 0))
        : RAPIER.ColliderDesc.roundCuboid(
            this.egoHalfExtents.x - rBorder,
            this.egoHalfExtents.y - rBorder,
            this.egoHalfExtents.z - rBorder - lift,
            rBorder
          );
      const colDesc = shape
        .setMass(this.egoMassKg)
        .setFriction(0.02) // Low belly sliding friction; real tire traction/braking/cornering come from wheel-ray forces!
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.08);
      if (suspended) {
        // Principal moments of the original uniform cuboid, in kg m².
        const {x,y,z} = profile.half, m = profile.mass;
        colDesc.setTranslation(0, 0, lift).setMassProperties(m, {x:0,y:0,z:-lift}, {
          x: m * (y*y + z*z)/3, y: m * (x*x + z*z)/3, z: m * (x*x + y*y)/3,
        }, {x:0, y:0, z:0, w:1});
      }
      this.egoCollider = this.world.createCollider(colDesc, this.egoBody);
    }

    this.colliderHandleToId.set(this.egoCollider.handle, 'ego_carrier');
    this.steeringAngleRad = 0;
    this.uavCrashed = false;
    this.uavAborted = false;
    this.lastAccelWorld = { x: 0, y: 0, z: 0 };
    this.peakFrameAccelWorld = { x: 0, y: 0, z: 0 };
    this.peakFrameAccelMag = 0;
  }

  /** Set Ego velocity directly ONLY for initial test setup (never used for locomotion!) */
  public setEgoInitialVelocity(v: Vec3): void {
    this.egoBody.setLinvel(v, true);
  }

  /** Register a static SceneObject (uses exact Rapier Trimesh when `triMeshData` is present, else compound primitives) */
  public addStaticObject(obj: SceneObject): void {
    if (this.staticBodies.has(obj.id)) return;
    const q = quatFromEulerZYX(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z);
    const bodyDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(obj.position.x, obj.position.y, obj.position.z)
      .setRotation(q);
    const body = this.world.createRigidBody(bodyDesc);
    const colliders: RAPIER.Collider[] = [];
    const debugItems: PhysicsColliderDebugItem[] = [];

    if (obj.triMeshData && obj.triMeshData.vertices.length >= 9 && obj.triMeshData.indices.length >= 3) {
      const { vertices, indices } = obj.triMeshData;
      let faces = indices;
      const preset = this.terrainPreset;
      if (isXLSite(preset) && obj.importedAssetId === preset + '_web_v1') {
        // The district contract supplies one bounded, level 320 mm slab.
        // Use its analytic solid for contact, and keep the exact triangle
        // surfaces of all raised obstacles. Thin paint stays in the optical
        // mesh. Its 0–2 mm relief does not act as a curb on the chassis.
        const { width, length } = XL_SITES[preset];
        const deck = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(width/2, length/2, .16)
            .setTranslation(0,0,-.16).setFriction(.65).setRestitution(.05), body);
        colliders.push(deck);
        this.colliderHandleToId.set(deck.handle, obj.id);
        this.siteDecks.add(deck.handle);
        debugItems.push({
          id: obj.id + '_deck', kind: 'static',
          position: vecAdd(obj.position, quatRotateVec(q, { x:0, y:0, z:-.16 })),
          quaternion: q, halfExtents: {x:width/2, y:length/2, z:.16},
        });
        const raised = new Uint32Array(indices.length);
        let k = 0;
        for (let i=0; i<indices.length; i+=3) {
          const a = indices[i], b = indices[i+1], c = indices[i+2];
          if (Math.max(vertices[3*a+2],vertices[3*b+2],vertices[3*c+2]) <= .00201) continue;
          raised[k++] = a;
          raised[k++] = b;
          raised[k++] = c;
        }
        faces = raised.subarray(0,k);
      }
      const colDesc = RAPIER.ColliderDesc.trimesh(vertices, faces)
        .setFriction(0.65)
        .setRestitution(0.05);
      const col = this.world.createCollider(colDesc, body);
      colliders.push(col);
      this.colliderHandleToId.set(col.handle, obj.id);
      debugItems.push({
        id: obj.id,
        kind: 'static',
        position: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
        quaternion: q,
        halfExtents: { x: obj.dimensions.x * 0.5, y: obj.dimensions.y * 0.5, z: obj.dimensions.z * 0.5 },
        isTrimesh: true,
        triMeshData: faces === indices ? obj.triMeshData : { ...obj.triMeshData, indices: faces },
      });
    } else {
      for (let i = 0; i < obj.colliders.length; i++) {
        const c = obj.colliders[i];
        let colDesc: RAPIER.ColliderDesc;
        if (c.kind === 'cylinder') {
          // Rapier cylinder is Y-up by default -> rotate +90° around X so it becomes Z-up!
          const qCyl = quatFromEulerZYX(Math.PI / 2, 0, 0);
          colDesc = RAPIER.ColliderDesc.cylinder(Math.max(0.05, c.size.z), Math.max(0.05, c.size.x))
            .setTranslation(c.offset.x, c.offset.y, c.offset.z)
            .setRotation(qCyl);
        } else if (c.kind === 'sphere') {
          colDesc = RAPIER.ColliderDesc.ball(Math.max(0.05, c.size.x)).setTranslation(
            c.offset.x,
            c.offset.y,
            c.offset.z
          );
        } else {
          colDesc = RAPIER.ColliderDesc.cuboid(
            Math.max(0.03, c.size.x),
            Math.max(0.03, c.size.y),
            Math.max(0.03, c.size.z)
          ).setTranslation(c.offset.x, c.offset.y, c.offset.z);
        }
        colDesc.setFriction(obj.kind === 'barrier' ? 0.12 : 0.45).setRestitution(0.06);
        const col = this.world.createCollider(colDesc, body);
        colliders.push(col);
        this.colliderHandleToId.set(col.handle, obj.id);

        if (i === 0) {
          const wOff = quatRotateVec(q, c.offset);
          debugItems.push({
            id: obj.id,
            kind: 'static',
            position: {
              x: obj.position.x + wOff.x,
              y: obj.position.y + wOff.y,
              z: obj.position.z + wOff.z,
            },
            quaternion: q,
            halfExtents: { ...c.size },
          });
        }
      }
    }

    this.staticBodies.set(obj.id, {
      id: obj.id,
      body,
      colliders,
      debugItems,
      chunkKey: obj.chunkKey,
      signature: staticObjSignature(obj),
    });
  }

  public removeStaticObject(id: string): void {
    const rec = this.staticBodies.get(id);
    if (!rec) return;
    for (const c of rec.colliders) {
      this.siteDecks.delete(c.handle);
      this.colliderHandleToId.delete(c.handle);
    }
    this.world.removeRigidBody(rec.body);
    this.staticBodies.delete(id);
  }

  /**
   * Stream static world colliders around Ego PLUS velocity-lookahead region so fast vehicles
   * never cross a chunk boundary into unloaded geometry!
   */
  public syncStaticWorld(
    chunkManager: WorldChunkManager | null,
    extraStaticObjects: SceneObject[],
    baseRadiusM = 135,
    lookaheadSec = 1.6
  ): SceneObject[] {
    const egoPos = this.getEgoBodyPose().position;
    const egoVel = this.egoBody.linvel();
    this.syncTerrainPatch(egoPos);

    const desiredMap = new Map<string, SceneObject>();
    const chunkKeys = new Set<string>();

    if (chunkManager) {
      const r1 = chunkManager.getObjectsInRadius(egoPos, baseRadiusM);
      for (const k of r1.activeChunkKeys) chunkKeys.add(k);
      for (const o of r1.objects) desiredMap.set(o.id, o);

      // Velocity lookahead preload ahead of ego motion direction
      const speed = Math.hypot(egoVel.x, egoVel.y, egoVel.z);
      if (speed > 2.0) {
        const aheadPos: Vec3 = {
          x: egoPos.x + egoVel.x * lookaheadSec,
          y: egoPos.y + egoVel.y * lookaheadSec,
          z: egoPos.z + egoVel.z * lookaheadSec,
        };
        const r2 = chunkManager.getObjectsInRadius(aheadPos, Math.max(baseRadiusM * 0.75, speed * lookaheadSec + 40));
        for (const k of r2.activeChunkKeys) chunkKeys.add(k);
        for (const o of r2.objects) desiredMap.set(o.id, o);
      }
    }

    for (const o of extraStaticObjects) {
      if (!o.isDynamic) desiredMap.set(o.id, o);
    }

    // Unload stale static bodies
    for (const id of Array.from(this.staticBodies.keys())) {
      if (!desiredMap.has(id)) {
        this.removeStaticObject(id);
      }
    }
    // Load newly active static bodies or rebuild ones whose transform/dimensions changed in the Editor
    for (const obj of desiredMap.values()) {
      const existing = this.staticBodies.get(obj.id);
      const sig = staticObjSignature(obj);
      if (!existing) {
        this.addStaticObject(obj);
      } else if (existing.signature !== sig) {
        this.removeStaticObject(obj.id);
        this.addStaticObject(obj);
      }
    }

    this.loadedChunkCount = chunkKeys.size;
    return Array.from(desiredMap.values());
  }

  /** Sync dynamic traffic vehicles as real Rapier dynamic rigid bodies with CCD */
  public syncDynamicActors(objects: SceneObject[]): void {
    const wantedIds = new Set(objects.filter((o) => o.isDynamic).map((o) => o.id));
    for (const id of Array.from(this.dynamicActors.keys())) {
      if (!wantedIds.has(id)) {
        const rec = this.dynamicActors.get(id)!;
        this.colliderHandleToId.delete(rec.collider.handle);
        this.world.removeRigidBody(rec.body);
        this.dynamicActors.delete(id);
      }
    }

    for (const obj of objects) {
      if (!obj.isDynamic || this.dynamicActors.has(obj.id)) continue;
      this.addDynamicActor(obj);
    }
  }

  public addDynamicActor(obj: SceneObject): void {
    if (this.dynamicActors.has(obj.id)) return;
    const hx = Math.max(0.25, obj.dimensions.x * 0.5);
    const hy = Math.max(0.25, obj.dimensions.y * 0.5);
    const hz = Math.max(0.25, obj.dimensions.z * 0.5);
    const q = quatFromEulerZYX(obj.rotationEuler.x, obj.rotationEuler.y, obj.rotationEuler.z);
    const upVec = quatRotateVec(q, { x: 0, y: 0, z: obj.kind === 'drone' ? 0 : hz });
    const center = vecAdd(obj.position, upVec);
    const vCenter = vecAdd(obj.velocity, vecCross(obj.angularVelocity, upVec));
    const mass =
      obj.massKg ??
      (obj.kind === 'vehicle'
        ? obj.dimensions.x > 6.5
          ? 6500
          : 1650
        : obj.kind === 'pedestrian'
        ? 75
        : 5);

    // A scripted actor can deflect the ego vehicle but is not deflected
    // by it. Other dynamic actors retain their force controller.
    const scripted = (obj.motionPattern === 'urban_route' && obj.urbanRoute) ||
      (obj.motionPattern === 'timed_track' && obj.timedTrack);
    const bodyDesc = (scripted ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic())
      .setTranslation(center.x, center.y, center.z + (scripted || obj.kind === 'drone' ? 0 : .05))
      .setRotation(q)
      .setLinvel(vCenter.x, vCenter.y, vCenter.z)
      .setAngvel(obj.angularVelocity)
      .setLinearDamping(scripted ? 0 : 0.25)
      .setAngularDamping(scripted ? 0 : 2.2)
      .setCcdEnabled(true);
    if (obj.kind === 'drone') {
      bodyDesc.setGravityScale(0);
    }

    const body = this.world.createRigidBody(bodyDesc);
    const rB = Math.min(0.12, hx * 0.25, hy * 0.25, hz * 0.25);
    const colDesc = RAPIER.ColliderDesc.roundCuboid(hx - rB, hy - rB, hz - rB, rB)
      .setMass(mass)
      .setFriction(0.15)
      .setRestitution(0.18);
    const collider = this.world.createCollider(colDesc, body);
    this.colliderHandleToId.set(collider.handle, obj.id);

    const baseSpeed = Math.hypot(obj.velocity.x, obj.velocity.y, obj.velocity.z);
    const dirVec =
      baseSpeed > 1e-4
        ? { x: obj.velocity.x / baseSpeed, y: obj.velocity.y / baseSpeed, z: obj.velocity.z / baseSpeed }
        : { x: Math.cos(obj.rotationEuler.z), y: Math.sin(obj.rotationEuler.z), z: 0 };

    this.dynamicActors.set(obj.id, {
      obj,
      body,
      collider,
      halfExtents: { x: hx, y: hy, z: hz },
      baseSpeed,
      startPos: { ...obj.position },
      dirVec,
      patrolRange: obj.patrolRange ?? 160,
    });
  }

  /** Reset peak acceleration and contact-point accumulators before stepping a LiDAR/IMU frame window */
  public beginFrameWindow(): void {
    this.peakFrameAccelMag = 0;
    this.peakFrameAccelWorld = { ...this.lastAccelWorld };
    this.frameContactPoints = [];
  }

  /** Step physics by `frameDt` seconds using fixed-timestep accumulator */
  public stepAccumulated(frameDt: number, input: DrivingInputState): number {
    const clampedDt = Math.min(0.12, Math.max(0, frameDt));
    this.accumulator += clampedDt;
    let steps = 0;
    const maxSubsteps = 16;
    while (this.accumulator >= this.fixedDt - 1e-9 && steps < maxSubsteps) {
      this.stepSingleSubstep(input);
      this.accumulator -= this.fixedDt;
      steps++;
    }
    return steps;
  }

  /** Step an exact integer number of fixed substeps (ideal for deterministic unit tests & fixed-rate scans!) */
  public stepFixedSubsteps(substepCount: number, input: DrivingInputState): void {
    for (let i = 0; i < substepCount; i++) {
      this.stepSingleSubstep(input);
    }
  }

  private stepSingleSubstep(input: DrivingInputState): void {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.fixedDt;

    const vBefore = this.egoBody.linvel();
    const prevV: Vec3 = { x: vBefore.x, y: vBefore.y, z: vBefore.z };
    const prevOpticalV = this.opticalVelocity();

    // 1. Apply Ego Vehicle or UAV physical forces & torques
    if (this.carrierType === 'uav') {
      this.applyUavControls(input, dt);
    } else if (this.carrierType === 'vehicle') {
      this.applyVehicleControls(input, dt);
    } else {
      this.applyCompactControls(input, this.carrierType);
    }

    // 2. Apply mild closed-loop cruise forces to dynamic traffic vehicles (allows real collision knockback!)
    this.applyDynamicTrafficForces();

    // 3. Step Rapier3D rigid-body & CCD solver
    this.world.step();
    this.simTime += dt;

    // 4. Inspect real Rapier contact manifolds & penetration depths
    this.collectEgoCollisions(prevV);

    // 5. Compute true physics-solved acceleration (captures braking & collision impulse spikes!)
    const vAfter = this.egoBody.linvel();
    if (this.carrierType !== 'uav' && this.carrierType !== 'vehicle') {
      const f = quatRotateVec(this.egoBody.rotation(), { x: 1, y: 0, z: 0 });
      this.gait.advance(this.carrierType, this.grounded ? vecDot(vAfter, f) : 0, dt, this.dynamics.gaitScale);
    }
    // The IMU adapter expects acceleration at the optical centre. Differencing
    // its velocity also includes angular acceleration, centripetal and gait terms.
    const vOptical = this.opticalVelocity();
    const ax = (vOptical.x - prevOpticalV.x) / dt;
    const ay = (vOptical.y - prevOpticalV.y) / dt;
    const az = (vOptical.z - prevOpticalV.z) / dt;
    this.lastAccelWorld = { x: ax, y: ay, z: az };
    const aMag = Math.hypot(ax, ay, az);
    if (aMag > this.peakFrameAccelMag) {
      this.peakFrameAccelMag = aMag;
      this.peakFrameAccelWorld = { x: ax, y: ay, z: az };
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastStepTimeMs = t1 - t0;
  }

  private applyCompactControls(input: DrivingInputState, type: Exclude<CarrierType, 'vehicle' | 'uav'>): void {
    const body = this.egoBody;
    body.resetForces(true);
    body.resetTorques(true);
    const p = body.translation();
    const support = this.world.castRayAndGetNormal(
      new RAPIER.Ray(p, { x: 0, y: 0, z: -1 }),
      this.egoHalfExtents.z + .12, true, undefined, undefined, this.egoCollider, body
    );
    this.grounded = !!support && support.normal.z > .5;
    if (!support || !this.grounded) return;
    const v = body.linvel(), omega = body.angvel();
    const f = quatRotateVec(body.rotation(), { x: 1, y: 0, z: 0 });
    const left = vecNormalize(vecCross(support.normal, f));
    const tangent = vecCross(left, support.normal);
    const { ax, ay, yawRate } = compactDrive(type, input, CARRIER_PRESETS[type].defaultSpeed,
      this.egoHalfExtents.y, vecDot(v, tangent), vecDot(v, left));
    const m = this.egoMassKg;
    // Slope compensation along the support plane. No vertical force in free flight.
    const grip = tireContact(ax + 9.81 * tangent.z, ay + 9.81 * left.z, 9.81 * support.normal.z, .7);
    body.addForce({
      x: m * (grip.longitudinal * tangent.x + grip.lateral * left.x),
      y: m * (grip.longitudinal * tangent.y + grip.lateral * left.y),
      z: m * (grip.longitudinal * tangent.z + grip.lateral * left.z),
    }, true);
    const { x, y } = this.egoHalfExtents;
    const moment = m * (x*x + y*y) / 3;
    body.addTorque({ x: 0, y: 0, z: moment * 10 * (yawRate - omega.z) }, true);
  }

  private applyVehicleControls(input: DrivingInputState, dt: number): void {
    const body = this.egoBody;
    body.resetForces(true);
    body.resetTorques(true);

    const pos = body.translation();
    const qRaw = body.rotation();
    const q = quatNormalize({ x: qRaw.x, y: qRaw.y, z: qRaw.z, w: qRaw.w });
    const linVel = body.linvel();
    const angVel = body.angvel();

    const fwd = quatRotateVec(q, { x: 1, y: 0, z: 0 });
    const up = quatRotateVec(q, { x: 0, y: 0, z: 1 });

    // Cast 4 downward wheel support rays to detect ground / ramp / bridge deck normal
    const wheelOffsets: [number, number][] = [
      [1.45, 0.78],
      [1.45, -0.78],
      [-1.45, 0.78],
      [-1.45, -0.78],
    ];
    let hitCount = 0;
    let avgNx = 0,
      avgNy = 0,
      avgNz = 0;
    const suspended = isHillSite(this.terrainPreset);
    let wheelLoad = 0;
    let springMoment = { x:0, y:0, z:0 };
    const maxRayDist = this.egoHalfExtents.z + (suspended ? .12 : .55);

    for (const [wx, wy] of wheelOffsets) {
      const wOff = quatRotateVec(q, { x: wx, y: wy, z: 0 });
      const ray = new RAPIER.Ray(
        { x: pos.x + wOff.x, y: pos.y + wOff.y, z: pos.z + wOff.z },
        { x: -up.x, y: -up.y, z: -up.z }
      );
      const hit = this.world.castRayAndGetNormal(
        ray,
        maxRayDist,
        true,
        undefined,
        undefined,
        this.egoCollider,
        this.egoBody
      );
      if (hit) {
        if (suspended) {
          // Four unilateral spring-dampers on the actual collision mesh.
          // At the nominal .62 m body height each supports one quarter of
          // weight and downforce. Suspension reacts to pitch and roll rates
          // via the normal velocity at the corresponding attachment.
          if (hit.normal.z < .5 || vecDot(hit.normal, up) < .5) continue;
          const result: {timeOfImpact?: number; toi?: number} = hit;
          const distance = result.timeOfImpact ?? result.toi!;
          const vz = vecDot(vecAdd(linVel, vecCross(angVel, wOff)), hit.normal);
          const preload = this.egoMassKg * (9.81 + 1.4) / 4;
          const force = Math.min(4 * preload, preload + 60000 * (this.egoHalfExtents.z - distance) - 8000 * vz);
          if (force <= 0) continue;
          const reaction = {x: hit.normal.x*force, y: hit.normal.y*force, z: hit.normal.z*force};
          body.addForceAtPoint(reaction, ray.origin, true);
          springMoment = vecAdd(springMoment, vecCross(wOff, reaction));
          wheelLoad += force;
          avgNx += reaction.x;
          avgNy += reaction.y;
          avgNz += reaction.z;
        } else {
          avgNx += hit.normal.x;
          avgNy += hit.normal.y;
          avgNz += hit.normal.z;
        }
        hitCount++;
      }
    }

    this.grounded = hitCount >= 1;
    const groundNormal: Vec3 =
      hitCount > 0 ? vecNormalize({ x: avgNx, y: avgNy, z: avgNz }) : { x: 0, y: 0, z: 1 };

    // Smooth steering angle response
    const maxSteerRad = this.dynamics.maxSteerRad;
    const targetSteer = Math.max(-1, Math.min(1, input.steer)) * maxSteerRad;
    const steerRate = 3.8;
    const steerDelta = targetSteer - this.steeringAngleRad;
    this.steeringAngleRad += Math.sign(steerDelta) * Math.min(Math.abs(steerDelta), steerRate * dt);

    if (!this.grounded) {
      // Mild aerodynamic damping in air
      body.addForce({ x: -linVel.x * 45, y: -linVel.y * 45, z: 0 }, true);
      return;
    }

    // Project forward direction onto ground/ramp tangent plane so ramps climb cleanly!
    const fwdDotN = vecDot(fwd, groundNormal);
    const fwdTangent = vecNormalize({
      x: fwd.x - fwdDotN * groundNormal.x,
      y: fwd.y - fwdDotN * groundNormal.y,
      z: fwd.z - fwdDotN * groundNormal.z,
    });
    const leftTangent = vecNormalize(vecCross(groundNormal, fwdTangent));

    const vFwd = linVel.x * fwdTangent.x + linVel.y * fwdTangent.y + linVel.z * fwdTangent.z;
    const vLat = linVel.x * leftTangent.x + linVel.y * leftTangent.y + linVel.z * leftTangent.z;

    const mass = this.egoMassKg;
    const maxForwardSpeed = 34.0;
    const maxReverseSpeed = 11.0;

    // Longitudinal forces: drive, brake, reverse, slope compensation, drag
    let fLong = 0;
    if (input.handbrake || input.brake > 0.05) {
      const brakeStrength = input.handbrake ? 32000 : 22000 * input.brake;
      if (Math.abs(vFwd) > 0.08) {
        fLong -= Math.sign(vFwd) * Math.min(brakeStrength, (Math.abs(vFwd) * mass) / (dt * 2.5));
      } else {
        // Hold stationary on slopes when braking
        fLong -= vFwd * mass * 12;
      }
    } else if (input.throttle > 0.02) {
      if (vFwd < maxForwardSpeed) {
        const taper = Math.max(0.15, 1 - Math.max(0, vFwd) / (maxForwardSpeed + 4));
        fLong += input.throttle * 18500 * taper;
      }
    } else if (input.reverse > 0.02) {
      if (vFwd > 0.35) {
        // S acts as brake while still moving forward
        fLong -= Math.min(22000 * input.reverse, (vFwd * mass) / (dt * 2.5));
      } else if (vFwd > -maxReverseSpeed) {
        fLong -= input.reverse * 11500;
      }
    } else {
      // Gentle engine braking / coasting resistance
      fLong -= vFwd * 520;
    }

    // Lateral tire cornering grip force (resists lateral slip while allowing physical collision knockback)
    const maxLatForce = input.handbrake ? 7500 : 24000;
    const parking = suspended && Math.abs(vFwd) < .1 && input.throttle <= .02 && input.reverse <= .02;
    // Approximate static tyre grip when parked, including the downhill
    // component of gravity. The same friction disk limits this hold.
    if (parking) fLong = mass * (9.81 * fwdTangent.z - 16 * vFwd);
    const lateralHold = parking ? mass * 9.81 * leftTangent.z : 0;
    const lateralDemand = Math.max(-maxLatForce, Math.min(maxLatForce, lateralHold - vLat * 14500));

    // Subtle downforce on ramps/slopes to keep wheels planted cleanly
    const downForce = -mass * 1.4;
    const loadPerKg = suspended ? wheelLoad / mass : 9.81 * Math.max(0, groundNormal.z) - downForce / mass;
    const grip = tireContact(fLong, lateralDemand, mass * loadPerKg, this.dynamics.tireMu);
    fLong = grip.longitudinal - vFwd * (140 + 14 * Math.abs(vFwd));
    const fLat = grip.lateral;
    const fx = fwdTangent.x * fLong + leftTangent.x * fLat + groundNormal.x * downForce;
    const fy = fwdTangent.y * fLong + leftTangent.y * fLat + groundNormal.y * downForce;
    const fz = fwdTangent.z * fLong + leftTangent.z * fLat + groundNormal.z * downForce;
    body.addForce({ x: fx, y: fy, z: fz }, true);

    // Ackermann steering yaw torque (proportional to speed & steering angle; zero turn when stopped!)
    const targetYawRate = steeringRate(vFwd, this.steeringAngleRad, loadPerKg, this.dynamics);
    if (suspended) {
      // Apply the steering moment about the contact normal. The four
      // suspension rays, not the old alignment servo, set pitch and roll.
      // A warped deck puts the four springs on slightly different normals.
      // At rest static friction also resists their net twisting moment.
      const twist = parking ? vecDot(springMoment, groundNormal) : 0;
      const limit = parking ? Math.min(9500, .78 * Math.max(0, wheelLoad*this.dynamics.tireMu -
        Math.hypot(grip.longitudinal, grip.lateral))) : 9500;
      const moment = Math.max(-limit, Math.min(limit, (targetYawRate - vecDot(angVel, groundNormal)) * 14000 - twist));
      body.addTorque({x: moment*groundNormal.x, y: moment*groundNormal.y, z: moment*groundNormal.z}, true);
      return;
    }
    const yawRateErr = targetYawRate - angVel.z;
    const tauZ = Math.max(-9500, Math.min(9500, yawRateErr * 4800));

    // Pitch & roll alignment torque toward groundNormal (lets vehicle pitch up ramps cleanly without tipping over!)
    const alignAxis = vecCross(up, groundNormal);
    const kAlign = 9500;
    const kDamp = 1800;
    const tauX = alignAxis.x * kAlign - angVel.x * kDamp;
    const tauY = alignAxis.y * kAlign - angVel.y * kDamp;
    body.addTorque({ x: tauX, y: tauY, z: tauZ }, true);
  }

  private applyUavControls(input: DrivingInputState, dt: number): void {
    const body = this.egoBody;
    body.resetForces(true);
    body.resetTorques(true);

    const linVel = body.linvel();
    const angVel = body.angvel();
    const qRaw = body.rotation();
    const q = quatNormalize({ x: qRaw.x, y: qRaw.y, z: qRaw.z, w: qRaw.w });
    const pos = body.translation();

    // Check ground contact via short downward ray
    const downRay = new RAPIER.Ray(pos, { x: 0, y: 0, z: -1 });
    const gHit = this.world.castRay(downRay, this.egoHalfExtents.z + 0.14, true, undefined, undefined, this.egoCollider, this.egoBody);
    this.grounded = !!gHit;

    // If UAV crashed in crash_fall mode, rotor thrust is cut — gravity pulls it to the ground!
    if (this.uavCrashed) {
      return;
    }

    const mass = this.egoMassKg;
    const fwd = quatRotateVec(q, { x: 1, y: 0, z: 0 });
    const fwdHoriz = vecNormalize({ x: fwd.x, y: fwd.y, z: 0 });
    const up = quatRotateVec(q, { x: 0, y: 0, z: 1 });

    const control = multicopterControl(input, this.dynamics, up, fwdHoriz, linVel, angVel, mass, this.collectiveN, dt);
    this.collectiveN = control.thrust;
    body.addForce(control.force, true);
    body.addTorque(control.torque, true);
  }

  private applyDynamicTrafficForces(): void {
    for (const rec of this.dynamicActors.values()) {
      const { body, obj, baseSpeed, startPos, patrolRange } = rec;
      const track = obj.motionPattern === 'timed_track' && obj.timedTrack;
      const route = obj.motionPattern === 'urban_route' && obj.urbanRoute;
      if (track || route) {
        const { pose } = track ? sampleTrack(track, this.simTime + this.fixedDt)
          : sampleUrbanRoute(obj.urbanRoute!, this.simTime + this.fixedDt);
        body.setNextKinematicTranslation({ ...pose.position, z: pose.position.z + rec.halfExtents.z });
        body.setNextKinematicRotation(pose.quaternion);
        continue;
      }
      body.resetForces(true);
      body.resetTorques(true);

      if (baseSpeed < 0.05 || obj.motionPattern === 'static') continue;

      const pos = body.translation();
      const linVel = body.linvel();
      const angVel = body.angvel();
      const mass = body.mass();

      // Patrol reversal when exceeding patrolRange (for ping_pong)
      if (obj.motionPattern === 'ping_pong') {
        const dx = pos.x - startPos.x;
        const dy = pos.y - startPos.y;
        const proj = dx * rec.dirVec.x + dy * rec.dirVec.y;
        if (proj > patrolRange) {
          rec.dirVec = { x: -rec.dirVec.x, y: -rec.dirVec.y, z: 0 };
        } else if (proj < -patrolRange) {
          rec.dirVec = { x: -rec.dirVec.x, y: -rec.dirVec.y, z: 0 };
        }
      }

      // Land traffic needs enough actuator authority to overcome contact
      // friction at walking speeds. The old 1.2/s gain could not even start a
      // slow pedestrian on a flat road. Apply bounded forces (never set the
      // solved velocity), so obstacles and collisions still stop or deflect it.
      const desVx = rec.dirVec.x * baseSpeed;
      const desVy = rec.dirVec.y * baseSpeed;
      const landTraffic = obj.kind === 'vehicle' || obj.kind === 'pedestrian';
      const speedGain = obj.kind === 'pedestrian' ? 10 : obj.kind === 'vehicle' ? 6 : 1.2;
      const maxCruiseF = Math.min(9000, mass * (landTraffic ? 6 : 4.2));
      const fx = (desVx - linVel.x) * mass * speedGain;
      const fy = (desVy - linVel.y) * mass * speedGain;
      // Cap the vector norm rather than each axis: diagonal routes must not
      // get sqrt(2) times the acceleration budget or a changed heading.
      const forceScale = Math.min(1, maxCruiseF / Math.max(1e-9, Math.hypot(fx, fy)));
      body.addForce({ x: fx * forceScale, y: fy * forceScale, z: 0 }, true);

      // Keep traffic upright on roll/pitch
      const qRaw = body.rotation();
      const q = quatNormalize({ x: qRaw.x, y: qRaw.y, z: qRaw.z, w: qRaw.w });
      const up = quatRotateVec(q, { x: 0, y: 0, z: 1 });
      const align = vecCross(up, { x: 0, y: 0, z: 1 });
      // A tall pedestrian hull needs active balance while its ground contact
      // resists the driving force. Keep the controller torque-bounded so an
      // impact still changes the solved state; do not pin its orientation.
      const walking = obj.kind === 'pedestrian';
      const alignGain = walking ? 16 : 4;
      const angularDamping = walking ? 3 : .9;
      const tx = align.x * mass * alignGain - angVel.x * mass * angularDamping;
      const ty = align.y * mass * alignGain - angVel.y * mass * angularDamping;
      const balanceScale = walking ? Math.min(1, mass * 10 / Math.max(1e-9, Math.hypot(tx, ty))) : 1;
      body.addTorque(
        {
          x: tx * balanceScale,
          y: ty * balanceScale,
          z: -angVel.z * mass * 0.8,
        },
        true
      );
    }
  }

  /** Extract true contact manifolds, penetration depths & collision impulses on Ego rigid body */
  private collectEgoCollisions(preStepVelocity: Vec3): void {
    const contacts: Vec3[] = [];

    this.world.contactPairsWith(this.egoCollider, (otherCollider) => {
      const otherId = this.colliderHandleToId.get(otherCollider.handle) ?? `col_${otherCollider.handle}`;
      const vehicleOnMesh = this.carrierType !== 'uav' && this.staticBodies.has(otherId)
        && (otherCollider.shapeType() === RAPIER.ShapeType.TriMesh || this.siteDecks.has(otherCollider.handle));
      this.world.contactPair(this.egoCollider, otherCollider, (manifold, flipped) => {
        const n = manifold.normal();
        const nx = flipped ? -n.x : n.x;
        const ny = flipped ? -n.y : n.y;
        const nz = flipped ? -n.z : n.z;

        // A street mesh combines roadway, walls and ceilings in one collider.
        // After correcting for manifold order the normal points from ego to the
        // other surface. Only downward-facing support at low closing speed is
        // ordinary road contact. A 3 m/s limit admits spawn settling (~2 m/s).
        const closingSpeed = preStepVelocity.x * nx + preStepVelocity.y * ny + preStepVelocity.z * nz;
        const isGroundSupport =
          ((otherId === 'ground_plane' || otherId === 'terrain_heightfield') && Math.abs(nz) > 0.72) ||
          (vehicleOnMesh && nz < -0.72 && closingSpeed < 3);

        const numPts = manifold.numContacts();
        let maxPen = 0;
        let maxImp = 0;
        let repPt: Vec3 | null = null;

        for (let j = 0; j < numPts; j++) {
          const dist = manifold.contactDist(j);
          const pen = Math.max(0, -dist);
          const imp = manifold.contactImpulse(j);
          if (pen > maxPen) maxPen = pen;
          if (imp > maxImp) maxImp = imp;

          const localPt = flipped ? manifold.localContactPoint2(j) : manifold.localContactPoint1(j);
          if (localPt) {
            const egoPos = this.egoBody.translation();
            const egoRot = this.egoBody.rotation();
            const wOff = quatRotateVec(egoRot, localPt);
            const wp = { x: egoPos.x + wOff.x, y: egoPos.y + wOff.y, z: egoPos.z + wOff.z };
            if (!isGroundSupport) {
              contacts.push(wp);
              repPt = wp;
            }
          }
        }

        if (maxPen > this.maxPenetrationM) {
          this.maxPenetrationM = maxPen;
        }

        // Some CCD solvers apply the impact in a split substep. Their final
        // manifold can retain contact points but have zero residual impulse.
        // Only accept a corroborating abrupt stop against a static surface
        // with a real contact and a closing normal. Keep the solver's raw
        // impulse and penetration in telemetry, never substitute this estimate.
        const after = this.egoBody.linvel();
        const deltaNormal = closingSpeed - (after.x * nx + after.y * ny + after.z * nz);
        const splitImpact = numPts > 0 && this.staticBodies.has(otherId)
          && closingSpeed > 1 && deltaNormal > 0.5 && deltaNormal > 30 * this.fixedDt;
        const isSignificant =
          (!isGroundSupport && (maxImp > 0.05 || maxPen > 0.001 || splitImpact)) ||
          (this.carrierType === 'uav' && isGroundSupport && maxImp > 0.25);

        if (isSignificant) {
          const ev: PhysicsCollisionEvent = {
            id: this.collisionEventSeq++,
            timestamp: this.simTime,
            bodyA: 'ego_carrier',
            bodyB: otherId,
            contactPoint: repPt ?? this.getEgoBodyPose().position,
            normal: { x: nx, y: ny, z: nz },
            impulse: maxImp,
            penetrationDepth: maxPen,
          };
          this.totalCollisions++;
          this.recentCollisions.push(ev);
          if (this.recentCollisions.length > 40) this.recentCollisions.shift();

          // Handle UAV collision response modes on obstacle impact
          if (this.carrierType === 'uav' && !isGroundSupport) {
            // CCD can split an impact across solver iterations. The last
            // manifold impulse alone can miss a large loss of normal momentum.
            // Use that loss only for the failure policy, never as a measured
            // per-contact impulse. Record the raw solver value in telemetry.
            const loss = this.egoMassKg * Math.max(0, deltaNormal);
            const hardImpact = maxImp > 1.2 || (closingSpeed > 0 && loss > 1.2);
            if (this.uavCollisionMode === 'crash_fall' && hardImpact) {
              this.uavCrashed = true;
            } else if (this.uavCollisionMode === 'abort_experiment') {
              this.uavAborted = true;
            } else if (this.uavCollisionMode === 'stop') {
              const v = this.egoBody.linvel();
              this.egoBody.setLinvel({ x: v.x * 0.25, y: v.y * 0.25, z: v.z * 0.25 }, true);
            }
          }
        }
      });
    });

    this.latestContactPoints = contacts;
    if (contacts.length > 0 && this.frameContactPoints.length < 32) {
      for (const cp of contacts) {
        if (this.frameContactPoints.length >= 32) break;
        this.frameContactPoints.push(cp);
      }
    }
  }

  public getEgoBodyPose(): Pose6D {
    const p = this.egoBody.translation();
    const r = this.egoBody.rotation();
    return {
      position: { x: p.x, y: p.y, z: p.z },
      quaternion: quatNormalize({ x: r.x, y: r.y, z: r.z, w: r.w }),
    };
  }

  public getEgoLinearVelocityWorld(): Vec3 {
    const v = this.egoBody.linvel();
    return { x: v.x, y: v.y, z: v.z };
  }

  public getEgoAngularVelocityWorld(): Vec3 {
    const w = this.egoBody.angvel();
    return { x: w.x, y: w.y, z: w.z };
  }

  private opticalVelocity(): Vec3 {
    const lever = quatRotateVec(this.egoBody.rotation(), this.sensorMountOffset);
    const v = vecAdd(this.egoBody.linvel(), vecCross(this.egoBody.angvel(), lever));
    v.z += this.gait.vz;
    return v;
  }

  /**
   * Build physics-derived GroundTruthState for FMCW LiDAR & IMU simulation.
   * Sensor optical center includes true lever arm offset + tangential lever velocity (omega x r)!
   */
  public getEgoGroundTruthState(
    frameIndex: number,
    timestamp: number,
    usePeakFrameAccel = false
  ): GroundTruthState {
    const bodyPose = this.getEgoBodyPose();
    const omegaWorld = this.getEgoAngularVelocityWorld();
    const qInv = quatConjugate(bodyPose.quaternion);

    const leverWorld = quatRotateVec(bodyPose.quaternion, this.sensorMountOffset);
    const sensorPosWorld: Vec3 = {
      x: bodyPose.position.x + leverWorld.x,
      y: bodyPose.position.y + leverWorld.y,
      z: bodyPose.position.z + leverWorld.z + this.gait.z,
    };
    const sensorVelWorld = this.opticalVelocity();

    const velocityBody = quatRotateVec(qInv, sensorVelWorld);
    const angularVelocityBody = quatRotateVec(qInv, omegaWorld);
    const accelWorld = usePeakFrameAccel && this.peakFrameAccelMag > vecNorm(this.lastAccelWorld)
      ? this.peakFrameAccelWorld
      : this.lastAccelWorld;
    const accelBody = quatRotateVec(qInv, accelWorld);

    return {
      frameIndex,
      timestamp,
      pose: {
        position: sensorPosWorld,
        quaternion: bodyPose.quaternion,
      },
      carrierPose: bodyPose,
      velocityWorld: sensorVelWorld,
      velocityBody,
      angularVelocityBody,
      accelBody,
      trueImuAccelBias: { x: 0, y: 0, z: 0 },
      trueImuGyroBias: { x: 0, y: 0, z: 0 },
    };
  }

  /** Extract exact physics-solved states of all dynamic traffic actors for rendering & LiDAR BVH raycasting */
  public getDynamicObjectStates(): ObjectStateAtTime[] {
    const out: ObjectStateAtTime[] = [];
    for (const rec of this.dynamicActors.values()) {
      const p = rec.body.translation();
      const r = rec.body.rotation();
      const v = rec.body.linvel();
      const w = rec.body.angvel();
      const q = quatNormalize({ x: r.x, y: r.y, z: r.z, w: r.w });
      // SceneObject pivot is grounded bottom-center; body CoM is at +halfHeight
      // Rapier derives kinematic speeds by differencing float32 positions;
      // use the prescribed derivative for Doppler, not that quantized delta.
      const script = rec.obj.motionPattern === 'timed_track' && rec.obj.timedTrack
        ? sampleTrack(rec.obj.timedTrack, this.simTime)
        : rec.obj.motionPattern === 'urban_route' && rec.obj.urbanRoute
        ? sampleUrbanRoute(rec.obj.urbanRoute, this.simTime) : undefined;
      const bottomOffset = rec.obj.kind === 'drone' ? 0 : rec.halfExtents.z;
      const upVec = quatRotateVec(q, { x: 0, y: 0, z: bottomOffset });
      out.push({
        id: rec.obj.id,
        isDynamic: true,
        pose: {
          position: { x: p.x - upVec.x, y: p.y - upVec.y, z: p.z - upVec.z },
          quaternion: q,
        },
        // Doppler uses the pose pivot, which is below the COM on land.
        linearVelocityWorld: script?.linearVelocityWorld ?? vecSub(v, vecCross(w, upVec)),
        angularVelocityWorld: script?.angularVelocityWorld ?? { x: w.x, y: w.y, z: w.z },
        colliders: rec.obj.colliders,
        assetPreset: rec.obj.assetPreset,
        dimensions: rec.obj.dimensions,
        triMeshData: rec.obj.triMeshData,
      });
    }
    return out;
  }

  /** Inspect dynamic actor state by ID (used by acceptance tests) */
  public getDynamicActorVelocity(id: string): Vec3 | null {
    const rec = this.dynamicActors.get(id);
    if (!rec) return null;
    const v = rec.body.linvel();
    return { x: v.x, y: v.y, z: v.z };
  }

  public getDynamicActorPosition(id: string): Vec3 | null {
    const rec = this.dynamicActors.get(id);
    if (!rec) return null;
    const p = rec.body.translation();
    return { x: p.x, y: p.y, z: p.z };
  }

  public getTelemetry(): PhysicsTelemetry {
    const v = this.egoBody.linvel();
    return {
      initialized: true,
      stepHz: Math.round(1 / this.fixedDt),
      stepTimeMs: this.lastStepTimeMs,
      activeStaticBodies: this.staticBodies.size,
      activeDynamicBodies: this.dynamicActors.size + 1,
      loadedChunks: this.loadedChunkCount,
      collisionCount: this.totalCollisions,
      maxPenetrationM: this.maxPenetrationM,
      lastCollision: this.recentCollisions.length > 0 ? this.recentCollisions[this.recentCollisions.length - 1] : null,
      recentCollisions: this.recentCollisions.slice(-12),
      grounded: this.grounded,
      speedMps: Math.hypot(v.x, v.y, v.z),
      steeringAngleRad: this.steeringAngleRad,
      uavCrashed: this.uavCrashed,
      uavAborted: this.uavAborted,
      contactPoints: (this.frameContactPoints.length > 0 ? this.frameContactPoints : this.latestContactPoints).slice(0, 24),
    };
  }

  /** Get active collider debug wireframes for 3D physics debug visualization */
  public getColliderDebugItems(maxItems = 120): PhysicsColliderDebugItem[] {
    const items: PhysicsColliderDebugItem[] = [];
    const egoPose = this.getEgoBodyPose();
    items.push({
      id: 'ego_carrier',
      kind: 'ego',
      position: egoPose.position,
      quaternion: egoPose.quaternion,
      halfExtents: { ...this.egoHalfExtents },
    });
    if (this.carrierType === 'vehicle' && isHillSite(this.terrainPreset)) {
      items[0].position = vecAdd(egoPose.position, quatRotateVec(egoPose.quaternion, {x:0,y:0,z:.08}));
      items[0].halfExtents.z -= .08;
    }

    for (const rec of this.dynamicActors.values()) {
      const p = rec.body.translation();
      const r = rec.body.rotation();
      items.push({
        id: rec.obj.id,
        kind: 'dynamic',
        position: { x: p.x, y: p.y, z: p.z },
        quaternion: quatNormalize({ x: r.x, y: r.y, z: r.z, w: r.w }),
        halfExtents: { ...rec.halfExtents },
      });
    }

    // Sort static colliders by proximity to Ego so nearby colliders always display
    const egoP = egoPose.position;
    const staticDebug: { d2: number; item: PhysicsColliderDebugItem }[] = [];
    for (const rec of this.staticBodies.values()) {
      for (const d of rec.debugItems) {
        const dx = d.position.x - egoP.x;
        const dy = d.position.y - egoP.y;
        staticDebug.push({ d2: dx * dx + dy * dy, item: d });
      }
    }
    staticDebug.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < Math.min(maxItems - items.length, staticDebug.length); i++) {
      items.push(staticDebug[i].item);
    }
    return items;
  }

  public getSimTime(): number {
    return this.simTime;
  }

  public clearCollisionCounters(): void {
    this.totalCollisions = 0;
    this.maxPenetrationM = 0;
    this.recentCollisions = [];
    this.latestContactPoints = [];
    this.frameContactPoints = [];
  }
}

export { quatMultiply, vecSub };
