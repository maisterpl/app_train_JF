import {searchKey} from './nutrition.mjs';

const userAgent='SilaNaTrase/2026.12 (https://github.com/maisterpl/app_train_JF)';
const fields='code,product_name,product_name_pl,brands,nutriments,nutrition_data_per,serving_quantity,serving_quantity_unit,image_front_small_url';
const conversion={kcal:'energy-kcal',protein_g:'proteins',fat_g:'fat',carbs_g:'carbohydrates',fiber_g:'fiber',sugar_g:'sugars',saturated_g:'saturated-fat',salt_g:'salt'};
export function barcode(value){
  const code=String(value??'').trim();
  if(!/^(?:\d{8}|\d{12,14})$/.test(code))throw Error('Podaj kod EAN-8, EAN-13, UPC lub GTIN zawierający od 8 do 14 cyfr.');
  return code;
}
const imageUrl=value=>{
  try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='images.openfoodfacts.org'?url.href:'';}catch{return '';}
};
export function convertProduct(row){
  const code=String(row?.code??'');
  if(!/^(?:\d{8}|\d{12,14})$/.test(code))return null;
  const name=String(row.product_name_pl||row.product_name||'').trim().slice(0,200);
  if(!name)return null;
  const number=value=>{
    if(value==null||value===''||!['string','number'].includes(typeof value))return null;
    const n=Number(value);return Number.isFinite(n)&&n>=0?n:null;
  };
  // OFF uses the "_100g" suffix even for the 100 ml base of liquid labels.
  const base_unit=row.nutrition_data_per==='100ml'?'ml':'g';
  const serving=String(row.serving_quantity_unit??'').toLowerCase()===base_unit?number(row.serving_quantity):null;
  const values=Object.fromEntries(Object.entries(conversion).map(([key,field])=>{
    const n=number(row.nutriments?.[field+'_100g']);
    return [key,n!=null&&n<=(key==='kcal'?1000:100)?n:null];
  }));
  return {name,manufacturer:String(row.brands??'').slice(0,160),barcode:code,external_id:code,
    source:'Open Food Facts',base_unit,default_amount:serving||100,units:serving?{serving}:{},values,image:imageUrl(row.image_front_small_url)};
}
export function createFoodFacts(fetcher=globalThis.fetch,clock=Date.now){
  const cache=new Map(),inflight=new Map(),last={product:-Infinity,search:-Infinity};
  return async query=>{
    const input=String(query??'').trim(),product=/^\d+$/.test(input);
    if(input.length<3||input.length>160)throw Error('Podaj od 3 do 160 znaków nazwy lub kodu.');
    const kind=product?'product':'search',key=product?barcode(input):searchKey(input);
    if(cache.has(key)&&clock()-cache.get(key).at<300000)return cache.get(key).values;
    if(inflight.has(key))return inflight.get(key);
    if(clock()-last[kind]<(product?1000:6500))throw Error('Odczekaj chwilę przed kolejnym wyszukiwaniem.');
    last[kind]=clock();
    const url=new URL(product?`https://world.openfoodfacts.org/api/v2/product/${key}.json`:'https://search.openfoodfacts.org/search');
    url.searchParams.set('fields',fields);
    url.searchParams.set('app_name','SilaNaTrase');
    url.searchParams.set('app_version','2026.12');
    if(!product)for(const [k,v] of Object.entries({q:input,langs:'pl,en',page_size:12}))url.searchParams.set(k,v);
    const request=(async()=>{
      let payload;
      try{
        const response=await fetcher(url,{credentials:'omit',headers:{'X-User-Agent':userAgent},signal:AbortSignal.timeout(12000)});
        if(response.status===429)throw Error('Open Food Facts ograniczył liczbę zapytań. Spróbuj później.');
        if(response.status===404&&product)return [];
        if(!response.ok)throw Error('Open Food Facts jest chwilowo niedostępny.');
        payload=await response.json();
      }catch(error){
        if(error instanceof TypeError||['TimeoutError','AbortError','SyntaxError'].includes(error.name))throw Error('Nie można połączyć się z Open Food Facts. Sprawdź internet lub dodaj produkt ręcznie.');
        throw error;
      }
      const values=(product?[payload.product]:Array.isArray(payload.hits)?payload.hits:[]).map(convertProduct).filter(Boolean);
      if(cache.size>=80)cache.delete(cache.keys().next().value);
      cache.set(key,{at:clock(),values});
      return values;
    })();
    inflight.set(key,request);
    try{return await request;}finally{inflight.delete(key);}
  };
}

const formats=['ean_13','ean_8','upc_a','upc_e'];
let decoderPromise;
function loadDecoder(){
  if(globalThis.ZXingBrowser)return Promise.resolve(globalThis.ZXingBrowser);
  return decoderPromise??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='./zxing-browser.min.js';
    script.onload=()=>resolve(globalThis.ZXingBrowser);script.onerror=()=>{decoderPromise=null;reject(Error('Nie udało się uruchomić dekodera. Wpisz kod ręcznie.'));};
    document.head.append(script);
  });
}
export function scanBarcode(video,onCode,onError){
  let stopped=false,stream,control,frame;
  const stop=()=>{
    if(stopped)return;
    stopped=true;clearTimeout(frame);control?.stop();stream?.getTracks().forEach(track=>track.stop());
    video.pause();video.srcObject=null;
  };
  const found=value=>{let code;try{code=barcode(value);}catch{return;}if(!stopped){stop();onCode(code);}};
  (async()=>{
    if(!globalThis.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('Aparat wymaga HTTPS i zgodnej przeglądarki. Wpisz kod ręcznie.');
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(stopped){stream.getTracks().forEach(track=>track.stop());return;}
    let supported=[];
    try{supported=await globalThis.BarcodeDetector?.getSupportedFormats?.()??[];}catch{}
    if(stopped)return;
    if(formats.every(format=>supported.includes(format))){
      const detector=new globalThis.BarcodeDetector({formats});
      video.srcObject=stream;await video.play();
      const poll=async()=>{
        if(stopped)return;
        try{const hits=await detector.detect(video);if(hits.length)found(hits[0].rawValue);}
        catch(error){stop();onError(Error('Nie udało się odczytać obrazu z aparatu. Wpisz kod ręcznie.'));return;}
        if(!stopped)frame=setTimeout(poll,160);
      };
      await poll();
      return;
    }
    const decoder=await loadDecoder();
    if(stopped)return;
    if(!decoder?.BrowserMultiFormatOneDReader)throw Error('Nie udało się uruchomić dekodera. Wpisz kod ręcznie.');
    const reader=new decoder.BrowserMultiFormatOneDReader();
    control=await reader.decodeFromStream(stream,video,result=>{if(result)found(result.getText());});
    if(stopped)control.stop();
  })().catch(error=>{
    if(stopped)return;
    stop();
    onError(['NotAllowedError','NotFoundError','NotReadableError'].includes(error.name)?Error('Brak dostępu do aparatu. Sprawdź uprawnienia lub wpisz kod ręcznie.'):error);
  });
  return stop;
}
