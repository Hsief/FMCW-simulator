/**
 * Physical LiDAR Scanning Timing Engine, 11 Scan Mechanisms, 14 Sensor Presets,
 * Non-Repetitive Coverage Analyzer & Custom CSV/JSON Profile Parser for FMCW-Sim.
 *
 * Scientific guarantees:
 * 1. Strictly preserves the mathematical relation:
 *      pointsPerSecond = pointsPerFrame * frameRateHz
 *    Never silently decimates rays when compute budget is exceeded; instead reports
 *    an explicit budget warning so researchers can adjust resolution or switch to offline mode.
 * 2. Commercial-inspired presets are explicitly marked `isApproximateModel: true` and
 *    based on public geometric/FOV literature — never claiming manufacturer firmware equivalence.
 * 3. ToF LiDAR presets strictly set `modality = 'tof'` so the sensor simulator NEVER fabricates
 *    Doppler velocity fields on non-FMCW hardware.
 */

import { DEG2RAD, RAD2DEG } from './math';
import type {
  CustomScanSample,
  FiringOrder,
  FmcwLidarConfig,
  FmcwSignalConfig,
  LidarModality,
  LidarPresetId,
  ScanBudgetReport,
  ScanMechanismId,
  ScanRaySpec,
} from './types';

export interface ScanMechanismMeta {
  id: ScanMechanismId;
  nameEn: string;
  nameZh: string;
  descriptionEn: string;
  descriptionZh: string;
  isNonRepetitive: boolean;
  caveatEn?: string;
  caveatZh?: string;
}

export const SCAN_MECHANISM_CATALOG: Record<ScanMechanismId, ScanMechanismMeta> = {
  mechanical_spinning: {
    id: 'mechanical_spinning',
    nameEn: 'Mechanical Spinning Multi-Beam',
    nameZh: '机械旋转多线扫描',
    descriptionEn: '360° rotating rotor with N vertical laser channels and per-column firing schedule.',
    descriptionZh: '360° 连续机械旋转多线阵列，支持均匀/非均匀垂直角分布及通道点火时序。',
    isNonRepetitive: false,
  },
  raster: {
    id: 'raster',
    nameEn: 'Unidirectional Raster',
    nameZh: '单向光栅扫描 (Raster)',
    descriptionEn: 'Row-by-row left-to-right sweep with horizontal flyback retrace dead time.',
    descriptionZh: '逐行单向水平扫描，包含行末回扫飞回死区时间。',
    isNonRepetitive: false,
  },
  bidirectional_raster: {
    id: 'bidirectional_raster',
    nameEn: 'Bidirectional Serpentine Raster',
    nameZh: '双向往复光栅扫描',
    descriptionEn: 'Alternating left-to-right and right-to-left serpentine sweep maximizing duty cycle.',
    descriptionZh: '奇偶行双向交替蛇形扫描，消除回扫时间并呈现交替运动畸变特征。',
    isNonRepetitive: false,
  },
  mems_lissajous: {
    id: 'mems_lissajous',
    nameEn: 'MEMS Dual-Axis Lissajous',
    nameZh: 'MEMS 微振镜李萨如扫描',
    descriptionEn: 'Coupled resonant X/Y micro-mirror harmonic sweep producing dense Lissajous coverage.',
    descriptionZh: '双轴谐振微振镜正弦耦合扫描，支持非重复相位进动与高帧率覆盖。',
    isNonRepetitive: true,
  },
  risley_prism: {
    id: 'risley_prism',
    nameEn: 'Risley Prism / Rosette',
    nameZh: 'Risley 双棱镜花瓣非重复扫描',
    descriptionEn: 'Dual counter-rotating optical wedges generating non-repetitive rosette/flower trajectories.',
    descriptionZh: '双反向旋转光学楔形棱镜产生花瓣状非重复扫描轨迹（随时间累积覆盖率）。',
    isNonRepetitive: true,
  },
  oscillating_mirror: {
    id: 'oscillating_mirror',
    nameEn: 'Oscillating Mirror (Galvo)',
    nameZh: '摆镜扫描 (Oscillating Mirror)',
    descriptionEn: 'Sinusoidal oscillating mirror sweeping a vertical beam array across forward FOV.',
    descriptionZh: '单轴正弦往复摆镜扫描多线阵列，FOV 边缘采样更密集。',
    isNonRepetitive: false,
  },
  rotating_polygon: {
    id: 'rotating_polygon',
    nameEn: 'Rotating Polygon Mirror',
    nameZh: '旋转多面体镜扫描 (Polygon)',
    descriptionEn: 'Multi-facet rotating polygon mirror sweeping consecutive angular sub-bands.',
    descriptionZh: '多面旋转棱镜分段匀速扫过视场，包含面切换相位偏移。',
    isNonRepetitive: false,
  },
  conical_palmer: {
    id: 'conical_palmer',
    nameEn: 'Conical / Palmer Scanner',
    nameZh: '圆锥 / Palmer 扫描',
    descriptionEn: 'Nutating tilted mirror tracing circular/elliptical cone paths for airborne/UAV mapping.',
    descriptionZh: '倾斜圆锥扫描轨迹，常用于无人机机载测绘与走廊地形扫描。',
    isNonRepetitive: true,
  },
  flash_array: {
    id: 'flash_array',
    nameEn: 'Flash / 2D Array Sampling',
    nameZh: '面阵 Flash 瞬时采样',
    descriptionEn: 'Simultaneous 2D focal-plane angular grid with zero intra-frame rolling-shutter offset.',
    descriptionZh: '二维面阵同时曝光采样（帧内时间偏移为 0，无卷帘运动畸变）。',
    isNonRepetitive: false,
    caveatEn: 'General geometric Flash/Array sampling model — not a universal FMCW hardware claim.',
    caveatZh: '注：属于通用面阵几何采样模型，并非宣称所有 FMCW 硬件均采用面阵架构。',
  },
  adaptive_roi: {
    id: 'adaptive_roi',
    nameEn: 'Adaptive ROI Concentration',
    nameZh: '自适应感兴趣区域 (ROI) 加密',
    descriptionEn: 'Non-uniform angular warping concentrating beam density around a configurable ROI center.',
    descriptionZh: '在指定方位/俯仰中心周围动态加密光束分辨率，提升远距小目标点密度。',
    isNonRepetitive: false,
  },
  custom_schedule: {
    id: 'custom_schedule',
    nameEn: 'Custom Schedule (CSV / Parametric)',
    nameZh: '自定义扫描轨迹 (CSV / 参数表)',
    descriptionEn: 'User-defined (azimuth_deg, elevation_deg, time_frac) firing schedule.',
    descriptionZh: '支持导入自定义 CSV 或参数化 (方位角, 俯仰角, 时间占比) 扫描序列。',
    isNonRepetitive: true,
  },
};

