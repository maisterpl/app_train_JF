# Siła na trasę — lokalna PWA dla kolarza

Okno aktualizacji pokazuje zbiorcze zmiany od wersji zainstalowanej na danym urządzeniu do nowego wydania, również po pominięciu kilku aktualizacji. Ten sam opis jest dostępny przed instalacją i po jej zastosowaniu. Jeżeli starszego pakietu nie można dokładnie rozpoznać, aplikacja zaznacza to i pokazuje pełną listę znanych zmian. W Ustawieniach wybierz **Sprawdź aktualizację**, a następnie **Zastosuj nową wersję**. Dane IndexedDB pozostają zachowane; przed aktualizacją zapisz serie.

## Zaangażowanie mięśni

Podsumowanie zakończonej sesji zawiera mapę SVG przód/tył z 19 grupami mięśniowymi, stałą skalą kolorów i szczegółami ćwiczeń po kliknięciu. Są to umowne punkty z rzeczywiście wykonanych serii, a nie pomiar fizjologiczny ani ocena regeneracji. Przypisania i konwencję ćwiczeń jednostronnych edytujesz w szczegółach ćwiczenia, wagi i progi w Ustawieniach. Wynik, konfiguracja i wersja algorytmu są utrwalane przy zakończeniu treningu. Starsze sesje wymagają świadomego obliczenia mapy. Wszystko działa offline i jest objęte kopiami JSON. Algorytm i zasady migracji: [MAPA_MIESNI.md](docs/MAPA_MIESNI.md). Test: `npm run test:muscles`.

## Kalendarz treningowy

Podczas aktywnej sesji sekcja **Plan dzisiejszego treningu** jest domyślnie zwinięta. Pokazuje kolejność, parametry i postęp ćwiczeń; kliknięcie nazwy przełącza ćwiczenie. Niezapisane wartości formularza są szkicami oddzielnymi dla sesji, ćwiczenia i edytowanej serii, zachowywanymi po odświeżeniu tej samej karty. Nie trafiają do wyników ani kopii JSON do czasu kliknięcia **Zapisz serię**. Zamknięcie karty może usunąć szkice. Test: `npm run test:workout-plan`.

Zmiana ćwiczenia przez **Następne**, **Poprzednie** lub listę planu przewija do jego nazwy, poniżej przyklejonego paska nawigacji. Przy ograniczonym ruchu systemowym przewijanie jest natychmiastowe. Zapis zwykłej serii nie uruchamia przewijania. Test: `npm run test:workout-scroll`.

Zakładka **Kalendarz** oferuje widoki miesiąca i tygodnia, terminy z godziną i notatką, przenoszenie, kopiowanie, anulowanie oraz rozpoczynanie sesji. Możesz rozplanować 1–52 tygodni przez przypisanie planów do dni tygodnia i zatwierdzenie podglądu. Gotowe zestawy biblioteki najpierw zapisz jako plan w zakładce Plany. Zakończenie sesji aktualizuje pełne lub częściowe wykonanie. Sesje bez wpisu są oznaczone jako dodatkowe. Kalendarz działa lokalnie i offline, jest objęty kopiami JSON, nie wysyła przypomnień. Zasady statystyk, analiza architektury i plan kolejnych etapów: [ROZBUDOWA.md](docs/ROZBUDOWA.md). Test przeglądarkowy: `npm run test:calendar` (uruchamia własny serwer; opcjonalnie `BROWSER_CHANNEL=msedge` albo `chrome`).

Aktualna aplikacja jest w **`web/`**. To samodzielne HTML, CSS i JavaScript, z całą bazą treningową w **IndexedDB na urządzeniu użytkownika**. Nie potrzebuje Django, kont, SMTP, Google OAuth ani serwera bazy danych. Hosting udostępnia tylko publiczne pliki aplikacji i katalog ćwiczeń.

Nie ma automatycznej synchronizacji telefonu z komputerem ani dostępu administratora do cudzych danych. Do przenoszenia służy **eksport/import JSON**. Profile oddzielają osoby lokalnie; nie są uwierzytelnianiem. Osoba z dostępem do tej samej przeglądarki może je przełączać.

## Uruchomienie — Windows PowerShell

Zainstaluj Python 3.13, otwórz terminal w katalogu projektu:

```powershell
py -3.13 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Otwórz **http://localhost:8080/**. Nie otwieraj pliku przez `file://`. Nowa wersja nie wymaga venv, zależności Pythona, migracji ani administratora. Wygenerowane pliki są już w repozytorium.

