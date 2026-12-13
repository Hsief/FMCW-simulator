const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=process.env.FMCW_PREVIEW_URL||'http://127.0.0.1:4173/';
const dir=path.resolve('paper_multi_lidar');fs.mkdirSync(dir,{recursive:true});
const scene='bistro_exterior',carrier='vehicle';
const variations=[
  {name:'spinning_tof',label:'Spinning ToF',id:'mech_360_32',modality:'tof',scanMechanism:'mechanical_spinning',scanPattern:'mechanical_360',rings:32,azimuthSamples:150,horizontalFovDeg:360,verticalFovMinDeg:-25,verticalFovMaxDeg:15,maxRange:120},
  {name:'raster_fmcw',label:'Raster FMCW',id:'aeva_fmcw_style',modality:'fmcw',scanMechanism:'bidirectional_raster',scanPattern:'solid_state_fov',rings:24,azimuthSamples:140,horizontalFovDeg:120,verticalFovMinDeg:-15,verticalFovMaxDeg:15,maxRange:200},
  {name:'mems_fmcw',label:'MEMS FMCW',id:'solid_state_fmcw',modality:'fmcw',scanMechanism:'mems_lissajous',scanPattern:'oscillating_non_repetitive',rings:20,azimuthSamples:120,horizontalFovDeg:110,verticalFovMinDeg:-16,verticalFovMaxDeg:16,maxRange:160},
  {name:'risley_tof',label:'Risley ToF',id:'livox_avia_style',modality:'tof',scanMechanism:'risley_prism',scanPattern:'oscillating_non_repetitive',rings:18,azimuthSamples:140,horizontalFovDeg:70.4,verticalFovMinDeg:-38.6,verticalFovMaxDeg:38.6,maxRange:190},
];
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pack=p=>Buffer.from(JSON.stringify(p)).toString('base64url');
function payload(v){
  return {v:1,mode:'research',scene,seed:2026,tod:'day',weather:'clear',carrier,trajMode:'auto_path',speed:4.5,alg:'lidar_imu_fusion',lidar:{
    presetId:v.id,modality:v.modality,scanMechanism:v.scanMechanism,scanPattern:v.scanPattern,scanRateHz:10,rings:v.rings,
    azimuthSamples:v.azimuthSamples,horizontalFovDeg:v.horizontalFovDeg,verticalFovMinDeg:v.verticalFovMinDeg,
    verticalFovMaxDeg:v.verticalFovMaxDeg,maxRange:v.maxRange},blindDriving:false};
}
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const manifest=[];
 for(const v of variations){
   const errors=[],screens=[];
   const page=await browser.newPage({viewport:{width:1760,height:990},deviceScaleFactor:1});
   page.setDefaultTimeout(60000);
   page.on('pageerror',e=>errors.push('Page: '+e.message));
   page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).host===new URL(base).host)errors.push('HTTP '+r.status()+' '+r.url())});
   const url=base+'?scene='+scene+'&mode=research&lang=en#share='+pack(payload(v));
   let steps=0,cloudCount=0,ok=false,originalMode='';
   try{
    const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
    if(!res||res.status()!==200)throw Error('Site error '+res?.status());
    const sceneSel=page.getByLabel('Scene Display Mode');
    await sceneSel.waitFor({state:'visible',timeout:60000});
    await wait(3000);
    const camera=page.getByLabel('Camera Mode');
    await camera.selectOption('lidar_view');
    await page.getByLabel('Point Color Mode').selectOption('range');
    const canvas=page.locator('canvas');
    const step=page.locator('button[title="单步执行"]');
    if(!await step.count())throw Error('Step control is missing');
    // Make each capture one or two identical scheduled scan times; stop at 1 if visible.
    await step.click();steps++;
    await wait(1300);
    cloudCount=Number(await page.evaluate(()=>document.body.innerText.match(/([0-9][0-9,]*)\s*pts/)?.[1]?.replaceAll(',','')||0));
    if(cloudCount===0){await step.click();steps++;await wait(1500);}
    // Disable map/trajectory overlays; capture only live acquisition.
    for(const text of ['Map','GT','EST']){
      const button=page.getByRole('button',{name:text,exact:true});
      if(await button.count()){
       const classes=await button.first().getAttribute('class')||'';
       if(classes.includes('border-cyan-500'))await button.first().click();
      }
    }
    const candidate=await canvas.evaluateAll(c=>c.map((x,i)=>({i,area:x.getBoundingClientRect().width*x.getBoundingClientRect().height,w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height})).sort((a,b)=>b.area-a.area));
    if(!candidate.length||candidate[0].area<100000)throw Error('No large 3D canvas');
    const mainCanvas=canvas.nth(candidate[0].i);
    for(const view of ['lidar_view','third_person']){
      await camera.selectOption(view);
      await wait(850);
      for(const type of ['solid','hidden']){
       await sceneSel.selectOption(type);
       await wait(1000);
       const file=v.name+'-'+view+'-'+(type==='solid'?'scene-and-scan':'scan-only')+'.png';
       const full=path.join(dir,file);
       await mainCanvas.screenshot({path:full,animations:'disabled',timeout:45000});
       screens.push({file,view,scene:type,sha256:sha(full),bytes:fs.statSync(full).size});
      }
    }
    originalMode=await sceneSel.inputValue();
    ok=screens.length===4 && screens.every(x=>x.bytes>12000);
   }catch(e){
    errors.push(String(e));
    try{await page.screenshot({path:path.join(dir,v.name+'-debug.png'),timeout:25000})}catch{}
   }
   const result={...v,scene,carrier,steps,cloudCount,ok,originalMode,screens,errors};
   console.log(JSON.stringify(result));manifest.push(result);await page.close();
 }
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
 await browser.close();
 if(manifest.filter(m=>m.ok).length<3)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});