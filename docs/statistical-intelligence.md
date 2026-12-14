# Statistical Intelligence v0.3.1

## Kwalifikacja i czas

Katalog w `server/statistics/policy.mjs` definiuje kwalifikowane do sprawdzenia kombinacje celu, źródła, predykatu, jednostki, waluty i częstotliwości. Nie łączy serii z różnych źródeł. Identyfikator jest skrótem tych wymiarów. Serie spoza katalogu pozostają poza obliczeniami.

Zapytanie wykorzystuje indeks kg_series, ogranicza historię do 730 dni i wybiera wersję spośród odczytów, których okres zakończył się przed odcięciem. Pozyskanie, dostępność, indeksacja i znana publikacja również muszą mieścić się przed odcięciem. Przy braku czasu dostępności granicą jest indeksacja. Bieżące pole current nie jest filtrem. Porządek wersji wynika z pozyskania, indeksacji i stabilnego tie-breakera SQLite.

READY oznacza, że w próbce spełniono przyjęte wymagania. LIMITED sygnalizuje np. dopuszczalne luki, opóźnienie danych lub problem z oceną sezonowości. Krótsza seria otrzymuje INSUFFICIENT_HISTORY. Zbyt duże luki, niezgodne okresy lub błędne wartości dają DATA_QUALITY_ISSUE. Nieregularne zdarzenia mają status UNSUPPORTED. Kalendarz dni roboczych pomija weekendy. Nie wnioskuje automatycznie, które z pozostałych braków były świętami. Wymaga to indywidualnego kalendarza wydawcy.

### Próba Mikrusa przed zmianami

Odczyt wyłącznie do odczytu, 14.12.2026 o 11:10:54 CET. Przegląd objął 17 konkretnych szeregów. READY: 5. LIMITED: 11. INSUFFICIENT_HISTORY: 1. Czasy zapytań i klasyfikacji 1–303 ms w jednej niekontrolowanej próbce. To nie jest benchmark normalnego i zwiększonego obciążenia.

| Szeregi | Obserwacje na serię | Wynik |
| --- | ---: | --- |
| NBP EUR/USD/CHF | 253 | LIMITED, po 9 nieobsadzonych dni roboczych |
| FRED SP500, DJIA, NASDAQCOM | 252 | LIMITED, po 10 nieobsadzonych dni roboczych |
| FRED Brent i WTI | 251 i 249 | LIMITED, 8 i 10 nieobsadzonych dni roboczych |
| EIA ropa komercyjna i rafinerie | 102 | READY, odczyt tygodniowy, ostatni początek 28.11 |
| GIE AGSI UE | 17 | INSUFFICIENT_HISTORY |
| GIE ALSI UE | 728 | READY |
| IMF PortWatch Malakka i Panama | 722 | READY |
| HICP r/r Niemcy, GSCPI, Comtrade Japonia HS27 | 23, 23, 22 | LIMITED, analiza opisowa bez detekcji anomalii |

Kwalifikacja dotyczy próbki z określonej godziny. Nie jest aktywacją produkcyjną. Zasady dostawców i weryfikacja jakości pozostają odrębnymi warunkami.

## Metody i uruchamianie

Stopniowanie używa 30 wcześniejszych obserwacji dziennych, 26 tygodniowych, 18 miesięcznych i 12 kwartalnych. Bieżący pomiar nie wpływa na własny baseline. Próbna wariancja ma mianownik n–1. Robust Z opiera się na MAD × 1,4826. Zerowa skala daje brak wskaźnika. EWMA stosuje alfa 2/(n+1). Trend to nachylenie najmniejszych kwadratów na rzeczywistych odstępach czasu z R². Momentum odwołuje się do 5, 4, 3 lub 4 poprzednich obserwacji odpowiednio wg częstotliwości. Interfejs podaje rzeczywisty odstęp pomiarów. Procentowa zmiana nie jest publikowana przy zerowej lub ujemnej podstawie, zaś różnica poziomów procentowych ma jednostkę p.p. Historia pozostaje bez interpolacji.

Sygnał punktowy wymaga zgodności klasycznego i odpornego Z-score o progu 3. Sygnał utrzymujący się wymaga zgodności kierunku i progu 2 dla trzech odczytów, osobno wobec poprzedzających je próbek. Przy wystarczającej dobowej historii (365 wcześniejszych odczytów oraz 26 odczytów tego dnia tygodnia z 30 tygodni) kontrola dnia tygodnia musi wspierać sygnał. Stare pomiary i braki między ostatnimi okresami dopuszczają podstawową statystykę opisową bez aktywnego sygnału. Miesięczne i kwartalne próbki mają tylko statystykę opisową.

`GP_STATISTICS=1` wykonuje migrację addytywną i rejestruje pracę w istniejącym workerze zamiast uruchamiać nowy proces. Worker robi maksymalnie jeden szereg przed zadaniem historii, wyłącznie za zgodą Resource Guard, nigdy kosztem nowych pozycji grafu. Brak zmian klucza obserwacji oznacza pominięcie obliczenia poza przekroczeniem progu świeżości. Rejestr chroni dowód przez klucz obcy, używa atomowego zapisu, zachowuje rewizje i wygasza lub zastępuje starsze sygnały. Przechowuje do 180 dni wyników sygnałów i ostatnie podsumowanie każdego szeregu.
