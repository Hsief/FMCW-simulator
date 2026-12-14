const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/';
const out = path.resolve('paper_captures');
fs.mkdirSync(out, {recursive:true});
const configs=[
 ['bistro-street','bistro','vehicle'],
 ['bistro-walk','bistro','handheld'],
 ['modeled-garage','garage_p02','mobile_robot'],
 ['modeled-warehouse','warehouse_w01','quadruped'],
 ['modeled-freight','freight_c03','vehicle'],
 ['industrial-gallery','gallery_t04','mobile_robot'],
 ['mountain-route','alpine_pass','vehicle'],
];
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const manifest=[];
 for(const [name,scene,carrier] of configs){
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.setDefaultTimeout(45000);
  const errors=[],loaded=[],shots=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{const u=new URL(r.url());if(r.ok()&&/\.(glb|gltf|hdr)$/i.test(u.pathname))loaded.push(u.pathname.split('/').at(-1));if(r.status()>=400)errors.push(String(r.status())+' '+u.pathname);});
  const url=base+'?scene='+scene+'&carrier='+carrier+'&lang=en';
  let ready=false;
  try{
   const r=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
   if(!r||r.status()!==200)throw Error('HTTP '+r?.status());
   await page.locator('canvas').first().waitFor({timeout:45000});
   await page.waitForFunction(()=>document.body.innerText.includes('pts'),null,{timeout:45000});
   await page.waitForTimeout(scene==='bistro'?13000:6500);
   for(const view of ['third','alternate']){
    if(view==='alternate')await page.keyboard.press('c');
    await page.waitForTimeout(1500);
    const fn=name+'-'+view+'.png';
    await page.screenshot({path:path.join(out,fn),animations:'disabled',timeout:45000});
    shots.push(fn);
   }
   ready=true;
  }catch(e){errors.push(String(e));try{const fn=name+'-debug.png';await page.screenshot({path:path.join(out,fn)});shots.push(fn)}catch{}}
  const rec={name,scene,carrier,url,ready,shots,assets:[...new Set(loaded)],errors};
  manifest.push(rec);console.log(JSON.stringify(rec));
  await page.close();
 }
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
 await browser.close();
 if(manifest.filter(x=>x.ready).length<4)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
