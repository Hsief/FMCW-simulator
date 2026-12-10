/**
 * Standard Scientific Robotics & SLAM Dataset Exporters + Project Save/Restore:
 *  - PCD v0.7 ASCII point cloud (x, y, z, intensity, doppler, timestamp)
 *  - PLY ASCII point cloud
 *  - CSV point cloud
 *  - Binary FMCW point cloud (.fmcwbin, 40B/pt with int64 nanosecond timestamps)
 *  - IMU CSV (timestamp, ax, ay, az, gx, gy, gz)
 *  - Calibration JSON
 *  - TUM Trajectory (GT & Estimated)
 *  - Experiment Report JSON & Batch Benchmark CSV
 *  - Full Project Snapshot Save & Restore (.fmcwproj.json)
 */

import { encodeLidarFrameBinary } from './bridgeClient';
import type {
  BatchRunResult,
  EgoMotionConfig,
  ExperimentMode,
  FmcwLidarConfig,
  ImuConfig,
  ImuSample,
  LidarPoint,
  Pose6D,
  RecordedFrame,
  SceneObject,
  ScenePresetId,
  SequenceMetricsSummary,
  SlamAlgorithmId,
  SlamAlgorithmParams,
  WorldDimensionsConfig,
} from './types';

export function exportScanToPcd(scan: LidarPoint[]): string {
  const n = scan.length;
  const header = [
    '# .PCD v0.7 - Point Cloud Data file format (FMCW-SLAM Studio)',
    'VERSION 0.7',
    'FIELDS x y z intensity doppler timestamp ring',
    'SIZE 4 4 4 4 4 8 4',
    'TYPE F F F F F F U',
    'COUNT 1 1 1 1 1 1 1',
    `WIDTH ${n}`,
    'HEIGHT 1',
    'VIEWPOINT 0 0 0 1 0 0 0',
    `POINTS ${n}`,
    'DATA ascii',
  ];
  const rows = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    const p = scan[i];
    rows[i] = `${p.x.toFixed(5)} ${p.y.toFixed(5)} ${p.z.toFixed(5)} ${p.intensity.toFixed(4)} ${p.doppler.toFixed(5)} ${p.timestamp.toFixed(6)} ${p.ring}`;
  }
  return `${header.join('\n')}\n${rows.join('\n')}\n`;
}

export function exportAccumulatedMapToPcd(mapPointsWorld: Float32Array): string {
  const n = Math.floor(mapPointsWorld.length / 3);
  const header = [
    '# .PCD v0.7 - Accumulated 3D Map Point Cloud (FMCW-Sim)',
    'VERSION 0.7',
    'FIELDS x y z',
    'SIZE 4 4 4',
    'TYPE F F F',
    'COUNT 1 1 1',
    `WIDTH ${n}`,
    'HEIGHT 1',
    'VIEWPOINT 0 0 0 1 0 0 0',
    `POINTS ${n}`,
    'DATA ascii',
  ];
  const rows = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    rows[i] = `${mapPointsWorld[i * 3].toFixed(4)} ${mapPointsWorld[i * 3 + 1].toFixed(4)} ${mapPointsWorld[i * 3 + 2].toFixed(4)}`;
  }
  return `${header.join('\n')}\n${rows.join('\n')}\n`;
}

export function exportRecordedSequenceJson(params: {
  scenePreset: ScenePresetId;
  seed: number;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  frames: RecordedFrame[];
}): string {
  return JSON.stringify(
    {
      format: 'fmcw-sim-dataset-v1',
      exportedAt: new Date().toISOString(),
      coordinateFrame: 'ROS REP-103 (+X forward, +Y left, +Z up)',
      scenePreset: params.scenePreset,
      seed: params.seed,
      lidarConfig: params.lidarConfig,
      imuConfig: params.imuConfig,
      egoConfig: params.egoConfig,
      frameCount: params.frames.length,
      frames: params.frames.map((f) => ({
        frameIndex: f.frameIndex,
        timestamp: Number(f.timestamp.toFixed(6)),
        groundTruthPose: f.truth.pose,
        groundTruthVelocityWorld: f.truth.velocityWorld,
        slamPose: f.slamOutput.pose,
        pointCount: f.scan.length,
        points: f.scan.map((p) => [
          Number(p.x.toFixed(4)),
          Number(p.y.toFixed(4)),
          Number(p.z.toFixed(4)),
          Number(p.intensity.toFixed(3)),
          Number(p.doppler.toFixed(4)),
          Number(p.timestamp.toFixed(6)),
        ]),
        imuCount: f.imuSamples.length,
        imuSamples: f.imuSamples,
      })),
    },
    null,
    2
  );
}

