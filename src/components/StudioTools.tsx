import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronRight, Cloud, Download, FileUp, Focus, PanelRight, Radar, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { FmcwLidarConfig, ScenePresetId, ViewportLayers } from '../core/types';
import { frameSchedule, parseReport, type ScoreRow } from '../core/nativeExchange';
import { triggerTextDownload } from '../core/export';
import { XL_SITES } from '../core/xlSites';
import { HILL_SITES, type HillId } from '../core/hillSites';
import { hillChart } from './HillProfile';
import { WORLD_PRESET_META } from '../core/world';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  frame: number; lidar: FmcwLidarConfig; seed: number;
  scene: ScenePresetId; locked: boolean;
  select: (id: ScenePresetId) => void;
  display: (patch: Partial<ViewportLayers>) => void;
  project: () => void;
  go: (view: 'experiments' | 'datasets' | 'sensors') => void;
  step: () => void;
  pause: () => void;
}

export const SCENE_PAIRS = [
  { compact:'bistro_exterior', xl:'urban_xl', code:'Bistro', zh:'城市街区', en:'City streets' },
  { compact:'gallery_t04', xl:'tunnel_xl', code:'T04', zh:'廊道与架空线', en:'Tunnel & cables' },
  { compact:'garage_p02', xl:'garage_xl', code:'P02', zh:'地下停车场', en:'Parking garage' },
  { compact:'warehouse_w01', xl:'warehouse_xl', code:'W01', zh:'仓储货架', en:'Warehouse' },
  { compact:'freight_c03', xl:'port_xl', code:'C03', zh:'集装箱货场', en:'Container yard' },
] as const;
export function xlSpan(id: keyof typeof XL_SITES) {
  const metres = XL_SITES[id].width;
  return metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;
}
const fmt = (v: number | null) => v === null ? '—' : v !== 0 && Math.abs(v)<1e-4 ?
  v.toExponential(3) : v.toLocaleString('en-US', {maximumSignificantDigits: 4});

