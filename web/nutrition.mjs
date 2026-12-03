import {clone,date,text,uid,latest} from './domain.mjs';
import {shift} from './calendar.mjs';

export const nutrientLabels={kcal:'Kalorie',protein_g:'Białko',fat_g:'Tłuszcze',carbs_g:'Węglowodany',fiber_g:'Błonnik',sugar_g:'Cukry',saturated_g:'Tłuszcze nasycone',salt_g:'Sól'};
export const nutrients=Object.keys(nutrientLabels);
export const meals={breakfast:'Śniadanie',second_breakfast:'Drugie śniadanie',lunch:'Obiad',afternoon:'Podwieczorek',dinner:'Kolacja',snack:'Przekąski',pre_workout:'Przed treningiem',during_workout:'Podczas treningu',post_workout:'Po treningu'};
export const dayTypes={default:'Domyślny',rest:'Wolny',recovery:'Regeneracyjny',strength:'Trening siłowy',easy:'Lekki trening kolarski',intense:'Intensywny trening kolarski',long:'Długi trening',race:'Wyścigowy'};
export const portions={piece:'Sztuki',serving:'Porcje',tsp:'Łyżeczki',tbsp:'Łyżki',cup:'Szklanki'};
export const categories=['Warzywa','Owoce','Mięso','Ryby','Jajka','Nabiał','Pieczywo','Produkty zbożowe','Płatki śniadaniowe','Makarony','Ryż','Kasze','Rośliny strączkowe','Orzechy i nasiona','Oleje i tłuszcze','Słodycze','Napoje','Sosy','Przyprawy','Produkty gotowe','Odżywki białkowe','Odżywki węglowodanowe','Żele energetyczne','Batony energetyczne','Izotoniki','Produkty sportowe'];
const tables=['products','entries','recipes','goals','days','mealTypes','favorites','menus'];
const empty=()=>Object.fromEntries(tables.map(key=>[key,[]]));
export function migrateNutrition(state){state.nutrition??=empty();return state.nutrition;}
export const rows=(state,key,profileId=state.activeProfileId)=>(state.nutrition?.[key]??[]).filter(row=>row.profile_id===profileId);
const now=()=>new Date().toISOString();
export function quantity(value,label,{min=0,max=1000000,optional=false}={}){
  if(value==null||value===''){if(optional)return null;throw Error(`Podaj wartość pola „${label}”.`);}
  const raw=typeof value==='number'?value:typeof value==='string'&&/^\d+(?:[.,]\d+)?$/.test(value.trim())?Number(value.trim().replace(',','.')):NaN;
  if(!Number.isFinite(raw)||raw<min||raw>max)throw Error(`Niepoprawna wartość pola „${label}” (zakres ${min}–${max}).`);
  return raw;
}
const positive=(v,label)=>quantity(v,label,{min:0.000001});
export const searchKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ł','l').replace(/\s+/g,' ').trim();
export const nutritionValues=(input={})=>Object.fromEntries(nutrients.map(k=>[k,quantity(input[k],nutrientLabels[k],{optional:true,max:k==='kcal'?1000:100})]));
export const scale=(values,factor)=>Object.fromEntries(nutrients.map(key=>[key,values[key]==null?null:values[key]*factor]));
export const sum=values=>Object.fromEntries(nutrients.map(key=>[key,values.length&&values.every(value=>value[key]!=null)?values.reduce((n,value)=>n+value[key],0):null]));
export function owned(state,table,id){
  const row=rows(state,table).find(entry=>entry.id===id);
  if(!row)throw Error('Nie znaleziono rekordu w aktywnym profilu.');
  return row;
}
function save(state,table,values,id){
  const profile_id=state.activeProfileId;
  if(!state.profiles.some(p=>p.id===profile_id))throw Error('Wybierz aktywny profil.');
  const timestamp=now(), data=migrateNutrition(state)[table];
  if(id){const row=owned(state,table,id);Object.assign(row,values,{updated_at:timestamp});return row;}
  const row={...values,id:uid(),profile_id,created_at:timestamp,updated_at:timestamp};
  data.push(row);return row;
}
export function remove(state,table,id){
  const row=owned(state,table,id),data=migrateNutrition(state)[table];
  data.splice(data.indexOf(row),1);
}
export function mealOptions(state,profileId=state.activeProfileId){
  return {...meals,...Object.fromEntries(rows(state,'mealTypes',profileId).map(row=>[row.id,row.name]))};
}
export function addMealType(state,name){
  const label=text(name,'Nazwa posiłku',80,true);
  if(Object.values(mealOptions(state)).some(item=>searchKey(item)===searchKey(label)))throw Error('Taki typ posiłku już istnieje.');
  return save(state,'mealTypes',{name:label});
}
export function backupNutrition(state,profileId){
  if(!state.nutrition)return;
  if(profileId)for(const key of tables)state.nutrition[key]=rows(state,key,profileId);
}
export function restoreNutrition(target,source,profileIds){
  if(!source.nutrition)return;
  const data=migrateNutrition(target), ids=new Map(tables.flatMap(key=>source.nutrition[key].map(row=>[row.id,uid()])));
  const ref=id=>ids.get(id)??id;
  for(const key of tables)for(const original of source.nutrition[key]){
    const row=clone(original);row.id=ref(row.id);row.profile_id=profileIds.get(row.profile_id);
    for(const field of ['source_id','meal_type','menu_id'])if(row[field]!=null)row[field]=ref(row[field]);
    for(const ingredient of row.ingredients??[])if(ingredient.source_id)ingredient.source_id=ref(ingredient.source_id);
    data[key].push(row);
  }
}
export function validateNutrition(state){
  if(state.nutrition==null)return;
  const profileIds=new Set(state.profiles.map(p=>p.id)),ids=new Set();
  for(const key of tables){
    const dataset=state.nutrition[key];
    if(!Array.isArray(dataset)||dataset.length>50000)throw Error('Niepoprawna tabela danych żywieniowych.');
    for(const row of dataset){
      if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||!profileIds.has(row.profile_id))throw Error('Niepoprawny rekord lub profil danych żywieniowych.');
      ids.add(row.id);
      if(row.date!=null)date(row.date);
      if(row.name!=null)text(row.name,'Nazwa',200,true);
      if(key==='products')productFields(row);
      if(key==='entries'){
        date(row.date);
        if(!row.snapshot||!Object.hasOwn(statusNames,row.status)||!Object.hasOwn(mealOptions(state,row.profile_id),row.meal_type))throw Error('Niepoprawny wpis w dzienniku.');
        validateSnapshot(row.snapshot);
        quantity(row.amount,'Ilość');
        quantity(row.consumed_amount,'Spożyta ilość',{max:row.amount});
        if(!entryUnits(row.snapshot).some(([unit])=>unit===row.unit)||row.snapshot.needs_product&&isConsumed(row))throw Error('Niepoprawna jednostka lub status wpisu.');
        validateStoredValues(row.values);
        if(row.planned_values)validateStoredValues(row.planned_values);
      }
      if(key==='recipes'){
        text(row.name,'Nazwa przepisu',200,true);positive(row.servings,'Liczba porcji');
        if(!Array.isArray(row.ingredients)||!row.ingredients.length||row.ingredients.length>100)throw Error('Niepoprawne składniki przepisu.');
        for(const ingredient of row.ingredients){
          if(!ingredient)throw Error('Niepoprawny składnik przepisu.');
          text(ingredient.name,'Składnik',200,true);quantity(ingredient.amount,'Ilość składnika');
          validateSnapshot(ingredient.snapshot);validateStoredValues(ingredient.values);
        }
        for(const value of [row.total,row.per_serving])validateStoredValues(value);
        if(row.per_100g!=null)validateStoredValues(row.per_100g);
      }
      if(key==='goals'||key==='days'){
        date(row.date);if(!Object.hasOwn(dayTypes,row.day_type))throw Error('Niepoprawny typ dnia.');
        if(key==='goals'){
          validateStoredValues(row.values);validateStoredValues(row.per_kg);
          quantity(row.tolerance,'Tolerancja',{max:100});
        }
      }
      if(key==='mealTypes')text(row.name,'Nazwa posiłku',80,true);
      if(key==='favorites'&&(!['product','recipe'].includes(row.kind)||typeof row.source_id!=='string'))throw Error('Niepoprawne ulubione.');
      if(key==='menus'&&(!row.plan||row.plan.format!=='sila-na-trase-nutrition-ai-v1'||!Array.isArray(row.plan.daily_plans)||!Array.isArray(row.selected)))throw Error('Niepoprawny zapisany jadłospis.');
    }
  }
}
function validateStoredValues(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Brak wartości odżywczych w rekordzie.');
  for(const nutrient of nutrients)if(value[nutrient]!=null&&(typeof value[nutrient]!=='number'||!Number.isFinite(value[nutrient])||value[nutrient]<0))throw Error('Niepoprawna wartość odżywcza w rekordzie.');
}
function validateSnapshot(snapshot){
  if(!snapshot||typeof snapshot!=='object')throw Error('Brak kopii danych produktu.');
  text(snapshot.name,'Nazwa produktu w historii',200,true);
  validateStoredValues(snapshot.values);
  if(snapshot.base_unit==='recipe'){
    positive(snapshot.servings,'Liczba porcji');
    quantity(snapshot.prepared_weight_g,'Masa dania',{optional:true,min:0.000001});
    const ingredients=snapshot.ingredients_per_serving;
    if(ingredients!=null){
      if(!Array.isArray(ingredients)||ingredients.length>100)throw Error('Niepoprawna lista składników na porcję.');
      for(const item of ingredients){
        text(item?.name,'Nazwa składnika',200,true);
        text(item.unit,'Jednostka składnika',20,true);
        quantity(item.amount,'Ilość na porcję',{max:Number.MAX_VALUE});
      }
    }
  } else if(!['g','ml'].includes(snapshot.base_unit)&&!(snapshot.needs_product&&Object.hasOwn(portions,snapshot.base_unit)))throw Error('Niepoprawna jednostka bazowa.');
}

