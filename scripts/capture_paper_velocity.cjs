const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.env.FMCW_PREVIEW_URL||'http://127.0.0.1:4173/';
const dir=path.resolve('paper_velocity');fs.mkdirSync(dir,{recursive:true});
const choices=[
 ['mech_360_32','Mechanical ToF','tof','mechanical_spinning','mechanical_360',32,160,360,-25,15,120],
 ['aeva_fmcw_style','Raster FMCW','fmcw','bidirectional_raster','solid_state_fov',24,140,120,-15,15,200],
 ['solid_state_fmcw','MEMS FMCW','fmcw','mems_lissajous','oscillating_non_repetitive',20,120,110,-16,16,160],
 ['livox_avia_style','Risley ToF','tof','risley_prism','oscillating_non_repetitive',18,140,70.4,-38.6,38.6,190],
];
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function makeHash(x){
 const [id,label,modality,scanMechanism,scanPattern,rings,azimuthSamples,horizontalFovDeg,verticalFovMinDeg,verticalFovMaxDeg,maxRange]=x;
 const payload={
  v:1,mode:'play',scene:'bistro_exterior',seed:2026,tod:'day',weather:'clear',
  carrier:'vehicle',trajMode:'auto_path',speed:6,alg:'lidar_imu_fusion',
  lidar:{presetId:id,modality,scanMechanism,scanPattern,scanRateHz:10,rings,azimuthSamples,horizontalFovDeg,verticalFovMinDeg,verticalFovMaxDeg,maxRange},
  blindDriving:false
 };
 return Buffer.from(JSON.stringify(payload)).toString('base64url');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const manifest=[];
 for(const config of choices){
  const [id,label,modality]=config;
  const page=await b.newPage({viewport:{width:1800,height:1000},deviceScaleFactor:1});
  page.setDefaultTimeout(60000);
  let errors=[],shots=[],moving=false,speed=0;
  page.on('pageerror',e=>errors.push('PAGE '+e.message));
  page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).host===new URL(root).host)errors.push('HTTP '+r.status()+' '+r.url())});
  try{
   const res=await page.goto(root+'?scene=bistro_exterior&lang=en#share='+makeHash(config),{waitUntil:'domcontentloaded',timeout:60000});
   if(res?.status()!==200)throw new Error('Bad site response '+res?.status());
   const blind=page.getByRole('button',{name:'Blind',exact:true});
   await blind.waitFor({state:'visible',timeout:60000});
   await page.getByRole('button',{name:'LiDAR',exact:true}).first().click();
   await page.waitForFunction(()=>/[1-9]\d*\s*pts/.test(document.body.innerText),null,{timeout:60000});
   // First blind toggle selects Doppler colouring in the actual simulator.
   await blind.click(); await sleep(350); await blind.click();
   await sleep(id==='aeva_fmcw_style'?3400:2600);
   // Accelerator is held as an actual physical drive input.
   await page.keyboard.down('w');
   await sleep(3700);
   let body=await page.locator('body').innerText();
   const readings=[...body.matchAll(/(\d+(?:\.\d+)?)\s*m\/s/g)].map(m=>Number(m[1]));
   speed=Math.max(0,...readings.filter(v=>v>=0&&v<50));
   moving=speed>0.5;
   if(!moving)throw new Error('Carrier speed did not exceed 0.5 m/s: '+readings);
   // Capture two presentations during the same moving run, without resetting trajectory or LiDAR.
   for(const state of ['scene-with-points','points-only']){
    if(state==='points-only'){await blind.click();await sleep(170);}
    const file=id+'-'+state+'.png',full=path.join(dir,file);
    await page.screenshot({path:full,animations:'disabled',timeout:60000});
    shots.push({file,sha256:sha(full),bytes:fs.statSync(full).size,mode:state});
   }
   await page.keyboard.up('w');
  }catch(e){
   errors.push(String(e));
   try{await page.screenshot({path:path.join(dir,id+'-debug.png'),timeout:20000})}catch{}
   await page.keyboard.up('w').catch(()=>{});
  }
  const row={id,label,modality,moving,speedMps:speed,shots,errors};manifest.push(row);
  console.log(JSON.stringify(row));
  await page.close();
 }
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({scene:'bistro_exterior',carrier:'vehicle',camera:'lidar_view',color:'Doppler',collection:'physically driving with W held',captures:manifest},null,2));
 await b.close();
 if(manifest.filter(m=>m.moving&&m.shots.length===2).length<3)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
