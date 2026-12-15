# GlobalPulse v0.3.1 — audyt powdrożeniowy 15.12.2026

## Wnioski i zakres

Produkcja działała na `9414fd2c1c0174fdd1c64bb77637c884f50408d5` z pięcioma aktywnymi flagami v0.3.1. Audyt z 15.12, około 12:16–12:20 CET, objął pierwsze 23 h 27 min od startu usługi 14.12 o 12:52:32 CET. Pomiary wykonano przez skonfigurowaną bramkę Mikrus MCP. Bezpośrednie SSH nie było potwierdzone. SQLite otwierano w `mode=ro` z `query_only=ON` i ograniczeniem czasu zapytań. Kod sprawdzono względem aktywnego wydania. Nie modyfikowano produkcji, nie uruchamiano Compute Lab, backfillu ani wywołań modelu i nie odpytywano zewnętrznych dostawców.

Najważniejsze ustalenia to częsta presja pamięci, uszkodzony import PortWatch oraz 1 pełna odpowiedź AI na 4 próby. Statystyka przeliczyła wszystkie 19 wpisów katalogu. Graf porządkuje pomiary, chronologię i dowody. Zdolność do wykrywania wiarygodnych zależności między domenami pozostaje do wykazania. [Odbiór wydania i pomiary historyczne](../v031-release-report.md)

## Produkcja, zasoby i ciągłość

| Metryka | Przed, 14.12 12:41:31 | Po, 14.12 12:52:56 | Audyt 15.12 | Zmiana od stanu przed |
| --- | ---: | ---: | ---: | ---: |
| Encje | 151 689 | 151 998 | 165 218 | +13 529 |
| Relacje | 193 048 | 193 455 | 212 591 | +19 543 |
| Obserwacje | 113 111 | 113 321 | 120 587 | +7 476 |
| Dowody | 113 687 | 113 898 | 121 421 | +7 734 |
| Kolejka grafu / Data Expansion | 273 / 0 | 0 / 0 | 3 / 0 | −270 / 0 |
| SQLite | 686,4 MiB | 687,6 MiB | 777,7 MiB | +91,3 MiB |
| Wolne miejsce | 2859 MiB | 2858 MiB | 2771 MiB | −88 MiB |
| Wywołania AI | 149 | 149 | 153 | +4 |
| Koszt rejestru USD | 0,07415532 | 0,07415532 | 0,07737012 | +0,00321480 |

Systemd i cgroup wykazały zero automatycznych restartów, OOM, zdarzeń `memory.max` i okresów dławienia przez kwotę CPU. Czas CPU 1421,8 s oznacza średnio około 1,69% rdzenia. Percentyle chwilowego CPU pozostają nieustalone. Cgroup zajmowało 417,8 MiB, w tym 259,8 MiB pamięci anonimowej i 153,3 MiB plikowej. RSS 285,3 MiB, najwyższy RSS 305,2 MiB. Próbki godzinowe po wdrożeniu obejmowały około 252–286 MiB RSS. Wykrycia wycieku nie potwierdzono.

Cgroup zarejestrowało 180 318 zdarzeń `memory.high`. PSI `full avg60` wyniósł 0,07% pamięci, 0,73% CPU i 1,92% I/O. Dziennik Guard odnotował 414 przejść do presji pamięci i 82 do presji CPU. W 22 h 19 min sklasyfikowanego czasu rollupy przypisały około 9 h 27 min presji pamięci i 21 min presji CPU. Przetworzono 34 814 bieżących wejść grafu. Próbkowany szczyt kolejki to 599, a trzy bieżące oczekujące zdarzenia miały mniej niż minutę. Odnotowano też jeden rekord joba `cluster` w stanie running o wieku około 199 minut. Sam wiek rekordu nie ustala czasu jego faktycznego wykonania.

HTTPS dla strony i sesji zwracał 200, chronione Dashboard i Statistics bez sesji 401. Cztery odczyty trwały 155–198 ms. Autoryzowany p95 pozostaje niezmierzony.

Efektywne limity to 2048 MiB danych, 1792 MiB SQLite, MemoryHigh/Max 448/512 MiB i CPU 70% rdzenia. `GP_DATA_TARGET_MIB=3072` jest celem, a `server/knowledge/resources.mjs` stosuje oddzielne progi. Odbiór odroczył zwiększenie dysku z powodu wymaganej rezerwy i utrzymał CPU po stwierdzeniu presji pamięci. Zgłoszonych 4 GiB i 80% nie potwierdzono w aktywnym wydaniu.

## Graf i źródła

