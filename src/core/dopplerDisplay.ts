import type { DopplerSignConvention, LidarModality, LidarPoint } from './types';

/** Display range only. Clipping colour must never modify the measured velocity. */
export const DOPPLER_DISPLAY_LIMIT_MPS = 6;
export type DisplayRgb = [number, number, number];
type DopplerPoint = Pick<LidarPoint, 'doppler' | 'sensorId'>;

// sRGB values shared by Canvas2D, the DOM legend and the WebGL display.
// WebGL converts these to its linear working colour space before upload.
const NEGATIVE: DisplayRgb = [20 / 255, 158 / 255, 248 / 255];
const ZERO: DisplayRgb = [1, 1, 1];
const POSITIVE: DisplayRgb = [244 / 255, 71 / 255, 41 / 255];
const UNAVAILABLE: DisplayRgb = [148 / 255, 163 / 255, 184 / 255];

export function hasDopplerMeasurement(point: DopplerPoint, modality?: LidarModality): boolean {
  if (point.sensorId === 'tof_aux') return false;
  if (point.sensorId !== 'fmcw_main' && modality === 'tof') return false;
  return Number.isFinite(point.doppler);
}

/** Raw signed radial velocity: negative blue, zero white, positive red. */
export function dopplerDisplayColor(velocityMps: number, available = true): DisplayRgb {
  if (!available || !Number.isFinite(velocityMps)) return [...UNAVAILABLE];
  const amount = Math.min(1, Math.abs(velocityMps) / DOPPLER_DISPLAY_LIMIT_MPS);
  const end = velocityMps < 0 ? NEGATIVE : POSITIVE;
  return ZERO.map((value, index) => value + amount * (end[index] - value)) as DisplayRgb;
}

/** No semantic/dynamic label enters the velocity colour mapping. */
export function pointDopplerDisplayColor(point: DopplerPoint, modality?: LidarModality): DisplayRgb {
  return dopplerDisplayColor(point.doppler, hasDopplerMeasurement(point, modality));
}

export function displayRgbCss(rgb: DisplayRgb): string {
  return `rgb(${rgb.map(value => Math.round(value * 255)).join(',')})`;
}

export const DOPPLER_DISPLAY_GRADIENT = `linear-gradient(to right, ${displayRgbCss(NEGATIVE)}, ${displayRgbCss(ZERO)} 50%, ${displayRgbCss(POSITIVE)})`;
export const DOPPLER_UNAVAILABLE_CSS = displayRgbCss(UNAVAILABLE);

/** Arrow directions use physical range rate, even with a reversed sensor sign. */
export function dopplerRangeRate(velocityMps: number, convention: DopplerSignConvention = 'approaching_negative'): number {
  return convention === 'approaching_positive' ? -velocityMps : velocityMps;
}

export function dopplerDirections(convention: DopplerSignConvention = 'approaching_negative') {
  return convention === 'approaching_positive'
    ? { negative: 'receding', positive: 'approaching' } as const
    : { negative: 'approaching', positive: 'receding' } as const;
}

export function summarizeDopplerDisplay(points: readonly DopplerPoint[], modality?: LidarModality) {
  let measured = 0, unavailable = 0, saturated = 0;
  for (const point of points) {
    if (!hasDopplerMeasurement(point, modality)) { unavailable++; continue; }
    measured++;
    if (Math.abs(point.doppler) > DOPPLER_DISPLAY_LIMIT_MPS) saturated++;
  }
  return { measured, unavailable, saturated };
}