function productFields(input){
  const base_unit=input.base_unit??'g';
  if(!['g','ml'].includes(base_unit))throw Error('Wybierz g lub ml.');
  const barcode=text(input.barcode??'','Kod kreskowy',14);
  if(barcode&&!/^\d{8,14}$/.test(barcode))throw Error('Kod kreskowy musi mieć 8–14 cyfr.');
  const units=Object.fromEntries(Object.keys(portions).map(key=>[key,quantity(input.units?.[key]??input[key],portions[key],{optional:true,min:0.000001})]).filter(([,v])=>v!=null));
  return {name:text(input.name,'Nazwa produktu',200,true),aliases:(Array.isArray(input.aliases)?input.aliases:String(input.aliases??'').split(',')).map(value=>text(value,'Alternatywna nazwa',200)).filter(Boolean).slice(0,30),
    manufacturer:text(input.manufacturer??'','Producent',160),category:text(input.category??'','Kategoria',120),barcode,base_unit,
    density:quantity(input.density,'Gęstość g/ml',{optional:true,min:0.000001}),default_amount:positive(input.default_amount??100,'Domyślna porcja'),units,
    values:nutritionValues(input.values??input),source:text(input.source??'Etykieta użytkownika','Źródło',80),external_id:text(input.external_id??'','Identyfikator źródłowy',100),
    custom:input.source!=='Open Food Facts',archived:Boolean(input.archived)};
}
export function saveProduct(state,input,id){
  const prior=id?owned(state,'products',id):null;
  const fields=productFields({...input,source:prior?.source??input.source,external_id:prior?.external_id??input.external_id,archived:prior?.archived??input.archived});
  if(fields.barcode&&rows(state,'products').some(p=>p.id!==id&&!p.archived&&p.barcode===fields.barcode))throw Error('Produkt z tym kodem jest już w profilu.');
  return save(state,'products',fields,id);
}
export function archiveProduct(state,id){
  const row=owned(state,'products',id);return save(state,'products',{archived:true},row.id);
}
const index=new WeakMap();
export function findProducts(state,catalog,query='',order='name'){
  const custom=rows(state,'products').filter(p=>!p.archived), publicRows=catalog??[];
  if(!index.has(publicRows))index.set(publicRows,publicRows.map(p=>[p,productKey(p)]));
  const tokens=searchKey(query).split(' ').filter(Boolean);
  const records=[...custom.map(p=>[p,productKey(p)]),...index.get(publicRows)].filter(([,key])=>tokens.every(token=>key.includes(token))).map(([p])=>p);
  const usage=new Map();
  if(order==='recent'||order==='frequent')for(const entry of rows(state,'entries')){
    if(!entry.source_id||entry.status==='planned'||entry.status==='skipped')continue;
    const prev=usage.get(entry.source_id)??{count:0,date:''};
    prev.count++;if(entry.date>prev.date)prev.date=entry.date;usage.set(entry.source_id,prev);
  }
  const favorite=new Set(rows(state,'favorites').filter(r=>r.kind==='product').map(r=>r.source_id));
  const sort=(a,b)=>a.name.localeCompare(b.name,'pl');
  if(order==='favorite')return records.filter(p=>favorite.has(p.id)).sort(sort);
  if(order==='recent')return records.filter(p=>usage.has(p.id)).sort((a,b)=>usage.get(b.id).date.localeCompare(usage.get(a.id).date)||sort(a,b));
  if(order==='frequent')return records.filter(p=>usage.has(p.id)).sort((a,b)=>usage.get(b.id).count-usage.get(a.id).count||sort(a,b));
  return records.sort(sort);
}
const productKey=p=>searchKey([p.name,...(p.aliases??[]),p.manufacturer,p.category,p.barcode].join(' '));
export function favorite(state,kind,id){
  const previous=rows(state,'favorites').find(row=>row.kind===kind&&row.source_id===id);
  return previous?remove(state,'favorites',previous.id):save(state,'favorites',{kind,source_id:id});
}
export function sourceProduct(state,catalog,id){
  const product=rows(state,'products').find(row=>row.id===id)??catalog.find(row=>row.id===id);
  if(!product||product.archived)throw Error('Wybierz dostępny produkt.');
  return product;
}
export function resolveIngredient(state,catalog,input){
  const key=searchKey(input),selected=/\[([^\]]+)\]$/.exec(input)?.[1];
  if(selected)return sourceProduct(state,catalog,selected);
  const matches=findProducts(state,catalog,input).filter(p=>[p.name,...(p.aliases??[])].some(label=>searchKey(label)===key));
  if(matches.length!==1)throw Error(matches.length?`Wybierz konkretny produkt z podpowiedzi: ${input}.`:`Brak produktu: ${input}. Dodaj go w zakładce Produkty.`);
  return matches[0];
}
export function productSnapshot(product){
  return clone({name:product.name,base_unit:product.base_unit,units:product.units??{},density:product.density??null,values:product.values,default_amount:product.default_amount,source:product.source});
}
export function entryUnits(snapshot){
  if(snapshot.needs_product)return [[snapshot.base_unit,portions[snapshot.base_unit]??snapshot.base_unit]];
  if(snapshot.base_unit==='recipe'){
    return [['serving','Porcje'],...(snapshot.prepared_weight_g?[['g','Gramy']]:[])];
  }
  const base=[snapshot.base_unit,snapshot.base_unit==='ml'?'Mililitry':'Gramy'];
  return [base,...(snapshot.density?(snapshot.base_unit==='g'?[['ml','Mililitry']]:[['g','Gramy']]):[]),
    ...Object.entries(portions).filter(([key])=>snapshot.units?.[key]>0)];
}
export function calculateEntry(snapshot,amount,unit){
  const number=quantity(amount,'Ilość');
  if(!entryUnits(snapshot).some(([key])=>key===unit))throw Error('Dla tej jednostki brakuje przelicznika.');
  if(snapshot.needs_product)return {grams:unit==='g'?number:null,servings:null,values:scale({},0)};
  if(snapshot.base_unit==='recipe'){
    const servings=unit==='g'?number/snapshot.prepared_weight_g*snapshot.servings:number;
    return {grams:snapshot.prepared_weight_g?servings/snapshot.servings*snapshot.prepared_weight_g:null,servings,values:scale(snapshot.values,servings/snapshot.servings)};
  }
  const base=unit===snapshot.base_unit?number
    :unit==='g'?number/snapshot.density:unit==='ml'?number*snapshot.density
    :number*snapshot.units[unit];
  const grams=snapshot.base_unit==='g'?base:snapshot.density?base*snapshot.density:null;
  return {grams,servings:unit==='serving'?number:snapshot.units.serving?base/snapshot.units.serving:null,values:scale(snapshot.values,base/100)};
}
const statusNames={planned:'Zaplanowany',consumed:'Spożyty',partial:'Częściowo spożyty',skipped:'Pominięty'};
export {statusNames};
export function saveEntry(state,input,snapshot,id){
  const prior=id?owned(state,'entries',id):null;
  const current=prior?.snapshot?.needs_product&&snapshot?snapshot:prior?.snapshot??snapshot;
  if(!current)throw Error('Wybierz produkt lub przepis.');
  const day=date(input.date??prior?.date),meal_type=input.meal_type??prior?.meal_type;
  if(!Object.hasOwn(mealOptions(state),meal_type))throw Error('Wybierz typ posiłku.');
  const time=text(input.time??prior?.time??'','Godzina',5);
  if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Niepoprawna godzina.');
  const status=input.status??prior?.status??'consumed';
  if(!Object.hasOwn(statusNames,status))throw Error('Wybierz status posiłku.');
  if(current.needs_product&&['consumed','partial'].includes(status))throw Error('Najpierw dopasuj składnik do produktu.');
  const amount=quantity(input.amount??prior?.amount,'Ilość'),unit=input.unit??prior?.unit??current.base_unit;
  const planned=calculateEntry(current,amount,unit);
  const consumed_amount=status==='consumed'?amount:status==='partial'?quantity(input.consumed_amount??prior?.consumed_amount,'Spożyta ilość',{max:amount}):0;
  const values=status==='consumed'?planned.values:calculateEntry(current,consumed_amount,unit).values;
  return save(state,'entries',{date:day,time,meal_type,status,amount,unit,consumed_amount,
    grams:planned.grams,servings:planned.servings,values,planned_values:planned.values,
    notes:text(input.notes??prior?.notes??'','Notatka',2000),snapshot:clone(current),
    source_id:prior?.snapshot?.needs_product&&snapshot?input.source_id:prior?.source_id??input.source_id??null,kind:prior?.kind??input.kind??'product',menu_id:prior?.menu_id??input.menu_id??null},id);
}
export const isConsumed=row=>row.status==='consumed'||row.status==='partial';
export function dayEntries(state,day,profileId=state.activeProfileId){
  return rows(state,'entries',profileId).filter(row=>row.date===day);
}
export function intake(entries){
  const consumed=entries.filter(isConsumed);
  return {count:consumed.length,values:sum(consumed.map(row=>row.values))};
}
export function dailyIntake(state,start,end,profileId=state.activeProfileId){
  const grouped=new Map();
  for(const row of rows(state,'entries',profileId)){
    if(row.date<start||row.date>end||!isConsumed(row))continue;
    if(!grouped.has(row.date))grouped.set(row.date,[]);
    grouped.get(row.date).push(row);
  }
  return new Map([...grouped].map(([day,records])=>[day,intake(records)]));
}
export function intakeBand(values,goal,tolerance=10){
  if(values==null)return {key:'empty',label:'Brak spożycia'};
  if(values.kcal==null||!goal?.kcal)return {key:'empty',label:values.kcal==null?'Brak danych kcal':'Brak celu kcal'};
  const ratio=100*values.kcal/goal.kcal;
  return ratio<100-tolerance?{key:'below',label:'Poniżej zakresu'}:ratio>100+tolerance?{key:'above',label:'Powyżej zakresu'}:{key:'within',label:'W zakresie'};
}
export const goalKeys=nutrients.slice(0,5);
export const profileWeight=(state,day,profileId=state.activeProfileId)=>Number(latest(state.weights,profileId,day)?.value)||null;
export function dayType(state,day,profileId=state.activeProfileId){
  return rows(state,'days',profileId).find(r=>r.date===day)?.day_type??'default';
}
export function assignDayType(state,day,type){
  date(day);
  if(!Object.hasOwn(dayTypes,type))throw Error('Wybierz prawidłowy typ dnia.');
  const prior=rows(state,'days').find(r=>r.date===day);
  return save(state,'days',{date:day,day_type:type},prior?.id);
}
export function saveGoal(state,input){
  const effective=date(input.date),day_type=input.day_type;
  if(!Object.hasOwn(dayTypes,day_type))throw Error('Wybierz typ dnia.');
  const values=Object.fromEntries(goalKeys.map(k=>[k,quantity(input[k],nutrientLabels[k],{optional:true,max:k==='kcal'?15000:2000})]));
  const per_kg=Object.fromEntries(goalKeys.slice(1).map(k=>[k,quantity(input[k+'_kg'],nutrientLabels[k]+' g/kg',{optional:true,max:30})]));
  if(![...Object.values(values),...Object.values(per_kg)].some(v=>v!=null))throw Error('Podaj co najmniej jeden cel.');
  for(const k of Object.keys(per_kg))if(per_kg[k]!=null&&values[k]!=null)throw Error(`Dla „${nutrientLabels[k]}” podaj gramy albo g/kg.`);
  const tolerance=quantity(input.tolerance??10,'Tolerancja',{max:100});
  const prior=rows(state,'goals').find(r=>r.date===effective&&r.day_type===day_type);
  return save(state,'goals',{date:effective,day_type,values,per_kg,tolerance},prior?.id);
}
export function effectiveGoal(state,day,profileId=state.activeProfileId){
  const type=dayType(state,day,profileId);
  const candidates=rows(state,'goals',profileId).filter(r=>r.date<=day).sort((a,b)=>b.date.localeCompare(a.date));
  const goal=candidates.find(r=>r.day_type===type)??candidates.find(r=>r.day_type==='default');
  if(!goal)return null;
  const weight=profileWeight(state,day,profileId),values={...goal.values};
  for(const key of goalKeys.slice(1))if(goal.per_kg[key]!=null)values[key]=weight==null?null:goal.per_kg[key]*weight;
  return {...goal,values,weight};
}
export function estimateEnergy(input){
  const weight=quantity(input.weight,'Masa (kg)',{min:20,max:400}),height=quantity(input.height,'Wzrost (cm)',{min:100,max:250}),
    age=quantity(input.age,'Wiek',{min:18,max:120}), activity=quantity(input.activity,'Poziom aktywności',{min:1,max:3});
  if(!['female','male'].includes(input.sex))throw Error('Wybierz wariant wzoru.');
  const bmr=10*weight+6.25*height-5*age+(input.sex==='male'?5:-161),tdee=bmr*activity;
  const adjustment=quantity(input.adjustment||0,'Ręczna korekta kcal',{max:1500});
  const calculated=tdee+(input.direction==='gain'?adjustment:input.direction==='loss'?-adjustment:0);
  return {bmr,tdee,calculated};
}
export function copyEntries(state,{from,to,meal_type,target_meal,id}){
  date(to);if(!id)date(from);
  const selected=id?[owned(state,'entries',id)]:dayEntries(state,from).filter(row=>!meal_type||row.meal_type===meal_type);
  if(!selected.length)throw Error('Brak wpisów do skopiowania.');
  return selected.map(row=>saveEntry(state,{...row,date:to,meal_type:target_meal||row.meal_type},row.snapshot));
}
export function consumeMeal(state,day,mealType){
  const pending=dayEntries(state,date(day)).filter(row=>row.meal_type===mealType&&row.status==='planned');
  if(pending.some(row=>row.snapshot.needs_product))throw Error('Dopasuj brakujące produkty przed zatwierdzeniem całego posiłku.');
  return pending.map(row=>saveEntry(state,{status:'consumed'},null,row.id));
}
export function ingredientFromProduct(product,amount,unit){
  const snapshot=productSnapshot(product), numeric=positive(amount,'Ilość składnika'), computed=calculateEntry(snapshot,numeric,unit);
  return {source_id:product.id,name:product.name,amount:numeric,unit,grams:computed.grams,snapshot,values:computed.values};
}
export function ingredientsFromMeal(state,day,mealType){
  return dayEntries(state,date(day)).filter(row=>row.meal_type===mealType&&row.status!=='skipped').map(row=>{
    const amount=isConsumed(row)?row.consumed_amount:row.amount;
    const computed=calculateEntry(row.snapshot,amount,row.unit);
    return {source_id:row.source_id,name:row.snapshot.name,amount,unit:row.unit,snapshot:row.snapshot,grams:computed.grams,values:computed.values};
  });
}
export function saveRecipe(state,input,ingredients,id){
  if(!Array.isArray(ingredients)||!ingredients.length||ingredients.length>100)throw Error('Przepis musi mieć od 1 do 100 składników.');
  if(ingredients.some(ingredient=>ingredient.snapshot?.needs_product))throw Error('Dopasuj brakujące produkty przed zapisaniem przepisu.');
  const servings=positive(input.servings??1,'Liczba porcji');
  const prepared_weight_g=quantity(input.prepared_weight_g,'Masa gotowego dania',{optional:true,min:0.000001});
  const total=sum(ingredients.map(i=>i.values));
  return save(state,'recipes',{name:text(input.name,'Nazwa przepisu',200,true),description:text(input.description??'','Opis',2000),
    instructions:text(input.instructions??'','Przygotowanie',10000),notes:text(input.notes??'','Notatka',2000),category:text(input.category??'','Kategoria',120),
    ingredients:clone(ingredients),servings,prepared_weight_g,total,per_serving:scale(total,1/servings),per_100g:prepared_weight_g?scale(total,100/prepared_weight_g):null,template:Boolean(input.template)},id);
}
export function recipeSnapshot(recipe){
  return {name:recipe.name,base_unit:'recipe',prepared_weight_g:recipe.prepared_weight_g,servings:recipe.servings,values:clone(recipe.total),default_amount:1,instructions:recipe.instructions??'',ingredients_per_serving:recipeIngredientsPerServing(recipe)};
}
export function resolveReadyRecipe(state,catalog,recipe){
  const ingredients=recipe.ingredients.map(item=>ingredientFromProduct(sourceProduct(state,catalog,item.product_id),item.amount,item.unit));
  return {...recipe,ingredients,total:sum(ingredients.map(item=>item.values))};
}
export function recipeIngredientsPerServing(recipe){
  return recipe.ingredients.map(({name,amount,unit})=>({name,amount:amount/recipe.servings,unit}));
}
export function shoppingList(selections){
  if(!selections.length)throw Error('Wybierz co najmniej jedno danie.');
  const grouped=new Map();
  for(const {recipe,servings} of selections){
    const multiplier=quantity(servings,'Liczba porcji',{min:0.01,max:100})/recipe.servings;
    for(const ingredient of recipe.ingredients){
      const {name}=ingredient,grams=ingredient.grams,unit=grams==null?ingredient.unit:'g';
      const amount=(grams??ingredient.amount)*multiplier;
      const key=JSON.stringify([ingredient.product_id??ingredient.source_id??searchKey(name),unit]);
      const existing=grouped.get(key);
      if(existing)existing.amount+=amount;
      else grouped.set(key,{name,amount,unit});
    }
  }
  return [...grouped.values()].sort((a,b)=>a.name.localeCompare(b.name,'pl'));
}
export function saveMenu(state,input){return save(state,'menus',input);}
export function nutritionStatistics(state,start,end){
  date(start);date(end);
  if(end<start||end>shift(start,365))throw Error('Wybierz prawidłowy zakres do 366 dni.');
  const consumed=dailyIntake(state,shift(start,-29),end),dates=[],counted=[];
  const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
  for(let day=start;day<=end;day=shift(day,1)){
    const entry=consumed.get(day),values=entry?.values??{},goal=effectiveGoal(state,day);
    const weight=profileWeight(state,day);
    const perKg=Object.fromEntries(['protein_g','fat_g','carbs_g'].map(k=>[k,weight&&values[k]!=null?values[k]/weight:null]));
    const energy=[values.protein_g,values.fat_g,values.carbs_g].every(v=>v!=null)?[4*values.protein_g,9*values.fat_g,4*values.carbs_g]:[];
    const fromMacros=energy.reduce((a,b)=>a+b,0);
    const rolling=days=>mean(Array.from({length:days},(_,i)=>consumed.get(shift(day,-i))?.values.kcal).filter(v=>v!=null));
    const row={day,logged:Boolean(entry),values,goal:goal?.values,band:intakeBand(entry?.values,goal?.values,goal?.tolerance).key,perKg,energy:fromMacros>0?energy.map(v=>100*v/fromMacros):[],avg7:rolling(7),avg30:rolling(30)};
    dates.push(row);if(entry)counted.push(row);
  }
  const samples=Object.fromEntries(goalKeys.map(k=>[k,counted.map(row=>row.values[k]).filter(v=>v!=null)]));
  const averages=Object.fromEntries(goalKeys.map(k=>[k,mean(samples[k])]));
  const sampleCounts=Object.fromEntries(goalKeys.map(k=>[k,samples[k].length]));
  const withGoal=counted.filter(row=>row.band!=='empty');
  const counts=new Map();
  for(const entry of rows(state,'entries').filter(row=>row.date>=start&&row.date<=end&&isConsumed(row))){
    const key=entry.kind+'|'+(entry.source_id??entry.snapshot.name), prior=counts.get(key);
    counts.set(key,{name:entry.snapshot.name,kind:entry.kind,count:(prior?.count??0)+1});
  }
  return {dates,averages,sampleCounts,logged:counted.length,unlogged:dates.length-counted.length,withGoal:withGoal.length,within:withGoal.filter(row=>row.band==='within').length,
    top:[...counts.values()].sort((a,b)=>b.count-a.count)};
}
export function nutritionCSV(state,start,end){
  date(start);date(end);
  const labels=mealOptions(state);
  const cell=value=>`"${String(value??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')}"`;
  const result=[['Data','Godzina','Posiłek','Produkt lub przepis','Spożyta ilość','Jednostka','Spożyte g',...nutrients.map(k=>nutrientLabels[k])]];
  for(const row of rows(state,'entries').filter(r=>r.date>=start&&r.date<=end&&isConsumed(r)).sort((a,b)=>a.date.localeCompare(b.date))){
    const consumed=calculateEntry(row.snapshot,row.consumed_amount,row.unit);
    result.push([row.date,row.time,labels[row.meal_type],row.snapshot.name,row.consumed_amount,row.unit,consumed.grams,...nutrients.map(k=>row.values[k])]);
  }
  return '\ufeff'+result.map(row=>row.map(cell).join(';')).join('\r\n');
}