95,3% relacji to OBSERVED_FOR (120 587), PRECEDES (42 216) i SUPPORTS (39 739). RELATED_TO oraz SAME_TOPIC to 4419. Rejestr jakości wykazał 119 źródeł i 52 rozpoznane pochodzenia dowodów. Jedenaście z dwunastu grup katalogu miało pasujące encje. Reguła grupy Sankcje nie znalazła pasujących encji, mimo udanych pobrań EU FSF i OFAC. Udane pobranie listy samo nie świadczy o indeksacji zmian.

W próbce 2000 najnowszych krawędzi wszystkie miały oba węzły i dowód wspierający. W próbce 2000 bieżących kluczy okresów nie wykryto podwójnej aktualnej wersji. Pełnego przeglądu osieroconych dowodów i encji nie wykonano. Backfill grafu osiągnął fazę końcową, backfill notowań zgłaszał `done=true`, a `reconcile-v2` zakończył przebieg. Importy dostawców mają odrębne kursory.

Kontrola jakości objęła materiały o taryfach USA–Indie i skutkach umowy dla sadowników (powiązanie tematyczne, niezależność materiałów nieustalona), sankcje wobec Sudanu Południowego (wspólny temat), kolejne pomiary ADS-B (następstwo czasowe, mało czytelna etykieta „1 aircraft”), EUR/ZAR → ZAR i Brent → ropa (definicje instrumentów) oraz rewizję USGS 4,6 → 4,7 zapisaną jako CONTRADICTS. Etykieta rewizji lepiej oddałaby ostatni przypadek. W sprawdzonej strukturze produkcyjnej nie znaleziono krawędzi korelacyjnych ani przyczynowych. Reasoning ostrzega przed przypisywaniem przyczynowości bliskości czasowej i wspólnym encjom.

Monitoring objął 217 pozycji, 216 z kiedykolwiek odnotowanym sukcesem i 8 z aktualnym błędem. Skumulowane liczniki głównego schedulera wykazały 31 530 sukcesów na 31 672 próby (99,55%). Szczegóły każdego źródła, historia i dane Data Expansion są w [załączniku źródeł](globalpulse-v031-audyt-zrodla-2026-12-15.csv). Najważniejsze wyniki:

- EIA 1164 odczyty i 5/5 zadań z sukcesem, bez błędów. WPSR 10 odczytów za jeden okres.
- GIE AGSI 612 odczytów, 72 starsze wersje, 6/6 sukcesów i 6 zadań z hold. GIE ALSI 4307, 6/6 sukcesów, trzy błędy historyczne.
- ENTSO-E 24 zadania w pauzie, bez sukcesu i obserwacji.
- Comtrade 7663 obserwacje, 18/18 sukcesów, 66 błędów historycznych, zero bieżących. Eurostat 1667, 10/10 sukcesów.
- EU FSF i OFAC po jednym zadaniu z sukcesem, osobna ścieżka zmian list.
- PortWatch DX 30 222 obserwacje, ostatni sukces 14.12 10:07 CET, oba zadania z bieżącym błędem „Niepełny plik lub zmiana schematu”, po 10 błędów każde. Trzy osobne bieżące odczyty morskie również zgłaszały problem sieci lub schematu. Nie ustalono dokładnego powodu.
- Treasury 488 obserwacji w dwóch szeregach od 22.12.2025 do 10.12.2026. GSCPI 23 obserwacje miesięczne, Open-Meteo Historical 34 692.
- Pozostałe bieżące błędy to GDELT 429, Climate Home 403, Euronews timeout, Premium Times HTML zamiast RSS i nieprawidłowy CSV zbiorczego FRED. Nie zidentyfikowano jednoznacznego błędu TLS ani poświadczeń.

## Statistical Intelligence i Compute Lab

Katalog przeliczył 19/19 serii, 5 READY, 13 LIMITED i 1 INSUFFICIENT_HISTORY. Osiemnaście ma wynik opisowy. `si_signals` było puste. AGSI EU miało 18 dni, czyli za krótkie okno mimo pokrycia 100% zachowanych dni. [Wszystkie serie, okresy, luki, rewizje i kwalifikacja](globalpulse-v031-audyt-statystyki-2026-12-15.csv)

