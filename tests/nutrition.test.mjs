import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as D from '../web/domain.mjs';
import * as N from '../web/nutrition.mjs';
import * as B from '../web/backup.mjs';
import {barcode,convertProduct,createFoodFacts} from '../web/nutrition-online.mjs';
import {applyMenu,ingredientMatcher,menuPrompt,parseMenu} from '../web/nutrition-ai.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../web/'+name,import.meta.url)));
const catalog=read('food-catalog.json');
const day='2026-12-02';
function state(){const s=D.newState(read('catalog.json'));D.seedDemo(s);return s;}
const banana=catalog.find(p=>p.id==='usda-173944');

test('nutrition migration is additive and idempotent and restores isolated profile data',async()=>{
  const s=state(), workout=D.startWorkout(s,s.plans[0].id), original=D.clone(workout);
  const old=await B.parseBackup(JSON.stringify(B.makeBackup(s)));
  assert.equal(old.data.nutrition,undefined);
  assert.equal(N.migrateNutrition(s),N.migrateNutrition(s));
  assert.deepEqual(workout,original);
  const first=s.activeProfileId;
  const product=N.saveProduct(s,{name:'Mój produkt',kcal:20});
  N.favorite(s,'product',product.id);
  D.addProfile(s,{name:'Drugi profil'});
  N.saveProduct(s,{name:'Prywatny produkt'});
  const prepared=await B.parseBackup(JSON.stringify(B.makeBackup(s,first)));
  assert.equal(prepared.data.nutrition.products.length,1);
  const restored=state();
  B.importBackup(restored,prepared);
  assert.equal(N.rows(restored,'products')[0].name,product.name);
  assert.equal(N.rows(restored,'favorites')[0].source_id,N.rows(restored,'products')[0].id);
  assert.equal(restored.workouts.length,1);
});

test('catalog source, Polish aliases, raw and cooked forms, product lifecycle',()=>{
  assert.equal(catalog.length,1500);
  assert.equal(new Set(catalog.map(p=>p.id)).size,1500);
  for(const p of catalog)assert.equal(p.source,'USDA SR Legacy');
  for(const p of catalog)assert(p.aliases[0]&&p.aliases[0]!==p.name);
  const s=state();
  const breast=N.findProducts(s,catalog,'piers z kurczaka').find(p=>p.id==='usda-171077');
  assert(breast.name.includes('na surowo'));
  assert.equal(N.resolveIngredient(s,catalog,breast.aliases[0]).id,breast.id);
  assert(N.findProducts(s,catalog,'platki owsiane').some(p=>p.id==='usda-173904'));
  assert.equal(N.findProducts(s,catalog,'ryz bialy dlugoziarnisty').length,2);
  const p=N.saveProduct(s,{name:'Żel',manufacturer:'Firma',barcode:'12345678',kcal:'105,5'});
  assert.equal(N.findProducts(s,catalog,'firma zel 12345678')[0].values.kcal,105.5);
  N.saveProduct(s,{...p,name:'Żel 2'},p.id);
  assert.throws(()=>N.saveProduct(s,{...p,name:'Inny'}),/kodem/);
  N.archiveProduct(s,p.id);
  assert.equal(N.findProducts(s,catalog,'12345678').length,0);
});

test('journal preserves snapshots across edits, converts portions and only counts consumption',()=>{
  const s=state();
  const product=N.saveProduct(s,{name:'Napój',base_unit:'ml',density:1.1,cup:250,kcal:40,protein_g:0,carbs_g:10});
  const snapshot=N.productSnapshot(product);
  assert.equal(N.calculateEntry(snapshot,1,'cup').values.kcal,100);
  assert(Math.abs(N.calculateEntry(snapshot,110,'g').values.carbs_g-10)<1e-10);
  assert.throws(()=>N.calculateEntry(N.productSnapshot(banana),1,'ml'),/przelicznika/);
  const row=N.saveEntry(s,{date:day,meal_type:'breakfast',unit:'ml',amount:200,source_id:product.id},snapshot);
  N.saveEntry(s,{date:day,meal_type:'breakfast',unit:'ml',amount:500,status:'planned'},snapshot);
  N.saveProduct(s,{...product,values:{kcal:60}},product.id);
  N.saveEntry(s,{amount:300},null,row.id);
  assert.deepEqual(N.intake(N.dayEntries(s,day)).values,{kcal:120,protein_g:0,fat_g:null,carbs_g:30,fiber_g:null,sugar_g:null,saturated_g:null,salt_g:null});
  const copies=N.copyEntries(s,{from:day,to:'2026-12-03',meal_type:'breakfast',target_meal:'lunch'});
  assert.equal(copies.length,2);
  assert.equal(copies[0].meal_type,'lunch');
  assert.equal(row.meal_type,'breakfast');
});

