/* Node 22+, Playwright. Isolated data, local static server, no external APIs. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'../web');
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
const state=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
async function waitState(page,predicate){for(let i=0;i<200;i++){if(predicate(await state(page)))return;await page.waitForTimeout(25);}throw Error('Timed out waiting for committed state');}
async function route(page,path){await page.evaluate(p=>location.hash='/'+p,path);await page.locator('main h1').waitFor();}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}/`;
  let browser;try{
    browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:844,height:390}]){
      const context=await browser.newContext({viewport,reducedMotion:'reduce'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin);await page.locator('dialog[open]').waitFor();await page.locator('#release-hide').check();await page.locator('#release-close').click();await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      await route(page,'plan/new');const planForm=page.locator('[data-form=plan-create]');assert.equal(await planForm.locator('[name=name]').inputValue(),'AA — mój trening');
      const phases=(await state(page)).phases,phaseId=code=>phases.find(p=>p.code===code).id;
      await planForm.locator('[name=phase_id]').selectOption(phaseId('SM'));assert.equal(await planForm.locator('[name=name]').inputValue(),'SM — mój trening');
      await planForm.locator('[name=phase_id]').selectOption(phaseId('US'));assert.equal(await planForm.locator('[name=name]').inputValue(),'US — mój trening');
      await planForm.locator('[name=name]').fill('Mój własny trening');await planForm.locator('[name=phase_id]').selectOption(phaseId('AA'));assert.equal(await planForm.locator('[name=name]').inputValue(),'Mój własny trening');
      await route(page,'exercise/demo-ex-1');await page.locator('.muscle-editor summary').click();const editor=page.locator('[data-form=muscle-assignments]');assert.equal(await editor.locator('select[name^=muscle-]').count(),20);
      await editor.locator('[name=muscle-weight-quads]').fill('1.2');await editor.locator('button[type=submit]').click();await waitState(page,s=>s.exercises.find(e=>e.id==='demo-ex-1').muscles.some(m=>m.group==='quads'&&m.weight===1.2));
      await route(page,'settings');await page.getByText('Mapa mięśni — współczynniki i progi',{exact:true}).click();const config=page.locator('[data-form=muscle-config]');await config.locator('[name=medium]').fill('2');await config.locator('[name=high]').fill('4');await config.locator('button[type=submit]').click();await waitState(page,s=>s.muscle_config?.high===4);
      await route(page,'plans');await page.locator('main .list a').first().click();await page.locator('[data-form=start-workout] button').click();await page.locator('#set-form').waitFor();
      assert(await page.locator('nav a[href="#/history"]').evaluate(e=>e.classList.contains('has-active-workout')));assert(await page.locator('.active-workout-label').isVisible());
      assert.equal(await page.locator('.set-exercise-name').innerText(),await page.locator('main h1').innerText());assert(await page.evaluate(()=>{const a=getComputedStyle(document.querySelector('#set-form h2')),b=getComputedStyle(document.querySelector('.set-exercise-name'));return a.fontSize===b.fontSize&&a.fontWeight===b.fontWeight&&a.fontFamily===b.fontFamily;}));
      await page.locator('#weight').fill('70');await page.locator('#reps').fill('8');await page.locator('#set-form button[type=submit]').click();await waitState(page,s=>s.workouts[0].exercises[0].sets.length===1);
      await page.locator('#workout-overview summary').click();await page.locator('[data-action=workout-jump]').nth(2).click();await page.locator('#seconds').fill('30');await page.locator('#weight').fill('0');await page.waitForTimeout(550);await page.locator('#set-form button[type=submit]').click();await waitState(page,s=>s.workouts[0].exercises[2].sets.length===1);
      page.once('dialog',d=>d.accept());await page.locator('[data-action=finish]').click();await page.locator('.muscle-map').waitFor();assert.equal(await page.locator('.active-workout-label').isVisible(),false);assert.equal(await page.locator('nav a[href="#/history"]').evaluate(e=>e.classList.contains('has-active-workout')),false);
      assert.equal(await page.locator('.muscle-figure').count(),2);assert.equal(await page.locator('.muscle-group-buttons button').count(),19);const saved=(await state(page)).workouts[0],result=saved.muscle_result;assert.equal(result.groups.quads.points,1.2);assert(result.groups.abs.points>0);assert.equal(result.config.high,4);
      await page.locator('.muscle-group-buttons [data-muscle=quads]').click();await page.locator('#muscle-detail h3').waitFor();assert.match(await page.locator('#muscle-detail').innerText(),/1,2 pkt/);
      const region=page.locator('.muscle-region[data-muscle=calves]').first();await region.focus();await page.keyboard.press('Enter');assert.match(await page.locator('#muscle-detail h3').innerText(),/Łydki/);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await fs.mkdir('artifacts/muscles',{recursive:true});await page.locator('.muscle-map').screenshot({path:`artifacts/muscles/map-${viewport.width}x${viewport.height}.png`});
      await context.setOffline(true);await page.reload();await page.locator('.muscle-map').waitFor();assert.deepEqual((await state(page)).workouts[0].muscle_result,result);
      await route(page,'exercise/demo-ex-1');await page.locator('.muscle-editor summary').click();await page.locator('[name=muscle-weight-quads]').fill('0.2');await page.locator('[data-form=muscle-assignments] button').click();await waitState(page,s=>s.exercises.find(e=>e.id==='demo-ex-1').muscles.some(m=>m.group==='quads'&&m.weight===0.2));assert.deepEqual((await state(page)).workouts[0].muscle_result,result);
      await page.evaluate(async()=>{const S=await import('./storage.mjs');await S.mutate(s=>{delete s.workouts[0].muscle_result;for(const e of s.workouts[0].exercises)delete e.snapshot.muscles;});});await route(page,'workout/'+saved.id);await page.reload();await page.locator('[data-action=muscle-legacy]').waitFor();page.once('dialog',d=>d.accept());await page.locator('[data-action=muscle-legacy]').click();await page.locator('.muscle-map').waitFor();assert.equal((await state(page)).workouts[0].muscle_result.historical,true);
      const imported=await page.evaluate(async()=>{const S=await import('./storage.mjs'),B=await import('./backup.mjs');const before=await S.readState(),prepared=await B.parseBackup(JSON.stringify(B.makeBackup(before)));await S.mutate(s=>B.importBackup(s,prepared));const after=await S.readState();return {count:after.workouts.length,report:after.workouts.at(-1).muscle_result};});assert.equal(imported.count,2);assert.equal(imported.report.historical,true);assert.deepEqual(errors,[]);
      await context.close();console.log(`PASS muscles ${viewport.width}x${viewport.height}: assignments/config, same-font set label, weighted+timed map, keyboard SVG, offline, frozen history, legacy opt-in, JSON import`);
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
