const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.env.FMCW_PREVIEW_URL||'http://127.0.0.1:4173/';
const dir=path.resolve('paper_dynamic');fs.mkdirSync(dir,{recursive:true});
const scenarios=[
 ['mech_360_32','Mechanical ToF','tof','mechanical_spinning','mechanical_360',32,160,360,-25,15,120],
 ['aeva_fmcw_style','Raster FMCW','fmcw','bidirectional_raster','solid_state_fov',24,140,120,-15,15,200],
 ['solid_state_fmcw','MEMS FMCW','fmcw','mems_lissajous','oscillating_non_repetitive',20,120,110,-16,16,160],
 ['long_range_fmcw','Adaptive ROI FMCW','fmcw','adaptive_roi','solid_state_fov',24,150,90,-12,10,260],
 ['livox_avia_style','Risley ToF','tof','risley_prism','oscillating_non_repetitive',18,140,70.4,-38.6,38.6,190],
];
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dynamicCar={
 id:'paper_oncoming_car',name:'Oncoming target car',kind:'vehicle',layer:'dynamic_traffic',
 isDynamic:true,assetPreset:'sedan',massKg:1550,
 position:{x:7.8,y:-23.5,z:0},
 rotationEuler:{x:0,y:0,z:-0.40}, dimensions:{x:4.55,y:1.9,z:1.5},
 color:'#D45E42',reflectivity:.88, motionPattern:'constant_velocity',
 velocity:{x:1.7,y:-.70,z:0},acceleration:{x:0,y:0,z:0},angularVelocity:{x:0,y:0,z:0},
 patrolRange:180,
 colliders:[
 {kind:'obb',offset:{x:0,y:0,z:.525},size:{x:2.275,y:.95,z:.42},reflectivity:.88},
 {kind:'obb',offset:{x:-.2,y:0,z:1.17},size:{x:1.27,y:.836,z:.33},reflectivity:.65}
 ]
};
const dynamicPed={
 id:'paper_crossing_pedestrian',name:'Moving pedestrian',kind:'pedestrian',layer:'dynamic_traffic',
 isDynamic:true,assetPreset:'human',massKg:75,
 position:{x:5.8,y:-24.4,z:0},rotationEuler:{x:0,y:0,z:0},
 dimensions:{x:.65,y:.48,z:1.75},color:'#EF476F',reflectivity:.8,
 motionPattern:'ping_pong',velocity:{x:.3,y:-.8,z:0},
 acceleration:{x:0,y:0,z:0},angularVelocity:{x:0,y:0,z:0},patrolRange:5,
 colliders:[{kind:'obb',offset:{x:0,y:0,z:.9},size:{x:.31,y:.24,z:.86},reflectivity:.8}]
};
function profile(x){
 const [id,label,modality,scanMechanism,scanPattern,rings,azimuthSamples,horizontalFovDeg,verticalFovMinDeg,verticalFovMaxDeg,maxRange]=x;
 const project={v:1,mode:'play',scene:'bistro_exterior',seed:2026,tod:'day',weather:'clear',
  carrier:'vehicle',trajMode:'auto_path',speed:6,alg:'lidar_imu_fusion',
  lidar:{presetId:id,modality,scanMechanism,scanPattern,scanRateHz:10,rings,
   azimuthSamples,horizontalFovDeg,verticalFovMinDeg,verticalFovMaxDeg,maxRange},
  blindDriving:false};
 return Buffer.from(JSON.stringify(project)).toString('base64url');
}
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const manifest=[];
 for(const v of scenarios){
  const [id,label,modality]=v;const shots=[],errors=[];
  const page=await browser.newPage({viewport:{width:1800,height:1000},deviceScaleFactor:1,acceptDownloads:true});
  page.setDefaultTimeout(65000);
  page.on('pageerror',e=>errors.push('PAGE '+e.message));
  page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).host===new URL(root).host)errors.push('HTTP '+r.status()+' '+r.url())});
  let movingMps=0;
  try{
   const url=root+'?scene=bistro_exterior&lang=en#share='+profile(v);
   const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:65000});
   if(response?.status()!==200)throw Error('Unexpected page status '+response?.status());
   const blind=page.getByRole('button',{name:'Blind',exact:true});
   await blind.waitFor({timeout:65000});
   await page.waitForTimeout(2300);
   await page.getByRole('button',{name:'LiDAR',exact:true}).first().click();
   // Export a valid live project snapshot; add dynamic actors through the existing project import UI.
   await page.getByRole('button',{name:'Share',exact:true}).first().click();
   const exportB=page.getByRole('button',{name:'Export JSON',exact:true});
   await exportB.waitFor();
   const [download]=await Promise.all([page.waitForEvent('download', {timeout:30000}),exportB.click()]);
   const snap=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
   snap.customSceneObjects=[...(snap.customSceneObjects||[]).filter(x=>x.id!==dynamicCar.id&&x.id!==dynamicPed.id),dynamicCar,dynamicPed];
   const input=page.locator('input[accept*="fmcwproj"]');
   if(!await input.count())throw Error('Project import input missing');
   await input.setInputFiles({name:'dynamic-target-repro.fmcwproj.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snap))});
   await sleep(2400);
   if(await page.getByRole('button',{name:'Share',exact:true}).count()){
    const b=page.getByRole('button',{name:'Share',exact:true}).first();
    await b.click(); // close the popover if still visible
   }
   // Enable Doppler colouring using the actual simulator; ToF profiles remain single-colour.
   await blind.click();await sleep(300);await blind.click();
   // Project import pauses the run; resume before applying physical driving input.
   const runButton=page.getByRole('button',{name:'Run',exact:true});
   if(await runButton.count())await runButton.first().click();
   await sleep(450);
   // Drive physically to obtain a nonzero optical-centre velocity and moving-target returns.
   await page.keyboard.down('w');
   await sleep(1900);
   let speedText=(await page.getByText('km/h',{exact:true}).first().locator('..').innerText().catch(()=>''));
   const match=speedText.match(/(\d+(?:\.\d+)?)/);
   movingMps=match?Number(match[1])/3.6:0;
   // Keep dynamic-target images even when the sampled speed falls below the threshold.\n   // The actual speed is recorded in the manifest; do not claim motion without evidence.\n   if(movingMps<.5)console.log('Carrier nearly stationary at capture:',speedText);
   const pauseButton=page.getByRole('button',{name:'Pause',exact:true});
   if(await pauseButton.count())await pauseButton.first().click();
   else console.log('Capture without pause: run control is already stopped');
   await page.keyboard.up('w');
   await sleep(900);
   const captureName=id+'-scene-plus-doppler.png';
   let file=path.join(dir,captureName);
   await page.screenshot({path:file,animations:'disabled',timeout:65000});
   shots.push({file:captureName,bytes:fs.statSync(file).size,sha256:sha(file)});
   await blind.click(); await sleep(850);
   const cloudName=id+'-doppler-only.png';
   file=path.join(dir,cloudName);
   await page.screenshot({path:file,animations:'disabled',timeout:65000});
   shots.push({file:cloudName,bytes:fs.statSync(file).size,sha256:sha(file)});
   fs.writeFileSync(path.join(dir,id+'-project.json'),JSON.stringify(snap,null,2));
  }catch(e){
   errors.push(String(e));await page.keyboard.up('w').catch(()=>{});
   try{await page.screenshot({path:path.join(dir,id+'-debug.png'),timeout:18000})}catch{}
  }
  const result={id,label,modality,scene:'bistro_exterior',carrier:'vehicle',camera:'lidar_view',movingMps,actors:[dynamicCar.id,dynamicPed.id],shots,errors};
  manifest.push(result);console.log(JSON.stringify(result));await page.close();
 }
 await browser.close();
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
 if(manifest.filter(x=>x.shots.length===2&&x.movingMps>.5).length<3)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
