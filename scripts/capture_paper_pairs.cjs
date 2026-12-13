const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=process.env.FMCW_PREVIEW_URL||'http://127.0.0.1:4173/';
const dir=path.resolve('paper_pairs');fs.mkdirSync(dir,{recursive:true});
const configs=[['bistro','bistro','vehicle'],['garage','garage_p02','mobile_robot'],['warehouse','warehouse_w01','mobile_robot'],['freight','freight_c03','vehicle'],['gallery','gallery_t04','mobile_robot']];
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const manifest=[];
 for(const [name,scene,carrier] of configs){
  const errors=[],shots=[];
  const page=await browser.newPage({viewport:{width:1760,height:990},deviceScaleFactor:1});
  page.setDefaultTimeout(55000);
  page.on('pageerror',e=>errors.push('page: '+e.message));
  page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).host===new URL(base).host)errors.push('http: '+r.status()+' '+r.url())});
  const sourceUrl=base+'?scene='+scene+'&carrier='+carrier+'&lang=en';
  let ok=false;
  try {
   const response=await page.goto(sourceUrl,{waitUntil:'domcontentloaded',timeout:60000});
   if(!response||response.status()!==200)throw Error('HTTP '+response?.status());
   const blind=page.getByRole('button',{name:'Blind',exact:true});
   await blind.waitFor({state:'visible',timeout:55000});
   await page.waitForFunction(()=>/[1-9]\d*\s*pts/.test(document.body.innerText),null,{timeout:55000});
   await pause(scene==='bistro'?10000:7000);
   const pauseButton=page.getByRole('button',{name:'Pause',exact:true});
   if(await pauseButton.count())await pauseButton.first().click({timeout:10000});
   else throw Error('No Pause button');
   await pause(700);
   await blind.click();await pause(500);await blind.click();await pause(700);
   for(const [key,viewLabel] of [['lidar','LiDAR'],['chase','3rd']]){
    const camera=page.getByRole('button',{name:viewLabel,exact:true});
    if(!await camera.count())throw Error('Camera mode unavailable '+viewLabel);
    await camera.first().click();await pause(800);
    let filename=name+'-'+key+'-scene-plus-cloud.png',full=path.join(dir,filename);
    await page.screenshot({path:full,animations:'disabled',timeout:55000});
    shots.push({view:key,mode:'scene-plus-cloud',file:filename,sha256:hash(full)});
    await blind.click();await pause(850);
    filename=name+'-'+key+'-cloud-only.png';full=path.join(dir,filename);
    await page.screenshot({path:full,animations:'disabled',timeout:55000});
    shots.push({view:key,mode:'cloud-only',file:filename,sha256:hash(full)});
    await blind.click();await pause(500);
   }
   ok=shots.length===4&&shots.every(s=>fs.statSync(path.join(dir,s.file)).size>10000);
   const body=await page.locator('body').innerText();
   manifest.push({name,scene,carrier,ok,sourceUrl,scanText:(body.match(/[0-9][0-9,]*\s*pts/)||[])[0]||null,shots,errors});
  }catch(error){
   errors.push(String(error));const debug=name+'-debug.png';
   try{await page.screenshot({path:path.join(dir,debug),timeout:12000})}catch{}
   manifest.push({name,scene,carrier,ok:false,sourceUrl,shots,errors});
  }
  console.log(JSON.stringify(manifest.at(-1)));
  await page.close();
 }
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
 await browser.close();
 if(manifest.filter(m=>m.ok).length<3)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
