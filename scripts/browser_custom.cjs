/* Requires the static web/ server on LOCAL_APP_URL (default localhost:8080). */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const origin=process.env.LOCAL_APP_URL||'http://127.0.0.1:8080/';
const artifacts=process.env.ARTIFACT_DIR||path.join(os.tmpdir(),'sila-custom-browser');
const state=page=>page.evaluate(async()=>await(await import('./storage.mjs')).readState());
async function view(page,route){await page.goto(origin+'#/'+route);await page.locator('main h1').waitFor();}
async function noOverflow(page){assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Layout overflows screen');}
async function fillItem(page,values){for(const [key,value] of Object.entries(values)){const input=page.locator(`[data-form=custom-item] [name="${key}"]`);if(['exercise_id','basis'].includes(key))await input.selectOption(value);else await input.fill(String(value));}await noOverflow(page);await page.locator('[data-form=custom-item] button[type=submit]').click();await page.locator('[data-form=start-workout]').waitFor();}
async function saveSet(page){await page.locator('#set-form button[type=submit]').click();await page.waitForTimeout(550);}
(async()=>{
  await fs.mkdir(artifacts,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  try{
    for(const mobile of [false,true]){
      const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
      const page=await context.newPage(),errors=[],posts=[],external=[];let acceptDialogs=true;
      const releaseClose=page.locator('#release-close');
      await page.addLocatorHandler(releaseClose,()=>releaseClose.click());
      const video='https://www.youtube.com/watch?v=AbCdEfGhI12';
      page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()!=='GET')posts.push(r.url());if(new URL(r.url()).origin!==new URL(origin).origin)external.push(r.url());});page.on('dialog',d=>acceptDialogs?d.accept():d.dismiss());
      await view(page,'start');await page.locator('[data-action=demo]').click();await page.getByRole('heading',{name:'Cześć, Kolarz DEMO'}).waitFor();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      const original=await state(page);
      await view(page,'exercises');await page.getByRole('link',{name:'Dodaj własne ćwiczenie',exact:true}).click();
      const create=page.locator('[data-form=exercise-create] button[type=submit]');
      await create.click();
      assert.equal(await page.locator('#name').evaluate(input=>input.validationMessage),'Podaj nazwę ćwiczenia.');
      await page.locator('#name').fill('Ćwiczenie bez dodatków');await create.click();
      await page.getByRole('heading',{name:'Ćwiczenie bez dodatków',exact:true}).waitFor();
      const minimal=(await state(page)).exercises.at(-1);
      assert.deepEqual([minimal.category,minimal.description,minimal.photo,minimal.video_url],['','','','']);
      await page.getByRole('link',{name:'Edytuj ćwiczenie',exact:true}).click();
      await page.locator('#name').fill('Ćwiczenie po edycji');
      await page.locator('[data-form=exercise-edit] button[type=submit]').click();
      await page.getByRole('heading',{name:'Ćwiczenie po edycji',exact:true}).waitFor();
      await view(page,'plans');await page.getByRole('link',{name:'Utwórz własny plan',exact:true}).click();await page.locator('#name').fill('Mój własny trening');await page.locator('[data-form=custom-plan] button').click();await page.locator('[data-form=custom-item]').waitFor();
      await fillItem(page,{exercise_id:'demo-ex-1',sets_min:3,sets_max:4,reps_min:8,reps_max:10,rest_seconds:90,rest_seconds_max:120,basis:'rm',percent_min:60,percent_max:70,notes:'Mój zapis techniki'});
      const plan=(await state(page)).plans.find(p=>p.kind==='custom'),planId=plan.id;
      assert.match(await page.locator('main').innerText(),/60–70 kg/);assert.match(await page.locator('main').innerText(),/Mój zapis techniki/);
      // User exercise: duplicates fail without changing the library or losing form data.
      await view(page,'exercises');assert.equal(await page.locator('#exercise-list>li').filter({hasText:'Ćwiczenie po edycji'}).count(),1);await page.getByRole('link',{name:'Dodaj własne ćwiczenie',exact:true}).click();await page.locator('#name').fill('Przysiad');await page.locator('#category').fill('Moje nogi');await page.locator('[data-form=exercise-create] button').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('już w bazie'));assert.equal(await page.locator('#category').inputValue(),'Moje nogi');assert.equal((await state(page)).exercises.length,original.exercises.length+1);
      await page.locator('#name').fill('Moje wyciskanie hantli');await page.locator('#description').fill('Stabilny ruch.');await page.locator('#load_notation').fill('Łączny ciężar obu hantli w kg');await page.locator('#video_url').fill('https://youtu.be/AbCdEfGhI12?si=tracking');await page.locator('[data-form=exercise-create] button').click();await page.getByRole('heading',{name:'Moje wyciskanie hantli',exact:true}).waitFor();
      const newExercise=(await state(page)).exercises.at(-1);assert(newExercise.is_custom);assert.equal(newExercise.video_url,video);assert.equal(await page.locator('[data-video-link]').getAttribute('href'),video);
      await view(page,`plan/${planId}/add`);await fillItem(page,{exercise_id:newExercise.id,sets_min:2,reps_min:12,rest_seconds:0,basis:'body',percent_min:25,notes:'Ćwiczenie własne'});assert.match(await page.locator('main').innerText(),/20 kg/);
      // Create a timed exercise directly while preparing a plan.
      await view(page,`plan/${planId}/add`);await page.getByRole('link',{name:'+ Dodaj nowe ćwiczenie do bazy',exact:true}).click();await page.locator('#name').fill('Moja deska');await page.locator('#mode').selectOption('time');await page.locator('#load_notation').fill('Bez dodatkowego ciężaru');await page.locator('[data-form=exercise-create] button').click();await page.locator('[data-form=custom-item]').waitFor();
      assert.equal(await page.locator('#exercise_id').inputValue(),(await state(page)).exercises.at(-1).id);assert.equal(await page.locator('#reps_min').isEnabled(),false);
      await fillItem(page,{sets_min:2,seconds:45,rest_seconds:30,basis:'none',notes:'Swobodny oddech'});
      // Existing source plans/phase slots have not been rewritten.
      let current=await state(page);assert.deepEqual(current.plans[0],original.plans[0]);assert.deepEqual(current.phases,original.phases);assert.deepEqual(current.slots,original.slots);assert.equal(current.plans.find(p=>p.id===planId).items.length,3);
      await page.locator('[data-action=move][data-delta="-1"]').last().click();await page.waitForFunction(id=>document.querySelector(`[data-id="${id}"][data-delta="1"]`)!=null,current.plans.find(p=>p.id===planId).items.at(-1).id);
      const timeId=current.plans.find(p=>p.id===planId).items.at(-1).id;await page.locator(`[data-action=move][data-id="${timeId}"][data-delta="1"]`).click();
      await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(artifacts,`${mobile?'mobile':'desktop'}-custom-plan.png`),fullPage:true});await noOverflow(page);
      // A range error leaves all entered parameters on the screen.
      const firstItem=(await state(page)).plans.find(p=>p.id===planId).items[0].id;
      await view(page,`plan/${planId}/item/${firstItem}`);
      await page.getByRole('link',{name:'+ Dodaj nowe ćwiczenie do bazy',exact:true}).click();
      await page.locator('#name').fill('Ćwiczenie z edycji planu');await create.click();
      await page.locator('[data-form=custom-item]').waitFor();
      assert.equal(await page.locator('#exercise_id').inputValue(),(await state(page)).exercises.at(-1).id);
      assert.equal(await page.locator('#sets_min').inputValue(),'3');
      // Reopen the original item so the remaining regression checks can use its original exercise.
      await view(page,`plan/${planId}/item/${firstItem}`);
      await view(page,`plan/${planId}/item/${firstItem}`);await page.locator('#sets_min').fill('9');await page.locator('[data-form=custom-item] button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#notice').dataset.error==='true');assert.equal(await page.locator('#notes').inputValue(),'Mój zapis techniki');assert.equal(await page.locator('#sets_min').inputValue(),'9');await page.locator('#sets_min').fill('3');await page.locator('[data-form=custom-item] button[type=submit]').click();await page.locator('[data-form=start-workout]').waitFor();
      await page.locator('[data-form=start-workout] button').click();await page.locator('#set-form').waitFor();const completedUrl=page.url();await context.setOffline(true);
      await page.locator('#weight').fill('62.5');await saveSet(page);await page.locator('[data-action=next]').click();await page.getByRole('heading',{name:newExercise.name,exact:true}).waitFor();assert.equal(await page.locator('#weight').inputValue(),'20');assert.equal(await page.locator('[data-video-link]').getAttribute('href'),video);assert.equal(await page.locator('[data-video-link]').getAttribute('target'),'_blank');assert.match(await page.locator('[data-video-link]').getAttribute('rel'),/noopener/);await saveSet(page);
      await page.locator('[data-action=next]').click();await page.getByRole('heading',{name:'Moja deska',exact:true}).waitFor();assert.equal(await page.locator('#seconds').inputValue(),'45');assert.equal(await page.locator('#reps').count(),0);await saveSet(page);await page.reload();await page.locator('#set-form').waitFor();await page.locator('[data-action=finish]').click();await page.getByRole('heading',{name:'Trening zakończony'}).waitFor();
      const finished=(await state(page)).workouts[0];assert.equal(finished.exercises.length,3);assert.equal(finished.exercises[0].snapshot.notes,'Mój zapis techniki');
      await view(page,`plan/${planId}/item/${firstItem}`);await page.locator('#notes').fill('Nowe uwagi dla kolejnej sesji');await page.locator('[data-form=custom-item] button[type=submit]').click();await page.locator('[data-form=start-workout]').waitFor();assert.equal((await state(page)).workouts[0].exercises[0].snapshot.notes,'Mój zapis techniki');
      await page.locator('[data-form=start-workout] button').click();await page.locator('#set-form').waitFor();const activeUrl=page.url();
      await page.getByText('Dodaj ćwiczenie do treningu',{exact:true}).click();
      await page.getByText('Utwórz własne ćwiczenie',{exact:true}).click();
      const live=page.locator('[data-form=workout-create-exercise]');
      await live.locator('[name=name]').fill('Ćwiczenie utworzone offline');
      await live.locator('[name=new_when]').selectOption('now');
      await live.locator('button[type=submit]').click();
      await page.getByRole('heading',{name:'Ćwiczenie utworzone offline',exact:true}).waitFor();
      await page.reload();await page.getByRole('heading',{name:'Ćwiczenie utworzone offline',exact:true}).waitFor();
      await view(page,'exercises');assert.equal(await page.locator('#exercise-list>li').filter({hasText:'Ćwiczenie utworzone offline'}).count(),1);
      await view(page,'settings');const downloadReady=page.waitForEvent('download');await page.locator('[data-action=export-all]').click();const download=await downloadReady,backup=await fs.readFile(await download.path());assert(JSON.parse(backup).data.plans.some(p=>p.kind==='custom'));
      // Delete from Your plans: cancellation first, then deletion. History stays.
      await view(page,'plans');const remove=()=>page.locator('[data-action=delete-plan][data-id="'+planId+'"]');acceptDialogs=false;await remove().click();assert((await state(page)).plans.some(p=>p.id===planId));acceptDialogs=true;await remove().click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Plan usunięty'));
      current=await state(page);assert(!current.plans.some(p=>p.id===planId));assert.equal(current.workouts.length,2);assert(current.workouts.every(w=>w.plan_id===null));assert.deepEqual(current.plans[0],original.plans[0]);assert.deepEqual(current.slots,original.slots);
      await page.goto(completedUrl);await page.getByRole('heading',{name:'Trening zakończony'}).waitFor();assert.match(await page.locator('main').innerText(),/62,5 kg/);await page.goto(activeUrl);await page.locator('#set-form').waitFor();
      await view(page,'settings');await page.locator('#import-file').setInputFiles({name:'custom-backup.json',mimeType:'application/json',buffer:backup});await page.locator('[data-action=import-confirm]').click();await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();await page.reload();await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();
      current=await state(page);const restored=current.plans.find(p=>p.kind==='custom');assert(restored);assert.equal(restored.items.length,3);assert.equal(restored.items[1].prescription.basis,'body');assert(current.exercises.find(e=>e.id===restored.items[1].exercise_id).is_custom);assert.deepEqual(current.plans[0],original.plans[0]);assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);await noOverflow(page);
      // Standard exercises can receive videos/notes but never a Delete button.
      await view(page,'exercise/friel-ex-1');assert.equal(await page.locator('[data-action=delete-exercise]').count(),0);await page.getByRole('link',{name:'Edytuj ćwiczenie',exact:true}).click();await page.locator('[data-form=exercise-edit]').waitFor();assert.equal(await page.locator('#mode').isEnabled(),false);assert.equal(await page.locator('#load_notation').isEnabled(),false);
      await page.locator('#description').fill('Moja wskazówka techniczna');await page.locator('#video_url').fill('https://evil.invalid/watch?v=AbCdEfGhI12');await page.locator('[data-form=exercise-edit] button').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('YouTube'));assert.equal(await page.locator('#description').inputValue(),'Moja wskazówka techniczna');
      await page.locator('#video_url').fill('https://www.youtube.com/shorts/AbCdEfGhI12');await page.locator('[data-form=exercise-edit] button').click();await page.getByRole('heading',{name:'Przysiad',exact:true}).waitFor();assert.equal(await page.locator('[data-video-link]').getAttribute('href'),video);assert.equal(await page.locator('[data-action=delete-exercise]').count(),0);
      // Own edits leave the previously copied completed session immutable.
      current=await state(page);const history=current.workouts.find(w=>w.profile_id===current.activeProfileId&&w.status==='completed'),historicalCopy=JSON.stringify(history),ownId=restored.items[1].exercise_id;
      await view(page,`exercise/${ownId}`);await page.getByRole('link',{name:'Edytuj ćwiczenie',exact:true}).click();await page.locator('[data-form=exercise-edit]').waitFor();assert.equal(await page.locator('#mode').isEnabled(),false);
      await page.locator('#name').fill('Zmienione wyciskanie');await page.locator('#description').fill('Nowy opis');await page.locator('#video_url').fill('https://youtu.be/ZyXwVuTsR12');await page.locator('[data-form=exercise-edit] button').click();await page.getByRole('heading',{name:'Zmienione wyciskanie',exact:true}).waitFor();
      assert.equal(JSON.stringify((await state(page)).workouts.find(w=>w.id===history.id)),historicalCopy);await noOverflow(page);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(artifacts,`${mobile?'mobile':'desktop'}-exercise-video.png`),fullPage:true});
      // Deletion cancellation is harmless; deletion hides future choices only.
      acceptDialogs=false;await page.locator('[data-action=delete-exercise]').click();assert.notEqual((await state(page)).exercises.find(e=>e.id===ownId).archived,true);acceptDialogs=true;await page.locator('[data-action=delete-exercise]').click();await page.getByRole('heading',{name:'Ćwiczenia',exact:true}).waitFor();assert.equal(await page.locator('#exercise-list>li').filter({hasText:'Zmienione wyciskanie'}).count(),0);
      await view(page,`plan/${restored.id}/add`);assert.equal(await page.locator(`#exercise_id option[value="${ownId}"]`).count(),0);
      await view(page,`plan/${restored.id}/item/${restored.items[1].id}`);assert.equal(await page.locator('#exercise_id').inputValue(),ownId);await page.locator('#notes').fill('Istniejący plan nadal działa');await page.locator('[data-form=custom-item] button[type=submit]').click();await page.locator('[data-form=start-workout]').waitFor();
      await view(page,`workout/${history.id}`);await page.getByRole('heading',{name:'Trening zakończony'}).waitFor();assert.equal(await page.locator('[data-video-link]').first().getAttribute('href'),video);assert.equal(JSON.stringify((await state(page)).workouts.find(w=>w.id===history.id)),historicalCopy);
      await view(page,'settings');const editedDownload=page.waitForEvent('download');await page.locator('[data-action=export-all]').click();const editedBackup=await fs.readFile(await(await editedDownload).path());assert(JSON.parse(editedBackup).data.exercises.some(e=>e.id===ownId&&e.archived&&e.video_url.endsWith('ZyXwVuTsR12')));
      await page.locator('#import-file').setInputFiles({name:'video-backup.json',mimeType:'application/json',buffer:editedBackup});await page.locator('[data-action=import-confirm]').click();await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();await page.reload();await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();assert((await state(page)).exercises.some(e=>e.is_custom&&e.archived&&e.video_url.endsWith('ZyXwVuTsR12')));assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);assert.deepEqual(external,[]);
      console.log(`PASS ${mobile?'phone':'desktop'}: own plans/reps/time/rest/RM/body/notes, own exercises/duplicate validation, edit/order, offline workout, immutable snapshots, delete/cancel/preserve history, export/import; original plans unchanged`);
      console.log('PASS exercise editing/video validation, protected built-ins, user-only deletion/cancel, existing plans/history retained, videos preserved in backup, no automatic external requests');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