export function StudioTools(p: Props) {
  const zh = p.locale === 'zh';
  const pick = (cn: string, en: string) => zh ? cn : en;
  const [open,setOpen] = useState(false);
  const [tab,setTab] = useState(0);
  const [rows,setRows] = useState<ScoreRow[]>([]);
  const [notice,setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const enabled = useRef(true);
  const openTools = () => { p.pause(); setOpen(true); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'k' && !e.repeat) {
        e.preventDefault();
        if (open) setOpen(false);
        else openTools();
      }
    };
    window.addEventListener('keydown',key);
    return () => window.removeEventListener('keydown',key);
  });
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  },[open]);
  const action = (fn: () => void) => { setOpen(false); fn(); };
  function schedule() {
    try {
      const csv = frameSchedule(p.lidar,p.frame);
      triggerTextDownload('rays.csv',csv,'text/csv');
      setNotice(pick('已请求下载','Download requested') + ' · ' + (csv.split('\n').length - 2) + ' rays');
    } catch (e) {
      const endpoint = e instanceof Error && e.message === 'endpoint';
      setNotice(endpoint ? pick('射线位于周期终点。请改用半开区间 [0,T) 的扫描表，或选择机械旋转预设。','Endpoint at T. Choose a schedule in [0,T) or a rotating preset.')
        : pick('无法导出。请检查扫描率 1–120 Hz、通道和射线数上限 1,048,576。','Check scan rate (1–120 Hz), channel and ray count (1–1,048,576).'));
    }
  }
  async function read(file?: File) {
    if (!file || !enabled.current) return;
    enabled.current = false;
    try {
      if (file.size > 8*1024*1024) throw Error();
      const parsed = parseReport(await file.text());
      setRows(parsed);
      setNotice(file.name + ' · ' + parsed.length + pick(' 项结果',' results'));
    } catch {
      setRows([]);
      setNotice(pick('无法解析。请选择小于 8 MiB 的原生 report.json 或 summary.json，种子须为安全整数。','Use native report.json or summary.json up to 8 MiB, with safe integer seeds.'));
    } finally { enabled.current = true; }
  }
  const title = pick('快速操作','Quick actions');
  return <>
    <button className="studio-trigger" type="button" onClick={openTools} title={title + ' (Alt+K)'} aria-haspopup="dialog">
      <Radar size={15}/>{title}<kbd>Alt K</kbd>
    </button>
    {createPortal(<dialog ref={dialog} className="studio" aria-label={title} onCancel={() => setOpen(false)}
      onClick={e=>{ if (e.target === e.currentTarget) setOpen(false); }} onKeyDown={e=>e.stopPropagation()}>
      <div className="studio-content">
        <div className="studio-title"><Radar size={21}/> FMCW-Sim <span>{title}</span>
          <button onClick={()=>setOpen(false)} aria-label={pick('关闭','Close')}><X size={19}/></button>
        </div>
        <div className="studio-tabs">
          {[pick('场景与视图','Scene & view'),pick('原生实验','Native experiments'),pick('结果对照','Compare results')].map((s,i)=>
            <button key={s} aria-pressed={tab===i} onClick={()=>{setTab(i);setNotice('');}}>{s}</button>)}
        </div>
        {tab===0 && <>
          <div className="studio-line">F{p.frame}　·　{p.lidar.modality?.toUpperCase() || 'FMCW'}　{p.lidar.scanRateHz} Hz　·　SEED {p.seed}</div>
          <div className="studio-grid">
            <div><h3>{pick('切换场景并重置轨迹','Change scene and reset trajectory')}</h3>
              <button type="button" className="studio-row" disabled={p.locked || p.scene === 'urbanTraffic'}
                title={pick(XL_SITES.urbanTraffic.zh, XL_SITES.urbanTraffic.en)}
                onClick={()=>action(()=>p.select('urbanTraffic'))}>
                <b>2 km</b> {pick(XL_SITES.urbanTraffic.name, XL_SITES.urbanTraffic.nameEn)}
              </button>
              {open && (Object.keys(HILL_SITES) as HillId[]).map(id=>{
                const meta = HILL_SITES[id], chart = hillChart(id);
                return <button key={id} type="button" disabled={p.locked || p.scene === id} className="studio-row"
                  title={pick(meta.zh,meta.en)} onClick={()=>action(()=>p.select(id))}>
                  <svg width="54" height="24" viewBox="0 0 224 36" preserveAspectRatio="none" aria-hidden="true" className="shrink-0">
                    <path d={chart.profile + 'V36H4Z'} fill="#11403f"/>
                    <path d={chart.profile} stroke="#6ee7b7" strokeWidth="1.25" vectorEffect="non-scaling-stroke" fill="none"/>
                  </svg>
                  <span>{pick(meta.name,meta.nameEn)}
                    <span className="block font-mono text-[11px] text-emerald-200">
                      {(chart.length/1000).toFixed(2)} km · {pick('高差','Relief')} {chart.relief.toFixed(0)} m
                    </span>
                  </span>
                </button>;
              })}
              {SCENE_PAIRS.map(({compact,xl,code,zh:cn,en})=><div key={compact} className="flex items-center gap-1">
                <button disabled={p.locked || p.scene === compact} className="studio-row min-w-0"
                  onClick={()=>action(()=>p.select(compact))}>
                  <b>{code}</b> {pick(cn,en)}
                </button>
                <button type="button" disabled={p.locked || p.scene === xl}
                  aria-label={pick(WORLD_PRESET_META[xl].nameZh,WORLD_PRESET_META[xl].nameEn)}
                  title={pick(WORLD_PRESET_META[xl].subtitleZh,WORLD_PRESET_META[xl].subtitleEn)}
                  className="shrink-0 rounded border border-cyan-800 bg-cyan-950 px-2 py-1 text-xs font-semibold text-cyan-200 enabled:hover:bg-cyan-900"
                  onClick={()=>action(()=>p.select(xl))}>XL · {xlSpan(xl)}</button>
              </div>)}
            </div>
            <div><h3>{pick('同一帧切换图层','Inspect this frame')}</h3>
              <button className="studio-row" onClick={()=>action(()=>p.display({sceneMode:'solid',showLiveScan:false,showAccumulatedMap:false,cameraMode:'third_person'}))}><Focus size={16}/>{pick('仅三维场景','3D environment')}</button>
              <button className="studio-row" onClick={()=>action(()=>p.display({sceneMode:'hidden',showLiveScan:true,showAccumulatedMap:false,colorMode:'doppler',cameraMode:'lidar_view'}))}><Cloud size={16}/>{pick('多普勒点云','Doppler scan')}</button>
              <button className="studio-row" onClick={()=>action(()=>p.display({sceneMode:'hidden',showLiveScan:true,showAccumulatedMap:true,cameraMode:'top_down'}))}><PanelRight size={16}/>{pick('俯视累积地图','Accumulated map')}</button>
              <button className="studio-row" onClick={()=>action(p.step)}>{pick('单步运行','Advance one step')}<ChevronRight size={16}/></button>
              <button className="studio-row" onClick={p.project}>{pick('保存工程配置','Save project')}<Download size={16}/></button>
            </div>
          </div>
          <div className="studio-actions">{(['sensors','datasets','experiments'] as const).map((view,i)=>
            <button key={view} disabled={p.locked} onClick={()=>action(()=>p.go(view))}>
              {[pick('传感器设计','Sensors'),pick('数据集','Datasets'),pick('批量实验','Benchmarks')][i]} <ArrowUpRight size={14}/>
            </button>)}</div>
          <p>{p.locked ? pick('录制期间请先停止并保存序列。','Stop and save the recording to change scenes.') :
            pick('已暂停。关闭后点击运行继续。驾驶用 WASD，C 切换视角，空格制动。','Paused. Resume after closing. WASD to drive, C for camera, Space to brake.')}</p>
        </>}
        {tab===1 && <>
          <h3>{pick('从当前传感器生成 C++ 射线表','Export the current sensor schedule to C++')}</h3>
          <p>{pick('按当前配置导出一帧的名义方向、时间与通道。原生程序在独立街道场景中重复这张表，使用自身轨迹和外参。网页场景、误差与历史帧不会迁移。','Export nominal directions, offsets and rings for one frame. The CLI repeats it on its own street, trajectory and mount. Browser geometry, noise and history stay here.')}</p>
          <button className="studio-primary" onClick={schedule}><Download size={16}/>rays.csv · F{p.frame} · {p.lidar.scanRateHz} Hz</button>
          <h3>{pick('在原生包目录中运行','Run in the native package directory')}</h3>
          <pre>{'.\\bin\\fmcw_dataset.exe --out run01 --scene street --level 1 --seed '+ (Number.isSafeInteger(p.seed) && p.seed>=0 ? p.seed : 42)+' --rate '+p.lidar.scanRateHz+' --rays rays.csv\npython research/kit.py run run01 scores01 --ablation'}</pre>
          <p>{pick('请使用新目录。将 scores01/report.json 拖到“结果对照”查看误差。','Use new output directories. Drop scores01/report.json into Compare results.')}</p>
        </>}
        {tab===2 && <>
          <label className="studio-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void read(e.dataTransfer.files[0]);}}>
            <FileUp size={18}/>{pick('选择或拖入','Open or drop')} report.json / summary.json
            <input type="file" accept=".json" onChange={e=>{void read(e.target.files?.[0]);e.target.value='';}}/>
          </label>
          {!!rows.length && <div className="studio-results"><table><thead><tr>
            {['Scene','Seed','L','σv','Δt (s)','Model','ATE (m)','RPE (m)','Lag','v (m/s)','Doppler','Hits'].map(t=><th key={t}>{t}</th>)}
          </tr></thead><tbody>{rows.map((r,i)=><tr key={i}>
            <td>{r.scene}</td><td>{r.seed}</td><td>{r.level}</td><td>{fmt(r.sigma)}</td><td>{fmt(r.sync)}</td>
            <td>{r.method.toUpperCase()} {r.failed && '✕'}</td>
            {[r.ate,r.rpe,r.lag,r.speed,r.doppler].map((v,j)=><td key={j}>{fmt(v)}</td>)}
            <td>{r.count.toLocaleString('en-US')}</td>
          </tr>)}</tbody></table></div>}
          <p>{pick('仅在本机读取。速度及多普勒列为 RMSE（m/s），Lag 为 RPE 间隔帧数。多普勒误差按输入序列统计。✕ 表示估计失败，缺项用 — 表示。','Local only. v and Doppler are RMSE in m/s. Lag is the RPE interval in frames. Doppler is a dataset statistic. ✕ marks a failed run. — means unavailable.')}</p>
        </>}
        {notice && <div role="status" className="studio-notice">{notice}</div>}
      </div>
    </dialog>,document.body)}
  </>;
}

