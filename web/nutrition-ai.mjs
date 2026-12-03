import {date,text} from './domain.mjs';
import {shift} from './calendar.mjs';
import * as N from './nutrition.mjs';

export const AI_FORMAT='sila-na-trase-nutrition-ai-v1';
export const MAX_MENU_BYTES=1024*1024;
export const promptFields={
  days:'Liczba dni',kcal:'Kalorie dziennie',protein_g:'Białko (g)',fat_g:'Tłuszcze (g)',carbs_g:'Węglowodany (g)',
  meals:'Liczba posiłków dziennie',diet:'Rodzaj diety',preferred:'Preferowane produkty',excluded:'Wykluczone produkty',
  allergies:'Alergie i nietolerancje',prep:'Maksymalny czas przygotowania (min)',budget:'Budżet (opcjonalnie)',
  type:'Typ dnia treningowego',requirements:'Dodatkowe wymagania',
};
const supportedUnits=['g','ml',...Object.keys(N.portions)];
const list=(value,label,min,max)=>{
  if(!Array.isArray(value)||value.length<min||value.length>max)throw Error(`${label}: wymagana liczba pozycji od ${min} do ${max}.`);
  return value;
};
const record=(value,label)=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(`${label}: oczekiwano obiektu JSON.`);
  return value;
};
const number=(value,label,min,max,optional=false)=>{
  if(optional&&value==null)return null;
  if(typeof value!=='number')throw Error(`${label}: użyj liczby JSON.`);
  return N.quantity(value,label,{min,max});
};
const whole=(value,label,max)=>{
  const result=number(value,label,1,max);
  if(!Number.isInteger(result))throw Error(`${label}: podaj liczbę całkowitą.`);
  return result;
};
const optional=(value,label,max)=>text(value??'',label,max);

export function menuPrompt(input){
  const days=N.quantity(input.days,'Liczba dni',{min:1,max:31});
  const example={format:AI_FORMAT,name:'Jadłospis kolarski',days:1,daily_plans:[{day:1,day_type:'strength',targets:{kcal:2800,protein_g:140,fat_g:80,carbs_g:380},meals:[{name:'Owsianka',meal_type:'breakfast',servings:1,prepared_weight_g:null,ingredients:[{name:'Płatki owsiane, suche',amount:80,unit:'g'}],instructions:'Przygotuj płatki według instrukcji z opakowania.',notes:''}]}]};
  return `Ułóż jadłospis po polsku na ${days} dni. Przestrzegaj wykluczeń i alergii. Podawaj składniki i ilości całego opisanego dania, rozróżniaj masę surową i po przygotowaniu. Nie podawaj wymyślonych wartości produktów. Aplikacja przeliczy je na podstawie zatwierdzonych składników. Wynik to plan, nie dziennik spożycia.\n\n${Object.entries(promptFields).filter(([k])=>k!=='days'&&String(input[k]??'').trim()).map(([k,label])=>label+': '+optional(input[k],label,2000)).join('\n')}

Wygeneruj plik jadlospis.json albo jeden blok JSON. Trzymaj się dokładnie struktury poniżej. Przykład pokazuje format, nie cały jadłospis. Podaj wszystkie dni, numeruj je od 1 i podawaj do 12 posiłków oraz do 30 składników w każdym. Dopuszczalne meal_type: ${Object.keys(N.meals).join(', ')}. Dopuszczalne day_type: ${Object.keys(N.dayTypes).join(', ')}. Jednostki: ${supportedUnits.join(', ')}. Preferuj g i ml. Używaj liczb JSON.
${JSON.stringify(example,null,2)}`;
}

