import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, X } from 'lucide-react';
import { parseProjectSnapshotJson, exportProjectSnapshotJson, triggerTextDownload, type ProjectSnapshotFile } from '../core/export';
import { deleteScene, readScene, saveScene, sceneNames, trackedActor, withTrack } from '../core/sceneLibrary';
import { newArchiveId } from '../core/sequenceArchive';
import { MAX_KEYS, sampleTrack, validTrack, type Track, type TrackKey } from '../core/timedTrack';
import { WORLD_PRESET_META } from '../core/world';
import type { SceneObject } from '../core/types';
import type { Locale } from '../i18n';
import './sceneLibrary.css';

type Props = {
  locale: Locale;
  locked: boolean;
  snapshot: () => ProjectSnapshotFile;
  apply: (project: ProjectSnapshotFile) => Promise<void>;
};

function Preview({keys}: {keys: Track}) {
  const [at,setAt] = useState(0);
  const end = keys[keys.length-1].t, time = Math.min(at,end);
  const {pose:{position:p},linearVelocityWorld:v} = sampleTrack(keys,time);
  const xs = keys.map(k=>k.x), ys = keys.map(k=>k.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(...xs)-x, height = Math.max(...ys)-y;
  const scale = Math.min(480/Math.max(1,width),80/Math.max(1,height));
  const a = (val:number)=>260+(val-x-width/2)*scale;
  const b = (val:number)=>55-(val-y-height/2)*scale;
  return <div className="track-view">
    <svg viewBox="0 0 520 110" aria-label="XY" role="img">
      <polyline points={keys.map(k=>a(k.x)+','+b(k.y)).join(' ')} fill="none" stroke="#3fc3da" strokeWidth="2"/>
      {keys.map((k,i)=><circle key={i} cx={a(k.x)} cy={b(k.y)} r={4} fill="#fff"/>)}
      <circle cx={a(p.x)} cy={b(p.y)} r={7} fill="#ffbb57" stroke="#0a1621" strokeWidth="2"/>
    </svg>
    <input aria-label="t (s)" type="range" min={0} max={end} step="any" value={time} onChange={ev=>setAt(+ev.target.value)}/>
    <output>{time.toFixed(2)} s　 XYZ ({[p.x,p.y,p.z].map(n=>n.toFixed(2)).join(', ')}) m　 {Math.hypot(v.x,v.y,v.z).toFixed(2)} m/s</output>
  </div>;
}

export function SceneLibrary({locale,locked,snapshot,apply}: Props) {
  const t = (zh:string,en:string) => locale === 'zh' ? zh : en;
  const upload = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState<ProjectSnapshotFile>();
  const [names,setNames] = useState<string[]>([]);
  const [selected,select] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [dirty,setDirty] = useState(false);
  const actors = draft?.customSceneObjects.filter(o=>o.motionPattern==='timed_track') ?? [];
  const actor = actors.find(a=>a.id===selected);
  const keys = actor?.timedTrack;
  const externalMesh = draft?.customSceneObjects.some(o=>o.importedAssetId);
  const valid = !externalMesh && actors.every(a=>a.timedTrack && validTrack(a.timedTrack) && a.name.trim());
  const title = t('我的场景','My scenes');
  const discard = () => !dirty || window.confirm(t('放弃未保存的编辑？','Discard unsaved edits?'));
  const exit = () => { if (!busy && discard()) dialog.current?.close(); };
  const open = async () => {
    const file = snapshot();
    setDraft(file); setDirty(false); setNotice('');
    select(file.customSceneObjects.find(a=>a.motionPattern==='timed_track')?.id ?? '');
    dialog.current?.showModal();
    try { setNames(await sceneNames()); }
    catch { setNotice(t('本地存储不可用，请导出工程。','Local storage unavailable. Export a project instead.')); }
  };
  function change(patch: Partial<ProjectSnapshotFile>) {
    setDraft(prev=>prev && {...prev,...patch}); setDirty(true); setNotice('');
  }
  function replace(next?: SceneObject) {
    if (!draft) return;
    change({customSceneObjects:draft.customSceneObjects.flatMap(o=>o.id===selected ? next?[next]:[] : [o])});
  }
  function edit(updated: Track) {
    if (actor) replace(validTrack(updated) ? withTrack(actor,updated) : {...actor,timedTrack:updated});
  }
  function add(kind:'vehicle'|'pedestrian') {
    if (!draft) return;
    const p = draft.egoConfig.customWaypoints[0] ?? WORLD_PRESET_META[draft.scenePreset].defaultWaypoints[0];
    const car = kind==='vehicle', id = 'user_'+kind+'_'+newArchiveId();
    const x = Math.round(p.x)+12+actors.length*6, y = Math.round(p.y);
    const a = trackedActor(id,kind,(car?t('车辆','Vehicle'):t('行人','Pedestrian'))+' '+(actors.length+1),[
      {t:0,x,y:car?y:y-4,z:0,yaw:car?0:90},
      {t:6,x:car?x+18:x,y:car?y:y+4,z:0,yaw:car?0:90}]);
    change({customSceneObjects:[...draft.customSceneObjects,a]}); select(id);
  }
  async function run(fn:()=>Promise<void>) {
    setBusy(true); setNotice('');
    try { await fn(); }
    catch (e) { setNotice(t('操作失败：','Operation failed: ')+String(e)); }
    finally { setBusy(false); }
  }
  async function load(file:ProjectSnapshotFile) {
    dialog.current?.close();
    await apply(file);
  }
  function commit(mode:'save'|'run'|'export') {
    if (!draft || !valid) return;
    const name = draft.sceneName?.trim() ?? '';
    const file:ProjectSnapshotFile = {...draft,sceneName:name,experimentMode:'synthetic_sim',savedAt:new Date().toISOString()};
    if (mode === 'export') {
      triggerTextDownload((name || file.scenePreset)+'.fmcwproj.json', exportProjectSnapshotJson(file),'application/json');
      return;
    }
    void run(async()=>{
      if (mode==='save') {
        const exists = names.includes(name);
        if (exists && !window.confirm(t('覆盖同名场景？','Replace the existing scene?')+' '+name)) return;
        await saveScene(file,exists); setDirty(false);
      }
      await load(file);
    });
  }
  async function importFile(file:File) {
    if (!discard()) return;
    const source = parseProjectSnapshotJson(await file.text());
    if (!Object.hasOwn(WORLD_PRESET_META,source.scenePreset) || !Array.isArray(source.customSceneObjects) ||
        !source.imuConfig || !source.slamParams || !source.worldDims || !source.algorithmId ||
        !Array.isArray(source.egoConfig.customWaypoints) ||
        new Set(source.customSceneObjects.map(o=>o.id)).size!==source.customSceneObjects.length)
      throw Error(t('工程格式无效','Invalid project'));
    setDraft({...source,sceneName:source.sceneName || file.name.replace(/\.fmcwproj\.json$/i,'')});
    setDirty(true);
    select(source.customSceneObjects.find(o=>o.motionPattern==='timed_track')?.id ?? '');
  }
  const labels = {t:'t (s)',x:'X (m)',y:'Y (m)',z:'Z (m)',yaw:t('航向 (°)','Yaw (°)')};
  return <>
    <button className="studio-trigger" type="button" disabled={locked} aria-haspopup="dialog" onClick={open}><FolderOpen size={15}/>{title}</button>
    {createPortal(<dialog className="studio scene-lib" ref={dialog} aria-label={title}
      onCancel={e=>{e.preventDefault();exit();}} onKeyDown={e=>e.stopPropagation()}>
      <div className="studio-content">
        <div className="studio-title"><FolderOpen size={20}/>{title}
          <button aria-label={t('关闭','Close')} onClick={exit}><X size={20}/></button>
        </div>
        {draft && <fieldset disabled={busy || locked}>
          <section>
            <h3>{t('本浏览器已保存','Saved in this browser')} · {names.length}</h3>
            <div className="saved-scenes">
              {names.map(name=><div key={name}>
                <strong>{name}</strong>
                <button onClick={()=>{ if(discard()) void run(async()=>{
                  const saved = await readScene(name);
                  if (!saved) throw Error(t('场景不存在','Scene no longer exists'));
                  await load(saved);
                }); }}>{t('打开','Open')}</button>
                <button onClick={()=>{ if(window.confirm(t('删除本地场景？','Delete local scene?')+' '+name)) void run(async()=>{
                  await deleteScene(name); setNames(await sceneNames());
                }); }}>{t('删除','Delete')}</button>
              </div>)}
            </div>
            <p>{t('仅保存在当前浏览器。清除网站数据前请导出工程。','Stored in this browser only. Export a project before clearing site data.')}</p>
            <h3>{t('基于','Based on')} · {locale==='zh' ? WORLD_PRESET_META[draft.scenePreset].nameZh : WORLD_PRESET_META[draft.scenePreset].nameEn}</h3>
            <input className="scene-name" aria-label={t('场景名称','Scene name')} placeholder={t('场景名称','Scene name')} maxLength={80}
              value={draft.sceneName ?? ''} onChange={e=>change({sceneName:e.target.value})}/>
            <h3>{t('添加动态物体','Add moving actors')}</h3>
            <div className="scene-buttons">
              <button onClick={()=>add('vehicle')}>{t('+ 车辆','+ Vehicle')}</button>
              <button onClick={()=>add('pedestrian')}>{t('+ 行人','+ Pedestrian')}</button>
            </div>
            <div className="track-list">
              {actors.map(o=><button key={o.id} aria-pressed={selected===o.id} onClick={()=>select(o.id)}>
                {o.name || '…'} {o.timedTrack && validTrack(o.timedTrack) ? '' : '⚠'}
              </button>)}
            </div>
          </section>
          <section>
            <h3>{t('运动轨迹','Trajectory')}</h3>
            {!actor || !keys ? <p>{t('添加车辆或行人后，设置各时刻的世界坐标和航向。预设场景及其原有物体保持不变。','Add a vehicle or pedestrian, then set world coordinates and yaw at each time. Built-in scenes remain unchanged.')}</p>
            : <>
              <div className="scene-buttons">
                <input aria-label={t('物体名称','Actor name')} maxLength={64} value={actor.name} onChange={e=>replace({...actor,name:e.target.value})}/>
                <button onClick={()=>{replace();select(actors.find(o=>o.id!==selected)?.id??'');}}>{t('移除物体','Remove actor')}</button>
              </div>
              <p className="track-id">{actor.id}</p>
              <div className="track-table">
                <table><thead><tr>{Object.values(labels).map(label=><th key={label}>{label}</th>)}<th/></tr></thead>
                <tbody>{keys.map((key,i)=><tr key={i}>
                  {(Object.keys(labels) as (keyof TrackKey)[]).map(field=><td key={field}>
                    <input aria-label={labels[field]+' '+(i+1)} type="number" step="any"
                      disabled={!i && field==='t'} value={Number.isFinite(key[field])?key[field]:''}
                      onChange={e=>edit(keys.map((k,j)=>j===i?{...k,[field]:e.target.valueAsNumber}:k))}/>
                  </td>)}
                  <td><button aria-label={t('删除轨迹点','Remove key')+' '+(i+1)} disabled={!i || keys.length<=2}
                    onClick={()=>edit(keys.filter((_,j)=>i!==j))}>×</button></td>
                </tr>)}</tbody></table>
              </div>
              <button disabled={keys.length>=MAX_KEYS} onClick={()=>edit([...keys,{...keys[keys.length-1],t:keys[keys.length-1].t+1}])}>{t('+ 轨迹点','+ Keyframe')}</button>
              <p>{t('世界坐标，Z 为底部高度，航向从 +X 逆时针计算。相邻点线性插值，末点停留。请核对地面高度并避开障碍。','World coordinates; Z is base height. Yaw is counterclockwise from +X. Linear segments; hold at end. Check ground height and obstacles.')}</p>
              {validTrack(keys) && <Preview keys={keys} key={actor.id}/>}
            </>}
          </section>
        </fieldset>}
        {externalMesh ? <p role="alert">{t('外部网格依赖当前会话，请改用内置场景保存。','External meshes are session-only. Use a built-in scene instead.')}</p> : !valid && <p role="alert">{t('请填写物体名称及数值；时间从 0 递增至多 86400 s，间隔至少 0.001 s；坐标限 ±100000 m，航向限 ±360°。','Enter actor names and finite values. Time: 0–86400 s in increasing steps ≥0.001 s; coordinates ±100000 m, yaw ±360°.')}</p>}
        {notice && <p role="alert">{notice}</p>}
        <div className="scene-buttons scene-footer">
          <input ref={upload} hidden aria-label={t('选择工程文件','Project file')} type="file" accept=".json,.fmcwproj.json"
            onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void run(()=>importFile(file));}}/>
          <button disabled={locked||busy} onClick={()=>upload.current?.click()}>{t('导入工程','Import project')}</button>
          <button disabled={locked||busy||!valid} onClick={()=>commit('export')}>{t('导出工程','Export project')}</button>
          <button disabled={locked||busy||!valid} onClick={()=>commit('run')}>{t('仅应用','Apply only')}</button>
          <button className="studio-primary" disabled={locked||busy||!valid||!draft?.sceneName?.trim()} onClick={()=>commit('save')}>{t('保存并应用','Save & apply')}</button>
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
