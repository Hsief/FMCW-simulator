import { isPackagedSite, builtInAssetId } from '../core/modeledSites';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Crosshair, Layers, Minus, Plus, ScanLine } from 'lucide-react';
import * as THREE from 'three';
import { StreetRasterizer } from '../core/softwareStreet';
import { buildHighFidelityObjectMesh, disposeObject3DResources } from '../core/pbrAssets';
import { chaseView } from '../core/carrierMesh';
import { ChaseAngles, DriveView } from '../core/driveView';
import { hillRoute, isHillSite } from '../core/hillSites';
import { MeshBvhRegistry } from '../core/meshBvh';
import { evaluateTerrainHeight } from '../core/world';
import { axes, meshRelief } from '../core/meshRelief';
import { displayRgbCss, dopplerRangeRate, hasDopplerMeasurement, pointDopplerDisplayColor } from '../core/dopplerDisplay';
import type { LidarModality, LidarPoint, PointColorMode, Quat, Vec3 } from '../core/types';
import type { Viewport3DProps } from './Viewport3D';

/** CPU display for browsers without WebGL 2. Both projections share the 3D
 * viewport's poses, observations and palette. Neither advances the simulation. */
type Props = Viewport3DProps & {
  street?: THREE.Object3D;
  colorPoint: (point: LidarPoint, residual: number, dynamic: boolean, mode: PointColorMode, period: number, modality?: LidarModality) => [number, number, number];
};
type XY = Pick<Vec3, 'x' | 'y'>;
type View = { width: number; height: number; center: XY; scale: number; dpr: number };
type Drawing = CanvasRenderingContext2D;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const heading = (q: Quat) => Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
const px = (v: View, x: number) => v.width / 2 + (x - v.center.x) * v.scale;
const py = (v: View, y: number) => v.height / 2 - (y - v.center.y) * v.scale;
const meters = (v: View, x: number, y: number): XY => ({ x: v.center.x + (x - v.width / 2) / v.scale, y: v.center.y - (y - v.height / 2) / v.scale });
const metricStep = (target: number) => {
  const order = 10 ** Math.floor(Math.log10(target));
  return order * ([1, 2, 5, 10].find((n) => n * order >= target) ?? 10);
};
function drawGrid(ctx: Drawing, v: View) {
  const step = metricStep(55 / v.scale);
  const lower = meters(v, 0, v.height), upper = meters(v, v.width, 0);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7ea5c018';
  ctx.beginPath();
  for (let x = Math.ceil(lower.x / step) * step; x <= upper.x; x += step) {
    const X = Math.round(px(v, x)) + 0.5;
    ctx.moveTo(X, 0); ctx.lineTo(X, v.height);
  }
  for (let y = Math.ceil(lower.y / step) * step; y <= upper.y; y += step) {
    const Y = Math.round(py(v, y)) + 0.5;
    ctx.moveTo(0, Y); ctx.lineTo(v.width, Y);
  }
  ctx.stroke();
}

/** Same road axes, width and crosswalk positions as buildUrbanRoadNetworkMesh. */
function drawCityStreets(ctx: Drawing, v: View, chunkSize: number) {
  const step = Math.max(60, chunkSize), s = v.scale;
  const min = meters(v, -16 * s, v.height + 16 * s), max = meters(v, v.width + 16 * s, -16 * s);
  const xs: number[] = [], ys: number[] = [];
  for (let x = Math.ceil(min.x / step) * step; x <= max.x; x += step) xs.push(px(v, x));
  for (let y = Math.ceil(min.y / step) * step; y <= max.y; y += step) ys.push(py(v, y));
  for (const [width, color] of [[17, '#4e6374'], [16.4, '#1c2a37']] as const) {
    ctx.lineWidth = width * s; ctx.strokeStyle = color; ctx.beginPath();
    for (const x of xs) { ctx.moveTo(x, 0); ctx.lineTo(x, v.height); }
    for (const y of ys) { ctx.moveTo(0, y); ctx.lineTo(v.width, y); }
    ctx.stroke();
  }
  ctx.lineWidth = Math.max(1, 0.11 * s); ctx.strokeStyle = '#e5c27988'; ctx.setLineDash([2.7 * s, 3.5 * s]);
  ctx.beginPath();
  for (const x of xs) { ctx.moveTo(x, 0); ctx.lineTo(x, v.height); }
  for (const y of ys) { ctx.moveTo(0, y); ctx.lineTo(v.width, y); }
  ctx.stroke(); ctx.setLineDash([]);
  for (const x of xs) for (const y of ys) {
    ctx.fillStyle = '#1c2a37'; ctx.fillRect(x - 8.5 * s, y - 8.5 * s, 17 * s, 17 * s);
    ctx.fillStyle = '#b6cfdb80';
    for (const side of [-1, 1]) for (let stripe = -5; stripe <= 5; stripe += 2) {
      ctx.fillRect(x + (side * 10.4 - 1.3) * s, y + (1.15 * stripe - 0.275) * s, 2.6 * s, 0.55 * s);
    }
  }
}

