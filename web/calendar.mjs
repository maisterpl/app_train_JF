import * as D from './domain.mjs';

export const labels={planned:'● Zaplanowany',completed:'✓ Wykonany',partial:'◐ Częściowo wykonany',missed:'! Pominięty',cancelled:'× Anulowany',extra:'◆ Poza planem',active:'▶ W toku'};
export const plannedSets=p=>p.chosen_sets??p.sets_min??p.sets_max??null;
export function migrate(s) {s.calendar??=[];return s;}
const owned=(s,id)=>{const e=D.byId(s.calendar||[],id);if(e.profile_id!==s.activeProfileId)throw Error('Wybierz profil właściciela wpisu.');return e;};
export function shift(day,days) {const d=new Date(D.date(day)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function period(day,mode='month') {
  D.date(day);const d=new Date(day+'T12:00:00Z');
  if(mode==='week'){const start=shift(day,-(d.getUTCDay()+6)%7);return {start,end:shift(start,6)};}
  const start=day.slice(0,7)+'-01';d.setUTCMonth(d.getUTCMonth()+1,0);return {start,end:d.toISOString().slice(0,10)};
}
export function add(s,values) {
  migrate(s);const p=D.byId(s.plans,values.plan_id);
  if(p.profile_id!==s.activeProfileId)throw Error('Plan innego profilu.');
  D.checkPlan(s,p);if(!p.items.length)throw Error('Najpierw dodaj ćwiczenia do planu.');
  const e={id:D.uid(),profile_id:p.profile_id,plan_id:p.id,name:p.name,date:D.date(values.date),time:values.time||'',note:D.text(values.note||'','Notatka',2000),cancelled:false,workout_id:null,targets:p.items.map(i=>({item_id:i.id,exercise_id:i.exercise_id,sets:plannedSets(i.prescription)}))};
  time(e.time);s.calendar.push(e);return e;
}
function time(value){if(typeof value!=='string'||(value!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)))throw Error('Niepoprawna godzina.');}
export function edit(s,id,values) {
  const e=owned(s,id);if(e.workout_id)throw Error('Rozpoczętego treningu nie można przenieść ani anulować.');
  const day=D.date(values.date),hour=values.time||'',note=D.text(values.note||'','Notatka',2000);time(hour);
  Object.assign(e,{date:day,time:hour,note,cancelled:values.cancelled===true});return e;
}
export function copy(s,id,day) {
  const source=owned(s,id),e=D.clone(source);e.id=D.uid();e.date=D.date(day);e.cancelled=false;e.workout_id=null;s.calendar.push(e);return e;
}
export function start(s,id) {
  const e=owned(s,id);if(e.cancelled)throw Error('Trening jest anulowany.');
  if(e.workout_id)return D.byId(s.workouts,e.workout_id);
  if(!e.plan_id)throw Error('Plan został usunięty. Utwórz nowy plan i wpis.');
  const w=D.startWorkout(s,e.plan_id,e.date);e.workout_id=w.id;
  // Freeze the exact original prescription; added exercises never raise completion.
  e.targets=w.exercises.map(x=>({item_id:x.id,exercise_id:x.snapshot.exercise_id,sets:plannedSets(x.snapshot)}));return w;
}
export function progress(s,e) {
  const w=s.workouts.find(w=>w.id===e.workout_id);let required=0,done=0,unknown=0;
  for(const t of e.targets){if(t.sets==null){unknown++;continue;}required+=t.sets;const ex=w?.exercises.find(x=>x.id===t.item_id);done+=Math.min(t.sets,ex?.sets.filter(r=>(r.reps??r.seconds??0)>0).length||0);}
  return {required,done,unknown};
}
export function status(s,e,today=D.today()) {
  if(e.cancelled)return 'cancelled';const w=s.workouts.find(w=>w.id===e.workout_id);
  if(w){if(w.status==='active')return 'active';const p=progress(s,e);return !p.unknown&&p.required>0&&p.done===p.required?'completed':'partial';}
  return e.date<today?'missed':'planned';
}
export function entries(s,profileId,start,end) {
  const planned=(s.calendar||[]).filter(e=>e.profile_id===profileId),linked=new Set(planned.map(e=>e.workout_id));
  return [...planned.map(e=>({...e,status:status(s,e)})),...s.workouts.filter(w=>w.profile_id===profileId&&!linked.has(w.id)).map(w=>({id:w.id,name:w.plan_name,date:w.training_date,time:'',workout_id:w.id,status:w.status==='active'?'active':'extra',extra:true}))].filter(e=>e.date>=start&&e.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time));
}
export function statistics(s,profileId,start,end) {
  const rows=entries(s,profileId,start,end),planned=rows.filter(e=>!e.extra&&e.status!=='cancelled');
  const counts=Object.fromEntries(Object.keys(labels).map(k=>[k,rows.filter(e=>e.status===k).length]));
  let required=0,done=0,unknown=0;for(const e of planned){const p=progress(s,e);required+=p.required;done+=p.done;unknown+=p.unknown;}
  const workouts=s.workouts.filter(w=>w.profile_id===profileId&&w.status==='completed'&&w.training_date>=start&&w.training_date<=end);
  let seconds=0,sets=0,volume=0,excluded=0;
  for(const w of workouts){seconds+=Math.max(0,(Date.parse(w.finished_at)-Date.parse(w.started_at))/1000);for(const ex of w.exercises)for(const r of ex.sets){sets++;if(ex.snapshot.mode==='reps'&&['fixed','rm','body'].includes(ex.snapshot.basis)&&Number(r.weight)>0)volume+=Number(r.weight)*r.reps;else excluded++;}}
  return {...counts,planned:planned.length,completion:planned.length?100*counts.completed/planned.length:0,setCompletion:required?100*done/required:null,required,done,unknown,seconds,sets,volume,excluded};
}
export function preview(s,{date,weeks,days}) {
  D.date(date);const count=D.integer(weeks,'Tygodnie',1);if(count>52)throw Error('Maksymalnie 52 tygodnie.');
  const choices=Object.entries(days).filter(([,id])=>id);if(!choices.length)throw Error('Wybierz przynajmniej jeden dzień i plan.');
  for(const [day,id] of choices){if(!/^[0-6]$/.test(day))throw Error('Niepoprawny dzień tygodnia.');const p=D.byId(s.plans,id);if(p.profile_id!==s.activeProfileId||!p.items.length)throw Error('Wybierz własny plan z ćwiczeniami.');}
  const out=[];for(let i=0;i<count*7;i++){const day=shift(date,i),weekday=new Date(day+'T12:00:00Z').getUTCDay(),id=days[weekday];if(id)out.push({plan_id:id,date:day});}return out;
}
export function validate(s) {
  if(s.calendar==null)return; if(!Array.isArray(s.calendar)||s.calendar.length>50000)throw Error('Niepoprawny kalendarz.');
  const ids=new Set(),links=new Set();
  for(const e of s.calendar){if(!e||typeof e.id!=='string'||!e.id||e.id.length>160||ids.has(e.id))throw Error('Niepoprawny identyfikator kalendarza.');ids.add(e.id);D.byId(s.profiles,e.profile_id);D.date(e.date);time(e.time);D.text(e.name,'Nazwa',160,true);D.text(e.note,'Notatka',2000);if(typeof e.cancelled!=='boolean')throw Error('Niepoprawny status wpisu.');
    if(e.plan_id!=null&&D.byId(s.plans,e.plan_id).profile_id!==e.profile_id)throw Error('Plan innego profilu.');
    if(e.workout_id!=null){const w=D.byId(s.workouts,e.workout_id);if(w.profile_id!==e.profile_id||links.has(w.id)||w.training_date!==e.date||e.cancelled)throw Error('Niepoprawne powiązanie sesji.');links.add(w.id);}
    if(!Array.isArray(e.targets)||!e.targets.length||e.targets.length>1000)throw Error('Brak zaplanowanych ćwiczeń.');
    const targets=new Set();for(const t of e.targets){if(typeof t.item_id!=='string'||!t.item_id||targets.has(t.item_id))throw Error('Niepoprawna pozycja kalendarza.');targets.add(t.item_id);D.byId(s.exercises,t.exercise_id);if(t.sets!=null)D.integer(t.sets,'Serie',1);if(e.workout_id&&!D.byId(s.workouts,e.workout_id).exercises.some(x=>x.id===t.item_id&&x.snapshot.exercise_id===t.exercise_id))throw Error('Brak ćwiczenia sesji.');}
  }
}