| Metoda | Stan | Ocena |
| --- | --- | --- |
| Trend, momentum, EWMA | IMPLEMENTED | Wyniki zapisane m.in. dla EIA, rynków i Treasury. Trend opisowy. |
| Z-score i MAD | IMPLEMENTED | Wcześniejsza próbka jako odniesienie, zerowa skala pozostawia wynik nieokreślony. |
| Detekcja anomalii | IMPLEMENTED | Zgodność Z i MAD, świeżość i ciągłość. Brak sygnału nie potwierdza czułości. |
| Sezonowość | PARTIAL | Kontrola odpowiadającego dnia tygodnia, 26 próbek dla ALSI, Panamy i Malakki. |
| Pearson, Spearman, korelacja opóźniona | NOT IMPLEMENTED | Brak w aktywnym silniku. |
| Korekta wielokrotnych testów, walidacja poza próbą, event studies | NOT IMPLEMENTED | Brak w aktywnym silniku. |
| Kontrola jakości | PARTIAL | Częstotliwość, jednostka, ciągłość, rewizje i czas dostępności. Kalendarze świąt, stacjonarność i autokorelacja bez pełnej kontroli. |

`server/statistics/policy.mjs` zawiera ręczny katalog. Próbka spoza niego wykazała 28 szeregów z co najmniej 31 unikalnymi okresami, wymagających osobnej kwalifikacji. `historyReader()` w `history.mjs` odcina koniec okresu, publikację, pozyskanie i indeksację. Bieżący pomiar nie wchodzi do baseline w `methods.mjs`. Okna 30/26/18/12 i progi detekcji są regułami operacyjnymi bez wykazanej kalibracji poza próbą. Dziesięć luk kalendarzowych Treasury może obejmować święta. Synchronizacja par, wspólne trendy, autokorelacja i opóźnienia wymagają osobnej walidacji.

Kodu i artefaktów Compute Lab z MacBooka nie znaleziono w checkoutcie ani paczce produkcyjnej. Ponad 200 tys. przetworzeń i zero zależności nie wystarczają do oceny pipeline’u. Przed kolejnym długim przebiegiem odczytać commit i parametry, stan wznowienia oraz liczności serii, par, wspólnych okresów, odrzuceń według powodu, testów objętych korektą, zaliczonych walidacji, zapisów i wyników odczytanych po wznowieniu. Nie obniżać progów, dopóki nie wykluczono błędu synchronizacji lub zapisu.

## AI i briefingi

| Próba | Czas CET | Wynik | USD |
| --- | --- | --- | ---: |
| 150 | 14.12 21:00:42 | Evening, puste summary | 0,00063837 |
| 151 | 14.12 21:01:50 | Evening, pełny wynik po ponowieniu | 0,00071379 |
| 152 | 15.12 07:00:39 | Morning, nieprawidłowy JSON | 0,00092763 |
| 153 | 15.12 07:01:51 | Morning, nieprawidłowy JSON po ponowieniu; fallback regułowy | 0,00093501 |

Jeden pełny sukces na cztery próby, zero udanych pierwszych prób obu briefingów. Odrzucenia kosztowały 0,00250101 USD, czyli 77,8% kosztu okna. Budżet miesięczny wykorzystano w 7,74%, bez nierozliczonych prób. Dzienny licznik całej aplikacji wyniósł 19/48 i 2/48. Chronione sloty poranny i wieczorny działały, ponowienia rozliczono osobno. Okno nie zweryfikowało obciążenia maksymalnego, puli Analyst ani Weekly. Przed wdrożeniem było 20 publikacji na 33 próby (7 pełnych, 13 częściowych). Różne rodzaje zadań ograniczają porównanie.

`contract().schema()` w `server/intelligence/contracts.mjs` wymaga pola summary, ale schemat tablicy nie narzuca minItems/maxItems. Walidator słusznie odrzucił puste pole. Obie odpowiedzi Morning miały `finish=stop`. Z rejestru nie da się ustalić dokładnej przyczyny błędnego JSON. Ponowienie użyło tego samego kontraktu i rozmiaru. Zarejestrowano 53 pominięcia rank, osiem regionalnych wyników regułowych i jednego Analyst z powodem „brak-nowej-wartości”. `agent.mjs` i `reasoning/packet.mjs` uzależniają taki wybór od `packet.useful`. To ogranicza koszty, ale może pominąć istotne nowe doniesienie jakościowe. Skala pominięć pozostaje do zmierzenia.

Z 11 dokumentów Evening oceniono jako analizę ograniczoną, pozostałe dziesięć jako streszczenia źródeł. Evening zawierał porównania długu i trend GSCPI. Morning podał tematy oraz odniesienie do poprzedniego raportu. Raporty miały odpowiednio 14 i 11 grup tematycznych bez dominacji CVE lub trzęsień ziemi. Oba otwierało lokalne Tornado Watch przed sankcjami albo handlem. Brak rozwiniętej ścieżki między domenami. W sprawdzonych cytatach i liczbach nie wykryto zmyślonego źródła. Nie zweryfikowano niezależnie wszystkich twierdzeń.

## Dysk, GUI i dalsza obserwacja