export function exportScanToPly(scan: LidarPoint[]): string {
  const n = scan.length;
  const header = [
    'ply',
    'format ascii 1.0',
    'comment Exported by FMCW-SLAM Studio (ROS REP-103)',
    `element vertex ${n}`,
    'property float x',
    'property float y',
    'property float z',
    'property float intensity',
    'property float doppler',
    'property double timestamp',
    'end_header',
  ];
  const rows = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    const p = scan[i];
    rows[i] = `${p.x.toFixed(5)} ${p.y.toFixed(5)} ${p.z.toFixed(5)} ${p.intensity.toFixed(4)} ${p.doppler.toFixed(5)} ${p.timestamp.toFixed(6)}`;
  }
  return `${header.join('\n')}\n${rows.join('\n')}\n`;
}

export function exportScanToCsv(scan: LidarPoint[]): string {
  const lines = ['x,y,z,range,intensity,doppler_velocity,timestamp,timestamp_ns,time_offset,ring,range_std,doppler_std'];
  for (let i = 0; i < scan.length; i++) {
    const p = scan[i];
    lines.push(
      `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)},${p.range.toFixed(5)},${p.intensity.toFixed(4)},${p.doppler.toFixed(5)},${p.timestamp.toFixed(6)},${p.timestampNs ?? Math.round(p.timestamp * 1e9)},${p.timeOffset.toFixed(6)},${p.ring},${(p.rangeStd ?? 0).toFixed(4)},${(p.dopplerStd ?? 0).toFixed(4)}`
    );
  }
  return `${lines.join('\n')}\n`;
}

export function exportScanToBinary(frameIndex: number, scan: LidarPoint[]): ArrayBuffer {
  return encodeLidarFrameBinary(frameIndex, scan);
}

export function exportImuToCsv(samples: ImuSample[]): string {
  const lines = ['timestamp,timestamp_ns,sensor_id,ax_mps2,ay_mps2,az_mps2,gx_rads,gy_rads,gz_rads'];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    lines.push(
      `${s.timestamp.toFixed(6)},${s.timestampNs ?? Math.round(s.timestamp * 1e9)},${s.sensorId ?? 'imu_main'},${s.accel.x.toFixed(6)},${s.accel.y.toFixed(6)},${s.accel.z.toFixed(6)},${s.gyro.x.toFixed(6)},${s.gyro.y.toFixed(6)},${s.gyro.z.toFixed(6)}`
    );
  }
  return `${lines.join('\n')}\n`;
}

export function exportTrajectoryToTum(
  entries: { timestamp: number; pose: Pose6D }[],
  headerComment = 'FMCW-SLAM Studio TUM Trajectory (ROS REP-103: X fwd, Y left, Z up)'
): string {
  const lines = [`# ${headerComment}`, '# timestamp tx ty tz qx qy qz qw'];
  for (let i = 0; i < entries.length; i++) {
    const { timestamp, pose } = entries[i];
    lines.push(
      `${timestamp.toFixed(6)} ${pose.position.x.toFixed(6)} ${pose.position.y.toFixed(6)} ${pose.position.z.toFixed(6)} ${pose.quaternion.x.toFixed(6)} ${pose.quaternion.y.toFixed(6)} ${pose.quaternion.z.toFixed(6)} ${pose.quaternion.w.toFixed(6)}`
    );
  }
  return `${lines.join('\n')}\n`;
}

export function exportCalibrationJson(lidarConfig: FmcwLidarConfig, imuConfig: ImuConfig, egoConfig?: EgoMotionConfig): string {
  return JSON.stringify(
    {
      platform: 'FMCW-SLAM Studio',
      coordinate_frame: 'ROS REP-103 (+X forward, +Y left, +Z up)',
      quaternion_order: '[x, y, z, w]',
      doppler_convention: lidarConfig.dopplerSignConvention,
      carrier_mount: egoConfig?.mount ?? null,
      fmcw_lidar: lidarConfig,
      imu: imuConfig,
    },
    null,
    2
  );
}

export function exportExperimentReportJson(params: {
  scenePreset: ScenePresetId;
  seed: number;
  algorithmId: SlamAlgorithmId;
  lidarConfig: FmcwLidarConfig;
  imuConfig: ImuConfig;
  egoConfig: EgoMotionConfig;
  slamParams: SlamAlgorithmParams;
  summary: SequenceMetricsSummary;
  frames: RecordedFrame[];
}): string {
  return JSON.stringify(
    {
      platform: 'FMCW-SLAM Studio',
      exportedAt: new Date().toISOString(),
      reproducibility: {
        seed: params.seed,
        scenePreset: params.scenePreset,
        algorithmId: params.algorithmId,
        dataHash: params.summary.dataHash,
      },
      configs: {
        lidar: params.lidarConfig,
        imu: params.imuConfig,
        egoMotion: params.egoConfig,
        slamParams: params.slamParams,
      },
      summary: params.summary,
      perFrameMetrics: params.frames.map((f) => f.evaluation),
    },
    null,
    2
  );
}

