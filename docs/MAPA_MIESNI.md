# Mapa zaangażowania mięśni — algorytm v1

Mapa to umowny model punktów treningowych oparty na zapisanych seriach. Nie jest modelem fizjologicznej aktywacji, pomiarem EMG, oceną regeneracji ani diagnozą ryzyka kontuzji. Domyślne przypisania nie są danymi Joe Friela ani naukowo zmierzonymi współczynnikami.

## Dane i grafika

19 grup: klatka, przednie/boczne/tylne naramienne, bicepsy, tricepsy, przedramiona, czworoboczne, najszersze, górne plecy, prostowniki, proste/skośne brzucha, pośladkowe, czworogłowe, tylna grupa uda, przywodziciele, odwodziciele i łydki.

`web/muscle-view.mjs` zawiera oryginalną schematyczną grafikę SVG przodu i tyłu sylwetki, narysowaną na potrzeby projektu. Nie wykorzystuje zewnętrznych grafik, bibliotek, API ani materiałów wymagających zakupu licencji. Każda grupa ma oddzielny obszar SVG; obszary mają nazwy dostępności i reagują na kliknięcie, Enter i spację. Pełna lista przycisków stanowi alternatywę dla małych obszarów sylwetki na telefonie. Grafika jest schematem, nie atlasem szczegółowej anatomii.

Ćwiczenie może mieć `muscles: [{group, role, weight}]` oraz `muscle_options: {unilateral, count}`. Role to primary/secondary/stabilizer. Brak `weight` oznacza wagę z konfiguracji: 1 / 0,5 / 0,25. Własna waga 0–2 ma pierwszeństwo. W obrębie ćwiczenia jedna grupa może wystąpić raz. Ustawienia zmieniasz w **Ćwiczenia → wybrane ćwiczenie → Edytuj przypisania mięśni i konwencję stron**. Przypisania biblioteki są wspólne dla lokalnych profili.

Wszystkie 15 obecnych definicji biblioteki otrzymuje początkowe przypisania. Przykład przysiadu: czworogłowe i pośladkowe główne; przywodziciele i prostowniki pomocnicze; brzuch prosty i skośny stabilizujące. Są to edytowalne przybliżenia dla ogólnej nazwy ćwiczenia, zależne od techniki i wariantu. Własne i nowe ćwiczenia AI bez przypisań nie są zgadywane na podstawie nazwy — interfejs pokazuje niepełną mapę, dopóki użytkownik ich nie uzupełni. Importowane starsze definicje z innymi identyfikatorami także mogą wymagać przypisania.

## Wzór punktowy

Identyfikator algorytmu: `muscle-points-v1`.

Liczymy wyłącznie serie z dodatnią rzeczywistą liczbą powtórzeń lub sekund. Planowana liczba serii nie tworzy punktów. Oznaczenie „pominięte” nie kasuje wykonanych wcześniej serii. Ciężar 0 kg jest poprawny dla ćwiczenia bez dodatkowego obciążenia i nie zeruje jego punktów.

Dla każdej wykonanej serii:

`punkty_serii = objętość_względna × intensywność × tempo × wysiłek × strony`

- Powtórzenia: `objętość_względna = clamp(powtórzenia / 8, 0.5, 1.5)`.
- Ćwiczenie czasowe/izometryczne: `objętość_względna = clamp(sekundy / 30, 0.25, 2)`.
- Jeśli dostępny jest dodatni 1RM tego ćwiczenia i dodatni zapisany ciężar: `intensywność = clamp((ciężar / 1RM) / 0.7, 0.5, 1.5)`. Pozostałe przypadki mają współczynnik 1. Brak 1RM jest opisany przy mapie. Nie porównujemy bezpośrednio kilogramów pomiędzy różnymi ćwiczeniami. Nie odtwarzamy z samego zera kilogramów całkowitego ciężaru ciała.
- Dla powtórzeń, jeśli tempo ma format `3-1-1-0`, `3-1-1` albo `3010`, sumujemy cyfry faz: `tempo = clamp(czas_powtórzenia / 3, 0.75, 1.5)`. Nierozpoznane lub puste tempo oraz ćwiczenia czasowe: współczynnik 1. Dynamiczne ruchy oznaczone literą X nie dostają zgadywanego czasu.
- Jeśli seria ma liczbowy RPE 1–10: `wysiłek = clamp(RPE / 8, 0.5, 1.25)`. W przeciwnym razie liczbowy RIR 0–10: `clamp((10 - RIR) / 8, 0.5, 1.25)`. Bez tych danych: 1. Obecny formularz aplikacji nie zbiera RPE/RIR; algorytm nie dopisuje ich użytkownikowi i korzysta z 1. Opcjonalne pola są przygotowaniem późniejszego rozszerzenia.
- `strony = 2` wyłącznie gdy użytkownik jawnie oznaczy ćwiczenie jednostronne i zapis „dla jednej strony, wykonane obie”. Dla sumy obu stron, pojedynczej wykonanej strony i braku informacji: 1. Liczba wyświetlanych serii pozostaje rzeczywistą liczbą rekordów; podwajane są punkty, nie rekordy.

`clamp(x, a, b)` ogranicza wartość do przedziału a–b. Ograniczenia są stałą częścią wersji v1. Wagi ról, referencyjne 8 powtórzeń / 30 sekund / 3 sekundy tempa / 0,7 intensywności i progi poziomów są edytowalne w **Ustawienia → Mapa mięśni — współczynniki i progi**. Ich pełna konfiguracja jest zachowywana w raporcie.