SQLite około 778 MiB, WAL 1 MiB, SHM 32 KiB. Cztery znalezione kopie SQLite zajmowały łącznie około 2,47 GiB. Stwierdzono 27 katalogów wydań i 95,5 MiB dzienników systemowych. Rozmiaru wydań uwzględniającego współdzielenie plików nie ustalono. Ostatnia konserwacja zaraportowała 0 B odzyskanych. Retencja zdarzeń 90 dni, pomiarów 730 dni. Wpływ na kompletność wymaga dłuższego okna.

Przy obserwowanym tempie około 93 MiB/dobę SQLite osiągnęłoby około 871 MiB po 24 h i 1,4 GiB po siedmiu dniach. Budżet SQLite 1792 MiB zostałby osiągnięty po około 11 dniach, a operacyjny próg zatrzymania wzrostu po około 13 dniach przy podobnym WAL. Przed 30. dniem zadziałają zabezpieczenia, więc liniowa ekstrapolacja przestanie opisywać rozmiar. Tempo po backfillu nie jest znane. Ilustracyjnie przy 30 MiB/dobę dojście do 1792 MiB zajęłoby około 34 dni.

Publiczny HTTP i odmowę dostępu do chronionego API potwierdzono. Kod graficznego widoku statystyki wskazuje liczbę ocenionych serii, ograniczenia i błędy odczytu. Brak aktywnego sygnału powinien być prezentowany razem ze świeżością i momentem ostatniej oceny. Nie zweryfikowano zalogowanych widoków Dashboard, Knowledge Explorer, Growth, Quality, Reasoning, Operations, Analyst, Briefing i Resource Guard. Widoku Compute Lab nie znaleziono w badanym wydaniu.

## Priorytety i werdykty

| Priorytet | Ustalenie | Rekomendacja i wpływ |
| --- | --- | --- |
| P1 | Potwierdzony błąd importu PortWatch | Precyzyjnie diagnozować parser na zachowanej próbce. Mały koszt CPU/RAM, wysoka wartość dla świeżości. |
| P1 | Niespójność schematu Evening i odrzucony JSON Morning | Ujednolicić kontrakt, uprościć pakiet i warunki ponowienia, testować offline. Mały koszt VPS, szansa na spadek kosztów odrzuceń. |
| P1 | Presja zasobów i wzrost SQLite | Zmierzyć anon, cache, zapisy i tempo po backfillu, przed zmianą limitów. Chroni kolejkę i zapas dysku. |
| P2 | Ryzyko pominięć i wąski pakiet briefingowy | Oddzielić powód pominięcia od błędu pakietu, kontrolować próbki i dobór dowodów. Mały dodatkowy zapis. |
| P2 | Stały katalog, uproszczone kalendarze, brak metod wieloszeregowych | Rozszerzać kwalifikację w tle, zacząć od kalendarzy i zaplanować walidację poza próbą. CPU i dysk zależą od skali. |
| P2 | Hold AGSI, pauza ENTSO-E i pusta domena Sankcje | Wyjaśnić stan dostępu, kursora i indeksowania. Niski koszt odczytu. |
| P3 | Etykiety rewizji i niepełny odbiór GUI | Odróżnić rewizję od sprzeczności oraz sprawdzić zalogowane widoki w odczycie. |

P0 nie wykryto w sprawdzonym zakresie.

| Obszar | Ocena audytowa 0–100 | Werdykt | Uzasadnienie |
| --- | ---: | --- | --- |
| Stabilność | 70 | CONDITIONAL GO | Proces działa i kolejki się opróżniają, ale Guard często zatrzymuje pracę. |
| Kompletność v0.3.1 | 67 | CONDITIONAL GO | Aktywne funkcje podstawowe, problemy importu i briefingów, ograniczony odbiór GUI. |
| Statystyka opisowa | 66 | CONDITIONAL GO | Działa na kwalifikowanych szeregach. Zależności i prognozy bez weryfikacji. |
| Skuteczność AI | 38 | NO GO | 1/4 pełnych sukcesów i 0/2 pierwszych prób. |
| Długie uruchomienie Compute Lab | — | INSUFFICIENT EVIDENCE | Brak danych o przepływie kandydatów na MacBooku. |
| Gotowość v0.3.2 | 40 | NO GO | Najpierw jakość briefingu, świeżość i metodologia walidacji czasowej. |

Po 24 h porównać naturalne briefingi, pamięć i ponowienia PortWatch. Po siedmiu dniach porównać jakość sygnałów, koszt użytecznych wyników i tempo wzrostu z rozdzieleniem backfillu. Po 30 dniach ocenić wypłaszczanie rozmiaru bazy pod retencją.
