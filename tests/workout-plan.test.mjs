import test from 'node:test';
import assert from 'node:assert/strict';
import {workoutPlan,WorkoutDrafts} from '../web/workout-plan.mjs';
const ex=(id,sets_min,sets=[],extra={})=>({id,snapshot:{name:id,sets_min,...extra},sets,skipped:false});
const storage=()=>{const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const values=(w='w',e='e',id='set')=>({workout_id:w,exercise_id:e,id,weight:'12,5',reps:'7',note:'Szkic'});
test('overview uses performed sets, caps progress and handles timed/unknown targets',()=>{
  const result=workoutPlan({current_position:1,exercises:[ex('a',2,[{reps:8},{reps:8},{reps:0}]),ex('b',3,[{seconds:30}]),ex('c',null,[])]});
  assert.equal(result.required,5);assert.equal(result.done,3);assert.equal(result.percent,60);assert.equal(result.unknown,1);assert.equal(result.exercises[0].status,'completed');assert.equal(result.exercises[1].current,true);assert.equal(result.exercises[1].status,'partial');
  assert.equal(workoutPlan({current_position:0,exercises:[ex('a',2,[{reps:8},{reps:8},{reps:8}])]}).percent,100);
});
test('overview honors chosen US sets and distinguishes skipped exercises',()=>{
  const e=ex('a',1,[],{chosen_sets:3});e.skipped=true;const r=workoutPlan({current_position:0,exercises:[e]});assert.equal(r.required,3);assert.equal(r.exercises[0].status,'skipped');
});
test('drafts survive reload without mixing workouts, exercises or edits',()=>{
  const disk=storage(),a=new WorkoutDrafts(disk);a.save(values());a.save({...values(),weight:'22'},'saved-set');a.select('w','e','saved-set');a.save(values('other'));
  const b=new WorkoutDrafts(disk);assert.equal(b.get('w','e').weight,'12,5');assert.equal(b.get('w','e','saved-set').weight,'22');assert.equal(b.selection('w','e'),'saved-set');assert.equal(b.get('w','other'),null);
  b.remove('w','e','saved-set');b.select('w','e',null);assert.equal(b.get('w','e').id,'set');assert.equal(b.get('w','e','saved-set'),null);
  b.clearWorkout('w');assert.equal(new WorkoutDrafts(disk).get('w','e'),null);assert.equal(new WorkoutDrafts(disk).get('other','e').weight,'12,5');
});
test('blocked storage keeps input in memory and reports persistence limitation once',()=>{
  const errors=[],d=new WorkoutDrafts({setItem(){throw Error();},getItem(){throw Error();}},e=>errors.push(e));d.save(values());d.save({...values(),weight:'13'});assert.equal(d.get('w','e').weight,'13');assert.equal(errors.length,1);
});
test('malformed drafts do not populate form',()=>{const disk=storage(),d=new WorkoutDrafts(disk);disk.setItem(d.key('w','e'),'not json');assert.equal(d.get('w','e'),null);disk.setItem(d.key('w','e'),JSON.stringify({...values(),workout_id:'foreign'}));assert.equal(d.get('w','e'),null);});