Dla danej grupy mnożymy sumę punktów ćwiczenia przez jej własną wagę albo wagę roli i sumujemy po ćwiczeniach. Zaokrąglamy dopiero końcowy wynik grupy do 0,001 pkt. Raport przechowuje także wkłady ćwiczeń, ich nazwy i indeksy w sesji oraz liczbę serii głównych, pomocniczych i stabilizujących. Obie strony na sylwetce przedstawiają grupę łącznie — model nie estymuje asymetrii.

Przykład: 1 seria × 8 powtórzeń przy 70 kg i 1RM 100 kg, bez określonego tempa/RPE, daje 1 punkt dla mięśnia głównego, 0,5 dla pomocniczego i 0,25 dla stabilizującego. 30 sekund deski z 0 kg dodatkowego obciążenia i bez 1RM daje 1 punkt × wagę grupy. 10 kg i 100 kg bez znajomości 1RM nie służą do porównywania zaangażowania dwóch różnych ćwiczeń.

## Kolory i szczegóły

Stałe progi domyślne: 0 pkt — szary; powyżej 0 i poniżej 4 — żółty; od 4 do poniżej 8 — pomarańczowy; od 8 — czerwony. Nie normalizujemy do maksimum treningu: lekka sesja może mieć same żółte obszary. Kalibracja dotyczy przyszłych obliczeń.

Kliknięcie sylwetki/przycisku grupy pokazuje jej nazwę, poziom, wynik, wkłady ćwiczeń i liczbę serii według ról. Brak przypisań dla wykonanych ćwiczeń jest wypisany jako niepełna mapa; pozostałe ćwiczenia dalej są przeliczane. Niepełne informacje o intensywności są opisane w rozwijanych założeniach.

## Migawki, wersjonowanie i zgodność

Przy rozpoczęciu nowej sesji przypisania i konwencja stron są kopiowane wraz z innymi parametrami ćwiczenia. Zmiana biblioteki podczas trwającej sesji nie zmieni tych migawek. Przy `finish` w tej samej transakcji co zakończenie sesji zapisujemy `muscle_result`: wersję algorytmu, pełną konfigurację, punkty, wkłady, braki i czas obliczenia. Późniejsze zmiany ustawień, biblioteki lub algorytmu nie przeliczają utrwalonej mapy. Nowa implementacja algorytmu powinna dostać nowy identyfikator i zachować obsługę czytania wyników v1.

Starsze zakończone sesje pozostają bez `muscle_result`. Można wybrać **Oblicz mapę historycznego treningu**, potwierdzić i utrwalić aktualne przypisania dla brakujących migawek oraz wynik z flagą `historical: true` i czasem obliczenia. Interfejs jawnie oznacza późniejsze obliczenie. To nie jest rekonstrukcja rzeczywistej historycznej aktywacji. Starsze sesje rozpoczęte przed aktualizacją z brakującymi przypisaniami mogą zakończyć się niepełną mapą — nie podmieniamy ich migawek po cichu.

Migracja `migrateMuscles` jest addytywna i idempotentna: uzupełnia tylko brakujące przypisania znanych identyfikatorów biblioteki. Nie nadpisuje pustych, świadomie wybranych list, nie zmienia sesji i nie usuwa wyników. Brak zmian wersji magazynu IndexedDB i brak migracji SQLite/Django. Mechanizm działa zarówno przy tworzeniu nowego stanu, jak i otwieraniu istniejącej bazy.

Import/eksport JSON zachowuje przypisania, konwencje, migawki i utrwalone raporty. Wkłady raportu odnoszą się do indeksów ćwiczeń i zachowanych nazw, więc przemapowanie UUID przy imporcie nie zmienia punktów. Różne przypisania tej samej nazwy są traktowane jako różne definicje ćwiczenia. Starsze kopie bez tych pól i import Django schema 2 nadal są obsługiwane. Importowane ustawienia kalibracji są przyjmowane tylko wtedy, gdy lokalnie nie ma własnej konfiguracji; każdy historyczny raport i tak zachowuje swoją.

Format `muscle_result.groups` i `contributions` umożliwia późniejsze agregacje tygodnia, miesiąca i fazy. Agregacja będzie musiała jawnie rozróżniać wersje oraz kalibracje; ten etap nie sumuje automatycznie nieporównywalnych raportów.

## Testy i ograniczenia

Testy Node obejmują 19 grup, wszystkie domyślne ćwiczenia, serie rzeczywiste zamiast planowanych, ciężary i względne 1RM, masę ciała z 0 kg, izometrię/czas, jednostronność, tempo i opcjonalne RPE/RIR, wagi i własne nadpisania, stałe progi, brak przypisań/1RM, zamrożenie historii, kopie JSON i stare formaty oraz odrzucanie niepoprawnych danych.

`npm run test:muscles` uruchamia własny serwer i testy Playwright w 1440×1000, 390×844 i 844×390: edycja przypisań/kalibracji, nazwa ćwiczenia pod numerem serii w identycznej czcionce, zakończenie treningu ciężarowego i czasowego, dwie sylwetki/19 grup, szczegóły i obsługa klawiaturą, przeładowanie offline, brak przeliczenia po zmianach biblioteki, świadoma mapa historyczna i import JSON. To nie zastępuje testu na fizycznym Androidzie ani walidacji fizjologicznej — współczynniki są celowo umowne.