export interface LidarPresetSpec {
  id: LidarPresetId;
  nameEn: string;
  nameZh: string;
  modality: LidarModality;
  isApproximateModel: boolean;
  summaryEn: string;
  summaryZh: string;
  configPatch: Partial<FmcwLidarConfig>;
}

export const DEFAULT_FMCW_SIGNAL_CONFIG: FmcwSignalConfig = {
  enabled: true,
  wavelengthNm: 1550,
  chirpBandwidthGHz: 1.5,
  chirpDurationUs: 20,
  adcSampleRateMHz: 160,
  fftSize: 512,
  snrDb: 22,
};

/** Generate Hesai-inspired non-uniform vertical elevation table (denser near horizon 0°) */
function makeHorizonDenseElevations(channels: number, minDeg: number, maxDeg: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < channels; i++) {
    const u = channels > 1 ? (i / (channels - 1)) * 2 - 1 : 0; // [-1, 1]
    // Cubic S-curve packs ~60% of beams within [-6°, +6°] around horizon
    const warped = 0.55 * u + 0.45 * u * u * u;
    const deg = 0.5 * (maxDeg + minDeg) + 0.5 * (maxDeg - minDeg) * warped;
    out.push(Number(deg.toFixed(3)));
  }
  return out;
}

export const LIDAR_PRESET_CATALOG: LidarPresetSpec[] = [
  {
    id: 'aeva_fmcw_style',
    nameEn: 'Aeva FMCW-style 4D (Approx. Model)',
    nameZh: 'Aeva 风格 4D FMCW (近似模型)',
    modality: 'fmcw',
    isApproximateModel: true,
    summaryEn: 'Forward 120°×30° 4D FMCW with bidirectional raster scan & per-point radial Doppler.',
    summaryZh: '前向 120°×30° 4D FMCW，双向光栅扫描与逐点物理径向多普勒测速。',
    configPatch: {
      presetId: 'aeva_fmcw_style',
      modality: 'fmcw',
      scanMechanism: 'bidirectional_raster',
      scanPattern: 'solid_state_fov',
      scanRateHz: 10,
      rings: 24,
      azimuthSamples: 140,
      horizontalFovDeg: 120,
      verticalFovMinDeg: -15,
      verticalFovMaxDeg: 15,
      minRange: 1.0,
      maxRange: 200,
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0.035,
      maxUnambiguousVelMps: 45,
      beamDivergenceMrad: 0.9,
      firingOrder: 'sequential',
    },
  },
  {
    id: 'solid_state_fmcw',
    nameEn: 'Solid-State 4D FMCW (MEMS Lissajous)',
    nameZh: '固态 4D FMCW (MEMS 李萨如)',
    modality: 'fmcw',
    isApproximateModel: false,
    summaryEn: '110°×32° resonant MEMS Lissajous FMCW with direct Doppler velocity output.',
    summaryZh: '110°×32° MEMS 谐振李萨如固态 FMCW 雷达，输出逐点径向速度。',
    configPatch: {
      presetId: 'solid_state_fmcw',
      modality: 'fmcw',
      scanMechanism: 'mems_lissajous',
      scanPattern: 'oscillating_non_repetitive',
      scanRateHz: 10,
      rings: 20,
      azimuthSamples: 120,
      horizontalFovDeg: 110,
      verticalFovMinDeg: -16,
      verticalFovMaxDeg: 16,
      minRange: 0.8,
      maxRange: 160,
      rangeNoiseStd: 0.025,
      dopplerNoiseStd: 0.04,
      maxUnambiguousVelMps: 40,
      beamDivergenceMrad: 1.2,
    },
  },
  {
    id: 'long_range_fmcw',
    nameEn: 'Long-Range Highway 4D FMCW (ROI)',
    nameZh: '远距高速 4D FMCW (自适应 ROI)',
    modality: 'fmcw',
    isApproximateModel: false,
    summaryEn: '260m highway 4D FMCW with adaptive horizon ROI concentration & high-speed Doppler.',
    summaryZh: '260m 远距高速 4D FMCW，地平线自适应 ROI 加密与高速多普勒观测。',
    configPatch: {
      presetId: 'long_range_fmcw',
      modality: 'fmcw',
      scanMechanism: 'adaptive_roi',
      scanPattern: 'solid_state_fov',
      scanRateHz: 10,
      rings: 24,
      azimuthSamples: 150,
      horizontalFovDeg: 90,
      verticalFovMinDeg: -12,
      verticalFovMaxDeg: 10,
      minRange: 1.5,
      maxRange: 260,
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0.03,
      maxUnambiguousVelMps: 60,
      roiCenterAzDeg: 0,
      roiCenterElDeg: -1,
      roiHalfWidthDeg: 14,
      roiBoostFactor: 2.2,
    },
  },
  {
    id: 'mech_360_16',
    nameEn: '360° 16-Beam Mechanical (ToF)',
    nameZh: '360° 16线机械旋转雷达 (ToF)',
    modality: 'tof',
    isApproximateModel: false,
    summaryEn: 'Classic 16-channel 360°×30° mechanical spinning ToF LiDAR (No Doppler).',
    summaryZh: '经典 16 线 360°×30° 机械旋转 ToF 激光雷达（无多普勒通道）。',
    configPatch: {
      presetId: 'mech_360_16',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 16,
      azimuthSamples: 160,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -15,
      verticalFovMaxDeg: 15,
      minRange: 0.5,
      maxRange: 100,
      rangeNoiseStd: 0.03,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'mech_360_32',
    nameEn: '360° 32-Beam Mechanical (ToF)',
    nameZh: '360° 32线机械旋转雷达 (ToF)',
    modality: 'tof',
    isApproximateModel: false,
    summaryEn: '32-channel 360°×40° mechanical spinning ToF LiDAR (No Doppler).',
    summaryZh: '32 线 360°×40° 机械旋转 ToF 激光雷达（无多普勒通道）。',
    configPatch: {
      presetId: 'mech_360_32',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 32,
      azimuthSamples: 180,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -25,
      verticalFovMaxDeg: 15,
      minRange: 0.5,
      maxRange: 120,
      rangeNoiseStd: 0.025,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'mech_360_64',
    nameEn: '360° 64-Beam Mechanical (ToF)',
    nameZh: '360° 64线机械旋转雷达 (ToF)',
    modality: 'tof',
    isApproximateModel: false,
    summaryEn: '64-channel 360° high-density spinning ToF LiDAR (No Doppler).',
    summaryZh: '64 线高密度 360° 机械旋转 ToF 激光雷达（无多普勒通道）。',
    configPatch: {
      presetId: 'mech_360_64',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 64,
      azimuthSamples: 180,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -24.5,
      verticalFovMaxDeg: 2.0,
      minRange: 0.8,
      maxRange: 140,
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'mech_360_128',
    nameEn: '360° 128-Beam Mechanical (ToF)',
    nameZh: '360° 128线高线束机械雷达 (ToF)',
    modality: 'tof',
    isApproximateModel: false,
    summaryEn: '128-channel dense spinning ToF profile (triggers compute budget notice at high azimuth).',
    summaryZh: '128 线超高线束 ToF 雷达配置（高点频时将自动提示实时算力预算）。',
    configPatch: {
      presetId: 'mech_360_128',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 128,
      azimuthSamples: 128,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -22.5,
      verticalFovMaxDeg: 22.5,
      minRange: 0.8,
      maxRange: 160,
      rangeNoiseStd: 0.018,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'ouster_style',
    nameEn: 'Ouster OS1-style (Approx. Model, ToF)',
    nameZh: 'Ouster OS1 风格 (近似模型 · ToF)',
    modality: 'tof',
    isApproximateModel: true,
    summaryEn: 'Uniform 45° vertical FOV digital spinning ToF with simultaneous column firing.',
    summaryZh: '均匀 45° 垂直视场、列同步点火数字式机械旋转 ToF（无多普勒）。',
    configPatch: {
      presetId: 'ouster_style',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 32,
      azimuthSamples: 160,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -22.5,
      verticalFovMaxDeg: 22.5,
      minRange: 0.5,
      maxRange: 120,
      firingOrder: 'simultaneous',
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'hesai_style',
    nameEn: 'Hesai Pandar/AT-style (Approx. Model, ToF)',
    nameZh: 'Hesai 风格非均匀通道 (近似模型 · ToF)',
    modality: 'tof',
    isApproximateModel: true,
    summaryEn: 'Horizon-concentrated non-uniform channel elevation table with interleaved firing.',
    summaryZh: '地平线加密非均匀俯仰角通道分布与交错点火时序（无多普勒）。',
    configPatch: {
      presetId: 'hesai_style',
      modality: 'tof',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 10,
      rings: 32,
      azimuthSamples: 160,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -25,
      verticalFovMaxDeg: 15,
      nonUniformElevationsDeg: makeHorizonDenseElevations(32, -25, 15),
      firingOrder: 'interleaved',
      interChannelOffsetUs: 1.8,
      minRange: 0.5,
      maxRange: 180,
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'livox_avia_style',
    nameEn: 'Livox Avia-style Risley (Approx. Model, ToF)',
    nameZh: 'Livox Avia 风格花瓣扫描 (近似模型 · ToF)',
    modality: 'tof',
    isApproximateModel: true,
    summaryEn: '70.4°×77.2° non-repetitive dual Risley prism rosette trajectory (No Doppler).',
    summaryZh: '70.4°×77.2° 双棱镜花瓣状非重复扫描，随多帧累积显著提升视场覆盖率（ToF）。',
    configPatch: {
      presetId: 'livox_avia_style',
      modality: 'tof',
      scanMechanism: 'risley_prism',
      scanPattern: 'oscillating_non_repetitive',
      scanRateHz: 10,
      rings: 18,
      azimuthSamples: 140,
      horizontalFovDeg: 70.4,
      verticalFovMinDeg: -38.6,
      verticalFovMaxDeg: 38.6,
      minRange: 1.0,
      maxRange: 190,
      rangeNoiseStd: 0.02,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'livox_mid360_style',
    nameEn: 'Livox MID-360-style (Approx. Model, ToF)',
    nameZh: 'Livox MID-360 风格 (近似模型 · ToF)',
    modality: 'tof',
    isApproximateModel: true,
    summaryEn: '360°×59° (-7° to +52°) hemispherical non-repetitive Risley-style scanner (No Doppler).',
    summaryZh: '360°×59° (-7°~+52°) 宽俯仰非重复扫描模型，适合无人机与移动机器人（ToF）。',
    configPatch: {
      presetId: 'livox_mid360_style',
      modality: 'tof',
      scanMechanism: 'risley_prism',
      scanPattern: 'oscillating_non_repetitive',
      scanRateHz: 10,
      rings: 16,
      azimuthSamples: 150,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -7,
      verticalFovMaxDeg: 52,
      minRange: 0.2,
      maxRange: 70,
      rangeNoiseStd: 0.025,
      dopplerNoiseStd: 0,
    },
  },
  {
    id: 'uav_mapping',
    nameEn: 'UAV Airborne Mapping (Conical Palmer, FMCW)',
    nameZh: '无人机测绘雷达 (圆锥 Palmer · FMCW)',
    modality: 'fmcw',
    isApproximateModel: false,
    summaryEn: 'Downward/forward conical Palmer FMCW scanner for aerial terrain & corridor mapping.',
    summaryZh: '面向无人机低空三维测绘的圆锥 Palmer 扫描 FMCW 雷达。',
    configPatch: {
      presetId: 'uav_mapping',
      modality: 'fmcw',
      scanMechanism: 'conical_palmer',
      scanPattern: 'oscillating_non_repetitive',
      scanRateHz: 15,
      rings: 16,
      azimuthSamples: 120,
      horizontalFovDeg: 90,
      verticalFovMinDeg: -55,
      verticalFovMaxDeg: 5,
      minRange: 0.8,
      maxRange: 150,
      rangeNoiseStd: 0.022,
      dopplerNoiseStd: 0.035,
    },
  },
  {
    id: 'indoor_robot',
    nameEn: 'Indoor Mobile Robot (Compact FMCW)',
    nameZh: '室内移动机器人紧凑型 FMCW',
    modality: 'fmcw',
    isApproximateModel: false,
    summaryEn: '360°×36° short-range 40m FMCW with high angular precision for indoor corridors & garages.',
    summaryZh: '360°×36° 近距 40m 高精度紧凑型 FMCW，适用于室内走廊与地下车库建图。',
    configPatch: {
      presetId: 'indoor_robot',
      modality: 'fmcw',
      scanMechanism: 'mechanical_spinning',
      scanPattern: 'mechanical_360',
      scanRateHz: 15,
      rings: 16,
      azimuthSamples: 120,
      horizontalFovDeg: 360,
      verticalFovMinDeg: -18,
      verticalFovMaxDeg: 18,
      minRange: 0.25,
      maxRange: 45,
      rangeNoiseStd: 0.012,
      dopplerNoiseStd: 0.025,
    },
  },
  {
    id: 'custom',
    nameEn: 'Custom Sensor Profile',
    nameZh: '自定义传感器配置',
    modality: 'fmcw',
    isApproximateModel: false,
    summaryEn: 'Fully unlocked custom scan mechanism, FOV, channels, timing & FMCW noise profile.',
    summaryZh: '完全自由配置扫描机制、视场角、通道表、时序与噪声参数。',
    configPatch: {
      presetId: 'custom',
      modality: 'fmcw',
    },
  },
];

export function getPresetById(id: LidarPresetId): LidarPresetSpec {
  return LIDAR_PRESET_CATALOG.find((p) => p.id === id) ?? LIDAR_PRESET_CATALOG[0];
}

export function applyLidarPreset(base: FmcwLidarConfig, presetId: LidarPresetId): FmcwLidarConfig {
  const spec = getPresetById(presetId);
  const wavelengthNm = spec.configPatch.signalModelSpec?.wavelengthNm ?? (spec.modality === 'fmcw' ? 1550 : 905);
  return {
    ...base,
    nonUniformElevationsDeg: undefined,
    ...spec.configPatch,
    presetId,
    modality: spec.modality,
    signalModelSpec: {
      ...(base.signalModelSpec ?? DEFAULT_FMCW_SIGNAL_CONFIG),
      ...(spec.configPatch.signalModelSpec ?? {}),
      wavelengthNm,
    },
  };
}

/** Resolve active ScanMechanismId cleanly from either new `scanMechanism` or legacy `scanPattern` */
export function resolveScanMechanism(cfg: FmcwLidarConfig): ScanMechanismId {
  if (cfg.scanMechanism) return cfg.scanMechanism;
  if (cfg.scanPattern === 'solid_state_fov') return 'bidirectional_raster';
  if (cfg.scanPattern === 'oscillating_non_repetitive') return 'risley_prism';
  return 'mechanical_spinning';
}

/** Whether the configured sensor physically measures radial Doppler velocity */
export function sensorSupportsDoppler(cfg: FmcwLidarConfig): boolean {
  return (cfg.modality ?? 'fmcw') === 'fmcw';
}

// One grid definition for the reported budget, profile import and emitted rays.
// Imported research profiles may be denser than the interactive UI presets.
function scanGrid(rings: number, azimuthSamples: number) {
  return {
    rings: Math.max(1, Math.min(128, Math.round(rings))),
    azCount: Math.max(8, Math.min(2048, Math.round(azimuthSamples))),
  };
}

/** Report the actual number of emitted beams, before hit tests and dropouts. */
export function computeScanBudget(cfg: FmcwLidarConfig): ScanBudgetReport {
  const mech = resolveScanMechanism(cfg);
  const frameRateHz = Math.max(1, cfg.scanRateHz);
  const { rings, azCount } = scanGrid(cfg.rings, cfg.azimuthSamples);
  const pointsPerFrame =
    mech === 'custom_schedule' && cfg.customSchedule && cfg.customSchedule.length > 0
      ? cfg.customSchedule.length
      : rings * azCount;
  const pointsPerSecond = pointsPerFrame * frameRateHz;
  const realtimeBudgetMaxPtsPerSec = 120000;
  const exceedsRealtimeBudget = pointsPerSecond > realtimeBudgetMaxPtsPerSec;
  return {
    frameRateHz,
    pointsPerFrame,
    pointsPerSecond,
    realtimeBudgetMaxPtsPerSec,
    exceedsRealtimeBudget,
    warningMessage: exceedsRealtimeBudget
      ? `Point rate ${(pointsPerSecond / 1000).toFixed(1)}k pts/s exceeds interactive browser target (${realtimeBudgetMaxPtsPerSec / 1000}k pts/s). All rays are still preserved (no silent decimation); consider lower playback speed or offline batch mode.`
      : null,
  };
}

/** Compute channel elevation angle array in radians (supports non-uniform channel tables!) */
export function resolveChannelElevationsRad(cfg: FmcwLidarConfig, rings: number): number[] {
  if (cfg.nonUniformElevationsDeg && cfg.nonUniformElevationsDeg.length > 0) {
    const tbl = cfg.nonUniformElevationsDeg;
    const out: number[] = new Array(rings);
    for (let r = 0; r < rings; r++) {
      const idx = rings > 1 ? Math.round((r / (rings - 1)) * (tbl.length - 1)) : 0;
      out[r] = tbl[idx] * DEG2RAD;
    }
    return out;
  }
  const vMin = cfg.verticalFovMinDeg * DEG2RAD;
  const vMax = cfg.verticalFovMaxDeg * DEG2RAD;
  const out: number[] = new Array(rings);
  for (let r = 0; r < rings; r++) {
    out[r] = rings > 1 ? vMin + (r / (rings - 1)) * (vMax - vMin) : 0.5 * (vMin + vMax);
  }
  return out;
}

/** Compute firing-order sub-offset within a single column */
function channelFiringFrac(r: number, rings: number, order: FiringOrder): number {
  if (rings <= 1 || order === 'simultaneous') return 0;
  if (order === 'interleaved') {
    const evenCount = Math.ceil(rings / 2);
    const seq = r % 2 === 0 ? r / 2 : evenCount + Math.floor(r / 2);
    return seq / rings;
  }
  if (order === 'dual_block') {
    const half = Math.max(1, Math.floor(rings / 2));
    return (r % half) / half;
  }
  return r / rings;
}

/** Compute FOV edge rolloff attenuation factor [0.35..1.0] */
function computeEdgeAtten(azRad: number, elRad: number, hFovRad: number, vMinRad: number, vMaxRad: number, rolloff: number): number {
  if (rolloff <= 0) return 1.0;
  const azNorm = hFovRad >= Math.PI * 1.98 ? 0 : Math.min(1, Math.abs(azRad) / Math.max(1e-4, hFovRad * 0.5));
  const vMid = 0.5 * (vMinRad + vMaxRad);
  const vHalf = Math.max(1e-4, 0.5 * (vMaxRad - vMinRad));
  const elNorm = Math.min(1, Math.abs(elRad - vMid) / vHalf);
  const edge = Math.max(azNorm, elNorm);
  return Math.max(0.35, 1.0 - rolloff * edge * edge * 0.65);
}

/**
 * Generate the exact deterministic per-ray firing schedule (azimuth, elevation, timestamp offset, channel)
 * for one LiDAR frame across all 11 supported physical scan mechanisms.
 */
export function generateScanSchedule(cfg: FmcwLidarConfig, frameIndex: number): ScanRaySpec[] {
  const mech = resolveScanMechanism(cfg);
  const scanPeriod = 1 / Math.max(1, cfg.scanRateHz);
  const { rings, azCount } = scanGrid(cfg.rings, cfg.azimuthSamples);
  const hFovRad = Math.max(5, Math.min(360, cfg.horizontalFovDeg)) * DEG2RAD;
  const vMinRad = cfg.verticalFovMinDeg * DEG2RAD;
  const vMaxRad = cfg.verticalFovMaxDeg * DEG2RAD;
  const vMidRad = 0.5 * (vMinRad + vMaxRad);
  const vHalfRad = Math.max(1e-4, 0.5 * (vMaxRad - vMinRad));
  const phaseOff = cfg.phaseOffsetRad ?? 0;
  const rolloff = cfg.fovEdgeRolloff ?? 0.15;
  const order: FiringOrder = cfg.firingOrder ?? 'sequential';
  const interChSec = (cfg.interChannelOffsetUs ?? 2.0) * 1e-6;
  const elevTable = resolveChannelElevationsRad(cfg, rings);
  const useTimestamp = cfg.enablePerPointTimestamp;

  const rays: ScanRaySpec[] = [];

  // 11. Custom Schedule (CSV / Parametric)
  if (mech === 'custom_schedule' && cfg.customSchedule && cfg.customSchedule.length > 0) {
    const sched = cfg.customSchedule;
    for (let i = 0; i < sched.length; i++) {
      const s = sched[i];
      const az = s.azimuthDeg * DEG2RAD;
      const el = s.elevationDeg * DEG2RAD;
      const tOff = useTimestamp ? Math.max(0, Math.min(1, s.timeOffsetFrac)) * scanPeriod : 0;
      rays.push({
        azimuthRad: az,
        elevationRad: el,
        timeOffsetSec: tOff,
        channel: s.channel ?? (i % Math.max(1, rings)),
        fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
      });
    }
    return rays;
  }

  const totalSamples = rings * azCount;

  // 4. MEMS Dual-Axis Lissajous
  if (mech === 'mems_lissajous') {
    // Non-commensurate resonant frequency ratio produces dense non-repetitive Lissajous pattern!
    const fx = Math.max(7, Math.round(rings * 0.85));
    const fy = fx + 1.6180339887;
    const framePhase = frameIndex * 1.13 + phaseOff;
    for (let i = 0; i < totalSamples; i++) {
      const frac = totalSamples > 1 ? i / (totalSamples - 1) : 0;
      const az = 0.5 * hFovRad * Math.sin(2 * Math.PI * fx * frac + framePhase);
      const el = vMidRad + vHalfRad * Math.sin(2 * Math.PI * fy * frac + framePhase * 0.5);
      rays.push({
        azimuthRad: az,
        elevationRad: el,
        timeOffsetSec: useTimestamp ? frac * scanPeriod : 0,
        channel: i % rings,
        fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
      });
    }
    return rays;
  }

  // 5. Risley Prism / Rosette (Dual counter-rotating optical wedges)
  if (mech === 'risley_prism') {
    const isFull360 = cfg.horizontalFovDeg >= 300;
    const w1 = 2 * Math.PI * 7.0;
    const w2 = -2 * Math.PI * 11.37; // Incommensurate counter-rotation ratio -> petal rosette!
    const framePhase = frameIndex * 0.8726646 + phaseOff;
    for (let i = 0; i < totalSamples; i++) {
      const frac = totalSamples > 1 ? i / (totalSamples - 1) : 0;
      const t = frac + frameIndex;
      const p1 = w1 * t + framePhase;
      const p2 = w2 * t - framePhase * 0.63;
      let az: number;
      let el: number;
      if (isFull360) {
        // MID-360 style: rotating azimuth + rosette elevation modulation
        az = -Math.PI + ((frac * 19.0 + frameIndex * 0.273) % 1) * Math.PI * 2;
        const rWave = 0.5 * (Math.cos(p1) + Math.cos(p2));
        el = vMidRad + vHalfRad * rWave;
      } else {
        // Avia style: dual wedge sum in forward cone (polar -> az, el)
        const ux = 0.5 * (Math.cos(p1) + Math.cos(p2));
        const uy = 0.5 * (Math.sin(p1) + Math.sin(p2));
        az = ux * (hFovRad * 0.5);
        el = vMidRad + uy * vHalfRad;
      }
      rays.push({
        azimuthRad: az,
        elevationRad: el,
        timeOffsetSec: useTimestamp ? frac * scanPeriod : 0,
        channel: i % rings,
        fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
      });
    }
    return rays;
  }

  // 8. Conical / Palmer Scanner (tilted circular/elliptical cone sweep)
  if (mech === 'conical_palmer') {
    const turnsPerFrame = Math.max(4, Math.round(rings * 0.6));
    const framePhase = frameIndex * 0.5236 + phaseOff;
    for (let i = 0; i < totalSamples; i++) {
      const frac = totalSamples > 1 ? i / (totalSamples - 1) : 0;
      const theta = 2 * Math.PI * turnsPerFrame * frac + framePhase;
      const radialMod = 0.68 + 0.32 * Math.sin(2 * Math.PI * 1.5 * frac + frameIndex * 0.7);
      const az = 0.5 * hFovRad * radialMod * Math.cos(theta);
      const el = vMidRad + vHalfRad * radialMod * Math.sin(theta);
      rays.push({
        azimuthRad: az,
        elevationRad: el,
        timeOffsetSec: useTimestamp ? frac * scanPeriod : 0,
        channel: i % rings,
        fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
      });
    }
    return rays;
  }

  // 2 & 3. Unidirectional Raster & Bidirectional Serpentine Raster
  if (mech === 'raster' || mech === 'bidirectional_raster') {
    const isBidir = mech === 'bidirectional_raster';
    const flybackFrac = isBidir ? 0.0 : 0.12;
    const rowDuration = scanPeriod / Math.max(1, rings);
    const activeRowDur = rowDuration * (1 - flybackFrac);

    for (let r = 0; r < rings; r++) {
      const el = elevTable[r];
      const reverse = isBidir && r % 2 === 1;
      for (let a = 0; a < azCount; a++) {
        const u = azCount > 1 ? a / (azCount - 1) : 0.5;
        const uDir = reverse ? 1 - u : u;
        const az = -0.5 * hFovRad + uDir * hFovRad;
        const tOff = useTimestamp ? r * rowDuration + u * activeRowDur : 0;
        rays.push({
          azimuthRad: az,
          elevationRad: el,
          timeOffsetSec: tOff,
          channel: r,
          fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
        });
      }
    }
    return rays;
  }

  // 9. Flash / 2D Array Sampling (zero rolling-shutter time offset!)
  if (mech === 'flash_array') {
    for (let r = 0; r < rings; r++) {
      const el = elevTable[r];
      for (let a = 0; a < azCount; a++) {
        const u = azCount > 1 ? a / (azCount - 1) : 0.5;
        const az = -0.5 * hFovRad + u * hFovRad;
        rays.push({
          azimuthRad: az,
          elevationRad: el,
          timeOffsetSec: 0, // Simultaneous snapshot exposure!
          channel: r,
          fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
        });
      }
    }
    return rays;
  }

  // 10. Adaptive ROI Concentration
  if (mech === 'adaptive_roi') {
    const roiAz = (cfg.roiCenterAzDeg ?? 0) * DEG2RAD;
    const roiEl = (cfg.roiCenterElDeg ?? -1) * DEG2RAD;
    const roiHalf = Math.max(4, cfg.roiHalfWidthDeg ?? 14) * DEG2RAD;
    const boost = Math.max(1.2, Math.min(4.0, cfg.roiBoostFactor ?? 2.2));
    // Smooth nonlinear CDF warping pulls samples toward (roiAz, roiEl)
    const warpAxis = (val: number, center: number, halfSpan: number, minVal: number, maxVal: number) => {
      const d = val - center;
      const pull = Math.exp(-(d * d) / (2 * halfSpan * halfSpan));
      const warped = center + d / (1 + (boost - 1) * pull * 0.55);
      return Math.max(minVal, Math.min(maxVal, warped));
    };

    for (let a = 0; a < azCount; a++) {
      const u = azCount > 1 ? a / (azCount - 1) : 0.5;
      const rawAz = -0.5 * hFovRad + u * hFovRad;
      const az = warpAxis(rawAz, roiAz, roiHalf, -0.5 * hFovRad, 0.5 * hFovRad);
      const colTime = u * scanPeriod;
      for (let r = 0; r < rings; r++) {
        const el = warpAxis(elevTable[r], roiEl, roiHalf * 0.6, vMinRad, vMaxRad);
        const tOff = useTimestamp ? Math.min(scanPeriod, colTime + channelFiringFrac(r, rings, order) * interChSec * rings) : 0;
        rays.push({
          azimuthRad: az,
          elevationRad: el,
          timeOffsetSec: tOff,
          channel: r,
          fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
        });
      }
    }
    return rays;
  }

  // 6. Oscillating Mirror (Galvo sinusoidal horizontal sweep)
  if (mech === 'oscillating_mirror') {
    for (let a = 0; a < azCount; a++) {
      const u = azCount > 1 ? a / (azCount - 1) : 0;
      // Full sinusoidal oscillation across one period (edges naturally denser!)
      const az = -0.5 * hFovRad * Math.cos(Math.PI * u + phaseOff);
      const colTime = u * scanPeriod;
      for (let r = 0; r < rings; r++) {
        const el = elevTable[r];
        const tOff = useTimestamp ? Math.min(scanPeriod, colTime + channelFiringFrac(r, rings, order) * interChSec * rings) : 0;
        rays.push({
          azimuthRad: az,
          elevationRad: el,
          timeOffsetSec: tOff,
          channel: r,
          fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
        });
      }
    }
    return rays;
  }

  // 7. Rotating Polygon Mirror (4-facet segmented sweep with subtle vertical facet offset)
  if (mech === 'rotating_polygon') {
    const facets = 4;
    const facetElevJitter = [0, 0.0022, -0.0018, 0.0012];
    const samplesPerFacet = Math.max(2, Math.ceil(azCount / facets));
    for (let a = 0; a < azCount; a++) {
      const facetIdx = Math.min(facets - 1, Math.floor(a / samplesPerFacet));
      const inFacet = (a % samplesPerFacet) / Math.max(1, samplesPerFacet - 1);
      // Each facet sweeps the full H-FOV with slightly shifted elevation interlace!
      const az = -0.5 * hFovRad + inFacet * hFovRad;
      const colTime = (a / Math.max(1, azCount)) * scanPeriod;
      for (let r = 0; r < rings; r++) {
        const el = elevTable[r] + facetElevJitter[facetIdx];
        const tOff = useTimestamp ? Math.min(scanPeriod, colTime + channelFiringFrac(r, rings, order) * interChSec * rings) : 0;
        rays.push({
          azimuthRad: az,
          elevationRad: el,
          timeOffsetSec: tOff,
          channel: r,
          fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
        });
      }
    }
    return rays;
  }

  // 1. Default: Mechanical Spinning Multi-Beam (360° or sector)
  for (let a = 0; a < azCount; a++) {
    const azFrac = azCount > 1 ? a / azCount : 0;
    const az = -0.5 * hFovRad + azFrac * hFovRad + phaseOff;
    const colTime = azFrac * scanPeriod;
    for (let r = 0; r < rings; r++) {
      const el = elevTable[r];
      const chShift = channelFiringFrac(r, rings, order) * Math.min(scanPeriod / Math.max(1, azCount), interChSec * rings);
      const tOff = useTimestamp ? Math.min(scanPeriod, colTime + chShift) : 0;
      rays.push({
        azimuthRad: az,
        elevationRad: el,
        timeOffsetSec: tOff,
        channel: r,
        fovAttenuation: computeEdgeAtten(az, el, hFovRad, vMinRad, vMaxRad, rolloff),
      });
    }
  }
  return rays;
}

/**
 * Compute angular FOV coverage ratio [0..1] across `accumFrames` consecutive frames
 * on an `azBins × elBins` angular resolution grid (highlights non-repetitive Risley/MEMS convergence!).
 */
export function evaluateCumulativeCoverage(
  cfg: FmcwLidarConfig,
  accumFrames: number,
  azBins = 72,
  elBins = 24
): { frameCoverageCurve: number[]; finalCoveragePct: number } {
  const occupied = new Uint8Array(azBins * elBins);
  const hFov = Math.max(5, cfg.horizontalFovDeg);
  const vMin = cfg.verticalFovMinDeg;
  const vSpan = Math.max(1, cfg.verticalFovMaxDeg - vMin);
  const curve: number[] = [];
  let filled = 0;

  for (let f = 0; f < Math.max(1, accumFrames); f++) {
    const rays = generateScanSchedule(cfg, f);
    for (let i = 0; i < rays.length; i++) {
      const azDeg = rays[i].azimuthRad * RAD2DEG;
      const elDeg = rays[i].elevationRad * RAD2DEG;
      const bx = Math.floor(((azDeg + hFov * 0.5) / hFov) * azBins);
      const by = Math.floor(((elDeg - vMin) / vSpan) * elBins);
      if (bx < 0 || bx >= azBins || by < 0 || by >= elBins) continue;
      const idx = by * azBins + bx;
      if (occupied[idx] === 0) {
        occupied[idx] = 1;
        filled++;
      }
    }
    curve.push((filled / (azBins * elBins)) * 100);
  }
  return {
    frameCoverageCurve: curve,
    finalCoveragePct: curve[curve.length - 1] ?? 0,
  };
}

/** Parse custom scan schedule CSV: columns `azimuth_deg,elevation_deg,time_frac[,channel]` */
export function parseCustomScanCsv(csvText: string): { samples: CustomScanSample[]; warnings: string[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  const samples: CustomScanSample[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[,\s;]+/).map((c) => c.trim());
    if (i === 0 && Number.isNaN(Number(cols[0]))) continue; // skip header row
    if (cols.length < 3) {
      warnings.push(`Line ${i + 1}: expected at least 3 columns (azimuth_deg, elevation_deg, time_frac)`);
      continue;
    }
    const az = Number(cols[0]);
    const el = Number(cols[1]);
    const tf = Number(cols[2]);
    const ch = cols.length >= 4 ? Number(cols[3]) : undefined;
    if (!Number.isFinite(az) || !Number.isFinite(el) || !Number.isFinite(tf)) {
      warnings.push(`Line ${i + 1}: non-numeric value skipped`);
      continue;
    }
    samples.push({
      azimuthDeg: Math.max(-180, Math.min(180, az)),
      elevationDeg: Math.max(-89, Math.min(89, el)),
      timeOffsetFrac: Math.max(0, Math.min(1, tf)),
      channel: Number.isFinite(ch) ? Math.max(0, Math.round(ch!)) : undefined,
    });
  }
  return { samples, warnings };
}

/** Export sensor profile configuration as portable JSON */
export function exportSensorProfileJson(cfg: FmcwLidarConfig): string {
  return JSON.stringify(
    {
      schema: 'fmcw-sim-sensor-profile/v1',
      exportedAt: new Date().toISOString(),
      lidarConfig: cfg,
    },
    null,
    2
  );
}

/** Import & validate sensor profile JSON */
export function importSensorProfileJson(jsonText: string, fallback: FmcwLidarConfig): FmcwLidarConfig {
  const parsed = JSON.parse(jsonText);
  const raw = parsed?.lidarConfig ?? parsed;
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid sensor profile JSON structure.');
  }
  const { rings, azCount } = scanGrid(Number(raw.rings ?? fallback.rings), Number(raw.azimuthSamples ?? fallback.azimuthSamples));
  if (!Number.isFinite(rings) || !Number.isFinite(azCount)) throw new Error('Invalid sensor resolution.');
  return {
    ...fallback,
    ...raw,
    scanRateHz: Math.max(1, Math.min(60, Number(raw.scanRateHz ?? fallback.scanRateHz))),
    rings,
    azimuthSamples: azCount,
  };
}