type Edge = 'left' | 'right' | 'bottom';
const layouts = { left:[276,480,312], right:[292,500,328], bottom:[132,360,192] };
export function ResizeGrip({edge,label}:{edge:Edge;label:string}) {
  const [min,max,initial] = layouts[edge];
  const key = 'fmcw.dock.' + edge;
  const [size,setSize] = useState(()=>{
    try { const value = Number(localStorage.getItem(key)); if (value>=min && value<=max) return value; } catch {}
    return initial;
  });
  const origin = useRef([0,0]);
  const vertical = edge !== 'bottom';
  const dir = edge === 'left' ? 1 : -1;
  function resize(n:number) {setSize(Math.round(Math.min(max,Math.max(min,n))));}
  useEffect(()=>{
    document.documentElement.style.setProperty('--studio-'+edge, size+'px');
    const id = window.setTimeout(()=>{try{localStorage.setItem(key,String(size));}catch{}},200);
    return ()=>window.clearTimeout(id);
  },[size,edge,key]);
  return <div className={'studio-grip '+edge} role="separator" aria-label={label} tabIndex={0}
    aria-orientation={vertical?'vertical':'horizontal'} aria-valuenow={size} aria-valuemin={min} aria-valuemax={max}
    title={label} onDoubleClick={()=>resize(initial)}
    onKeyDown={e=>{
      const delta = vertical ? ({ArrowLeft:-1,ArrowRight:1} as Record<string,number>)[e.key] : ({ArrowUp:-1,ArrowDown:1} as Record<string,number>)[e.key];
      if(delta){ e.stopPropagation(); e.preventDefault(); resize(size+dir*delta*12); }
      if(e.key==='Home')resize(initial);
    }}
    onPointerDown={e=>{origin.current=[vertical?e.clientX:e.clientY,size];e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)) resize(origin.current[1]+dir*((vertical?e.clientX:e.clientY)-origin.current[0]));}}
  />;
}
