/* Run with Node 22+, Playwright available. Starts its own local static server. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'../web');
const readState=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}/`;
  let browser;try{
    browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:844,height:390}]){
      const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
      await page.goto(origin);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      await page.locator('dialog[open]').waitFor();await page.locator('#release-hide').check();await page.locator('#release-close').click();
      await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      // Simulate an existing pre-calendar installation; initialize must migrate in place.
      await page.evaluate(async()=>{await(await import('./storage.mjs')).mutate(s=>{delete s.calendar;});});
      await page.reload();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();assert.deepEqual((await readState(page)).calendar,[]);assert.equal((await readState(page)).profiles.length,1);
      await page.locator('nav a[href="#/calendar"]').click();await page.getByRole('heading',{name:'Kalendarz',exact:true}).waitFor();
      assert(await page.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return new Set(ids).size===ids.length;}),'Duplicate control ids');
      const add=page.locator('[data-form=calendar-add]');await add.locator('[name=plan_id]').selectOption({index:1});await add.locator('[name=time]').fill('08:00');await add.locator('button[type=submit]').click();await page.locator('.calendar-detail').waitFor();
      assert.equal((await readState(page)).calendar.length,1);
      const edit=page.locator('[data-form=calendar-edit]');await edit.locator('[name=note]').fill('Notatka testowa');await edit.locator('button[type=submit]').click();await page.getByText('Notatka testowa',{exact:true}).first().waitFor();
      const copy=page.locator('[data-form=calendar-copy]');await copy.locator('button').click();await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).calendar.length===2);
      const phase=page.locator('[data-form=calendar-phase]');for(const day of [1,3,5])await phase.locator(`[name=day${day}]`).selectOption({index:1});await phase.locator('button[type=submit]').click();await page.getByRole('heading',{name:'Podgląd · 12 treningów'}).waitFor();assert.equal((await readState(page)).calendar.length,2);
      await page.locator('[data-action=calendar-save-phase]').click();await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).calendar.length===14);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');
      await fs.mkdir(path.resolve('artifacts/calendar'),{recursive:true});await page.screenshot({path:`artifacts/calendar/${viewport.width}x${viewport.height}.png`,fullPage:true});
      await context.setOffline(true);await page.reload();await page.getByRole('heading',{name:'Kalendarz',exact:true}).waitFor();
      await page.locator('[data-action=calendar-start]').first().click();await page.locator('#set-form').waitFor();assert.equal((await readState(page)).workouts.length,1);
      await page.locator('#weight').fill('40');await page.locator('#reps').fill('8');await page.locator('#set-form button[type=submit]').click();await page.waitForFunction(async()=> (await(await import('./storage.mjs')).readState()).workouts[0].exercises[0].sets.length===1);
      await page.locator('[data-action=finish]').click();await page.locator('#set-form').waitFor({state:'detached'});
      await page.locator('nav a[href="#/calendar"]').click();await page.getByRole('heading',{name:'Kalendarz',exact:true}).waitFor();assert.match(await page.locator('.calendar-detail').first().innerText(),/Częściowo wykonany/);
      await page.reload();await page.locator('.calendar-detail').first().waitFor();assert.match(await page.locator('.calendar-detail').first().innerText(),/Częściowo wykonany/);
      await page.getByRole('link',{name:'Tydzień',exact:true}).click();assert.equal(await page.locator('.calendar-day').count(),7);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(errors,[]);await context.close();console.log(`PASS calendar ${viewport.width}x${viewport.height}: planning, copy, phase preview, offline start/finish/reload`);
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
