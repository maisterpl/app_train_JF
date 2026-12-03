# Moduł żywieniowy · stan wdrożenia

Wersja PWA **2026-12-03.1** jest gotowa do ręcznych testów. Zakładka **Posiłki** jest częścią istniejącej aplikacji. Zmiany znajdują się w lokalnym repozytorium. [Instrukcja użytkownika i test na telefonie](docs/POSILKI.md)

## Stan początkowy, architektura i migracja

Aplikacja jest statyczną PWA z nawigacją po hashu, modułami ES i jedną lokalną bazą IndexedDB. Zapis korzysta z istniejącej transakcji odczytu i zapisu. Profil aktywny określa zakres treningów, planów i kalendarza. Eksport obejmuje bazę albo wybrany profil. Import przywraca dane pod nowymi identyfikatorami, w osobnych profilach. Service worker pobiera pakiet przed aktywacją i identyfikuje wydanie skrótem zawartości.

Plan prac obejmował kolejno model i migrację, katalog, dziennik, przepisy, istniejący kalendarz, cele, statystyki, wyszukiwanie i skaner oraz import AI. Reguły danych sprawdzano podczas implementacji, a scenariusze przeglądarkowe uruchomiono po integracji.

- Migracja dodaje sekcję `state.nutrition` do starszej bazy. Osiem tabel przechowuje produkty, wpisy, przepisy, cele, typy dnia, typy posiłku, ulubione i jadłospisy. Każdy rekord należy do konkretnego profilu.
- Eksport profilu filtruje rekordy żywieniowe. Import przydziela nowe identyfikatory i przepisuje odwołania do prywatnych produktów, przepisów, własnych typów posiłków i jadłospisów. Identyfikatory publicznych produktów USDA są stabilne. Wersja IndexedDB i istniejące rekordy treningowe zostają zachowane.
- Dziennik przechowuje kopię danych produktu lub przepisu. Ponowny przelicznik ilości korzysta z tej kopii. Edycja lub archiwizacja produktu nie zmienia wcześniejszych wpisów. Brak danych jest reprezentowany przez `null`.
- Tylko faktyczne spożycie wchodzi do statystyk. Import AI zapisuje plan w jednej transakcji. Błąd dopasowania wycofuje całą próbę zapisu.

## Status dziewięciu etapów

| Etap | Zakres | Wynik |
|---|---|---|
| 1. Dane i menu | Siedem podwidoków, dane per profil, migracja i kopie | **PASS** — migracja IndexedDB i kopie |
| 2. Baza produktów | 1500 produktów offline, wyszukiwanie, ulubione, własne produkty | **PASS** — integralność katalogu, wyszukiwanie, zapis i edycja |
| 3. Dziennik | Wybór dnia, własne typy, gramatura, przeliczniki, edycja i kopiowanie | **PASS** — wpisy, przeliczniki i kopie |
| 4. Przepisy | Składniki, gotowa masa, ułamki porcji, szablony i przepis z posiłku | **PASS** — wiele składników, przeliczanie porcji i masy |
| 5. Kalendarz | Wspólny kalendarz tygodniowy i miesięczny, filtry, spożycie i cel dnia | **PASS** — widoki żywienia i regresja kalendarza treningowego |
| 6. Cele | Daty obowiązywania, g/kg, typy dni, tolerancja, BMR i TDEE | **PASS** — zapis, historia, przypisanie typu i kalkulator |
| 7. Statystyki | Wykresy spożycia i celów, trendy, g/kg, zakresy, rankingi i CSV | **PASS** — średnie, puste dni i pobranie CSV |
| 8. Open Food Facts | Wyszukiwanie, skaner, lokalne zatwierdzenie i ponowne użycie | **PASS** — HTTP, podstawione odpowiedzi w przeglądarce i odmowa dostępu. Fizyczny skan ma status **NOT RUN** |
| 9. Posiłki AI | Prompt, plik lub tekst, dopasowanie, podgląd, import i zatwierdzenie | **PASS** — walidacja, wycofanie błędnej transakcji i import offline |

## Dane, licencje i wydajność