function drawStatic(ctx: Drawing, v: View, props: Props) {
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.fillStyle = '#0c1723'; ctx.fillRect(0, 0, v.width, v.height);
  const mode = props.layers.sceneMode;
  if (mode === 'hidden') { drawGrid(ctx, v); return; }
  if (!props.hideTerrain && props.scenePreset === 'large_city') drawCityStreets(ctx, v, props.worldDims.chunkSizeM);
  const s = v.scale;
  for (const obj of props.staticObjects) {
    const x = px(v, obj.position.x), y = py(v, obj.position.y);
    const width = obj.dimensions.x * s, height = obj.dimensions.y * s;
    if (x + width + height < 0 || y + width + height < 0 || x - width - height > v.width || y - width - height > v.height) continue;
    if (obj.triMeshData && obj.kind === 'custom_mesh') {
      const relief = meshRelief(obj.triMeshData, obj.rotationEuler, isPackagedSite(props.scenePreset) && obj.importedAssetId === builtInAssetId(props.scenePreset));
      if (relief) {
        ctx.globalAlpha = mode === 'translucent' ? 0.45 : mode === 'wireframe' ? 0.6 : 1;
        ctx.drawImage(relief.canvas, x + relief.minX * s, y - relief.maxY * s, relief.width * s, relief.height * s);
        ctx.globalAlpha = 1;
        continue;
      }
    }
    if (obj.kind === 'ground') continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-obj.rotationEuler.z);
    const selected = obj.id === props.selectedObjectId;
    const round = obj.kind === 'tree' || obj.kind === 'rock' || obj.kind === 'pillar';
    const passable = obj.assetPreset === 'hollow_tunnel' || obj.assetPreset === 'enterable_garage' || obj.assetPreset === 'overpass_bridge';
    ctx.globalAlpha = mode === 'translucent' ? 0.55 : 1;
    ctx.beginPath();
    if (round) ctx.ellipse(0, 0, Math.max(1, width * 0.5), Math.max(1, height * 0.5), 0, 0, Math.PI * 2);
    else ctx.rect(-width / 2, -height / 2, width, height);
    ctx.lineWidth = selected ? 2.2 : 1;
    if (mode !== 'wireframe') {
      ctx.fillStyle = passable ? '#698aa324' : obj.kind === 'tree' ? '#164739' : obj.kind === 'container' ? '#57483b' : obj.kind === 'vehicle' ? '#546779' : '#2b4053';
      ctx.fill();
    }
    ctx.strokeStyle = selected ? '#67e8f9' : obj.kind === 'tree' ? '#377365' : '#698394';
    ctx.stroke();
    if (!round && !passable && width > 8 && height > 8) {
      ctx.lineWidth = 1; ctx.strokeStyle = '#abc8da29'; ctx.strokeRect(2.5 - width / 2, 2.5 - height / 2, width - 5, height - 5);
    }
    ctx.restore();
  }
  if (isHillSite(props.scenePreset)) {
    // The relief texture spans several kilometres. Reproject the metric
    // road centreline on top, keeping the pavement readable when zoomed in.
    const path = hillRoute(props.scenePreset);
    ctx.save();
    ctx.beginPath();
    for (const p of path) ctx.lineTo(px(v,p.x), py(v,p.y));
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.globalAlpha = mode === 'solid' ? .9 : .5;
    ctx.strokeStyle = '#92a9b8'; ctx.lineWidth = 11*s; ctx.stroke();
    ctx.strokeStyle = '#283540'; ctx.lineWidth = 10.6*s; ctx.stroke();
    if (s > 1) {
      ctx.setLineDash([6*s, 6*s]); ctx.strokeStyle = '#e6ad4e';
      ctx.lineWidth = Math.max(1, .2*s); ctx.stroke();
    }
    ctx.restore();
  }
  drawGrid(ctx, v);
}

