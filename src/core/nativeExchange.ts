import { computeScanBudget, generateScanSchedule } from './scanEngine';
import type { FmcwLidarConfig, ScanRaySpec } from './types';

// This adapter preserves the original row order. Do not clamp the legacy
// inclusive endpoint into the native half-open interval or discard any rays.
export function encodeRays(rays: ScanRaySpec[], rate: number) {
  if (!Number.isFinite(rate) || rate < 1 || rate > 120) throw Error('rate');
  if (!rays.length || rays.length > 1048576) throw Error('count');
  const lines = ['dt_scan,ux,uy,uz,ring'];
  for (const ray of rays) {
    const { azimuthRad: az, elevationRad: el, timeOffsetSec: dt, channel } = ray;
    if (!(dt >= 0 && dt < 1/rate)) throw Error('endpoint');
    if (![az,el].every(Number.isFinite) || !Number.isSafeInteger(channel) ||
        channel < 0 || channel > 0xffffffff) throw Error('direction');
    const c = Math.cos(el);
    lines.push([dt, c*Math.cos(az), c*Math.sin(az), Math.sin(el), channel].join(','));
  }
  return lines.join('\n') + '\n';
}

export function frameSchedule(cfg: FmcwLidarConfig, frame: number) {
  if (!Number.isSafeInteger(frame) || frame < 0) throw Error('frame');
  if (computeScanBudget(cfg).pointsPerFrame > 1048576) throw Error('count');
  return encodeRays(generateScanSchedule(cfg, frame), cfg.scanRateHz);
}

export interface ScoreRow {
  scene: string; seed: string; level: number; method: string; sigma: number | null;
  sync: number | null; count: number; retention: number | null; doppler: number | null;
  ate: number | null; rpe: number | null; lag: number | null; speed: number | null; failed: boolean;
}

function numeric(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw Error('report');
  return v;
}
function optional(v: unknown) { return v == null ? null : numeric(v); }
function nonnegative(v: unknown) {
  const x = optional(v);
  if (x != null && x < 0) throw Error('report');
  return x;
}
export function parseReport(raw: string): ScoreRow[] {
  const data = JSON.parse(raw);
  const suite = Array.isArray(data);
  if (!suite && data?.version !== 'native-eval-v1') throw Error('report');
  const cases = suite ? data : [data];
  if (!cases.length || cases.length > 1000) throw Error('report');
  return cases.flatMap((entry: any) => {
    const cfg = suite ? entry : entry.config;
    const obs = entry.observations;
    const count = numeric(obs.measured_hits);
    const retention = nonnegative(obs.hit_retention);
    if (!['street','tunnel','dynamic'].includes(cfg.scene) || ![0,1].includes(cfg.level)
        || !Number.isSafeInteger(cfg.seed) || cfg.seed < 0 || !Number.isSafeInteger(count)
        || count < 0 || (retention != null && retention > 1)) throw Error('report');
    const methods = Object.keys(entry.algorithms);
    if (!methods.length || methods.length > 16) throw Error('report');
    return methods.map(method => {
      const result = entry.algorithms[method];
      const score = result.scores;
      const failed = Array.isArray(result.failures) && result.failures.length > 0;
      if (!Array.isArray(result.failures) || method.length > 54 ||
          (failed ? score != null : score == null || score.ate_rmse_m == null ||
           score.velocity_rmse_mps == null)) throw Error('report');
      return {
        scene: cfg.scene, seed: String(cfg.seed), level: cfg.level,
        method, count, retention, failed, sync: optional(cfg.sync ?? cfg.dt_sync),
        sigma: nonnegative(cfg.doppler_sigma ?? cfg["doppler-sigma"]), doppler: nonnegative(obs.doppler_rmse_mps),
        ate: nonnegative(score?.ate_rmse_m), rpe: nonnegative(score?.rpe_rmse_m),
        lag: nonnegative(score?.rpe_lag_frames), speed: nonnegative(score?.velocity_rmse_mps),
      };
    });
  });
}
