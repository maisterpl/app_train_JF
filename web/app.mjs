import * as M from './muscles.mjs';
import {muscleMapView,muscleDetails,muscleEditor,muscleConfigView} from './muscle-view.mjs';
import * as C from './calendar.mjs';
import {workoutPlan,WorkoutDrafts} from './workout-plan.mjs';
import {calendarView} from './calendar-view.mjs';
import {nutritionView,updateNutritionPreview,onlineResults,menuPreview,productListPath,readyRecipePath} from './nutrition-view.mjs';
import * as N from './nutrition.mjs';
import {createFoodFacts,scanBarcode} from './nutrition-online.mjs';
import {menuPrompt,parseMenu,applyMenu,MAX_MENU_BYTES} from './nutrition-ai.mjs';
import * as ICA from './intervals-account.mjs';
import * as ICU from './intervals.mjs';
import * as D from './domain.mjs';
import {MAX_PHASE_SIZE,trainingPrompt,parseTrainingPhase,importTrainingPhase} from './ai-training.mjs';
import {initialize,mutate,readState,changes} from './storage.mjs';
import {makeBackup,parseBackup,importBackup,resultsCSV,MAX_BACKUP_BYTES} from './backup.mjs';

const $=selector=>document.querySelector(selector),app=$('#app');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=D.formatNumber;
const link=(path,label,classes='button secondary')=>`<a class="${classes}" href="#/${esc(path)}">${esc(label)}</a>`;
const button=(action,label,attrs='',classes='secondary')=>`<button type="button" class="${classes}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const field=(name,label,value='',attrs='',type='text')=>`<div class="field"><label for="${name}">${esc(label)}</label><input id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${attrs}></div>`;
const select=(name,label,options,value,help='')=>{
  const labelHtml=`<label for="${name}">${esc(label)}</label>`;
  return `<div class="field">${help?`<div class="field-help">${labelHtml}${help}</div>`:labelHtml}<select id="${name}" name="${name}">${options.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`;
};
const textarea=(name,label,value='',max=10000)=>`<div class="field"><label for="${name}">${esc(label)}</label><textarea id="${name}" name="${name}" maxlength="${max}">${esc(value)}</textarea></div>`;
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
const range=(low,high)=>low==null?'Brak danych':`${n(low)}${high!=null&&String(high)!==String(low)?'–'+n(high):''}`;
const profile=()=>D.activeProfile(state);
const owns=row=>{if(row.profile_id!==profile()?.id) throw Error('Zmień aktywny profil, aby otworzyć te dane.');return row;};
const phaseFor=plan=>D.planPhase(state,plan);
const exName=id=>D.byId(state.exercises,id).name;
function videoLink(value) {
  if(!value)return '';let url;try{url=D.youtubeURL(value);}catch{return '';}
  return `<p><a class="button secondary small" data-video-link href="${esc(url)}" target="_blank" rel="noopener noreferrer">Film instruktażowy · YouTube ↗</a><br><small>Film wymaga połączenia z internetem.</small></p>`;
}
const workoutVideo=snapshot=>videoLink(snapshot.video_url||state.exercises.find(e=>e.id===snapshot.exercise_id)?.video_url);
const head=(title,subtitle='',back='')=>`${back?link(back,'← Wróć','back'):''}<div class="heading"><div><span class="eyebrow">Twój trening, krok po kroku</span><h1>${esc(title)}</h1>${subtitle?`<p class="muted">${esc(subtitle)}</p>`:''}</div></div>`;
let state,preparedImport=null,routeToken=0,editingSet=null,saving=false,lastSetAt=0,formSetId=D.uid(),registration=null;
let draftStorage;try{draftStorage=sessionStorage;}catch{}
const drafts=new WorkoutDrafts(draftStorage,message=>notice(message,true));
const openWorkoutPlans=new Set();
let preparedPhase=null,preparedSchedule=null;
function notice(message,error=false) {const el=$('#notice');el.textContent=message;el.dataset.error=String(error);el.hidden=false;if(error)el.scrollIntoView({block:'nearest'});}
function clearNotice() {$('#notice').hidden=true;}
async function commit(command) {const result=await mutate(command);state=result.state;return result.result;}
const route=()=>location.hash.replace(/^#\/?/,'').split('/').filter(Boolean);
function photoView(ex) {
  if(!ex)return '';
  const id=ex.id??ex.exercise_id;
  const stockId=/^friel-ex-(?:[1-9]|10|11)$/.test(id)?id
    :id==='demo-ex-1'?'friel-ex-1'
    :id==='demo-ex-2'?'friel-ex-3'
    :id==='pompki'||(typeof ex.name==='string'&&ex.name.trim().toLocaleLowerCase('pl')==='pompki')?'pompki':null;
  const src=ex.photo?D.exercisePhoto(ex.photo):stockId?`./exercise-${stockId}.jpg`:'';
  return src?`<details class="exercise-photo"><summary>Zdjęcie ćwiczenia</summary><img src="${esc(src)}" alt="Ilustracja lub zdjęcie ćwiczenia: ${esc(ex.name)}" loading="lazy"></details>`:'';
}
async function preparePhoto(form,values) {
  const file=form.elements.photo_file.files[0];
  if(!file){if(form.elements.remove_photo?.checked)values.photo='';return;}
  if(file.size>20*1024*1024)throw Error('Zdjęcie jest za duże. Wybierz plik do 20 MB.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Wybierz zdjęcie JPEG, PNG lub WebP.');
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width*bitmap.height>40000000)throw Error('Zdjęcie ma za dużą rozdzielczość. Wybierz mniejszy plik.');
    const canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [0.82,0.65,0.45]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=350000){values.photo=D.exercisePhoto(data);return;}}
    throw Error('Nie udało się zmniejszyć zdjęcia. Wybierz prostsze lub mniejsze zdjęcie.');
  } finally {bitmap.close();}
}
function installationView() {
  return head('Zainstaluj aplikację','Uruchamiaj Siłę na trasę z ekranu głównego telefonu.')+`<section class="card"><h2>Android · Chrome</h2><ol><li>Otwórz adres aplikacji w Chrome.</li><li>Otwórz menu ⋮ i wybierz „Zainstaluj aplikację” lub „Dodaj do ekranu głównego”. Nazwa zależy od przeglądarki.</li><li>Potwierdź i uruchom aplikację z nowej ikony.</li></ol>${button('install','Zainstaluj teraz',installPrompt?'':'hidden')}</section><section class="card"><h2>iPhone / iPad · Safari</h2><ol><li>Otwórz adres aplikacji w Safari.</li><li>Wybierz Udostępnij (kwadrat ze strzałką), a następnie „Do ekranu początkowego”.</li><li>Jeśli pojawi się opcja „Otwórz jako aplikację internetową”, włącz ją i wybierz „Dodaj”.</li></ol></section><section class="card"><h2>Przygotuj pracę offline</h2><p>Instaluj z adresu HTTPS. Otwórz aplikację online i zaczekaj na „Gotowa offline”, a następnie sprawdź działanie bez internetu. Zwykły adres HTTP komputera w Wi-Fi nie zapewnia pełnej instalacji offline.</p><p>Korzystaj stale z tego samego adresu. Jeśli po instalacji nie widzisz swoich profili, wyeksportuj je z dotychczasowej przeglądarki i zaimportuj w aplikacji.</p><p>Instalacja nie zastępuje kopii zapasowej. Regularnie eksportuj dane JSON w Ustawieniach.</p>${link('settings','Otwórz Ustawienia')}</section>`;
}
function go(path) { if(location.hash===`#/${path}`)render();else location.hash=`/${path}`; }
function profileBar() {
  const activeWorkout=state.workouts.some(w=>w.profile_id===state.activeProfileId&&w.status==='active');
  const trainingTab=$('nav a[href="#/history"]');
  trainingTab.classList.toggle('has-active-workout',activeWorkout);
  trainingTab.querySelector('.active-workout-label').hidden=!activeWorkout;
  $('#active-profile').innerHTML=state.profiles.length?state.profiles.map(p=>`<option value="${esc(p.id)}" ${p.id===state.activeProfileId?'selected':''}>${esc(p.name)}</option>`).join(''):'<option value="">Dodaj pierwszy profil</option>';
  const first=route()[0]||'start';
  for(const a of document.querySelectorAll('aside nav a')) {const matches=a.hash===`#/${first}`||(first==='workout'&&a.hash==='#/history')||(first==='plan'&&a.hash==='#/plans')||(first==='exercise'&&a.hash==='#/exercises')||(first==='profiles'&&a.hash==='#/profile');if(matches)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
}
function emptyProfile() {return head('Zacznij od swojego profilu')+`<section class="card empty"><h2>Witaj na trasie po siłę</h2><p>Dodaj profil, wybierz fazę i przygotuj plan. Wszystkie dane zapiszą się na tym urządzeniu, także podczas treningu offline.</p><div class="actions">${link('profile/new','Dodaj profil','button')}${button('demo','Wypróbuj dane DEMO')}${link('settings','Importuj kopię')}</div></section>`;}
function startView() {
  const p=profile(),ws=state.workouts.filter(w=>w.profile_id===p.id).sort((a,b)=>b.started_at.localeCompare(a.started_at)),active=ws.filter(w=>w.status==='active'),plans=state.plans.filter(x=>x.profile_id===p.id),body=D.latest(state.weights,p.id,D.today());
  const last=ws.find(w=>w.status==='completed');
  return head(`Cześć, ${p.name}`, 'Zbuduj siłę, która zostanie z Tobą na trasie.')+`<section class="card hero"><span class="badge">${active.length?'Trening w toku':'Gotowy na kolejną sesję?'}</span><h2>${esc(active[0]?.plan_name||'Twój plan. Twoje tempo.')}</h2><p>${active.length?'Wróć dokładnie tam, gdzie skończyłeś. Zapisane serie czekają na urządzeniu.':'Wybierz fazę, dopasuj ćwiczenia i rozpocznij trening.'}</p><div class="actions">${active.length?link(`workout/${active[0].id}`,'Wznów trening','button'):link('plans',plans.length?'Wybierz plan':'Utwórz pierwszy plan','button')}</div></section><div class="grid three"><section class="card"><span class="eyebrow">Treningi ukończone</span><p class="stat">${ws.filter(w=>w.status==='completed').length}</p><small>Tylko wyniki tego profilu</small></section><section class="card"><span class="eyebrow">Ostatnia masa ciała</span><p class="stat">${body?n(body.value)+' kg':'Brak pomiaru'}</p>${link('profile',body?body.date:'Dodaj pomiar','')}</section><section class="card"><span class="eyebrow">Ostatni trening</span><p>${last?esc(last.plan_name):'Jeszcze przed Tobą'}</p>${last?link(`workout/${last.id}`,last.training_date,''):link('plans','Zobacz plany','')}</section></div>${active.length>1?`<h2>Pozostałe sesje w toku</h2>${active.slice(1).map(w=>`<p>${link(`workout/${w.id}`,w.plan_name)}</p>`).join('')}`:''}`;
}
function profilesView() {
  return head('Profile','Oddzielne osoby i wyniki na tym urządzeniu.')+`<section class="card"><ul class="list">${state.profiles.map(p=>`<li class="row"><div><strong>${esc(p.name)}</strong><br><small>${p.id===state.activeProfileId?'Aktywny profil':'Profil lokalny'}</small></div>${button('switch-profile','Wybierz',`data-id="${esc(p.id)}"`)}</li>`).join('')}</ul><div class="actions">${link('profile/new','Dodaj profil','button')}${link('settings','Importuj dane')}</div></section>`;
}
function profileForm(edit=false) {
  const p=edit?profile():{};
  return head(edit?'Edytuj profil':'Nowy profil','','profiles')+`<form class="card" data-form="profile">${hidden('id',p.id||'')}${field('name','Imię / nazwa',p.name||'','required maxlength="100" autocomplete="given-name"')}${textarea('notes','Uwagi',p.notes||'')}${select('rounding_step','Zaokrąglaj wyliczony ciężar do (kg)',[['0.5','0,5'],['1','1'],['2.5','2,5'],['5','5'],...(!['0.5','1','2.5','5',undefined].includes(p.rounding_step)?[[p.rounding_step,n(p.rounding_step)]]:[])],p.rounding_step||'2.5')}<p class="muted">To odstęp między dostępnymi ciężarami. Przy kroku 2,5 kg wynik 43,3 kg zaokrąglimy do 42,5 kg. Dwa talerze po 1,25 kg dają krok 2,5 kg. Ręcznie wpisany ciężar serii pozostaje bez zmian.</p><div class="actions"><button type="submit">Zapisz profil</button>${link('profiles','Anuluj')}</div></form>`;
}
function profileView() {
  const p=profile(),weights=state.weights.filter(r=>r.profile_id===p.id).sort((a,b)=>b.date.localeCompare(a.date));
  return head(p.name,p.notes)+`<div class="actions">${link('profile/edit','Edytuj profil')}${link(`nutrition/${D.today()}/goals`,'Cele żywieniowe')}${link('profiles','Wszystkie profile')}</div><div class="grid"><form class="card" data-form="weight"><h2>Masa ciała</h2><p class="muted">Do obliczeń używany jest najnowszy pomiar dostępny na dzień treningu.</p>${field('date','Data',D.today(),'required','date')}${field('value','Masa ciała (kg)','','required inputmode="decimal" placeholder="np. 78,5"')}<small>Ponowny zapis tej samej daty aktualizuje pomiar.</small><div class="actions"><button type="submit">Zapisz pomiar</button></div></form><section class="card"><h2>Historia masy ciała</h2>${weights.length?`<ul class="list">${weights.map(r=>`<li class="row"><span>${esc(r.date)}</span><strong>${n(r.value)} kg</strong></li>`).join('')}</ul>`:'<p>Brak zapisanych pomiarów.</p>'}<p>Zaokrąglanie obciążeń: <strong>${n(p.rounding_step)} kg</strong></p></section></div>`;
}
function phaseSummary(phase) {
  if(phase.code==='CUSTOM') return `<p>${esc(phase.description)}</p><p class="muted">${esc(phase.source)}</p>`;
  return `<p>${esc(phase.description||'Brak danych')}</p><p><strong>Sesje:</strong> ${phase.sessions_unlimited?'bez określonego limitu':range(phase.sessions_min,phase.sessions_max)} · <strong>W tygodniu:</strong> ${range(phase.weekly_min,phase.weekly_max)}</p><details><summary>Źródło danych</summary><p>${esc(phase.source||'Brak danych')}</p></details>`;
}
function plansView() {
  const plans=state.plans.filter(p=>p.profile_id===profile().id);
  const phases=state.phases;
  return head('Plany','Wybierz zapisany plan lub skorzystaj z gotowego zestawu fazy.')+`<section class="card"><div class="row"><h2>Twoje plany</h2><div class="actions">${link('plan/custom','Utwórz własny plan','button')}${link('plan/new','Plan z fazy')}</div></div>${plans.length?`<ul class="list">${plans.map(p=>`<li class="row"><div><strong>${esc(p.name)}</strong><br><small>${esc(phaseFor(p).name)} · ${p.items.length} ćwiczeń</small></div><div class="actions">${link(`plan/${p.id}`,'Otwórz')}${button('delete-plan','Usuń',`data-id="${esc(p.id)}"`,'danger small')}</div></li>`).join('')}</ul>`:'<p>Nie masz jeszcze planu. Wybierz jedną z faz poniżej.</p>'}</section><h2>Gotowe zestawy faz</h2><div class="grid">${phases.map(p=>`<section class="card"><span class="badge ${p.is_demo?'demo':''}">${esc(p.code)}</span><h3>${esc(p.name)}</h3>${phaseSummary(p)}<p>${state.slots.filter(r=>r.phase_id===p.id).length} pozycji do wyboru</p>${link(`plan/new/${p.id}`,'Utwórz plan tej fazy')}</section>`).join('')}</div>`;
}
function aiTrainingView() {
  preparedPhase=null;
  return head('Treningi AI','Przygotuj fazę treningową w ChatGPT i zapisz ją w swoich planach.')+`
    <form class="card" data-form="ai-prompt">
      <h2>1. Opisz trening</h2>
      ${textarea('ai_goal','Jaki trening chcesz wykonać?','',2000)}
      ${textarea('ai_basis','Na jakiej podstawie ma powstać?','',2000)}
      <p>Podaj cel, liczbę tygodni i treningów, dostępny sprzęt oraz metodykę lub materiał, na którym chcesz się oprzeć.</p>
      <button type="submit">Stwórz i otwórz ChatGPT</button>
      <div id="ai-prompt-result" hidden>
        <p>Wklej prompt do ChatGPT i wyślij. Materiały źródłowe możesz dodać w rozmowie.</p>
        <label for="ai-prompt-text">Gotowy prompt</label>
        <textarea id="ai-prompt-text" readonly rows="6"></textarea>
        <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Otwórz ChatGPT</a>
      </div>
    </form>
    <form class="card" data-form="ai-preview">
      <h2>2. Wczytaj fazę</h2>
      <label for="ai-file">Plik JSON z ChatGPT (do 1 MB)</label>
      <input id="ai-file" name="ai_file" type="file" accept=".json,application/json">
      ${textarea('ai_json','Lub wklej odpowiedź z ChatGPT zawierającą JSON','',MAX_PHASE_SIZE)}
      <button type="submit">Pokaż podgląd</button>
      <div id="ai-preview" aria-live="polite"></div>
    </form>`;
}
function planNewView(phaseId) {
  const phases=state.phases;
  const selected=phaseId?D.byId(state.phases,phaseId):phases[0];
  return head('Nowy plan','Najpierw nazwa i faza, potem wybór ćwiczeń.','plans')+`<form class="card" data-form="plan-create">${field('name','Nazwa planu',`${selected.code} — mój trening`,'required maxlength="160"')}${select('phase_id','Faza',phases.map(p=>[p.id,p.name]),selected.id)}<button type="submit">Dalej — wybierz ćwiczenia</button></form>`;
}
function customPlanNewView() {
  return head('Własny plan','Wybierz dowolne ćwiczenia i ustaw parametry każdej pozycji.','plans')+`<form class="card" data-form="custom-plan">${field('name','Nazwa planu','','required maxlength="160" placeholder="np. Mój trening siłowy"')}<p class="info">To Twój własny program. Nie zmienia gotowych faz ani zapisanych planów.</p><button type="submit">Dalej — dodaj ćwiczenia</button></form>`;
}
function customItemView(planId,itemId=null,exerciseId=null) {
  const plan=owns(D.byId(state.plans,planId));if(!D.isCustomPlan(plan)) throw Error('Wybierz własny plan.');
  const item=itemId?D.byId(plan.items,itemId):null,p=item?.prescription||{},selected=exerciseId||item?.exercise_id||'';
  if(selected)D.byId(state.exercises,selected);
  const exercises=state.exercises.filter(e=>!e.archived||e.id===item?.exercise_id).sort((a,b)=>a.name.localeCompare(b.name,'pl'));
  return head(item?'Edytuj ćwiczenie':'Dodaj ćwiczenie',plan.name,`plan/${plan.id}`)+`<form class="card" data-form="custom-item">${hidden('plan_id',plan.id)}${hidden('item_id',item?.id||'')}${select('exercise_id','Ćwiczenie',[['','Wybierz z bazy ćwiczeń'],...exercises.map(e=>[e.id,e.name+(e.is_custom?' (własne)':'')])],selected)}<p>${link(`exercise/new/${plan.id}${itemId?'/' + itemId:''}`,'+ Dodaj nowe ćwiczenie do bazy','')}</p><div class="form-grid">${field('sets_min','Proponowana liczba serii',p.sets_min??'','required min="1" step="1" placeholder="np. 3"','number')}${field('sets_max','Serie do (opcjonalny zakres)',p.sets_max??'','min="1" step="1"','number')}<div data-custom-mode="reps">${field('reps_min','Proponowana liczba powtórzeń',p.reps_min??'','required min="1" step="1" placeholder="np. 10"','number')}${field('reps_max','Powtórzenia do (opcjonalny zakres)',p.reps_max??'','min="1" step="1"','number')}</div><div data-custom-mode="time">${field('seconds','Proponowany czas ćwiczenia (s)',p.seconds??'','required min="1" step="1"','number')}</div>${field('rest_seconds','Odpoczynek (s)',p.rest_seconds??'','required min="0" step="1" placeholder="np. 90"','number')}${field('rest_seconds_max','Odpoczynek do (opcjonalny zakres, s)',p.rest_seconds_max??'','min="0" step="1"','number')}</div>${select('basis','Podstawa obciążenia',[['','Wybierz sposób obciążenia'],['rm','Procent 1RM'],['body','Procent masy ciała'],['fixed','Stały ciężar'],['none','Bez dodatkowego obciążenia']],p.basis||'')}<div data-custom-basis="percent"><div class="form-grid">${field('percent_min','Procent wybranej podstawy',p.percent_min??'','required inputmode="decimal" placeholder="np. 60"')}${field('percent_max','Procent do (opcjonalny zakres)',p.percent_max??'','inputmode="decimal"')}</div><p class="muted">Procent 1RM korzysta z rekordu danego ćwiczenia. Procent masy ciała wylicza ciężar w kg z pomiaru masy profilu. Dla ćwiczeń bez dodatkowego ciężaru wybierz osobną opcję.</p></div><div data-custom-basis="fixed">${field('fixed_weight','Stały ciężar (kg)',p.fixed_weight??'','required inputmode="decimal"')}</div>${field('tempo','Tempo (opcjonalnie)',p.tempo||'','maxlength="80"')}${textarea('notes','Uwagi do ćwiczenia',p.notes||'')}<div class="actions"><button type="submit">${item?'Zapisz parametry':'Dodaj do planu'}</button>${link(`plan/${plan.id}`,'Wróć do planu')}</div></form>`;
}
function syncCustomFields() {
  const form=$('[data-form=custom-item]');if(!form)return;
  const exercise=state.exercises.find(e=>e.id===form.elements.exercise_id.value),basis=form.elements.basis.value;
  for(const group of form.querySelectorAll('[data-custom-mode],[data-custom-basis]')) {
    const visible=group.dataset.customMode?group.dataset.customMode===exercise?.mode:group.dataset.customBasis==='percent'?['rm','body'].includes(basis):basis===group.dataset.customBasis;
    group.hidden=!visible;for(const input of group.querySelectorAll('input')) input.disabled=!visible;
  }
}
function exerciseReturnPath(state,planId,itemId,newId) {
  const plan=D.byId(state.plans,planId);
  if(plan.profile_id!==state.activeProfileId)throw Error('Zmień aktywny profil, aby otworzyć te dane.');
  if(itemId)D.byId(plan.items,itemId);
  const path=itemId?`plan/${plan.id}/item/${itemId}`:`plan/${plan.id}/add`;
  return newId&&D.isCustomPlan(plan)?`${path}/${newId}`:path;
}
function exerciseNewView(planId=null,exerciseId=null,itemId=null) {
  const back=exerciseId?`exercise/${exerciseId}`:planId?exerciseReturnPath(state,planId,itemId):'exercises';
  const ex=exerciseId?D.byId(state.exercises,exerciseId):{},locked=exerciseId&&D.exerciseStructureLocked(state,exerciseId);
  return head(exerciseId?'Edytuj ćwiczenie':'Nowe ćwiczenie','Zmiany ćwiczenia są wspólne dla profili na tym urządzeniu.',back)+`<form class="card" data-form="${exerciseId?'exercise-edit':'exercise-create'}">${hidden('return_plan',planId||'')}${hidden('return_item',itemId||'')}${hidden('exercise_id',ex.id||'')}${field('name','Nazwa ćwiczenia',ex.name||'','required maxlength="160"')}${field('category','Kategoria / grupa mięśniowa',ex.category||'','maxlength="100"')}<fieldset class="exercise-structure" ${locked?'disabled':''}>${select('mode','Sposób rejestrowania',[['reps','Powtórzenia'],['time','Czas w sekundach']],ex.mode||'reps')}${textarea('load_notation','Sposób zapisu obciążenia',ex.load_notation?.trim()||D.DEFAULT_EXERCISE_LOAD,20000)}</fieldset>${locked?'<p class="muted">Tryb i zapis ciężaru są zablokowane dla ćwiczeń standardowych lub użytych w planach, pomiarach i treningach. Zachowuje to zgodność wyników. Nazwę, opis, kategorię i film możesz edytować.</p>':''}${textarea('description','Opis wykonania i uwagi techniczne',ex.description||'',20000)}${field('video_url','Link do filmu YouTube (opcjonalnie)',ex.video_url||'','maxlength="2048" placeholder="https://youtu.be/…"','url')}<p class="muted">Film jest Twoją pomocą techniczną, nie zaleceniem Joe Friela. Otwiera się na YouTube i wymaga internetu.</p>${exerciseId?photoView(ex):''}<label for="photo-file">Zdjęcie ćwiczenia (opcjonalnie)</label><input id="photo-file" name="photo_file" type="file" accept="image/jpeg,image/png,image/webp"><p class="muted">JPEG, PNG lub WebP do 20 MB. Zdjęcie zmniejszamy i zapisujemy na urządzeniu; działa offline i jest objęte kopią JSON.</p>${ex.photo?'<label><input type="checkbox" name="remove_photo"> Usuń obecne zdjęcie (wybranie nowego zastąpi stare)</label>':''}${exerciseId?'':'<p class="muted">Dodanie ćwiczenia nie dodaje go automatycznie do żadnego istniejącego planu ani fazy.</p>'}<button type="submit">${exerciseId?'Zapisz zmiany':'Zapisz ćwiczenie'}</button></form>`;
}
function prescriptionSummary(p) {
  return `<div class="prescription"><div><small>Serie</small><strong>${p.series_load_mode==='endpoints'?p.chosen_sets||'2 lub 3':range(p.sets_min,p.sets_max)}</strong></div><div><small>${p.seconds!=null?'Czas':'Powtórzenia'}</small><strong>${p.seconds!=null?n(p.seconds)+' s':esc(p.reps_original||range(p.reps_min,p.reps_max))}</strong></div><div><small>Odpoczynek</small><strong>${range(p.rest_seconds,p.rest_seconds_max)} s</strong></div></div><p><strong>Tempo:</strong> ${esc(p.tempo||'Brak danych')}</p>`;
}
function planView(id) {
  const p=owns(D.byId(state.plans,id)),phase=phaseFor(p),body=D.latest(state.weights,profile().id,D.today());
  return head(p.name,phase.name,'plans')+`<section class="card"><form data-form="plan-rename">${hidden('plan_id',p.id)}${field('name','Nazwa planu',p.name,'required maxlength="160"')}<button class="secondary small" type="submit">Zmień nazwę</button></form><details><summary>${D.isCustomPlan(p)?'Informacje o planie':'Parametry i źródło fazy'}</summary>${phaseSummary(phase)}</details></section>${!body?`<p class="warning">Brak pomiaru masy ciała. ${link('profile','Dodaj pomiar','')}.</p>`:''}<section class="card"><h2>Wybrane ćwiczenia · ${p.items.length}</h2>${p.items.map((i,index)=>{
    const rm=D.latest(state.rms,profile().id,D.today(),i.exercise_id),load=D.calculateLoad(i.prescription,rm?.value,body?.value,profile().rounding_step);
    return `<div class="phase-option"><span class="badge">${i.overridden?'Zmiany własne w planie':'Zalecenia fazy '+(i.prescription.parameter_code||phase.code||'')}</span><h3>${index+1}. ${esc(exName(i.exercise_id))}</h3>${videoLink(D.byId(state.exercises,i.exercise_id).video_url)}${prescriptionSummary(i.prescription)}${D.isCustomPlan(p)&&i.prescription.notes?`<p><strong>Uwagi:</strong> ${esc(i.prescription.notes)}</p>`:''}<p>${esc(load.explanation)}</p>${load.series_loads?load.series_loads.map(r=>`<p>Seria ${r.number}: ${esc(r.explanation)}</p>`).join(''):''}${i.prescription.parameter_code==='SM'?`<details><summary>Oddzielny cel końcowy SM</summary><p>${esc(D.calculateGoal(state.goals.find(g=>g.phase_id===p.phase_id&&g.exercise_id===i.exercise_id),body?.value))}</p></details>`:''}<div class="actions">${button('move','↑',`data-plan="${p.id}" data-id="${i.id}" data-delta="-1" aria-label="Przesuń w górę" ${index===0?'disabled':''}`)}${button('move','↓',`data-plan="${p.id}" data-id="${i.id}" data-delta="1" aria-label="Przesuń w dół" ${index===p.items.length-1?'disabled':''}`)}${link(`plan/${p.id}/item/${i.id}`,'Edytuj parametry')}${button('remove-item','Usuń',`data-plan="${p.id}" data-id="${i.id}"`,'danger small')}</div></div>`;
  }).join('')||'<p>Dodaj ćwiczenia do planu.</p>'}<div class="actions">${link(`plan/${p.id}/add`,'Dodaj ćwiczenie')}</div></section>${p.items.length?`<form class="card" data-form="start-workout">${hidden('plan_id',p.id)}<h2>Rozpocznij trening</h2><p>Plan jest już zapisany na urządzeniu i dostępny offline.</p>${field('date','Dzień treningu',D.today(),'required','date')}<button type="submit">Rozpocznij trening</button></form>`:''}`;
}
function planAddView(id) {
  if(D.isCustomPlan(owns(D.byId(state.plans,id))))return customItemView(id,null,route()[3]);
  const p=owns(D.byId(state.plans,id)),slots=state.slots.filter(r=>r.phase_id===p.phase_id&&!p.items.some(i=>i.slot_id===r.id)).sort((a,b)=>a.position-b.position);
  return head('Dodaj ćwiczenia',phaseFor(p).name,`plan/${p.id}`)+`<form class="card" data-form="plan-add">${hidden('plan_id',p.id)}<p>${link(`exercise/new/${p.id}`,'+ Dodaj nowe ćwiczenie do bazy','')}</p><p>Zaznacz pozycje, które chcesz wykonywać. Kolejność zmienisz po zapisaniu.</p>${slots.map(slot=>`<section class="phase-option"><div class="check-row"><input type="checkbox" id="slot-${esc(slot.id)}" name="slot" value="${esc(slot.id)}" ${p.items.length?'':'checked'}><label for="slot-${esc(slot.id)}">${esc(slot.title)}</label></div>${select(`exercise-${slot.id}`,'Wariant ćwiczenia',slot.allowed_exercise_ids.map(e=>[e,exName(e)]),slot.default_exercise_id)}${prescriptionSummary(slot.prescription)}${slot.prescription.series_load_mode==='endpoints'?select(`sets-${slot.id}`,'Liczba serii US',[['','Wybierz'],['2','2 serie: 60% / 80%'],['3','3 serie: 60% / własny ciężar / 80%']],''):''}<details><summary>Uwagi</summary><p>${esc(slot.prescription.notes||'Brak danych')}</p></details></section>`).join('')||'<p>Wszystkie pozycje fazy są już w planie.</p>'}<div class="actions">${slots.length?'<button type="submit">Dodaj wybrane ćwiczenia</button>':''}${link(`plan/${p.id}`,'Wróć do planu')}</div></form>`;
}
function itemEditView(planId,itemId) {
  if(D.isCustomPlan(owns(D.byId(state.plans,planId))))return customItemView(planId,itemId,route()[4]);
  const plan=owns(D.byId(state.plans,planId)),item=D.byId(plan.items,itemId),p=item.prescription,slot=item.slot_id?D.byId(state.slots,item.slot_id):null;
  const nums=[['sets_min','Serie od'],['sets_max','Serie do'],['reps_min','Powtórzenia od'],['reps_max','Powtórzenia do'],['seconds','Czas ćwiczenia (s)'],['rest_seconds','Odpoczynek od (s)'],['rest_seconds_max','Odpoczynek do (s)']];
  return head('Parametry ćwiczenia',exName(item.exercise_id),`plan/${plan.id}`)+`<form class="card" data-form="item-edit">${hidden('plan_id',plan.id)}${hidden('item_id',item.id)}<p>${link(`exercise/new/${plan.id}/${item.id}`,'+ Dodaj nowe ćwiczenie do bazy','')}</p><p class="info">Zmieniasz parametry tego planu. Zalecenia źródłowe fazy i zapisane sesje zachowują swoje wartości.</p>${select('exercise_id','Ćwiczenie',(slot?.allowed_exercise_ids||[item.exercise_id]).map(id=>[id,exName(id)]),item.exercise_id)}<div class="form-grid">${nums.map(([k,l])=>field(k,l,p[k]??'','min="'+(k.startsWith('rest')?0:1)+'" step="1"','number')).join('')}${select('basis','Podstawa obliczeń',[['','Brak danych'],['rm','Procent 1RM'],['body','Procent masy ciała'],['fixed','Stały ciężar'],['none','Bez dodatkowego obciążenia']],p.basis)}${field('percent_min','Procent od',p.percent_min??'','inputmode="decimal"')}${field('percent_max','Procent do',p.percent_max??'','inputmode="decimal"')}${field('fixed_weight','Stały ciężar (kg)',p.fixed_weight??'','inputmode="decimal"')}${field('tempo','Tempo',p.tempo||'','maxlength="80"')}</div>${select('series_load_mode','Sposób obciążania serii',[['uniform','Wspólne zalecenie'],['endpoints','US: pierwsza 60%, ostatnia 80% 1RM']],p.series_load_mode||'uniform')}${select('chosen_sets','Liczba serii US',[['','Nie dotyczy / brak wyboru'],['2','2'],['3','3']],p.chosen_sets||'')}${field('middle_weight','US: własny ciężar środkowej serii (kg)',p.middle_weight??'','inputmode="decimal"')}${textarea('notes','Uwagi',p.notes||'')}<div class="actions"><button type="submit">Zapisz własne parametry</button>${button('reset-item','Przywróć zalecenia fazy',`data-plan="${plan.id}" data-id="${item.id}" ${slot?'':'disabled'}`)}</div></form>`;
}
function historyView() {
  const rows=state.workouts.filter(w=>w.profile_id===profile().id).sort((a,b)=>b.training_date.localeCompare(a.training_date)||b.started_at.localeCompare(a.started_at));
  return head('Treningi','Zapisane sesje i treningi w toku.')+`<section class="card">${rows.length?`<ul class="list">${rows.map(w=>`<li class="row"><div><span class="badge">${w.status==='active'?'W trakcie':'Zakończony'}</span><h3>${esc(w.plan_name)}</h3><small>${esc(w.training_date)} · ${esc(w.phase_name)} · ${w.exercises.reduce((n,e)=>n+e.sets.length,0)} serii</small></div><div class="actions">${link(`workout/${w.id}`,w.status==='active'?'Wznów':'Szczegóły')}${button('delete-workout','Usuń trening',`data-id="${esc(w.id)}"`,'danger small')}</div></li>`).join('')}</ul>`:'<p>Nie masz jeszcze zapisanych treningów.</p>'}</section>`;
}
const setResult=(row,time)=>`${time?n(row.seconds)+' s':n(row.weight)+' kg × '+n(row.reps)}${row.note?' · '+esc(row.note):''}`;
function workoutExercisePicker(w,e) {
  const options=D.availableWorkoutExercises(state,w)
    .sort((a,b)=>a.name.localeCompare(b.name,'pl'))
    .map(x=>[x.id,x.category?`${x.name} · ${x.category}`:x.name]);
  const sessionFields=hidden('workout_id',w.id)+hidden('current_exercise_id',e.id);
  const timing=[['next','Jako następne'],['now','Teraz, potem wróć do bieżącego']];
  return `<details class="card"><summary>Dodaj ćwiczenie do treningu</summary>${options.length?`
    <form data-form="workout-add-exercise">
      ${sessionFields}
      ${select('exercise_id','Ćwiczenie z biblioteki',[['','Wybierz ćwiczenie'],...options],'')}
      ${select('when','Kiedy wykonać?',timing,'next')}
      <button type="submit">Dodaj do treningu</button>
    </form>`:'<p>Wszystkie dostępne ćwiczenia są już w tej sesji.</p>'}
    <details>
      <summary>Utwórz własne ćwiczenie</summary>
      <form data-form="workout-create-exercise">
        ${sessionFields}
        ${field('name','Nazwa ćwiczenia','','required maxlength="160"')}
        ${select('mode','Sposób rejestrowania',[['reps','Powtórzenia'],['time','Czas w sekundach']],'reps')}
        ${select('load_notation','Sposób zapisu obciążenia',[
          [D.DEFAULT_EXERCISE_LOAD,'Łączny ciężar (np. 2 × 10 kg → wpisz 20 kg)'],
          ['Ciężar jednego hantla w kg','Ciężar jednego hantla (np. 2 × 10 kg → wpisz 10 kg)'],
          ['Tylko masa ciała','Tylko masa ciała (wpisz 0 kg)'],
        ],D.DEFAULT_EXERCISE_LOAD,`
          <details><summary aria-label="Co oznacza sposób zapisu obciążenia?" aria-describedby="load-notation-help">?</summary></details>
          <span id="load-notation-help" class="field-help-text">Wybierz, co będziesz wpisywać w polu „Ciężar (kg)” przy każdej serii: sumę dodatkowego ciężaru, ciężar jednego hantla albo 0 kg przy ćwiczeniu z samą masą ciała.</span>
        `)}
        ${select('new_when','Kiedy wykonać nowe ćwiczenie?',timing,'next')}
        <button type="submit">Zapisz w bibliotece i dodaj do treningu</button>
      </form>
    </details>
  </details>`;
}
function workoutOverview(w) {
  const plan=workoutPlan(w),labels={completed:'✓ Zakończone',partial:'◐ Wykonane częściowo',pending:'○ Niewykonane',skipped:'↷ Pominięte'};
  return `<details id="workout-overview" class="card workout-overview" data-workout="${esc(w.id)}" ${openWorkoutPlans.has(w.id)?'open':''}><summary>Plan dzisiejszego treningu · ${plan.done}/${plan.required} serii</summary><h2>${esc(w.plan_name)}</h2><p>Postęp zaplanowanych serii: ${plan.percent.toFixed(0)}%${plan.unknown?' · '+plan.unknown+' ćwiczeń bez określonej liczby serii':''}</p><progress max="100" value="${plan.percent}" aria-label="Postęp zaplanowanych serii"></progress><ol class="workout-plan-list">${plan.exercises.map(e=>{const p=e.snapshot;return `<li class="${e.current?'plan-current':e.complete?'plan-completed':''}"><button type="button" class="secondary workout-plan-jump" data-action="workout-jump" data-exercise="${esc(e.id)}" ${e.current?'aria-current="step"':''}><strong>${esc(p.name)}</strong><span>${e.current?'▶ Aktualne ćwiczenie · ':''}${labels[e.status]} · ${e.performed}/${e.target??'?'} serii</span><small>${p.mode==='time'?range(p.seconds,p.seconds)+' s':range(p.reps_min,p.reps_max)+' powt.'} · ${p.basis==='rm'?range(p.percent_min,p.percent_max)+'% 1RM':p.basis==='body'?range(p.percent_min,p.percent_max)+'% masy ciała':p.basis==='none'?'Bez dodatkowego obciążenia':p.basis==='fixed'?n(p.fixed_weight)+' kg':'Obciążenie nieokreślone'}${p.load?.min!=null&&['rm','body'].includes(p.basis)?' · '+range(p.load.min,p.load.max)+' kg':''}</small>${p.load?.series_loads?.length?`<small>${p.load.series_loads.map(r=>'Seria '+r.number+': '+esc(r.explanation)).join(' · ')}</small>`:''}</button></li>`;}).join('')}</ol></details>`;
}
function workoutView(id) {
  const w=owns(D.byId(state.workouts,id));
  if(w.status==='completed') {
    const minutes=Math.max(0,Math.round((Date.parse(w.finished_at)-Date.parse(w.started_at))/60000));
    return head('Trening zakończony',`${w.plan_name} · ${w.training_date} · ${minutes} min`,'history')+`<p class="info">Sesja zapisana na urządzeniu. Historyczne parametry i wyniki pozostają zachowane.</p>${muscleMapView(w,{esc,button})}${w.exercises.map(e=>`<section class="card"><h2>${esc(e.snapshot.name)}</h2>${workoutVideo(e.snapshot)}${photoView(state.exercises.find(x=>x.id===e.snapshot.exercise_id)??e.snapshot)}<small>${e.skipped?'Oznaczone jako pominięte':'Wykonane serie: '+e.sets.length}</small><ul class="set-list">${e.sets.map(r=>`<li>Seria ${r.number}: <strong>${setResult(r,e.snapshot.mode==='time')}</strong></li>`).join('')||'<li>Brak zapisanych serii.</li>'}</ul>${link(`exercise/${e.snapshot.exercise_id}`,'Historia i wykres','')}<details><summary>Parametry zapisane w sesji</summary>${prescriptionSummary(e.snapshot)}<p>${esc(e.snapshot.load.explanation)}</p><p>1RM: ${n(e.snapshot.rm)} kg · masa ciała: ${n(e.snapshot.body_weight)} kg</p></details></section>`).join('')}<div class="actions">${link(`interval-export/${w.id}`,'Wyślij do Intervals.icu','button')}${link('plans','Wybierz kolejny trening','button')}${link('settings','Eksportuj dane')}</div>`;
  }
  const e=w.exercises[w.current_position],p=e.snapshot,time=p.mode==='time',loadRow=p.load.series_loads?.[Math.min(e.sets.length,(p.load.series_loads?.length||1)-1)]||p.load;
  editingSet=drafts.selection(w.id,e.id);
  if(editingSet && !e.sets.some(r=>r.id===editingSet)) {drafts.remove(w.id,e.id,editingSet);drafts.select(w.id,e.id,null);editingSet=null;}
  const row=e.sets.find(r=>r.id===editingSet);let draft=drafts.get(w.id,e.id,editingSet||'new');
  if(!row&&draft&&e.sets.some(r=>r.id===draft.id)){drafts.remove(w.id,e.id);draft=null;}
  // Persisted sets survive reloads. Recall actual weights/reps, including zero;
  // US keeps its prescribed per-set weights. Drafts and edits take priority.
  const lastSet=e.sets.at(-1)??p.previous_results?.at(-1);
  const lastWeight=lastSet?.weight;
  const defaultWeight=p.load.series_loads?.length?loadRow.min??'':lastWeight??loadRow.min??(p.basis==='none'?'0':'');
  const values=draft||row||{weight:defaultWeight,reps:lastSet?.reps??p.reps_min??'',seconds:p.seconds??'',note:''};
  return head(p.name,`Ćwiczenie ${w.current_position+1} z ${w.exercises.length} · ${w.plan_name}`,'history')+`<section class="card workout-clock"><span>Czas treningu · razem z przerwami</span><output id="workout-timer" aria-live="off">00:00:00</output></section>${workoutOverview(w)}${workoutExercisePicker(w,e)}${w.body_weight==null?`<p class="warning">Brak masy ciała w kopii tej sesji. ${link('profile','Dodaj pomiar dla kolejnych sesji','')}.</p>`:''}<section class="card"><span class="badge">${p.added_during_workout?'Dodane w trakcie treningu':p.overridden?'Własne parametry planu':'Zalecenia fazy '+(p.parameter_code||p.phase_code||'')}</span>${prescriptionSummary(p)}${workoutVideo(p)}${photoView(state.exercises.find(x=>x.id===p.exercise_id))}<p><strong>Zalecany ciężar</strong></p><p id="load-explanation">${esc(p.load.explanation)}</p>${p.load.series_loads?p.load.series_loads.map(r=>`<p>Seria ${r.number}: ${esc(r.explanation)}</p>`).join(''):''}${p.end_goal?`<details><summary>Cel końcowy SM</summary><p>${esc(typeof p.end_goal==='string'?p.end_goal:p.end_goal.explanation)}</p></details>`:''}<details><summary>Uwagi i zapis obciążenia</summary><p>${esc(p.notes||'Brak danych')}</p><p>${esc(p.description||'Brak danych')}</p><p>${esc(p.load_notation||'Brak danych')}</p><p>1RM w sesji: ${n(p.rm)} kg${p.rm_date?' ('+esc(p.rm_date)+')':''}. Masa ciała: ${n(p.body_weight)} kg.</p></details></section><div class="grid"><section class="card"><div class="rest"><span>Odpoczynek</span><output id="rest-timer" aria-live="off">0:00</output>${button('stop-timer','Zatrzymaj','','secondary small')}</div><form id="set-form" data-form="set-save" data-draft-mode="${esc(editingSet||'new')}">${hidden('workout_id',w.id)}${hidden('exercise_id',e.id)}${hidden('id',row?.id||draft?.id||formSetId)}<h2>${row?'Edytuj serię '+row.number:'Seria '+(e.sets.length+1)}</h2><p class="set-exercise-name">${esc(p.name)}</p><div class="field"><label for="weight">Ciężar (kg)</label><div class="stepper"><input id="weight" name="weight" value="${esc(values.weight)}" required inputmode="decimal" autocomplete="off"></div><div class="step-buttons">${[-10,-5,-1,1,5,10].map(v=>button('adjust',`${v>0?'+':''}${v}`,`data-field="weight" data-delta="${v}" aria-label="Zmień ciężar o ${v} kg"`)).join('')}</div></div><div class="field"><label for="${time?'seconds':'reps'}">${time?'Czas (s)':'Powtórzenia'}</label><div class="stepper">${button('adjust','−',`data-field="${time?'seconds':'reps'}" data-delta="${time?-5:-1}" aria-label="Zmniejsz ${time?'czas':'powtórzenia'}"`)}<input id="${time?'seconds':'reps'}" name="${time?'seconds':'reps'}" type="number" min="0" step="1" value="${esc(time?values.seconds:values.reps)}" required inputmode="numeric">${button('adjust','+',`data-field="${time?'seconds':'reps'}" data-delta="${time?5:1}" aria-label="Zwiększ ${time?'czas':'powtórzenia'}"`)}</div></div>${textarea('note','Notatka (opcjonalnie)',values.note||'',500)}<div class="actions"><button type="submit">${row?'Zapisz poprawkę':'Zapisz serię'}</button>${row?button('cancel-edit','Anuluj edycję'):''}</div></form></section><section class="card"><h2>Bieżące serie</h2><ul class="set-list">${e.sets.map(r=>`<li><div><strong>${r.number}. ${setResult(r,time)}</strong></div><div class="actions">${button('edit-set','Edytuj',`data-id="${r.id}"`,'secondary small')}${button('delete-set','Usuń',`data-id="${r.id}"`,'danger small')}</div></li>`).join('')||'<li>Nie zapisano jeszcze serii.</li>'}</ul><h3>Ostatnie wyniki</h3>${p.previous_results?.length?`<ul class="list">${p.previous_results.map(r=>`<li><small>${esc(r.date)}</small><br>${setResult(r,time)}</li>`).join('')}</ul>`:'<p>To ćwiczenie nie ma jeszcze zapisanej historii.</p>'}</section></div><div class="card actions">${button('previous','← Poprzednie',w.current_position===0?'disabled':'')}${button('next','Następne →',w.current_position===w.exercises.length-1?'disabled':'')}${button('skip','Pomiń ćwiczenie')}${button('finish','Zakończ trening','','')}</div>`;
}
function exercisesView() {
  const list=state.exercises.filter(e=>!e.archived).sort((a,b)=>a.name.localeCompare(b.name,'pl'));
  return head('Ćwiczenia','Rekordy 1RM, historia i wykresy tego profilu.')+`<div class="actions">${link('exercise/new','Dodaj własne ćwiczenie','button')}</div><section class="card"><label for="exercise-search">Szukaj ćwiczenia</label><input id="exercise-search" type="search" placeholder="Nazwa lub kategoria" autocomplete="off"><ul class="list" id="exercise-list">${list.map(e=>{const rm=D.latest(state.rms,profile().id,D.today(),e.id);return `<li data-search="${esc((e.name+' '+e.category).toLocaleLowerCase('pl'))}"><div class="row"><div><strong>${esc(e.name)}</strong><br><small>${esc(e.category)} · ${e.mode==='time'?'Czas':'Powtórzenia'}${rm?' · 1RM '+n(rm.value)+' kg':''}</small></div>${link(`exercise/${e.id}`,'Historia i 1RM')}</div></li>`;}).join('')}</ul></section>`;
}
function progressChart(points,time) {
  if(!points.length) return '<p>To ćwiczenie nie ma jeszcze zapisanej historii.</p>';
  const minDate=Math.min(...points.map(p=>Date.parse(p.date))),maxDate=Math.max(...points.map(p=>Date.parse(p.date))),max=Math.max(1,...points.map(p=>p.value));
  const x=p=>maxDate===minDate?330:60+(Date.parse(p.date)-minDate)/(maxDate-minDate)*540,y=p=>205-p.value/max*165;
  return `<svg class="chart" viewBox="0 0 650 250" role="img" aria-label="${time?'Maksymalny czas':'Maksymalny ciężar'} w kolejnych sesjach"><title>Progres na podstawie ukończonych treningów</title>${Array.from({length:5},(_,i)=>{const yy=205-i*165/4;return `<line x1="60" y1="${yy}" x2="600" y2="${yy}"/><text x="50" y="${yy+4}" text-anchor="end">${n(max*i/4)}</text>`;}).join('')}<text x="60" y="22">${time?'s':'kg'}</text><polyline points="${points.map(p=>`${x(p)},${y(p)}`).join(' ')}"/>${points.map(p=>`<a href="#/workout/${esc(p.workout_id)}" aria-label="${esc(p.date)}: ${n(p.value)} ${time?'sekund':`kg, ${p.reps} powtórzeń`}"><circle cx="${x(p)}" cy="${y(p)}" r="6"><title>${esc(p.date)} · ${n(p.value)} ${time?'s':'kg × '+p.reps}</title></circle></a>`).join('')}<text x="60" y="237">${esc(points[0].date)}</text>${points.length>1?`<text x="600" y="237" text-anchor="end">${esc(points.at(-1).date)}</text>`:''}</svg><div class="table-wrap"><table><thead><tr><th>Data</th><th>${time?'Czas':'Maks. ciężar'}</th>${time?'':'<th>Powtórzenia</th>'}<th>Sesja</th></tr></thead><tbody>${points.map(p=>`<tr><td>${esc(p.date)}</td><td>${n(p.value)} ${time?'s':'kg'}</td>${time?'':`<td>${p.reps}</td>`}<td>${link(`workout/${p.workout_id}`,'Zobacz','')}</td></tr>`).join('')}</tbody></table></div>`;
}
function exerciseView(id) {
  const ex=D.byId(state.exercises,id),rms=state.rms.filter(r=>r.profile_id===profile().id&&r.exercise_id===id).sort((a,b)=>b.date.localeCompare(a.date)),points=D.exerciseProgress(state,profile().id,id),time=ex.mode==='time';
  const history=state.workouts.filter(w=>w.profile_id===profile().id && w.exercises.some(e=>e.snapshot.exercise_id===id&&e.sets.length)).sort((a,b)=>b.training_date.localeCompare(a.training_date)||b.started_at.localeCompare(a.started_at));
  return head(ex.name,ex.category,'exercises')+`${ex.is_custom?'<p><span class="badge">Ćwiczenie własne</span></p>':''}${ex.archived?'<p class="info">Ćwiczenie usunięto z aktywnej bazy. Jego dane są zachowane dla istniejących planów i historii.</p>':''}<div class="actions">${link(`exercise/${ex.id}/edit`,'Edytuj ćwiczenie')}${ex.is_custom===true&&!ex.archived?button('delete-exercise','Usuń ćwiczenie',`data-id="${esc(ex.id)}"`,'danger'):''}</div><section class="card">${videoLink(ex.video_url)}${photoView(ex)}<p>${esc(ex.description||'Brak danych')}</p><p><strong>Zapis obciążenia:</strong> ${esc(ex.load_notation||'Brak danych')}</p></section>${muscleEditor(ex,{esc,select,field,hidden})}<section class="card" id="progress-chart"><h2>${time?'Progres czasu':'Progres maksymalnego ciężaru'}</h2><p class="muted">Jeden najlepszy wynik z każdej ukończonej sesji aktywnego profilu.${time?'':' Liczba powtórzeń daje kontekst obciążenia.'}</p>${progressChart(points,time)}</section>${!time?`<div class="grid"><form class="card" data-form="rm">${hidden('exercise_id',id)}<h2>Zapisz 1RM</h2><p>Serie treningowe nie zmieniają tej wartości automatycznie.</p>${field('date','Data',D.today(),'required','date')}${field('value','1RM (kg)','','required inputmode="decimal"')}<button type="submit">Zapisz ręczny 1RM</button></form><form class="card" data-form="estimate">${hidden('exercise_id',id)}<h2>Szacowanie 1RM · tabela 13.7</h2>${field('source_weight','Ciężar próby (kg)','','required inputmode="decimal"')}${select('source_reps','Powtórzenia próby',[4,5,6,7,8,9,10].map(v=>[v,v]),6)}${field('date','Data próby',D.today(),'required','date')}<button type="submit" class="secondary">Oblicz i sprawdź</button><div id="estimate-result"></div></form></div><section class="card"><h2>Historia 1RM</h2><ul class="list">${rms.map(r=>`<li>${esc(r.date)} · <strong>${n(r.value)} kg</strong> · ${r.is_estimated?'szacowany (próba '+n(r.source_weight)+' kg × '+r.source_reps+')':'wpis ręczny'}</li>`).join('')||'<li>Brak zapisanych wartości 1RM.</li>'}</ul></section>`:''}<section class="card"><h2>Historia ćwiczenia</h2>${history.length?history.map(w=>`<div class="phase-option"><h3>${esc(w.training_date)} · ${esc(w.plan_name)}</h3><small>${w.status==='active'?'W trakcie':'Zakończony'}</small><ul class="list">${w.exercises.filter(e=>e.snapshot.exercise_id===id).flatMap(e=>e.sets.map(r=>`<li>${r.number}. ${setResult(r,e.snapshot.mode==='time')}</li>`)).join('')}</ul>${link(`workout/${w.id}`,'Otwórz sesję','')}</div>`).join(''):'<p>To ćwiczenie nie ma jeszcze zapisanej historii.</p>'}</section>`;
}
// Saved credentials use separate device storage, never the training state or backups.
const intervalAccounts=new Map();
function restoreIntervalAccounts() {
  for(const p of state.profiles){try{const saved=ICA.loadAccount(p.id);if(saved)intervalAccounts.set(p.id,{id:saved.id,name:saved.name,api:ICU.client(saved.key),remembered:true});}catch{}}
}
window.addEventListener('storage',event=>{
  if(!state||event.key!==null&&!event.key.startsWith(ICA.KEY_PREFIX))return;
  for(const [pid,account] of intervalAccounts)if(account.remembered&&(event.key===null||event.key===ICA.KEY_PREFIX+pid))intervalAccounts.delete(pid);
  restoreIntervalAccounts();if(['settings','interval-export'].includes(route()[0]))render();
});
let intervalChoices=[];
function intervalConnectionView() {
  const account=profile()&&intervalAccounts.get(profile().id);
  return `<section class="card"><h2>Intervals.icu</h2>${profile()?`<p>Połączenie dotyczy profilu <strong>${esc(profile().name)}</strong> na tym urządzeniu.</p>${account?`<p>Połączono: <strong>${esc(account.name)}</strong> (${esc(account.id)}).</p><p>${account.remembered?'Klucz zapamiętany na tym urządzeniu. Połączenie będzie dostępne po ponownym otwarciu aplikacji.':'Połączenie tylko w tej karcie, do odświeżenia lub zamknięcia.'}</p>${button('icu-disconnect','Rozłącz i usuń klucz')}`:`<form data-form="icu-connect"><p>Otwórz <a href="https://intervals.icu/settings" target="_blank" rel="noopener noreferrer">ustawienia Intervals.icu — klucz API ↗</a>, przewiń do sekcji Developer Settings na dole strony i wygeneruj lub skopiuj osobisty klucz API. Klucz daje dostęp do Twojego konta — wpisz go tylko na swoim urządzeniu. Nie używaj hasła do konta.</p><label for="icu-key">Osobisty klucz API</label><input id="icu-key" name="api_key" type="password" required autocomplete="off" spellcheck="false"><label class="release-choice"><input type="checkbox" name="remember_key"> Zapamiętaj klucz na tym urządzeniu</label><p>Bez zaznaczenia klucz działa do odświeżenia lub zamknięcia karty. Zaznaczaj tylko na własnym urządzeniu: zapisany klucz jest dostępny dla osób mających dostęp do tej przeglądarki. Klucz nie trafia do kopii JSON ani na nasz hosting.</p><button type="submit">Połącz i sprawdź konto</button></form>`}`:'<p>Najpierw wybierz lub utwórz profil.</p>'}</section>`;
}
function intervalExportView(id) {
  const w=owns(D.byId(state.workouts,id));if(w.status!=='completed')throw Error('Najpierw zakończ trening.');
  const account=intervalAccounts.get(profile().id);
  const receipt=state.intervalExports?.find(r=>r.workout_id===w.id&&r.athlete_id===account?.id);
  return head('Wyślij do Intervals.icu',w.plan_name,`workout/${w.id}`)+`<section class="card">${account?`<p>Konto docelowe: <strong>${esc(account.name)}</strong> (${esc(account.id)}).</p>${receipt?.status==='pending'?`<p class="warning">Poprzednia próba nie ma lokalnego potwierdzenia. Sprawdź konto Intervals.icu — wpis mógł zostać zapisany. Nie wysyłaj ponownie bez sprawdzenia.</p>${button('icu-reset','Sprawdziłem konto — odblokuj wybór',`data-id="${esc(w.id)}"`)}`:receipt?`<p class="info">Ten trening był już wysłany na to konto (${esc(receipt.mode==='note'?'notatka':receipt.mode==='new'?'nowa aktywność':'komentarz do aktywności')}). Ponowna wysyłka jest zablokowana, aby uniknąć duplikatów.</p>`:`<form data-form="icu-export">${hidden('workout_id',w.id)}${select('export_type','Co wysłać?',[['note','Notatka w kalendarzu'],['strength','Trening siłowy']],'note')}<div id="icu-strength" hidden>${select('strength_mode','Sposób zapisu treningu',[['existing','Dopisz do istniejącej aktywności'],['new','Utwórz nową aktywność']],'existing')}<div id="icu-existing"><p>Pobierz aktywności z dnia ${esc(w.training_date)} i wybierz właściwą. Podsumowanie dodamy jako komentarz; dotychczasowy opis, tętno i czas pozostaną zachowane. Część aktywności z Garmin/Strava może być niedostępna przez ograniczenia API.</p>${button('icu-load','Pobierz aktywności z tego dnia',`data-id="${esc(w.id)}"`)}${select('activity_id','Istniejąca aktywność',[['','Najpierw pobierz listę']],'')}</div><div id="icu-new" hidden><p class="warning">Jeśli Garmin lub inny zegarek prześle ten sam trening, w Intervals.icu mogą powstać dwie aktywności i podwójne statystyki. Aby tego uniknąć, wybierz dopisanie do istniejącej aktywności.</p><label><input type="checkbox" name="duplicate_ack"> Rozumiem ryzyko duplikatu i chcę utworzyć nowy trening.</label></div></div><h2>Podgląd wysyłanego podsumowania</h2><pre class="icu-summary">${esc(ICU.summary(w))}</pre><p id="icu-export-help">Powstanie notatka w kalendarzu, bez tworzenia aktywności.</p><button type="submit">Wyślij podsumowanie</button></form>`}`:`<p>Najpierw połącz konto w Ustawieniach. Możesz opcjonalnie zapamiętać klucz na tym urządzeniu.</p>${link('settings','Połącz konto Intervals.icu')}`}</section>`;
}
function syncIntervalFields() {
  const form=$('[data-form=icu-export]');if(!form)return;
  const strength=form.elements.export_type.value==='strength',existing=form.elements.strength_mode.value==='existing';
  $('#icu-strength').hidden=!strength;$('#icu-existing').hidden=!existing;$('#icu-new').hidden=existing;
  form.elements.activity_id.required=strength&&existing;form.elements.duplicate_ack.required=strength&&!existing;
  $('#icu-export-help').textContent=!strength?'Powstanie notatka w kalendarzu, bez tworzenia aktywności.':existing?'Podsumowanie zostanie dodane jako komentarz do wybranej aktywności.':'Powstanie wykonany trening siłowy z datą i czasem sesji; bez wymyślonych pomiarów tętna, kalorii ani TSS.';
}
function settingsView() {
  return head('Ustawienia','Kopie zapasowe i informacje o zapisie danych.')+intervalConnectionView()+muscleConfigView(state,{field})+`<section class="card"><h2>Twoje dane są na tym urządzeniu</h2><p>Aplikacja nie wysyła treningów na serwer. Profile są lokalne — telefon, komputer i różne przeglądarki mają oddzielne bazy. Nie ma kont ani podglądu danych innych osób przez administratora.</p><p class="warning">Wyczyszczenie danych witryny, tryb prywatny albo utrata urządzenia mogą usunąć historię. Regularnie pobieraj kopię JSON i przechowuj ją poza tą przeglądarką.</p><p>Ostatni pobrany eksport: <strong>${state.lastExportAt?esc(new Date(state.lastExportAt).toLocaleString('pl-PL')):'brak'}</strong>. Zapisz pobrany plik w bezpiecznym miejscu.</p><div class="actions">${button('export-all','Eksportuj wszystko · JSON','','')}${button('export-profile','Eksportuj aktywny profil',profile()?'':'disabled')}${button('export-csv','Wyniki profilu · CSV',profile()?'':'disabled')}</div></section><section class="card"><h2>Importuj kopię zapasową</h2><p>Obsługiwane: kopia JSON tej aplikacji oraz eksport JSON wersji Django (schema 2). CSV służy do analizy wyników, nie do odtwarzania danych.</p><p>Import dodaje nowe profile z dopiskiem „(import)”. Obecne dane pozostają zachowane. Ponowny import dokładnie tego samego pliku jest blokowany; import nie scala zmian między urządzeniami.</p><label for="import-file">Wybierz plik JSON (do 20 MB)</label><input id="import-file" type="file" accept="application/json,.json"><div id="import-preview"></div></section><section class="card"><h2>Praca offline i aktualizacje</h2><p id="storage-info">Sprawdzanie miejsca…</p><div class="actions">${button('persist','Poproś o trwałe przechowywanie')}${button('install','Zainstaluj aplikację','hidden')}${button('update','Sprawdź aktualizację')}${button('apply-update','Zastosuj nową wersję',registration?.waiting?'':'hidden')}</div><p>Najpierw otwórz aplikację online i zaczekaj na komunikat „Gotowa offline”. Potem wszystkie ekrany i zapis treningów działają bez sieci. Połączenie nie uruchamia synchronizacji danych.</p><p>Zmiana domeny lub przeglądarki wymaga eksportu i importu. Instalacja PWA również nie zastępuje kopii zapasowej.</p></section><section class="card"><h2>Dane DEMO</h2><p>Osobny profil z przykładowym planem, masą i 1RM. Liczby DEMO nie są zaleceniami Joe Friela.</p>${button('demo','Dodaj profil DEMO')}</section>`;
}
async function render() {
  if(!state) return;
  if(stopCamera)closeNutritionCamera();
  const token=++routeToken;profileBar();
  const r=route(),screen=r[0]||'start';
  try {
    if(!profile() && !['profiles','profile','settings','installation'].includes(screen)) app.innerHTML=emptyProfile();
    else if(screen==='start') app.innerHTML=startView();
    else if(screen==='profiles') app.innerHTML=profilesView();
    else if(screen==='profile') app.innerHTML=r[1]==='new'?profileForm():r[1]==='edit'&&profile()?profileForm(true):profile()?profileView():emptyProfile();
    else if(screen==='calendar') {preparedSchedule=null;app.innerHTML=calendarView(state,r,{esc,link,button,field,select,textarea,hidden,head});}
    else if(screen==='nutrition'){
      const needsReadyRecipes=(r[2]==='recipes'&&['catalog','shopping'].includes(r[3]))||(r[2]==='journal'&&r[3]==='ready-recipe');
      const [catalog,readyRecipes]=await Promise.all([loadFoodCatalog(),needsReadyRecipes?loadReadyRecipes():[]]);
      if(token!==routeToken)return;
      app.innerHTML=nutritionView(state,r,catalog,{esc,link,button,field,select,textarea,hidden,head},readyRecipes);
    }
    else if(screen==='plans') app.innerHTML=plansView();
    else if(screen==='ai-training') app.innerHTML=aiTrainingView();
    else if(screen==='plan') app.innerHTML=r[1]==='custom'?customPlanNewView():r[1]==='new'?planNewView(r[2]):r[2]==='add'?planAddView(r[1]):r[2]==='item'?itemEditView(r[1],r[3]):planView(r[1]);
    else if(screen==='history') app.innerHTML=historyView();
    else if(screen==='interval-export') app.innerHTML=intervalExportView(r[1]);
    else if(screen==='workout') app.innerHTML=workoutView(r[1]);
    else if(screen==='exercises') app.innerHTML=exercisesView();
    else if(screen==='exercise') app.innerHTML=r[1]==='new'?exerciseNewView(r[2],null,r[3]):r[2]==='edit'?exerciseNewView(null,r[1]):exerciseView(r[1]);
    else if(screen==='installation') app.innerHTML=installationView();
    else if(screen==='settings') {app.innerHTML=settingsView();preparedImport=null;storageInfo(token);if(installPrompt)$('[data-action=install]').hidden=false;}
    else app.innerHTML=head('Nie znaleziono strony')+link('start','Wróć na start');
    document.title=(app.querySelector('h1')?.textContent||'Trening')+' · Siła na trasę';
    syncCustomFields();syncIntervalFields();tick();
  } catch(error) {app.innerHTML=head('Nie można otworzyć widoku')+`<p class="warning">${esc(error.message)}</p>`+link('start','Wróć na start');}
}
function rememberDraft() {const form=$('#set-form');if(form)drafts.save(Object.fromEntries(new FormData(form)),form.dataset.draftMode||'new');}
let foodCatalogPromise,readyRecipesPromise;
function loadReadyRecipes(){
  return readyRecipesPromise??=fetch('./recipe-catalog.json').then(async response=>{
    if(!response.ok)throw Error('Nie można wczytać gotowych dań.');
    const data=await response.json();
    if(data.format!=='sila-na-trase-recipe-catalog-v1'||!Array.isArray(data.recipes))throw Error('Niepoprawny katalog gotowych dań.');
    return data.recipes;
  }).catch(error=>{readyRecipesPromise=null;throw error;});
}
const searchFoodFacts=createFoodFacts(), pendingFoodFacts=new Map();
let stopCamera,preparedMenu;
function closeNutritionCamera(){
  stopCamera?.();stopCamera=null;
  const container=$('#nutrition-camera');if(container)container.hidden=true;
}
function loadFoodCatalog(){
  return foodCatalogPromise??=fetch('./food-catalog.json').then(response=>{
    if(!response.ok)throw Error('Nie można wczytać katalogu produktów.');
    return response.json();
  }).catch(error=>{foodCatalogPromise=null;throw error;});
}
async function showRecipeProducts(input){
  const fieldset=input.closest('fieldset'),results=fieldset.querySelector('[data-recipe-results]');
  const status=results.querySelector('[role=status]'),list=results.querySelector('ul'),query=input.value;
  results.hidden=false;
  fieldset.querySelector('[data-recipe-browse]').setAttribute('aria-expanded','true');
  status.textContent='Wyszukiwanie…';
  list.replaceChildren();
  try{
    const catalog=await loadFoodCatalog();
    if(!input.isConnected||input.value!==query||results.hidden)return;
    const products=N.findProducts(state,catalog,query);
    list.replaceChildren(...products.slice(0,12).map(product=>{
      const item=document.createElement('li'),pick=document.createElement('button');
      pick.type='button';pick.className='secondary';pick.dataset.recipePick=product.id;
      pick.textContent=[product.name,product.manufacturer,product.source].filter(Boolean).join(' · ');
      item.append(pick);return item;
    }));
    status.textContent=products.length>12?`Wyniki: ${products.length}. Wpisz fragment nazwy, aby zawęzić listę.`
      :products.length?'Wybierz produkt z listy.':'Brak pasujących produktów.';
  }catch(error){status.textContent=error.message;}
}
async function submitNutrition(action,values,form){
  const day=route()[1]||D.today(),path=`nutrition/${day}`;
  if(action==='ready-search'){
    go(readyRecipePath(day,values.tag,values.query.trim(),values.meal));
    return;
  }
  if(action==='shopping'){
    const data=new FormData(form),ready=await loadReadyRecipes(),output=$('#nutrition-shopping-result');
    if(!form.isConnected)return;
    const selections=['own','ready'].flatMap(kind=>data.getAll(kind).map(id=>({
      recipe:kind==='own'?N.owned(state,'recipes',id):D.byId(ready,id),servings:data.get(`portions_${kind}_${id}`),
    })));
    const list=N.shoppingList(selections);
    const unitLabel={g:'g',ml:'ml',piece:'szt.',serving:'porcji',tsp:'łyżeczki',tbsp:'łyżki',cup:'szklanki'};
    const amount=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2});
    output.innerHTML=`<h2>Produkty do kupienia</h2><ul class="list">${list.map(item=>`<li><label><input type="checkbox"> ${esc(item.name)} · <strong>${amount.format(item.amount)} ${esc(unitLabel[item.unit]??item.unit)}</strong></label></li>`).join('')}</ul>`;
    output.hidden=false;
    output.scrollIntoView({block:'start'});
    return;
  }
  if(action==='date'){go(`nutrition/${D.date(values.date)}`);return;}
  if(action==='search'||action==='product-page'){
    const section=values.section==='favorites'?'favorites':'products';
    const order=['recent','frequent','favorite'].includes(values.order)?values.order:'name';
    const page=action==='product-page'?D.integer(values.page,'Numer strony',1):1;
    go(productListPath(day,section,values.query.trim(),order,page,values.letter,values.category));
    return;
  }
  if(action==='journal-search'){
    go(`${path}/journal/search/${encodeURIComponent(values.meal_type)}/${encodeURIComponent(values.query.trim()||' ')}`);
    return;
  }
  if(action==='estimate'){
    const result=N.estimateEnergy(values);
    $('#nutrition-estimate').textContent=`BMR: ${Math.round(result.bmr)} kcal · TDEE: ${Math.round(result.tdee)} kcal · cel szacunkowy: ${Math.round(result.calculated)} kcal.`;
    return;
  }
  if(action==='range'){
    N.nutritionStatistics(state,values.start,values.end);
    go(`${path}/stats/${values.start}/${values.end}/${encodeURIComponent(values.metric)}`);
    return;
  }
  if(action==='csv'){
    download(N.nutritionCSV(state,values.start,values.end),'text/csv;charset=utf-8',`zywienie-${values.start}-${values.end}.csv`);
    return;
  }
  if(action==='ai-prompt'){
    $('#nutrition-prompt').value=menuPrompt(values);
    return;
  }
  if(action==='ai-preview'){
    preparedMenu=null;
    const preview=$('#nutrition-ai-preview');
    preview.textContent='';
    try{
      const source=values.json.trim();
      if(!source&&values.file?.size>MAX_MENU_BYTES)throw Error('Maksymalny rozmiar jadłospisu to 1 MB.');
      const plan=parseMenu(source||(values.file?.size?await values.file.text():''));
      const start=D.date(values.date),profileId=values.profile_id;
      if(!state.profiles.some(p=>p.id===profileId))throw Error('Wybierz profil.');
      const catalog=await loadFoodCatalog();
      if(!form.isConnected)return;
      preparedMenu={plan,start,profileId};
      preview.innerHTML=menuPreview(state,catalog,plan,{start,profileId},{esc,link,hidden});
    }catch(error){preview.innerHTML=`<p class="warning">${esc(error.message)}</p>`;}
    return;
  }
  if(action==='ai-import'){
    if(!preparedMenu)throw Error('Ponownie sprawdź podgląd jadłospisu.');
    const {plan,start,profileId}=preparedMenu,catalog=await loadFoodCatalog(),products=new Map(),selected=new Set();
    for(const [key,value] of Object.entries(values)){
      if(/^day_\d+$/.test(key))selected.add(Number(key.slice(4)));
      if(key.startsWith('match_')&&value)products.set(key.slice(6),`[${value}]`);
    }
    for(const [key,value] of Object.entries(values))if(key.startsWith('manual_')&&value.trim())products.set(key.slice(7),value.trim());
    const result=await commit(s=>applyMenu(s,catalog,plan,{start,profileId,selected,products,saveRecipes:Boolean(values.recipes),keepMenu:Boolean(values.keep)}));
    preparedMenu=null;
    $('#nutrition-ai-preview').innerHTML=`<p class="info">Zapisano ${result.count} zaplanowanych wpisów. Do dopasowania: ${result.unmatched}.</p>${profileId===state.activeProfileId?link(`nutrition/${C.shift(start,Math.min(...selected)-1)}`,'Otwórz dziennik'):'<p>Przełącz profil, aby zobaczyć jego dziennik.</p>'}`;
    return;
  }
  if(action==='online'){
    closeNutritionCamera();
    const results=$('#nutrition-online-results'),query=values.query.trim();
    results.textContent='Wyszukiwanie…';
    pendingFoodFacts.clear();
    try{
      const catalog=await loadFoodCatalog();
      const local=/^\d+$/.test(query)?N.findProducts(state,catalog,query).filter(p=>p.barcode===query):[];
      if(!local.length&&!navigator.onLine)throw Error('Brak internetu. Wyszukiwanie online jest niedostępne.');
      const found=local.length?local:await searchFoodFacts(query);
      if(!results.isConnected)return;
      if(!local.length)for(const p of found)pendingFoodFacts.set(p.barcode,p);
      results.innerHTML=onlineResults(found,day,query,{esc,field,hidden,link,select},Boolean(local.length));
    }catch(error){
      results.innerHTML=`<p class="warning">${esc(error.message)}</p>`+onlineResults([],day,query,{esc,link});
    }
    return;
  }
  if(action==='entry-delete'&&!confirm('Usunąć ten wpis z dziennika?'))return;
  if(action==='archive'&&!confirm('Zarchiwizować produkt? Zapisane wpisy zachowają jego wartości.'))return;
  const profileId=profile().id;
  const readyEntry=action==='entry'&&!values.id&&values.kind==='recipe'&&values.source_id?.startsWith('ready:');
  const [catalog,readyRecipes]=await Promise.all([loadFoodCatalog(),action==='recipe-copy-ready'||readyEntry?loadReadyRecipes():[]]);
  const result=await commit(s=>{
    if(s.activeProfileId!==profileId)throw Error('Profil został zmieniony. Spróbuj ponownie.');
    if(action==='product')return N.saveProduct(s,values,values.id);
    if(action==='online-save'){
      const saved=pendingFoodFacts.get(values.barcode);
      if(!saved)throw Error('Wyszukaj produkt ponownie.');
      const units=saved.base_unit===values.base_unit?saved.units:{};
      return N.saveProduct(s,{...values,source:saved.source,external_id:saved.external_id,units,default_amount:saved.base_unit===values.base_unit?saved.default_amount:100});
    }
    if(action==='favorite')return N.favorite(s,values.kind,values.id);
    if(action==='archive')return N.archiveProduct(s,values.id);
    if(action==='meal-type')return N.addMealType(s,values.name);
    if(action==='meal-consumed')return N.consumeMeal(s,values.date,values.meal_type);
    if(action==='goal')return N.saveGoal(s,values);
    if(action==='day-type')return N.assignDayType(s,values.date,values.day_type);
    if(action==='copy')return N.copyEntries(s,values);
    if(action==='entry-status')return N.saveEntry(s,{status:values.status},null,values.id);
    if(action==='entry-delete')return N.remove(s,'entries',values.id);
    if(action==='resolve'){
      const row=N.owned(s,'entries',values.id);
      if(!row.snapshot.needs_product)throw Error('Składnik został już dopasowany.');
      const product=N.resolveIngredient(s,catalog,values.product);
      return N.saveEntry(s,{source_id:product.id},N.productSnapshot(product),values.id);
    }
    if(action==='entry'){
      const snapshot=values.id?null:values.kind==='recipe'
        ?N.recipeSnapshot(readyEntry?N.resolveReadyRecipe(s,catalog,D.byId(readyRecipes,values.source_id.slice('ready:'.length))):N.owned(s,'recipes',values.source_id))
        :N.productSnapshot(N.sourceProduct(s,catalog,values.source_id));
      return N.saveEntry(s,values,snapshot,values.id);
    }
    if(action==='recipe-copy-ready'){
      const recipe=N.resolveReadyRecipe(s,catalog,D.byId(readyRecipes,values.id));
      return N.saveRecipe(s,recipe,recipe.ingredients);
    }
    if(action==='recipe'){
      const prior=values.id?N.owned(s,'recipes',values.id):null;
      const ingredients=values.from_meal?N.ingredientsFromMeal(s,values.date,values.from_meal)
        :Object.entries(values).filter(([key,value])=>/^ingredient_\d+$/.test(key)&&value.trim()).map(([key,name])=>{
          const suffix=key.slice('ingredient_'.length),amount=values['quantity_'+suffix],unit=values['unit_'+suffix];
          const old=prior?.ingredients.find(i=>String(i.source_id??'')===values['previous_'+suffix]&&i.name===name.trim());
          const chosen=values['chosen_'+suffix];
          if(chosen||!old){
            const product=chosen?N.sourceProduct(s,catalog,chosen):N.resolveIngredient(s,catalog,name);
            return N.ingredientFromProduct(product,amount,unit);
          }
          const numeric=N.quantity(amount,'Ilość składnika',{min:0.000001});
          const calculated=N.calculateEntry(old.snapshot,numeric,unit);
          return {...old,amount:numeric,unit,values:calculated.values,grams:calculated.grams};
        });
      return N.saveRecipe(s,values,ingredients,values.id);
    }
    if(action==='batch'){
      const selected=Object.entries(values).filter(([key,value])=>/^amount_\d+$/.test(key)&&value.trim());
      if(!selected.length)throw Error('Wpisz ilość co najmniej jednego produktu.');
      return selected.map(([key,amount])=>{
        const product=N.sourceProduct(s,catalog,values[key.replace('amount_','product_')]);
        return N.saveEntry(s,{...values,amount,unit:product.base_unit,source_id:product.id},N.productSnapshot(product));
      });
    }
    throw Error('Nieznana czynność żywieniowa.');
  });
  if(action==='product'||action==='online-save')go(`${path}/products/results/${encodeURIComponent(result.name)}`);
  else if(action==='recipe')go(`${path}/recipes`);
  else if(action==='recipe-copy-ready')go(`${path}/recipes/edit/${result.id}`);
  else if(action==='resolve')go(`nutrition/${result.date}/journal`);
  else if(action==='entry'||action==='batch'||action==='copy')go(`nutrition/${values.date??values.to}/journal`);
  else await render();
}
let workoutScrollFrame;
function scrollWorkoutHeading() {
  cancelAnimationFrame(workoutScrollFrame);
  const heading=app.querySelector('.heading h1');
  workoutScrollFrame=requestAnimationFrame(()=>{
    if(!heading?.isConnected||!$('#set-form'))return;
    let offset=12;
    for(const element of document.querySelectorAll('.topbar, aside')) {
      const style=getComputedStyle(element);
      if(['fixed','sticky'].includes(style.position)&&style.top!=='auto')offset=Math.max(offset,parseFloat(style.top)+element.getBoundingClientRect().height+12);
    }
    heading.style.scrollMarginTop=`${offset}px`;
    heading.scrollIntoView({block:'start',inline:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });
}
function tick() {
  const clock=$('#workout-timer'),session=state.workouts.find(x=>x.id===route()[1]);
  if(clock&&session){const elapsed=Math.max(0,Math.floor((Date.now()-Date.parse(session.started_at))/1000));clock.value=[Math.floor(elapsed/3600),Math.floor(elapsed/60)%60,elapsed%60].map(v=>String(v).padStart(2,'0')).join(':');}
  const timer=$('#rest-timer');if(!timer)return;
  const w=state.workouts.find(x=>x.id===route()[1]),seconds=Math.max(0,Math.ceil(((w?.rest_until||0)-Date.now())/1000));timer.value=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}
async function storageInfo(token) {
  const estimate=await navigator.storage?.estimate?.(),persisted=await navigator.storage?.persisted?.();
  if(token!==routeToken || !$('#storage-info'))return;
  $('#storage-info').textContent=`${estimate?`Zajęte miejsce witryny: ${(estimate.usage/1024/1024).toFixed(1)} MB. `:''}Trwałe przechowywanie: ${persisted?'przyznane':'nieprzyznane / niedostępne'}. Decyzję podejmuje przeglądarka. Kopia JSON jest nadal potrzebna.`;
}
function download(body,type,name) {
  const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
document.addEventListener('submit',async event=>{
  const form=event.target.closest('form[data-form]');if(!form)return;event.preventDefault();if(saving)return;
  const values=Object.fromEntries(new FormData(form)),kind=form.dataset.form;
  if(kind==='set-save' && Date.now()-lastSetAt<500)return;
  saving=true;clearNotice();const submit=form.querySelector('button[type=submit]');if(submit)submit.disabled=true;
  try {
    if(kind.startsWith('nutrition-'))await submitNutrition(kind.slice('nutrition-'.length),values,form);
    else if(kind==='muscle-assignments') {
      const rows=Object.keys(M.GROUPS).filter(id=>values['muscle-'+id]).map(group=>({group,role:values['muscle-'+group],weight:values['muscle-weight-'+group]===''?null:Number(values['muscle-weight-'+group])}));
      await commit(s=>{const ex=D.byId(s.exercises,values.exercise_id);ex.muscles=M.assignments(rows);ex.muscle_options=M.options({unilateral:form.elements.unilateral.checked,count:values['muscle-count']});});render();notice('Zapisano przypisania dla kolejnych treningów.');
    }
    else if(kind==='muscle-config') {
      const config={weights:Object.fromEntries(Object.keys(M.ROLES).map(id=>[id,Number(values['role-'+id])])),...Object.fromEntries(['medium','high','referenceReps','referenceSeconds','referenceTempo','referenceIntensity'].map(k=>[k,Number(values[k])]))};
      await commit(s=>s.muscle_config=M.validateConfig(config));render();notice('Zapisano kalibrację kolejnych map.');
    }
    else if(kind==='calendar-add') {await commit(s=>C.add(s,values));go(`calendar/${values.date}/${route()[2]||'month'}`);render();notice('Trening zaplanowany.');}
    else if(kind==='calendar-edit') {await commit(s=>C.edit(s,values.id,{...values,cancelled:form.elements.cancelled.checked}));go(`calendar/${values.date}/${route()[2]||'month'}`);render();notice('Zapisano zmiany.');}
    else if(kind==='calendar-copy') {await commit(s=>C.copy(s,values.id,values.date));go(`calendar/${values.date}/${route()[2]||'month'}`);render();notice('Skopiowano trening.');}
    else if(kind==='calendar-phase') {
      const rows=C.preview(state,{date:values.date,weeks:values.weeks,days:Object.fromEntries(Array.from({length:7},(_,i)=>[i,values['day'+i]]))});
      preparedSchedule={profileId:profile().id,revision:state.revision,rows:rows.map(r=>({...r,time:values.time}))};
      $('#calendar-preview').innerHTML=`<h3>Podgląd · ${rows.length} treningów</h3><ul>${rows.map(r=>`<li>${r.date} ${esc(values.time)} · ${esc(D.byId(state.plans,r.plan_id).name)}</li>`).join('')}</ul>${button('calendar-save-phase','Zapisz harmonogram')}`;
    }
    else if(kind==='ai-prompt') {
      const prompt=trainingPrompt(values.ai_goal,values.ai_basis);
      const output=$('#ai-prompt-text');
      output.value=prompt;
      $('#ai-prompt-result').hidden=false;
      const copying=navigator.clipboard?.writeText(prompt).catch(()=>false);
      window.open('https://chatgpt.com/','_blank','noopener,noreferrer');
      notice(copying&&await copying!==false?'Skopiowano prompt. Wklej go do ChatGPT.':'Skopiuj gotowy prompt i wklej go do ChatGPT.');
    }
    else if(kind==='ai-preview') {
      preparedPhase=null;
      const preview=$('#ai-preview');
      preview.textContent='';
      const pid=profile().id,file=values.ai_file;
      let phase,draft,before,result;
      try {
        const pasted=values.ai_json.trim();
        if(!pasted&&file?.size>MAX_PHASE_SIZE)throw Error('Plik treningu AI może mieć maksymalnie 1 MB.');
        phase=parseTrainingPhase(pasted||(file?.size?await file.text():''));
        draft=D.clone(state);
        before=draft.exercises.length;
        result=importTrainingPhase(draft,pid,phase);
      } catch(error) {
        preview.innerHTML=`<p class="warning">${esc(error.message)}</p>`;
        return;
      }
      if(!form.isConnected)return;
      preparedPhase={pid,phase};
      preview.innerHTML=`<h3>${esc(result.name)} · liczba tygodni: ${result.weeks}</h3>
        <p>Plany: ${result.plans.length} · nowe ćwiczenia: ${draft.exercises.length-before}</p>
        ${result.plans.map(plan=>`<details><summary>${esc(plan.name)} · ćwiczeń: ${plan.items.length}</summary><ul class="list">${plan.items.map(({exercise_id,prescription:p})=>`<li><strong>${esc(D.byId(draft.exercises,exercise_id).name)}</strong>${prescriptionSummary(p)}</li>`).join('')}</ul></details>`).join('')}
        ${button('ai-import','Zapisz fazę w swoich planach','','')}`;
    }
    else if(kind==='icu-connect') {
      const pid=profile().id,api=ICU.client(values.api_key),account=await api('/athlete/0');
      if(!account?.id)throw Error('Nie udało się potwierdzić konta.');
      const connected={id:String(account.id),name:account.name||String(account.id),api,remembered:false};
      let storageFailed=false;
      try{if(values.remember_key){ICA.saveAccount(pid,{...connected,key:values.api_key.trim()});connected.remembered=true;}else ICA.removeAccount(pid);}catch{storageFailed=true;}
      intervalAccounts.set(pid,connected);form.reset();render();notice(storageFailed?'Połączono na czas działania karty, ale przeglądarka nie pozwoliła zmienić zapisu klucza. Sprawdź uprawnienia pamięci witryny.':connected.remembered?'Połączono z Intervals.icu i zapamiętano klucz na tym urządzeniu.':'Połączono z Intervals.icu na czas działania karty.',storageFailed);
    }
    else if(kind==='icu-export') {
      const w=owns(D.byId(state.workouts,values.workout_id)),account=intervalAccounts.get(profile().id);
      if(!account)throw Error('Połącz konto w Ustawieniach.');
      const mode=values.export_type==='note'?'note':values.strength_mode;
      if(!['note','new','existing'].includes(mode))throw Error('Wybierz sposób eksportu.');
      if(mode==='new'&&!values.duplicate_ack)throw Error('Potwierdź ryzyko duplikatu z zegarkiem.');
      if(!confirm(`Wysłać podsumowanie na konto ${account.name} (${account.id}) jako ${mode==='note'?'notatkę':mode==='new'?'nowy trening siłowy':'komentarz do wybranej aktywności'}?`))return;
      if(!navigator.locks)throw Error('Ta przeglądarka nie obsługuje bezpiecznej blokady wysyłania. Użyj aktualnej przeglądarki przez HTTPS lub localhost.');
      await navigator.locks.request(`icu-export-${account.id}-${w.id}`,async()=>{
        const fresh=await readState();
        if(fresh.intervalExports?.some(r=>r.workout_id===w.id&&r.athlete_id===account.id))throw Error('Ten trening był już wysłany na to konto.');
        await commit(s=>{s.intervalExports??=[];s.intervalExports.push({workout_id:w.id,athlete_id:account.id,mode,status:'pending'});});
        try {
          const result=await ICU.send(account.api,w,mode,values.activity_id);
          await commit(s=>{const receipt=s.intervalExports.find(r=>r.workout_id===w.id&&r.athlete_id===account.id);Object.assign(receipt,{status:'sent',remote_id:String(result.id??''),sent_at:new Date().toISOString()});});
        }catch(error){render();throw error;}
      });
      render();notice('Podsumowanie zapisano w Intervals.icu.');
    }
    else if(kind==='profile') {await commit(s=>values.id?D.updateProfile(s,values.id,values):D.addProfile(s,values));go('profile');}
    else if(kind==='weight') {await commit(s=>D.measure(s,'weights',profile().id,values));render();notice('Pomiar zapisany na urządzeniu.');}
    else if(kind==='rm') {await commit(s=>D.measure(s,'rms',profile().id,values));render();notice('1RM zapisany. Poprzednie pomiary pozostają w historii.');}
    else if(kind==='estimate') {
      const rm=D.estimateRM(values.source_weight,values.source_reps);D.date(values.date);
      $('#estimate-result').innerHTML=`<p class="info">Szacowane 1RM: <strong>${n(rm)} kg</strong>. Wynik nie został jeszcze zapisany.</p>${button('save-estimate','Potwierdź zapis szacowanego 1RM','','')}`;
      $('#estimate-result').dataset.values=JSON.stringify({...values,value:rm,is_estimated:true});
    }
    else if(kind==='plan-create') {const p=await commit(s=>D.createPlan(s,profile().id,values));go(`plan/${p.id}/add`);}
    else if(kind==='custom-plan') {const p=await commit(s=>D.createCustomPlan(s,profile().id,values));go(`plan/${p.id}/add`);}
    else if(kind==='custom-item') {
      owns(D.byId(state.plans,values.plan_id));
      await commit(s=>values.item_id?D.updateItem(s,values.plan_id,values.item_id,values):D.addCustomPlanItem(s,values.plan_id,values));go(`plan/${values.plan_id}`);
    }
    else if(kind==='exercise-create'||kind==='exercise-edit') {
      await preparePhoto(form,values);
      const creating=kind==='exercise-create';
      const destination=await commit(s=>{
        const exercise=creating?D.addExercise(s,values):D.updateExercise(s,values.exercise_id,values);
        return creating&&values.return_plan?exerciseReturnPath(s,values.return_plan,values.return_item,exercise.id):`exercise/${exercise.id}`;
      });
      go(destination);
    }
    else if(kind==='plan-rename') {await commit(s=>D.byId(s.plans,values.plan_id).name=D.text(values.name,'Nazwa planu',160,true));render();notice('Nazwa zapisana.');}
    else if(kind==='plan-add') {
      const choices=new FormData(form).getAll('slot').map(id=>({slot_id:id,exercise_id:values[`exercise-${id}`],chosen_sets:values[`sets-${id}`]||undefined}));
      if(!choices.length)throw Error('Zaznacz co najmniej jedno ćwiczenie.');
      await commit(s=>D.addPlanItems(s,values.plan_id,choices));go(`plan/${values.plan_id}`);
    }
    else if(kind==='item-edit') {
      const old=D.byId(D.byId(state.plans,values.plan_id).items,values.item_id).prescription;
      await commit(s=>D.updateItem(s,values.plan_id,values.item_id,{...values,parameter_code:old.parameter_code,reps_original:old.reps_original,clear_original:String(values.reps_min)!==String(old.reps_min??'')||String(values.reps_max)!==String(old.reps_max??'')}));go(`plan/${values.plan_id}`);
    }
    else if(kind==='start-workout') {
      const plan=owns(D.byId(state.plans,values.plan_id)),active=state.workouts.find(w=>w.plan_id===plan.id && w.status==='active');
      if(active) {go(`workout/${active.id}`);notice('Ten plan ma rozpoczętą sesję — wznowiono ją. Zakończ ją przed rozpoczęciem kolejnej.');}
      else {const w=await commit(s=>D.startWorkout(s,values.plan_id,values.date));editingSet=null;formSetId=D.uid();go(`workout/${w.id}`);}
    }
    else if(kind==='workout-add-exercise'||kind==='workout-create-exercise') {
      const w=owns(D.byId(state.workouts,values.workout_id));
      const creating=kind==='workout-create-exercise',when=creating?values.new_when:values.when;
      rememberDraft();
      await commit(s=>{
        const exerciseId=creating?D.addExercise(s,values).id:values.exercise_id;
        D.addWorkoutExercise(s,w.id,values.current_exercise_id,exerciseId,when);
      });
      if(when==='now'){editingSet=null;formSetId=D.uid();}
      render();
      if(when==='now') scrollWorkoutHeading();
      const message=when==='now'?'Ćwiczenie dodane. Przycisk „Następne” wróci do poprzednio otwartego ćwiczenia.':'Ćwiczenie dodane jako następne.';
      notice(creating?`Zapisano w bibliotece. ${message}`:message);
    }
    else if(kind==='set-save') {
      await commit(s=>D.saveSet(s,values.workout_id,values.exercise_id,values));lastSetAt=Date.now();drafts.remove(values.workout_id,values.exercise_id,form.dataset.draftMode||'new');drafts.select(values.workout_id,values.exercise_id,null);editingSet=null;formSetId=D.uid();render();notice('Seria zapisana na urządzeniu.');
    }
  } catch(error) {notice(error.message,true);}
  finally {saving=false;if(submit?.isConnected)submit.disabled=false;}
});
document.addEventListener('click',async event=>{
  if(event.target.closest('[data-nutrition-copy-prompt]')){
    const output=$('#nutrition-prompt');
    if(!output.value){notice('Najpierw przygotuj prompt.',true);return;}
    try{await navigator.clipboard.writeText(output.value);notice('Skopiowano prompt.');}
    catch{output.focus();output.select();notice('Skopiuj zaznaczony prompt ręcznie.');}
    return;
  }
  const cameraButton=event.target.closest('[data-nutrition-camera],[data-nutrition-camera-stop]');
  if(cameraButton){
    closeNutritionCamera();
    if(cameraButton.hasAttribute('data-nutrition-camera-stop'))return;
    const container=$('#nutrition-camera'),status=$('#nutrition-camera-status'),form=cameraButton.form;
    container.hidden=false;status.textContent='Oczekiwanie na dostęp do aparatu…';
    stopCamera=scanBarcode(container.querySelector('video'),code=>{
      status.textContent=`Odczytano kod ${code}.`;form.elements.query.value=code;form.requestSubmit();
    },error=>{closeNutritionCamera();status.textContent=error.message;});
    return;
  }
  const recipeButton=event.target.closest('[data-recipe-browse],[data-recipe-pick]');
  if(recipeButton){
    const fieldset=recipeButton.closest('fieldset'),input=fieldset.querySelector('[data-recipe-product]');
    const browse=fieldset.querySelector('[data-recipe-browse]'),results=fieldset.querySelector('[data-recipe-results]');
    if(recipeButton===browse){
      if(results.hidden)await showRecipeProducts(input);
      else {results.hidden=true;browse.setAttribute('aria-expanded','false');}
    }else{
      try{
        const catalog=await loadFoodCatalog();
        if(!input.isConnected)return;
        const product=N.sourceProduct(state,catalog,recipeButton.dataset.recipePick),suffix=input.name.slice('ingredient_'.length);
        input.value=product.name;
        input.form.elements['chosen_'+suffix].value=product.id;
        const units=input.form.elements['unit_'+suffix];
        if(!N.entryUnits(product).some(([unit])=>unit===units.value))units.value=product.base_unit;
        results.hidden=true;browse.setAttribute('aria-expanded','false');
        input.form.elements['quantity_'+suffix].focus();
      }catch(error){notice(error.message,true);}
    }
    return;
  }
  const ingredient=event.target.closest('[data-nutrition-add],[data-nutrition-remove]');
  if(ingredient){
    if(ingredient.hasAttribute('data-nutrition-remove'))ingredient.closest('fieldset').remove();
    else {
      const list=ingredient.form.querySelector('[data-nutrition-ingredients]');
      if(list.children.length>=100){notice('Przepis może mieć maksymalnie 100 składników.',true);return;}
      const template=ingredient.form.querySelector('template');
      const index=Number(list.dataset.index??100)+1;
      list.dataset.index=index;
      const html=template.innerHTML.replaceAll('ROWINDEX',String(index))
        .replace(/\b(id|for)="([^"]+)"/g,(_,attr,id)=>`${attr}="${id}-row${index}"`);
      list.insertAdjacentHTML('beforeend',html);
      list.lastElementChild.querySelector('[data-recipe-product]').focus();
    }
    return;
  }
  const amount=event.target.closest('[data-nutrition-amount]');
  if(amount){
    amount.form.elements.amount.value=amount.dataset.nutritionAmount;
    amount.form.elements.unit.value=amount.dataset.nutritionUnit;
    updateNutritionPreview(amount.form);
    return;
  }
  const el=event.target.closest('[data-action]');if(!el || el.disabled)return;const action=el.dataset.action;
  if(action==='adjust') {
    const input=$('#'+el.dataset.field),current=Number(input.value.replace(',','.'))||0;input.value=String(Math.max(0,Math.round((current+Number(el.dataset.delta))*100)/100));rememberDraft();return;
  }
  if(saving)return;saving=true;clearNotice();el.disabled=true;
  try {
    const r=route(),w=r[0]==='workout'?owns(D.byId(state.workouts,r[1])):null,e=w?.exercises[w.current_position];
    if(action==='muscle-detail') {
      const section=el.closest('.muscle-map'),session=owns(D.byId(state.workouts,section.dataset.workout));
      $('#muscle-detail').innerHTML=muscleDetails(session.muscle_result,el.dataset.muscle,esc);
    }
    else if(action==='muscle-legacy') {
      if(confirm('Obliczyć i utrwalić mapę ze współczesnych przypisań mięśni? Wyniki serii pozostaną bez zmian.')){
        await commit(s=>{const session=D.byId(s.workouts,el.dataset.id);if(session.profile_id!==s.activeProfileId||session.status!=='completed'||session.muscle_result)throw Error('Mapa już istnieje lub trening jest niedostępny.');
          for(const ex of session.exercises){const current=D.byId(s.exercises,ex.snapshot.exercise_id);if(ex.snapshot.muscles===undefined)ex.snapshot.muscles=D.clone(current.muscles||[]);if(ex.snapshot.muscle_options===undefined)ex.snapshot.muscle_options=D.clone(M.options(current.muscle_options));}
          session.muscle_result={...M.calculateMuscles(session,s.muscle_config||M.DEFAULT_CONFIG),historical:true,calculated_at:new Date().toISOString()};
        });render();
      }
    }
    else if(action==='calendar-start') {const session=await commit(s=>C.start(s,el.dataset.id));go(`workout/${session.id}`);}
    else if(action==='calendar-save-phase') {
      if(!preparedSchedule||preparedSchedule.profileId!==profile()?.id)throw Error('Przygotuj ponownie podgląd.');
      const preview=preparedSchedule;
      await commit(s=>{if(s.revision!==preview.revision)throw Error('Dane się zmieniły. Przygotuj ponownie podgląd.');for(const row of preview.rows)C.add(s,row);});
      preparedSchedule=null;render();notice('Zapisano harmonogram fazy.');
    }
    else if(action==='demo') {await commit(s=>D.seedDemo(s));go('start');notice('Dodano osobny profil DEMO.');}
    else if(action==='switch-profile') {await commit(s=>{D.byId(s.profiles,el.dataset.id);s.activeProfileId=el.dataset.id;});editingSet=null;go('start');}
    else if(action==='icu-reset') {
      const account=intervalAccounts.get(profile().id),id=el.dataset.id;if(!account)throw Error('Połącz konto.');
      if(confirm('Czy sprawdziłeś konto Intervals.icu? Jeśli podsumowanie już istnieje, nie twórz kolejnego wpisu. Odblokować wybór eksportu?')){await navigator.locks.request(`icu-export-${account.id}-${id}`,async()=>{await commit(s=>{s.intervalExports=(s.intervalExports||[]).filter(r=>!(r.workout_id===id&&r.athlete_id===account.id&&r.status==='pending'));});});render();}
    }
    else if(action==='icu-disconnect') {ICA.removeAccount(profile().id);intervalAccounts.delete(profile().id);intervalChoices=[];render();notice('Konto rozłączone. Zapisany klucz usunięto z tego urządzenia.');}
    else if(action==='icu-load') {
      const w=owns(D.byId(state.workouts,el.dataset.id)),account=intervalAccounts.get(profile().id);if(!account)throw Error('Połącz konto w Ustawieniach.');
      const pid=profile().id;intervalChoices=await ICU.activities(account.api,w);
      if(profile()?.id!==pid||!$('[data-form=icu-export]'))return;
      const select=$('[name=activity_id]');select.innerHTML='<option value="">Wybierz aktywność</option>'+intervalChoices.map(a=>`<option value="${esc(a.id)}">${esc(a.start_date_local)} · ${esc(a.name||'Bez nazwy')} · ${esc(a.type||'Aktywność')} (${esc(a.id)})</option>`).join('');
      notice(intervalChoices.length?'Wybierz właściwą aktywność z listy.':'Brak dostępnych aktywności tego dnia. Poczekaj na synchronizację zegarka lub utwórz nową aktywność.');
    }
    else if(action==='delete-workout') {
      const target=owns(D.byId(state.workouts,el.dataset.id));
      if(confirm(`Usunąć trening „${target.plan_name}” z dnia ${target.training_date}? Wszystkie jego serie zostaną trwale usunięte z historii i wykresów. Plan pozostanie zachowany.`)){await commit(s=>D.deleteWorkout(s,target.id));editingSet=null;drafts.clearWorkout(target.id);render();notice('Trening i jego serie usunięto. Plan pozostaje zachowany.');}
    }
    else if(action==='delete-exercise') {
      const exercise=D.byId(state.exercises,el.dataset.id);
      if(exercise.is_custom!==true)throw Error('Ćwiczenia standardowe muszą pozostać w bazie.');
      if(confirm(`Usunąć ćwiczenie „${exercise.name}” z aktywnej bazy? Zniknie z listy i wyboru do nowych planów. Dotychczasowe plany, 1RM i historia pozostaną zachowane.`)){await commit(s=>D.deleteExercise(s,exercise.id));go('exercises');notice('Ćwiczenie usunięte z aktywnej bazy. Dotychczasowe plany i wyniki zachowano.');}
    }
    else if(action==='delete-plan') {
      const plan=owns(D.byId(state.plans,el.dataset.id));
      if(confirm(`Usunąć plan „${plan.name}”? Zapisane treningi, wyniki i sesje w toku pozostaną dostępne w Historii.`)) {await commit(s=>D.deletePlan(s,plan.id));render();notice('Plan usunięty. Historia treningów została zachowana.');}
    }
    else if(action==='move') {await commit(s=>D.moveItem(s,el.dataset.plan,el.dataset.id,Number(el.dataset.delta)));render();}
    else if(action==='remove-item') {if(confirm('Usunąć pozycję z planu? Zapisane sesje zachowają historię.')){await commit(s=>{const p=D.byId(s.plans,el.dataset.plan);p.items=p.items.filter(i=>i.id!==el.dataset.id);});render();}}
    else if(action==='reset-item') {await commit(s=>{const p=D.byId(s.plans,el.dataset.plan),i=D.byId(p.items,el.dataset.id);i.prescription=D.prescription(D.byId(s.slots,i.slot_id).prescription);i.overridden=false;D.checkPlan(s,p);});render();}
    else if(action==='save-estimate') {const values=JSON.parse($('#estimate-result').dataset.values);await commit(s=>D.measure(s,'rms',profile().id,values));render();notice('Szacowany 1RM zapisany po potwierdzeniu.');}
    else if(action==='edit-set') {rememberDraft();editingSet=el.dataset.id;drafts.select(w.id,e.id,editingSet);render();$('#weight').focus();}
    else if(action==='cancel-edit') {drafts.remove(w.id,e.id,editingSet);drafts.select(w.id,e.id,null);editingSet=null;render();}
    else if(action==='delete-set') {if(confirm('Usunąć tę serię?')){await commit(s=>D.removeSet(s,w.id,e.id,el.dataset.id));drafts.remove(w.id,e.id,el.dataset.id);drafts.select(w.id,e.id,null);editingSet=null;render();}}
    else if(['previous','next','skip','workout-jump'].includes(action)) {
      rememberDraft();await commit(s=>action==='skip'?D.skip(s,w.id,e.id):D.navigate(s,w.id,action==='workout-jump'?D.byId(s.workouts,w.id).exercises.findIndex(x=>x.id===el.dataset.exercise):D.byId(s.workouts,w.id).current_position+(action==='next'?1:-1)));editingSet=null;formSetId=D.uid();await render();
      if(D.byId(state.workouts,w.id).exercises[D.byId(state.workouts,w.id).current_position].id!==e.id)scrollWorkoutHeading();
    }
    else if(action==='stop-timer') {await commit(s=>D.byId(s.workouts,w.id).rest_until=null);tick();}
    else if(action==='finish') {if(confirm('Zakończyć trening? Niezapisane wartości formularza i szkice pozostałych ćwiczeń nie trafią do historii. Aby je zachować jako wyniki, anuluj i zapisz serie. Zakończonej sesji nie można edytować.')){await commit(s=>D.finish(s,w.id));drafts.clearWorkout(w.id);openWorkoutPlans.delete(w.id);editingSet=null;render();}}
    else if(action.startsWith('export-')) {
      if(!state.profiles.length)throw Error('Dodaj profil przed eksportem.');
      state=await readState();const fileDate=D.today();
      if(action==='export-csv')download(resultsCSV(state,profile().id),'text/csv;charset=utf-8',`wyniki-${fileDate}.csv`);
      else {download(JSON.stringify(makeBackup(state,action==='export-profile'?profile().id:null),null,2),'application/json',`sila-na-trase-${fileDate}.json`);await commit(s=>s.lastExportAt=new Date().toISOString());render();notice('Uruchomiono pobieranie kopii. Sprawdź, czy plik został zapisany.');}
    }
    else if(action==='ai-import') {
      if(!preparedPhase)throw Error('Najpierw sprawdź podgląd fazy.');
      const {pid,phase}=preparedPhase;
      const result=await commit(s=>importTrainingPhase(s,pid,phase));
      preparedPhase=null;
      if(route()[0]==='ai-training') {
        window.addEventListener('hashchange',()=>notice(`Zapisano fazę „${result.name}”. Liczba dodanych planów: ${result.plans.length}.`),{once:true});
        go('plans');
      }
    }
    else if(action==='import-confirm') {if(!preparedImport)throw Error('Najpierw wybierz plik.');const count=await commit(s=>importBackup(s,preparedImport));preparedImport=null;go('profiles');notice(`Import zakończony. Dodane profile: ${count}. Obecne dane zachowano.`);}
    else if(action==='persist') {const granted=await navigator.storage?.persist?.();notice(granted?'Przeglądarka przyznała trwałe przechowywanie. Nadal twórz kopie JSON.':'Przeglądarka nie przyznała trwałego przechowywania. Twórz kopie JSON.');await storageInfo(routeToken);}
    else if(action==='install') {if(installPrompt){await installPrompt.prompt();installPrompt=null;el.hidden=true;}}
    else if(action==='update') {if(!registration)throw Error('Service worker wymaga HTTPS lub localhost.');await registration.update();notice(registration.waiting?'Nowa wersja czeka. Możesz ją zastosować.':'Sprawdzono aktualizacje.');render();}
    else if(action==='apply-update') {rememberDraft();if($('#set-form'))throw Error('Zapisz serię i przejdź do Ustawień przed aktualizacją.');registration?.waiting?.postMessage('activate');}
  } catch(error){notice(error.message,true);}
  finally{saving=false;if(el.isConnected)el.disabled=false;}
});
const exerciseNameInput='[data-form="exercise-create"] [name="name"],[data-form="exercise-edit"] [name="name"],[data-form="workout-create-exercise"] [name="name"]';
document.addEventListener('invalid',event=>{
  if(event.target.matches(exerciseNameInput)&&event.target.validity.valueMissing)event.target.setCustomValidity('Podaj nazwę ćwiczenia.');
},true);
window.addEventListener('hashchange',()=>{closeNutritionCamera();pendingFoodFacts.clear();preparedMenu=null;});
window.addEventListener('pagehide',closeNutritionCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeNutritionCamera();});
document.addEventListener('input',event=>{
  if(event.target.matches('[data-recipe-product]')){
    const input=event.target,suffix=input.name.slice('ingredient_'.length);
    input.form.elements['chosen_'+suffix].value='';
    showRecipeProducts(input);
  }
  if(event.target.closest('[data-form="nutrition-ai-preview"]')){
    preparedMenu=null;
    $('#nutrition-ai-preview').textContent='';
  }
  if(event.target.matches('[data-nutrition-lookup]')){
    const input=event.target,value=input.value;
    loadFoodCatalog().then(catalog=>{
      if(!input.isConnected||input.value!==value)return;
      const lookup={...state,activeProfileId:input.dataset.nutritionProfile||state.activeProfileId};
      const options=value.trim().length<2?[]:N.findProducts(lookup,catalog,value).slice(0,20);
      $('#nutrition-ingredients').replaceChildren(...options.map(p=>new Option(p.name,`${p.name} [${p.id}]`)));
    }).catch(error=>notice(error.message,true));
  }
  const nutritionForm=event.target.closest('[data-form="nutrition-entry"]');
  if(nutritionForm&&['amount','unit'].includes(event.target.name))updateNutritionPreview(nutritionForm);
  if(event.target.matches(exerciseNameInput))event.target.setCustomValidity('');
  if(event.target.matches('[data-form=plan-create] [name=name]'))event.target.form.dataset.nameEdited='true';
  if(event.target.closest('[data-form=ai-preview]')) {
    preparedPhase=null;
    $('#ai-preview').textContent='';
    if(event.target.id==='ai_json'&&event.inputType==='insertFromPaste')event.target.form.requestSubmit();
  }
  if(event.target.closest('#set-form'))rememberDraft();
  if(event.target.id==='exercise-search') {const q=event.target.value.toLocaleLowerCase('pl');for(const li of document.querySelectorAll('#exercise-list>li'))li.hidden=!li.dataset.search.includes(q);}
});
document.addEventListener('change',async event=>{
  try {
    const planForm=event.target.closest('[data-form=plan-create]');
    if(planForm&&event.target.name==='name')planForm.dataset.nameEdited='true';
    if(planForm&&event.target.name==='phase_id'&&planForm.dataset.nameEdited!=='true')planForm.elements.name.value=`${D.byId(state.phases,event.target.value).code} — mój trening`;
    if(event.target.closest('#set-form'))rememberDraft();
    if(event.target.closest('[data-form=icu-export]'))syncIntervalFields();
    if(event.target.closest('[data-form=custom-item]')&&['exercise_id','basis'].includes(event.target.name))syncCustomFields();
    if(event.target.id==='active-profile' && event.target.value) {rememberDraft();await commit(s=>{D.byId(s.profiles,event.target.value);s.activeProfileId=event.target.value;});editingSet=null;go('start');}
    if(event.target.id==='import-file') {
      preparedImport=null;$('#import-preview').textContent='Sprawdzanie kopii…';const file=event.target.files[0];if(!file){$('#import-preview').textContent='';return;}
      if(file.size>MAX_BACKUP_BYTES)throw Error('Plik jest za duży (maks. 20 MB).');
      preparedImport=await parseBackup(await file.text());
      if(state.imported?.includes(preparedImport.fingerprint))throw Error('Ten plik został już zaimportowany.');
      const d=preparedImport.data;
      $('#import-preview').innerHTML=`<div class="info"><h3>Podgląd kopii ${preparedImport.legacy?'Django':''}</h3><p>Profile: ${d.profiles.map(p=>esc(p.name)).join(', ')}.</p><p>Plany: ${d.plans.length} · Treningi: ${d.workouts.length} · Serie: ${d.workouts.reduce((n,w)=>n+w.exercises.reduce((m,e)=>m+e.sets.length,0),0)}.</p><p>Obecne dane pozostaną zachowane. Powstaną nowe profile.</p>${button('import-confirm','Importuj jako nowe profile','','')}</div>`;
    }
  } catch(error){preparedImport=null;if($('#import-preview'))$('#import-preview').textContent='Import nie został wykonany.';notice(error.message,true);}
});
window.addEventListener('hashchange',()=>{clearNotice();editingSet=null;formSetId=D.uid();render();app.focus({preventScroll:true});window.scrollTo(0,0);});
changes.addEventListener('change',async()=>{
  try {const newer=await readState();if(newer.revision===state.revision)return;const sameProfile=newer.activeProfileId===state.activeProfileId;state=newer;rememberDraft();
    if(!sameProfile||!$('[data-form="nutrition-ai-import"],[data-form="nutrition-resolve"]'))render();
    notice('Dane zostały odświeżone po zapisie w drugiej karcie.');
  }catch(error){notice(error.message,true);}
});
let installPrompt;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;if($('[data-action=install]'))$('[data-action=install]').hidden=false;});
const connection=()=>$('#connection-status').textContent=`${navigator.onLine?'Online':'Offline'} · dane na urządzeniu`;
window.addEventListener('online',connection);window.addEventListener('offline',connection);connection();
setInterval(tick,1000);
let releaseDialog;
const shownReleases=new Set();
function showRelease(info,available=false) {
  if(!info||typeof info.version!=='string'||!Array.isArray(info.changes))return;
  const key=`sila-release-${available?'available':'installed'}-${info.build??info.version}`;
  try {if(localStorage.getItem(key)==='hidden')return;}catch{}
  if(shownReleases.has(key))return;
  shownReleases.add(key);
  releaseDialog?.close();releaseDialog?.remove();
  const dialog=document.createElement('dialog');releaseDialog=dialog;dialog.className='release-dialog';
  dialog.setAttribute('aria-labelledby','release-title');
  const comparison=info.comparison==='known'?`<p><strong>Zmiany od wersji ${esc(info.fromVersion)} do ${esc(info.toVersion||info.version)}</strong></p>`:info.comparison==='unknown'?'<p>Nie udało się dokładnie rozpoznać poprzedniej wersji na urządzeniu. Poniżej pełna lista znanych zmian do tej aktualizacji.</p>':'';
  dialog.innerHTML=`<h2 id="release-title">${available?'Dostępna jest nowa aktualizacja':'Co nowego w aplikacji'}</h2><p>Wersja ${esc(info.version)}${available?' jest gotowa do zainstalowania.':' jest już uruchomiona.'}</p>${comparison}<ul>${info.changes.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>${available?'<p>Zapisz serię przed aktualizacją. Przejdź do Ustawień, aby zastosować nową wersję.</p>':''}<label class="release-choice"><input type="checkbox" id="release-hide"> Nie pokazuj ponownie dla tej wersji</label><div class="actions"><button type="button" id="release-close">${available?'Później':'Zamknij'}</button>${available?'<button type="button" id="release-settings" class="secondary">Przejdź do aktualizacji</button>':''}</div>`;
  document.body.append(dialog);
  const hide=()=>{if(dialog.querySelector('#release-hide').checked){try{localStorage.setItem(key,'hidden');}catch{notice('Nie udało się zapamiętać wyboru w tej przeglądarce.',true);}}dialog.close();};
  dialog.querySelector('#release-close').addEventListener('click',hide);
  dialog.querySelector('#release-settings')?.addEventListener('click',()=>{hide();go('settings');});
  dialog.addEventListener('cancel',event=>{event.preventDefault();hide();});
  dialog.showModal();
}
function announceRelease(worker,available=false) {
  if(!worker)return;
  const channel=new MessageChannel();
  const timeout=setTimeout(()=>channel.port1.close(),5000);
  channel.port1.onmessage=event=>{
    clearTimeout(timeout);channel.port1.close();
    const current=available?registration?.waiting:navigator.serviceWorker.controller;
    if(current===worker&&(available||!registration?.waiting))showRelease(event.data,available);
  };
  worker.postMessage('release-info',[channel.port2]);
}
async function setupWorker() {
  const status=$('#offline-status');
  if(!('serviceWorker' in navigator)||!isSecureContext){status.textContent='Offline wymaga HTTPS / localhost';return;}
  try {
    let controlled=Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled)location.reload();else {controlled=true;status.textContent='Gotowa offline';announceRelease(navigator.serviceWorker.controller);}});
    registration=await navigator.serviceWorker.register('./service-worker.js',{scope:'./',updateViaCache:'none'});
    const ready=()=>{
      status.textContent='Gotowa offline';
      if(registration.waiting){
        announceRelease(registration.waiting,true);
        status.textContent='Nowa wersja czeka w Ustawieniach';
        if($('[data-action=apply-update]'))$('[data-action=apply-update]').hidden=false;
      } else if(navigator.serviceWorker.controller)announceRelease(navigator.serviceWorker.controller);
    };
    navigator.serviceWorker.ready.then(ready);
    registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker.addEventListener('statechange',()=>{if(worker.state==='installed')ready();if(worker.state==='redundant')status.textContent='Błąd przygotowania offline — otwórz ponownie online';});});
    if(registration.active)ready();
  } catch {status.textContent='Nie udało się przygotować offline';}
}
try {
  const response=await fetch('./catalog.json');if(!response.ok)throw Error('Nie można wczytać katalogu ćwiczeń.');
  state=await initialize(await response.json());restoreIntervalAccounts();await render();
  setupWorker();
} catch(error) {
  app.innerHTML=`<section class="card"><h1>Nie można otworzyć aplikacji</h1><p>${esc(error.message)}</p><p>Włącz zapis danych witryn i otwórz aplikację przez HTTPS lub localhost. Pierwsze uruchomienie wymaga połączenia. Nie czyść danych przeglądarki, jeśli masz w niej niezapisany eksport treningów.</p><button type="button" data-action="reload">Spróbuj ponownie</button></section>`;
  $('[data-action=reload]')?.addEventListener('click',()=>location.reload());
}

document.addEventListener('input',event=>{if(event.target.closest('[data-form=calendar-phase]')){preparedSchedule=null;const preview=$('#calendar-preview');if(preview)preview.textContent='Parametry zmienione — pokaż ponownie podgląd.';}});

document.addEventListener('toggle',event=>{if(event.target.id==='workout-overview'){const id=event.target.dataset.workout;if(event.target.open)openWorkoutPlans.add(id);else openWorkoutPlans.delete(id);}},true);
window.addEventListener('pagehide',rememberDraft);

document.addEventListener('keydown',event=>{const region=event.target.closest('.muscle-region');if(region&&['Enter',' '].includes(event.key)){event.preventDefault();region.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
