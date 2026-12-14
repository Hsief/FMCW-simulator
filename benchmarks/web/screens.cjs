// Unmodified local production files through the browser test router. No overlays.
const fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const {base,hash}=require('./observe.cjs');
const [site='dist',folder='web-screens',pick='all']=process.argv.slice(2);
const root=fs.realpathSync(site);
fs.mkdirSync(folder,{recursive:true});
const file=x=>path.join(folder,x);
const settings={index:hash(fs.readFileSync(path.join(root,"index.html"))),js:{},shots:{},errors:[]};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
 const viewport={width:1440,height:840};settings.viewport=viewport;
 settings.browser=browser.version();
 const save=()=>fs.writeFileSync(file("manifest-"+pick+".json"),JSON.stringify(settings,null,2));
 try{
  const page=await browser.newPage({viewport});
  page.on('pageerror',e=>settings.errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.context().route("**/*",async r=>{
   const u=new URL(r.request().url()),prefix=new URL(base);
   if(u.origin!==prefix.origin)return r.abort();
   const n=decodeURIComponent(u.pathname.startsWith(prefix.pathname)?u.pathname.slice(prefix.pathname.length):u.pathname.slice(1))||'index.html';
   const f=path.resolve(root,n);
   if(!fs.existsSync(f)||!fs.realpathSync(f).startsWith(root+path.sep)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:"Missing resource"});
   if(f.endsWith(".js"))settings.js[n]=hash(fs.readFileSync(f));
   return r.fulfill({path:f});
  });
  const btn=name=>page.getByRole('button',{name,exact:true});
  const load=async query=>{
    console.log('open',query);
    await page.goto(base+'?renderer=webgl&'+query,{waitUntil:'domcontentloaded',timeout:60000});
    await page.locator('canvas[data-software-gl]').first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1300);
    if(await btn('EN').count())await btn('EN').click();
    await page.waitForTimeout(550);
  };
  const shot=async(key,operation='')=>{
    await page.mouse.move(2,130);
    await page.waitForTimeout(320);
    const bytes=await page.screenshot({path:file(key+'.jpg'),type:'jpeg',quality:89});
    settings.shots[key]={url:page.url(),operation,utc:new Date().toISOString(),hash:hash(bytes),bytes:bytes.length};
    console.log(key,bytes.length);save();
  }
  if(pick==='all'||pick==='world'){
    await load('scene=urban_xl');
    await shot('city','third person');
    await btn('Scan').click();
    await shot('city-scan','third person with scan');
    await load('scene=tunnel_xl');
    const camera=page.getByLabel("Camera",{exact:true});
    if(await camera.isVisible())await camera.selectOption("first_person");else await btn("1st").click();
    await shot('tunnel','first person');
    await btn('Scan').click();
    await shot('tunnel-scan','first person with scan');
    await load('scene=alpine_pass&fraction=0.37');
    await shot('alpine','third person');
    await load('scene=alpine_pass&fraction=0.67');
    await shot('alpine-b','third person');
    await load('scene=urban_xl&carrier=uav');
    await page.keyboard.down('e');
    await page.waitForTimeout(3100);await page.keyboard.up('e');
    await shot('uav','third person, hold E for 3.1 s');
    await load('scene=garage_xl&carrier=quadruped');
    await shot('quadruped','third person');
    await load('scene=bistro_exterior');
    await shot('bistro','third person');
  }
  if(pick==='all'||pick==='inside'){
    await load('scene=tunnel_xl');
    const camera=page.getByLabel("Camera",{exact:true});
    if(await camera.isVisible())await camera.selectOption("first_person");else await btn("1st").click();
    await page.keyboard.down('w');await page.waitForTimeout(12000);
    await shot('passage','first person with W held for 12 s');
    await page.waitForTimeout(9000);
    await shot('passage-b','first person with W held for 21 s');
    await page.keyboard.up('w');
  }
  if(pick==='all'||pick==='bench'){
    await load('scene=urban_xl');
    await btn('Route').click();
    await page.getByText('Quick Route Presets:',{exact:true}).locator('..').getByRole('button').first().click();
    await btn('Start Physics Auto-Drive Along Route').click();
    await page.waitForTimeout(10000);
    await btn('Quick actions').click();await btn('Doppler scan').click();
    await shot('doppler','cruise, quick actions > Doppler scan');
    await btn('Quick actions').click();await btn('Accumulated map').click();
    await page.waitForTimeout(6500);
    await shot('map','cruise, quick actions > Accumulated map');
    await btn('Research').click();await shot('workbench','Research, preserving the accumulated map');
    await load('scene=bistro_exterior');
    await btn('Research').click();await shot('studio','Research');
  }
  if(pick==='all'||pick==='dense'){
    const payload={v:1,mode:'play',scene:'urban_xl',seed:2026,tod:'day',weather:'clear',carrier:'vehicle',
       trajMode:'closed_loop',speed:11,alg:'lidar_imu_fusion',lidar:{rings:64,azimuthSamples:240,scanRateHz:10},blindDriving:false};
    await load("scene=urban_xl#share="+Buffer.from(JSON.stringify(payload)).toString("base64url"));
    await page.keyboard.down('w');await page.waitForTimeout(8800);await page.keyboard.up('w');
    await btn('Quick actions').click();await btn('Doppler scan').click();
    await shot('doppler-dense','urban grid, 64 rings, 240 columns, accelerate 8.8 s, Doppler scan');
    await btn('Quick actions').click();await btn('Accumulated map').click();
    await shot('map-dense','same frame, top-down map overlay');
    await btn('Research').click();await shot('workbench-dense','same frame, Research');
  }
  if(settings.errors.length)throw Error(JSON.stringify(settings.errors));
 }finally{save();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
