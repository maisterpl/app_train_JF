// Application-defined training points, not EMG, recovery or injury prediction.
export const GROUPS={chest:'Klatka piersiowa',front_delts:'Przednie naramienne',side_delts:'Boczne naramienne',rear_delts:'Tylne naramienne',biceps:'Bicepsy',triceps:'Tricepsy',forearms:'Przedramiona',traps:'Czworoboczne',lats:'Najszersze grzbietu',upper_back:'Górna część pleców',erectors:'Prostowniki grzbietu',abs:'Proste brzucha',obliques:'Skośne brzucha',glutes:'Pośladkowe',quads:'Czworogłowe uda',hamstrings:'Tylna grupa uda',adductors:'Przywodziciele',abductors:'Odwodziciele',calves:'Łydki'};
export const ROLES={primary:'Główne',secondary:'Pomocnicze',stabilizer:'Stabilizujące'};
export const ALGORITHM='muscle-points-v1';
export const DEFAULT_CONFIG={weights:{primary:1,secondary:0.5,stabilizer:0.25},medium:4,high:8,referenceReps:8,referenceSeconds:30,referenceTempo:3,referenceIntensity:0.7};
const mappings={
  'friel-ex-1':[['quads','glutes'],['adductors','erectors'],['abs','obliques']],
  'friel-ex-2':[['quads','glutes'],['adductors'],[]],
  'friel-ex-3':[['quads','glutes'],['hamstrings','calves'],['abductors','abs','obliques']],
  'friel-ex-4':[['chest'],['front_delts','triceps'],['forearms']],
  'friel-ex-5':[['lats'],['biceps','upper_back','rear_delts'],['forearms','abs']],
  'friel-ex-6':[['hamstrings'],['calves'],[]],
  'friel-ex-7':[['quads'],[],[]],
  'friel-ex-8':[['calves'],[],[]],
  'friel-ex-9':[['upper_back','lats'],['biceps','rear_delts','traps'],['erectors','forearms']],
  'friel-ex-10':[['traps','side_delts'],['biceps','front_delts'],['abs','erectors','forearms']],
  'friel-ex-11':[['abs','obliques'],[],['erectors']],
  'demo-ex-3':[['abs'],['obliques'],['glutes','front_delts']],
  pompki:[['chest'],['triceps','front_delts'],['abs','glutes']],
};
mappings['demo-ex-1']=mappings['friel-ex-1'];mappings['demo-ex-2']=mappings['friel-ex-3'];
export function defaultAssignments(id){return (mappings[id]||[]).flatMap((ids,i)=>ids.map(group=>({group,role:['primary','secondary','stabilizer'][i],weight:null})));}
export function migrateMuscles(s){for(const e of s.exercises)if(e.muscles===undefined&&mappings[e.id])e.muscles=defaultAssignments(e.id);return s;}
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function validateConfig(c){if(!c||!c.weights||Object.keys(ROLES).some(k=>!finite(c.weights[k],0,2))||!finite(c.medium,0.1,1000)||!finite(c.high,c.medium+0.01,10000)||!finite(c.referenceReps,1,100)||!finite(c.referenceSeconds,1,600)||!finite(c.referenceTempo,1,20)||!finite(c.referenceIntensity,0.1,1))throw Error('Niepoprawna konfiguracja punktów mięśni.');return c;}
export function assignments(rows){
  if(rows===undefined)return [];if(!Array.isArray(rows)||rows.length>Object.keys(GROUPS).length)throw Error('Niepoprawne przypisania mięśni.');
  const seen=new Set();for(const r of rows){if(!r||!Object.hasOwn(GROUPS,r.group)||!Object.hasOwn(ROLES,r.role)||seen.has(r.group)||(r.weight!=null&&!finite(r.weight,0,2)))throw Error('Niepoprawna grupa, rola lub współczynnik mięśnia.');seen.add(r.group);}return rows;
}
export function options(value){if(value===undefined)return {unilateral:false,count:'total'};if(!value||typeof value.unilateral!=='boolean'||!['total','per_side'].includes(value.count))throw Error('Niepoprawna konwencja ćwiczenia jednostronnego.');return value;}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function tempoSeconds(value){const s=String(value||'').trim();if(/^\d-\d-\d(?:-\d)?$/.test(s)||/^\d{4}$/.test(s))return [...s].filter(c=>/\d/.test(c)).reduce((n,c)=>n+Number(c),0)||null;return null;}
export function level(points,c=DEFAULT_CONFIG){return points<=0?'none':points>=c.high?'high':points>=c.medium?'medium':'low';}
export function calculateMuscles(workout,configuration=DEFAULT_CONFIG){
  const config=structuredClone(validateConfig(configuration)),groups=Object.fromEntries(Object.keys(GROUPS).map(id=>[id,{points:0,primarySets:0,secondarySets:0,stabilizerSets:0,contributions:[]}])),missing=[],assumptions=[];
  let totalSets=0;
  for(const [index,e] of workout.exercises.entries()){
    const p=e.snapshot,rows=assignments(p.muscles),opts=options(p.muscle_options),valid=e.sets.filter(r=>Number(p.mode==='time'?r.seconds:r.reps)>0);
    totalSets+=valid.length;if(!valid.length)continue;if(!rows.length){missing.push(p.name);continue;}
    const tempo=tempoSeconds(p.tempo),hasRM=Number(p.rm)>0;
    if(!hasRM)assumptions.push(`${p.name}: brak 1RM — intensywność bazowa 1, bez porównywania kilogramów.`);
    let points=0;
    for(const r of valid){
      const duration=p.mode==='time'?clamp(Number(r.seconds)/config.referenceSeconds,0.25,2):clamp(Number(r.reps)/config.referenceReps,0.5,1.5);
      const intensity=hasRM&&Number(r.weight)>0?clamp(Number(r.weight)/Number(p.rm)/config.referenceIntensity,0.5,1.5):1;
      const pace=p.mode==='reps'&&tempo?clamp(tempo/config.referenceTempo,0.75,1.5):1;
      const effort=finite(r.rpe,1,10)?clamp(r.rpe/8,0.5,1.25):finite(r.rir,0,10)?clamp((10-r.rir)/8,0.5,1.25):1;
      points+=duration*intensity*pace*effort*(opts.unilateral&&opts.count==='per_side'?2:1);
    }
    for(const a of rows){const g=groups[a.group],score=points*(a.weight??config.weights[a.role]);g.points+=score;g[a.role+'Sets']+=valid.length;g.contributions.push({exercise_index:index,name:p.name,role:a.role,sets:valid.length,points:score});}
  }
  for(const g of Object.values(groups)){g.points=Math.round(g.points*1000)/1000;for(const c of g.contributions)c.points=Math.round(c.points*1000)/1000;}
  return {algorithm:ALGORITHM,config,groups,missing,assumptions,totalSets};
}
export function validateResult(result,workout){
  if(result==null)return;if(result.algorithm!==ALGORITHM)throw Error('Nieobsługiwana wersja mapy mięśni.');validateConfig(result.config);
  if((result.historical!=null&&typeof result.historical!=='boolean')||(result.calculated_at!=null&&(typeof result.calculated_at!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(result.calculated_at)||!Number.isFinite(Date.parse(result.calculated_at)))))throw Error('Niepoprawna data lub pochodzenie mapy.');
  if(!result.groups||Object.keys(result.groups).length!==Object.keys(GROUPS).length||!Number.isInteger(result.totalSets)||result.totalSets<0)throw Error('Niepoprawny wynik mapy.');
  for(const key of ['missing','assumptions'])if(!Array.isArray(result[key])||result[key].length>1000||result[key].some(t=>typeof t!=='string'||t.length>500))throw Error('Niepoprawny opis mapy.');
  for(const id of Object.keys(GROUPS)){const g=result.groups[id];if(!g||!finite(g.points,0,1e12)||!Array.isArray(g.contributions)||g.contributions.length>1000||['primarySets','secondarySets','stabilizerSets'].some(k=>!Number.isInteger(g[k])||g[k]<0))throw Error('Niepoprawne punkty mięśni.');
    for(const c of g.contributions)if(!Number.isInteger(c.exercise_index)||!workout.exercises[c.exercise_index]||typeof c.name!=='string'||c.name.length>160||!Object.hasOwn(ROLES,c.role)||!Number.isInteger(c.sets)||c.sets<0||!finite(c.points,0,1e12))throw Error('Niepoprawny udział ćwiczenia w mapie.');
  }
}
