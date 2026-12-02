/* Real SW upgrade across skipped releases, with an abandoned waiting cache. */
const {createServer}=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const web=path.resolve(__dirname,'../web'),base='/pages/app_train_JF/';
let stage=1,history,latest;
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
function info(){return stage===1?history.releases.find(r=>r.version==='2026-12-01.1'):stage===2?latest:{version:latest.version+'-test',changes:['Jedna nowa poprawka testowa.']};}
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');if(!url.pathname.startsWith(base))throw Error();const name=url.pathname.slice(base.length)||'index.html';if(name.includes('..')||name.includes('\\'))throw Error();
    let body=await fs.readFile(path.join(web,name));
    if(name==='release.json')body=Buffer.from(JSON.stringify(info()));
    if(name==='release-history.json')body=Buffer.from(JSON.stringify(stage===3?{releases:[...history.releases,info()]}:history));
    if(name==='service-worker.js')body=Buffer.from(body.toString().replace(/const RELEASE = '[^']*';/,`const RELEASE = 'difference-test-${stage}';`).replace(/^const RELEASE_INFO = .*;$/m,`const RELEASE_INFO = ${JSON.stringify(info())};`));
    res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
  }catch{res.writeHead(404);res.end();}
});
(async()=>{
  history=JSON.parse(await fs.readFile(path.join(web,'release-history.json')));latest=JSON.parse(await fs.readFile(path.join(web,'release.json')));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}${base}`;
  const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await page.locator('dialog[open]').waitFor();await page.locator('#release-hide').check();await page.locator('#release-close').click();await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
    const before=await page.evaluate(async()=>await(await import('./storage.mjs')).readState());
    await page.evaluate(async()=>{const cache=await caches.open('sila-local-shell-abandoned');await cache.put('./release.json',new Response(JSON.stringify({version:'2026-12-01.6'})));location.hash='/settings';});await page.locator('[data-action=update]').waitFor();
    stage=2;await page.locator('[data-action=update]').click();await page.locator('dialog[open]').waitFor();
    let dialog=page.locator('dialog[open]');assert((await dialog.innerText()).includes(`2026-12-01.1 do ${latest.version}`));const available=await dialog.locator('li').allTextContents();
    assert(available.includes(latest.changes[0]));
    assert(available.some(t=>t.includes('Mapa zaangażowania')));assert(available.some(t=>t.includes('domyślną nazwę')));assert(available.some(t=>t.includes('Aktywny trening')));assert(available.some(t=>t.includes('Rozwijany plan')));assert(!available.some(t=>t.startsWith('Kalendarz miesięczny')));assert(!available.some(t=>t.startsWith('Treningi AI:')));
    await page.locator('#release-settings').click();await page.locator('[data-action=apply-update]:visible').waitFor();await Promise.all([page.waitForEvent('load'),page.locator('[data-action=apply-update]').click()]);await page.locator('dialog[open]').waitFor();dialog=page.locator('dialog[open]');assert.deepEqual(await dialog.locator('li').allTextContents(),available);assert((await dialog.innerText()).includes(`2026-12-01.1 do ${latest.version}`));
    assert.deepEqual(await page.evaluate(async()=>await(await import('./storage.mjs')).readState()),before);await page.locator('#release-hide').check();await page.locator('#release-close').click();
    await context.setOffline(true);await page.reload();await page.getByRole('heading',{name:'Ustawienia',exact:true}).waitFor();assert.deepEqual(await page.evaluate(async()=>await(await import('./storage.mjs')).readState()),before);
    await context.setOffline(false);stage=3;await page.locator('[data-action=update]').click();await page.locator('dialog[open]').waitFor();dialog=page.locator('dialog[open]');assert((await dialog.innerText()).includes(`${latest.version} do ${info().version}`));assert.deepEqual(await dialog.locator('li').allTextContents(),['Jedna nowa poprawka testowa.']);assert.deepEqual(errors,[]);
    await context.close();console.log('PASS release difference: skipped updates, actual active worker amid orphan caches, identical before/after notes, preserved IndexedDB offline, next update contains only its new change');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