type Project = (p: Vec3, checkVisibility?: boolean) => XY | null;

function drawLayers(ctx: Drawing, props: Props, project: Project, overhead: boolean) {
  const { layers, egoTruth: { pose }, latestScan, latestSlamOutput, accumulatedMapPoints, sampledRaysWorld } = props;
  function path(points: Vec3[], color: string, width = 2, closed = false, checkVisibility = false) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    let previous = false;
    for (const point of points) {
      const p = project(point, checkVisibility);
      if (p) {
        if (previous) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      }
      previous = !!p;
    }
    if (closed && overhead) ctx.closePath();
    ctx.stroke();
  }
  function dot(position: Vec3, size: number, checkVisibility = false) {
    const point = project(position,checkVisibility);
    if (point) ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
  }
  if (layers.showAccumulatedMap) {
    ctx.fillStyle = '#82d6fd88';
    const step = 3 * Math.max(1, Math.ceil(accumulatedMapPoints.length / 135000));
    for (let i = 0; i + 2 < accumulatedMapPoints.length; i += step)
      dot({ x: accumulatedMapPoints[i], y: accumulatedMapPoints[i+1], z: accumulatedMapPoints[i+2] }, 1.6);
  }
  if (layers.showReconstructedSurfels) {
    ctx.fillStyle = '#6cded3aa';
    const step = Math.max(1, Math.ceil(props.reconstructedSurfels.length / 40000));
    for (let i = 0; i < props.reconstructedSurfels.length; i += step) dot(props.reconstructedSurfels[i].center, 2);
  }
  if (layers.showScanRays) {
    for (let i = 0; i + 5 < sampledRaysWorld.length; i += 6) {
      const ray = (j: number) => ({ x: sampledRaysWorld[j], y: sampledRaysWorld[j+1], z: sampledRaysWorld[j+2] });
      path([ray(i), ray(i + 3)], '#22d3ee33', 1);
    }
  }
  if (!props.drivingMode) path(props.plannedWaypoints, '#38bdf888', 2, false, true);
  if (layers.showGtTrajectory) path(props.gtTrajectory.map(p => p.position), '#34d399');
  if (layers.showEstTrajectory) {
    path(props.estTrajectory.map(p => p.position), '#fb7185');
    if (props.externalTrajectory) path(props.externalTrajectory.map(p => p.position), '#c084fc');
  }
  if (layers.sceneMode !== 'hidden') {
    for (const actor of props.dynamicStates) {
      // The perspective renderer draws the same vehicle/pedestrian meshes as
      // WebGL. Small markers are useful only in the overhead schematic.
      if (overhead) {
        ctx.fillStyle = actor.id === props.selectedObjectId ? '#fff' : '#fbbf24';
        dot(actor.pose.position, 7);
      }
      if (layers.showDynamicVectors) {
        const { x, y, z } = actor.pose.position, velocity = actor.linearVelocityWorld;
        path([actor.pose.position, { x: x + velocity.x, y: y + velocity.y, z: z + velocity.z }], '#fbbf24');
      }
    }
  }
  if (layers.showLiveScan || layers.showDopplerField) {
    const r = axes(pose.quaternion), origin = pose.position;
    const size = clamp(layers.pointSize * 9, 1.8, 7);
    const step = Math.max(1, Math.ceil(latestScan.length / 32000));
    for (let i = 0; i < latestScan.length; i += step) {
      const pt = latestScan[i], { x, y, z } = pt;
      const dx = r[0]*x + r[1]*y + r[2]*z, dy = r[3]*x + r[4]*y + r[5]*z, dz = r[6]*x + r[7]*y + r[8]*z;
      const world = { x: origin.x + dx, y: origin.y + dy, z: origin.z + dz };
      ctx.fillStyle = displayRgbCss(props.colorPoint(pt, latestSlamOutput?.pointResiduals?.[i] ?? 0,
        latestSlamOutput?.dynamicMask?.[i] === 1, layers.colorMode, .1, props.lidarModality));
      if (layers.showLiveScan) dot(world, size);
      if (layers.showDopplerField && i % 4 === 0 && hasDopplerMeasurement(pt, props.lidarModality) && Math.abs(pt.doppler) > .35) {
        const k = clamp(dopplerRangeRate(pt.doppler, props.dopplerSignConvention) * .25, -4.5, 4.5) / Math.max(.01, Math.hypot(dx, dy, dz));
        path([world, { x: world.x + dx * k, y: world.y + dy * k, z: world.z + dz * k }],
          displayRgbCss(pointDopplerDisplayColor(pt, props.lidarModality)), 1);
      }
    }
  }
  if (layers.showContactPoints) {
    ctx.fillStyle = '#ef4444';
    props.physicsContactPoints?.forEach(p => dot(p, 7));
  }
  const waypoints = props.customRouteWaypoints ?? [];
  const dense = waypoints.length > 40;
  path(waypoints, dense ? '#22d3ee' : '#fde047', 2, props.customRouteClosed, true);
  waypoints.forEach((p, i) => {
    if (dense && i !== props.activeRouteWaypointIndex) return;
    ctx.fillStyle = props.activeRouteWaypointIndex === i ? '#4ade80' : '#fde047';
    dot(p, 8, true);
  });
  if (overhead) {
    const p = project(pose.position)!;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-heading(pose.quaternion));
    ctx.fillStyle = '#67e8f9'; ctx.lineWidth = 2; ctx.strokeStyle = '#083344';
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -8); ctx.lineTo(-5, 0); ctx.lineTo(-9, 8); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
}

