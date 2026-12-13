// Run: node benchmarks/web/soak.cjs dist output
// Measures the same submitted Three.js scene draws as scripts/benchmark_chase.cjs.
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {chromium}=require("playwright");
const {observe,base,hash}=require("./observe.cjs");
const [site="dist",folder="soak",seconds="1800"]=process.argv.slice(2);
const root=fs.realpathSync(site);
const file=n=>path.join(folder,n);
const captures=process.argv[5]!=="no-images";
fs.mkdirSync(folder,{recursive:true});
if(!Number.isFinite(Number(seconds))||Number(seconds)<=0)throw Error("positive duration in seconds required");
if(["frames.csv","hud.jsonl","samples.jsonl","soak.json"].some(n=>fs.existsSync(file(n))))throw Error("use a fresh output directory");
const errors=[];
const meta={started:new Date().toISOString(),cpu:os.cpus()[0].model,threads:os.cpus().length,ram:os.totalmem(),os:os.version(),kernel:os.release(),node:process.version,pw:require("playwright/package.json").version,seconds:Number(seconds),index:hash(fs.readFileSync(path.join(root,"index.html"))),js:{},errors};
const save=()=>fs.writeFileSync(file("soak.json"),JSON.stringify(meta,null,2));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--enable-unsafe-swiftshader"]});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const client=await observe(page,browser,root,meta);
  await page.goto(base+"?scene=alpine_pass&cruise=1&renderer=webgl",{waitUntil:"domcontentloaded",timeout:60000});
  await page.waitForFunction(()=>!!window.__pro,null,{timeout:60000});
  meta.renderer=await page.evaluate(()=>window.__pro);
  if(!captures)meta.captureImages=false;
  meta.started=new Date().toISOString();save();console.log(meta);
  const begin=performance.now(), start=await page.evaluate(()=>window.__flush().now);
  for(let i=0;;i++){
   const st=await page.evaluate(()=>window.__flush());
   let elapsed=(st.now-start)/1000;
   if(st.b.length)fs.appendFileSync(file("frames.csv"),st.b.map(v=>v.map(x=>x.toFixed(5)).join(",")).join("\n")+"\n");
   delete st.b;
   const m=(await client.send("Performance.getMetrics")).metrics;
   const sample={...st,elapsed,wall:(performance.now()-begin)/1e3,utc:new Date().toISOString(),...Object.fromEntries(m.filter(x=>["JSHeapUsedSize","JSHeapTotalSize","Nodes","Documents","TaskDuration"].includes(x.name)).map(x=>[x.name,x.value]))};
   fs.appendFileSync(file("samples.jsonl"),JSON.stringify(sample)+"\n");
   if(i%6===0||elapsed>=meta.seconds){
    console.log(sample);
    fs.appendFileSync(file("hud.jsonl"),JSON.stringify({i,elapsed,hud:await page.locator("body").innerText()})+"\n");
    if(captures)await page.screenshot({path:file("mountain-"+i+".png")});
    meta.latest=sample;save();
   }
   if(elapsed>=meta.seconds){meta.complete=!st.loss&&!errors.length;save();break;}
   await page.waitForTimeout(10000);
  }
 }finally{save();await browser.close()}
})().catch(e=>{console.error(e);errors.push(e.message);save();process.exitCode=1});
