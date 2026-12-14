import React from 'react';
import type { FmcwLidarConfig, GroundTruthState, LidarPoint } from '../core/types';
import type { MotionComparisonBundle } from '../core/motionComparison';
import { DopplerLegend } from './DopplerLegend';

interface Props {
  truth: GroundTruthState;
  scan: LidarPoint[];
  config: FmcwLidarConfig;
  running: boolean;
  replaying: boolean;
  replayIndex: number | null;
  replayCount: number;
  busy: boolean;
  bundle: MotionComparisonBundle | null;
  selected: number;
  error: string | null;
  onDrive: () => void;
  onFreeze: () => void;
  onSelect: (index: number) => void;
  onExport: () => void;
  onLiveCloud: () => void;
  onStop: () => void;
  onReplay: () => void;
  onReplayFrame: (index: number) => void;
}

/** Visible controls for capturing the measured motion, never a synthetic HUD value. */
export function MotionCapturePanel(props: Props) {
  const { truth, scan, config, running, busy, bundle, selected } = props;
  const v = truth.velocityWorld;
  const speed = Math.hypot(v.x, v.y, v.z);
  const current = props.replayIndex === null ? bundle?.scans[selected] : undefined;
  const showingScene = props.replayIndex === null && !!bundle && selected < 0;
  const button = 'rounded border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs hover:bg-slate-700 disabled:opacity-40';
  return <>
    <header className="absolute inset-x-0 top-0 z-40 flex flex-wrap items-center justify-between gap-2 border-b border-slate-600 bg-slate-950/95 px-4 py-3 text-slate-100">
      <div>
        <h1 className="text-sm font-semibold">FMCW-Sim · Moving-platform LiDAR</h1>
        <p className="mt-0.5 text-[11px] text-cyan-200">Physics-driven motion · Doppler noise OFF · bias OFF · outliers OFF</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={running || busy} onClick={props.onDrive}>Drive for 2 s</button>
        <button className={button} disabled={busy} onClick={props.onLiveCloud}>Doppler view</button>
        <button className={button} disabled={!running && !props.replaying} onClick={props.onStop}>Stop motion</button>
        <button className={button} disabled={running || busy || speed < 0.5} onClick={props.onFreeze}>{busy ? 'Scanning five profiles…' : 'Compare this moving frame'}</button>
        <button className={button} disabled={!bundle || busy} onClick={props.onExport}>Export motion + points</button>
        <button className={button} disabled={running || props.replayCount < 2} onClick={props.onReplay}>Replay captured motion</button>
      </div>
      {bundle && <nav aria-label="Matched-frame LiDAR panels" className="flex w-full items-center justify-center gap-2 border-t border-slate-700 pt-2">
        <button className={`${button} ${selected < 0 ? '!border-cyan-300 !text-cyan-200' : ''}`} onClick={() => props.onSelect(-1)}>(a) Moving scene</button>
        {bundle.scans.map((entry, index) => <button key={entry.id} className={`${button} ${selected === index ? '!border-cyan-300 !text-cyan-200' : ''}`} onClick={() => props.onSelect(index)}>
          ({String.fromCharCode(98 + index)}) {entry.label}
        </button>)}
      </nav>}
      {props.replayIndex !== null && <label className="flex w-full items-center justify-center gap-3 text-xs">
        Recorded physics motion · 0.5× replay · frame {props.replayIndex + 1}/{props.replayCount}
        <input aria-label="Recorded motion frame" type="range" min={0} max={Math.max(0, props.replayCount - 1)} step={1}
          value={props.replayIndex} onChange={event => props.onReplayFrame(Number(event.target.value))} className="w-96" />
      </label>}
    </header>
    <aside aria-label="Actual captured motion" data-frame-index={truth.frameIndex} data-time-sec={truth.timestamp}
      data-optical-speed-mps={speed} className="absolute bottom-5 left-5 z-30 min-w-72 rounded-lg border border-slate-600 bg-slate-950/95 p-4 text-slate-100 shadow-xl">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-cyan-200">
        {running ? 'RUNNING · physical carrier motion' : props.replayIndex !== null ? 'Replay · recorded physics motion' : bundle ? 'Captured while moving' : speed > 0.5 ? 'Moving scan retained' : 'Ready · drive the carrier'}
      </div>
      <div className="font-mono text-xl font-semibold tabular-nums">{speed.toFixed(3)} <span className="text-sm font-normal">m/s</span></div>
      <div className="mt-1 font-mono text-xs tabular-nums">t = {truth.timestamp.toFixed(3)} s · frame {truth.frameIndex}</div>
      <div className="mt-1 font-mono text-[11px] text-slate-300">x = {truth.pose.position.x.toFixed(3)} · y = {truth.pose.position.y.toFixed(3)} · z = {truth.pose.position.z.toFixed(3)} m</div>
      <div className="mt-2 text-xs">{showingScene ? 'Dynamic 3D scene' : `${current?.label ?? 'Raster FMCW'} · ${scan.length.toLocaleString()} returns`}</div>
      {current && <div className="mt-1 text-[11px] text-slate-300">
        {current.modality === 'fmcw' ? `${current.stats.negativePoints} negative / ${current.stats.nearZeroPoints} near zero / ${current.stats.positivePoints} positive`
          : 'No Doppler measurement · neutral colour'}
      </div>}
      {current && <div className="mt-1 text-[11px] text-slate-300">Dynamic-target returns: {current.stats.dynamicHitPoints}</div>}
      {!current && config.modality === 'tof' && <div className="text-xs text-slate-300">ToF · no Doppler measurement</div>}
      {props.error && <p role="alert" className="mt-2 max-w-sm text-xs text-red-300">{props.error}</p>}
    </aside>
    {(!bundle || selected >= 0 || props.replayIndex !== null) && <DopplerLegend
      locale="en" points={scan} modality={config.modality} signConvention={config.dopplerSignConvention}
      className="absolute bottom-5 right-5 z-30 w-72"
    />}
  </>;
}
