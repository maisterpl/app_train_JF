importScripts('./release-notes.js');
const RELEASE = 'fc8fc06584e73605';
const PREFIX='sila-local-shell-';
const RELEASE_INFO = {"version": "2026-12-03.9", "changes": ["Gotowe dania można dodawać bezpośrednio do dziennika, a katalog ma wyszukiwarkę dań i składników w każdym widoku.", "Starsze wpisy dziennika pokazują składniki na porcję, jeśli powiązany przepis jest nadal dostępny.", "Przygotowanie posiłków pokazuje listę składników z ilościami przeliczonymi na jedną porcję.", "Lista zakupów z wybranych dań i własnych przepisów przelicza porcje i sumuje składniki.", "Katalog 48 gotowych dań z możliwością dodania do własnych przepisów i zmiany proporcji.", "Wyszukiwarka produktów spożywczych ma filtr kategorii, który działa razem z alfabetem i zmianą strony.", "Numer strony i przyciski nawigacji katalogu produktów są w jednym poziomym pasku.", "Katalog produktów spożywczych: wpisywanie numeru strony i skoki do nazw na wybraną literę.", "Wszystkie produkty USDA mają polskie nazwy. Wyszukiwanie obsługuje także oryginalne nazwy angielskie.", "W przepisach można wybierać składniki z widocznej listy produktów spożywczych, również na telefonie.", "Posiłki: dziennik, baza 1500 produktów USDA, przepisy i kopiowanie posiłków.", "Cele i statystyki żywieniowe, spożycie w kalendarzu i eksport CSV.", "Open Food Facts, skanowanie kodów oraz import jadłospisów AI z zatwierdzaniem faktycznego spożycia.", "Naprawiono tworzenie własnych ćwiczeń z biblioteki i planu, dodano powrót do edytowanej pozycji i polski komunikat przy braku nazwy.", "Opis aktualizacji pokazuje zbiorcze zmiany od wersji zainstalowanej na tym urządzeniu, także po pominięciu kilku wydań.", "Zmiana fazy przy tworzeniu planu aktualizuje domyślną nazwę, zachowując nazwę wpisaną ręcznie.", "Zakładka Treningi ma czerwone wyróżnienie i napis Aktywny trening, gdy wybrany profil ma niezakończoną sesję.", "Mapa zaangażowania 19 grup mięśniowych w podsumowaniu sesji: sylwetki przód/tył, punkty i szczegóły ćwiczeń.", "Edytowalne przypisania mięśni i konwencja ćwiczeń jednostronnych oraz konfiguracja wag i progów w Ustawieniach.", "Wersja algorytmu, konfiguracja i wynik są zachowywane z treningiem; starsze mapy oblicza się wyłącznie na życzenie.", "Pod numerem serii podczas treningu widoczna jest nazwa bieżącego ćwiczenia.", "Po zmianie ćwiczenia przyciskami lub z listy planu nagłówek pojawia się u góry ekranu, poniżej przyklejonej nawigacji. Zapis serii nie przewija strony.", "Przewijanie uwzględnia preferencję ograniczonego ruchu i nie otwiera klawiatury ekranowej.", "Rozwijany plan dzisiejszego treningu: lista ćwiczeń, parametry, wykonane serie i bezpośrednia nawigacja.", "Szkice ciężaru, powtórzeń, czasu i notatek przetrwają zmianę ćwiczenia i odświeżenie tej samej karty, także podczas edycji serii.", "Kalendarz miesięczny i tygodniowy: planowanie, przenoszenie, kopiowanie i anulowanie treningów offline.", "Planowanie całej fazy z podglądem oraz tygodniowe i miesięczne statystyki realizacji sesji i serii.", "Treningi AI: przygotuj prompt do ChatGPT i zaimportuj całą fazę z pliku JSON lub wklejonej odpowiedzi.", "W trakcie sesji możesz dodać ćwiczenie z biblioteki albo utworzyć własne i wykonać je od razu lub jako następne.", "Biblioteka zawiera 12 ilustracji ćwiczeń, w tym ilustrację pompek.", "Powiadomienie o aktualizacji pokazuje zmiany z wersji czekającej na instalację."]};
const CACHE=PREFIX+RELEASE;
const ASSETS=['./','./index.html','./style.css','./app.mjs','./nutrition.mjs','./nutrition-view.mjs','./nutrition-online.mjs','./nutrition-ai.mjs','./zxing-browser.min.js','./food-catalog.json','./recipe-catalog.json','./muscles.mjs','./muscle-view.mjs','./workout-plan.mjs','./domain.mjs','./calendar.mjs','./calendar-view.mjs','./ai-training.mjs','./storage.mjs','./backup.mjs','./intervals.mjs','./intervals-account.mjs','./catalog.json','./release.json','./release-history.json','./release-notes.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const EXERCISE_IMAGES=[
  ...Array.from({length:11},(_,i)=>`./exercise-friel-ex-${i+1}.jpg`),
  './exercise-pompki.jpg',
];
async function previousRelease() {
  const names=(await caches.keys()).filter(name=>name.startsWith(PREFIX)&&name!==CACHE);
  const candidates=[];
  for(const name of names){const response=await (await caches.open(name)).match('./release.json');if(response){const info=await response.json();if(typeof info.version==='string')candidates.push({version:info.version,build:name.slice(PREFIX.length)});}}
  if(candidates.length===1)return candidates[0];
  if(!self.registration.active||!candidates.length)return null;
  // An abandoned waiting update can leave another shell cache. Ask the actual
  // active worker rather than mistaking that pending build for the installed app.
  const info=await new Promise(resolve=>{const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(null);},1000);channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};self.registration.active.postMessage('release-info',[channel.port2]);});
  if(info?.build===RELEASE)return null;
  const matching=info?.build?candidates.filter(c=>c.build===info.build):candidates.filter(c=>c.version===info?.version);
  return matching.length===1?matching[0]:null;
}
async function rememberPrevious(cache) {
  const previous=await previousRelease();
  if(previous||!await cache.match('./installed-from.json'))await cache.put('./installed-from.json',new Response(JSON.stringify({previous,hadPrevious:Boolean(self.registration.active)}),{headers:{'Content-Type':'application/json'}}));
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Fail the install if any required file is missing. Do not activate an
  // incomplete offline app, and do not reuse stale HTTP-cache assets.
  await cache.addAll([...ASSETS,...EXERCISE_IMAGES].map(url=>new Request(url,{cache:'reload'})));
  await rememberPrevious(cache);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await rememberPrevious(await caches.open(CACHE));
  for(const name of await caches.keys()) if(name.startsWith(PREFIX)&&name!==CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data==='activate') self.skipWaiting();
  if(event.data==='release-info'&&event.ports[0])event.waitUntil((async()=>{
    try {
      const cache=await caches.open(CACHE),history=await (await cache.match('./release-history.json')).json(),source=await (await cache.match('./installed-from.json')).json();
      const difference=releaseDifference({...RELEASE_INFO,build:RELEASE},history.releases,source.previous,source.hadPrevious);
      event.ports[0].postMessage({...RELEASE_INFO,...difference,build:RELEASE});
    } catch {event.ports[0].postMessage({...RELEASE_INFO,build:RELEASE,comparison:'unknown'});}
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(event.request.mode==='navigate') return await cache.match('./index.html') || fetch(event.request);
    const hit=await cache.match(event.request,{ignoreSearch:true});
    return hit||fetch(event.request);
  })());
});
