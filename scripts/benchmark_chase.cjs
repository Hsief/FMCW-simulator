// Usage: node scripts/benchmark_chase.cjs dist trial-1
// Observe actual submitted Three.js frames in a production build. No test
// hook ships in the app. This script instruments local copies in Playwright.
const fs = require('node:fs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const [directory='dist', id='chase-trial'] = process.argv.slice(2);
const root = fs.realpathSync(directory);
assert(fs.statSync(path.join(root,'index.html')).isFile());
const base='https://fmcw.test/FMCW-simulator/next/';
const scene='alpine_pass', end=143;
const viewport={width:1280,height:720};
const q = (x,p=.95) => [...x].sort((a,b)=>a-b)[Math.floor(p*(x.length-1))];
const diff=(f,op) => f.slice(1).map((v,i)=>op(v,f[i]));
const delta=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function stats(frames,min,max){
 const section=frames.filter(x=>x.s>=min&&x.s<max);
 if(section.length<2) return;
 const adiff=diff(section,(a,b)=>a.t-b.t);
 const step=diff(section,delta);
 const screen=diff(section,(a,b)=>Math.hypot(a.px-b.px,a.py-b.py));
 const chase=diff(section,(a,b)=>Math.abs(a.chase-b.chase));
 const dv=diff(section,(a,b)=>delta(a,b)*1e3/(a.t-b.t));
 const interval=section.at(-1).t-section[0].t;
 const approach=step.filter(s=>s>=.001);
 const moving = section.filter((_,i)=>!i||step[i-1]>=.001);
 const estimate={
  movingGapMsP95:q(diff(moving,(a,b)=>a.t-b.t)),
  shiftedWhileHeld:step.filter((d,i)=>d<.001 && screen[i]>=1).length,
  s:[min,max],frames:section.length,
  ms:interval,drawsPerSec:1e3*step.length/interval,
  movingDrawsPerSec:1e3*approach.length/interval,
  duplicatePct:100*(1-approach.length/step.length),
  drawGapMsP95:q(adiff),drawGapMsMax:Math.max(...adiff),
  drawStepMP95:q(step),drawStepMMax:Math.max(...step),
  relativePxP95:q(screen),relativePxMax:Math.max(...screen),
  relativePxSum:screen.reduce((a,b)=>a+b,0),
  viewRangeDeltaP95:q(chase),viewRangeDeltaMax:Math.max(...chase),
  viewRangeMedian:q(section.map(a=>a.chase),.5),
  speedP95:q(dv),
 };
 return JSON.parse(JSON.stringify(estimate,(k,v)=>typeof v==='number'?Math.round(v*1000)/1000:v));
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,
   args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 const scripts = [];
 await page.context().route('**/*',async route=>{
   const url=new URL(route.request().url());
   const prefix=new URL(base);
   if (url.origin!==prefix.origin) return route.abort();
   const name=decodeURIComponent(url.pathname.startsWith(prefix.pathname)
     ? url.pathname.slice(prefix.pathname.length) : url.pathname.slice(1));
   const file=path.resolve(root,name||'index.html');
   if (!file.startsWith(root+path.sep) || !fs.existsSync(file) ||
       !fs.realpathSync(file).startsWith(root+path.sep) || !fs.statSync(file).isFile()) {
     return route.fulfill({status:404,body:'Missing resource'});
   }
   if (!file.endsWith('.js')) return route.fulfill({path:file});
   const src=fs.readFileSync(file,'utf8');
   // Append an observation only after the scene's matrixWorld is current.
   const body=src.replace(/([\w$]+)\.render\(([\w$]+),\s*([\w$]+)\)/g,
     '($&,$2.isScene&&$3.isPerspectiveCamera&&window.__drawWatch?.($1,$2,$3))');
   if (body!==src) scripts.push(route.request().url());
   await route.fulfill({contentType:'text/javascript',body});
 });
 await page.addInitScript(()=>{
  const frames=window.__frames=[];
  let ego,projection;
  window.__drawWatch=(renderer,scene,cam)=>{
   if(!renderer.domElement?.isConnected||renderer.getRenderTarget())return;
   ego=ego?.parent?ego:scene.getObjectByName('ego_vehicle');
   if(!ego)return;
   if (!projection) {
    projection=cam.position.clone();
    const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
    window.__profile={gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
      sw:renderer.domElement.dataset.softwareGl, w:innerWidth,h:innerHeight};
   }
   const t=performance.now();
   projection.setFromMatrixPosition(ego.matrixWorld);
   const {x,y,z}=projection, chase=cam.position.distanceTo(projection), prior=frames.at(-1);
   const u=prior?Math.hypot(x-prior.x,y-prior.y,z-prior.z):0;
   const s=(prior?.s||0)+(u<8?u:0);
   projection.project(cam);
   frames.push({t,s,x,y,z,ex:cam.position.x,ey:cam.position.y,ez:cam.position.z,rw:renderer.domElement.width,rh:renderer.domElement.height,
    px:.5*(projection.x+1)*window.__profile.w,py:.5*(1-projection.y)*window.__profile.h,chase});
  };
 });
 try{
  await page.goto(base+'?scene='+scene+'&cruise=1&renderer=webgl',{waitUntil:'domcontentloaded',timeout:20000});
  await page.waitForFunction(()=>window.__frames.length>3,null,{timeout:60000});
  console.log(await page.evaluate(()=>window.__profile));
  await page.waitForFunction(t=>window.__frames.at(-1)?.s>=t,end,{timeout:120000,polling:200});
  const {frames,profile}=await page.evaluate(()=>({frames:window.__frames,profile:window.__profile}));
  const summary=[stats(frames,8,end),stats(frames,8,34),stats(frames,35,92),stats(frames,102,end)];
  assert(summary[0]?.frames>1, 'No vehicle poses captured');
  console.log(summary);
  await page.screenshot({path:id+'.png'});
  fs.writeFileSync(id+'.json',JSON.stringify({base,scene,viewport,scripts,profile,summary,errors,frames}));
  assert.deepEqual(errors,[]);
 }catch(e){
  console.error(e,await page.evaluate(()=>[window.__frames?.at(-1),document.body.innerText.slice(-440)]).catch(()=>page.url()));
  process.exitCode=1;
 }finally{await browser.close()}
})()
