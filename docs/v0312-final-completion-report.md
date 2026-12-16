# GlobalPulse v0.3.1.2 · domknięcie wydania 16.12.2026

## Statistical Closure & Feature Freeze

**GO dla alokacji alfa i wąskiej metody sesyjnej w jej zdefiniowanym modelu. Produkcyjna kwalifikacja sesji pozostaje w stanie WAITING FOR DATA.** Podstawa wydania jest na etapie OPERATIONAL PREFLIGHT. Commit pakietu `d079ac7c7d3654fcdab257b1c1f8d1b31389e661`. Produkcja `a22f1ba`, punkt powrotu `435b5fe`. Profile działającego workera i wdrożona konfiguracja pozostały bez zmian.

| Moduł | Wynik przed | Wynik po | Fałszywe akceptacje | Moc | Status | Pozostały warunek |
| --- | --- | --- | --- | --- | --- | --- |
| Alokacja FWER | Do 4 ordinali w poprzednim dużym odbiorze | 2304 rzeczywiste rezerwacje od zera, w tym 2151 ponownych badań 153 par. STANDARD i LONG-TERM na przemian. Suma alfa 0,0458735539363 | 0/2277 w jednej trajektorii, bez estymacji FWER | 27/27 silnych efektów po 2048 | **GO** dla alokatora | Gwarancja całego testu wymaga warunkowo poprawnych p |
| Sesje NYSE i NBP | Odbiór opisowy, szok na przerwie dawał 55/96 i 27/96 po samym skalowaniu czasu | Jednoczesny zwrot jednodniowy, pominięcie zwrotów przez zamknięte dni, rygor PIT | NYSE 1/384, Wilson do 1,46%. NBP 5/384, do 3,01%. Poza modelem AR odpowiednio 113/384 i 116/384 | 384/384 dla każdego znaku i kalendarza do ordinalu 100 001. Dolna 95% 99,01% | **GO** matematycznie w zadeklarowanym modelu. **WAITING FOR DATA** dla aktywacji | Próbka z kwalifikowanymi oknami PIT i niezależnym uzasadnieniem założeń o innowacjach. Brak podłączenia do automatycznego planera |
| Tygodniowy | 188/256 niezależnie, 76/96 w ostatnim przesiewie | 44 tygodnie treningu i 56 potwierdzenia, bez interpolacji i zmian veto | 4/384 dla białego szumu. 74/384 i 79/384 w dwóch reżimach wspólnych cykli | Dodatni efekt 309/384, dolna 76,21% przy 2049. Dwa cykle 227/384 | **NO GO** | Weto widmowe i niestabilność wariancji dominują nad odrzuceniami przez alfa. Sama zmiana podziału okien nie wystarcza |
| SHORT-TERM | 204/256 przy dwóch sezonowościach w oknie ok. 73 dni | Kandydat 120/80 i 93 dni od rezerwacji | 2/384 dla białego szumu. Zmiana wspólnych cykli 25/384 i 22/384, z górną 95% odpowiednio 9,43% i 8,52% | 323/384 przy dwóch stabilnych cyklach, dolna 80,12%. Grube ogony 235/384 | **NO GO** | Moc w stabilnym zakresie przeszła, zmiana reżimu nie przeszła testu błędu |
| Odporna korelacja | Winsoryzacja 79/96 w przesiewie, nieustalony rozkład t | Zamrożone wagi i dokładny rozkład permutacji etykiet | 13/384 dla białego szumu, Wilson do 5,71%. 19/384 dla t3, do 7,60%. AR 140/384. Wspólne cykle 384/384 | t3 380/384 przy 2049, dolna 97,35% | **NO GO** | Wymienność nie jest potwierdzona dla danych czasowych, dodatkowo górna granica nie zaliczyła odbioru IID |
| Zmienna sezonowość | 0/128 w poprzednim pełnym teście planera | SHORT 31/384. Dodatkowe veto transferu cyklu nie wyeliminowało 4 i 1 fałszywych akceptacji w dwóch przesiewach | W przesiewie z niedokładnym czynnikiem 77/96 akceptacji przy zerowej zależności innowacji | Dokładny obserwowany czynnik dał 78/96. Bez niego w tym przesiewie 0/96 | **NO GO** | Bez wiarygodnego czynnika weto poprawnie odmawia części wyników i nadal przepuszcza część mylących |
| Event Studies | Wspólne placebo 1/49, test F wrażliwy na szok zmienności | Wariant odporny na wspólną zmianę skali w oknie traci stopnie swobody. Zachowano horyzonty 1, 3 i 5 dni | Przesiew nie wykazał akceptacji po zmianie skali w 96 próbach przy pierwszym ordinalu, ale znalazł 8/96 dla AR | 14/96 silnych efektów przy pierwszym ordinalu, 0/96 przy 2049 i 10 001 | **NO GO** formalnie | Wysoki koszt niepewności w pięciodniowym oknie. Brak nowych kwalifikowanych wydarzeń według poprzedniego odbioru |
| Podstawa i profile produkcyjne | CONDITIONAL GO dla podstawy i obserwacji | Aktywne ścieżki pakietu identyczne bajtowo. Dodatkowa próba zmiany cyklu dla profili dziennych | STANDARD 6/128, Wilson do 9,85%. LONG-TERM 0/128, do 2,91% w tej próbie | Bez zmian profili i wcześniejszej mocy | **OPERATIONAL PREFLIGHT** | Pierwszy start podstawy z nowymi flagami na 0. Po pomiarze można rozważyć LONG-TERM wyłącznie obserwacyjnie |

