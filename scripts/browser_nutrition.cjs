const {createServer}=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const web=path.resolve(__dirname,'../web');
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
  try{
    const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(!/^[a-z0-9._-]+$/i.test(name))throw Error('Path');
    const data=await fs.readFile(path.join(web,name));
    res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(data);
  }catch{res.writeHead(404);res.end();}
});
const day='2026-12-02',next='2026-12-03';
const route=(name='journal')=>`nutrition/${day}/${name}`;
const form=(page,name)=>page.locator(`[data-form="nutrition-${name}"]`);
const field=(scope,key)=>scope.locator(`[name="${key}"]`);
const stored=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
const menu={format:'sila-na-trase-nutrition-ai-v1',name:'Plan testowy',days:1,daily_plans:[{day:1,meals:[
  {name:'Owsianka',meal_type:'breakfast',instructions:'Ugotuj w wodzie.',ingredients:[{name:'Płatki owsiane',amount:100,unit:'g'}]},
  {name:'Lunch',meal_type:'lunch',ingredients:[{name:'Nieznany produkt',amount:50,unit:'g'}]},
]}]};

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}/`;
  const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
  try{
    for(const mobile of [false,true]){
      const context=await browser.newContext({viewport:{width:mobile?390:1400,height:840},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
      const requests=[];
      await context.route('https://search.openfoodfacts.org/**',r=>{
        requests.push(r.request().url());return r.fulfill({json:{hits:[{code:'3017620422003',product_name_pl:'Produkt testowy',brands:'Producent'}]}});
      });
      await context.route('https://world.openfoodfacts.org/**',r=>{
        requests.push(r.request().url());return r.fulfill({json:{product:{code:'3017620422003',product_name_pl:'Produkt testowy',nutriments:{'energy-kcal_100g':50,proteins_100g:0}}}});
      });
      const page=await context.newPage(),errors=[];
      page.setDefaultTimeout(10000);page.on('pageerror',err=>errors.push(err.message));
      const close=page.locator('#release-close');await page.addLocatorHandler(close,()=>close.click());
      const open=async(name,heading)=>{await page.goto(origin+'#/'+name);await page.getByRole('heading',{name:heading,exact:true}).waitFor();};
      const submit=scope=>scope.locator('button:not([type]),button[type=submit]').last().click();
      const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
      await page.goto(origin);await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      await page.evaluate(async day=>{
        const [storage,domain]=await Promise.all([import('./storage.mjs'),import('./domain.mjs')]);
        await storage.mutate(state=>{
          const workout=domain.startWorkout(state,state.plans[0].id,day);
          domain.saveSet(state,workout.id,workout.exercises[0].id,{weight:60,reps:8});
          domain.finish(state,workout.id);
          delete state.nutrition;
        });
      },day);
      await page.reload();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();
      const original=await stored(page);
      assert.equal(original.workouts.length,1);assert.deepEqual(original.nutrition.entries,[]);

      await open(route('products'),'Produkty spożywcze');
      let pager=form(page,'product-page');
      await field(pager,'page').fill('3');await submit(pager);
      await page.getByText(/strona 3 z /).waitFor();
      await page.getByRole('link',{name:'Poprzednia strona',exact:true}).last().click();
      await page.getByText(/strona 2 z /).waitFor();
      await page.getByRole('link',{name:'Produkty na literę Ł',exact:true}).click();
      await page.getByText(/Litera Ł/).waitFor();
      const names=await page.getByRole('list',{name:'Wyniki produktów'}).locator('li strong').allTextContents();
      assert(names.length&&names.every(name=>name.startsWith('Ł')));
      assert(await fits());
      await page.getByRole('navigation',{name:'Alfabet produktów'}).getByRole('link',{name:'Wszystkie litery'}).click();
      await page.getByText(/strona 1 z /).waitFor();
      const filter=form(page,'search');
      await field(filter,'category').selectOption('Warzywa');await submit(filter);
      await page.getByText(/strona 1 z .* · Warzywa/).waitFor();
      await page.getByRole('link',{name:'Następna strona',exact:true}).first().click();
      await page.getByText(/strona 2 z .* · Warzywa/).waitFor();
      const categories=await page.getByRole('list',{name:'Wyniki produktów'}).locator('li small').allTextContents();
      assert(categories.length&&categories.every(label=>label.startsWith('Warzywa')));
      await field(filter,'category').selectOption('');
      let scope=form(page,'search');await field(scope,'query').fill('platki owsiane');await submit(scope);
      const oats=page.getByRole('listitem').filter({hasText:'Płatki owsiane, suche'});
      await oats.getByRole('link',{name:'Dodaj do dziennika'}).click();
      scope=form(page,'entry');await scope.getByRole('button',{name:'150 g',exact:true}).click();
      assert.match(await scope.locator('output').innerText(),/Kalorie:/);
      await submit(scope);
      await page.getByRole('heading',{name:'Podsumowanie dnia'}).waitFor();
      assert.equal((await stored(page)).nutrition.entries[0].amount,150);

      await open(route('products/new'),'Nowy produkt');
      scope=form(page,'product');await field(scope,'name').fill('Własny napój');await field(scope,'kcal').fill('30,5');
      await field(scope,'base_unit').selectOption('ml');await submit(scope);
      await page.getByText('Własny napój',{exact:true}).waitFor();
      const product=(await stored(page)).nutrition.products[0];
      await page.getByRole('link',{name:'Edytuj',exact:true}).click();
      scope=form(page,'product');await field(scope,'carbs_g').fill('7');await submit(scope);
      await page.getByText('Własny napój',{exact:true}).waitFor();
      assert.equal((await stored(page)).nutrition.products[0].values.carbs_g,7);

      await open(route('recipes/new'),'Nowy przepis');
      scope=form(page,'recipe');await field(scope,'name').fill('Moja owsianka');
      await scope.getByRole('button',{name:'Wybierz z produktów spożywczych'}).click();
      await scope.locator('[data-recipe-results]').first().getByRole('button').first().waitFor();
      await field(scope,'ingredient_0').fill('platki owsiane');
      await scope.locator('[data-recipe-results]').first().getByRole('button',{name:/Płatki owsiane, suche/}).click();
      await field(scope,'quantity_0').fill('100');await field(scope,'servings').fill('2');
      await scope.getByRole('button',{name:'Dodaj składnik',exact:true}).click();
      await field(scope,'ingredient_101').fill('bananas raw');
      await scope.locator('[data-recipe-results]').last().getByRole('button',{name:/Banan, surowy/}).click();
      await field(scope,'quantity_101').fill('40');
      await field(scope,'prepared_weight_g').fill('240');await submit(scope);
      await page.getByText('Moja owsianka',{exact:true}).click();
      await page.getByText('Składniki na jedną porcję',{exact:true}).waitFor();
      await page.getByText('Płatki owsiane, suche · 50 g',{exact:true}).waitFor();
      assert.deepEqual((await stored(page)).nutrition.recipes[0].ingredients.map(i=>i.source_id),['usda-173904','usda-173944']);
      await page.getByRole('link',{name:'Do dziennika',exact:true}).click();scope=form(page,'entry');
      await scope.getByRole('button',{name:'0,5 porcji',exact:true}).click();await submit(scope);
      await page.getByRole('heading',{name:'Podsumowanie dnia'}).waitFor();
      await page.evaluate(async()=>{
        const {mutate}=await import('./storage.mjs');
        await mutate(s=>{
          const entry=s.nutrition.entries.find(row=>row.kind==='recipe');
          delete entry.snapshot.ingredients_per_serving;
          entry.snapshot.instructions='Wymieszaj składniki.';
        });
      });
      await page.reload();
      await page.getByText('Przygotowanie',{exact:true}).click();
      await page.getByText('Ilości pochodzą z aktualnego przepisu.',{exact:true}).waitFor();
      await page.getByText('Płatki owsiane, suche · 50 g',{exact:true}).waitFor();
      scope=form(page,'copy').filter({hasText:'Kopiuj posiłek lub dzień'});
      await field(scope,'from').fill(day);await field(scope,'to').fill(next);await submit(scope);
      await page.waitForURL('**/#/nutrition/2026-12-03/journal');
      assert.equal((await stored(page)).nutrition.entries.filter(row=>row.date===next).length,2);
      assert(await fits());

      await open(route('goals'),`Cele żywieniowe · ${day}`);
      scope=form(page,'goal');await field(scope,'kcal').fill('2200');await field(scope,'protein_g_kg').fill('1,5');await submit(scope);
      await page.getByRole('heading',{name:'Historia celów'}).waitFor();
      assert.equal((await stored(page)).nutrition.goals[0].values.kcal,2200);
      await open(`calendar/${day}/month/food`,'Kalendarz');await page.getByRole('heading',{name:`Żywienie · ${day}`}).waitFor();
      assert.match(await page.locator(`[aria-label="${day}"] .nutrition-cell`).innerText(),/kcal/);
      scope=form(page,'day-type');await field(scope,'day_type').selectOption('strength');await submit(scope);
      assert.equal((await stored(page)).nutrition.days[0].day_type,'strength');
      await open(route('stats'),'Statystyki żywieniowe');
      const csv=page.waitForEvent('download');await submit(form(page,'csv'));assert.match((await csv).suggestedFilename(),/zywienie-.*\.csv/);
      assert(await fits());

      await open(route('products/online'),'Open Food Facts');
      scope=form(page,'online').first();await field(scope,'query').fill('Krem');await submit(scope);
      await page.getByRole('button',{name:'Pobierz pełne dane po kodzie'}).click();
      try{await page.waitForFunction(()=>document.querySelector('[data-form="nutrition-online-save"] input[name="kcal"]')?.value==='50');}
      catch(error){throw Error(`Open Food Facts review: ${await page.locator('#nutrition-online-results').innerText()} · Requests: ${requests.join(', ')}`,{cause:error});}
      await submit(form(page,'online-save'));await page.getByText('Produkt testowy',{exact:true}).waitFor();
      assert.equal(requests.length,2);
      await page.evaluate(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{throw new DOMException('Denied','NotAllowedError');},configurable:true}));
      await open(route('products/online'),'Open Food Facts');
      await page.getByRole('button',{name:'Skanuj kod kreskowy'}).click();
      await page.getByText(/Brak dostępu do aparatu/).waitFor();

      await context.setOffline(true);
      await page.reload();await page.getByRole('heading',{name:'Open Food Facts'}).waitFor();
      scope=form(page,'online').first();await field(scope,'query').fill('3017620422003');await submit(scope);
      await page.getByRole('heading',{name:'Produkty zapisane lokalnie'}).waitFor();assert.equal(requests.length,2);
      await open(route('products/new'),'Nowy produkt');
      scope=form(page,'product');await field(scope,'name').fill('Produkt utworzony offline');await field(scope,'kcal').fill('100');await submit(scope);
      await page.getByText('Produkt utworzony offline',{exact:true}).waitFor();
      await open(route('recipes/catalog'),'Gotowe dania');
      await page.getByText('Liczba dań: 48',{exact:true}).waitFor();
      await page.getByRole('link',{name:'Dania sportowe',exact:true}).click();
      await page.getByText('Liczba dań: 15',{exact:true}).waitFor();
      await page.getByText(/Dorsz z kaszą gryczaną i brokułem ·/).click();
      await page.getByRole('button',{name:'Dodaj do moich przepisów',exact:true}).click();
      const recipeEditor=form(page,'recipe');
      await field(recipeEditor,'quantity_0').fill('200');
      await submit(recipeEditor);
      await page.getByText('Dorsz z kaszą gryczaną i brokułem',{exact:true}).waitFor();
      const copied=(await stored(page)).nutrition.recipes.find(row=>row.name==='Dorsz z kaszą gryczaną i brokułem');
      assert.equal(copied.ingredients[0].source_id,'usda-171955');
      assert.equal(copied.ingredients[0].amount,200);
      await open(route('recipes/catalog/sportowe'),'Gotowe dania');
      const recipeSearch=form(page,'ready-search');
      await field(recipeSearch,'query').fill('dorsz brokulem');await submit(recipeSearch);
      await page.getByText('Liczba dań: 1',{exact:true}).waitFor();
      await page.getByRole('link',{name:'Wszystkie',exact:true}).click();
      await page.waitForURL('**/catalog/-/dorsz%20brokulem');
      assert.equal(await field(recipeSearch,'query').inputValue(),'dorsz brokulem');
      await page.getByText(/Dorsz z kaszą gryczaną i brokułem ·/).click();
      await page.getByRole('link',{name:'Do dziennika',exact:true}).click();
      const direct=form(page,'entry');
      await field(direct,'meal_type').selectOption('lunch');
      await field(direct,'amount').fill('1,5');await submit(direct);
      await page.getByRole('heading',{name:'Podsumowanie dnia'}).waitFor();
      const directState=await stored(page);
      const readyEntry=directState.nutrition.entries.find(row=>row.source_id?.startsWith('ready:'));
      assert.equal(readyEntry.amount,1.5);
      assert.equal(readyEntry.meal_type,'lunch');
      assert.equal(readyEntry.snapshot.ingredients_per_serving[0].amount,180);
      assert.equal(directState.nutrition.recipes.filter(row=>row.name===copied.name).length,1);
      await open(route('recipes/shopping'),'Lista zakupów');
      const shopping=form(page,'shopping');
      await shopping.locator('[name=ready][value="danie-01"]').check();
      await shopping.locator('[name=ready][value="danie-02"]').check();
      await field(shopping,'portions_ready_danie-02').fill('2');
      await submit(shopping);
      await page.getByText('Płatki owsiane, suche · 180 g',{exact:true}).waitFor();
      await open(route('ai'),'Importuj jadłospis JSON');
      scope=form(page,'ai-preview');await field(scope,'json').fill(JSON.stringify(menu));await submit(scope);
      await page.getByRole('heading',{name:'Plan testowy · podgląd'}).waitFor();
      assert.equal(await field(form(page,'ai-import'),'match_1_0_0').inputValue(),'usda-173904');
      const importing=form(page,'ai-import');
      await field(importing,'recipes').check();
      await field(importing,'manual_1_1_0').fill('Produkt, którego nie ma');await submit(importing);
      await page.getByText(/Brak produktu: Produkt, którego nie ma/).waitFor();
      assert.equal((await stored(page)).nutrition.menus.length,0);
      assert(!(await stored(page)).nutrition.entries.some(row=>row.status==='planned'));
      await field(importing,'manual_1_1_0').fill('');await submit(importing);
      await page.getByText(/Zapisano 2 zaplanowanych wpisów/).waitFor();
      await page.getByRole('link',{name:'Otwórz dziennik',exact:true}).click();
      await page.getByRole('heading',{name:'Podsumowanie dnia'}).waitFor();
      const priorKcal=(await stored(page)).nutrition.entries.filter(row=>row.date===day&&row.status==='consumed').reduce((n,r)=>n+r.values.kcal,0);
      await page.getByRole('button',{name:'Zatwierdź spożycie',exact:true}).click();
      await page.waitForFunction(()=>![...document.querySelectorAll('button')].some(b=>b.textContent==='Zatwierdź spożycie'));
      const actual=await stored(page);
      assert(actual.nutrition.entries.filter(row=>row.date===day&&row.status==='consumed').reduce((n,r)=>n+r.values.kcal,0)>priorKcal);
      assert(actual.nutrition.entries.some(row=>row.snapshot.needs_product&&row.status==='planned'));
      assert.deepEqual(actual.workouts,original.workouts);assert.deepEqual(actual.plans,original.plans);assert.deepEqual(errors,[]);
      assert.equal(actual.nutrition.products[0].id,product.id);
      await open(route('ai'),'Importuj jadłospis JSON');
      scope=form(page,'ai-preview');
      await field(scope,'file').setInputFiles({name:'menu.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(menu))});
      await field(scope,'date').fill(next);await submit(scope);
      await page.getByRole('heading',{name:'Plan testowy · podgląd'}).waitFor();
      await open('settings','Ustawienia');
      const backupReady=page.waitForEvent('download');await page.locator('[data-action=export-all]').click();
      const backup=await fs.readFile(await(await backupReady).path());
      await page.locator('#import-file').setInputFiles({name:'nutrition-backup.json',mimeType:'application/json',buffer:backup});
      await page.locator('[data-action=import-confirm]').click();
      await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();
      const restored=await stored(page);
      assert.equal(restored.profiles.length,2);
      assert.equal(restored.nutrition.entries.filter(r=>r.profile_id===restored.activeProfileId).length,actual.nutrition.entries.length);
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(`PASS ${mobile?'mobile viewport':'desktop'}: product, journal, recipe, copying, goal, calendar, statistics/CSV, OFF UI, camera permission error, offline restart, AI and unchanged training data`);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