test('recipe totals, cooked weight, fractional servings, favorites and meal templates',()=>{
  const s=state(), ingredient=N.ingredientFromProduct(banana,200,'g'), base=banana.values.kcal;
  const recipe=N.saveRecipe(s,{name:'Koktajl',servings:4,prepared_weight_g:160,template:true},[ingredient]);
  assert.equal(recipe.total.kcal,base*2);
  assert.equal(recipe.per_serving.kcal,base/2);
  assert.equal(recipe.per_100g.kcal,base*1.25);
  const row=N.saveEntry(s,{date:day,meal_type:'breakfast',unit:'serving',amount:0.5,source_id:recipe.id,kind:'recipe'},N.recipeSnapshot(recipe));
  assert.equal(row.values.kcal,base/4);
  assert.equal(row.grams,20);
  const copy=N.copyEntries(s,{from:day,to:'2026-12-03'});
  assert.equal(copy[0].values.kcal,row.values.kcal);
  assert.equal(N.ingredientsFromMeal(s,day,'breakfast')[0].amount,0.5);
  N.favorite(s,'recipe',recipe.id);
  assert.equal(N.rows(s,'favorites')[0].source_id,recipe.id);
});

test('calendar distinguishes an empty date from a consumed zero and goals are effective-dated',()=>{
  const s=state(), old='2026-12-01', next='2026-12-03';
  N.saveGoal(s,{date:old,day_type:'default',kcal:2200,protein_g_kg:1.5});
  N.saveGoal(s,{date:next,day_type:'default',kcal:2500});
  N.saveGoal(s,{date:old,day_type:'race',kcal:3400});
  N.assignDayType(s,next,'race');
  assert.equal(N.effectiveGoal(s,day).values.kcal,2200);
  assert.equal(N.effectiveGoal(s,next).values.kcal,3400);
  assert.equal(N.intakeBand(undefined,{kcal:2000}).key,'empty');
  N.saveEntry(s,{date:day,meal_type:'lunch',amount:0,unit:'g'},N.productSnapshot(banana));
  assert.equal(N.dailyIntake(s,old,next).get(day).values.kcal,0);
  assert.equal(N.intakeBand({kcal:0},{kcal:2200}).key,'below');
  assert.equal(N.intakeBand({kcal:2200},{kcal:2200}).key,'within');
  assert.equal(N.estimateEnergy({weight:80,height:180,age:40,sex:'male',activity:1.5}).tdee,2595);
});

test('statistics exclude empty days and CSV omits planned food',()=>{
  const s=state(), last='2026-12-04';
  const snapshot=N.productSnapshot(banana), kcal=banana.values.kcal;
  N.saveEntry(s,{date:day,meal_type:'lunch',amount:100,unit:'g'},snapshot);
  N.saveEntry(s,{date:last,meal_type:'lunch',amount:900,unit:'g',status:'planned'},snapshot);
  const result=N.nutritionStatistics(s,day,last);
  assert.equal(result.logged,1);
  assert.equal(result.unlogged,2);
  assert.equal(result.averages.kcal,kcal);
  assert.equal(result.dates[2].avg7,kcal);
  assert.equal(result.dates[2].avg30,kcal);
  assert.equal(N.nutritionCSV(s,day,last).split('\r\n').length,2);
});

