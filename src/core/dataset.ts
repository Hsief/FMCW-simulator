/**
 * Real Dataset Management Center Engine:
 * - Parsers for PCD (v0.7 ASCII / Binary), PLY (ASCII), CSV (customizable column mapping),
 *   Float32 BIN (KITTI / Boreas-RT), TUM Trajectory, IMU CSV, and Calibration JSON/YAML.
 * - Deterministic FNV-1a data hashing for reproducible locked-observation benchmarking.
 * - Strict integrity inspection: explicitly flags missing Doppler, per-point timestamps, or GT
 *   and NEVER fabricates missing sensor fields.
 * - Mode B Non-Destructive Dataset Perturbation generator (versioned derived copy).
 * - Built-in deterministic FMCW-LIO / Boreas-RT schema sample datasets for instant workflow testing.
 */

import { SeededRandom, quatNormalize, vecNorm } from './math';
import { EgoTrajectoryController, buildDynamicActorsForPreset, createDefaultEgoConfig, createDefaultImuConfig, createDefaultLidarConfig } from './scenes';
import { ImuSimulator, simulateFmcwScan } from './sensor';
import { WORLD_PRESET_META, WorldChunkManager } from './world';
import type {
  DatasetFieldIntegrity,
  DatasetSequenceFrame,
  ImuSample,
  LidarPoint,
  ManagedDataset,
  PerturbationConfig,
  Pose6D,
} from './types';

