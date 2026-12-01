# Rozbudowa aplikacji — analiza i plan techniczny

Stan prac: etapy 1–3 zatwierdzone, commity `d319ab0`, `a35e7d9` i `0f1141e`. Etap 4 do weryfikacji. Etapy 5–6 wymagają osobnej akceptacji. Niczego nie opublikowano ani nie uruchomiono usług płatnych.

## Obecna architektura

**Używana aplikacja to statyczna PWA w `web/`**, zgodnie z README, Dockerfile i konfiguracją Render. Nie wykonuje żądań do starego API Django. Treningi nie są wysyłane na hosting; opcjonalny eksport do Intervals.icu jest świadomie wykonywaną operacją zewnętrzną. Profile są lokalnymi zbiorami danych, a nie kontami z uwierzytelnianiem.

- `index.html`, `style.css`, `app.mjs`: polski interfejs, responsywny układ, routing przez `#/…`, formularze i obsługa zdarzeń. Widoki są renderowane jako HTML. Dane użytkownika są escapowane.
- `domain.mjs`: walidacja, profile, pomiary, plany, obliczanie obciążeń, sesje i serie. Funkcje synchroniczne współdzielone z testami Node.
- `storage.mjs`: IndexedDB `sila-na-trase-local-v1`, magazyn `data`, pojedynczy rekord `state`. Każda modyfikacja czyta aktualny stan i zapisuje wynik w jednej transakcji readwrite. BroadcastChannel informuje inne karty; nie jest synchronizacją urządzeń.
- `backup.mjs`: pełne i profilowe kopie JSON, import jako nowe profile z mapowaniem identyfikatorów, walidacja i blokada ponownego importu identycznej kopii; importer dawnego Django schema 2; wyniki CSV.
- `ai-training.mjs`: prompt i walidowany import fazy z JSON.
- `intervals*.mjs`: opcjonalny eksport i zapamiętanie połączenia dla profilu, bez dołączania klucza do kopii JSON.

### Modele lokalne

`state.schema_version = 1`: `profiles`, `weights`, `rms`, `exercises`, `phases`, `slots`, `goals`, `plans`, `workouts`. Plan ma pozycje z zaleceniami. Sesja ma datę treningową, rzeczywiste czasy rozpoczęcia i zakończenia, status active/completed, bieżącą pozycję, koniec odpoczynku i ćwiczenia. Każde ćwiczenie sesji ma własny snapshot parametrów, nazwy, 1RM, masy ciała, obliczonych obciążeń oraz poprzednich wyników. Serie mają UUID, ciężar, powtórzenia albo sekundy i notatkę.

### Wykonywanie treningu

`startWorkout` tworzy sesję i snapshoty, nie zmieniając planu. `saveSet` obsługuje idempotentny zapis według UUID i edycję, ustawia koniec odpoczynku. `navigate`/`skip` zmieniają pozycję. Można dodawać ćwiczenia w trakcie sesji. `finish` zamyka sesję; późniejsze modyfikacje są blokowane. Czas treningu wynika ze znacznika rozpoczęcia, a odpoczynek z `rest_until`. Istnieją szkice formularza w pamięci karty; ich utrwalenie i ochrona niezapisanych wartości będą częścią etapu 2.

### PWA i offline

Manifest określa instalację standalone. Service worker pobiera wymagane zasoby podczas instalacji, obsługuje nawigację przez lokalny `index.html` i odczytuje zasoby z cache. Aktualizacja czeka na świadome zastosowanie; jej opis pochodzi z odpowiedniego workera. Skrypt `build_local_release.py` wylicza hash zawartości i dołącza opis wydania. Nowe moduły kalendarza są w wymaganym pakiecie offline. Dane treningowe pozostają w IndexedDB niezależnie od wymiany cache. HTTPS lub localhost są wymagane. Hosting Render publikuje wyłącznie `web/`.

### Zachowany serwer Django

`config/settings.py`, `training/models.py`, `views.py`, `templates/`, `api.py`, migracje i `config/urls.py` należą do archiwalnej wersji. Modele: Profile z właścicielem konta, BodyWeight, Exercise, OneRepMax, Phase, abstrakcyjny Prescription, Recommendation, PhaseSlot, StrengthGoal, Plan, PlanItem, Workout, WorkoutExercise, WorkoutSet i SyncReceipt. Serwer używa SQLite, django-allauth i ochrony kont. Widoki obsługują plany, sesje, historię, pomiary i eksport. API oferuje CSRF, przygotowanie planu, odczyt sesji i synchronizację. Zachowane szablony/JS/service worker tego wariantu nie obsługują obecnego `web/`.

