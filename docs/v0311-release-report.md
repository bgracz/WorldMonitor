# GlobalPulse v0.3.1.1 · raport checkpointu

**NO GO dla wdrożenia.** Raport opisuje przetestowaną część prac, nie skończone wydanie. Produkcja pozostaje na v0.3.1, commit `9414fd2c1c0174fdd1c64bb77637c884f50408d5`. Gałąź robocza `feature/analytical-quality-reliability-v0311`. [Checkpointy i dokładny kolejny krok](v0311-implementation-progress.md)

| Etap | Gotowe | Otwarte przed odbiorem |
| --- | --- | --- |
| A · Reliability | Wykrycie 429 w kopercie PortWatch z HTTP 200, cooldown i ochrona kursorów, kontrakty JSON i zmienione ponowienia, odroczenie ciężkich pomiarów oraz metryki rozmiaru SQLite, rozróżnienie rewizji, odzyskanie cluster | Potwierdzić powrót dostawcy, stabilność schematu u dostawcy AI, efekt zasobowy. Rozpoznać problemy danych, dla których dostępna jest tylko ogólna diagnostyka. |
| B · Katalog | Odkrywanie przyrostowe, trwały kursor i dirty, decyzje metod, widok wyszukiwania i paginacji | Weryfikacja rzeczywistych serii, kalendarze publikacji, historia kwalifikacji, rankingi i wykresy. |
| D · Statystyka | Korelacje Pearsona i Spearmana, przesunięcia, stabilność krocząca, kontrola wewnątrz rodziny, trwała kolejka, izolowany silnik event study i podstawowe liczniki | Pełna rotacja katalogu i kontrola pomiędzy rodzinami, event studies na workerze, wersjonowana publikacja grafu, szczegóły odkryć, test obciążenia i rozszerzony benchmark referencyjny. |
| E · AI | E3 rozróżnia pominięcia i dopuści zmianę jakościową z wiarygodnym dowodem. E5 obniża pozycję rutynowych lokalnych ostrzeżeń. | Integracja wyników zwalidowanych z pakietami i briefingami, osobne warstwy widoku wyników oraz pełne metryki E6. |
| F · Odbiór | Wersja GUI, testy offline i build | Migracja i rollback na odtworzeniu produkcji, pełny odbiór desktop/mobile, API i zasoby pod obciążeniem. |

## Zasoby i dane rzeczywiste

Punkt odniesienia z Mikrusa z 15.12.2026 13:02:40 CET. Cgroup 460918784 B, MemoryHigh/Max 448/512 MiB, CPU 70%, zero automatycznych restartów. SQLite 818745344 B, WAL 1048576 B, wolne 2767 MiB, kolejki 108 / 0, graf 120801 obserwacji, ledger 153. W tej rewizji nie zmieniono produkcyjnych limitów, retencji, dostawców, limitu 48 prób dziennie ani budżetu 1 USD. Nie wykonano benchmarku po wdrożeniu. Nie ma kwalifikacji rzeczywistych serii na pełnej odtworzonej kopii po zmianach. Punkt odniesienia audytu z aktywnego v0.3.1 to 5 READY, 13 LIMITED i 1 INSUFFICIENT_HISTORY dla 19 ręcznie wybieranych serii, bez uznawania tego za wyniki nowego katalogu.

PortWatch w próbie zwrócił kopertę limitu ArcGIS. Zachowano budżet zapytań i dane, więc nie wymuszano kolejnych odczytów. AGSI ma hold wstecznego importu, ENTSO-E pauzę, bazowe EU FSF i OFAC nie zawierają zmian do zindeksowania. Wpis zbiorczego FRED w starej telemetrii nie jest dowodem błędu aktualnego parsera konkretnej serii. Cztery kopie z audytu (pre-quality-v030, pre-post-audit-v030, pre-v031-acceptance, pre-live-visual-v030) i 27 katalogów wydań wymagają oddzielnej inwentaryzacji odtworzeń i archiwizacji. Zachować bieżące wydanie, poprzednie oraz sprawdzone kopie. Nie usuwać ani nie wykonywać VACUUM.

## Metody i ograniczenia

Rozdzielamy migawki według rzeczywistej dostępności danych. Synchronizacja kanonicznych, ciągłych okresów i pierwsze różnice ograniczają część fałszywych odkryć ze wspólnego trendu. Pearson i Spearman na opóźnieniach ±1 i 0 tworzą sześć hipotez na parę. Minimum sześć bloków po osiem okresów daje 48 punktów, 999 permutacji służy warunkowej ocenie istotności. Kontrola dynamiki i zależności czasowej odrzuca oczywiste naruszenia założeń. Korekta Benjamini–Yekutieli obejmuje wszystkie testy rodziny, z p=1 dla niewykonalnych. Walidacja jest chronologiczna i dodatkowo wymaga zgodności kierunku, wielkości efektu co najmniej 0,35 i stabilności co najmniej 75% okien kroczących. Są to konserwatywne progi rozwoju, bez kalibracji dla produkcji. Nie publikujemy wyników bez niezależnej akceptacji metod. Brak wiarygodnego przedziału ufności i gwarancji między kolejnymi rodzinami.

Event study estymuje oczekiwany logarytmiczny ruch na 60 okresach, porównuje skumulowane reszty z 24 osobnymi oknami placebo i zwraca odkrycie do walidacji. Wymaga zatwierdzonego dla danej serii benchmarku. Nie jest obecnie ścieżką produkcyjną. Żadna funkcja nie wymaga Compute Lab.

## Wyniki i plan odbioru

227/227 testów Node offline, 2/2 Python oraz build TypeScript/Vite. Pearson porównano z Python statistics.correlation. Testy obejmują opóźnienia, wspólny trend, niestabilność, duplikaty, daty dostępności, stan rodziny po wznowieniu i przykładowy efekt zdarzenia. Wartość merytoryczna i 90% skuteczności pierwszych odpowiedzi wymagają naturalnej, reprezentatywnej próbki. Żadnej płatnej próby testowej nie wykonano.

Przed wdrożeniem przeprowadzić spójny backup i próbę odtworzenia. Na kopii dwukrotnie uruchomić migrację, zweryfikować integrity_check i FK oraz porównać dane, rejestr kosztów, źródła i kursory. Zmierzyć przepustowość, RSS, cgroup, PSI i czasy API pod ograniczeniami Mikrusa. Sprawdzić GUI na desktopie i telefonie. Powrót do poprzedniego pakietu zachowuje bieżącą bazę, z wyłączonymi nowymi flagami. Przed przełączeniem binariów usunąć tylko nowe wyzwalacze kolejki `si_observation_insert` i `si_observation_delete`, zachowując tabele. Przećwiczyć tę procedurę na kopii.

Po zgodzie administratora włączać kolejno podstawowe poprawki, `GP_DYNAMIC_STATISTICS`, `GP_ADVANCED_STATISTICS` i następnie osobne przewidziane flagi dla event studies, publikacji grafu oraz kontekstu AI. Trzy ostatnie integracje nie są gotowe. Po 24 h sprawdzić cgroup i świeżość, po 72 h pracę kolejek, powtarzalność i koszty, po 7 dniach reguły akceptacji na rzeczywistych wynikach, dysk i utrzymanie działania grafu. v0.3.2 wymaga pozytywnej niezależnej walidacji i braku regresji jakości źródeł, cost ledger i stabilności.