W strumieniach cyklicznych wartość `fixedCycles` oznacza stałe
częstotliwości wewnątrz walidacji, lecz z innymi parametrami niż w
treningu. `movingCycles` dodaje dryf w walidacji. Podane frakcje
strumieni uwzględniają wszystkie zapisane testy po silnym treningu.
Próba 2304 rezerwacji wykazuje poprawne zachowanie trwałej sekwencji
i nie daje przedziału błędu z tysiąca niezależnych strumieni.
[Zamrożone kryteria](v0312-blocker-protocol.md)

**Weryfikacja pakietu.** 262 testy Node, 2 Python, TypeScript i build.
Porównanie SHA każdego członu obu archiwów wykazało zmianę wyłącznie
w metadanych rewizji, testach i dwóch modułach kalibracyjnych.
Produkcja nie otrzymała nowej konfiguracji ani płatnego wywołania.
Odbiór Chromium i rollbacku z poprzedniego pakietu opisano poniżej.

**Flagi.** Dla podstawy pozostawić `GP_ADVANCED_STATISTICS=0`,
`GP_EVENT_STUDIES=0`, `GP_STATISTICAL_PUBLICATION=0` i
`GP_AI_STATISTICAL_EVIDENCE=0`. Opcjonalny pomiar rozgrzanej
produkcji może uzasadnić oddzielne włączenie `GP_ADVANCED_STATISTICS=1`
z `GP_STATISTICAL_PROFILE=LONG-TERM` w trybie obserwacyjnym.
Tryb obserwacyjny nie jest zgodą na publikację. Obowiązuje wcześniejszy
preflight dysku i rollback przy zachowaniu aktualnej bazy.

**Manifest.** `globalpulse-d079ac7c7d3654fcdab257b1c1f8d1b31389e661.tgz`,
610 992 B, SHA-256 `00f308da5be4c9a5c9f59347d3b1f628ed03d3e207603584a39a001cf0d9bcac`,
katalog `/workspace/globalpulse-v0312-statistical-closure`.
Pakiet wskazuje sprawdzoną rewizję kodu. Późniejszy commit obejmuje
wyłącznie dokumentację odbioru.

## Final Blocker Resolution · 16.12.2026

**CONDITIONAL GO dla podstawy, EXPLORATORY i osobno dla dziennego STANDARD/LONG-TERM w trybie obserwacyjnym.** Nowy pakiet `a2190927bc822ca4855a8187eac965e1dcc7ea71`. Punkt powrotu z poprzedniego odbioru `435b5fe95587eb6af63a235e20563a0bb68cfc07` pozostaje odtwarzalny. Produkcja nadal na `a22f1ba939b3d6c9af095da3085e78ecc09864d7`. Wdrożenie wymaga decyzji administratora. Poniżej zakres nowego odbioru, a dalej pomiary checkpointu z wcześniejszej sesji.

