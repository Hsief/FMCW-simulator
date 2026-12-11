// Run against a production preview. Install Playwright separately (see docs/research-workflow.md).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

async function main() {
  const url = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/FMCW-simulator/';
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--disable-webgl'] });
  const page = await browser.newPage({ viewport: { width: 1536, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(45000);
  const errors = [];
  const served = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', res => {
    const path = new URL(res.url()).pathname;
    if (path.includes('/assets/bistro/') && res.ok()) served.add(path.split('/').at(-1));
    if (res.status() >= 400 && res.url().startsWith(url)) errors.push(res.url());
  });
  const button = (name) => page.getByRole('button', {name, exact: typeof name === 'string'});
  const research = url + '?mode=research';
  try {
    await page.goto(url, {waitUntil: 'domcontentloaded'});
    await button('科研').waitFor();
    await page.locator('canvas[aria-label*="街景"]').waitFor();
    assert.ok(served.has('bistro.gltf') && served.size >= 7, 'Incomplete street asset');
    await button('科研').click();
    await button('录制序列').click();
    await button(/停止录制 · [3-9]\d*|停止录制 · [1-9]\d+/).click();
    await button('录制序列').waitFor();
    await button('数据集').click();
    await page.getByText(/已完整保存 \d+ 帧/).waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), button(/下载完整序列/).click()]);
    const path = await download.path();
    const archive = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(archive.schemaVersion, 2);
    assert.equal(archive.frames.length, archive.metadata.frameCount);
    assert.ok(archive.frames.length >= 3 && archive.metadata.totalPoints > 0);
    assert.match(archive.metadata.dataHash, /^sha256-frames-v1:[a-f0-9]{64}$/);
    assert.ok(archive.frames.every(f => f.points.length && f.imuSamples.length && f.referencePose && f.estimatedPose
      && f.truthLabels.length === f.points.length && typeof f.points[0].timestampNs === 'string'));
    await page.goto(research, { waitUntil: 'domcontentloaded' });
    await button('数据集').click();
    await button('打开 / 恢复').click();
    await page.getByText(/已恢复 \d+ 帧/).waitFor();
    await page.getByText(archive.metadata.dataHash, {exact:false}).first().waitFor();
    await page.locator('input[type=file]').first().setInputFiles({name: 'roundtrip.fmcw4d.json', mimeType:'application/json', buffer: await readFile(path)});
    await page.getByText(/已校验完整序列/).waitFor();
    await button(/观测序列回放/).click();
    await button('运行仿真').click();
    await button('运行仿真').waitFor();
    const last = archive.frames.length - 1;
    await page.getByText(`F ${last}/${last}`, {exact: true}).waitFor();
    await button('数据集').click();
    await page.locator('input[type=file]').first().setInputFiles({name: 'no-reference.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y,z,intensity,doppler,timestamp\n1,2,3,0.5,-1,0.1\n')});
    await page.getByText(/成功解析 no-reference/).waitFor();
    await button(/观测序列回放/).click();
    await page.getByText(/无真值轨迹/).first().waitFor();
    await button('桥接导出').click();
    assert.ok(await button('无完整参考轨迹').isDisabled());
    assert.deepEqual(errors, []);
    console.log('PASS: street, recording, download, refresh, restore, import, replay and no-GT export guard.',
      archive.frames.length, 'frames,', archive.metadata.totalPoints, 'points.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText().catch(() => '')).slice(0, 1700));
    throw error;
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