Dodaj profil, pomiar masy ciała i swoje wartości 1RM. W **Plany** wybierz AA, SM, WM, WS lub US, zaznacz ćwiczenia, dobierz warianty i zapisz plan. Możesz też użyć **Wypróbuj dane DEMO**: powstanie osobny profil z przykładowymi liczbami, które nie są zaleceniami Friela.

## Dostępne funkcje

- Profile, ich edycja, masa ciała z datą, historia ręcznych i świadomie zatwierdzonych szacowanych 1RM.
- Pięć faz z materiałów użytkownika, gotowe pozycje i warianty; parametry pomocnicze AA, oddzielne cele SM i ciężary poszczególnych serii US. Brakujące dane są oznaczone.
- Wybór ćwiczeń do planu, kolejność góra/dół, usuwanie pozycji, edycja parametrów, przywrócenie zaleceń fazy, ponowne użycie planu.
- Własne plany niezależne od faz: dowolne ćwiczenia z bazy, własne serie, powtórzenia/czas, odpoczynek, procent 1RM albo masy ciała, stały ciężar lub brak dodatkowego obciążenia, tempo i uwagi.
- Dodawanie własnych ćwiczeń do lokalnej bazy, z kategorią, opisem techniki, sposobem rejestrowania i konwencją obciążenia. Istniejące plany nie są automatycznie uzupełniane ani modyfikowane.
- Obciążenie z procentu 1RM albo masy ciała, zakresy, zaokrąglanie i ręczne zmiany. Obliczenia procentowe używają arytmetyki całkowitej, bez błędów ułamków zmiennoprzecinkowych.
- Jedno ćwiczenie na ekranie, ciężar ±1/5/10 kg, powtórzenia/czas, zapis/edycja/usuwanie serii, notatki, odpoczynek, nawigacja, pomijanie, wznowienie i zakończenie.
- Pola ciężaru i powtórzeń podpowiadają ostatnie zapisane wartości bieżącego ćwiczenia, a na początku kolejnego treningu — ostatni wynik tego ćwiczenia dla aktywnego profilu. Bez historii używają zaleceń planu. Ręczny wpis i edycja zapisanej serii mają pierwszeństwo; US zachowuje obciążenia zalecane dla poszczególnych serii.
- Kopia parametrów, pomiarów i zaleceń w sesji. Późniejsze zmiany nie przeliczają historii. Zakończone sesje są zablokowane do edycji.
- Historia ćwiczeń i prawdziwy wykres maksymalnego ciężaru z kontekstem powtórzeń; dla ćwiczeń na czas — sekundy. Punkt otwiera sesję, pod wykresem jest tabela.
- Cała aplikacja offline po pierwszym przygotowaniu, także tworzenie planów i profili. Komunikat zapisu pojawia się po zatwierdzeniu transakcji IndexedDB. Zapisy z dwóch kart są szeregowane.
- Eksport wszystkich danych lub aktywnego profilu do JSON, import z podglądem i walidacją, wyniki do CSV (Excel, separator `;`).

## Własne plany, ćwiczenia i usuwanie planu

1. W **Plany → Twoje plany → Utwórz własny plan** wpisz nazwę. Własny plan nie wymaga wyboru fazy Friela.
2. Wybierz ćwiczenie z bazy. Podaj proponowaną liczbę serii, powtórzenia (albo sekundy dla ćwiczenia na czas), odpoczynek i podstawę obciążenia. Można podać zakresy, tempo i uwagi. Przy procentach podaj wartość procentową; aplikacja korzysta z pomiaru 1RM lub masy danego profilu. „Bez dodatkowego obciążenia” służy np. do deski bez ciężaru.
3. Zapisz pozycję i dodaj kolejne. Przyciski góra/dół, edycja i usuwanie pozycji działają również we własnym planie. Zapisane sesje zachowują parametry z chwili rozpoczęcia.
4. W **Ćwiczenia → Dodaj własne ćwiczenie** dodaj nazwę, kategorię, opis, sposób zapisu obciążenia i tryb powtórzenia/czas. Możesz też dodać ćwiczenie podczas przygotowywania własnego planu; po zapisie wrócisz do formularza z wybranym nowym ćwiczeniem.

Biblioteka ćwiczeń jest wspólna dla profili na tym urządzeniu; plany, 1RM i wyniki pozostają przypisane do osoby. Dodawanie ćwiczeń i własnych planów nie zmienia gotowych faz ani istniejących planów. Dane działają offline i są objęte eksportem/importem JSON. Starsze kopie i istniejąca baza nadal są obsługiwane bez resetowania danych.