/** Cache the expensive textured pass when only scans or HUD state change. */
class StreetView {
  private readonly raster: StreetRasterizer;
  private readonly back = document.createElement('canvas');
  private readonly point = new THREE.Vector3();
  private readonly terrain?: THREE.MeshStandardMaterial;
  private readonly angles = new ChaseAngles();
  private readonly actorMeshes = new Map<string, THREE.Group>();
  private actorSources?: Props['dynamicObjects'];
  private actorImports?: Props['importedMeshes'];
  private actorLighting = '';
  private lastKey = '';

  constructor(readonly root: THREE.Object3D, readonly width: number, readonly height: number, readonly carrier: Props['carrierType'], readonly cruising: boolean) {
    const terrain = root.getObjectByName('hill-terrain') as THREE.Mesh | undefined;
    if (terrain?.material instanceof THREE.MeshStandardMaterial) this.terrain = terrain.material;
    const scale = cruising ? Math.min(1, 640 / width, 384 / height) : Math.min(1, 1200 / width, 720 / height);
    this.back.width = Math.max(1, Math.round(width * scale));
    this.back.height = Math.max(1, Math.round(height * scale));
    this.raster = new StreetRasterizer(this.back.width, this.back.height);
  }

  dispose() {
    for (const mesh of this.actorMeshes.values()) disposeObject3DResources(mesh);
    this.actorMeshes.clear();
  }

  private updateActors(props: Props) {
    const lighting = `${props.environment.timeOfDay}/${props.environment.weather}`;
    if (this.actorSources === props.dynamicObjects && this.actorImports === props.importedMeshes && this.actorLighting === lighting) return;
    this.dispose();
    for (const object of props.dynamicObjects) {
      const mesh = buildHighFidelityObjectMesh(object, props.importedMeshes, {
        wireframe: false, translucent: false, env: props.environment, anisotropy: 1,
      });
      mesh.position.set(object.position.x, object.position.y, object.position.z);
      mesh.rotation.set(object.rotationEuler.x, object.rotationEuler.y, object.rotationEuler.z, 'ZYX');
      this.actorMeshes.set(object.id, mesh);
    }
    this.actorSources = props.dynamicObjects;
    this.actorImports = props.importedMeshes;
    this.actorLighting = lighting;
    this.lastKey = '';
  }

