import React, { useMemo } from 'react';
import {
  DOPPLER_DISPLAY_GRADIENT, DOPPLER_DISPLAY_LIMIT_MPS, DOPPLER_UNAVAILABLE_CSS,
  dopplerDirections, summarizeDopplerDisplay,
} from '../core/dopplerDisplay';
import type { DopplerSignConvention, LidarModality, LidarPoint } from '../core/types';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  points: readonly LidarPoint[];
  modality?: LidarModality;
  signConvention?: DopplerSignConvention;
  compact?: boolean;
  className?: string;
}

/** A scalar velocity legend, independent of lighting, labels or scene colour. */
export function DopplerLegend({ locale, points, modality, signConvention = 'approaching_negative', compact = false, className = '' }: Props) {
  const zh = locale === 'zh';
  const stats = useMemo(() => summarizeDopplerDisplay(points, modality), [points, modality]);
  const directions = dopplerDirections(signConvention);
  const directionLabel = (direction: 'approaching' | 'receding') => direction === 'approaching'
    ? (zh ? '靠近' : 'Approaching') : (zh ? '远离' : 'Receding');
  const noDoppler = stats.measured === 0 && (stats.unavailable > 0 || modality === 'tof');
  return <section
    aria-label={zh ? '多普勒径向速度色标' : 'Doppler radial velocity color scale'}
    data-doppler-limit-mps={DOPPLER_DISPLAY_LIMIT_MPS}
    data-doppler-convention={signConvention}
    data-doppler-measured={stats.measured}
    className={`rounded-lg border border-slate-600/90 bg-slate-950/95 text-slate-100 shadow-lg ${compact ? 'px-2.5 py-2 text-[10px]' : 'px-3.5 py-3 text-[12px]'} ${className}`}
  >
    <div className={`font-semibold ${compact ? 'mb-1' : 'mb-2 text-[13px]'}`}>
      {noDoppler ? (zh ? '无有效多普勒测量' : 'No Doppler measurement') : (zh ? '径向速度 (m/s)' : 'Radial velocity (m/s)')}
    </div>
    {noDoppler ? <div className="flex items-center gap-2 text-slate-300">
      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: DOPPLER_UNAVAILABLE_CSS }} />
      <span>{modality === 'tof' || points.every(point => point.sensorId === 'tof_aux')
        ? (zh ? 'ToF 点云 · 单色显示' : 'ToF points · neutral colour')
        : (zh ? '灰色：无有效测量值' : 'Grey: no valid measurement')}</span>
    </div> : <>
      <div className="flex justify-between font-mono tabular-nums text-slate-100">
        <span>−{DOPPLER_DISPLAY_LIMIT_MPS}</span><span>0</span><span>+{DOPPLER_DISPLAY_LIMIT_MPS}</span>
      </div>
      <div className={`my-1 w-full rounded-sm ${compact ? 'h-2.5' : 'h-3.5'}`} style={{ backgroundImage: DOPPLER_DISPLAY_GRADIENT }} />
      <div className="flex justify-between gap-2 text-slate-200">
        <span>{directionLabel(directions.negative)}</span><span>{directionLabel(directions.positive)}</span>
      </div>
      <div className={`text-slate-400 ${compact ? 'mt-1 text-[9px]' : 'mt-2 text-[10px]'}`}>
        {zh ? `固定 ±${DOPPLER_DISPLAY_LIMIT_MPS} m/s；超范围颜色饱和` : `Fixed ±${DOPPLER_DISPLAY_LIMIT_MPS} m/s; colours saturate outside range`}
      </div>
      {stats.unavailable > 0 && <div className="mt-1 flex items-center gap-1.5 text-slate-400">
        <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: DOPPLER_UNAVAILABLE_CSS }} />
        <span>{zh ? '灰色：无多普勒测量' : 'Grey: no Doppler measurement'}</span>
      </div>}
      {!points.length && <div className="mt-1 text-slate-400">{zh ? '等待本帧点云' : 'Waiting for scan returns'}</div>}
    </>}
  </section>;
}