- Katalog zawiera **1500 rzeczywistych pozycji USDA FoodData Central SR Legacy** z kwietnia 2018. Skrypt zachowuje identyfikatory FDC i wartości na 100 g. Sól odpowiada zawartości sodu pomnożonej przez 2,5 po przeliczeniu mg na g. USDA udostępnia dane w domenie publicznej. [USDA FoodData Central](https://fdc.nal.usda.gov/) · [Archiwa USDA](https://fdc.nal.usda.gov/download-datasets/)
- Dane Open Food Facts zachowują osobne źródło i identyfikator. Użytkownik zatwierdza każdy zapisywany produkt. Zbiór USDA jest odrębnym zasobem. Dane OFF są objęte ODbL, a zdjęcia mają przypisanie Open Food Facts i CC BY-SA. [Warunki Open Food Facts](https://world.openfoodfacts.org/terms-of-use) · [Warunki API](https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api)
- Wyszukiwanie po nazwie korzysta z Search-a-licious z priorytetem języka polskiego. Pełny rekord produktu jest pobierany po kodzie z API v2. Limit w aplikacji wynosi jedno nowe wyszukiwanie tekstowe na 6,5 s i jeden nowy kod na sekundę. Wyniki są buforowane w pamięci na 5 min. PWA wysyła nazwę i wersję aplikacji w parametrach oraz nagłówek `X-User-Agent`. Standardowy `User-Agent` pozostaje pod kontrolą przeglądarki. [Dokumentacja API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) · [Search-a-licious](https://openfoodfacts.github.io/search-a-licious/users/ref-openapi/)
- Dołączony plik ZXing Browser 0.1.5 pochodzi z oficjalnego pakietu npm. Teksty licencji znajdują się w `web/zxing-browser-LICENSE.txt` (MIT) i `web/zxing-library-LICENSE.txt` (Apache 2.0 i informacje dołączone przez projekt). [ZXing Browser](https://github.com/zxing-js/browser) · [ZXing Library](https://github.com/zxing-js/library)
- W kalkulatorze użyto uproszczonego wzoru Mifflina–St Jeora. TDEE to wynik pomnożony przez wybrany współczynnik aktywności, który obejmuje treningi. Ręczna korekta jest opcjonalna. [Publikacja źródłowa](https://pubmed.ncbi.nlm.nih.gov/2305711/)
- Katalog zajmuje około 520 kB przed kompresją. Jest ładowany w module żywieniowym i zapisywany przez service workera. Wyszukiwarka indeksuje znormalizowane nazwy i wyświetla 30 wyników na stronę. Dopasowanie AI oblicza indeks raz dla wybranego profilu i pamięta powtarzające się składniki.

Katalog można przebudować z oficjalnego CSV ZIP poleceniem `python scripts/build_food_catalog.py ścieżka/do/archiwum.zip`. Słownik nazw i reguły wyboru znajdują się w skrypcie.

## Format jadłospisu i ograniczenia

Format to `sila-na-trase-nutrition-ai-v1`. Limit wynosi 1 MB, 31 dni i 500 składników łącznie. Limity pojedynczego dnia i posiłku, rodzaje posiłków oraz jednostki określa [JSON Schema](docs/nutrition-ai.schema.json). Aplikacja dodatkowo kontroluje ciągłość numerów dni i limit całkowity, sprawdza jednostki względem wybranych produktów i wyświetla błędy po polsku. [Przykład JSON](docs/POSILKI.md#format-jadłospisu-ai)

- **Wszystkie 1500 produktów** ma polską nazwę wyświetlaną w katalogu i oryginalną nazwę USDA w wyszukiwarce. Dla 1474 produktów punktem wyjścia było lokalne tłumaczenie maszynowe z korektami terminologii. Szczegółowe warianty i nazwy marek mogą wymagać porównania z opisem USDA. Specjalistyczne produkty sportowe można wyszukać online lub zapisać z etykiety.
- Wyniki wyszukiwania tekstowego OFF mogą wymagać pobrania pełnego rekordu po kodzie. Dostęp zależy od publicznych limitów i stanu usługi.
- Kalkulator pobiera masę z aplikacji. Wiek, wzrost i wariant wzoru są podawane w formularzu kalkulatora. Dowolny zakres statystyk ma limit 366 dni.

## Testy i wydanie

| Weryfikacja | Wynik |
|---|---|
| Reguły domenowe aplikacji, w tym 8 scenariuszy żywieniowych | **PASS** — 102 testy Node |
| Edge desktop i emulacja telefonu 390 px, w tym zapis offline, migracja, OFF, AI i zachowanie treningu | **PASS** — `scripts/browser_nutrition.cjs` |
| Kalendarz i realizacja treningów offline w trzech rozmiarach | **PASS** — `scripts/browser_calendar.cjs` |
| Plan dzisiejszego treningu, zapis serii i szkice offline w trzech rozmiarach | **PASS** — `scripts/browser_workout_plan.cjs` |
| Aktualizacja service workera i zachowanie IndexedDB offline | **PASS** — `scripts/browser_release_difference.cjs` |
| Żądania HTTPS po nazwie i kodzie oraz preflight CORS | **PASS** — sprawdzone niezależnie od testu UI |
| Fizyczny aparat, odczyt na Androidzie i iOS, płynność na starszych urządzeniach | **NOT RUN** — wymaga urządzeń |

Polecenia po zainstalowaniu zależności testowych to `npm test`, `npm run test:nutrition`, `npm run test:calendar` i `npm run test:release-difference`. Testy przeglądarkowe uruchomiono z `BROWSER_CHANNEL=msedge`.

**Zmodyfikowane** — `package.json`, `web/app.mjs`, `web/backup.mjs`, `web/calendar-view.mjs`, `web/index.html`, `web/release.json`, `web/release-history.json`, `web/service-worker.js`, `web/storage.mjs`, `web/style.css`.

**Nowe** — ten raport, `docs/POSILKI.md`, `docs/nutrition-ai.schema.json`, `scripts/browser_nutrition.cjs`, `scripts/build_food_catalog.py`, `scripts/food_names_pl.json`, `tests/nutrition.test.mjs`, `web/food-catalog.json`, `web/nutrition-ai.mjs`, `web/nutrition-online.mjs`, `web/nutrition-view.mjs`, `web/nutrition.mjs`, `web/zxing-browser.min.js` i dwa pliki licencyjne ZXing.

Do wdrożenia służy katalog `web` wygenerowany poleceniem `python scripts/build_local_release.py`. Po udostępnieniu pakietu pod tym samym adresem HTTPS uruchom aplikację, wybierz nową wersję w **Ustawieniach** i zaczekaj na gotowość offline. [Test na telefonie i aktualizacja](docs/POSILKI.md#sprawdzenie-na-telefonie-i-aktualizacja)
