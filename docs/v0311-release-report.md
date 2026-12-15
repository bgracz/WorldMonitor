# GlobalPulse v0.3.1.1 · raport wydania

**Aktualizacja z 15.12.2026.** Produkcja działa na `a22f1ba` z poprawkami niezawodności i dynamicznym katalogiem. Pełny zakres zaawansowanej statystyki nadal wymaga walidacji. Poniżej historyczny odbiór przed wdrożeniem. [Raport produkcyjny i bramki modułów](v0311-production-rollout-report.md)

**NO GO dla wdrożenia całej rewizji.** Produkcja działa na v0.3.1, commit `9414fd2c1c0174fdd1c64bb77637c884f50408d5`. Kandydat znajduje się na `feature/analytical-quality-reliability-v0311`. Publikacja zależności i kontekst AI wymagają niezależnej kalibracji metod. Wdrożenie wymaga zgody administratora. [Checkpointy i dokładny kolejny krok](v0311-implementation-progress.md)

| Etap | Zmiany | Ocena |
| --- | --- | --- |
| A · Reliability | Rozpoznanie limitu ArcGIS w odpowiedzi HTTP 200 PortWatch, ochrona kursora, zmienione ponowienia AI i walidacja, metryki rozmiaru SQLite, rozróżnienie rewizji i odzyskanie cluster | Regresje offline przechodzą. Świeżość danych PortWatch, skuteczność pierwszej próby AI i efekt optymalizacji Guard wymagają pomiaru podczas zwykłej pracy. |
| B · Katalog | Odkrywanie przyrostowe bez krótkiej listy instrumentów, trwała kolejka aktualizacji, odrębne warunki metod, historia profili, sortowanie i filtrowanie | Pełna zgodność liczby tożsamości na kopii. Dni świąteczne spoza wiarygodnego kalendarza nie są imputowane. Część nieznanych kalendarzy nadal ogranicza kwalifikację. |
| D · Statystyka | Trwałe rodziny i rotacja partnerów, separator prób, kontrola wewnątrz i pomiędzy rodzinami, wersjonowane dowody w grafie, kolejka badań zdarzeń i szczegóły pary | Obliczenia i zapis przeszły testy. Obecna rozdzielczość blokuje wiele rodzin przy konserwatywnym FWER. Zakres event studies jest pilotażowy. |
| E · AI | Wybór istotnych zdarzeń jakościowych, pakiety zwalidowanych wyników, kontrakt `facts-v3`, deterministyczne renderowanie wniosków, briefingi i metryki odwołań | Flagi i kontrakty sprawdzono offline. Skuteczność produkcyjna wymaga naturalnej próbki. |
| F · Odbiór | Wersja GUI, testy, odtworzenie i pomiary API | Dwa odbiory integralności i próba uruchomienia poprzedniego pakietu zaliczone. Zimny odczyt katalogu i rezerwa dysku pozostają bramkami. |

## Mikrus i dane rzeczywiste

| Pomiar | Punkt odniesienia 15.12, 13:02 CET | Produkcja 15.12, 18:37 CET |
| --- | ---: | ---: |
| Cgroup RAM | 439,6 MiB | 305,9 MiB, w tym 260,0 MiB anonimowej i 40,9 MiB plikowej |
| MemoryHigh / MemoryMax | 448 / 512 MiB | 448 / 512 MiB |
| CPUQuota | 70% rdzenia | 70% rdzenia |
| Restart / OOM kill | 0 / 0 | 0 / 0 |
| SQLite | 780,8 MiB | 803,9 MiB |
| WAL | 1,0 MiB | 1,10 MiB |
| Wolny dysk | 2767 MiB przed odtworzeniem | 2030 MiB z kopią roboczą |

Oba pomiary dotyczą starej wersji. Różnicy pamięci nie można przypisać zmianom w kodzie. O 18:37 licznik `memory.high` wynosił 232 642. Zachowano limity 2048 MiB na dane operacyjne i 1792 MiB na SQLite. Nie zmieniano retencji, dostawców, limitu 48 prób dziennie ani budżetu 1 USD.

Odtworzenie zweryfikowanej kopii sprzed v0.3.1 uruchomiono w prywatnej jednostce z CPUQuota 20%, MemoryMax 170 MiB i I/O po 4 MiB/s. Z 113 110 pomiarów odkryto **6028/6028** tożsamości szeregów. 31 READY, 491 LIMITED, 4309 INSUFFICIENT_HISTORY, 40 DATA_QUALITY_ISSUE, 1157 UNSUPPORTED. Nazwy statusów dotyczą profilu opisowego. Kwalifikacja danej metody jest osobna. Wymuszony przebieg 1179 stron zajął 60,78 s na odkrywanie i 341,47 s na odkrywanie z profilowaniem. Czas CPU 9,82 s, szczyt RSS 80,94 MiB, przyrost SQLite 17,75 MiB. p95 funkcji odczytu katalogu wyniósł 102,21 ms w 16 sekwencyjnych próbach. `quick_check`, `integrity_check`, `foreign_key_check`, podwójna migracja i skróty chronionych rekordów przeszły pierwszą próbę. Odtworzenie wykorzystuje zachowaną migawkę, więc wynik nie opisuje stanu dzisiejszego live ani pracy aplikacji po wdrożeniu.

