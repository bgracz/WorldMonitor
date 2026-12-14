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