Nie reaktywujemy tego stosu w ramach kalendarza. Baza SQLite i migracje Django pozostają bez zmian. Dane z Django można nadal przenieść dotychczasowym importerem schema 2.

## Plan etapów

1. **Kalendarz:** lokalne wpisy powiązane z sesjami, widok miesiąca/tygodnia, CRUD terminów, kopiowanie, anulowanie, planowanie fazy z podglądem, statystyki. Rozszerzenie stanu, importu, eksportu i pakietu offline. Testy reguł i rzeczywistej przeglądarki.
2. **Plan aktywnego treningu:** natywne `details` domyślnie zwinięte, postęp i nawigacja do ćwiczenia; trwałe szkice według sesji/ćwiczenia i trybu edycji. Oddzielenie zmiany widoku od zapisu serii. Zachowanie zegarów oraz testy nawigacji, odświeżenia i pracy w kilku kartach.
3. **Przewijanie:** wspólna funkcja po renderowaniu przy świadomej zmianie ćwiczenia. `scroll-margin-top`, uwzględnienie nagłówka i reduced-motion; bez focus na input oraz bez przewijania przy zapisie serii. Testy viewportów desktop/pion/poziom.
4. **Mięśnie:** lokalny SVG przód/tył, rejestr co najmniej 19 grup, edytowalne przypisania główne/pomocnicze/stabilizujące z wagami 1/0,5/0,25. Osobny konfigurowalny algorytm punktowy z progami bez normalizacji do maksimum sesji. Uwzględnienie dostępnych danych, osobne reguły ćwiczeń czasowych, masy ciała i jednostronnych. Snapshot przypisań, wersji algorytmu, konfiguracji i wyniku przy zakończeniu sesji. Historyczne sesje bez snapshotu wyraźnie oznaczone; bez cichego przeliczania zapisanych wyników. Legenda, szczegóły grupy i informacja o umownym charakterze mapy. RPE/RIR tylko jeśli zostaną faktycznie zapisane. Testy deterministycznych obliczeń i niepełnych danych.
5. **Powiadomienia:** najpierw uzgodnienie infrastruktury i tożsamości urządzeń/kont. Statyczny hosting oraz lokalne profile nie zapewniają serwerowi dostępu do terminów ani izolacji kont. Propozycja: opcjonalny backend Django z uwierzytelnieniem, API subskrypcji i minimalnego harmonogramu, trwałym magazynem oraz okresowym zadaniem serwerowym. Subskrypcje przypisane do konta i urządzenia, klucz prywatny VAPID tylko w sekretach środowiska. IANA timezone użytkownika, terminy UTC wyliczane z lokalnych dat z obsługą DST, ponowne wyliczanie po zmianach, idempotentny rejestr wysyłek, czyszczenie subskrypcji 404/410, HTTPS i deep link do wpisu. Zgoda wyłącznie po świadomym włączeniu, test powiadomienia, godzina 08:00 i opcjonalne wyprzedzenie. Zmiany offline będą mogły anulować przypomnienie na serwerze dopiero po synchronizacji — ten warunek trzeba pokazać w interfejsie. Bez obiecywania pełnego offline ani niezawodności dostarczenia przez system. Wdrożenie i ewentualne koszty dopiero po uzgodnieniu.
6. **Testy całości:** wszystkie 27 scenariuszy z wymagania, regresja starych kopii, sesji i offline; urządzenie Android oprócz emulowanych rozmiarów; test infrastruktury Push po jej uruchomieniu. Raport z rzeczywiście wykonanych testów oraz pozostałych ograniczeń.

## Etap 1 — zasady danych i migracja

Nowa opcjonalna kolekcja `calendar` zawiera UUID, profil, opcjonalny plan źródłowy, zachowaną nazwę, datę, opcjonalną godzinę, notatkę, anulowanie, opcjonalny `workout_id` oraz cele serii dla poszczególnych pozycji. Nie przechowuje kopii wyników. Jedna sesja może być połączona najwyżej z jednym wpisem. Przy rozpoczęciu przechwytywane są cele z rzeczywistego snapshotu sesji. Od tego momentu zmiana planu nie zmieni oceny wykonania.