Na ponowionym odbiorze na tej samej kopii profil potwierdził 6028 tożsamości, w tym 16 READY i 506 LIMITED po przeliczeniu świeżości. W 48 przyspieszonych godzinach wcześniejsza rewizja planera objęła 19 z 19 wstępnie kwalifikowanych serii, rozliczyła 158 rodzin i 225 prób par. Żadna para nie przeszła dalszej kwalifikacji. Planer zużył 5,46 s CPU i 38,40 s wall. Szczyt RSS procesu całego programu diagnostycznego 89,11 MiB, przyrost SQLite 1,86 MiB w tej próbie. p95 funkcji odczytu katalogu wzrósł do 595,81 ms pod limitem I/O. Pomiary uzasadniły wprowadzenie wspólnej migawki agregatów, cache maksymalnie ośmiu odpowiedzi HTTP i indeksu sortowania. Drugi odbiór odtworzenia zakończył się `CATALOG AND RESTORE PASS`, również dla rozszerzonych skrótów chronionych tabel. W osobnej próbie HTTP wspólna migawka i cache obniżyły medianę katalogu z 400,20 ms do 6,33 ms. Pierwszy odczyt pozostał wolniejszy niż cel, 493,99 ms.

Próba PortWatch potwierdziła kopertę limitu ArcGIS. Nie wymuszano kolejnych odczytów, aby zachować limity dostawcy. AGSI ma hold wstecznego importu, ENTSO-E pauzę, bazowe EU FSF i OFAC nie zawierają zmian do zindeksowania. Wpis zbiorczego FRED w starej telemetrii wymaga dowodu z konkretnej serii przed zmianą jej parsera. Zachowano wszystkie kopie i istniejące wydania. Cztery kopie z audytu (pre-quality-v030, pre-post-audit-v030, pre-v031-acceptance, pre-live-visual-v030) i 27 katalogów wydań wymagają osobnej weryfikacji odtwarzalności przed ewentualną archiwizacją.

## Metodologia i otwarte kryteria

- Pearson i Spearman dla pierwszych różnic ograniczają korelacje pozorne ze wspólnych trendów. Każda para ma sześć zadeklarowanych hipotez. Przesunięcia −1, 0 i +1 oznaczają okresy, bez interpolacji. Pomiar wielkości efektu wymaga 48 ciągłych różnic w każdej próbie, sześciu bloków po osiem wartości. Okno walidacji zaczyna się po dodatkowym odstępie jednego bloku. Wymagania obejmują punkt w czasie, zgodność kierunków, co najmniej 0,35 efektu i co najmniej 75% zgodnych okien. Wersja `paired-differences-block-permutation-v2` rejestruje termin walidacji. Progi pozostają konserwatywne i wymagają niezależnej kalibracji.
- Benjamini–Yekutieli obejmuje także niewykonalne kombinacje z p=1. Ponad lokalną korektą trwały licznik wydaje `0,05/(k(k+1))` na rodzinę `k`, a test publikacji wymaga skorygowanych wyników dla obu prób. Gwarancja FWER jest warunkowa względem poprawnej kalibracji p-value. 999 permutacji blokowych ma rozdzielczość 0,001, więc dla pojedynczej pary trzecia rodzina i kolejne mogą nie mieć możliwości matematycznej akceptacji. Produkt oznacza to osobno. Ograniczenie blokuje włączenie publikacji na szeroką skalę. Wynik bez publikacji jest nadal widoczny jako diagnostyka.
- Badanie zdarzeń korzysta z 60 okresów estymacji, 24 rozłącznych okien placebo i dokładnego czasu zdarzenia potwierdzonego w dowodach. Pierwszy zakres to dzienne instrumenty USD Coinbase z BTC jako benchmarkiem. Wymagana jest jawna relacja do instrumentu, zgodność okresów i kontrola nakładania. Efekt pozostaje odkryciem eksploracyjnym. Nie potwierdzono dochodzących z produkcji zdarzeń, które spełniają cały kontrakt. Brak wyniku przy zbyt małym pokryciu jest właściwą odpowiedzią.
- Odczyty katalogu, wykresy i metryki nie uruchamiają Compute Lab ani OpenRouter. Pakiety AI korzystają z istniejących pul. Odczyty grafu i zarchiwizowane dowody nie stanowią etykiet przyczynowości.

## Testy i plan kontrolowanego wdrożenia

