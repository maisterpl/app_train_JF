const RELEASE = '75159ac70be780d0';
const PREFIX='sila-local-shell-';
const RELEASE_INFO = {"version": "2026-12-01.3", "changes": ["Pod numerem serii podczas treningu widoczna jest nazwa bieżącego ćwiczenia.", "Po zmianie ćwiczenia przyciskami lub z listy planu nagłówek pojawia się u góry ekranu, poniżej przyklejonej nawigacji. Zapis serii nie przewija strony.", "Przewijanie uwzględnia preferencję ograniczonego ruchu i nie otwiera klawiatury ekranowej.", "Rozwijany plan dzisiejszego treningu: lista ćwiczeń, parametry, wykonane serie i bezpośrednia nawigacja.", "Szkice ciężaru, powtórzeń, czasu i notatek przetrwają zmianę ćwiczenia i odświeżenie tej samej karty, także podczas edycji serii.", "Kalendarz miesięczny i tygodniowy: planowanie, przenoszenie, kopiowanie i anulowanie treningów offline.", "Planowanie całej fazy z podglądem oraz tygodniowe i miesięczne statystyki realizacji sesji i serii.", "Treningi AI: przygotuj prompt do ChatGPT i zaimportuj całą fazę z pliku JSON lub wklejonej odpowiedzi.", "W trakcie sesji możesz dodać ćwiczenie z biblioteki albo utworzyć własne i wykonać je od razu lub jako następne.", "Biblioteka zawiera 12 ilustracji ćwiczeń, w tym ilustrację pompek.", "Powiadomienie o aktualizacji pokazuje zmiany z wersji czekającej na instalację."]};
const CACHE=PREFIX+RELEASE;
const ASSETS=['./','./index.html','./style.css','./app.mjs','./workout-plan.mjs','./domain.mjs','./calendar.mjs','./calendar-view.mjs','./ai-training.mjs','./storage.mjs','./backup.mjs','./intervals.mjs','./intervals-account.mjs','./catalog.json','./release.json','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const EXERCISE_IMAGES=[
  ...Array.from({length:11},(_,i)=>`./exercise-friel-ex-${i+1}.jpg`),
  './exercise-pompki.jpg',
];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Fail the install if any required file is missing. Do not activate an
  // incomplete offline app, and do not reuse stale HTTP-cache assets.
  await cache.addAll([...ASSETS,...EXERCISE_IMAGES].map(url=>new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith(PREFIX)&&name!==CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data==='activate') self.skipWaiting();
  if(event.data==='release-info') event.ports[0]?.postMessage({...RELEASE_INFO,build:RELEASE});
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