W **Plany → Twoje plany** przy każdym planie znajduje się **Usuń**. Operacja wymaga potwierdzenia. Usuwa plan wielokrotnego użytku, zachowując zakończone treningi, wykresy oraz możliwość wznowienia sesji w toku. Gotowe zestawy faz w katalogu pozostają dostępne.

## Edycja ćwiczeń i filmy YouTube

Otwórz **Ćwiczenia → wybrane ćwiczenie → Edytuj ćwiczenie**. Możesz edytować nazwę, kategorię, opis techniki i opcjonalny link YouTube, także dla ćwiczeń standardowych z programu Friela. Nazwa i opis w bazie są wspólne dla profili na tym urządzeniu. Parametry pozycji planów i kopie zapisanych sesji nie są przepisywane.

Przy tworzeniu nowego ćwiczenia również dostępne jest pole filmu. Obsługiwane są linki HTTPS do konkretnego filmu: `youtube.com/watch`, `youtu.be`, Shorts i transmisje live. Aplikacja sprawdza format i domenę, nie ocenia treści ani techniki pokazanej w filmie. Przycisk **Film instruktażowy · YouTube** pojawia się w szczegółach ćwiczenia, planie i podczas treningu. Otwiera film w nowej karcie. Nie ma automatycznego osadzania, pobierania ani przechowywania filmów offline; oglądanie wymaga internetu. Link jest własnym uzupełnieniem użytkownika, nie materiałem przypisanym Joe Frielowi. Pole można wyczyścić, aby usunąć link z bieżącej definicji ćwiczenia.

Tryb powtórzenia/czas i sposób zapisu ciężaru można zmienić we własnym, jeszcze nieużytym ćwiczeniu. Są zablokowane dla ćwiczeń standardowych oraz użytych w planach, pomiarach 1RM lub sesjach, aby nie zmienić znaczenia wyników. Do innego sposobu rejestrowania dodaj osobne ćwiczenie.

**Usuń ćwiczenie** jest dostępne wyłącznie dla ćwiczeń dodanych przez użytkownika. Wymaga potwierdzenia i usuwa pozycję z aktywnej listy oraz wyboru do nowych planów. Zachowuje dane potrzebne istniejącym planom, 1RM, rozpoczętym sesjom, historii i wykresom. Dotychczasowy plan może nadal zawierać i używać tego ćwiczenia. Ćwiczeń standardowych nie można usunąć. Eksport/import JSON obejmuje edycje, linki i stan usuniętych własnych ćwiczeń.

## Kopie zapasowe i przenoszenie

1. **Ustawienia → Eksportuj wszystko · JSON** lub eksport aktywnego profilu.
2. Sprawdź pobrany plik i zachowaj go poza przeglądarką, np. w prywatnym folderze kopii. Plik zawiera czytelne, nieszyfrowane dane treningowe.
3. Na drugim urządzeniu otwórz aplikację i wybierz **Ustawienia → Importuj kopię zapasową**.
4. Sprawdź podgląd, następnie **Importuj jako nowe profile**.

Import dodaje profile z dopiskiem „(import)”, zachowując istniejące dane. Nie scala dwóch równolegle edytowanych historii. Dokładnie ten sam plik można zaimportować tylko raz do danej bazy. Identyczne publiczne definicje są współdzielone; odmienne konwencje ćwiczeń pozostają osobne. CSV służy do analizy, nie do odtwarzania bazy. Maksymalny plik importu: 20 MB. Wadliwy format, nieznane wersje i niepoprawne powiązania są odrzucane przed zapisem.

**Baza jest przypisana do protokołu, domeny, portu i przeglądarki.** `localhost`, `127.0.0.1`, inny port i nowa domena mają oddzielne dane. Wyczyszczenie danych witryny, tryb prywatny lub utrata telefonu mogą usunąć historię. Przycisk trwałego przechowywania prosi przeglądarkę o ochronę przed automatycznym usuwaniem; decyzja należy do przeglądarki. Instalacja PWA nie zastępuje eksportu.

## Telefon, domena i hosting

Opublikuj **wyłącznie zawartość `web/`** na hostingu statycznym z HTTPS, np. GitHub Pages, Cloudflare Pages lub Render Static Site. Własna domena jest opcjonalna; hosting może udostępnić swój adres. Dostępność bezpłatnego planu zależy od aktualnych warunków dostawcy. Nie dodawaj prywatnych baz i eksportów do repozytorium ani hostingu.

Na telefonie otwórz HTTPS online i zaczekaj na **„Gotowa offline”**. Potem dodaj aplikację do ekranu głównego (Android: instalacja z menu przeglądarki, iOS Safari: Udostępnij → Do ekranu początkowego). Wyłącz sieć, otwórz ją ponownie i zapisz serię. Komputer nie musi być włączony przy korzystaniu z hostingu statycznego.

