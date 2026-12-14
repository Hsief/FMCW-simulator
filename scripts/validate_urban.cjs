// Run with Playwright against a local build. No external network or credentials.
const { chromium } = require('playwright');
const { readFile } = require('node:fs/promises');
const assert = require('node:assert/strict');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({viewport:{width:1600,height:940},acceptDownloads:true});
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const base = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/FMCW-simulator/';
  const button = name => page.getByRole('button',{name,exact:typeof name === 'string'});
  try {
    await page.goto(base + '?lang=en&scene=urban_xl');
    const selector=page.getByRole('combobox',{name:'World Selector'});
    await selector.selectOption('urbanTraffic');
    await page.waitForFunction(()=>document.querySelector('select[aria-label="World Selector"]')?.value === 'urbanTraffic');
    console.log('Selected Urban traffic corridor');
    const canvas = page.locator('canvas[data-software-gl]').first();
    await canvas.waitFor();
    console.log('WebGL visible, software renderer:', await canvas.getAttribute('data-software-gl'));
    if(process.env.URBAN_CAPTURE) await page.screenshot({path: process.env.URBAN_CAPTURE});
    await button('Rec').click();
    await button(/^Stop \(([3-9]|[1-9]\d+)\)$/).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'), button(/Save Full 4D Sequence/).click()
    ]);
    if(process.env.URBAN_ARCHIVE) await download.saveAs(process.env.URBAN_ARCHIVE);
    const {metadata, frames, schemaVersion} = JSON.parse(await readFile(await download.path(),'utf8'));
    assert.equal(schemaVersion,2);
    assert.equal(metadata.recordingConfig.scenePreset,'urbanTraffic');
    assert.equal(frames.length,metadata.frameCount);
    assert.ok(frames.length >= 3 && metadata.totalPoints > 0);
    assert.match(metadata.dataHash,/^sha256-frames-v1:[a-f0-9]{64}$/);
    const cars = new Set(), people = new Set();
    for (const [i,f] of frames.entries()) {
      assert.ok(i===0 || f.timestamp>frames[i-1].timestamp);
      assert.ok(f.points.length && f.imuSamples.length && f.referencePose);
      assert.equal(f.points.length, f.truthLabels.length);
      assert.equal(f.gtQuality,'exact_gt');
      for (const t of f.truthLabels) {
        if (!t.isDynamic || t.isOutlier) continue;
        if (/^ut_car_/.test(t.objectId)) cars.add(t.objectId);
        if (/^ut_ped_/.test(t.objectId)) people.add(t.objectId);
      }
    }
    assert.ok(cars.size + people.size > 0,'No urban dynamic labels in the downloaded recording');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({frames:frames.length,points:metadata.totalPoints,cars:[...cars],people:[...people],hash:metadata.dataHash}));
  } catch(err) {
    console.error((await page.locator('body').innerText()).slice(0,1400)); throw err;
  } finally { await browser.close(); }
}
main().catch(err=>{ console.error(err); process.exitCode=1; });