  draw(ctx: Drawing, props: Props, now: number, look: {yaw:number; pitch:number}, drive?: DriveView) {
    this.updateActors(props);
    const display = drive?.sample(now) ?? props.egoTruth;
    const pos = display.pose.position;
    const q = drive ? (display.carrierPose ?? display.pose).quaternion : display.pose.quaternion;
    const mode = props.layers.cameraMode, light = props.environment.timeOfDay;
    const hidden = props.layers.sceneMode === 'hidden';
    const actorPoses = props.dynamicStates.map(state => {
      const { position: p, quaternion: r } = state.pose;
      return [state.id, p.x, p.y, p.z, r.x, r.y, r.z, r.w].join(',');
    }).join(';');
    const key = [props.carrierRig?.group.uuid, this.terrain?.version, mode, hidden, light, look.yaw, look.pitch,
      pos.x, pos.y, pos.z, q.x, q.y, q.z, q.w, actorPoses].join('/');
    if (this.lastKey !== key) {
      const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
      if (drive) {
        const slope = isHillSite(props.scenePreset) ? Math.atan2(fwd.z, Math.hypot(fwd.x, fwd.y)) : 0;
        this.angles.update(now, drive.generation, Math.atan2(fwd.y, fwd.x), slope);
        const horizontal = Math.cos(this.angles.slope);
        const heading = this.angles.yaw + look.yaw;
        fwd.set(Math.cos(heading) * horizontal, Math.sin(heading) * horizontal, Math.sin(this.angles.slope));
      }
      const eye = new THREE.Vector3().copy(pos), target = eye.clone();
      if (mode === 'first_person') {
        eye.addScaledVector(fwd, .55); eye.z -= .18;
        target.copy(eye).addScaledVector(fwd, 26);
      } else {
        const chase = chaseView(this.carrier, props.scenePreset, pos.z, drive ? look.pitch : 0, mode === 'lidar_view');
        eye.addScaledVector(fwd, -chase.distance);
        eye.z = chase.eyeZ;
        target.addScaledVector(fwd, chase.ahead);
        target.z = chase.targetZ;
        if (isHillSite(props.scenePreset)) {
          eye.z -= fwd.z * chase.distance;
          target.z += fwd.z * chase.ahead;
          const floor = evaluateTerrainHeight(props.scenePreset,eye.x,eye.y,0);
          if (Number.isFinite(floor)) eye.z = Math.max(eye.z, floor + .45);
        }
      }
      this.raster.begin(eye, target, light);
      if (!hidden) {
        this.raster.draw(this.root);
        for (const state of props.dynamicStates) {
          const mesh = this.actorMeshes.get(state.id);
          if (!mesh) continue;
          const { position: p, quaternion: r } = state.pose;
          mesh.position.set(p.x, p.y, p.z);
          mesh.quaternion.set(r.x, r.y, r.z, r.w);
          this.raster.draw(mesh);
        }
        if (mode !== 'first_person' && props.carrierRig) {
          props.carrierRig.pose(display);
          this.raster.draw(props.carrierRig.group);
        }
        this.back.getContext('2d')!.putImageData(this.raster.pixels, 0, 0);
      }
      this.lastKey = key;
    }
    if (hidden) {
      ctx.fillStyle = '#070B13';
      ctx.fillRect(0, 0, this.width, this.height);
    } else ctx.drawImage(this.back, 0, 0, this.width, this.height);
    // Keep observations at their committed scan pose, even between scans.
    drawLayers(ctx, props, (p, checkVisibility) => {
      const v = this.raster.project(this.point.copy(p), checkVisibility);
      return v && { x: v.x * this.width / this.back.width, y: v.y * this.height / this.back.height };
    }, false);
  }
}

