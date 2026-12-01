/* Node 22+, Playwright. Isolated browser data; starts its own static server. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'../web');
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
const state=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
const form=page=>page.locator('#set-form');
async function fill(page,weight,reps,note){await page.locator('#weight').fill(weight);await page.locator('#reps').fill(reps);await form(page).locator('[name=note]').fill(note);}
async function assertValues(page,weight,reps,note){assert.equal(await page.locator('#weight').inputValue(),weight);assert.equal(await page.locator('#reps').inputValue(),reps);assert.equal(await form(page).locator('[name=note]').inputValue(),note);}
async function jump(page,index){const overview=page.locator('#workout-overview');if(!await overview.evaluate(e=>e.open))await overview.locator('summary').click();const target=page.locator('[data-action=workout-jump]').nth(index),id=await target.getAttribute('data-exercise');await target.click();await page.waitForFunction(id=>document.querySelector('#set-form [name=exercise_id]')?.value===id,id);}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}/`;
  let browser;try{
    browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:844,height:390}]){
      const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin);await page.locator('dialog[open]').waitFor();await page.locator('#release-hide').check();await page.locator('#release-close').click();await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      await page.locator('nav a[href="#/plans"]').click();await page.locator('main .list a').first().click();await page.locator('[data-form=start-workout] button').click();await form(page).waitFor();
      assert.equal(await page.locator('#workout-overview').evaluate(e=>e.open),false);const initial=(await state(page)).workouts[0];
      await fill(page,'61.5','9','Zapisana seria');await form(page).locator('button[type=submit]').click();await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).workouts[0].exercises[0].sets.length===1);
      const rest=(await state(page)).workouts[0].rest_until;
      await fill(page,'63','7','Niezapisany szkic A');
      for(let i=0;i<3;i++){await page.locator('#workout-overview summary').click();await page.locator('#workout-overview summary').click();}
      await assertValues(page,'63','7','Niezapisany szkic A');await jump(page,1);await fill(page,'17','11','Szkic B');await jump(page,0);await assertValues(page,'63','7','Niezapisany szkic A');
      let w=(await state(page)).workouts[0];assert.equal(w.started_at,initial.started_at);assert.equal(w.rest_until,rest);assert.equal(w.exercises[0].sets.length,1);
      await context.setOffline(true);await page.reload();await form(page).waitFor();await assertValues(page,'63','7','Niezapisany szkic A');
      await page.locator('[data-action=edit-set]').first().click();await fill(page,'66','6','Poprawka w szkicu');await jump(page,1);await assertValues(page,'17','11','Szkic B');await jump(page,0);await assertValues(page,'66','6','Poprawka w szkicu');assert.match(await form(page).locator('h2').innerText(),/Edytuj/);
      await page.reload();await form(page).waitFor();await assertValues(page,'66','6','Poprawka w szkicu');
      await page.locator('[data-action=cancel-edit]').click();await assertValues(page,'63','7','Niezapisany szkic A');assert.equal((await state(page)).workouts[0].exercises[0].sets[0].weight,'61.5');
      await page.locator('[data-action=edit-set]').first().click();await fill(page,'66','6','Poprawka w szkicu');await form(page).locator('button[type=submit]').click();await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).workouts[0].exercises[0].sets[0].weight==='66');
      await assertValues(page,'63','7','Niezapisany szkic A');assert.equal((await state(page)).workouts[0].exercises[0].sets.length,1);
      await page.waitForTimeout(550);await page.evaluate(()=>{const f=document.querySelector('#set-form');f.requestSubmit();f.requestSubmit();});await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).workouts[0].exercises[0].sets.length===2);await page.waitForTimeout(100);assert.equal((await state(page)).workouts[0].exercises[0].sets.length,2);
      await jump(page,1);await assertValues(page,'17','11','Szkic B');await page.locator('[data-action=previous]').click();await page.waitForFunction(id=>document.querySelector('#set-form [name=exercise_id]')?.value===id,initial.exercises[0].id);await jump(page,1);await assertValues(page,'17','11','Szkic B');await page.locator('[data-action=next]').click();await page.locator('#seconds').fill('47');await page.locator('#weight').fill('0');await page.reload();await form(page).waitFor();assert.equal(await page.locator('#seconds').inputValue(),'47');
      const other=await context.newPage();await other.goto(page.url());await form(other).waitFor();await other.evaluate(async()=>{const S=await import('./storage.mjs'),D=await import('./domain.mjs');await S.mutate(s=>{const w=s.workouts[0];D.saveSet(s,w.id,w.exercises[0].id,{weight:'67',reps:5});});});
      await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).workouts[0].exercises[0].sets.length===3);await page.getByText('Dane zostały odświeżone po zapisie w drugiej karcie.').waitFor();assert.equal(await page.locator('#seconds').inputValue(),'47');await other.close();
      await jump(page,0);assert(await page.locator('[data-action=workout-jump]').first().evaluate(e=>e.getAttribute('aria-current')==='step'));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await fs.mkdir('artifacts/workout-plan',{recursive:true});await page.screenshot({path:`artifacts/workout-plan/${viewport.width}x${viewport.height}.png`,fullPage:true});
      w=(await state(page)).workouts[0];assert.equal(w.started_at,initial.started_at);assert.equal(w.status,'active');assert.equal(w.exercises[0].sets.length,3);assert.equal(new Set(w.exercises[0].sets.map(s=>s.id)).size,3);assert.deepEqual(errors,[]);
      page.once('dialog',d=>d.dismiss());await page.locator('[data-action=finish]').click();assert.equal((await state(page)).workouts[0].status,'active');
      page.once('dialog',d=>d.accept());await page.locator('[data-action=finish]').click();await page.getByRole('heading',{name:'Trening zakończony',exact:true}).waitFor();assert(await page.evaluate(()=>!Object.keys(sessionStorage).some(k=>k.startsWith('sila-draft-v1:'))));
      await context.close();console.log(`PASS workout plan ${viewport.width}x${viewport.height}: toggle, direct/next navigation, draft/edit reload offline, idempotent save, second tab`);
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
