import * as N from './nutrition.mjs';
import {byId,date,today,formatNumber} from './domain.mjs';
import {shift,period} from './calendar.mjs';
import {promptFields,ingredientMatcher,MAX_MENU_BYTES} from './nutrition-ai.mjs';

const sections={journal:'Dziennik żywieniowy',products:'Produkty spożywcze',recipes:'Moje przepisy',favorites:'Ulubione produkty',stats:'Statystyki',goals:'Cele żywieniowe',ai:'Posiłki AI'};
export const core=N.nutrients.slice(0,4);
const dayPath=(day,section='journal',extra='')=>`nutrition/${day}/${section}${extra}`;
export const display=value=>value==null?'—':formatNumber(Math.round(value*10)/10);
export const summary=values=>core.map(key=>`${N.nutrientLabels[key]}: ${display(values[key])} ${key==='kcal'?'kcal':'g'}`).join(' · ');
function preparation(ingredients,instructions,esc){
  return `${Array.isArray(ingredients)&&ingredients.length?`<p><strong>Składniki na jedną porcję</strong></p><ul>${ingredients.map(item=>`<li>${esc(item.name)} · ${formatNumber(item.amount)} ${esc(item.unit)}</li>`).join('')}</ul>`:''}
  ${instructions?`<p>${esc(instructions)}</p>`:''}`;
}
const tableOptions=values=>Object.entries(values);

export function nutritionView(state,route,catalog,helpers,readyRecipes=[]){
  const {head}=helpers,base=helpers;
  let control=0;
  const unique=html=>html.replace(/\b(id|for)="([^"]+)"/g,(_,attr,id)=>`${attr}="${id}-nutrition-${control}"`);
  helpers={...base,...Object.fromEntries(['field','select','textarea'].map(key=>[key,(...args)=>{control++;return unique(base[key](...args));}]))};
  const day=route[1]||today();date(day);
  const section=Object.hasOwn(sections,route[2])?route[2]:'journal';
  const content=section==='products'||section==='favorites'?productsView(state,day,section,route,catalog,helpers)
    :section==='journal'?journalView(state,day,route,catalog,helpers,readyRecipes)
    :section==='recipes'?recipesView(state,day,route,catalog,helpers,readyRecipes)
    :section==='goals'?goalsView(state,day,helpers)
    :section==='stats'?statisticsView(state,day,route,helpers)
    :aiView(state,day,route,helpers);
  return head('Posiłki','')+`<nav class="nutrition-nav" aria-label="Nawigacja żywieniowa">${tableOptions(sections).map(([key,label])=>`<a href="#/${dayPath(day,key)}" ${key===section?'aria-current="page"':''}>${label}</a>`).join('')}</nav><div class="nutrition-content">${content}</div>`;
}