Migracja przy `initialize` dodaje brakującą pustą kolekcję w istniejącej transakcji IndexedDB. Jest addytywna i idempotentna, nie usuwa magazynu ani nie odtwarza bazy. Numer struktury magazynu IndexedDB i dotychczasowy format kopii pozostają zgodne. Stare kopie bez `calendar` są akceptowane jako kalendarz pusty; nowe kopie przechowują wpisy i mapują odnośniki profilu, planu, sesji i ćwiczeń. Eksport pojedynczego profilu izoluje także kalendarz.

Usunięcie szablonu zeruje `plan_id` wpisu i sesji, zachowując nazwę oraz wyniki historyczne. Nierozpoczęty wpis bez planu pozostaje widoczny, ale wymaga utworzenia nowego planu/wpisu przed startem. Świadome usunięcie sesji w dotychczasowej Historii usuwa wyniki i odłącza wpis, który ponownie podlega zwykłym regułom terminu. Uruchomionego wpisu nie można anulować ani przenieść; można go otworzyć lub skopiować.

Daty są dniami kalendarzowymi, a godzina jest lokalną godziną urządzenia, bez harmonogramu przypomnień. Operacje dat nie polegają na dodawaniu 24 godzin do lokalnej północy, dzięki czemu nie gubią dni przy DST. Widok tygodnia zaczyna się w poniedziałek. Dziś nie jest pominięciem; dopiero wcześniejszy dzień bez rozpoczętej sesji jest czerwony. Rozpoczęta sesja pozostaje „W toku”.

Zakończony wpis jest pełny, gdy dla każdego zaplanowanego ćwiczenia wykonano co najmniej wybraną liczbę serii albo dolną granicę zakresu (gdy brak, górną). Liczą się serie z dodatnimi powtórzeniami/sekundami. Inne zakończenie jest częściowe, także gdy docelowej liczby serii nie określono. Serie dodatkowe nie podnoszą procentu; nieznane cele są jawnie oznaczone jako niepełne dane. Dokładność ciężaru/powtórzeń względem zaleceń nie jest oceną jakości treningu.

Procent ukończonych treningów = pełne / wszystkie nieanulowane zaplanowane w okresie, także przyszłe. Procent serii = wykonane zaplanowane serie (ograniczone celem każdego ćwiczenia) / znane zaplanowane serie. Dodatkowe sesje nie zmieniają mianowników ani liczników realizacji. Czas i zapisane serie obejmują zakończone sesje z datą treningową w okresie. Objętość kg·powt. obejmuje tylko serie powtórzeniowe z dodatnim zarejestrowanym/wyliczonym obciążeniem i podstawą fixed/rm/body; nie szacuje masy ciała ani nie przelicza ćwiczeń czasowych. Liczba wyłączonych serii jest widoczna.

Planowanie fazy: data rozpoczęcia, 1–52 tygodni, przypisanie wybranego własnego planu do każdego dnia tygodnia i opcjonalna wspólna godzina. Podgląd nie zapisuje danych. Dopiero zatwierdzenie zapisuje całość w jednej transakcji. Zmiana formularza lub stanu bazy wymaga nowego podglądu. Można rozplanować plany AI, własne i zapisane z biblioteki faz.

## Ręczna weryfikacja etapu 1

1. Zrób kopię JSON danych, uruchom aktualny pakiet i wybierz profil z zapisanym planem. Otwórz Kalendarz.
2. Dodaj dziś trening z godziną i notatką, dodaj drugi w tym samym dniu. Sprawdź miesiąc, tydzień, poprzedni/następny okres oraz Dzisiaj.
3. Przenieś jeden wpis na jutro, skopiuj drugi, anuluj kopię. Sprawdź tekst i kolor każdego statusu. Wpis z wczoraj powinien być pominięty, dzisiejszy nadal zaplanowany.
4. Rozplanuj 4 tygodnie: poniedziałek A, środa B, piątek A. Sprawdź 12 pozycji w podglądzie, a potem zatwierdź. Zmień parametr podglądu i sprawdź wymóg ponownego podglądu.
5. Rozpocznij wpis. Zapisz część serii i zakończ — wpis powinien być częściowy. Dla innego wpisu wykonaj wszystkie wymagane serie i zakończ — zielony. Dodatkowe serie nie przekraczają 100%.
6. Uruchom trening zwykłą drogą z Planów i zakończ. W kalendarzu powinien mieć oznaczenie „Poza planem”, bez zwiększania realizacji.
7. Sprawdź tygodniowe/miesięczne podsumowania. Anulowane nie są w mianowniku; czas i objętość dotyczą rzeczywistych zakończonych sesji.
8. Odśwież stronę, wyłącz sieć po „Gotowa offline”, ponownie otwórz kalendarz, zaplanuj i wykonaj sesję. Sprawdź zapis po odświeżeniu.
9. Wyeksportuj JSON, zaimportuj do nowego profilu i porównaj kalendarz, serie i statusy. Sprawdź również starą kopię bez kalendarza.
10. Usuń szablon użytego planu i sprawdź zachowanie historycznej sesji oraz nazwy wpisu. Sprawdź oddzielenie profili, układ telefonu pionowo/poziomo i komputer.

