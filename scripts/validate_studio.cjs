// Run against a preview with Playwright. Optional test inputs are kit.py results.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async()=>{
  const root = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/';
  const out = process.argv[2] || 'studio-validation';
  fs.mkdirSync(out,{recursive:true});
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined, args:['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({viewport:{width:1600,height:950}});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    if (process.env.FMCW_STATIC_ROUTER) {
      const {staticFiles}=await import(require('node:url').pathToFileURL(path.resolve(process.env.FMCW_STATIC_ROUTER)).href);
      await staticFiles(page.context(),process.env.FMCW_DIST,root);
    }
    page.setDefaultTimeout(45000);
    await page.goto(root+'?scene=gallery_t04&carrier=quadruped');
    const btn = name => page.getByRole('button',{name,exact:true});
    const shot = name=>page.screenshot({path:path.join(out,name+'.png')});
    await btn('暂停').waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    await shot('T04');
    await page.keyboard.press('Alt+k');
    await page.getByRole('dialog').waitFor();
    await shot('quick');
    await btn('原生实验').click();
    const downloaded=page.waitForEvent('download');
    await page.locator('button.studio-primary').click();
    const file=await downloaded;
    assert.equal(file.suggestedFilename(),'rays.csv');
    const rays=await page.evaluate(async url=>(await fetch(url)).text(),file.url());
    assert.match(rays,/^dt_scan,ux,uy,uz,ring\n/);
    assert.ok(rays.trim().split('\n').length>100);
    fs.writeFileSync(path.join(out,'rays.csv'),rays);
    console.log('Nominal ray count',rays.trim().split('\n').length-1);
    await shot('export');
    await btn('结果对照').click();
    const upload=page.locator('dialog input[type=file]');
    await upload.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await page.getByText(/无法解析/).waitFor();
    for (const input of process.argv.slice(3)) {
      const data = JSON.parse(fs.readFileSync(input,'utf8'));
      const count = [data].flat().reduce((acc,x)=>acc+Object.keys(x.algorithms).length,0);
      await upload.setInputFiles(input);
      await page.waitForFunction(n=>document.querySelectorAll('.studio-results tbody tr').length===n,count);
      console.log('Verified',path.basename(input),count,'rows');
      await shot(path.basename(input,'.json'));
    }
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await btn('科研').click();
    const grip=page.getByRole('separator',{name:'调整配置栏宽度'});
    await grip.waitFor();
    const x = Number(await grip.getAttribute('aria-valuenow'));
    await grip.press('ArrowRight');
    assert.equal(Number(await grip.getAttribute('aria-valuenow')),x+12);
    await grip.dblclick();
    assert.equal(Number(await grip.getAttribute('aria-valuenow')),312);
    console.log('Keyboard resize + double-click reset passed');
    await btn('快速操作').click();
    await btn('多普勒点云').click();
    await page.waitForTimeout(700);
    await shot('scan');
    await btn('快速操作').click();
    await btn('仅三维场景').click();
    await btn('快速操作').click();
    await btn('批量实验').click();
    await page.waitForTimeout(600);
    await shot('batch');
    await page.getByRole('navigation').getByRole('button',{name:'仿真工作台'}).click();
    await page.setViewportSize({width:1280,height:800});
    await page.waitForTimeout(700);
    await shot('workbench1280');
    await btn('EN').click();
    await btn('Quick actions').click();
    await btn('Native experiments').click();
    await shot('english');
    assert.deepEqual(errors,[]);
    console.log('PASS studio');
  } finally {await browser.close();}
})().catch(err=>{console.error(err); process.exitCode=1;});
