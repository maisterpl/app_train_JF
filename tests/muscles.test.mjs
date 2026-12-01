import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../web/muscles.mjs';
import * as D from '../web/domain.mjs';
import * as B from '../web/backup.mjs';
const catalog=JSON.parse(readFileSync(new URL('../web/catalog.json',import.meta.url)));
const exercise=(snapshot={},sets=[{weight:'70',reps:8}])=>({snapshot:{name:'Test',mode:'reps',rm:'100',muscles:[{group:'quads',role:'primary'}],...snapshot},sets});
const result=e=>M.calculateMuscles({exercises:[e]});
function fixture(){const s=D.newState(catalog);D.seedDemo(s);return s;}
test('all 19 groups exist; every built-in exercise receives editable defaults without replacing edits',()=>{
  assert.equal(Object.keys(M.GROUPS).length,19);const s=fixture();assert(s.exercises.every(e=>M.assignments(e.muscles).length));s.exercises[0].muscles=[];M.migrateMuscles(s);assert.deepEqual(s.exercises[0].muscles,[]);D.validateState(s);
});
test('reference weighted set is one point; weights alone never compare different exercises',()=>{
  assert.equal(result(exercise()).groups.quads.points,1);assert.equal(result(exercise({rm:'200'},[{weight:'140',reps:8}])).groups.quads.points,1);
  assert.equal(result(exercise({rm:null},[{weight:'10',reps:8}])).groups.quads.points,result(exercise({rm:null},[{weight:'150',reps:8}])).groups.quads.points);
});
test('only actual positive sets count, plans and skipped flag cannot invent or remove performed work',()=>{
  const e=exercise({sets_min:100},[{weight:'70',reps:0},{weight:'70',reps:8}]);e.skipped=true;assert.equal(result(e).groups.quads.points,1);assert.equal(result(e).totalSets,1);assert.equal(result(exercise({},[])).groups.quads.points,0);
});
test('bodyweight and isometric/time sets have nonzero points with zero external weight',()=>{
  assert.equal(result(exercise({rm:null,basis:'none'},[{weight:'0',reps:8}])).groups.quads.points,1);
  assert.equal(result(exercise({rm:null,mode:'time'},[{weight:'0',seconds:30}])).groups.quads.points,1);
  assert.equal(result(exercise({rm:null,mode:'time'},[{weight:'0',seconds:60}])).groups.quads.points,2);
});
test('unilateral total/per-side convention never doubles automatically',()=>{
  assert.equal(result(exercise({muscle_options:{unilateral:true,count:'per_side'}})).groups.quads.points,2);
  assert.equal(result(exercise({muscle_options:{unilateral:true,count:'total'}})).groups.quads.points,1);
});
test('tempo, relative intensity and optional effort are bounded and deterministic',()=>{
  assert.equal(M.tempoSeconds('3-1-1-0'),5);assert.equal(M.tempoSeconds('3010'),4);assert.equal(M.tempoSeconds('kontrolowane'),null);
  assert.equal(result(exercise({tempo:'3-1-1-0'})).groups.quads.points,1.5);
  assert.equal(result(exercise({},[{weight:'70',reps:8,rpe:10}])).groups.quads.points,1.25);
  assert.equal(result(exercise({},[{weight:'70',reps:8,rir:2}])).groups.quads.points,1);
});
test('role defaults, individual overrides and configuration work independently',()=>{
  const e=exercise({muscles:[{group:'quads',role:'primary'},{group:'glutes',role:'secondary'},{group:'abs',role:'stabilizer'},{group:'calves',role:'secondary',weight:0.8}]});const r=result(e);assert.equal(r.groups.glutes.points,0.5);assert.equal(r.groups.abs.points,0.25);assert.equal(r.groups.calves.points,0.8);assert.equal(r.groups.glutes.secondarySets,1);
  const c=structuredClone(M.DEFAULT_CONFIG);c.weights.primary=1.5;assert.equal(M.calculateMuscles({exercises:[e]},c).groups.quads.points,1.5);
});
test('thresholds are absolute and never normalize a light workout to red',()=>{
  assert.equal(M.level(0),'none');assert.equal(M.level(0.5),'low');assert.equal(M.level(4),'medium');assert.equal(M.level(8),'high');assert.equal(M.level(result(exercise()).groups.quads.points),'low');
});
test('missing muscles and missing RM are explicit, without preventing completion',()=>{
  const r=result(exercise({muscles:[],rm:null}));assert.deepEqual(r.missing,['Test']);assert.equal(r.groups.quads.points,0);
  assert.match(result(exercise({rm:null})).assumptions[0],/brak 1RM/);
});
test('finish freezes assignments, settings and points; later edits cannot alter history',()=>{
  const s=fixture(),w=D.startWorkout(s,s.plans[0].id);D.saveSet(s,w.id,w.exercises[0].id,{weight:'70',reps:8});D.finish(s,w.id);
  const frozen=JSON.stringify(w.muscle_result);D.updateExercise(s,w.exercises[0].snapshot.exercise_id,{muscles:[]});s.muscle_config={...structuredClone(M.DEFAULT_CONFIG),high:10};assert.equal(JSON.stringify(w.muscle_result),frozen);assert(w.exercises[0].snapshot.muscles.length);D.validateState(s);
});
test('native backup remaps sessions while keeping muscle report and exercise assignments',async()=>{
  const s=fixture(),w=D.startWorkout(s,s.plans[0].id);D.saveSet(s,w.id,w.exercises[0].id,{weight:'70',reps:8});D.finish(s,w.id);const target=D.newState(catalog);B.importBackup(target,await B.parseBackup(JSON.stringify(B.makeBackup(s))));assert.deepEqual(target.workouts[0].muscle_result,w.muscle_result);D.validateState(target);
});
test('import restores calibration on a fresh device but preserves existing local calibration',async()=>{
  const s=fixture();s.muscle_config={...structuredClone(M.DEFAULT_CONFIG),high:10};const prepared=await B.parseBackup(JSON.stringify(B.makeBackup(s)));
  const fresh=D.newState(catalog);B.importBackup(fresh,prepared);assert.equal(fresh.muscle_config.high,10);
  const existing=D.newState(catalog);existing.muscle_config={...structuredClone(M.DEFAULT_CONFIG),high:12};B.importBackup(existing,prepared);assert.equal(existing.muscle_config.high,12);
});
test('older JSON remains valid without fields; no automatic retrospective calculation',async()=>{
  const s=fixture(),w=D.startWorkout(s,s.plans[0].id);D.finish(s,w.id);delete w.muscle_result;for(const e of s.exercises)delete e.muscles;for(const e of w.exercises)delete e.snapshot.muscles;
  const prepared=await B.parseBackup(JSON.stringify(B.makeBackup(s))),target=D.newState(catalog);B.importBackup(target,prepared);assert.equal(target.workouts[0].muscle_result,undefined);D.validateState(target);
});
test('validation rejects duplicate/unknown muscles, negative points, invalid configs and future algorithm versions',()=>{
  assert.throws(()=>M.assignments([{group:'unknown',role:'primary'}]));assert.throws(()=>M.assignments([{group:'abs',role:'primary'},{group:'abs',role:'secondary'}]));assert.throws(()=>M.assignments([{group:'abs',role:'primary',weight:-1}]));assert.throws(()=>M.validateConfig({...M.DEFAULT_CONFIG,high:2}));
  const w={exercises:[exercise()]},r=M.calculateMuscles(w);M.validateResult(r,w);r.groups.quads.points=-1;assert.throws(()=>M.validateResult(r,w));r.groups.quads.points=1;r.algorithm='future-v2';assert.throws(()=>M.validateResult(r,w));
});
