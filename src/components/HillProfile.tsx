import React from 'react';
import { hillRoute, type HillId } from '../core/hillSites';
import type { Locale } from '../i18n';

// The same samples as the collision deck. Chainage is the arc length of the
// 3D centreline, not odometry, horizontal distance, or cumulative lap count.
function makeHillChart(id: HillId) {
  const points = hillRoute(id);
  const xs = points.map(p=>p.x), ys = points.map(p=>p.y), zs = points.map(p=>p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const low = Math.min(...zs), relief = Math.max(...zs) - low;
  const bounds = {
    cx:(minX + maxX)/2, cy:(minY + maxY)/2,
    width:maxX - minX, length:maxY - minY, indoor:false,
  };
  const chain = [0];
  for (let i = 0; i < points.length; ++i) {
    const a = points[i], b = points[(i+1) % points.length];
    chain.push(chain[i] + Math.hypot(b.x-a.x, b.y-a.y, b.z-a.z));
  }
  const length = chain[points.length];
  const sx = (s: number) => 4 + 216 * s / length;
  const sy = (z: number) => 32 - 28 * (z-low) / Math.max(1,relief);
  const profile = chain.map((s,i) =>
    i % 4 && i !== points.length ? '' :
      (i ? 'L' : 'M') + sx(s).toFixed(1) + ',' + sy(points[i % points.length].z).toFixed(1)
  ).join('');

  // Project to segments including the closing edge so the cursor moves
  // continuously between samples, even at walking speed.
  function nearest(x: number, y: number) {
    let best = Infinity, segment = 0, fraction = 0;
    for (let i = 0; i < points.length; ++i) {
      const a = points[i], b = points[(i+1) % points.length];
      const dx = b.x-a.x, dy = b.y-a.y;
      const t = Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
      const d2 = (x-a.x-dx*t)**2 + (y-a.y-dy*t)**2;
      if (d2 < best) {
        segment = i;
        fraction = t;
        best = d2;
      }
    }
    const a = points[segment], b = points[(segment+1) % points.length];
    const lerp = (a: number, b: number) => a + (b-a)*fraction;
    const s = lerp(chain[segment],chain[segment+1]);
    const z = lerp(a.z,b.z);
    return {
      x:lerp(a.x,b.x), y:lerp(a.y,b.y), s, z, distance:Math.sqrt(best),
      grade:lerp(a.grade,b.grade), sx:sx(s), sy:sy(z),
    };
  }
  return { points, bounds, length, relief, profile, nearest, chain, sx,
    summit:zs.indexOf(Math.max(...zs)), valley:zs.indexOf(low) };
}

type HillChart = ReturnType<typeof makeHillChart>;
const charts = new Map<HillId,HillChart>();
export function hillChart(id: HillId) {
  if (!charts.has(id)) charts.set(id,makeHillChart(id));
  return charts.get(id)!;
}

export function drawHillRoad(ctx: CanvasRenderingContext2D, hill: HillChart, scale: number,
  project: (x:number,y:number)=>[number,number]) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of hill.points) ctx.lineTo(...project(p.x,p.y));
  ctx.closePath();
  ctx.lineWidth = Math.max(4,11*scale+2);
  ctx.strokeStyle = '#112739';
  ctx.stroke();
  ctx.lineWidth -= 2;
  ctx.strokeStyle = '#91b4c7';
  ctx.stroke();
  if (scale > .4) {
    ctx.setLineDash([4,5]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#264661';
    ctx.stroke();
  }
  ctx.restore();
}

interface ProfileProps {
  hill: HillChart;
  position: {x:number;y:number};
  locale: Locale;
  locked: boolean;
  onJump?: (fraction:number)=>void;
}