## Pliki etapu 1

- Nowe: `web/calendar.mjs`, `web/calendar-view.mjs`, `tests/calendar.test.mjs`, `scripts/browser_calendar.cjs`, `docs/ROZBUDOWA.md`.
- Zmienione: `web/app.mjs`, `domain.mjs`, `storage.mjs`, `backup.mjs`, `index.html`, `style.css`, `service-worker.js`, `release.json`, `package.json`, `README.md`, `docs/WDROZENIE.md`.
- `.gitignore`: pominięcie lokalnych zrzutów i artefaktów testów.
- Zastane lokalne zmiany w mechanizmie opisów aktualizacji i skrypcie `build_local_release.py` zachowane. Folder `zdjecia_cwiczen/` nie jest częścią wdrożenia.

## Ograniczenia i następny krok

Kalendarz jest lokalny, nie synchronizuje urządzeń i nie wysyła powiadomień. Pełne przypomnienia są osobnym etapem. Bibliotekę faz zapisuje się najpierw jako własny plan, aby określić ćwiczenia i serie. Statystyki mają opisane wyżej umowne zasady, a sesje z nieznanymi celami są częściowe zamiast fałszywie kompletne. Testy przeglądarkowe emulują rozmiar ekranu; nie zastępują fizycznego Androida.

Po akceptacji etapu 1 następny będzie etap 2: rozwijany plan i trwała ochrona niezapisanych wartości formularza.

## Etap 2 — rozwijany plan i szkice formularza

Aktywna sesja ma domyślnie zwinięte natywne `details` „Plan dzisiejszego treningu”. Po rozwinięciu pokazuje nazwę sesji, wszystkie ćwiczenia w kolejności, wybraną/minimalną liczbę serii, powtórzenia albo sekundy, obciążenie lub procent 1RM/masy ciała, wykonane serie, tekstowe statusy i ogólny postęp. US zachowuje opis ciężarów poszczególnych serii. Aktualne ćwiczenie jest niebieskie i ma `aria-current=step`, zakończone zielone. Nieznana liczba serii jest jawnie oznaczona. Dodatkowe serie nie podnoszą procentu ponad 100%. Przycisk ćwiczenia korzysta z istniejącego `navigate` w transakcji IndexedDB. Samo rozwijanie nie zapisuje serii ani nie renderuje formularza od nowa.

Nowy `WorkoutDrafts` zapisuje szkice w **sessionStorage konkretnej karty**, z kluczem sesji, ćwiczenia i trybu (nowa seria albo UUID edytowanej). Wybór edytowanej serii też przetrwa odświeżenie. Szkic nowej serii i poprawka istniejącej są oddzielne; zapis poprawki lub jej anulowanie przywraca wcześniejszy szkic nowej serii. Szkice przechowują UUID formularza, dzięki czemu ponowienie zapisu nie tworzy duplikatu. Nie są wynikami i nie są eksportowane w kopii JSON. Gdy zapisu sessionStorage nie można wykonać, dane pozostają w pamięci, a interfejs informuje o braku trwałości po odświeżeniu.

Szkice są utrwalane przy zmianie input/change, przyciskach regulacji, przed nawigacją i opuszczeniem strony. Obsłużono także odświeżenie widoku po zapisie w drugiej karcie. Oddzielny magazyn każdej karty zapobiega nadpisywaniu jej niezapisanych wartości przez inną kartę. Wyniki nadal podlegają dotychczasowym transakcjom i regułom zapisu; ten etap nie wprowadza scalania równoczesnych poprawek tego samego wyniku.