export function parseMenu(source){
  if(typeof source!=='string'||new TextEncoder().encode(source).length>MAX_MENU_BYTES)throw Error('Maksymalny rozmiar jadłospisu to 1 MB.');
  const input=source.trim(),block=/```(?:json)?\s*([\s\S]*?)```/i.exec(input)?.[1];
  let plan;
  try{plan=JSON.parse(input);}catch{try{plan=JSON.parse(block??input.slice(input.indexOf('{'),input.lastIndexOf('}')+1));}catch{throw Error('Wczytaj poprawny plik lub wklej cały blok JSON.');}}
  record(plan,'Jadłospis');
  if(plan.format!==AI_FORMAT)throw Error('Nieobsługiwana wersja jadłospisu.');
  const days=whole(plan.days,'Liczba dni',31),seen=new Set();
  let ingredientCount=0;
  const daily_plans=list(plan.daily_plans,'Dni',days,days).map(raw=>{
    record(raw,'Dzień');
    const day=whole(raw.day,'Numer dnia',days);
    if(seen.has(day))throw Error('Numer dnia występuje więcej niż raz.');
    seen.add(day);
    const day_type=raw.day_type==='training'?'strength':raw.day_type??'default';
    if(!Object.hasOwn(N.dayTypes,day_type))throw Error('Nieprawidłowy typ dnia.');
    const targets=record(raw.targets??{},'Cele dnia');
    const meals=list(raw.meals,'Posiłki',1,12).map(meal=>{
      record(meal,'Posiłek');
      if(!Object.hasOwn(N.meals,meal.meal_type))throw Error('Nieprawidłowy typ posiłku.');
      return {name:text(meal.name,'Nazwa posiłku',200,true),meal_type:meal.meal_type,
        servings:number(meal.servings??1,'Liczba porcji',0.001,100),prepared_weight_g:number(meal.prepared_weight_g,'Masa dania',0.001,100000,true),
        instructions:optional(meal.instructions,'Instrukcja',10000),notes:optional(meal.notes,'Notatka',2000),
        ingredients:list(meal.ingredients,'Składniki',1,30).map(ingredient=>{
          if(++ingredientCount>500)throw Error('Jadłospis może mieć maksymalnie 500 składników łącznie.');
          record(ingredient,'Składnik');
          if(!supportedUnits.includes(ingredient.unit))throw Error('Nieobsługiwana jednostka składnika.');
          return {name:text(ingredient.name,'Nazwa składnika',200,true),amount:number(ingredient.amount,'Ilość składnika',0.001,100000),unit:ingredient.unit};
        })};
    });
    return {day,day_type,targets:Object.fromEntries(N.goalKeys.map(k=>[k,number(targets[k],N.nutrientLabels[k],0,k==='kcal'?15000:2000,true)])),meals};
  }).sort((a,b)=>a.day-b.day);
  return {format:AI_FORMAT,name:text(plan.name,'Nazwa jadłospisu',200,true),days,daily_plans};
}

export function ingredientMatcher(state,catalog,profileId){
  const profile={...state,activeProfileId:profileId};
  const products=N.findProducts(profile,catalog).map(p=>({p,key:N.searchKey(p.name),names:[p.name,...(p.aliases??[])].map(N.searchKey),units:new Set(N.entryUnits(p).map(([key])=>key))}));
  const cache=new Map();
  return ingredient=>{
    const name=N.searchKey(ingredient.name),memo=ingredient.unit+'|'+name;
    if(cache.has(memo))return cache.get(memo);
    const compatible=products.filter(record=>record.units.has(ingredient.unit));
    const exact=compatible.filter(record=>record.names.includes(name));
    const tokens=name.split(' ').filter(token=>token.length>2);
    const options=(exact.length?exact:compatible.filter(record=>tokens.some(token=>record.key.includes(token)))).slice(0,8).map(record=>record.p);
    const result={selected:exact.length===1?exact[0].p.id:'',options};
    cache.set(memo,result);return result;
  };
}

export function applyMenu(state,catalog,plan,{start,profileId,selected,products,saveRecipes,keepMenu}){
  date(start);
  if(!state.profiles.some(p=>p.id===profileId))throw Error('Wybierz profil.');
  const days=plan.daily_plans.filter(day=>selected.has(day.day));
  if(!days.length)throw Error('Wybierz co najmniej jeden dzień do importu.');
  for(const old of N.rows(state,'menus',profileId))if(old.date===start&&JSON.stringify(old.plan)===JSON.stringify(plan)&&days.some(d=>old.selected.includes(d.day)))throw Error('Co najmniej jeden z tych dni został już zaimportowany.');
  const priorProfile=state.activeProfileId;
  state.activeProfileId=profileId;
  try{
    const menu=N.saveMenu(state,{name:plan.name,date:start,plan,selected:days.map(row=>row.day),template:Boolean(keepMenu)});
    let count=0,unmatched=0;
    for(const day of days){
      const currentDate=shift(start,day.day-1);
      day.meals.forEach((meal,mi)=>{
        const ingredients=meal.ingredients.map((ingredient,ii)=>{
          const value=products.get(`${day.day}_${mi}_${ii}`);
          if(!value)return {...ingredient,snapshot:{name:ingredient.name,base_unit:ingredient.unit,units:{},values:{},needs_product:true},values:{}};
          const product=N.resolveIngredient(state,catalog,value);
          return N.ingredientFromProduct(product,ingredient.amount,ingredient.unit);
        });
        const common={date:currentDate,meal_type:meal.meal_type,status:'planned',menu_id:menu.id};
        const complete=ingredients.every(i=>!i.snapshot.needs_product);
        if(complete){
          const total=N.sum(ingredients.map(i=>i.values)),recipe=saveRecipes?N.saveRecipe(state,meal,ingredients):{...meal,total};
          N.saveEntry(state,{...common,kind:'recipe',amount:meal.servings,unit:'serving',source_id:recipe.id??null,notes:meal.notes},N.recipeSnapshot(recipe));
          count++;
          return;
        }
        for(const ingredient of ingredients){
          if(ingredient.snapshot.needs_product)unmatched++;
          N.saveEntry(state,{...common,source_id:ingredient.source_id,amount:ingredient.amount,unit:ingredient.unit,notes:meal.name},ingredient.snapshot);
          count++;
        }
      });
    }
    return {count,unmatched,menu};
  }finally{state.activeProfileId=priorProfile;}
}