export function HillProfile({hill,position,locale,locked,onJump}: ProfileProps) {
  const [preview,setPreview] = React.useState<number|null>(null);
  const current = hill.nearest(position.x,position.y);
  // Hold the cursor at the start while a parked body settles across the seam.
  const p = Math.min(current.s, hill.length-current.s) <= 1.5
    ? { ...hill.nearest(hill.points[0].x,hill.points[0].y), distance:current.distance } : current;
  const zh = locale === 'zh';
  const onRoad = p.distance <= 6;
  const slope = Math.abs(p.grade) < .0005 ? '0.0' : (p.grade * 100).toFixed(1);
  const disabled = locked || !onJump;
  const jumpHint = locked
    ? zh ? '录制期间已锁定跳转。请先停止并保存序列。' : 'Jump locked. Stop and save the recording first.'
    : zh ? '点击高程曲线，或按左右方向键选点后按回车。跳转会重置行驶轨迹并停止巡航，保留自定义航点。'
      : 'Click the profile or use arrow keys and Enter. Jumping resets the trajectory and stops cruise. Custom waypoints stay.';
  const n = hill.points.length;
  function indexAt(s: number) {
    const i = hill.chain.findIndex(v=>v>=s);
    if (i <= 0) return i === 0 ? 0 : n-1;
    return Math.min(n-1, s-hill.chain[i-1] < hill.chain[i]-s ? i-1 : i);
  }
  function pick(e:React.MouseEvent<HTMLButtonElement>) {
    const { left,width } = e.currentTarget.getBoundingClientRect();
    return indexAt((((e.clientX-left)/width)*224-4)*hill.length/216);
  }
  function jump(index: number) {
    setPreview(null);
    if (!disabled) onJump(index/n);
  }
  function move(e:React.KeyboardEvent<HTMLButtonElement>) {
    const i = preview ?? indexAt(p.s);
    const step = e.shiftKey ? 1 : Math.round(n/100);
    const keys:Record<string, number> = { ArrowLeft:i-step, ArrowRight:i+step, Home:0, End:n-1,
      ArrowUp:hill.summit, ArrowDown:hill.valley };
    const next = keys[e.key];
    if (typeof next === 'number') {
      e.preventDefault();
      e.stopPropagation();
      setPreview(Math.max(0,Math.min(n-1,next)));
    }
    if (e.key === 'Escape') setPreview(null);
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  }
  return <div className="mt-1 font-mono text-[10px] leading-4 tabular-nums text-slate-300"
    title={zh ? '将载体中心投影到道路中线，按环线方向显示里程与纵坡。高差为全线最高点减最低点。'
      : 'Carrier position projected onto the centreline. Distance and grade follow the loop direction. Relief is peak minus minimum elevation.'}>
    <div className="flex justify-between">
      <span>{zh ? '沿线坡度' : 'Grade'} <b className="text-emerald-300">
        {onRoad ? (p.grade > .0005 ? '+' : '') + slope + '%' : '—'}
      </b></span>
      <span>{zh ? '高差' : 'Relief'} {hill.relief.toFixed(0)} m</span>
    </div>
    <button type="button" className="block w-full cursor-crosshair rounded hover:bg-slate-800 focus-visible:outline-cyan-300 disabled:cursor-default"
      aria-label={zh ? '环线高程剖面' : 'Loop elevation profile'} title={jumpHint} disabled={disabled}
      onPointerMove={e=>{ if (!disabled) setPreview(pick(e)); }} onPointerLeave={()=>setPreview(null)}
      onBlur={()=>setPreview(null)} onKeyDown={move}
      onClick={e=>{ if (e.detail) jump(pick(e)); else if (preview !== null) jump(preview); }}>
      <svg viewBox="0 0 224 36" aria-hidden="true" className="block w-full">
        <path d={hill.profile + 'V36H4Z'} fill="#103b39"/>
        <path d={hill.profile} fill="none" stroke="#6ee7b7" strokeWidth="1.5"/>
        {onRoad && <>
          <path d={'M'+p.sx+' 1V36'} stroke="#fbbf24"/>
          <circle cx={p.sx} cy={p.sy} fill="#fde68a" stroke="#172333" r="3.5"/>
        </>}
        {preview !== null && !disabled && <path d={'M'+hill.sx(hill.chain[preview])+' 1V36'} stroke="#e0f2fe" strokeWidth="2"/>}
      </svg>
    </button>
    <div className="flex justify-between">
      <span className="text-amber-200">
        {onRoad ? (zh ? '里程 ' : 'Along ') + p.s.toFixed(0) + ' m' : zh ? '偏离公路' : 'Off road'}
      </span>
      <span aria-live="polite">{preview !== null && !disabled
        ? (zh ? '跳转 ' : 'Jump ') + hill.chain[preview].toFixed(0) + ' m'
        : (zh ? '全长 ' : 'Loop ') + (hill.length/1000).toFixed(2) + ' km'}</span>
    </div>
    <div className="mt-1 flex items-center justify-between gap-1 font-sans" title={jumpHint}>
      <span className="text-slate-400">{locked ? zh ? '已锁定' : 'Locked' : zh ? '跳转' : 'Jump'}</span>
      {([['起点','Start',0],['谷底','Valley',hill.valley],['峰顶','Peak',hill.summit]] as const).map(([cn,en,index])=>
        <button key={en} type="button" disabled={disabled}
          className="flex-1 rounded border border-slate-700 bg-slate-900 py-0.5 text-cyan-200 hover:border-cyan-400 disabled:opacity-50"
          onClick={e=>{e.currentTarget.blur();jump(index);}}>{zh ? cn : en}</button>)}
    </div>
  </div>;
}