const pathPart=value=>encodeURIComponent(value);
const part=value=>value?decodeURIComponent(value):'';
const readyFilters=[['','Wszystkie'],['redukcja','Lżejsze dania'],['sportowe','Dania sportowe']];
export function readyRecipePath(day,tag='',query='',meal=''){
  const filter=readyFilters.some(([key])=>key===tag)?tag:'';
  return dayPath(day,'recipes',`/catalog/${filter||'-'}/${pathPart(query||' ')}${meal?'/'+pathPart(meal):''}`);
}
const productLetters=[...'AĄBCĆDEĘFGHIJKLŁMNŃOÓPQRSŚTUVWXYZŹŻ'];
export function productListPath(day,section,query='',order='name',page=1,letter='',category=''){
  const initial=productLetters.includes(letter)?pathPart(letter):'';
  const suffix=category?`/${initial||'-'}/${pathPart(category)}`:initial?'/'+initial:'';
  return dayPath(day,section,`/results/${pathPart(query||' ')}/${order}/${page}${suffix}`);
}
const productOptions=products=>[['','Wybierz produkt'],...products.map(p=>[p.id,p.name])];
const catalogProduct=(s,catalog,id)=>N.rows(s,'products').find(p=>p.id===id)??catalog.find(p=>p.id===id);
function productsView(state,day,section,route,catalog,h){
  const {field,select,hidden,link,esc}=h;
  if(route[3]==='online')return `<section class="card"><h2>Open Food Facts</h2>
    <p>Wyszukiwanie wymaga internetu. Do Open Food Facts trafi tylko wpisana nazwa albo kod produktu.</p>
    <form data-form="nutrition-online">${field('query','Nazwa lub kod kreskowy',part(route[4]),'required maxlength="160"')}
    <div class="actions"><button>Szukaj online lub po kodzie</button><button type="button" class="secondary" data-nutrition-camera>Skanuj kod kreskowy</button></div>
    <div id="nutrition-camera" hidden><video muted playsinline aria-label="Podgląd aparatu"></video><button type="button" class="secondary" data-nutrition-camera-stop>Zatrzymaj aparat</button></div></form>
    <p id="nutrition-camera-status" role="status"></p><div id="nutrition-online-results"></div>
    ${link(dayPath(day,'products','/new'),'Dodaj z etykiety')}
    <p><a href="https://world.openfoodfacts.org/terms-of-use" target="_blank" rel="noopener noreferrer">Open Food Facts · ODbL · zdjęcia CC BY-SA</a></p></section>`;
  if(route[3]==='edit'||route[3]==='new'){
    const original=route[4]&&route[4]!=='-'?catalogProduct(state,catalog,part(route[4])):null;
    const edit=route[3]==='edit';
    const p=edit?N.owned(state,'products',part(route[4])):original??{};
    return `<form class="card" data-form="nutrition-product">${hidden('id',edit?p.id:'')}${hidden('day',day)}<h2>${edit?'Edytuj produkt':'Nowy produkt'}</h2>
      ${field('name','Nazwa',p.name??part(route[6]),'required maxlength="200"')}${field('aliases','Alternatywne nazwy, oddzielone przecinkiem',p.aliases?.join(', ')??'')}
      ${field('manufacturer','Producent',p.manufacturer??'')}${select('category','Kategoria',[['','Wybierz kategorię'],...N.categories.map(x=>[x,x])],p.category??'')}
      ${field('barcode','Kod kreskowy',edit?p.barcode??'':route[5]==='-'?'':route[5]??'','inputmode="numeric" pattern="[0-9]{8,14}"')}
      ${select('base_unit','Jednostka bazowa',[['g','g'],['ml','ml']],p.base_unit??'g')}
      <h3>Wartości z etykiety na 100 g lub 100 ml</h3>
      <div class="form-grid">${N.nutrients.map(k=>field(k,N.nutrientLabels[k]+(k==='kcal'?' (kcal)':' (g)'),p.values?.[k]??'','inputmode="decimal"')).join('')}</div>
      <h3>Przeliczniki porcji</h3><p>Podaj ilość jednostek bazowych w jednej porcji, sztuce, łyżce lub szklance, jeśli znasz przelicznik.</p>
      ${field('density','Gęstość (g/ml)',p.density??'','inputmode="decimal"')}${field('default_amount','Domyślna ilość w jednostce bazowej',p.default_amount??100,'inputmode="decimal" required')}
      <div class="form-grid">${tableOptions(N.portions).map(([k,label])=>field(k,label,p.units?.[k]??'','inputmode="decimal"')).join('')}</div>
      <button>Zapisz produkt</button> ${link(dayPath(day,'products'),'Wróć do produktów')}</form>`;
  }
  const q=route[3]==='results'?part(route[4]):'', candidate=route[5];
  const order=section==='favorites'?'favorite':['recent','frequent','favorite'].includes(candidate)?candidate:'name';
  const selectedLetter=part(route[7]),letter=productLetters.includes(selectedLetter)?selectedLetter:'';
  const categories=[...new Set([...N.categories,...catalog.map(p=>p.category),...N.rows(state,'products').filter(p=>!p.archived).map(p=>p.category)])]
    .filter(Boolean).sort((a,b)=>a.localeCompare(b,'pl'));
  const selectedCategory=part(route[8]),category=categories.includes(selectedCategory)?selectedCategory:'';
  const initial=p=>Array.from(p.name.trim())[0]?.toLocaleUpperCase('pl');
  const matches=N.findProducts(state,catalog,q,order).filter(p=>!category||p.category===category),available=new Set(matches.map(initial));
  const records=letter?matches.filter(p=>initial(p)===letter):matches;
  const totalPages=Math.max(1,Math.ceil(records.length/30));
  const page=Math.max(1,Math.min(Math.floor(Number(route[6]))||1,totalPages));
  const results=records.slice((page-1)*30,page*30);
  const searchRoute=(i,filter=letter)=>productListPath(day,section,q,order,i,filter,category);
  const pageButton=(target,symbol,label)=>target===page
    ?`<span class="product-page-arrow" aria-hidden="true">${symbol}</span>`
    :`<a class="button secondary product-page-arrow" href="#/${esc(searchRoute(target))}" aria-label="${label}" title="${label}">${symbol}</a>`;
  const previousPages=pageButton(1,'«','Pierwsza strona')+pageButton(Math.max(1,page-1),'‹','Poprzednia strona');
  const nextPages=pageButton(Math.min(totalPages,page+1),'›','Następna strona')+pageButton(totalPages,'»','Ostatnia strona');
  const alphabet=`<nav class="product-alphabet" aria-label="Alfabet produktów">
    <a href="#/${esc(searchRoute(1,''))}" aria-label="Wszystkie litery" ${letter?'':'aria-current="true"'}>A–Ż</a>
    ${productLetters.map(value=>available.has(value)||value===letter
      ?`<a href="#/${esc(searchRoute(1,value))}" aria-label="Produkty na literę ${value}" ${letter===value?'aria-current="true"':''}>${value}</a>`
      :`<span aria-label="Brak produktów na literę ${value}">${value}</span>`).join('')}</nav>`;
  const favorites=new Set(N.rows(state,'favorites').filter(r=>r.kind==='product').map(r=>r.source_id));
  return `<section class="card"><h2>${sections[section]}</h2><div class="actions">${link(dayPath(day,'products','/new'),'Dodaj własny produkt','button')}${link(dayPath(day,'products','/online/'+pathPart(q.trim())),'Open Food Facts i skaner')}${section==='favorites'?link(dayPath(day,'recipes','/favorite'),'Ulubione przepisy'):''}</div>
    <form data-form="nutrition-search">${hidden('day',day)}${hidden('section',section)}${hidden('letter',letter)}${field('query','Nazwa, kategoria, producent lub kod',q.trim(),'','search')}
    ${select('category','Kategoria',[['','Wszystkie kategorie'],...categories.map(name=>[name,name])],category)}
    ${section==='favorites'?'':select('order','Lista',[['name','Wszystkie produkty'],['recent','Ostatnio używane'],['frequent','Najczęściej używane'],['favorite','Ulubione']],order)}<button>Szukaj</button></form>
    <div class="product-catalog-layout"><div class="product-catalog-list">
    <p>Wyniki: ${records.length} · strona ${page} z ${totalPages}${category?' · '+esc(category):''}${letter?` · Litera ${letter}`:''}</p>
    ${letter?link(searchRoute(1,''),'Wszystkie litery'):''}
    ${totalPages>1?`<form class="product-page-form" data-form="nutrition-product-page">
      ${hidden('section',section)}${hidden('query',q)}${hidden('order',order)}${hidden('letter',letter)}${hidden('category',category)}
      ${previousPages}${field('page','Numer strony',page,`required min="1" max="${totalPages}" step="1" inputmode="numeric"`,'number')}<span>/ ${totalPages}</span>
      <button aria-label="Przejdź do strony">Idź</button>${nextPages}</form>`:''}
    <ul class="list" aria-label="Wyniki produktów">${results.map(p=>`<li class="row"><div><strong>${esc(p.name)}</strong><br><small>${esc([p.category,p.manufacturer,p.source].filter(Boolean).join(' · '))}</small><p>Na 100 ${p.base_unit}: ${summary(p.values)}</p></div><div class="actions">
    ${link(dayPath(day,'journal','/add/'+pathPart(p.id)),'Dodaj do dziennika')}
    ${actionForm(h,'favorite',{kind:'product',id:p.id},favorites.has(p.id)?'Usuń z ulubionych':'Do ulubionych')}
    ${link(dayPath(day,'products','/new/'+pathPart(p.id)),'Duplikuj')}${p.profile_id?link(dayPath(day,'products','/edit/'+pathPart(p.id)),'Edytuj')+actionForm(h,'archive',{id:p.id},'Archiwizuj'):''}
    ${p.source==='USDA SR Legacy'?`<a href="https://fdc.nal.usda.gov/food-details/${esc(p.external_id)}/nutrients" target="_blank" rel="noopener noreferrer">USDA</a>`:''}</div></li>`).join('')||'<li>Brak pasujących produktów.</li>'}</ul>
    ${totalPages>1?`<div class="product-page-links">${previousPages}${nextPages}</div>`:''}</div>${alphabet}</div></section>`;
}
export function onlineResults(records,day,query,h,local=false){
  const {esc,field,hidden,link,select}=h;
  if(!records.length){
    const code=/^(?:\d{8}|\d{12,14})$/.test(query)?query:'';
    return `<p>Brak produktu w wynikach.</p>${link(dayPath(day,'products','/new/'+(code?'-/'+code:'')),'Utwórz produkt z etykiety')}`;
  }
  if(local)return `<h3>Produkty zapisane lokalnie</h3><ul>${records.map(p=>`<li>${esc(p.name)} · ${link(dayPath(day,'journal','/add/'+pathPart(p.id)),'Do dziennika')}</li>`).join('')}</ul>`;
  return `<p>Porównaj dane z etykietą. Puste pola oznaczają brak danych.</p>${records.map((p,index)=>`<details class="nutrition-online-result" ${records.length===1?'open':''}><summary>${esc(p.name)} · ${esc(p.manufacturer)}</summary>
    ${p.image?`<img class="nutrition-off-image" src="${esc(p.image)}" loading="lazy" referrerpolicy="no-referrer" alt="Opakowanie produktu"><p>Zdjęcie: Open Food Facts · CC BY-SA</p>`:''}
    <p>Kod ${p.barcode} · <a href="https://world.openfoodfacts.org/product/${p.barcode}" target="_blank" rel="noopener noreferrer">Dane Open Food Facts</a></p>
    ${actionForm(h,'online',{query:p.barcode},'Pobierz pełne dane po kodzie')}
    <form data-form="nutrition-online-save">${hidden('barcode',p.barcode)}
      ${field('name','Nazwa',p.name,'required maxlength="200"')}${field('manufacturer','Producent',p.manufacturer)}
      ${select('base_unit','Etykieta na 100',[['g','g'],['ml','ml']],p.base_unit)}
      <div class="form-grid">${N.nutrients.map(k=>field(k,N.nutrientLabels[k],p.values[k]??'','inputmode="decimal"')).join('')}</div>
      <button>Zatwierdź i zapisz na urządzeniu</button></form></details>`.replace(/\b(id|for)="([^"]+)"/g,(_,attr,id)=>`${attr}="${id}-off-${index}"`)).join('')}`;
}
function actionForm(h,action,fields,label){
  return `<form data-form="nutrition-${action}">${Object.entries(fields).map(([k,v])=>h.hidden(k,v)).join('')}<button class="secondary">${h.esc(label)}</button></form>`;
}
function journalView(state,day,route,catalog,h,readyRecipes){
  const {esc,field,hidden,select,textarea,link}=h;
  const options=tableOptions(N.mealOptions(state)), meal=part(route[4])||'breakfast';
  const dayRows=N.dayEntries(state,day), totals=N.intake(dayRows);
  const recipesById=new Map(N.rows(state,'recipes').map(recipe=>[recipe.id,recipe]));
  const entryPreparation=row=>{
    const snapshot=row.snapshot;
    const recipe=snapshot.base_unit==='recipe'&&!snapshot.ingredients_per_serving?.length?recipesById.get(row.source_id):null;
    const ingredients=recipe?N.recipeIngredientsPerServing(recipe):snapshot.ingredients_per_serving;
    const instructions=snapshot.instructions;
    if(!instructions&&!ingredients?.length)return '';
    return `<details><summary>Przygotowanie</summary>${recipe?'<p><small>Ilości pochodzą z aktualnego przepisu.</small></p>':''}${preparation(ingredients,instructions,esc)}</details>`;
  };
  const navigation=`<section class="card"><h2>Dziennik żywieniowy · ${day}</h2><p>Profil: <strong>${esc(state.profiles.find(p=>p.id===state.activeProfileId)?.name)}</strong></p><div class="actions">
    ${link(dayPath(shift(day,-1)),'← Poprzedni dzień')}${link(dayPath(today()),'Dzisiaj')}${link(dayPath(shift(day,1)),'Następny dzień →')}${link(`calendar/${day}`,'Kalendarz')}</div>
    <form data-form="nutrition-date">${field('date','Wybierz dzień',day,'required','date')}<button>Przejdź do dnia</button></form></section>`;
  if(route[3]==='search'){
    const query=part(route[5]), products=N.findProducts(state,catalog,query).slice(0,30);
    return navigation+`<section class="card"><h2>Dodaj produkty do posiłku</h2><form data-form="nutrition-journal-search">${hidden('day',day)}${hidden('meal_type',meal)}${field('query','Szukaj produktu',query,'','search')}<button>Szukaj</button></form>
      <form data-form="nutrition-batch">${hidden('date',day)}${hidden('meal_type',meal)}<p>Wpisz ilość przy wybranych produktach. Puste pola pominiemy.</p>
      ${products.map((p,i)=>`<div class="row"><div><strong>${esc(p.name)}</strong><small> · ${esc(p.category)}</small></div><div>${hidden('product_'+i,p.id)}${field('amount_'+i,`${p.name} (${p.base_unit})`,'','inputmode="decimal"')}${link(dayPath(day,'journal','/add/'+pathPart(p.id)+'/'+pathPart(meal)),'Dodaj pojedynczo')}</div></div>`).join('')||'<p>Brak wyników.</p>'}
      ${products.length?'<button>Dodaj wybrane produkty</button>':''}</form></section>`;
  }
  if(['add','edit','recipe','ready-recipe'].includes(route[3])){
    const prior=route[3]==='edit'?N.owned(state,'entries',part(route[4])):null;
    const ready=route[3]==='ready-recipe',recipe=ready||route[3]==='recipe',id=part(route[4]);
    const source=prior?null:ready?N.resolveReadyRecipe(state,catalog,byId(readyRecipes,id)):recipe?N.owned(state,'recipes',id):N.sourceProduct(state,catalog,id);
    const snapshot=prior?.snapshot??(recipe?N.recipeSnapshot(source):N.productSnapshot(source));
    if(snapshot.needs_product)return navigation+`<form class="card" data-form="nutrition-resolve"><h2>Dopasuj składnik</h2><p>${esc(snapshot.name)} · ${display(prior.amount)} ${esc(prior.unit)}</p>
      ${hidden('id',prior.id)}${field('product','Produkt z biblioteki',snapshot.name,'required list="nutrition-ingredients" data-nutrition-lookup autocomplete="off"')}
      <datalist id="nutrition-ingredients"></datalist><button>Zatwierdź dopasowanie</button> ${newIngredientLink(day,snapshot.name,esc)} ${link(dayPath(day),'Wróć do dziennika')}</form>`;
    return navigation+entryForm(state,day,snapshot,prior,{source_id:ready?'ready:'+source.id:source?.id??'',kind:recipe?'recipe':'product',meal_type:part(route[5])||'breakfast'},h);
  }
  return navigation+`<section class="card"><h2>Podsumowanie dnia</h2>${nutritionTotals(state,day,totals,h)}</section>`+
    options.map(([key,label])=>{
      const entries=dayRows.filter(r=>r.meal_type===key);
      return `<details class="card" ${entries.length?'open':''}><summary>${esc(label)} · ${display(N.intake(entries).values.kcal)} kcal</summary>
      <p>${summary(N.intake(entries).values)}</p><div class="actions">${link(dayPath(day,'journal','/search/'+pathPart(key)),'Dodaj produkt')}${link(dayPath(day,'recipes','/meal/'+pathPart(key)),'Dodaj przepis')}
      ${entries.length?link(dayPath(day,'recipes','/from/'+pathPart(key)),'Zapisz jako przepis'):''}
      ${entries.some(row=>row.status==='planned')?actionForm(h,'meal-consumed',{date:day,meal_type:key},'Zatwierdź cały posiłek'):''}</div>
      <ul class="list">${entries.map(row=>`<li class="row"><div><strong>${esc(row.snapshot.name)}</strong> · ${display(row.status==='partial'?row.consumed_amount:row.amount)} ${esc(row.unit)}
      <br><small>${N.statusNames[row.status]} ${esc(row.time)} · ${row.snapshot.needs_product?'Wymaga dopasowania produktu':summary(N.isConsumed(row)?row.values:row.planned_values??row.values)}</small><p>${esc(row.notes)}</p>
      ${entryPreparation(row)}</div><div class="actions">
      ${link(dayPath(day,'journal','/edit/'+pathPart(row.id)),row.snapshot.needs_product?'Dopasuj produkt':'Edytuj / przenieś')}
      ${N.isConsumed(row)||row.snapshot.needs_product?'':actionForm(h,'entry-status',{id:row.id,status:'consumed'},'Zatwierdź spożycie')}
      ${row.status==='planned'?actionForm(h,'entry-status',{id:row.id,status:'skipped'},'Pomiń'):''}
      ${actionForm(h,'copy',{id:row.id,to:day},'Duplikuj')}${actionForm(h,'entry-delete',{id:row.id},'Usuń')}</div></li>`).join('')}</ul>
      ${actionForm(h,'copy',{from:shift(day,-1),to:day,meal_type:key},'Kopiuj z wczoraj')}</details>`;
    }).join('')+`<section class="card"><h2>Zarządzaj posiłkami</h2><form data-form="nutrition-meal-type">${field('name','Własny typ posiłku','','required maxlength="80"')}<button>Dodaj typ</button></form>
    <form data-form="nutrition-copy"><h3>Kopiuj posiłek lub dzień</h3>${field('from','Data źródłowa',shift(day,-1),'required','date')}${field('to','Data docelowa',day,'required','date')}
    ${select('meal_type','Co skopiować?',[['','Cały dzień'],...options],'')}${select('target_meal','Posiłek docelowy',[['','Zachowaj typ'],...options],'')}<button>Kopiuj wpisy</button></form></section>`;
}
function entryForm(state,day,snapshot,prior,extra,h){
  const {esc,field,hidden,select,textarea,link}=h;
  const units=N.entryUnits(snapshot),unit=prior?.unit??units[0][0],amount=prior?.amount??snapshot.default_amount??1;
  return `<form class="card" data-form="nutrition-entry" data-snapshot="${esc(JSON.stringify(snapshot))}">
    ${hidden('id',prior?.id??'')}${hidden('source_id',extra.source_id)}${hidden('kind',extra.kind??'product')}<h2>${esc(snapshot.name)}</h2>
    ${field('date','Dzień',prior?.date??day,'required','date')}${field('time','Godzina',prior?.time??'','','time')}
    ${select('meal_type','Posiłek',tableOptions(N.mealOptions(state)),prior?.meal_type??extra.meal_type??'breakfast')}
    ${field('amount','Ilość',amount,'required inputmode="decimal"')}${select('unit','Jednostka',units,unit)}
    <div class="actions">${(snapshot.base_unit==='recipe'?[0.25,0.5,1,1.5,2]:[25,50,100,150,200,250,500]).map(v=>`<button type="button" class="secondary" data-nutrition-amount="${v}" data-nutrition-unit="${snapshot.base_unit==='recipe'?'serving':snapshot.base_unit}">${display(v)} ${snapshot.base_unit==='recipe'?'porcji':snapshot.base_unit}</button>`).join('')}</div>
    <p><output data-nutrition-preview>${summary(N.calculateEntry(snapshot,amount,unit).values)}</output></p>
    ${select('status','Status',tableOptions(N.statusNames),prior?.status??'consumed')}
    ${field('consumed_amount','Spożyta ilość (gdy posiłek spożyty częściowo)',prior?.consumed_amount??'','inputmode="decimal"')}
    ${textarea('notes','Notatka',prior?.notes??'',2000)}
    <button>Zapisz wpis</button> ${link(dayPath(day),'Wróć do dziennika')}</form>`;
}
function nutritionTotals(state,day,totals,h){
  const goal=N.effectiveGoal(state,day);
  return `${totals.count?'':'<p>Brak zapisanego spożycia.</p>'}
  <div class="nutrition-macros">${N.goalKeys.map(key=>{
    const current=totals.values[key],target=goal?.values[key],unit=key==='kcal'?'kcal':'g';
    const percent=current!=null&&target>0?100*current/target:null;
    return `<div class="nutrition-macro nutrition-${key}"><strong>${N.nutrientLabels[key]}</strong>
      <p>${display(current)} ${unit}${target!=null?' / '+display(target)+' '+unit:''}</p>
      ${percent==null?'':`<label>${display(percent)}% celu <progress max="100" value="${Math.min(100,percent)}"></progress></label>`}
      ${key==='kcal'&&target!=null&&current!=null?`<small>Do celu: ${display(Math.max(0,target-current))} kcal</small>`:''}</div>`;
  }).join('')}</div><p>${h.link(dayPath(day,'goals'),'Ustaw cele')}</p>`;
}
export function updateNutritionPreview(form){
  try{
    const snapshot=JSON.parse(form.dataset.snapshot),amount=form.elements.amount.value,unit=form.elements.unit.value;
    form.querySelector('[data-nutrition-preview]').textContent=summary(N.calculateEntry(snapshot,amount,unit).values);
  }catch(error){form.querySelector('[data-nutrition-preview]').textContent=error.message;}
}
function recipesView(state,day,route,catalog,h,readyRecipes){
  const {esc,field,hidden,textarea,link,select}=h;
  const mode=route[3],sourceMeal=mode==='from'?part(route[4]):'',selectedMeal=mode==='meal'?part(route[4]):'breakfast';
  const favoriteIds=new Set(N.rows(state,'favorites').filter(row=>row.kind==='recipe').map(row=>row.source_id));
  if(mode==='shopping'){
    const group=(label,kind,recipes)=>`<details open><summary>${label} · ${recipes.length}</summary>
      <ul class="list">${recipes.map(recipe=>`<li class="shopping-recipe">
        <label><input type="checkbox" name="${kind}" value="${esc(recipe.id)}"> ${esc(recipe.name)}</label>
        ${field('portions_'+kind+'_'+recipe.id,'Porcje',recipe.servings,'inputmode="decimal" aria-label="Liczba porcji"')}</li>`).join('')||'<li>Brak przepisów.</li>'}</ul></details>`;
    return `<form class="card" data-form="nutrition-shopping"><h2>Lista zakupów</h2>
      <p>Zaznacz dania i podaj liczbę porcji każdego z nich.</p>
      ${group('Moje przepisy','own',N.rows(state,'recipes'))}${group('Gotowe dania','ready',readyRecipes)}
      <button>Utwórz listę zakupów</button> ${link(dayPath(day,'recipes'),'Wróć do przepisów')}</form>
      <section id="nutrition-shopping-result" class="card" aria-live="polite" hidden></section>`;
  }
  if(mode==='catalog'){
    const tag=readyFilters.some(([key])=>key===route[4])?route[4]:'';
    const query=part(route[5]).trim(),meal=part(route[6]),tokens=N.searchKey(query).split(' ').filter(Boolean);
    const results=readyRecipes.filter(recipe=>{
      if(tag&&!recipe.tags?.includes(tag))return false;
      const search=N.searchKey([recipe.name,recipe.category,...recipe.ingredients.map(item=>item.name)].join(' '));
      return tokens.every(token=>search.includes(token));
    });
    return `<section class="card"><h2>Gotowe dania</h2><p>Wybierz danie, aby poznać skład i sposób przygotowania. Po dodaniu do Moich przepisów możesz zmienić gramatury i liczbę porcji.</p>
    <div class="actions">${readyFilters.map(([key,label])=>link(readyRecipePath(day,key,query,meal),label,key===tag?'button':'button secondary')).join('')}${link(dayPath(day,'recipes','/shopping'),'Lista zakupów')}${link(dayPath(day,'recipes',meal?'/meal/'+pathPart(meal):''),'Wróć do moich przepisów')}</div>
    <form data-form="nutrition-ready-search">${hidden('tag',tag)}${hidden('meal',meal)}${field('query','Szukaj dania lub składnika',query,'','search')}<button>Szukaj</button>
    ${query?link(readyRecipePath(day,tag,'',meal),'Wyczyść wyszukiwanie'):''}</form>
    <p>Liczba dań: ${results.length}</p><ul class="list">${results.map(recipe=>`<li><details><summary>${esc(recipe.name)} · ${recipe.preparation_minutes} min</summary>
    <p>${esc(recipe.category)} · Liczba porcji: ${recipe.servings}</p><p>Na porcję · ${summary(recipe.nutrition_per_serving)}</p>
    ${preparation(N.recipeIngredientsPerServing(recipe),recipe.instructions,esc)}
    <div class="actions">${link(dayPath(day,'journal','/ready-recipe/'+pathPart(recipe.id)+(meal?'/'+pathPart(meal):'')),'Do dziennika','button')}
    ${actionForm(h,'recipe-copy-ready',{id:recipe.id},'Dodaj do moich przepisów')}</div></details></li>`).join('')||'<li>Brak pasujących dań.</li>'}</ul></section>`;
  }
  if(['new','edit','from'].includes(mode)){
    const recipe=mode==='edit'?N.owned(state,'recipes',part(route[4])):{};
    const ingredients=sourceMeal?N.ingredientsFromMeal(state,day,sourceMeal):recipe.ingredients??[];
    const ingredientFields=(i,item)=>`<fieldset class="nutrition-ingredient"><legend>Składnik</legend>
      ${hidden('previous_'+i,item?.source_id??'')}${hidden('chosen_'+i,'')}${field('ingredient_'+i,'Produkt',item?.name??'','data-recipe-product autocomplete="off" placeholder="Wpisz nazwę produktu"')}
      <button type="button" class="secondary" data-recipe-browse aria-expanded="false">Wybierz z produktów spożywczych</button>
      <div class="recipe-product-results" data-recipe-results hidden><p role="status"></p><ul class="list"></ul></div>
      ${field('quantity_'+i,'Ilość',item?.amount??'','inputmode="decimal"')}${select('unit_'+i,'Jednostka',[['g','g'],['ml','ml'],...tableOptions(N.portions)],item?.unit??'g')}
      <button type="button" class="secondary" data-nutrition-remove>Usuń składnik</button></fieldset>`;
    return `<form class="card" data-form="nutrition-recipe">${hidden('id',recipe.id??'')}${hidden('date',day)}${hidden('from_meal',sourceMeal)}
    <h2>${mode==='edit'?'Edytuj przepis':'Nowy przepis'}</h2>${field('name','Nazwa dania',recipe.name??'','required maxlength="200"')}
    ${field('category','Kategoria',recipe.category??'')}${textarea('description','Opis',recipe.description??'',2000)}
    ${field('servings','Liczba porcji',recipe.servings??1,'required inputmode="decimal"')}
    ${field('prepared_weight_g','Masa gotowego dania (g)',recipe.prepared_weight_g??'','inputmode="decimal"')}
    ${sourceMeal?`<ul>${ingredients.map(item=>`<li>${esc(item.name)} · ${display(item.amount)} ${esc(item.unit)}</li>`).join('')}</ul>`:`
      <div data-nutrition-ingredients>${(ingredients.length?ingredients:[null]).map((item,i)=>ingredientFields(i,item)).join('')}</div>
      <template data-nutrition-ingredient-template>${ingredientFields('ROWINDEX')}</template>
      <button type="button" class="secondary" data-nutrition-add>Dodaj składnik</button>`}
    ${textarea('instructions','Instrukcja przygotowania',recipe.instructions??'')}${textarea('notes','Notatka',recipe.notes??'',2000)}
    <label><input type="checkbox" name="template" ${recipe.template?'checked':''}> Szablon posiłku</label>
    <p><button>Zapisz przepis</button> ${link(dayPath(day,'recipes'),'Wróć do przepisów')}</p></form>`;
  }
  const records=N.rows(state,'recipes').filter(r=>mode!=='favorite'||favoriteIds.has(r.id));
  return `<section class="card"><h2>${mode==='favorite'?'Ulubione przepisy':'Moje przepisy'}</h2><div class="actions">${link(dayPath(day,'recipes','/new'),'Utwórz przepis','button')}${link(readyRecipePath(day,'','',mode==='meal'?selectedMeal:''),'Gotowe dania')}${link(dayPath(day,'recipes','/shopping'),'Lista zakupów')}${link(dayPath(day,'recipes','/favorite'),'Ulubione przepisy')}</div>
  <ul class="list">${records.map(r=>`<li><details><summary>${esc(r.name)}${r.template?' · szablon':''}</summary>
    <p>${esc([r.category,r.description].filter(Boolean).join(' · '))}</p><p>Całość · ${summary(r.total)}</p><p>Na porcję · ${summary(r.per_serving)}</p>
    ${r.per_100g?`<p>Na 100 g · ${summary(r.per_100g)}</p>`:''}
    ${r.servings!==1?`<p><strong>Składniki na całe danie (${formatNumber(r.servings)} porcji)</strong></p><ul>${r.ingredients.map(i=>`<li>${esc(i.name)} · ${formatNumber(i.amount)} ${esc(i.unit)}</li>`).join('')}</ul>`:''}
    ${preparation(N.recipeIngredientsPerServing(r),r.instructions,esc)}<p>${esc(r.notes)}</p><div class="actions">${link(dayPath(day,'journal','/recipe/'+pathPart(r.id)+'/'+pathPart(selectedMeal)),'Do dziennika')}
    ${link(dayPath(day,'recipes','/edit/'+pathPart(r.id)),'Edytuj')}${actionForm(h,'favorite',{kind:'recipe',id:r.id},favoriteIds.has(r.id)?'Usuń z ulubionych':'Do ulubionych')}</div></details></li>`).join('')||'<li>Brak przepisów.</li>'}</ul>
    <h3>Ostatnio spożyte posiłki</h3><ul>${N.rows(state,'entries').filter(N.isConsumed).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(i=>`<li>${i.date} · ${esc(N.mealOptions(state)[i.meal_type])} · ${esc(i.snapshot.name)}</li>`).join('')}</ul></section>`;
}
function goalsView(state,day,h){
  const {esc,field,select,hidden}=h;
  const goal=N.effectiveGoal(state,day),weight=N.profileWeight(state,day);
  const history=N.rows(state,'goals').sort((a,b)=>b.date.localeCompare(a.date));
  const data=goal?.values, energy=data&&[data.protein_g,data.fat_g,data.carbs_g].every(v=>v!=null)?4*data.protein_g+9*data.fat_g+4*data.carbs_g:null;
  return `<section class="card"><h2>Cele żywieniowe · ${day}</h2><p>Typ dnia: ${N.dayTypes[N.dayType(state,day)]} · masa: ${weight==null?'brak pomiaru':display(weight)+' kg'}.</p>
    ${goal?`<p>${summary(data)}</p>`:''}${energy!=null&&data.kcal!=null&&Math.abs(energy-data.kcal)>1?`<p class="info">Makroskładniki odpowiadają ok. ${display(energy)} kcal. Zapisany cel to ${display(data.kcal)} kcal.</p>`:''}
    ${goal&&weight==null&&Object.values(goal.per_kg).some(v=>v!=null)?'<p>Do przeliczenia celów g/kg potrzebny jest pomiar masy ciała.</p>':''}</section>
    <form class="card" data-form="nutrition-goal"><h2>Ustaw cel od wybranej daty</h2>
    ${field('date','Obowiązuje od',day,'required','date')}${select('day_type','Typ dnia',tableOptions(N.dayTypes),N.dayType(state,day))}
    <div class="form-grid">${N.goalKeys.map(key=>field(key,N.nutrientLabels[key]+(key==='kcal'?' (kcal)':' (g)'),key==='kcal'?goal?.values.kcal??'':goal?.per_kg[key]==null?goal?.values[key]??'':'','inputmode="decimal"')).join('')}</div>
    <p>Możesz ustawić makroskładnik w g/kg zamiast w gramach.</p><div class="form-grid">${N.goalKeys.slice(1).map(key=>field(key+'_kg',N.nutrientLabels[key]+' (g/kg)',goal?.per_kg[key]??'','inputmode="decimal"')).join('')}</div>
    ${field('tolerance','Tolerancja celu kalorycznego (±%)',goal?.tolerance??10,'min="0" max="100" step="any"','number')}<button>Zapisz cel</button></form>
    <form class="card" data-form="nutrition-day-type">${hidden('date',day)}<h2>Przypisz typ dnia</h2>
    ${select('day_type','Typ dnia',tableOptions(N.dayTypes),N.dayType(state,day))}<button>Zapisz typ dnia</button></form>
    <form class="card" data-form="nutrition-estimate"><h2>Szacunkowe zapotrzebowanie</h2>
    <p>Wybierz współczynnik obejmujący twoją codzienną aktywność i treningi. Wynik możesz przepisać do celu ręcznie.</p>
    ${field('weight','Masa (kg)',weight??'','required inputmode="decimal"')}${field('height','Wzrost (cm)','','required inputmode="decimal"')}
    ${field('age','Wiek (lata)','','required min="18" max="120"','number')}${select('sex','Wariant wzoru',[['','Wybierz'],['female','Kobieta'],['male','Mężczyzna']],'')}
    ${field('activity','Współczynnik aktywności',1.4,'required inputmode="decimal"')}${select('direction','Cel',[['maintain','Utrzymanie'],['gain','Zwiększenie masy'],['loss','Zmniejszenie masy']],'maintain')}
    ${field('adjustment','Ręczna korekta (kcal)',0,'inputmode="decimal"')}<button>Oblicz BMR i TDEE</button><p><output id="nutrition-estimate"></output></p></form>
    <section class="card"><h2>Historia celów</h2><ul>${history.map(row=>`<li>${row.date} · ${N.dayTypes[row.day_type]} · ${display(row.values.kcal)} kcal · ${N.goalKeys.slice(1).map(k=>`${N.nutrientLabels[k]} ${display(row.per_kg[k]??row.values[k])} ${row.per_kg[k]!=null?'g/kg':'g'}`).join(' · ')}</li>`).join('')||'<li>Brak zapisanych celów.</li>'}</ul></section>`;
}
function statisticsView(state,day,route,h){
  const {esc,field,hidden,select,link}=h;
  const metrics={kcal:'Kalorie i średnie kroczące',protein_g:'Białko (g)',fat_g:'Tłuszcze (g)',carbs_g:'Węglowodany (g)',protein_kg:'Białko (g/kg)',fat_kg:'Tłuszcze (g/kg)',carbs_kg:'Węglowodany (g/kg)',energy:'Udział energii z makroskładników'};
  const month=period(today(),'month'), prior=period(shift(month.start,-1),'month');
  const start=route[3]||shift(day,-6),end=route[4]||day,metric=Object.hasOwn(metrics,route[5])?route[5]:'kcal';
  const rangeLink=(first,last,label)=>link(dayPath(day,'stats',`/${first}/${last}/${metric}`),label);
  const collected=N.nutritionStatistics(state,start,end);
  const series=metric==='energy'?[0,1,2].map((i)=>({label:['Białko','Tłuszcze','Węglowodany'][i],className:['protein','fat','carbs'][i],points:collected.dates.map(r=>r.energy[i]??null)}))
    :metric.endsWith('_kg')?[{label:metrics[metric],className:'actual',points:collected.dates.map(r=>r.perKg[metric.replace('_kg','_g')])}]
    :[{label:'Spożycie',className:'actual',points:collected.dates.map(r=>r.values[metric]??null)},
      {label:'Cel',className:'target',points:collected.dates.map(r=>r.goal?.[metric]??null)},
      ...(metric==='kcal'?[{label:'Średnia 7 dni',className:'avg7',points:collected.dates.map(r=>r.avg7)},{label:'Średnia 30 dni',className:'avg30',points:collected.dates.map(r=>r.avg30)}]:[])];
  const top=(kind,label)=>`<h3>${label}</h3><ol>${collected.top.filter(row=>row.kind===kind).slice(0,5).map(row=>`<li>${esc(row.name)} · ${row.count}</li>`).join('')||'<li>Brak danych.</li>'}</ol>`;
  return `<section class="card"><h2>Statystyki żywieniowe</h2><div class="actions">
    ${[7,14,30,90].map(days=>rangeLink(shift(day,1-days),day,days+' dni')).join('')}${rangeLink(month.start,month.end,'Bieżący miesiąc')}${rangeLink(prior.start,prior.end,'Poprzedni miesiąc')}</div>
    <form data-form="nutrition-range">${field('start','Od',start,'required','date')}${field('end','Do',end,'required','date')}
    ${select('metric','Wykres',tableOptions(metrics),metric)}<button>Pokaż zakres i wykres</button></form></section>
    <section class="card"><h2>${metrics[metric]}</h2>${nutritionChart(series,start,end,collected.dates.length)}
    <p>Średnie liczymy z dni z dostępnymi danymi danego składnika. Puste dni są pomijane. Udział makr używa 4 kcal/g dla białka i węglowodanów oraz 9 kcal/g dla tłuszczu. Wynik może różnić się od etykiety, np. przez błonnik i zaokrąglenia.</p>
    <details><summary>Dane dzienne</summary><ul>${collected.dates.map((row,i)=>`<li>${row.day} · ${series.map(s=>`${s.label}: ${display(s.points[i])}`).join(' · ')}</li>`).join('')}</ul></details></section>
    <section class="card"><h2>Podsumowanie zakresu</h2><p>Ze spożyciem: ${collected.logged} · Bez spożycia: ${collected.unlogged} · W zakresie celu: ${collected.within}/${collected.withGoal} dni z celem i danymi kcal.</p>
    <p>Średnio dziennie · ${summary(collected.averages)}</p><p>Dni z danymi: ${core.map(k=>N.nutrientLabels[k]+' '+collected.sampleCounts[k]).join(' · ')}</p>${top('product','Najczęściej spożywane produkty')}${top('recipe','Najczęściej spożywane przepisy')}
    ${actionForm(h,'csv',{start,end},'Pobierz CSV')}</section>`;
}
function nutritionChart(series,start,end,count){
  const max=Math.max(1,...series.flatMap(s=>s.points.filter(value=>value!=null)));
  const x=i=>36+i*550/Math.max(1,count-1),y=val=>170-val/max*145;
  const plot=series.map(s=>{
    let active=false;
    const path=s.points.map((value,i)=>{
      if(value==null){active=false;return '';}
      const command=active?'L':'M';active=true;return `${command}${x(i)},${y(value)}`;
    }).join(' ');
    return `<path class="nutrition-series ${s.className}" d="${path}"/>${s.points.map((value,i)=>value==null?'':`<circle class="nutrition-point ${s.className}" cx="${x(i)}" cy="${y(value)}" r="2"/>`).join('')}`;
  }).join('');
  return `<svg class="nutrition-chart" viewBox="0 0 620 205" role="img" aria-label="Wykres spożycia od ${start} do ${end}">
    <path d="M36,25 V170 H586" class="nutrition-axis"/><text x="30" y="24" text-anchor="end">${display(max)}</text><text x="30" y="174" text-anchor="end">0</text>
    ${plot}<text x="36" y="195">${start}</text><text x="586" y="195" text-anchor="end">${end}</text></svg><p>${series.map(s=>`<span class="nutrition-key ${s.className}">${s.label}</span>`).join(' · ')}</p>`;
}
function newIngredientLink(day,name,esc){
  return `<a href="#/${dayPath(day,'products','/new/-/-/'+pathPart(name))}" target="_blank" rel="noopener">Utwórz z etykiety: ${esc(name)}</a>`;
}
function aiView(state,day,route,h){
  const {esc,field,textarea,select,hidden,link}=h;
  const goal=N.effectiveGoal(state,day),saved=N.rows(state,'menus').filter(row=>row.template);
  const template=route[3]==='reuse'?N.owned(state,'menus',part(route[4])):null;
  return `<form class="card" data-form="nutrition-ai-prompt"><h2>Posiłki AI · przygotuj prompt</h2>
    <p>Skopiuj i wklej prompt do wybranego asystenta. Możesz zmienić cele pobrane z aktywnego profilu.</p>
    <div class="form-grid">${Object.entries(promptFields).map(([key,label])=>['requirements','preferred','excluded','allergies'].includes(key)?textarea(key,label,'',2000):field(key,label,key==='days'?3:key==='meals'?4:key==='type'?N.dayTypes[N.dayType(state,day)]:goal?.values[key]??'',key==='days'?'required min="1" max="31"':key==='meals'?'min="1" max="12"':'maxlength="2000"',['days','meals'].includes(key)?'number':'text')).join('')}</div>
    <button>Przygotuj prompt</button><button type="button" class="secondary" data-nutrition-copy-prompt>Kopiuj prompt</button>
    <label for="nutrition-prompt">Gotowy prompt</label><textarea id="nutrition-prompt" rows="8" readonly></textarea></form>
    <form class="card" data-form="nutrition-ai-preview"><h2>Importuj jadłospis JSON</h2>
    <label for="nutrition-ai-file">Plik JSON (do 1 MB)</label><input id="nutrition-ai-file" name="file" type="file" accept=".json,application/json">
    ${textarea('json','Lub wklej JSON',template?JSON.stringify(template.plan,null,2):'',MAX_MENU_BYTES)}
    ${field('date','Data rozpoczęcia',day,'required','date')}${select('profile_id','Profil docelowy',state.profiles.map(p=>[p.id,p.name]),state.activeProfileId)}
    <button>Sprawdź jadłospis</button></form>
    <section id="nutrition-ai-preview" aria-live="polite"></section>
    ${saved.length?`<section class="card"><h2>Zapisane plany żywieniowe</h2><ul class="list">${saved.map(row=>`<li>${esc(row.name)} · ${row.date} · ${link(dayPath(day,'ai','/reuse/'+pathPart(row.id)),'Użyj ponownie')}</li>`).join('')}</ul></section>`:''}`;
}
export function menuPreview(state,catalog,plan,{start,profileId},h){
  const {esc}=h,match=ingredientMatcher(state,catalog,profileId);
  return `<form class="card" data-form="nutrition-ai-import"><h2>${esc(plan.name)} · podgląd</h2>
    <p>Zatwierdź dopasowania. Puste dopasowania zostaną oznaczone do uzupełnienia w dzienniku.</p>
    <datalist id="nutrition-ingredients"></datalist>
    ${plan.daily_plans.map(row=>`<fieldset class="nutrition-ingredient"><legend>Dzień ${row.day} · ${shift(start,row.day-1)} · ${N.dayTypes[row.day_type]}</legend>
    <label><input type="checkbox" name="day_${row.day}" checked> Importuj dzień ${row.day}</label>
    <p>Cel z jadłospisu · ${summary(row.targets)}</p>
    ${row.meals.map((meal,mi)=>`<details ${plan.days===1?'open':''}><summary>${esc(meal.name)} · ${N.meals[meal.meal_type]}</summary>
    <p>${esc(meal.instructions)}</p><p>${esc(meal.notes)}</p>${meal.ingredients.map((ingredient,ii)=>{
      const key=`${row.day}_${mi}_${ii}`, result=match(ingredient);
      return `<div class="nutrition-ingredient"><strong>${esc(ingredient.name)}</strong> · ${display(ingredient.amount)} ${esc(ingredient.unit)}
        <label for="match-${key}">Dopasowanie produktu</label><select name="match_${key}" id="match-${key}"><option value="">Wymaga uzupełnienia</option>
        ${result.options.map(p=>`<option value="${esc(p.id)}" ${p.id===result.selected?'selected':''}>${esc(p.name)} · ${esc(p.source)}</option>`).join('')}</select>
        <label for="manual-${key}">Inny produkt (nadpisuje dopasowanie)</label><input id="manual-${key}" name="manual_${key}" list="nutrition-ingredients" data-nutrition-lookup data-nutrition-profile="${esc(profileId)}" autocomplete="off">
        ${profileId===state.activeProfileId?newIngredientLink(start,ingredient.name,esc):''}</div>`;
    }).join('')}</details>`).join('')}</fieldset>`).join('')}
    <label><input type="checkbox" name="recipes"> Zapisz dopasowane posiłki jako przepisy</label>
    <label><input type="checkbox" name="keep" checked> Zachowaj jadłospis jako plan żywieniowy</label>
    <p><button>Importuj jako zaplanowane</button></p></form>`;
}