234 testy Node offline, 2 testy Python, TypeScript/Vite i sprawdzenie diff. Pearson i Spearman porównano m.in. z SciPy. Rotacja 26 szeregów przeszła przy wielokrotnym wznowieniu, w tym dotarcie poza pierwszą stronę partnerów. Chromium 1440×900 i 390×844 zaliczył dostęp, filtry, szczegóły, wykresy, AI Analyst, briefingi, AI Operations, Knowledge Graph i kontrolę przepełnienia w poziomie. Bez testu na fizycznym iPhonie. Żadnej płatnej próby AI.

| Izolowany HTTP na Mikrusie | v0.3.1 | Kandydat przed cache | Kandydat z cache |
| --- | ---: | ---: | ---: |
| Pierwszy odczyt `/api/statistics` | 317,77 ms | 558,00 ms | 121,55 ms |
| Mediana `/api/statistics/catalog` | — | 400,20 ms | 6,33 ms |
| Pierwszy odczyt katalogu | — | 712,81 ms | 493,99 ms |
| p95 równoległego cyklu, w tym 3 różne trasy kandydata | — | 688,00 ms | 145,46 ms |
| RSS procesu | 116,38 MiB | 121,58 MiB | 128,11 MiB |

Próba używała CPUQuota 25%, MemoryMax 256 MiB oraz I/O do 4 MiB/s. Osiem odczytów na trasę, sześć cykli równoległych. p95 z tak małej próby jest maksimum. To pomiar zależny od cache i presji hosta, nie SLO produkcji. Worker był gotowy. Guard sygnalizował presję CPU i pamięci przy małym cgroup. Obie próby wycofania uruchomiły dokładny kod `9414fd2` po odłączeniu wyzwalaczy katalogu, odczytały API i zachowały skrót rejestru finansowego (`HTTP AND OLD RELEASE ROLLBACK PASS`). Drugi zimny odczyt na v0.3.1 wyniósł 330,13 ms. Test użył wyłącznie zastępczych poświadczeń. Najnowsza rewizja profilu przeszła testy lokalne i build. Pomiar HTTP na Mikrusie dotyczy pakietów przed optymalizacją i po optymalizacji cache, z checkpointu `6b6a5ad`.

**Warunkowa gotowość poprawek A.** Po sprawdzeniu miejsca, świeżej kopii i akceptacji można przygotować A bez aktywacji nowych bloków statystycznych.

**Bramki.** Sprawdzić możliwość wykonania świeżej kopii i zachowania rezerwy miejsca 1500 MiB. Przy 2030 MiB wolnych nowa pełna kopia żywej bazy ok. 804 MiB zostawiłaby ok. 1226 MiB bez WAL i zapasu. Zimny odczyt katalogu w teście z ograniczonym I/O nie spełnia celu 200 ms. Włączyć katalog dopiero po przyjęciu jego budżetu wydajności i sprawdzeniu obciążenia. Publikacja i integracja AI wymagają dowodu, że metoda ma odpowiednią rozdzielczość oraz zachowuje kontrolę błędu na danych z zależnością czasową. Naturalna próbka AI służy późniejszej obserwacji i nie zastępuje offline ani nie jest osobną bramką kosztową.

1. Po zgodzie wdrożyć sprawdzony pakiet z poprawkami A, flagi katalogu, odkrywania, badań zdarzeń, publikacji i kontekstu statystycznego pozostawić początkowo wyłączone. Zachować działające statystyki v0.3.1, istniejące limity, Ledger i zasady schedulera.
2. Po 24 h sprawdzić świeżość źródeł i porty, czas API, `memory.high`, PSI, dysk, kolejki i analizę pierwszej próby AI. Gdy stan jest stabilny, włączyć `GP_DYNAMIC_STATISTICS`.
3. Po 72 h sprawdzić tendencję backlogu, p95 API, liczbę profili i wzrost SQLite. `GP_ADVANCED_STATISTICS` oraz `GP_EVENT_STUDIES` dopuścić oddzielnie. W ocenie uwzględnić liczbę testowalnych par i stan niekwalifikacji, w tym błędy założeń i rozdzielczości.
4. Po 7 dniach porównać jakość briefingów i serii, skuteczność ponowień, koszty, pamięć i retencję. `GP_STATISTICAL_PUBLICATION` i `GP_AI_STATISTICAL_EVIDENCE` dopiero po osobnej walidacji wyników. v0.3.2 po pozytywnej ocenie metody, bezpieczeństwa danych i kosztów oraz braku istotnej regresji.

**Rollback.** Wyłączyć nowe flagi, zatrzymać wersję kandydującą, usunąć wyłącznie dwa nowe wyzwalacze katalogu `si_observation_insert` i `si_observation_delete` według procedury. Przełączyć pakiet na `9414fd2` z zachowaniem bazy i odczytać istniejące statystyki. Sprawdzić SQLite i liczniki. Przywracanie pliku z backupu rezerwować na uszkodzenie bazy. Żadnych zmian konfiguracji produkcji przed akceptacją.