Zapis usuwa tylko szkic zapisanej nowej/edytowanej serii. Zakończenie lub usunięcie sesji czyści jej szkice. Potwierdzenie zakończenia wyraźnie informuje, że niezapisane formularze nie trafią do historii. Zmiana ćwiczenia i otwieranie planu nie zmieniają `started_at` ani `rest_until`. Stan rozwinięcia jest zachowany podczas pracy i renderowania w karcie, po odświeżeniu plan jest znów zwinięty.

**Migracje:** brak nowych zmian struktury IndexedDB i brak migracji Django. Historyczne sesje oraz kopie JSON mają dotychczasowy format. Nowy moduł jest wymaganym zasobem offline; wydanie `2026-12-01.2`.

**Pliki etapu 2:** nowe `web/workout-plan.mjs`, `tests/workout-plan.test.mjs`, `scripts/browser_workout_plan.cjs`; zmienione `web/app.mjs`, `web/style.css`, `web/service-worker.js`, `web/release.json`, `package.json`, `README.md`, `docs/ROZBUDOWA.md`.

**Weryfikacja:** 71/71 testów Node (5 nowych dotyczących podglądu i magazynu szkiców). Playwright/Edge: 1440×1000, 390×844, 844×390 — rozwijanie/zwijanie, bezpośrednia nawigacja i Następne, oddzielne szkice, poprawka istniejącej serii po odświeżeniu offline, zachowanie szkicu nowej serii po zapisaniu poprawki, podwójny submit bez duplikatów, czas rozpoczęcia/odpoczynku, szkic ćwiczenia czasowego i aktualizacja z drugiej karty bez utraty wartości. Zrzuty: `artifacts/workout-plan/`. Emulowane rozmiary nie zastępują fizycznego telefonu Android.

**Test ręczny:** uruchom zapisany plan. Rozwiń „Plan dzisiejszego treningu” i przejdź do wybranego ćwiczenia. Wpisz ciężar, powtórzenia i notatkę bez zapisywania, przejdź do innego i wróć. Odśwież kartę, sprawdź zachowanie wartości. Zapisz serię, rozpocznij jej edycję, zmień wartości, przełącz ćwiczenie i odśwież. Po powrocie sprawdź edycję; anuluj ją i sprawdź wcześniejszy szkic nowej serii. Sprawdź statusy listy po wykonaniu wszystkich serii ćwiczenia, timer odpoczynku oraz działanie offline.

**Ograniczenia:** sessionStorage chroni odświeżenie i nawigację w tej samej karcie; zamknięcie karty, czyszczenie danych i ograniczenia przeglądarki mogą usunąć szkice. Wyniki trzeba świadomie zapisać. Automatyczne przewijanie do nagłówka ćwiczenia pozostaje osobnym etapem 3. Po akceptacji etapu 2 można go rozpocząć.

## Etap 3 — przewijanie do nazwy ćwiczenia

Po zmianie ćwiczenia przez Następne, Poprzednie lub przycisk na liście planu aplikacja przewija do nowego `h1`. Ten sam mechanizm obsługuje pominięcie ćwiczenia oraz dodanie nowego do wykonania od razu. Wybór już bieżącego ćwiczenia nie powoduje dodatkowego przewijania.

`scrollWorkoutHeading` działa po renderowaniu, w pojedynczym `requestAnimationFrame`. Poprzednie oczekujące wywołanie jest anulowane, a odłączony od DOM nagłówek nie jest przewijany. Funkcja odczytuje wysokość i położenie górnej krawędzi stałego/przyklejonego nagłówka lub bocznej nawigacji, ustawia `scroll-margin-top` z 12 px odstępu i wykonuje jedno `scrollIntoView`. Obecnie na telefonie sticky jest pasek nawigacji, a górny pasek marki przewija się ze stroną. Dla zwykłego ustawienia ruchu działa płynne przewijanie; `prefers-reduced-motion: reduce` wybiera natychmiastowe. Funkcja nie używa focus i nie otwiera klawiatury przez aktywację inputów.

Zapis serii, poprawki i aktualizacje timera nie uruchamiają tej funkcji. Nie ma zmiany logiki sesji, UUID serii, szkiców, czasu rozpoczęcia ani odpoczynku. Nie dodano zależności ani migracji danych.