export function exportBatchResultsCsv(results: BatchRunResult[]): string {
  const lines = [
    'label,algorithm_id,status,data_hash,frames,distance_m,ate_3d_rmse_m,ate_horiz_rmse_m,ate_max_m,ate_rot_rmse_deg,rpe_trans_rmse_m,rpe_10m_m,rpe_50m_m,endpoint_drift_m,endpoint_drift_pct,vel_rmse_mps,final_heading_drift_deg,mean_doppler_res_mps,min_eigenvalue_mean,cond_num_mean,degenerate_ratio,dynamic_f1,mean_runtime_ms,loop_closures',
  ];
  const f = (v: number | null, d = 4) => (v === null ? 'N/A' : v.toFixed(d));
  for (const r of results) {
    const s = r.summary;
    lines.push(
      `"${r.label}",${s.algorithmId},${r.status},${r.dataHash},${s.frameCount},${s.totalDistanceM.toFixed(3)},${f(s.ateRmse, 5)},${f(s.ateHorizontalRmse, 5)},${f(s.ateMax, 5)},${f(s.ateRotRmseDeg, 4)},${f(s.rpeTransRmse, 5)},${f(s.rpe10mTransRmse, 4)},${f(s.rpe50mTransRmse, 4)},${f(s.endpointDriftM, 4)},${f(s.endpointDriftPct, 2)},${f(s.velocityRmse, 5)},${f(s.finalHeadingDriftDeg, 4)},${s.meanDopplerResidual.toFixed(5)},${s.minEigenvalueMean.toFixed(3)},${s.conditionNumberMean.toFixed(2)},${s.degenerateFrameRatio.toFixed(4)},${f(s.dynamicF1, 4)},${s.meanRuntimeMs.toFixed(3)},${s.loopClosuresCount}`
    );
  }
  return `${lines.join('\n')}\n`;
}

export interface ProjectSnapshotFile {
  schemaVersion: '2.0' | '2.1';
  savedAt: string;
  experimentMode: ExperimentMode;
  appMode?: 'play' | 'research';
  scenePreset: ScenePresetId;
  seed: number;
  worldDims: WorldDimensionsConfig;
  environment?: { timeOfDay: 'day' | 'dusk' | 'night'; weather: 'clear' | 'overcast' | 'fog' | 'rain' };
  customSceneObjects: SceneObject[];
  egoConfig: EgoMotionConfig;
  lidarConfig: FmcwLidarConfig;
  secondaryLidarConfig?: FmcwLidarConfig;
  imuConfig: ImuConfig;
  algorithmId: SlamAlgorithmId;
  slamParams: SlamAlgorithmParams;
}

export function exportProjectSnapshotJson(snapshot: ProjectSnapshotFile): string {
  return JSON.stringify(snapshot, null, 2);
}

export function parseProjectSnapshotJson(text: string): ProjectSnapshotFile {
  const parsed = JSON.parse(text) as ProjectSnapshotFile;
  if (!parsed || !parsed.scenePreset || !parsed.lidarConfig || !parsed.egoConfig) {
    throw new Error('Invalid .fmcwproj.json project file structure');
  }
  return parsed;
}

/** Compact shareable configuration encoded in URL `#share=...` */
export interface ShareableProjectPayload {
  v: 1;
  mode: 'play' | 'research';
  scene: ScenePresetId;
  seed: number;
  tod: 'day' | 'dusk' | 'night';
  weather: 'clear' | 'overcast' | 'fog' | 'rain';
  carrier: EgoMotionConfig['carrierType'];
  trajMode: EgoMotionConfig['mode'];
  speed: number;
  alg: SlamAlgorithmId;
  lidar: Pick<
    FmcwLidarConfig,
    | 'presetId'
    | 'modality'
    | 'scanMechanism'
    | 'scanPattern'
    | 'scanRateHz'
    | 'rings'
    | 'azimuthSamples'
    | 'horizontalFovDeg'
    | 'verticalFovMinDeg'
    | 'verticalFovMaxDeg'
    | 'maxRange'
  >;
  blindDriving?: boolean;
}

function toBase64Url(utf8Str: string): string {
  const bytes = new TextEncoder().encode(utf8Str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeShareableProjectHash(payload: ShareableProjectPayload): string {
  return `#share=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeShareableProjectHash(hashOrUrl: string): ShareableProjectPayload | null {
  try {
    const idx = hashOrUrl.indexOf('share=');
    if (idx < 0) return null;
    const raw = hashOrUrl.slice(idx + 6).split('&')[0].trim();
    if (!raw) return null;
    const parsed = JSON.parse(fromBase64Url(raw)) as ShareableProjectPayload;
    if (!parsed || parsed.v !== 1 || !parsed.scene || !parsed.lidar) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildShareableProjectUrl(payload: ShareableProjectPayload): string {
  const hash = encodeShareableProjectHash(payload);
  if (typeof window === 'undefined') return hash;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}${hash}`;
}

export function triggerTextDownload(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function triggerBinaryDownload(filename: string, buffer: ArrayBuffer): void {
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
