// Test-only observer for actual scene drawing, using the production files.
const fs=require("node:fs"), path=require("node:path");
const hash=x=>require("node:crypto").createHash("sha256").update(x).digest("hex");
const base="https://fmcw.test/FMCW-simulator/next/";
async function observe(page, browser, root, meta){
  const errors=meta.errors;
  const client=await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  meta.browser=browser.version();
  page.on("pageerror",e=>errors.push(e.message)); page.on("crash",()=>errors.push("page crashed"));
  await page.context().route("**/*",async r=>{
    let u=new URL(r.request().url()), prefix=new URL(base);
    if(u.origin!==prefix.origin)return r.abort();
    let n=decodeURIComponent(u.pathname.startsWith(prefix.pathname)?u.pathname.slice(prefix.pathname.length):u.pathname.slice(1))||'index.html';
    const f=path.resolve(root,n);
    if(!fs.existsSync(f)||!fs.realpathSync(f).startsWith(root+path.sep)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:"Missing resource"});
    if(!f.endsWith(".js"))return r.fulfill({path:f});
    const src=fs.readFileSync(f,'utf8');
    meta.js[n]=hash(src);
    const body=src.replace(/([\w$]+)\.render\(([\w$]+),\s*([\w$]+)\)/g,'($&,$2.isScene&&$3.isPerspectiveCamera&&window.__drawWatch?.($1,$2,$3))');
    return r.fulfill({contentType:"text/javascript",body});
  });
  await page.addInitScript(()=>{
    let ego,p,t0,prev,last,dist=0,frames=0,loss=0;
    let buf=[];
    window.__flush=()=>{let b=buf;buf=[];return {b,frames,dist,loss,now:performance.now(),visible:document.visibilityState}};
    window.__drawWatch=(r,s,c)=>{
      if(!r.domElement?.isConnected||r.getRenderTarget())return;
      ego=ego?.parent?ego:s.getObjectByName("ego_vehicle");if(!ego)return;
      if(!p){
       p=c.position.clone();
       let gl=r.getContext(),ext=gl.getExtension("WEBGL_debug_renderer_info");
       window.__pro={gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),sw:r.domElement.dataset.softwareGl,width:innerWidth,height:innerHeight};
       r.domElement.addEventListener("webglcontextlost",()=>loss++);
      }
      let t=performance.now();
      p.setFromMatrixPosition(ego.matrixWorld);
      let {x,y,z}=p,d=prev?Math.hypot(x-prev.x,y-prev.y,z-prev.z):0;
      prev={x,y,z};dist+=d;
      let range=p.distanceTo(c.position);p.project(c);
      buf.push([t,d,range,innerWidth*(1+p.x)/2,innerHeight*(1-p.y)/2,r.domElement.width,r.domElement.height]);
      frames++;
    }
  });
  return client;
}
module.exports={observe,base,hash};