/** Fast deterministic FNV-1a 32-bit hex hash for dataset/observation lock verification */
export function computeDataHash(input: string | Float32Array | number[]): string {
  let h = 0x811c9dc5;
  if (typeof input === 'string') {
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  } else {
    const stride = Math.max(1, Math.floor(input.length / 4096));
    for (let i = 0; i < input.length; i += stride) {
      const q = Math.round(input[i] * 1000);
      h ^= q & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (q >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return `fnv1a_${h.toString(16).padStart(8, '0')}`;
}

export interface CsvColumnMapping {
  xCol: number;
  yCol: number;
  zCol: number;
  intensityCol: number; // -1 if absent
  dopplerCol: number;   // -1 if absent
  timestampCol: number; // -1 if absent
  ringCol: number;      // -1 if absent
  timeUnitScale: number; // 1 = seconds, 1e-3 = ms, 1e-6 = us, 1e-9 = ns
  dopplerSignFlip: number; // +1 or -1
  coordinateTransform: 'ros_rep103' | 'kitti_cam_to_ros' | 'z_up_flip_y';
}

export function createDefaultCsvMapping(): CsvColumnMapping {
  return {
    xCol: 0,
    yCol: 1,
    zCol: 2,
    intensityCol: 3,
    dopplerCol: 4,
    timestampCol: 5,
    ringCol: -1,
    timeUnitScale: 1,
    dopplerSignFlip: 1,
    coordinateTransform: 'ros_rep103',
  };
}

function transformCoord(x: number, y: number, z: number, mode: CsvColumnMapping['coordinateTransform']): [number, number, number] {
  if (mode === 'kitti_cam_to_ros') return [z, -x, -y];
  if (mode === 'z_up_flip_y') return [x, -y, z];
  return [x, y, z];
}

/** Parse standard PCL PCD v0.7 ASCII text into LidarPoint[] + honest field integrity flags */
export function parsePcdAscii(
  text: string,
  dopplerSignFlip = 1
): { points: LidarPoint[]; hasIntensity: boolean; hasDoppler: boolean; hasTimestamp: boolean; hasRing: boolean } {
  const lines = text.split(/\r?\n/);
  let fields: string[] = [];
  let dataStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    if (line.toUpperCase().startsWith('FIELDS')) {
      fields = line.split(/\s+/).slice(1).map((f) => f.toLowerCase());
    } else if (line.toUpperCase().startsWith('DATA')) {
      dataStart = i + 1;
      break;
    }
  }

  const idxX = fields.indexOf('x');
  const idxY = fields.indexOf('y');
  const idxZ = fields.indexOf('z');
  const idxI = fields.findIndex((f) => f === 'intensity' || f === 'reflectivity' || f === 'i');
  const idxD = fields.findIndex((f) => f === 'doppler' || f === 'velocity' || f === 'radial_velocity' || f === 'v_doppler' || f === 'doppler_velocity');
  const idxT = fields.findIndex((f) => f === 'timestamp' || f === 'time' || f === 't' || f === 'offset_time');
  const idxR = fields.findIndex((f) => f === 'ring' || f === 'channel' || f === 'line');

  const points: LidarPoint[] = [];
  let minT = Infinity;

  for (let i = dataStart; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(/\s+/);
    const x = idxX >= 0 ? Number(cols[idxX]) : Number(cols[0]);
    const y = idxY >= 0 ? Number(cols[idxY]) : Number(cols[1]);
    const z = idxZ >= 0 ? Number(cols[idxZ]) : Number(cols[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const intensity = idxI >= 0 ? Number(cols[idxI]) || 0.5 : 0.5;
    const doppler = idxD >= 0 ? (Number(cols[idxD]) || 0) * dopplerSignFlip : 0;
    const ts = idxT >= 0 ? Number(cols[idxT]) || 0 : 0;
    const ring = idxR >= 0 ? Math.round(Number(cols[idxR]) || 0) : 0;
    if (idxT >= 0 && ts < minT) minT = ts;
    points.push({
      x, y, z,
      range: Math.hypot(x, y, z),
      intensity: Math.max(0, Math.min(1, intensity > 1.5 ? intensity / 255 : intensity)),
      doppler,
      timestamp: ts,
      timeOffset: 0,
      ring,
    });
  }

  if (idxT >= 0 && Number.isFinite(minT)) {
    for (let i = 0; i < points.length; i++) {
      points[i].timeOffset = Math.max(0, points[i].timestamp - minT);
    }
  }

  return {
    points,
    hasIntensity: idxI >= 0,
    hasDoppler: idxD >= 0,
    hasTimestamp: idxT >= 0,
    hasRing: idxR >= 0,
  };
}

/** Parse PLY ASCII point cloud */
export function parsePlyAscii(
  text: string,
  dopplerSignFlip = 1
): { points: LidarPoint[]; hasIntensity: boolean; hasDoppler: boolean; hasTimestamp: boolean } {
  const lines = text.split(/\r?\n/);
  const props: string[] = [];
  let vertexCount = 0;
  let dataStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('element vertex')) {
      vertexCount = parseInt(line.split(/\s+/)[2] || '0', 10);
    } else if (line.startsWith('property ')) {
      const toks = line.split(/\s+/);
      props.push(toks[toks.length - 1].toLowerCase());
    } else if (line === 'end_header') {
      dataStart = i + 1;
      break;
    }
  }

  const idxX = props.indexOf('x');
  const idxY = props.indexOf('y');
  const idxZ = props.indexOf('z');
  const idxI = props.findIndex((p) => p === 'intensity' || p === 'scalar_intensity' || p === 'reflectivity');
  const idxD = props.findIndex((p) => p === 'doppler' || p === 'velocity' || p === 'radial_velocity');
  const idxT = props.findIndex((p) => p === 'timestamp' || p === 'time' || p === 't');

  const points: LidarPoint[] = [];
  const limit = vertexCount > 0 ? Math.min(lines.length, dataStart + vertexCount) : lines.length;
  for (let i = dataStart; i < limit; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(/\s+/);
    const x = Number(cols[idxX >= 0 ? idxX : 0]);
    const y = Number(cols[idxY >= 0 ? idxY : 1]);
    const z = Number(cols[idxZ >= 0 ? idxZ : 2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const rawI = idxI >= 0 ? Number(cols[idxI]) || 0.5 : 0.5;
    points.push({
      x, y, z,
      range: Math.hypot(x, y, z),
      intensity: Math.max(0, Math.min(1, rawI > 1.5 ? rawI / 255 : rawI)),
      doppler: idxD >= 0 ? (Number(cols[idxD]) || 0) * dopplerSignFlip : 0,
      timestamp: idxT >= 0 ? Number(cols[idxT]) || 0 : 0,
      timeOffset: 0,
      ring: 0,
    });
  }

  return { points, hasIntensity: idxI >= 0, hasDoppler: idxD >= 0, hasTimestamp: idxT >= 0 };
}

/** Parse CSV point cloud using configurable field mapping */
export function parseCsvPointCloud(
  text: string,
  mapping: CsvColumnMapping
): { points: LidarPoint[]; headers: string[]; hasIntensity: boolean; hasDoppler: boolean; hasTimestamp: boolean } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));
  if (lines.length === 0) return { points: [], headers: [], hasIntensity: false, hasDoppler: false, hasTimestamp: false };

  const firstTokens = lines[0].split(/[,\s;]+/).map((s) => s.trim());
  const hasHeader = firstTokens.some((tok) => Number.isNaN(Number(tok)));
  const headers = hasHeader ? firstTokens : firstTokens.map((_, i) => `col_${i}`);
  const startRow = hasHeader ? 1 : 0;

  // Auto-detect named columns when header exists and default indices are used
  let { xCol, yCol, zCol, intensityCol, dopplerCol, timestampCol, ringCol } = mapping;
  if (hasHeader) {
    const low = headers.map((h) => h.toLowerCase());
    const fx = low.findIndex((h) => h === 'x');
    const fy = low.findIndex((h) => h === 'y');
    const fz = low.findIndex((h) => h === 'z');
    if (fx >= 0) xCol = fx;
    if (fy >= 0) yCol = fy;
    if (fz >= 0) zCol = fz;
    const fi = low.findIndex((h) => h.includes('intens') || h.includes('reflect'));
    const fd = low.findIndex((h) => h.includes('doppler') || h.includes('vel'));
    const ft = low.findIndex((h) => h.includes('time') || h === 't' || h === 'ts');
    const fr = low.findIndex((h) => h === 'ring' || h === 'channel');
    if (fi >= 0) intensityCol = fi;
    if (fd >= 0) dopplerCol = fd;
    if (ft >= 0) timestampCol = ft;
    if (fr >= 0) ringCol = fr;
  }

  const points: LidarPoint[] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i].split(/[,\s;]+/);
    const rx = Number(cols[xCol]);
    const ry = Number(cols[yCol]);
    const rz = Number(cols[zCol]);
    if (!Number.isFinite(rx) || !Number.isFinite(ry) || !Number.isFinite(rz)) continue;
    const [x, y, z] = transformCoord(rx, ry, rz, mapping.coordinateTransform);
    const rawI = intensityCol >= 0 && cols[intensityCol] !== undefined ? Number(cols[intensityCol]) : 0.5;
    const rawD = dopplerCol >= 0 && cols[dopplerCol] !== undefined ? Number(cols[dopplerCol]) : 0;
    const rawT = timestampCol >= 0 && cols[timestampCol] !== undefined ? Number(cols[timestampCol]) * mapping.timeUnitScale : 0;
    const ring = ringCol >= 0 && cols[ringCol] !== undefined ? Math.round(Number(cols[ringCol]) || 0) : 0;
    points.push({
      x, y, z,
      range: Math.hypot(x, y, z),
      intensity: Number.isFinite(rawI) ? Math.max(0, Math.min(1, rawI > 1.5 ? rawI / 255 : rawI)) : 0.5,
      doppler: Number.isFinite(rawD) ? rawD * mapping.dopplerSignFlip : 0,
      timestamp: Number.isFinite(rawT) ? rawT : 0,
      timeOffset: 0,
      ring,
    });
  }

  return {
    points,
    headers,
    hasIntensity: intensityCol >= 0 && intensityCol < headers.length,
    hasDoppler: dopplerCol >= 0 && dopplerCol < headers.length,
    hasTimestamp: timestampCol >= 0 && timestampCol < headers.length,
  };
}

