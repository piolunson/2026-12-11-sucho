# Sucho

Czy pranie wyschnie na balkonie? Aplikacja sprawdza prognozę na najbliższe trzy doby i szacuje suche okno oraz czas schnięcia.

## Jak działa

1. Wpisz miejscowość albo użyj swojej lokalizacji.
2. Wybierz rodzaj prania: syntetyk, bawełna, delikatne, ręczniki, jeansy albo wełna.
3. Zobacz, czy wywiesić od razu, czy poczekać. Pasek godzin pokazuje deszcz, mróz, wolne i dobre warunki.

Szacunek uwzględnia temperaturę, wilgotność, wiatr, zachmurzenie, dzień i noc oraz opady. To orientacja: przy nagłym deszczu zdejmij pranie wcześniej. Mróz oznacza, że lepiej suszyć w domu.

Wybrana miejscowość i lista zapisanych miejsc zostają w `localStorage` tej przeglądarki. Bez konta i bez klucza API.

## Wersja live

[https://piolunson.github.io/2026-12-11-sucho/](https://piolunson.github.io/2026-12-11-sucho/)

## API

- [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) — wyszukiwanie miejscowości, bez klucza i bez rejestracji.
- [Open-Meteo Forecast](https://open-meteo.com/en/docs) — godzinowa prognoza, bez klucza i bez rejestracji.

Oba API zwracają nagłówek `Access-Control-Allow-Origin: *` i działają bezpośrednio z przeglądarki. Przy błędzie sieci aplikacja pokazuje komunikat, a jeśli jest zapisana prognoza — ostatni wynik.

## Licencja

MIT. Treść w pliku [LICENSE](LICENSE).