Samo otwarcie `http.server` w Wi-Fi nie zapewnia pełnej PWA: poza `localhost` service worker wymaga **HTTPS**. Kod aplikacji nie wysyła treningów na serwer. Hosting może prowadzić zwykłe logi dostępu do plików, np. adres IP.

Aktualizację sprawdza się i stosuje w Ustawieniach. Nie usuwa ona IndexedDB. Zmiana domeny wymaga wcześniejszego eksportu pod starym adresem i importu pod nowym. Szczegóły: [wdrożenie](docs/WDROZENIE.md). W ramach tej zmiany niczego nie opublikowano i nie kupiono.

## Przejście z Django

Stary kod, migracje i lokalna baza pozostają zachowane jako źródło migracji; nie są potrzebne nowej PWA. Nie usuwaj starej bazy przed sprawdzeniem kopii i importu.

Pobierz JSON aktywnego profilu z Ustawień starej wersji albo wyeksportuj wszystkie profile w istniejącym venv:

```powershell
.\.venv\Scripts\python.exe manage.py export_local_backup --output "$env:USERPROFILE\Desktop\sila-backup.json"
# Opcjonalnie tylko jeden profil:
.\.venv\Scripts\python.exe manage.py export_local_backup --profile 1 --output "$env:USERPROFILE\Desktop\profil-backup.json"
```

Polecenie nie zmienia bazy. Odmawia nadpisania pliku i zapisu do publicznego `web/`. Stara baza musi mieć dotychczasowy schemat migracji. Zaimportuj plik w Ustawieniach nowej aplikacji. Obsługiwany jest pełny eksport Django **schema 2**, także aktywne sesje i kopie historycznych parametrów. Konta, maile i uprawnienia nie są przenoszone.

Najpierw zsynchronizuj oczekujące zmiany starej przeglądarkowej wersji Django z jej serwerem. Lokalna kolejka starej wersji nie jest objęta eksportem SQLite. Nie czyść starych danych przed synchronizacją. Archiwalna instrukcja: [README Django](README_DJANGO.md).

## Testy — PowerShell

Node.js jest potrzebny tylko do testów (22 LTS lub nowszy):

```powershell
npm ci
npm test
npx playwright install chromium
```

W dwóch terminalach:

```powershell
# Terminal 1:
py -3.13 -m http.server 8080 --bind 127.0.0.1 --directory web
# Terminal 2:
npm run test:browser
# Osobny test aktualizacji PWA i pracy w podkatalogu:
npm run test:pwa-update
# Test własnych planów, ćwiczeń i usuwania z zachowaniem historii:
npm run test:custom
```

Można podać własne Chromium: `$env:CHROMIUM_PATH = "C:\sciezka\do\chrome.exe"`. Na Linux: `CHROMIUM_PATH=/usr/bin/chromium npm run test:browser`. Wyniki i ograniczenia: [weryfikacja](docs/WERYFIKACJA_LOKALNA.md). Testy starego Django są oddzielne: `python manage.py test`.

## Katalog i wydanie

Katalog jest generowany z istniejącej transkrypcji `training/friel_data.py`, bez odczytu prywatnej bazy. Po zmianach danych lub kodu:

```powershell
py -3.13 scripts/build_local_catalog.py
py -3.13 scripts/build_local_release.py
npm test
```

Drugi skrypt tworzy ikony PNG i wersję cache zależną od zawartości plików. Opublikuj gotowy folder `web/`. Nie zmieniaj schematu danych bez przygotowania migracji/importera; aplikacja nie resetuje automatycznie nieobsługiwanej bazy.

[Źródła i brakujące materiały Friela](docs/FRIEL_DANE.md): pełna tabela 13.3 z przypisami, przypis AA ze strony 236, mnożniki SM dla stepu i wypychania nogami, ewentualne źródłowe obciążenie środkowej serii US, opisy techniki/konwencje ciężaru oraz dokładne wydanie książki. Nie wymyślono brakujących zaleceń.


## Zdjęcia, czas treningu i instalacja

W Treningach przycisk **Usuń trening** wymaga potwierdzenia i usuwa sesję wraz z seriami z historii i wykresów; plan pozostaje zachowany. Dotyczy także sesji w toku.

Podczas treningu licznik pokazuje cały czas od rozpoczęcia, razem z przerwami. Odświeżenie lub zamknięcie aplikacji nie zeruje czasu. Zakończenie treningu zatrzymuje pomiar.