**Pliki etapu 3:** zmienione `web/app.mjs`, `web/release.json`, `web/service-worker.js` (hash i opis wydania), `package.json`, `README.md`, `docs/ROZBUDOWA.md`; nowy `scripts/browser_workout_scroll.cjs`. Wydanie `2026-12-01.3`.

**Test ręczny:** uruchom plan i przejdź do dolnych przycisków. Wpisz niezapisaną wartość i kliknij Następne — nazwa nowego ćwiczenia powinna znaleźć się u góry, poniżej nawigacji. Sprawdź Poprzednie i powrót szkicu, a potem wybierz inne ćwiczenie w rozwiniętym planie. Zapis zwykłej serii nie powinien przewijać do nazwy. Włącz ograniczenie animacji w systemie/przeglądarce i powtórz — zmiana położenia powinna być natychmiastowa. Sprawdź offline, komputer oraz telefon pionowo i poziomo.

**Zakres testów przeglądarkowych:** 1440×1000, 390×844, 844×390, każdy z ruchem zwykłym i ograniczonym (6 wariantów). Test mierzy faktyczne położenie nagłówka względem offsetu i sticky nawigacji, liczbę wywołań scrollIntoView, tryb animacji i brak focus na polach. Sprawdza Następne/Poprzednie/listę, brak przewijania dla bieżącego ćwiczenia i po zapisie serii, zachowanie szkiców, zapisanych serii, rozpoczęcia sesji i odpoczynku oraz przejście offline. Zrzuty widocznego obszaru: `artifacts/workout-scroll/`.

**Ograniczenia:** sprawdzono przeglądarkę Edge w emulowanych rozmiarach, bez fizycznego Androida. Brak focus na inputach jest weryfikowany automatycznie; zachowanie klawiatury systemowej należy dodatkowo sprawdzić na urządzeniu. Następny etap po akceptacji: mapa zaangażowania mięśni (etap 4).

**Wyniki:** 6/6 wariantów testu przewijania zakończonych powodzeniem, regresja podglądu i szkiców 3/3 rozmiarów ekranu, testy Node 71/71, `git diff --check` bez błędów. Obejrzano zrzut telefonu: nazwa ćwiczenia znajduje się pod sticky nawigacją. Wygenerowano pakiet offline. Zmiany etapu 3 pozostają bez commita do akceptacji. Powtórzenie testu: `npm run test:workout-scroll` (opcjonalnie `$env:BROWSER_CHANNEL='msedge'` w PowerShell).

Uzupełnienie przed commitem etapu 3: pod numerem edytowanej/nowej serii pokazujemy nazwę bieżącego ćwiczenia w tym samym rozmiarze i kroju co nagłówek serii.

## Etap 4 — mapa zaangażowania mięśni

W podsumowaniu zakończonej sesji dodano dwie autorskie, lokalne sylwetki SVG, 19 niezależnych grup i cztery poziomy koloru z legendą. Kliknięcie obszaru lub przycisku grupy pokazuje punkty, poziom, ćwiczenia i serie główne/pomocnicze/stabilizujące. Obszary obsługują także Enter i spację. Niepełne przypisania i założenia intensywności są opisane. Mapa jest wyraźnie oznaczona jako szacunek, bez interpretacji regeneracji lub ryzyka kontuzji.

Biblioteka dostaje początkowe przypisania bez nadpisywania edycji użytkownika. Formularz w szczegółach ćwiczenia umożliwia zmianę roli i własnej wagi grupy oraz jawne określenie jednostronności i sposobu liczenia powtórzeń/czasu. Ustawienia zawierają kalibrację wag ról, progów i wartości referencyjnych. Wykonane serie przeliczane są wersjonowanym algorytmem punktowym; brak dodatkowego ciężaru nie zeruje masy ciała, a różne ćwiczenia nie są porównywane bezpośrednio kilogramami.

**Historia i migracje:** addytywne przypisania w istniejącym rekordzie IndexedDB. Brak nowego magazynu, usuwania danych i migracji Django. Migawki przypisań są zachowywane w sesji; wynik, konfiguracja, wersja i czas obliczenia są utrwalane przy zakończeniu. Starsze zakończone sesje mają opcję świadomego obliczenia mapy z oznaczeniem późniejszego pochodzenia. Kopie JSON zachowują nowe dane; starsze kopie i Django schema 2 pozostają obsługiwane. Pełny wzór, założenia, ograniczenia i zasady wersjonowania: [MAPA_MIESNI.md](MAPA_MIESNI.md).