export function SoftwareViewport(props: Props) {
  const { street, layers, playMode, locale, routePickMode } = props;
  const zh = locale === 'zh';
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const [scale, setScale] = useState(7);
  const [center, setCenter] = useState<XY | null>(null);
  const look = useRef({yaw:0, pitch:0, pointer:-1, x:0, y:0, dirty:false});
  const pan = useRef<{ from: XY; center: XY; moved: boolean } | null>(null);
  const perspective = !!street && !routePickMode && ['solid', 'hidden'].includes(layers.sceneMode)
    && ['third_person', 'first_person', 'lidar_view'].includes(layers.cameraMode);
  const latest = useRef({ props, scale, center, perspective });
  useEffect(() => { latest.current = { props, scale, center, perspective }; });
  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext('2d');
    if (!ctx) return;
    let streetView: StreetView | undefined;
    let drive: DriveView | undefined;
    let received: typeof latest.current | undefined;
    let motionUntil = -Infinity;
    let frame = 0, renders = 0, start = performance.now(), lastDraw = -Infinity;
    let rendered: typeof latest.current | undefined;
    const resize = new ResizeObserver(() => { rendered = undefined; });
    resize.observe(surface);
    function refresh(now: number) {
      frame = requestAnimationFrame(refresh);
      const current = latest.current;
      const { props: p, scale, center, perspective } = current;
      if (received !== current) {
        received = current;
        if (perspective && p.layers.cameraMode === 'third_person' && p.drivingMode) {
          drive ??= new DriveView();
          const period = p.scanPeriodMs ?? 100;
          const generation = drive.generation;
          const moving = drive.update(p.egoTruth, now, p.simRunning, [p.scenePreset, p.carrierType, period].join('/'), period, p.driveSamples);
          // Keep one size between scans. Restore full detail on stop, pause or teleport.
          // A slow raster can miss a scan. Clearing interpolation on a gap
          // should not promote an already moving vehicle to the idle resolution.
          const speed = p.egoTruth.velocityBody;
          if (moving || (p.simRunning && Math.hypot(speed.x, speed.y, speed.z) > .15)) {
            motionUntil = now + Math.max(350, 2 * period);
          }
          else if (!p.simRunning || drive.generation !== generation) motionUntil = -Infinity;
        } else {
          drive = undefined;
          motionUntil = -Infinity;
        }
      }
      const cruising = now < motionUntil;
      if (!look.current.dirty && rendered === current && !drive?.active && !!streetView?.cruising === cruising) return;
      if (now - lastDraw < (cruising ? 24 : perspective ? 100 : 32)) return;
      const width = surface.clientWidth, height = surface.clientHeight;
      if (!width || !height) return;
      rendered = current;
      lastDraw = now;
      if (!perspective) look.current.dirty = false;
      const dpr = perspective ? 1 : Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (surface.width !== w || surface.height !== h) { surface.width = w; surface.height = h; }
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (perspective && p.street) {
        view.current = null;
        if (streetView?.root !== p.street || streetView.width !== width || streetView.height !== height || streetView.carrier !== p.carrierType || streetView.cruising !== cruising) {
          streetView?.dispose();
          streetView = new StreetView(p.street, width, height, p.carrierType, cruising);
        }
        streetView.draw(ctx!, p, now, look.current, drive);
        look.current.dirty = false;
      } else {
        streetView?.dispose();
        streetView = undefined;
        const v = { width, height, dpr, scale, center: center ?? p.egoTruth.pose.position };
        view.current = v;
        drawStatic(ctx!, v, p);
        drawLayers(ctx!, p, point => ({ x: px(v, point.x), y: py(v, point.y) }), true);
      }
      renders++;
      if (now - start >= 1000) {
        p.onRenderFps?.(Math.round(renders * 1000 / (now - start)));
        start = now; renders = 0;
      }
    }
    frame = requestAnimationFrame(refresh);
    return () => { resize.disconnect(); cancelAnimationFrame(frame); streetView?.dispose(); };
  }, []);
  useEffect(() => { setCenter(null); }, [props.scenePreset]);
  const zoom = (factor: number) => setScale(s => clamp(s * factor, .15, 65));
  const streetLabel = props.scenePreset === 'bistro_exterior' ? (zh ? '街景' : 'Street') : (zh ? '三维场景' : '3D scene');
  const label = perspective ? (zh ? '软件渲染 · ' : 'CPU · ') + streetLabel : (zh ? '软件渲染 · 俯视' : 'CPU · Overhead');
  const button = 'flex h-7 w-7 items-center justify-center rounded text-slate-200 hover:bg-slate-700';
  return <div className="relative h-full w-full overflow-hidden bg-slate-950">
    <canvas ref={canvas} data-software-gl="1" aria-label={label}
      className={'block h-full w-full touch-none ' + (perspective ? '' : routePickMode ? 'cursor-crosshair' : 'cursor-grab')}
      onWheel={e => { if (!perspective) zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); }}
      onDoubleClick={() => {
        if (perspective) Object.assign(look.current, {yaw:0, pitch:0, dirty:true});
      }}
      onPointerDown={e => {
        if (perspective && layers.cameraMode === 'third_person' && props.drivingMode && e.button === 0) {
          e.currentTarget.setPointerCapture(e.pointerId);
          Object.assign(look.current, {pointer:e.pointerId, x:e.clientX, y:e.clientY});
          return;
        }
        const v = view.current;
        if (!v) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { from: { x: e.clientX, y: e.clientY }, center: v.center, moved: false };
      }}
      onLostPointerCapture={() => { look.current.pointer = -1; }}
      onPointerMove={e => {
        const l = look.current;
        if (l.pointer === e.pointerId && perspective) {
          l.yaw -= (e.clientX-l.x)*.0055;
          l.pitch = clamp(l.pitch + (e.clientY-l.y)*.004,-.55,.65);
          l.x = e.clientX;
          l.y = e.clientY;
          l.dirty = true;
          return;
        }
        const v = view.current, drag = pan.current;
        if (!drag || !v) return;
        const dx = e.clientX - drag.from.x, dy = e.clientY - drag.from.y;
        if (Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        setCenter({ x: drag.center.x - dx / v.scale, y: drag.center.y + dy / v.scale });
      }}
      onPointerCancel={() => { pan.current = null; }}
      onPointerUp={e => {
        const v = view.current, drag = pan.current;
        pan.current = null;
        if (!v || !drag || drag.moved) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const { x, y } = meters(v, e.clientX - rect.left, e.clientY - rect.top);
        if (routePickMode && props.onPickRoutePoint) {
          if (isHillSite(props.scenePreset)) {
            const floor = evaluateTerrainHeight(props.scenePreset,x,y,0);
            const entry = MeshBvhRegistry.getByKey('imported_' + builtInAssetId(props.scenePreset));
            if (!Number.isFinite(floor) || !entry) return;
            // Follow the same visible-surface rule as the WebGL picker.
            const ray = new THREE.Ray(new THREE.Vector3(x,y,entry.boundsMax.z+1), new THREE.Vector3(0,0,-1));
            const hit = entry.bvh.raycastFirst(ray, THREE.DoubleSide);
            if (!hit || Math.abs(hit.point.z - floor) >= .02) return;
            const lift = props.carrierType === 'uav' ? props.routeDefaultAltM ?? 14 : .2;
            props.onPickRoutePoint({ x, y, z: floor + lift });
            return;
          }
          const z = props.carrierType === 'uav' ? props.routeDefaultAltM ?? 14
            : evaluateTerrainHeight(props.scenePreset, x, y, props.worldDims.terrainAmplitudeM) + .25;
          props.onPickRoutePoint({ x, y, z });
          return;
        }
        const actor = props.dynamicStates.find(a => Math.hypot(a.pose.position.x - x, a.pose.position.y - y) * v.scale < 10);
        const object = props.staticObjects.find(o => Math.abs(o.position.x - x) < o.dimensions.x / 2 && Math.abs(o.position.y - y) < o.dimensions.y / 2);
        props.onSelectObject(actor?.id ?? object?.id ?? null);
      }} />
    <div className={'absolute left-3 flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950/85 px-2 py-1 text-xs text-slate-300 ' + (playMode || props.drivingMode ? 'top-14 max-[1341px]:top-[88px] max-[841px]:top-[145px]' : 'top-3')}>
      <span className="mr-1 max-[1100px]:hidden">{label}</span>
      {!perspective && <>
        <button className={button} title={zh ? '放大' : 'Zoom in'} onClick={() => zoom(1.25)}><Plus size={15} /></button>
        <button className={button} title={zh ? '缩小' : 'Zoom out'} onClick={() => zoom(.8)}><Minus size={15} /></button>
        <button className={button} title={zh ? '跟随载体' : 'Follow carrier'} onClick={() => setCenter(null)}><Crosshair size={15} /></button>
      </>}
      {street && !routePickMode && <button className={button} title={perspective ? (zh ? '俯视' : 'Overhead') : streetLabel}
        onClick={() => props.onUpdateLayers(perspective ? { cameraMode: 'top_down' } : { cameraMode: 'third_person', sceneMode: 'solid' })}>
        {perspective ? <Layers size={15} /> : <Box size={15} />}</button>}
      <button className={button + (layers.showLiveScan ? ' bg-cyan-800' : '')} title={zh ? '实时点云' : 'Live scan'}
        aria-pressed={layers.showLiveScan} onClick={() => props.onUpdateLayers({ showLiveScan: !layers.showLiveScan })}><ScanLine size={15} /></button>
    </div>
  </div>;
}
