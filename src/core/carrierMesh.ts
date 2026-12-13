import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CARRIER_PRESETS } from './carriers';
import type { CarrierType, GroundTruthState, ScenePresetId } from './types';

// Only cache the immutable source. Each viewport animates separate transforms
// with shared geometry/material buffers. No carrier enters the world scan BVH.
const templates = new Map<string, Promise<THREE.Group>>();

export async function loadCarrier(type: CarrierType) {
  const model = CARRIER_PRESETS[type].model;
  let source = templates.get(model);
  if (!source) {
    const url = (import.meta.env?.BASE_URL ?? '/') + 'assets/carriers/' + model + '.glb';
    source = new GLTFLoader().loadAsync(url).then(({ scene }) => {
      scene.traverse(node => {
        if ((node as THREE.Mesh).isMesh) {
          node.userData.isSharedAsset = true;
          node.castShadow = node.receiveShadow = true;
        }
      });
      return scene;
    }).catch(error => {
      templates.delete(model);
      throw error;
    });
    templates.set(model, source);
  }
  return bindCarrier((await source).clone(true), type);
}

/** Z-up FLU asset. Place the LiDAR optical node, including any exporter
 * root shift, at the measured LiDAR pose. Do not apply a second Y-up rotation. */
export function bindCarrier(model: THREE.Group, type: CarrierType) {
  const lidar = model.getObjectByName('LiDAR_L');
  if (!lidar || !model.getObjectByName('Body_B')) throw new Error('Missing carrier mount in ' + type);
  model.position.sub(lidar.getWorldPosition(new THREE.Vector3()));
  const group = new THREE.Group();
  group.name = 'ego_' + type;
  group.add(model);
  const wheels: THREE.Object3D[] = [], rotors: THREE.Object3D[] = [], legs: THREE.Object3D[] = [];
  model.traverse(node => {
    if (/^Wheel_[FR]_?[LR]$/.test(node.name)) wheels.push(node);
    if (/^Rotor_\d+$/.test(node.name)) rotors.push(node);
    if (/^Leg_[FR]_[LR]$/.test(node.name)) legs.push(node);
  });
  let previous: number | undefined;
  let distance = 0;
  function pose(state: GroundTruthState, ox = 0, oy = 0) {
    const pos = state.pose.position;
    const q = state.carrierPose?.quaternion ?? state.pose.quaternion;
    group.position.set(pos.x - ox, pos.y - oy, pos.z);
    group.quaternion.set(q.x, q.y, q.z, q.w);
    const dt = state.timestamp - (previous ?? state.timestamp);
    previous = state.timestamp;
    const speed = state.velocityBody.x;
    if (dt < 0 || dt > .5 || state.frameIndex === 0) distance = 0;
    else distance += speed * dt;
    for (const w of wheels) w.rotation.y = distance / w.position.z;
    for (const r of rotors) r.rotation.z = (Number(r.name.slice(-1)) % 2 ? -1 : 1) * 71 * state.timestamp;
    // Alternating diagonal swing is cosmetic. The simulated body is rigid.
    for (const leg of legs) {
      const phase = /F_L|R_R/.test(leg.name) ? 0 : Math.PI;
      const angle = distance * 2 * Math.PI / .82 + phase;
      const amplitude = Math.min(1, Math.abs(speed) / .65);
      leg.rotation.y = .26 * amplitude * Math.sin(angle);
      leg.position.z = .522 + .036 * amplitude * Math.max(0, Math.cos(angle));
    }
  }
  return { group, pose, type };
}

export type CarrierRig = ReturnType<typeof bindCarrier>;

// Visual-only contact darkening for the compact ground footprint. This
// transparent quad belongs to the WebGL viewport, never to the collision mesh.
export function contactShadow(type: CarrierType) {
  if (type === 'handheld' || type === 'backpack' || type === 'uav') return;
  const { half, leverArm, defaultHeightM } = CARRIER_PRESETS[type];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  fade.addColorStop(0, 'rgba(0,4,9,0.55)');
  fade.addColorStop(.53, 'rgba(0,4,9,0.36)');
  fade.addColorStop(1, 'rgba(0,4,9,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 96, 96);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half.x * 3, half.y * 3.2), material);
  mesh.position.set(-leverArm.x, -leverArm.y, -defaultHeightM + .018);
  return mesh;
}

// Shared optical-centre-relative chase framing. The ceiling cap also covers
// low garage signs. A small handheld instrument gets a much closer view.
export function chaseView(type: CarrierType, scene: ScenePresetId, z: number, pitch = 0, lidar = false) {
  const [distance, lift, ahead] = CARRIER_PRESETS[type].chase;
  const ceiling = scene === 'garage_p02' ? 2.5 : scene === 'garage_xl' ? 3.1
    : ['warehouse_w01','warehouse_xl','gallery_t04','tunnel_xl'].includes(scene) ? 5.5 : Infinity;
  const eyeZ = Math.min(ceiling, z + Math.max(.1, (lidar ? .65 : 1) * lift + pitch * lift));
  return {
    distance: lidar ? Math.min(3, distance) : distance,
    eyeZ,
    ahead: lidar ? 20 : ahead,
    targetZ: lidar ? z + .1 : z + (type === 'uav' ? .17 : type === 'vehicle' ? -.73 : -.18),
  };
}