**Pliki etapu 4:** nowe `web/muscles.mjs`, `web/muscle-view.mjs`, `tests/muscles.test.mjs`, `scripts/browser_muscles.cjs`, `docs/MAPA_MIESNI.md`; zmienione `web/app.mjs`, `web/domain.mjs`, `web/storage.mjs`, `web/backup.mjs`, `web/style.css`, `web/service-worker.js`, `web/release.json`, `package.json`, `README.md`, `docs/ROZBUDOWA.md`. Nie dodano zależności ani zewnętrznych usług. Grafiki są kodem SVG projektu.

**Test ręczny:** w Ćwiczeniach wybierz ćwiczenie, rozwiń edytor mięśni i zapisz role/wagi. W Ustawieniach sprawdź progi. Rozpocznij nowy trening, wykonaj serie ciężarowe i ćwiczenie czasowe, zakończ. W podsumowaniu kliknij grupy na przodzie i tyle sylwetki, sprawdź listę wkładów i legendę. Zmień przypisanie w bibliotece i wróć do historii — utrwalone punkty mają pozostać bez zmian. Sprawdź odświeżenie offline, eksport/import JSON oraz świadome obliczenie mapy starszej sesji. Na aktywnym treningu sprawdź też nazwę ćwiczenia pod numerem serii.

**Ograniczenia:** współczynniki i anatomia są schematyczne; model nie rozróżnia asymetrii stron ani aktywacji fizjologicznej. Własne i wcześniej importowane ćwiczenia bez rozpoznanych przypisań wymagają edycji. RPE/RIR nie są obecnie zbierane przez formularz — algorytm obsługuje je opcjonalnie bez dopisywania brakujących danych. Starsze aktywne sesje mogą zachować niepełne migawki. Nie wykonano testu na fizycznym Androidzie. Po akceptacji etapu 4 kolejny krok to osobne uzgodnienie infrastruktury powiadomień (etap 5).

**Wyniki weryfikacji:** 85/85 testów Node, w tym 14 nowych testów mięśni. Playwright/Edge: mapa 3/3 rozmiarów ekranu, regresja kalendarza 3/3, plan i szkice aktywnej sesji 3/3, przewijanie 6/6 wariantów. Test mapy obejmuje ważoną serię i serię czasową, edycję i zapis konfiguracji, dwa SVG i 19 grup, klawiaturę, odświeżenie offline, zamrożenie historii, świadome obliczenie starej mapy i kopię JSON. Sprawdzono zgodność czcionki nazwy ćwiczenia pod numerem serii. Obejrzano zrzut mapy w układzie telefonu (`artifacts/muscles/`); wygenerowano pakiet offline `2026-12-01.4`. Zmiany etapu 4 pozostają bez commita do akceptacji.

Uzupełnienie `2026-12-01.5`: zakładka Treningi jest wyróżniona na czerwono z małym napisem „Aktywny trening”, jeśli bieżący profil ma co najmniej jedną sesję active. Oznaczenie jest niezależne od otwartego ekranu, odświeża się po zmianie profilu i znika po zakończeniu/usunięciu ostatniej aktywnej sesji. Zastosowano także w mobilnej nawigacji; przewijanie nadal uwzględnia rzeczywistą wysokość paska.

Uzupełnienie `2026-12-01.6`: formularz „Plan z fazy” aktualizuje domyślną nazwę przy zmianie fazy, np. „AA — mój trening” → „SM — mój trening”. Pierwsza ręczna zmiana nazwy wyłącza automatyczne nadpisywanie do końca pracy z tym formularzem.

## Zbiorcze opisy aktualizacji — 2026-12-01.7

Dodano chronologiczną historię wydań `web/release-history.json` i funkcję `releaseDifference` w `web/release-notes.js`. Nowy worker odczytuje metadane rzeczywiście zainstalowanego pakietu z jego cache, a gdy istnieją pozostałości innych oczekujących wydań, pyta aktywny worker zamiast wybierać losowy cache. W nowym pakiecie utrwala punkt początkowy przed usunięciem starego cache. Dzięki temu opis po aktualizacji nie traci informacji o poprzedniej wersji i działa offline.