test('OFF search and barcode cache, missing values, errors, local persistence',async()=>{
  const remote={code:'3017620422003',product_name_pl:'Krem',nutrition_data_per:'100ml',serving_quantity:50,serving_quantity_unit:'ml',nutriments:{'energy-kcal_100g':123,proteins_100g:0}};
  let count=0,time=0;
  const client=createFoodFacts(async url=>{
    count++;
    if(url.hostname==='search.openfoodfacts.org')return {ok:true,json:async()=>({hits:[remote]})};
    if(url.pathname.includes('12345678'))return {status:404,ok:false};
    if(url.pathname.includes('23456789'))return {status:429,ok:false};
    return {ok:true,json:async()=>({product:remote})};
  },()=>time);
  assert.throws(()=>barcode('12345'),/kod/);
  assert.equal(barcode('12345678'),'12345678');
  const product=(await client('krem'))[0];
  assert.equal((await client('KREM'))[0],product);
  assert.equal(count,1);
  assert.equal(product.base_unit,'ml');
  assert.equal(product.values.protein_g,0);
  assert.equal(product.values.fat_g,null);
  assert.equal(convertProduct({...remote,image_front_small_url:'https://example.test/a.jpg'}).image,'');
  assert.equal((await client(product.barcode))[0].values.kcal,123);
  await assert.rejects(client('23456789'),/Odczekaj/);
  time+=2000;assert.deepEqual(await client('12345678'),[]);
  time+=2000;await assert.rejects(client('23456789'),/ograniczył/);
  const s=state(),saved=N.saveProduct(s,product);
  assert.equal(N.findProducts(s,[],product.barcode)[0].id,saved.id);
  assert.equal(saved.source,'Open Food Facts');
});

test('AI meal import validates data, matches aliases and preserves unknown ingredients and planned status',async()=>{
  const s=state(), id=s.activeProfileId;
  const original={format:'sila-na-trase-nutrition-ai-v1',name:'Kolarski',days:1,daily_plans:[{day:1,day_type:'training',meals:[
    {name:'Owsianka',meal_type:'breakfast',ingredients:[{name:'Płatki owsiane',amount:70,unit:'g'}]},
    {name:'Obiad',meal_type:'lunch',ingredients:[{name:'Nieznany składnik',amount:100,unit:'g'}]},
  ]}]};
  assert.match(menuPrompt({days:'3',allergies:'orzechy'}),/orzechy/);
  const plan=parseMenu('Oto plik:\n```json\n'+JSON.stringify(original)+'\n```');
  assert.throws(()=>parseMenu(JSON.stringify({...original,format:'other'})),/wersja/);
  const invalid=D.clone(original);invalid.daily_plans[0].meals[0].ingredients[0].amount=-20;
  assert.throws(()=>parseMenu(JSON.stringify(invalid)),/Ilość/);
  const match=ingredientMatcher(s,catalog,id);
  const selectedProduct=match(plan.daily_plans[0].meals[0].ingredients[0]).selected;
  assert.equal(selectedProduct,'usda-173904');
  const options={start:day,profileId:id,selected:new Set([1]),products:new Map([['1_0_0',`[${selectedProduct}]`]]),saveRecipes:true,keepMenu:true};
  const result=applyMenu(s,catalog,plan,options);
  assert.equal(result.unmatched,1);
  const [known,unknown]=N.dayEntries(s,day);
  assert.equal(known.status,'planned');
  assert.equal(unknown.snapshot.needs_product,true);
  assert.equal(N.intake([known,unknown]).count,0);
  assert.throws(()=>N.saveEntry(s,{status:'consumed'},null,unknown.id),/dopasuj/);
  N.saveEntry(s,{status:'partial',consumed_amount:0.5},null,known.id);
  assert.equal(N.intake([known,unknown]).count,1);
  assert.throws(()=>applyMenu(s,catalog,plan,options),/już zaimportowany/);
  const backup=await B.parseBackup(JSON.stringify(B.makeBackup(s,id)));
  const restored=state(); B.importBackup(restored,backup);
  const rows=N.dayEntries(restored,day);
  assert.equal(rows[1].snapshot.needs_product,true);
  assert.equal(rows[0].menu_id,N.rows(restored,'menus')[0].id);
  assert.equal(rows[0].source_id,N.rows(restored,'recipes')[0].id);
});
