/* Node 22+, Playwright. Tests real layout/scrolling, including reduced motion. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'../web');
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
const state=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
async function waitState(page,predicate){for(let i=0;i<200;i++){if(predicate(await state(page)))return;await page.waitForTimeout(25);}throw Error('Timed out waiting for committed workout state');}
async function reset(page){await page.evaluate(()=>window.workoutScrollCalls=[]);}
async function aligned(page,behavior){
  await page.waitForFunction(()=>window.workoutScrollCalls.length>0);
  await page.waitForFunction(()=>{const h=document.querySelector('main .heading h1');return h&&Math.abs(h.getBoundingClientRect().top-parseFloat(h.style.scrollMarginTop))<2;});
  const calls=await page.evaluate(()=>window.workoutScrollCalls);assert.equal(calls.length,1);assert.equal(calls[0].options.behavior,behavior);assert.equal(calls[0].options.block,'start');
  assert(await page.evaluate(()=>!document.activeElement?.matches('input,textarea,select')),'Navigation focused a form control');
  assert(await page.evaluate(()=>{const h=document.querySelector('main .heading h1'),a=document.querySelector('aside');return getComputedStyle(a).position!=='sticky'||h.getBoundingClientRect().top>=a.getBoundingClientRect().bottom+10;}),'Sticky navigation covers heading');
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}/`;
  let browser;try{
    browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:844,height:390}])for(const reducedMotion of ['no-preference','reduce']){
      const context=await browser.newContext({viewport,reducedMotion}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{window.workoutScrollCalls=[];const original=Element.prototype.scrollIntoView;Element.prototype.scrollIntoView=function(options){window.workoutScrollCalls.push({text:this.textContent,options});return original.call(this,options);};});
      await page.goto(origin);await page.locator('dialog[open]').waitFor();await page.locator('#release-hide').check();await page.locator('#release-close').click();await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      await page.locator('nav a[href="#/plans"]').click();await page.locator('main .list a').first().click();await page.locator('[data-form=start-workout] button').click();await page.locator('#set-form').waitFor();
      await page.locator('#weight').fill('61.5');await page.locator('#reps').fill('9');await page.locator('#set-form button[type=submit]').click();await waitState(page,s=>s.workouts[0].exercises[0].sets.length===1);
      const original=(await state(page)).workouts[0];await page.locator('#weight').fill('63');await page.locator('#reps').fill('7');await page.locator('#set-form [name=note]').fill('Przed zmianą ćwiczenia');
      const behavior=reducedMotion==='reduce'?'instant':'smooth';
      await reset(page);await page.locator('[data-action=next]').click();await aligned(page,behavior);assert.equal((await state(page)).workouts[0].current_position,1);
      await page.locator('#weight').fill('17');await page.locator('#reps').fill('11');await reset(page);await page.locator('[data-action=previous]').click();await aligned(page,behavior);assert.equal(await page.locator('#weight').inputValue(),'63');assert.equal(await page.locator('#reps').inputValue(),'7');assert.equal(await page.locator('#set-form [name=note]').inputValue(),'Przed zmianą ćwiczenia');
      let w=(await state(page)).workouts[0];assert.equal(w.started_at,original.started_at);assert.equal(w.rest_until,original.rest_until);assert.equal(w.exercises[0].sets.length,1);
      await page.locator('#workout-overview summary').click();await reset(page);await page.locator('[data-action=workout-jump]').nth(2).click();await aligned(page,behavior);assert.equal((await state(page)).workouts[0].current_position,2);
      await reset(page);await page.locator('[data-action=workout-jump]').nth(2).click();await page.waitForTimeout(100);assert.equal((await page.evaluate(()=>window.workoutScrollCalls)).length,0,'Current exercise should not scroll twice');
      await page.locator('#seconds').fill('47');await page.locator('#weight').fill('0');await reset(page);
      // Avoid Playwright's own click scrolling: only the app's save is exercised.
      await page.waitForTimeout(550);await page.evaluate(()=>document.querySelector('#set-form').requestSubmit());await waitState(page,s=>s.workouts[0].exercises[2].sets.length===1);await page.waitForTimeout(100);assert.equal((await page.evaluate(()=>window.workoutScrollCalls)).length,0,'Saving a set triggered app scrolling');
      await context.setOffline(true);await reset(page);await page.locator('[data-action=previous]').click();await aligned(page,behavior);assert.equal(await page.locator('#weight').inputValue(),'17');assert.equal(await page.locator('#reps').inputValue(),'11');
      await fs.mkdir('artifacts/workout-scroll',{recursive:true});await page.screenshot({path:`artifacts/workout-scroll/${viewport.width}x${viewport.height}-${reducedMotion}.png`});
      w=(await state(page)).workouts[0];assert.equal(w.started_at,original.started_at);assert.equal(w.status,'active');assert.equal(w.exercises[0].sets.length,1,'Original saved set was lost');assert.equal(w.exercises[2].sets.length,1,'Timed saved set was lost');assert.deepEqual(errors,[]);
      await context.close();console.log(`PASS workout scroll ${viewport.width}x${viewport.height} ${reducedMotion}: next/previous/list, heading offset, drafts/timers, no input focus, no save scrolling, offline`);
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
