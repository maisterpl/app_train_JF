# Posiłki

1. Wybierz profil i otwórz **Posiłki**. Na telefonie główne menu można przewijać w poziomie. W dzienniku ustaw dzień, rozwiń posiłek i wybierz **Dodaj produkt**. Wyszukaj składnik i dodaj go pojedynczo lub wpisz ilości przy kilku wynikach.
2. W **Produktach spożywczych** znajdziesz katalog offline, własne produkty i wyszukiwanie Open Food Facts. Przy produkcie z etykiety wpisz wartości na 100 g lub 100 ml. Przeliczniki porcji i gęstość uzupełnij, jeśli są znane. Kreska oznacza brak wartości.
3. W **Moich przepisach** wybierz **Wybierz z produktów spożywczych** albo wpisz część nazwy składnika. Dotknij produktu na liście wyników, podaj ilość i wybierz **Dodaj składnik**, aby dodać kolejny. Podaj masę po przygotowaniu, jeśli chcesz móc dodawać danie w gramach. Przepis można też utworzyć z posiłku w dzienniku. Zaznaczenie **Szablon posiłku** ułatwia ponowne użycie zestawu.
4. W **Celach żywieniowych** zapisz cel od wybranej daty. W kalendarzu przypisz typ dnia, jeśli ma użyć osobnego celu. **Statystyki** pozwalają zmienić zakres, wybrać wykres i pobrać CSV.
5. W **Posiłkach AI** przygotuj i skopiuj prompt do asystenta. Po otrzymaniu odpowiedzi wczytaj plik albo wklej JSON, sprawdź dopasowania, wybierz dni i zatwierdź import. W dzienniku rozlicz spożycie całego posiłku, pojedynczej pozycji albo jej części. Brakujący składnik można uzupełnić z etykiety.
6. W **Ustawieniach** eksportuj kopię całej aplikacji lub aktywnego profilu. Przywracanie dodaje osobne profile z dopiskiem „(import)”.

## Sprawdzenie na telefonie i aktualizacja

Otwórz aplikację pod jej dotychczasowym adresem HTTPS. W **Ustawieniach** wybierz **Sprawdź aktualizację**, a następnie **Zastosuj nową wersję**, jeśli jest dostępna. Po komunikacie **Gotowa offline** uruchom tryb samolotowy i sprawdź zapis produktu, przepisu i wpisu po ponownym otwarciu PWA.

W **Produkty spożywcze → Open Food Facts i skaner** sprawdź zezwolenie i odmowę dostępu do aparatu, kod lokalnie zapisanego produktu offline i kod nowego produktu online. Sprawdź zatrzymanie aparatu po odczycie, po użyciu przycisku **Zatrzymaj aparat** i po opuszczeniu zakładki. Kod można także wpisać ręcznie.

## Format jadłospisu AI

Format to `sila-na-trase-nutrition-ai-v1`. Zobacz [JSON Schema](nutrition-ai.schema.json). Limit pliku to 1 MB. Numeracja dni zaczyna się od 1, musi być unikalna i nie może mieć luk. Każdy dzień importuje się pod datą rozpoczęcia powiększoną o jego numer minus jeden. Łącznie można wczytać do 500 składników, maksymalnie 31 dni, 12 posiłków dziennie i 30 składników w jednym posiłku.

Składniki podaje się w ilościach na całe danie. `servings` oznacza liczbę porcji całego dania, a `prepared_weight_g` jego masę po ugotowaniu. Wartości odżywcze są liczone z wybranych produktów. `targets` i `day_type` opisują zalecenia jadłospisu i są widoczne w podglądzie. Cele i typy dni przypisane w profilu ustawia się osobno.

Przykład pojedynczego dnia do sprawdzenia importu

```json
{
  "format": "sila-na-trase-nutrition-ai-v1",
  "name": "Przykładowe śniadanie",
  "days": 1,
  "daily_plans": [
    {
      "day": 1,
      "day_type": "strength",
      "meals": [
        {
          "name": "Owsianka",
          "meal_type": "breakfast",
          "servings": 1,
          "ingredients": [
            {"name": "Płatki owsiane, suche", "amount": 80, "unit": "g"},
            {"name": "Banan", "amount": 120, "unit": "g"}
          ],
          "instructions": "Przygotuj płatki według instrukcji z opakowania i dodaj pokrojonego banana."
        }
      ]
    }
  ]
}
```