/** Parse binary Float32 LiDAR file (4 floats = KITTI xyzi, 5 or 6 floats = Boreas-RT / FMCW xyzid[t]) */
export function parseBinaryLidar(
  buffer: ArrayBuffer,
  floatsPerPoint: 4 | 5 | 6 = 6,
  dopplerSignFlip = 1
): { points: LidarPoint[]; hasDoppler: boolean; hasTimestamp: boolean } {
  const view = new Float32Array(buffer);
  const count = Math.floor(view.length / floatsPerPoint);
  const points: LidarPoint[] = new Array(count);
  let valid = 0;
  for (let i = 0; i < count; i++) {
    const base = i * floatsPerPoint;
    const x = view[base];
    const y = view[base + 1];
    const z = view[base + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const rawI = floatsPerPoint >= 4 ? view[base + 3] : 0.5;
    const doppler = floatsPerPoint >= 5 ? view[base + 4] * dopplerSignFlip : 0;
    const ts = floatsPerPoint >= 6 ? view[base + 5] : 0;
    points[valid++] = {
      x, y, z,
      range: Math.hypot(x, y, z),
      intensity: Math.max(0, Math.min(1, rawI > 1.5 ? rawI / 255 : rawI)),
      doppler,
      timestamp: ts,
      timeOffset: 0,
      ring: 0,
    };
  }
  points.length = valid;
  return { points, hasDoppler: floatsPerPoint >= 5, hasTimestamp: floatsPerPoint >= 6 };
}

/** Parse TUM trajectory text: timestamp tx ty tz qx qy qz qw */
export function parseTumTrajectory(text: string): { timestamp: number; pose: Pose6D }[] {
  const out: { timestamp: number; pose: Pose6D }[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const c = line.split(/[,\s]+/).map(Number);
    if (c.length < 8 || c.some((v) => !Number.isFinite(v))) continue;
    out.push({
      timestamp: c[0],
      pose: {
        position: { x: c[1], y: c[2], z: c[3] },
        quaternion: quatNormalize({ x: c[4], y: c[5], z: c[6], w: c[7] }),
      },
    });
  }
  return out;
}

/** Parse IMU CSV: timestamp, ax, ay, az, gx, gy, gz */
export function parseImuCsv(text: string): ImuSample[] {
  const out: ImuSample[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const c = line.split(/[,\s;]+/).map(Number);
    if (c.length < 7 || c.some((v) => !Number.isFinite(v))) continue;
    out.push({
      timestamp: c[0],
      accel: { x: c[1], y: c[2], z: c[3] },
      gyro: { x: c[4], y: c[5], z: c[6] },
      sensorId: 'imu_main',
    });
  }
  return out;
}

/** Audit dataset fields honestly — explicitly warns on missing Doppler, per-point timestamps, or GT */
export function inspectDatasetIntegrity(params: {
  frames: DatasetSequenceFrame[];
  hasIntensity: boolean;
  hasDoppler: boolean;
  hasPerPointTimestamp: boolean;
  hasRing: boolean;
}): DatasetFieldIntegrity {
  const { frames, hasIntensity, hasDoppler, hasPerPointTimestamp, hasRing } = params;
  const hasImu = frames.some((f) => f.imuSamples.length > 0);
  const hasGroundTruth = frames.length > 0 && frames.every((f) => !!f.referencePose);
  const warnings: string[] = [];

  if (!hasDoppler) {
    warnings.push('缺失径向 Doppler 速度字段：已严格保持为未提供状态，不会伪造多普勒值；仅支持几何/IMU 类算法。');
  }
  if (!hasPerPointTimestamp) {
    warnings.push('缺失逐点时间戳字段：运动去畸变(Deskew)已自动降级禁用。');
  }
  if (!hasImu) {
    warnings.push('未关联 IMU 数据流：FMCW-LIO 紧耦合算法将回退至纯 LiDAR 模式或提示不可用。');
  }
  if (!hasGroundTruth) {
    warnings.push('无真值/参考轨迹：独立评价模块将禁用 ATE/RPE/速度误差计算，绝不虚构指标。');
  }

  return {
    hasXyz: frames.some((f) => f.points.length > 0),
    hasIntensity,
    hasDoppler,
    hasPerPointTimestamp,
    hasRing,
    hasImu,
    hasGroundTruth,
    gtQuality: hasGroundTruth ? 'reference_traj' : 'no_gt',
    dopplerSignHint: hasDoppler ? 'v_d = d_w · (v_obj - v_sensor) [负值=接近]' : '无 Doppler 字段',
    warnings,
  };
}

/** Build a realistic deterministic sample dataset in FMCW-LIO / Boreas-RT format for immediate Mode A/B/C/D verification */
export function buildBuiltInSampleDataset(kind: 'fmcw_lio_sample' | 'boreas_rt_sample' = 'fmcw_lio_sample'): ManagedDataset {
  const preset = kind === 'boreas_rt_sample' ? 'large_city' : 'underground_indoor';
  const seed = kind === 'boreas_rt_sample' ? 9102 : 7701;
  const frameCount = 45;
  const dims = WORLD_PRESET_META[preset].defaultDims;
  const chunkMgr = new WorldChunkManager(preset, seed, dims);
  const dynamicActors = buildDynamicActorsForPreset(preset, dims);
  const egoCfg = createDefaultEgoConfig(preset);
  const lidarCfg = { ...createDefaultLidarConfig(), rings: 12, azimuthSamples: 96, maxRange: 95 };
  const imuCfg = createDefaultImuConfig();
  const ctrl = new EgoTrajectoryController(egoCfg.customWaypoints, egoCfg.loopClosed, preset, dims.terrainAmplitudeM);
  const imuSim = new ImuSimulator(imuCfg);
  const rng = new SeededRandom(seed);
  const dt = 1 / lidarCfg.scanRateHz;

  const frames: DatasetSequenceFrame[] = [];
  const worldMapCoords: number[] = [];
  let totalPoints = 0;

  for (let f = 0; f < frameCount; f++) {
    const t = f * dt;
    const truth = ctrl.evaluateState(t, f, egoCfg);
    const { objects: chunkStatic } = chunkMgr.getObjectsInRadius(truth.pose.position, lidarCfg.maxRange + 40);
    const { scan } = simulateFmcwScan({
      frameIndex: f,
      frameTimestamp: t,
      egoTruthAtStart: truth,
      trajectoryController: ctrl,
      egoConfig: egoCfg,
      sceneObjects: [...chunkStatic, ...dynamicActors],
      lidarConfig: lidarCfg,
      rng,
      terrainPreset: preset,
      terrainAmpM: dims.terrainAmplitudeM,
    });
    const imuSamples = f === 0 ? [] : imuSim.generateSamples(t - dt, t, f, ctrl, egoCfg, rng);
    frames.push({
      frameIndex: f,
      timestamp: t,
      points: scan,
      imuSamples,
      referencePose: truth.pose,
      referenceVelocityWorld: truth.velocityWorld,
    });
    totalPoints += scan.length;

    // Accumulate every 2nd static point into world reference cloud for Mode C Surfel reconstruction
    const q = truth.pose.quaternion;
    const p0 = truth.pose.position;
    for (let i = 0; i < scan.length; i += 2) {
      const pt = scan[i];
      const tx2 = 2 * (q.y * pt.z - q.z * pt.y);
      const ty2 = 2 * (q.z * pt.x - q.x * pt.z);
      const tz2 = 2 * (q.x * pt.y - q.y * pt.x);
      worldMapCoords.push(
        p0.x + pt.x + q.w * tx2 + (q.y * tz2 - q.z * ty2),
        p0.y + pt.y + q.w * ty2 + (q.z * tx2 - q.x * tz2),
        p0.z + pt.z + q.w * tz2 + (q.x * ty2 - q.y * tx2)
      );
    }
  }

  const accumArr = new Float32Array(worldMapCoords);
  const integrity = inspectDatasetIntegrity({
    frames,
    hasIntensity: true,
    hasDoppler: true,
    hasPerPointTimestamp: true,
    hasRing: true,
  });

  return {
    id: `ds_${kind}_${seed}`,
    name: kind === 'boreas_rt_sample' ? 'Boreas-RT 都市样本序列 (45帧 FMCW+IMU)' : 'FMCW-LIO 室内地库样本 (45帧 闭环)',
    sourceFormat: kind,
    createdAt: new Date().toISOString(),
    readOnly: true,
    dataHash: computeDataHash(accumArr),
    frameCount,
    totalPoints,
    durationSec: (frameCount - 1) * dt,
    integrity,
    frames,
    accumulatedPointsWorld: accumArr,
    calibration: imuSim.getNominalCalibration(lidarCfg.scanRateHz, lidarCfg.dopplerSignConvention),
  };
}

/**
 * Mode B: Non-destructive Dataset Perturbation.
 * Generates an independent derived version with controlled noise, Doppler bias, time offset,
 * dropouts, outliers, IMU drift, and sensor blackout windows without mutating the read-only source!
 */
export function createPerturbedDataset(source: ManagedDataset, cfg: PerturbationConfig): ManagedDataset {
  const rng = new SeededRandom(cfg.seed);
  const derivedFrames: DatasetSequenceFrame[] = [];
  let totalPoints = 0;

  for (let fi = 0; fi < source.frames.length; fi++) {
    const f = source.frames[fi];
    const inBlackout =
      cfg.blackoutStartFrame >= 0 &&
      cfg.blackoutEndFrame >= cfg.blackoutStartFrame &&
      fi >= cfg.blackoutStartFrame &&
      fi <= cfg.blackoutEndFrame;

    const pts: LidarPoint[] = [];
    if (!inBlackout) {
      for (let i = 0; i < f.points.length; i++) {
        if (cfg.extraDropoutRate > 0 && rng.next() < cfg.extraDropoutRate) continue;
        const p = f.points[i];
        const r = Math.max(0.1, p.range);
        const dr = cfg.addRangeNoiseStd > 0 ? rng.gaussian(0, cfg.addRangeNoiseStd) : 0;
        let newR = Math.max(0.2, r + dr);
        let newD = source.integrity.hasDoppler
          ? p.doppler + cfg.addDopplerBiasMps + (cfg.addDopplerNoiseStd > 0 ? rng.gaussian(0, cfg.addDopplerNoiseStd) : 0)
          : 0;
        if (cfg.extraOutlierRate > 0 && rng.next() < cfg.extraOutlierRate) {
          newR = rng.range(1.0, Math.min(80, r + 20));
          if (source.integrity.hasDoppler) newD += rng.range(-10, 10);
        }
        const scale = newR / r;
        pts.push({
          ...p,
          x: p.x * scale,
          y: p.y * scale,
          z: p.z * scale,
          range: newR,
          doppler: newD,
          timestamp: p.timestamp + cfg.addTimeOffsetSec,
        });
      }
    }

    const imus: ImuSample[] = f.imuSamples.map((s) => ({
      ...s,
      timestamp: s.timestamp + cfg.addTimeOffsetSec,
      accel: {
        x: s.accel.x + cfg.addImuAccelBias,
        y: s.accel.y + cfg.addImuAccelBias * 0.7,
        z: s.accel.z - cfg.addImuAccelBias * 0.5,
      },
      gyro: {
        x: s.gyro.x + cfg.addImuGyroBias,
        y: s.gyro.y - cfg.addImuGyroBias * 0.6,
        z: s.gyro.z + cfg.addImuGyroBias,
      },
    }));

    totalPoints += pts.length;
    derivedFrames.push({
      ...f,
      timestamp: f.timestamp + cfg.addTimeOffsetSec,
      points: pts,
      imuSamples: imus,
    });
  }

  return {
    ...source,
    id: `${source.id}_pert_${cfg.versionTag}_${cfg.seed}`,
    name: `${source.name} [扰动 ${cfg.versionTag}]`,
    createdAt: new Date().toISOString(),
    readOnly: true,
    dataHash: computeDataHash(`${source.dataHash}|${JSON.stringify(cfg)}`),
    totalPoints,
    frames: derivedFrames,
  };
}

export function createDefaultPerturbationConfig(): PerturbationConfig {
  return {
    versionTag: 'v1',
    seed: 4242,
    addRangeNoiseStd: 0.04,
    addDopplerNoiseStd: 0.08,
    addDopplerBiasMps: 0.0,
    addTimeOffsetSec: 0.0,
    extraDropoutRate: 0.05,
    extraOutlierRate: 0.02,
    addImuAccelBias: 0.05,
    addImuGyroBias: 0.005,
    blackoutStartFrame: -1,
    blackoutEndFrame: -1,
  };
}