| Moduł | Stan przed | Wykonane poprawki | Wyniki odbioru | Gotowość kodu | Gotowość aktywacji | Pozostały warunek |
| --- | --- | --- | --- | --- | --- | --- |
| Podstawa | CONDITIONAL GO | Zawężenie odczytów, korekta profili, diagnoza zdarzeń | 260 Node, 2 Python, TS i build | CONDITIONAL GO | CONDITIONAL GO | C |
| EXPLORATORY | Bez właściwego kalendarza NBP | Święta, dni publikacji i jednorazowa aktualizacja 3 definicji | 3 dodatkowe pary, 252–253 wspólne zmiany | GO | CONDITIONAL GO | C |
| SHORT-TERM | Wąska moc przy cyklach i grubych ogonach | Porównanie zamrożonej winsoryzacji z metodą bazową | Dwie sezonowości 72/96 w obu wariantach | Kod eksperymentalny | NO GO | A · niezaliczona moc i brak prawidłowej kalibracji transformacji |
| STANDARD | Dzienny tryb obserwacyjny | Niezależny test rzeczywistego planera i jego kolejności rezerwacji | Brak fałszywych akceptacji w tym zbiorze. Brak mocy przy zmiennej sezonowości | CONDITIONAL GO | CONDITIONAL GO · tylko obserwacja | B · dowody z przyszłego okna, C |
| LONG-TERM | Dzienny tryb obserwacyjny | Treningi losowane niezależnie, próby kolejnych badań | Zachowany profil i okna. Brak fałszywych akceptacji w nowym odbiorze | CONDITIONAL GO | CONDITIONAL GO · tylko obserwacja | B · dowody z przyszłego okna, C |
| Odporna korelacja | Test t i veto | Rozpoznano główne powody odmów, przetestowano alternatywę z progami zamrożonymi na treningu | Grube ogony STANDARD 60/96 → 79/96. Wynik przesiewowy | Kod eksperymentalny | NO GO | A · brak potwierdzenia rozkładu statystyki po transformacji, zmienne cykle |
| Tygodniowy formalny | 188/256 w poprzednim niezależnym odbiorze | Porównano długości 52/48 i z góry ustalone przesunięcie 0 | 76/96 w obu wariantach przy zachowanym progu | Eksperymentalny | NO GO | A · moc poniżej wymaganego minimum |
| Kalendarze finansowe | NYSE działał opisowo, fixing NBP trafiał do niezweryfikowanego kalendarza | NBP A 2025–27. Dopasowanie tych samych sesji, różnic logarytmicznych i zweryfikowanych luk | Brak luk w 3 rzeczywistych seriach. Test świąt i brakującego fixingu | GO opisowo | CONDITIONAL GO opisowo | A · formalna kalibracja sesji, B · potwierdzone kalendarze pozostałych dostawców |
| PIT | 100 historycznych prób odmówionych | NBP `EffectiveDate` z precyzją dnia, odrębny kursor i rzeczywista indeksacja | 761 zachowanych odczytów z nową, odtwarzalną datą, 0 nowych formalnych par | GO w zakresie NBP | CONDITIONAL GO | B · autentyczne wersje źródeł i capture sprzed historycznego cutoff, C |
| Rejestr | Trwałe badania i ordinal | Odbiór przez docelowy katalog, profile i planowanie | 448 powtórnych badań w próbach mieszanych. Testy restartu, współbieżności i rollbacku | GO | CONDITIONAL GO | C |
| Event Studies | Dyskretna podłoga 3/49 | Wspólne placebo 1/49, ciągły test F w diagnostyce, ograniczony odczyt dowodów | Szok wariancji nadal daje fałszywe akceptacje. Brak kwalifikowanych wydarzeń Coinbase | GO obserwacyjnie | INSUFFICIENT EVIDENCE obserwacyjnie, NO GO formalnie | A · zmienna wariancja i wielokrotność między zdarzeniami, B · kwalifikowany benchmark i dowody |
| Knowledge Graph | Bramki i wygaszanie | Zachowano ścieżkę, odczyt dowodów obcięty do okien | Próby z zablokowaną publikacją, aktywną krawędzią i cofnięciem po rewizji | GO technicznie | NO GO na obecnym materiale | B · rzeczywista stabilna walidacja, C |
| AI | Zabezpieczona integracja | Zachowano osobną flagę i kontrolę aktualności | Reasoning Packet i briefing na atrapach, rewizja natychmiast odcina dowód | GO technicznie | NO GO na obecnym materiale | B · publikacja i odbiór rzeczywistych dowodów, C |
| Alerty | Brak alertów dla współzmienności | Discovery pokazuje wyłącznie bieżące zwalidowane publikacje. Deduplikacja pary, maks. jeden na dzień UTC, maks. trzy z siedmiu dni | Test widoczności, wygaszenia, wyłączenia flagi i cofnięcia po rewizji | GO technicznie | Zależnie od publikacji | B, C |
| Zasoby | Wysoki przyrost `memory.high` | Zawężono zakres SQL i skan NBP do 16 pozycji na cykl | Cloud, benchmark i odczyty Mikrusa poniżej | CONDITIONAL GO | CONDITIONAL GO | C · odbiór rozgrzanej produkcji |
| Migracje | Addytywny schemat rejestru | Celowana korekta istniejącej konfiguracji NBP, bez nowych tabel | Dwukrotna migracja, integralność, FK, zachowanie decyzji | GO na kopii | CONDITIONAL GO | C |
| Rollback | Punkty powrotu przy aktualnej bazie | Dodatkowo próba do `435b5fe` | Archiwum pozostaje na miejscu, zachowano aktualną bazę testową | GO na kopii | CONDITIONAL GO | C |

### Kalibracja i odczyty rzeczywiste

