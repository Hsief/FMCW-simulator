// Full browser path: save → reload → open → record → inspect independent archive.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1600,height:960},acceptDownloads:true});
  page.setDefaultTimeout(60000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  const button = name => page.getByRole('button',{name,exact:typeof name==='string'});
  const input = name => page.getByLabel(name,{exact:true});
  const base = process.env.FMCW_PREVIEW_URL || 'http://127.0.0.1:4173/FMCW-simulator/';
  const dialog = page.getByRole('dialog',{name:'My scenes'});
  try {
    await page.goto(base+'?lang=en&scene=large_city');
    await button('My scenes').click();
    await input('Scene name').fill('Crossing 01');
    await button('+ Vehicle').click();
    await input('Actor name').fill('Car A');
    await input('X (m) 1').fill('9');
    await input('X (m) 2').fill('15');
    await input('t (s) 2').fill('0');
    assert.ok(await button('Save & apply').isDisabled());
    await input('t (s) 2').fill('3');
    await button('+ Keyframe').click();
    await button('+ Pedestrian').click();
    await input('Actor name').fill('Walker B');
    const [download] = await Promise.all([page.waitForEvent('download'),button('Export project').click()]);
    const file = await download.path();
    const project=JSON.parse(await readFile(file,'utf8'));
    const actors=project.customSceneObjects.filter(o=>o.motionPattern==='timed_track');
    assert.equal(actors.length,2);
    assert.equal(actors[0].timedTrack.length,3);
    assert.equal(actors[0].timedTrack[1].x,15);
    await button('Save & apply').click();
    await dialog.waitFor({state:'hidden'});
    await page.reload();
    await button('My scenes').click();
    await button('Open').click();
    await dialog.waitFor({state:'hidden'});
    await button('My scenes').click();
    assert.equal(await input('Scene name').inputValue(),'Crossing 01');
    assert.equal(await input('Actor name').inputValue(),'Car A');
    assert.equal(await input('t (s) 2').inputValue(),'3');
    assert.equal(await input('X (m) 2').inputValue(),'15');
    await button('Walker B').waitFor();
    if(process.env.SCENE_CAPTURE) await page.screenshot({path:process.env.SCENE_CAPTURE});
    await dialog.getByRole('button',{name:'Close'}).click();
    await button('Rec').click();
    await button(/^Stop \(([3-9]|[1-9]\d+)\)$/).click();
    const [record] = await Promise.all([page.waitForEvent('download'),button(/Save Full 4D Sequence/).click()]);
    const {metadata,frames}=JSON.parse(await readFile(await record.path(),'utf8'));
    assert.ok(frames.length>=3);
    assert.equal(metadata.recordingConfig.scenePreset,'large_city');
    assert.deepEqual(metadata.recordingConfig.timedActors,actors.map(({id,name,kind,timedTrack})=>({id,name,kind,timedTrack})));
    let hits=0;
    for(const frame of frames) {
      const states=frame.groundTruthState.dynamicObjectsSnapshot;
      const car=states.find(o=>o.id===actors[0].id);
      assert.ok(states.some(o=>o.id===actors[1].id));
      assert.ok(Math.abs(car.pose.position.x-(9+2*Math.min(frame.timestamp,3)))<1e-6);
      hits+=frame.truthLabels.filter(t=>t.objectId===car.id && !t.isOutlier && t.isDynamic).length;
    }
    assert.ok(hits>0,'Expected returns from the custom vehicle');
    await page.reload();
    await button('My scenes').click();
    await input('Project file').setInputFiles({name:'test.fmcwproj.json',mimeType:'application/json',buffer:await readFile(file)});
    await button('Walker B').waitFor();
    await input('Scene name').fill('Crossing 02');
    await button('Save & apply').click();
    await dialog.waitFor({state:'hidden'});
    await button('My scenes').click();
    await dialog.getByText('Crossing 02',{exact:true}).waitFor();
    await dialog.getByText('Crossing 01',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Custom scene round trip',JSON.stringify({frames:frames.length,points:metadata.totalPoints,hits,actors:actors.map(o=>o.id),hash:metadata.dataHash}));
  } catch(error) {
    console.error((await page.locator('body').innerText()).slice(-1200));
    throw error;
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
