import {plannedSets} from './calendar.mjs';

export function workoutPlan(workout) {
  let required=0,done=0,unknown=0;
  const exercises=workout.exercises.map((e,index)=>{
    const target=plannedSets(e.snapshot),performed=e.sets.filter(r=>(r.reps??r.seconds??0)>0).length;
    if(target==null)unknown++;else {required+=target;done+=Math.min(target,performed);}
    const complete=target!=null&&performed>=target;
    return {id:e.id,index,snapshot:e.snapshot,target,performed,complete,current:index===workout.current_position,status:e.skipped?'skipped':complete?'completed':performed?'partial':'pending'};
  });
  return {exercises,required,done,unknown,percent:required?100*done/required:0};
}

// Drafts are deliberately per tab. Two tabs cannot overwrite one another's
// unfinished input. Saved results still go through the shared IDB transaction.
export class WorkoutDrafts {
  constructor(storage,onError=()=>{}) {this.storage=storage;this.onError=onError;this.memory=new Map();this.warned=false;}
  key(workout,exercise,mode='new') {return `sila-draft-v1:${workout}:${exercise}:${mode}`;}
  read(key) {
    if(this.memory.has(key))return this.memory.get(key);
    try {const raw=this.storage?.getItem(key);if(!raw)return null;const value=JSON.parse(raw);this.memory.set(key,value);return value;}
    catch {return null;}
  }
  write(key,value) {
    this.memory.set(key,value);
    try {if(!this.storage)throw Error();this.storage.setItem(key,JSON.stringify(value));}
    catch {if(!this.warned){this.warned=true;this.onError('Nie można utrwalić szkicu w tej karcie. Zapisz serię przed odświeżeniem lub zamknięciem aplikacji.');}}
  }
  get(workout,exercise,mode='new') {
    const v=this.read(this.key(workout,exercise,mode));
    return v&&typeof v==='object'&&['id','weight','note'].every(k=>typeof v[k]==='string')&&v.workout_id===workout&&v.exercise_id===exercise?v:null;
  }
  save(values,mode='new') {this.write(this.key(values.workout_id,values.exercise_id,mode),values);}
  remove(workout,exercise,mode='new') {
    const key=this.key(workout,exercise,mode);this.memory.delete(key);
    try {this.storage?.removeItem(key);}catch{}
  }
  selection(workout,exercise) {const v=this.read(this.key(workout,exercise,'selection'));return typeof v==='string'?v:null;}
  select(workout,exercise,id) {if(id)this.write(this.key(workout,exercise,'selection'),id);else this.remove(workout,exercise,'selection');}
  clearWorkout(workout) {
    const prefix=`sila-draft-v1:${workout}:`,keys=new Set(this.memory.keys());
    try {for(let i=0;i<(this.storage?.length||0);i++)keys.add(this.storage.key(i));}catch{}
    for(const key of keys)if(key?.startsWith(prefix)){this.memory.delete(key);try{this.storage?.removeItem(key);}catch{}}
  }
}