- **Planner.** Katalog i rzeczywisty harmonogram SQLite wykonały 384 strumienie zerowe oraz 384 mieszane. 26 492 i 25 621 przesiewów doprowadziło odpowiednio do 9 i 901 rezerwacji. W obu grupach 0/384 strumieni miało fałszywą akceptację, z górną granicą Wilsona 0,99% dla każdej zrównoważonej mieszaniny. Po przesiewie maksymalny ordinal wyniósł **4**, więc wynik nie rozstrzyga zachowania po tysiącach rzeczywistych rezerwacji. Podstawienie późnych indeksów dotyczy wyłącznie analizy czułości obliczeń już zarezerwowanych. W strumieniach mieszanych 528/768 stabilnych efektów miało potwierdzenie. Przy zmiennych cyklach moc wyniosła 0/128, przy grubych ogonach 81/128, a dla danych gaussowskich 119/128. Po zmianie reżimu odbiór prawidłowo odmówił potwierdzenia. Zużycie w Cloud około 519 s CPU i 911 MiB szczytowej pamięci dla czterech równoległych wątków roboczych Node.
- **Event Studies.** Maksimum reakcji obejmuje trzy horyzonty w tych samych blokach. Podłoga diagnostycznej rangi to 1/49 zamiast 3/49. Ciągły test F porównano ze SciPy również przy p rzędu 10⁻¹⁰⁷. Przy zmianie wariancji dał 270/384 nominalnych fałszywych akceptacji i 161/384 po veto. Przy progu pierwszego ordinalu pozostały 152/384, a przy ordinalu 2049 pozostało 15/384. Przy grubych ogonach i pierwszym ordinalu pozostały 23/384. Silny efekt IID po veto osiągnął 382/384 przy pierwszym ordinalu, 292/384 przy 2049 i 250/384 przy 10 001. Formalna aktywacja odpada. Bounded replay kwalifikacji za 60 dni wykazał zero dokładnych oficjalnych zdarzeń dla ETH, SOL, XRP i ADA zarówno w archiwum, jak i w bieżącym odczycie metryk. W archiwum także zero dla S&P 500, Brent i WTI. Nie dopasowywano benchmarków do wyniku. [Protokół](v0312-blocker-protocol.md)
- **PIT.** Mikrus zwrócił 767 zachowanych surowych kursów NBP, wszystkie trzy bieżące serie miały 0 zapisanych dat publikacji. Ze zweryfikowanej wcześniejszej kopii `pre-v031-acceptance` wyprowadzono jedynie projekcję 761 oficjalnych kursów, 43 288 B. Porównanie po wznowieniach zachowało 761 poprzednich wersji i nadało wszystkim nowym wpisom datę publikacji z właściwą precyzją i ich oryginalny czas pobrania. Po odtworzeniu przyrost SQLite 7 720 960 B, szczytowe RSS 81,82 MiB, około 1,15 s CPU w Cloud. Kwalifikacja opisowa wykazała po 254 okresy dla EUR i USD oraz 253 dla CHF, bez luk w zweryfikowanym kalendarzu. Nie przybyło formalnie kwalifikowanych par. Pierwsze zobaczenie danych przy retrospektywnym cutoff nadal musi wynikać z zachowanego archiwum, a nie z pola daty publikacji. [Dokumentacja NBP](https://api.nbp.pl/en.html)
- **Mikrus.** O 12:48 CET PID 3115103, zero restartów i OOM, cgroup 352,07 MiB, MemAvailable 454 MiB i brak swap. Limity 448/512 MiB i 70% CPU. `memory.high` wzrosło od 24 101 o 12:36 do 26 174. SQLite 952 627 200 B, WAL 1 582 112 B, SHM 65 536 B. Wolne 2 473 488 384 B. Przy odtworzeniu archiwum 847 523 840 B pozostałoby około 1550,64 MiB jeszcze przed zapisem. To za mało na margines 64 MiB ponad rezerwę 1500 MiB i dalsze operacje. Użyto projekcji małego zakresu i wcześniejszego pełnego odbioru. Na VPS nie utworzono dodatkowych artefaktów do usunięcia. Produkcja działała przez cały odbiór na poprzednim wydaniu.

### Aktywacja i zamknięcie etapu

Przy osobnej zgodzie najpierw podstawa i EXPLORATORY. Ustawienia `GP_ADVANCED_STATISTICS=0`, `GP_EVENT_STUDIES=0`, `GP_STATISTICAL_PUBLICATION=0`, `GP_AI_STATISTICAL_EVIDENCE=0`. Po pozytywnym odbiorze rozgrzanego workera można rozważyć `GP_ADVANCED_STATISTICS=1` i `GP_STATISTICAL_PROFILE=STANDARD`. Pozostałe rozszerzone flagi pozostają wyłączone. Bramki wyników wymagają kierunku utrzymanego poza treningiem, właściwego przydziału alfa i ponownej weryfikacji dokładnie tych samych dowodów. Puste wyniki nie uruchamiają dodatkowych analiz AI.

Próba Chromium na rozpakowanym pakiecie objęła 1440 × 900 i 390 × 844,
czterech klientów i po 40 wywołań trasy w każdym wymiarze. Sprawdzono
autoryzację, eksplorację, wykres pary, widok Event Studies oraz alert
z syntetycznej zwalidowanej publikacji. P95 Discovery wyniósł 2,38–3,81 ms,
pary 21,94–25,40 ms, eksploracji 19,87–20,79 ms, a Event Studies 17,45–17,85 ms.
RSS usługi na końcu wyniósł 158,79 MiB. To krótka próba Cloud na danych
testowych. Nie wykonano testu rozgrzanej produkcji z nowym pakietem.

Uruchomiono dwie migracje z kontrolą zachowania zakresu danych testowych,
schematu, FK i integralności. Powrót do `a22f1ba`, `e103494` i `435b5fe`
działał na tej samej bazie testowej z wyłączonymi rozszerzonymi flagami.
Ledger testowy pozostał pusty, a badanie, publikacja i rekord zdarzenia
zostały zachowane. Zachowanie 153 rzeczywistych wpisów nadal opiera się
na wcześniejszym pełnym odbiorze archiwum. Najnowsza próba danych
rzeczywistych ograniczyła się do projekcji NBP.

Przed przełączeniem zweryfikować manifest, wersję, integralny backup, rezerwę co najmniej 1500 MiB z marginesem, RSS, przyrost `memory.high`, PSI, kolejki i API po rozgrzaniu. Gdy problem ogranicza się do Discovery, wyłączyć jego flagę. Przy przerwaniu rollout powrócić do manifestowanego katalogu i konfiguracji, pozostawić aktualną SQLite. Wyłączyć rozszerzone flagi na czas rollbacku. Przywracać stare dane wyłącznie po stwierdzeniu uszkodzenia. Przy powrocie do wcześniejszego wydania nie uruchamiać starszego planera równolegle. Kontrole po 24 h, 72 h i 7 dniach obejmują API, wykresy kwalifikacji, źródła, ledgera, liczniki Guard, bazę i poprawność rezerwacji.

Można zamknąć zakres użytkowy v0.3.1 po odbiorze podstawy i obserwacji. Nie można uznać za zamknięty pełnego zakresu formalnego. Gotowość v0.3.2 zależy od rzeczywistych, wiarygodnych badań i osobnej kalibracji wnioskowania przyczynowego.

### Manifest finalnego kandydata

`globalpulse-a2190927bc822ca4855a8187eac965e1dcc7ea71.tgz` · 608 363 B.
SHA-256 `966f56be3c9ce6264fe5e1a3259b63bbf22f6e6f17eebe195ded673f8fa35272`.
Ścieżka robocza `/workspace/globalpulse-v0312-final-blockers`.
Pakiet zbudowany z dokładnego commita, bez danych i poświadczeń.
Wymaga zależności z lockfile i zatwierdzonego katalogu referencyjnego.
Późniejszy commit na gałęzi zawiera dokumentację odbioru.

## Wcześniejszy checkpoint Completion

Wcześniejszy werdykt **CONDITIONAL GO dla podstawy i osobno dla dziennego STANDARD w trybie obserwacyjnym.** Pakiet `435b5fe95587eb6af63a235e20563a0bb68cfc07` na `feature/statistical-calibration-v0312`. Pakiet `e103494689e914cf8d06210319fedc57bdebfdcb` jest punktem awaryjnym. Produkcja pozostaje na `a22f1ba939b3d6c9af095da3085e78ecc09864d7`. Wdrożenie i aktywacja wymagają decyzji administratora po aktualnym preflighcie.

## Co się zmieniło

- Nowy rejestr rozdziela identyfikator pary od konkretnego badania. Trening, metoda, model, cutoff, okno, ordinal i właściwy budżet alfa są zapisywane atomowo. Po restarcie i zmianie domyślnego profilu kontynuowane są zamrożone parametry. Każde kolejne badanie tej samej pary wymaga rozłącznego okna potwierdzenia. Utrzymano fizyczne tabele poprzedniego pakietu i zsynchronizowano granicę wykorzystanej sekwencji.
- Usunięto twardy limit 1024 badań. Liczbę oczekujących ogranicza profil zasobów do 128. Przy normalnej pracy planer może sprawdzać parę co 5 minut, przy ograniczeniach co 10 lub 15 minut. Kolejka odrzuca z góry pary z zajętym oknem. Po 180 dniach zakończone badania bez dalszej kontroli są kompresowane w SQLite razem z modelem i dowodami. Zachowano historię decyzji po archiwizacji.
- Współzmienność historyczna w interfejsie oblicza Pearsona i Spearmana dla dopasowanych zmian bez interpolacji. Obsługuje wspólne okresy UTC, znane sesje NYSE, ciąg pracującego tygodnia, tygodnie i miesiące. Przy różnych kalendarzach dopasowuje identyczne przedziały bez przesunięć. Dla cen i fixingów używa stóp logarytmicznych, dla udziałów zmiany w punktach procentowych, a dla pozostałych pomiarów różnic. Wynik jest opisowy i nie wydaje p ani rezerwacji.
- EIA WPSR zachowuje jawną datę wydania obok czasu pobrania i indeksacji. Jeśli starsza wersja nie miała daty, nowa wersja zachowuje swoje rzeczywiste zegary i odsyła do starego dowodu. Daty innych dostawców pozostają nieustalone, gdy dostępny jest tylko okres obserwacji albo chwila pobrania.
- Dzienny wynik może trafić do grafu wyłącznie po walidacji poza treningiem, utrzymaniu kierunku w monitoringu i ponownej weryfikacji dokładnie tych samych dowodów. Zachowuje tożsamość badania, okna, wielkość efektu, metodę, test i świeżość. Rewizja odcina fakt w Reasoning Packet od razu, a utrata świeżości wygasza krawędzie wraz z historią. AI ma osobną flagę, korzysta z istniejących pakietów Analyst i briefingów, a renderowanie wskazuje ograniczenia i możliwy wpływ ukrytych czynników. Nie dodano automatycznych alertów z obserwacji.
- Event Studies działa oddzielnie za flagą. Pilotaż aktywów Coinbase z benchmarkiem BTC/USD zamraża horyzonty 1, 3 i 5 dni, cutoff, 48 rozłącznych prób placebo na horyzont oraz sprawdza zdarzenia nakładające się i zmiany w resztach. Rangę koryguje w obrębie zdarzenia. Minimum 3/49 nie wystarcza do formalnego progu 5% i nie ma wnioskowania ponad wieloma zdarzeniami. API i GUI opisują reakcje jako obserwacyjne.

## Dane rzeczywiste i zasoby

Odtworzono archiwum `pre-v0311-rollout-20261215`, 847 523 840 B po dekompresji. Zweryfikowano SHA pliku skompresowanego i kopii. W 100 deterministycznie wybranych próbach retrospektywnych brak dotyczył obu szeregów przy starym odcięciu (200/200). Dzisiejszy przekrój źródłowy zawierał te okresy. Wyników backfillu nie potraktowano jako znanych z wyprzedzeniem. Nie doliczono szeregów na podstawie samego wieku okresu.

| Profil | Termin od rejestracji | Pełny trening PIT | Pary różnych encji | Kandydaci |
| --- | ---: | ---: | ---: | ---: |
| EXPLORATORY | Na żądanie | Bieżący przekrój historyczny | Zależnie od wspólnych okresów | Wynik opisowy |
| SHORT-TERM | 73 dni | 11 | 55 | 12 |
| STANDARD | 113 dni | 10 | 45 | 12 |
| LONG-TERM | 235 dni | 10 | 45 | 12 |

Różnica w liczbie szeregów nie jest dowodem formalnej kwalifikacji SHORT-TERM. Test rzeczywistego workera zapisał 12 badań STANDARD w stanie oczekiwania na przyszłe dane. Ponowne otwarcie pokazało te same 12 rezerwacji. W archiwum nie było kwalifikowanego oficjalnego zdarzenia pilotażu Coinbase w badanym oknie 60 dni.

- Odczyt wszystkich 6055 tożsamości i kwalifikacja profili na kopii trwały 62,90 s, 7,38 s CPU i 89,88 MiB maksymalnego RSS. P95 odczytu profilu 58,14 ms i 0 B przyrostu.
- Przesiew i rzeczywista rezerwacja 45 par STANDARD trwały 4,70 s, 0,53 s CPU, p50 95,14 ms i p95 165,56 ms pod limitem 12% CPU. Szczytowe RSS 80,22 MiB, rozmiar SQLite wzrósł o 180 224 B przy rezerwacji i testowym przygotowaniu katalogu.
- Izolacja Mikrusa miała 112/128 MiB pamięci, 12% CPU i do 4 MiB/s I/O. Liczniki I/O systemd po zakończeniu były niedostępne. Nie uruchomiono drugiej pełnej usługi na VPS. Przy pełnym `integrity_check` i `foreign_key_check` nowa kopia zwróciła `ok` i brak naruszeń w 293,81 s.
- Potwierdzono dwa przebiegi migracji. Zachowano sumy kontrolne 122 468 obserwacji, 123 342 dowodów, 153 wpisów ledgera, 19 stanów metod oraz kursora katalogu i stanu grafu. Etap dołożenia schematu rejestru zajmował 233 472 B, dodatkowe tabele publikacji i indeksy 20 480 B.
- Usunięto wyłącznie zamknięte odtworzenie i własne pakiety po weryfikacji procesów. Na artefaktach odzyskano 849 231 872 B (809,89 MiB), zostawiając 24 576 B logów i skryptów. Wolne miejsce po sprzątaniu 2 479 026 176 B (2364,18 MiB). Najniższy obserwowany odczyt przy odtworzeniu 1554,29 MiB. Zapas operacyjny 1500 MiB zachowano, lecz wykorzystano część dodatkowego marginesu. Przy wieczornym preflighcie trzeba uwzględnić wzrost bazy i długość weryfikacji.
- Zmierzone o 11:34 CET. Nadal ten sam PID 3115103, 0 restartów i OOM, cgroup 370,27 MiB, MemAvailable 478 MiB, brak swapu. CPUQuota 70%, MemoryHigh/Max 448/512 MiB. Licznik `memory.high` wzrósł od wcześniejszego pomiaru 16 438 do 24 101. Odczyty dzieli kilka godzin, więc nie przypisano różnicy procesowi testowemu. Końcowe PSI avg60 CPU some 45,00%, pamięć full 10,06% i I/O full 10,06%.

## Kalibracja i regresja

Po rozpakowaniu manifestowanego pakietu Chromium 1440 × 900 oraz 390 × 844 zaliczył uwierzytelnienie, wybór dwóch szeregów, widok EXPLORATORY, szczegóły badania, wykres reszt i ekran Event Studies. W Cloud przy czterech równoległych klientach i 40 żądaniach na trasę na ekran p95 wyniósł 2,09–4,24 ms dla Discovery, 19,81–29,85 ms dla szczegółu, 16,39–21,31 ms dla eksploracji i 15,17–18,14 ms dla Event Studies. Pierwsze odczyty trzech widoków z obliczeniami miały maksymalnie 42,76 ms. RSS usługi na końcu krótkiej próby wyniósł 155,89 MiB. Próba dotyczy syntetycznej bazy, równolegle z aktywnym workerem. Pełny rozgrzany odczyt na Mikrusie jest osobną bramką.

Na tej samej syntetycznej bazie uruchomiono pakiety `a22f1ba` oraz `e103494` z wyłączonym Discovery. Oba oddały własną wersję, katalog i właściwy status flagi. Pełne testy integralności i FK przeszły, a `si_studies` zachowało syntetyczny wynik, ordinal i bazę przy rollbacku. Test ledger miał 0 płatnych wpisów w syntetycznej bazie. Zachowanie 153 rzeczywistych wpisów sprawdzono niezależnie w migracjach na archiwum.

Punkty odniesienia to 245 testów Node oraz dzienny LONG-TERM z poprzedniego odbioru. Obecny zestaw ma 252 testy Node oraz 2 testy Python. Przeszły TypeScript, build, biblioteka referencyjna SciPy, źródła, briefingi i ścieżka dowodowa na atrapach. Test rejestru przekracza dawny ordinal 1024, obejmuje 15 kolejnych badań jednej pary w ponad czteroletniej symulacji, zmiany profilu, wielokrotne otwarcia, archiwizację, idempotencję i dwie równoczesne rezerwacje. Test grafu obejmuje utratę uprawnienia do cytowania po zmianie wersji odczytu.

| Symulacja po 2048 wcześniejszych indeksach | SHORT-TERM | STANDARD |
| --- | ---: | ---: |
| Silny dodatni | 226/256 | 232/256 |
| Silny ujemny | 224/256 | 229/256 |
| Silny z opóźnieniem | 233/256 | 230/256 |
| Silny przy dwóch sezonowościach | 204/256 | 225/256 |
| Umiarkowany | 14/256 | 132/256 |
| Słaby | 0/256 | 0/256 |
| Silny z grubymi ogonami | 128/256 | 153/256 |

Przy dwóch sezonowościach dolna granica przedziału 95% wypadła 74,34% dla SHORT-TERM i 83,32% dla STANDARD, przy progu 80%. W stałych i dryfujących cyklach bez zależności, niezależnych AR(1) i grubych ogonach bez zależności oba profile miały po 0/256 akceptacji w każdym scenariuszu. W mieszanych profilach 2056 przesiewów dało 63 prawdziwe rezerwacje w każdym z 192 syntetycznych strumieni. FWER 4/192 (2,08%, Wilson 0,81–5,23%), ta sama liczba w części mieszanej. To kalibracja warunkowa względem z góry wybranych treningów z niezależnym losowaniem prób potwierdzających. Zużycie strumieni około 63,39 s CPU i 114,13 MiB RSS w Cloud. Dyskretna podłoga wyniku pozostaje ograniczeniem Event Studies, poza tą kalibracją.

Tygodniowa metoda formalna nadal ma wynik poprzedniego odbioru 188/256, a krótsze historie miesięczne ograniczają się do eksploracji. Spearman opisuje odporniejszą zależność rang przy nietypowych wartościach. Nie przeniesiono jego wyniku do formalnego testu t. Ukryte wspólne czynniki nadal ograniczają wniosek do współzmienności.

## Bramki i rekomendowane flagi

| Funkcja | Instalacja kodu | Aktywacja |
| --- | --- | --- |
| Podstawa i EXPLORATORY | **CONDITIONAL GO** po preflighcie | EXPLORATORY dostępny przy katalogu dynamicznym |
| LONG-TERM i STANDARD | **CONDITIONAL GO** | Tryb obserwacyjny po kontroli zasobów. STANDARD skraca oczekiwanie do 113 dni |
| SHORT-TERM | Kod eksperymentalny | **NO GO** do aktywacji |
| Tygodniowe i pozostałe formalne potwierdzenia | Metody opisowe dostępne | **NO GO** lub **INSUFFICIENT EVIDENCE** dla potwierdzenia |
| Event Studies | Obserwacja przeszła test syntetyczny | **INSUFFICIENT EVIDENCE** na produkcji |
| Publikacja i AI | Przeszły test kontrolowany grafu i briefingu | **NO GO** na produkcji przed pierwszą rzeczywistą walidacją i weryfikacją świeżości |

Pierwszy start podstawy z istniejącymi flagami katalogu, statystyk opisowych i modułu AI. `GP_ADVANCED_STATISTICS=0`, `GP_EVENT_STUDIES=0`, `GP_STATISTICAL_PUBLICATION=0`, `GP_AI_STATISTICAL_EVIDENCE=0`. Opcjonalny drugi etap po pomiarze rozgrzanego workera ustawia wyłącznie `GP_ADVANCED_STATISTICS=1` i `GP_STATISTICAL_PROFILE=STANDARD`. Pozostałe wartości zostają `0`. Użytkownik może zachować LONG-TERM jako profil domyślny bez zmiany już zamrożonych badań.

1. Przed osobną zgodą sprawdzić PID, nowe `memory.events` i PSI, backlog i wolne miejsce. Zabezpieczyć świeżą SQLite przez Backup API, ustawić rezerwę co najmniej 1500 MiB plus margines wzrostu i wymaganej weryfikacji. Jeśli nie da się bezpiecznie odtworzyć pełnej kopii, ograniczyć rozmiar operacji lub użyć zatwierdzonego alternatywnego środowiska.
2. Zweryfikować manifest, plik `REVISION`, zależności lockfile i zatwierdzone dane referencyjne. Wdrożyć podstawę w odrębnym katalogu. Po starcie sprawdzić wersję, HTTPS, 401 bez sesji, przyrost ledgera i kolejki oraz przerwać przy awarii integralności lub presji.
3. Dzienną obserwację aktywować odrębnie wyłącznie po pomiarze obciążenia rozgrzanej podstawy. Krótszy STANDARD nie zwalnia z oczekiwania na faktycznie przyszłe dane.
4. Odwrócić flagę Discovery przy regresji modułu. Przy powrocie do `e103494` albo `a22f1ba` zawsze ustawić `GP_ADVANCED_STATISTICS=0`, pozostawić aktualną SQLite i wszystkie tabele nowego rejestru oraz przywrócić konfigurację i symlink z preflightu. Wyłączenie grafu i AI pozostawić, aby starszy worker nie prowadził równoległych rezerwacji. Stary backup przywracać wyłącznie po stwierdzeniu uszkodzenia.
5. Kontrole po 24 h, 72 h i 7 dniach powinny porównać API, limity, źródła, rejestr, ledger, przyrost danych i kolejki. Publikację rozważyć dopiero po rzeczywistej walidacji i sprawdzeniu rewizji.

Serię v0.3.1 można zakończyć jako zakres użytkowy po udanym uruchomieniu podstawy. Prace koncepcyjne v0.3.2 mogą projektować kontrakty bez danych sugerujących przyczynowość. Aktywacja wnioskowania przyczynowego wymaga niezależnego odbioru i obserwacji realnych studiów, w tym ograniczeń wspólnych czynników.

## Manifest

`globalpulse-435b5fe95587eb6af63a235e20563a0bb68cfc07.tgz`, 602 243 B, SHA-256 `50c81d1dcbdb6b060c54767538d86cf7c5984702fec5d272f6089f89bd69d0a8`. Kompilacja dokładnego commita. Pakiet wymaga zatwierdzonych danych referencyjnych i zależności z lockfile, bez danych produkcji i poświadczeń. Produkcji nie przełączano i nie wykonano płatnych zapytań AI.
