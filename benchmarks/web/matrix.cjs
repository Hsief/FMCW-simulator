// Run with Playwright 1.62: node benchmarks/web/matrix.cjs dist output
const fs=require("node:fs"), path=require("node:path");
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {observe,base,hash}=require("./observe.cjs");
const [site="dist",folder="web-matrix",test]=process.argv.slice(2);
const root=fs.realpathSync(site);
const file=n=>path.join(folder,n);
fs.mkdirSync(folder,{recursive:true});
const settings=[[8,72],[16,120],[32,180]];
const scenes=["urban_xl","tunnel_xl","alpine_pass"];
const views=["third_person","first_person","free_fly"];
const viewport={width:1280,height:720};
async function record(page,btn,label) {
  await btn('Rec').click();
  await btn(/^Stop \([3-9]\)|^Stop \(\d{2,}\)/).click();
  await btn('Rec').waitFor();
  await btn(/Save Full 4D Sequence/).waitFor();
  const [dl]=await Promise.all([page.waitForEvent("download"),btn(/Save Full 4D Sequence/).click()]);
  const bytes=fs.readFileSync(await dl.path());
  const {schemaVersion,frames,metadata}=JSON.parse(bytes);
  assert.equal(schemaVersion,2);
  assert.equal(frames.length,metadata.frameCount);
  assert(frames.length>=3);
  assert(frames.every(f=>f.points.length&&f.imuSamples.length&&f.referencePose&&f.estimatedPose&&
    f.truthLabels.length===f.points.length&&typeof f.points[0].timestampNs==='string'));
  assert.match(metadata.dataHash,/^sha256-frames-v1:[a-f0-9]{64}$/);
  console.log('record',label,frames.length,metadata.totalPoints);
  return {bytes:bytes.length,sha256:hash(bytes),frames:frames.length,points:metadata.totalPoints,hash:metadata.dataHash};
}
async function run(browser,scene,[rings,azimuthSamples],mode) {
 const label=[scene,rings,mode].join("-");
 const meta={label,scene,rings,azimuthSamples,mode,viewport,js:{},errors:[]};
 const save=()=>fs.writeFileSync(file(label+".json"),JSON.stringify(meta,null,2));
 const page=await browser.newPage({viewport,acceptDownloads:true});
 page.setDefaultTimeout(25000);
 const client=await observe(page,browser,root,meta);
 const btn=name=>page.getByRole("button",{name,exact:typeof name==="string"});
 const payload={v:1,mode:"play",scene,seed:2026,tod:"day",weather:"clear",carrier:"vehicle",
    trajMode:"closed_loop",speed:11,alg:"lidar_imu_fusion",lidar:{rings,azimuthSamples,scanRateHz:10},blindDriving:false};
 meta.payload=payload;
 const metrics=async()=>Object.fromEntries((await client.send("Performance.getMetrics")).metrics.filter(x=>["JSHeapUsedSize","JSHeapTotalSize","Nodes","Documents"].includes(x.name)).map(x=>[x.name,x.value]));
 try {
  console.log("start",label,new Date().toISOString());
  await page.goto(base+"?renderer=webgl#share="+Buffer.from(JSON.stringify(payload)).toString("base64url"),{waitUntil:"domcontentloaded",timeout:60000});
  await page.waitForFunction(()=>!!window.__pro,null,{timeout:60000});
  meta.renderer=await page.evaluate(()=>window.__pro);
  assert.equal(await page.getByLabel("World Selector").inputValue(),scene);
  await btn("EN").click();
  await btn("Route").click();
  const route=page.getByText("Quick Route Presets:",{exact:true}).locator("..").getByRole("button").first();
  meta.route=await route.innerText();await route.click();
  await btn("Start Physics Auto-Drive Along Route").click();
  const camera=page.getByLabel("Camera",{exact:true});
  if(await camera.isVisible())await camera.selectOption(mode);
  else await btn({first_person:"1st",third_person:"3rd",free_fly:"Free"}[mode]).click();
  assert.equal(await camera.inputValue(),mode);
  await btn("Scan").click();
  await page.waitForTimeout(3500);
  meta.before=await metrics();
  meta.started=new Date().toISOString();
  const t0=await page.evaluate(()=>window.__flush().now);
  await page.waitForTimeout(test==="smoke"?1800:12000);
  const st=await page.evaluate(()=>window.__flush());
  meta.ended=new Date().toISOString();
  meta.after=await metrics();meta.elapsed=(st.now-t0)/1e3;
  meta.frames=st.b.length;meta.loss=st.loss;meta.visibility=st.visible;
  fs.writeFileSync(file(label+".csv"),st.b.map(v=>v.map(x=>x.toFixed(5)).join(",")).join("\n")+"\n");
  const hud=await page.locator("body").innerText();meta.hud=hud;
  meta.points=Number(hud.match(/(\d+) pts/)?.[1]);
  assert(meta.frames>1&&meta.points>0&&meta.points<=rings*azimuthSamples);
  assert(hud.includes("Auto ("));
  assert.equal(st.loss,0);
  if(rings===16||test==="smoke")await page.screenshot({path:file(label+".jpg"),quality:89});
  if((rings===16||test==="smoke")&&mode==="third_person")meta.record=await record(page,btn,label);
  meta.complete=!meta.errors.length;
  console.log("done",label,meta.frames,meta.points,meta.elapsed);
 }catch(e){
  console.error(label,e.message);meta.errors.push(e.message);meta.complete=false;
  console.error(await page.locator("body").innerText().catch(()=>""));
  await page.screenshot({path:file(label+"-failed.png")}).catch(()=>{});
 }finally{save();await page.close()}
 return meta.complete;
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--enable-unsafe-swiftshader"]});
 let failures=0;
 try{
  for(let i=0;i<settings.length;i++)for(let j=0;j<scenes.length;j++)for(let k=0;k<views.length;k++){
   if(test==="smoke"&&i+j+k>0)continue;
   if(!await run(browser,scenes[j],settings[i],views[(i+j+k)%3]))failures++;
  }
 }finally{await browser.close()}
 if(failures)throw Error(failures+" browser conditions failed");
})().catch(e=>{console.error(e);process.exitCode=1});
