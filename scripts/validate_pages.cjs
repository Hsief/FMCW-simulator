// Verify the public entry, actual browser requests and the isolated recording catalogue.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const base = new URL(process.argv[2]);
  const dir = process.argv[3];
  assert(base.pathname.endsWith('/FMCW-simulator/next/'));
  fs.mkdirSync(dir, {recursive: true});
  const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
  try {
    for (const [query, assets, shot] of [
      ['', ['assets/bistro/bistro.gltf', 'assets/carriers/wagon.glb'], 'bistro'],
      ['?scene=gallery_t04&carrier=quadruped', ['assets/carriers/quadruped.glb'], 't04'],
      ['?scene=alpine_pass&fraction=0.696&cruise=1', ['assets/carriers/wagon.glb'], 'gallery-entry'],
      ...['alpine_pass','ridge_loop','urban_xl','garage_xl','warehouse_xl','port_xl','tunnel_xl'].map(id =>
        ['?scene=' + id, ['assets/carriers/wagon.glb'], id]),
    ]) {
      // Each direct link must work from a cold browser profile. Require actual
      // downloads instead of depending on a CSS or worker cache from the other page.
      const page = await browser.newPage({ viewport: {width: 1440, height: 900} });
      const seen = new Set(), errors = [];
      page.setDefaultTimeout(60000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => {
        const u = new URL(r.url());
        if (u.origin !== base.origin || !u.pathname.includes('/assets/')) return;
        if (!u.href.startsWith(base.href) || !r.ok()) errors.push([r.status(), u.pathname]);
        else seen.add(u.pathname.slice(base.pathname.length));
      });
      const res = await page.goto(new URL(query, base).href, {waitUntil:'domcontentloaded'});
      assert.equal(res.status(), 200);
      await page.getByRole('button',{name:/快速操作/}).waitFor();
      await page.getByRole('button',{name:'暂停',exact:true}).waitFor();
      await page.waitForFunction(() => /[1-9][0-9]* pts/.test(document.body.innerText));
      for(let i=0; i<60 && assets.some(p=>!seen.has(p)); i++) await page.waitForTimeout(500);
      for(const file of assets) assert(seen.has(file), 'Missing resource '+file+' from '+[...seen]);
      const db = await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
      assert(!db.includes('fmcw-studio-sequences'));
      assert(db.includes('fmcw-studio-sequences-next'));
      const hill = shot === 'alpine_pass' || shot === 'ridge_loop';
      if (shot.endsWith('_xl') || hill) {
        assert.equal(await page.getByLabel('World Selector').inputValue(), shot);
        assert(!seen.has('assets/bistro/bistro.gltf'), 'Unexpected fallback to the small scene');
      }
      await page.waitForTimeout(1500);
      await page.screenshot({path:dir+'/'+shot+'.png'});
      console.log('Verified', page.url(), 'assets', [...seen].sort(), 'catalogue', db);
      assert.deepEqual(errors, []);
      assert([...seen].some(path=>path.endsWith('.css')), 'Stylesheet not downloaded');
      if (shot === 'gallery-entry') {
        assert.equal(await page.getByLabel('World Selector').inputValue(),'alpine_pass');
        await page.waitForFunction(() => document.body.innerText.includes('自动驾驶中') &&
          /里程 4[89]\d{2} m/.test(document.body.innerText) && /[1-9]\d+\s*km\/h/.test(document.body.innerText));
        assert.deepEqual(errors, []);
        console.log('PASS deep link to gallery under cruise control');
      }
      if (hill) {
        await page.getByRole('button',{name:'环线高程剖面'}).waitFor();
        await page.getByRole('button',{name:'环线巡航',exact:true}).click();
        await page.waitForFunction(() => document.body.innerText.includes('自动驾驶中')
          && /里程 [1-9]\d m/.test(document.body.innerText));
        await page.screenshot({path:dir+'/'+shot+'-cruise.png'});
        await page.getByRole('button',{name:'停止巡航',exact:true}).click();
        assert.deepEqual(errors, []);
        await page.getByRole('button',{name:'谷底',exact:true}).click();
        await page.waitForFunction(() => /Z -[1-9]\d+\.\d+m/.test(document.body.innerText));
        await page.getByRole('button',{name:'环线巡航',exact:true}).waitFor();
        await page.getByRole('button',{name:'峰顶',exact:true}).click();
        await page.waitForFunction(() => /Z [1-9]\d+\.\d+m/.test(document.body.innerText));
        await page.screenshot({path:dir+'/'+shot+'-summit.png'});
        assert.deepEqual(errors, []);
        console.log('PASS hill circuit controls and profile jumps', shot);
      }
      if (shot === 'tunnel_xl') {
        const button = name => page.getByRole('button',{ name, exact: typeof name === 'string' });
        await button('设路线').click();
        await button('北侧大环线').click();
        await page.getByText('7999 m',{exact:true}).waitFor();
        await page.screenshot({path:dir+'/tunnel-route.png'});
        await button(/开始沿路线物理自动驾驶/).click();
        await page.waitForFunction(() => document.body.innerText.includes('自动驾驶中')
          && /[1-9]\d*\s*km\/h/.test(document.body.innerText));
        assert.deepEqual(errors, []);
        console.log('PASS XL circuit controls');
      }
      await page.close();
    }
    console.log('PASS published page checks');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