Przy tworzeniu i edycji ćwiczenia można dodać zdjęcie JPEG, PNG lub WebP (plik do 20 MB). Aplikacja zmniejsza zdjęcie, zapisuje je lokalnie i obejmuje eksportem/importem JSON. Podczas treningu rozwiń **Zdjęcie ćwiczenia**. Pokazywane jest aktualne zdjęcie z bazy ćwiczeń, także w rozpoczętej wcześniej sesji. Limit całej kopii JSON nadal wynosi 20 MB.

Za Ustawieniami znajduje się **Zainstaluj aplikację** z instrukcjami dla Androida i iPhone'a oraz przygotowania pracy offline. Instalacja nie zastępuje eksportu danych.

## Informacje o aktualizacjach

Po otwarciu aplikacji okno pokazuje zmiany bieżącej wersji. Zamknięcie bez zaznaczenia pola powoduje ponowne wyświetlenie przy następnym otwarciu lub odświeżeniu. Pole **Nie pokazuj ponownie dla tej wersji** zapamiętuje wybór w tej przeglądarce. Nowa wersja ma osobne powiadomienie. Gdy service worker pobierze aktualizację, okno pokaże jej zmiany i przycisk przejścia do Ustawień. Aktualizacja wymaga świadomego zastosowania po zapisaniu serii.

Przy kolejnym wydaniu zaktualizuj wersję i listę zmian w web/release.json, a następnie uruchom skrypt scripts/build_local_release.py. Starsza wersja aplikacji bez obsługi tych powiadomień pokaże okno dopiero po zastosowaniu pierwszej aktualizacji z tą funkcją.


## Eksport do Intervals.icu

1. Wybierz profil, otwórz **Ustawienia → Intervals.icu** i podaj osobisty klucz API z ustawień Intervals.icu (Developer Settings). Formularz zawiera link do https://intervals.icu/settings; sekcja Developer Settings jest na dole strony. To nie jest hasło do konta. Po połączeniu sprawdź nazwę i identyfikator konta. Dla aplikacji udostępnianej wielu użytkownikom docelową metodą jest zarejestrowany OAuth; obecna integracja używa klucza do osobistego użytku.
2. Opcja **Zapamiętaj klucz na tym urządzeniu** zapisuje go w lokalnej pamięci przeglądarki osobno dla profilu i przywraca po ponownym otwarciu aplikacji. Bez zaznaczenia połączenie działa tylko do odświeżenia lub zamknięcia karty. Zapisany klucz jest dostępny dla osoby mającej dostęp do tej przeglądarki; używaj tej opcji na własnym urządzeniu. **Rozłącz i usuń klucz** usuwa zapis, a wyczyszczenie danych witryny również go kasuje. Klucz nie trafia do danych treningowych, JSON, GitHuba ani na nasz hosting; żądania wysyłane są bezpośrednio do Intervals.icu przez HTTPS.
3. Otwórz zakończony trening i wybierz **Wyślij do Intervals.icu**. Dostępne są **notatka w kalendarzu**, **nowy wykonany trening siłowy** oraz **komentarz do istniejącej aktywności z tego dnia**. Każdy wariant ma podgląd i potwierdzenie konta docelowego. Trening siłowy zawiera datę, czas i opis zapisanych serii; aplikacja nie wymyśla tętna, kalorii ani obciążenia treningowego.
4. Jeśli zapisujesz trening zegarkiem Garmin, wybierz istniejącą aktywność po synchronizacji, aby nie powielać treningu i statystyk. Możliwość odczytu aktywności Garmin/Strava zależy od ograniczeń ich API. Dopisanie tworzy komentarz i zachowuje oryginalny opis oraz pomiary.
5. Eksport wymaga internetu i ręcznego wysłania. Po sukcesie lokalna aplikacja blokuje ponowny eksport tej sesji na to samo konto. To powiązanie nie jest przenoszone w kopiach JSON. Przed zapisem API jest sprawdzane pod kątem wcześniejszego wpisu. Po utracie potwierdzenia aplikacja blokuje kolejną próbę do świadomego sprawdzenia konta i odblokowania wyboru. Nie ma gwarancji wykrycia wpisów pochodzących z innego urządzenia/importu, dlatego sprawdź kalendarz przed ponownym eksportem.
6. Usunięcie lokalnego treningu lub rozłączenie konta nie usuwa opublikowanych wpisów z Intervals.icu.

Walidacja: `npm test` obejmuje logikę eksportu. `npm run test:intervals` wymaga lokalnego serwera, Playwright i przeglądarki; używa symulowanego API i nie zapisuje niczego na prawdziwym koncie. Kontrakt API sprawdzono w https://intervals.icu/api/v1/docs.