Znane starsze hashe są mapowane na chronologię funkcji, ponieważ w listopadowych pakietach numer w `release.json` nie zawsze był aktualizowany. W szczególności pakiet `832a4f17cd3ef184` miał numer `2026-11-19.4`, mimo że zawierał już ilustracje i treningi AI. Te funkcje nie są mu ponownie przedstawiane jako nowe. Wpisy `2026-11-24.1` i `.2` opisują te kroki rozwoju identyfikowane hashami. Jeżeli ani hash, ani numer nie określa wiarygodnego punktu startu, pokazujemy pełną historię do nowego wydania z jawnym opisem niepewności.

Lista pomija już posiadane wydania, zbiera wszystkie pominięte aktualizacje i usuwa identyczne powtórzenia. Nagłówek podaje zakres „od … do …”. Starszy interfejs również otrzyma zbiorczą listę z nowego oczekującego workera; pełny nagłówek zakresu będzie dostępny po załadowaniu nowego interfejsu. Kolejne wydanie pokaże tylko późniejsze zmiany, a nie całą historię ponownie.

Skrypt budujący waliduje historię i zgodność ostatniego wydania. Dodano `tests/release-notes.test.mjs` i `scripts/browser_release_difference.cjs` (`npm run test:release-difference`). Test prawdziwej wymiany SW w podkatalogu sprawdza przeskok `.1` → `.7`, pominięte wydania, pozostałość porzuconego cache, te same opisy przed/po instalacji, zachowanie danych po aktualizacji i odświeżeniu offline oraz następny przeskok `.7` → testowe `.8` z wyłącznie jedną nową zmianą. Zmiana nie dodaje migracji ani usług zewnętrznych.

Weryfikacja wydania `.7`: testy Node 91/91, test prawdziwej aktualizacji SW zakończony powodzeniem; testy mapy i ostatnich poprawek formularza/nawigacji 3/3 rozmiarów ekranu. Nie dodajemy do repozytorium prywatnych danych ani roboczego folderu `zdjecia_cwiczen/`.

## Raport weryfikacji — 1 grudnia 2026

- 66/66 testów automatycznych Node, w tym 12 nowych testów kalendarza. Pozostałe obejmują istniejące obliczenia obciążenia, sesje, kopiowanie danych, stary import Django schema 2 i Intervals.icu.
- Test przeglądarkowy Playwright/Edge zakończony powodzeniem dla 1440×1000, 390×844 i 844×390. Każdy przebieg używa nowego, izolowanego profilu przeglądarki.
- Sprawdzono rzeczywistą migrację starego rekordu IndexedDB, zachowanie profilu, brak powtórzonych ID kontrolek, utworzenie wpisu z godziną, zapis notatki, kopiowanie, podgląd 12 terminów bez zapisu, zapis fazy w całości, brak poziomego przepełnienia dokumentu i tygodniową siatkę 7 dni.
- Po przygotowaniu service workera test wyłącza sieć: przeładowuje kalendarz, uruchamia sesję, zapisuje serię, kończy sesję i sprawdza częściowy status również po kolejnym przeładowaniu. Brak błędów JavaScript w tych przebiegach.
- Zrzuty układu są w lokalnym, pomijanym przez Git `artifacts/calendar/`. Obejrzano układ telefonu i poprawiono zawijanie wpisów w siatce miesiąca; szczegóły dnia zachowują pełne nazwy i opisy statusu.
- Wygenerowano pakiet offline przez `scripts/build_local_release.py`, wydanie `2026-12-01.1`. Skrypt może przypomnieć o zmianie numeru podczas kolejnych roboczych przebudów tego samego wydania; nie jest to błąd budowania.
- Nie testowano na fizycznym Androidzie. Archiwalny serwer Django nie został uruchomiony ani zmieniony; testy starego importu wykonano w Node. Nie wykonano wdrożenia na Render ani testów infrastruktury Push.

Powtórzenie: Node 22 lub nowszy, `npm test`; z Playwright i zainstalowaną przeglądarką `npm run test:calendar`. Dla lokalnego Edge w PowerShell najpierw `$env:BROWSER_CHANNEL='msedge'`. Test sam uruchamia i zamyka serwer statyczny; zapisuje tylko izolowane dane testowe i lokalne zrzuty.
