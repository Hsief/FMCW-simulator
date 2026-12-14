// Run on a production preview with Playwright installed separately.
// FMCW_PREVIEW_URL and CHROME_PATH follow scripts/validate_browser.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

async function main() {
  const url = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/FMCW-simulator/';
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--disable-webgl'] });
  const page = await browser.newPage({ viewport: { width: 1536, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(20000);
  const errors = [], served = new Set(), held = new Map();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('response', res => {
    const name = new URL(res.url()).pathname.split('/').at(-1);
    if (name.endsWith('.glb') && res.ok()) served.add(name);
    if (res.status() >= 400) errors.push(res.url());
  });
  // With the simulation paused, compare identical camera poses before and
  // after each model arrives. Network success alone cannot prove visibility.
  await page.route('**/assets/carriers/*.glb', async route => {
    const name = route.request().url().split('/').at(-1);
    await new Promise(resolve => held.set(name, resolve));
    await route.continue();
  });
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  const world = page.getByLabel('World Selector');
  const carrier = page.getByLabel('载体模型', { exact: true });
  const view = page.locator('canvas[data-software-gl]');
  async function snapshot() {
    return view.evaluate(async canvas => {
      // CPU perspective refresh is throttled to 10 Hz.
      await new Promise(resolve => setTimeout(resolve, 220));
      const thumb = document.createElement('canvas');
      thumb.width = 192;
      thumb.height = 112;
      const ctx = thumb.getContext('2d');
      ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
      const pixels = ctx.getImageData(0, 0, thumb.width, thumb.height);
      return Array.from(new Uint32Array(pixels.data.buffer));
    });
  }
  const check = async () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.getByRole('alert').allTextContents(), []);
  };

  try {
    await page.goto(url + '?scene=garage_p02&carrier=mobile_robot', { waitUntil: 'domcontentloaded' });
    await button('暂停').click();
    await view.waitFor();
    assert.equal(await world.inputValue(), 'garage_p02');
    assert.equal(await carrier.inputValue(), 'mobile_robot');
    for (const [type, model, height] of [
      ['mobile_robot', 'rover', .95], ['vehicle', 'wagon', 1.8], ['uav', 'hex', 1.58],
      ['handheld', 'scanner', 1.45], ['quadruped', 'quadruped', .8], ['backpack', 'pack', 1.72],
    ]) {
      if (type !== 'mobile_robot') await carrier.selectOption(type);
      await button('运行').waitFor();
      const before = await snapshot();
      const file = model + '.glb';
      assert.ok(held.has(file), 'Expected a request for ' + file);
      const response = page.waitForResponse(r => r.url().endsWith('/' + file));
      held.get(file)();
      await (await response).finished();
      const after = await snapshot();
      await check();
      assert.equal(await carrier.inputValue(), type);
      assert.ok(await button('运行').isVisible(), 'Switching carrier resumed a paused run');
      const z = await page.getByText(/^Z -?[\d.]+m$/).innerText();
      assert.ok(Math.abs(parseFloat(z.slice(2)) - height) < .1, type + ' ' + z);
      const changed = after.filter((pixel, index) => pixel !== before[index]).length;
      assert.ok(changed > 30, file + ' had no visible effect on the paused camera');
      console.log(type, z, changed, 'changed pixels');
    }
    await button('运行').click();
    await button('暂停').waitFor();
    await carrier.selectOption('mobile_robot');
    assert.ok(await button('暂停').isVisible(), 'Switching carrier paused a running simulation');
    await button('分享').click();
    const [download] = await Promise.all([page.waitForEvent('download'), button('导出工程 JSON').click()]);
    const project = await readFile(await download.path());
    const saved = JSON.parse(project);
    assert.equal(saved.scenePreset, 'garage_p02');
    assert.equal(saved.egoConfig.carrierType, 'mobile_robot');
    assert.equal(saved.customSceneObjects.length, 0, 'Built-in mesh duplicated inside the project');
    await button('分享').click();
    for (const id of ['warehouse_w01', 'freight_c03']) {
      await world.selectOption(id);
      await button('暂停').waitFor();
      await view.waitFor();
      assert.equal(await world.inputValue(), id);
      assert.equal(await carrier.inputValue(), 'mobile_robot');
      assert.ok(new Set(await snapshot()).size > 250, id + ' rendered an empty canvas');
      await check();
    }
    for (const name of ['P02_Garage.glb', 'W01_Logistics.glb', 'C03_Freight.glb']) assert.ok(served.has(name), name);
    await carrier.selectOption('handheld');
    await button('分享').click();
    await page.locator('input[accept*="fmcwproj"]').setInputFiles({
      name: 'restored.fmcwproj.json', mimeType: 'application/json', buffer: project,
    });
    await page.waitForFunction(() => document.querySelector('select[aria-label="World Selector"]')?.value === 'garage_p02');
    assert.equal(await carrier.inputValue(), 'mobile_robot');
    await button('科研').click();
    await carrier.selectOption('backpack');
    assert.equal(await carrier.inputValue(), 'backpack');
    await button('载体与轨迹').click();
    await button('四足机器人').click();
    await button('录制序列').click();
    await button(/停止录制 · [3-9]\d*|停止录制 · [1-9]\d+/).click();
    await button('录制序列').waitFor();
    await button('数据集').click();
    await page.getByText(/已完整保存 \d+ 帧/).waitFor();
    const [sequence] = await Promise.all([page.waitForEvent('download'), button(/下载完整序列/).click()]);
    const archive = JSON.parse(await readFile(await sequence.path(), 'utf8'));
    assert.equal(archive.metadata.recordingConfig.scenePreset, 'garage_p02');
    assert.equal(archive.metadata.recordingConfig.egoConfig.carrierType, 'quadruped');
    assert.ok(archive.frames.length >= 3);
    for (const frame of archive.frames) {
      assert.ok(frame.points.length && frame.imuSamples.length);
      assert.equal(frame.truthLabels.length, frame.points.length);
      assert.ok(frame.truthLabels.every(p => p.objectId === 'garage_p02_web_v1'));
      assert.ok(Math.abs(frame.referencePose.position.z - .8) < 1e-8);
    }
    await check();
    console.log('PASS: 6 visible carriers, 3 modeled sites, pause/run, project restore and research recording.',
      archive.frames.length, 'frames,', archive.metadata.totalPoints, 'points.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText().catch(() => '')).slice(0, 1400));
    throw error;
  } finally {
    for (const resume of held.values()) resume();
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
