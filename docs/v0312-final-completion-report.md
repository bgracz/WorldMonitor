# GlobalPulse v0.3.1.2 · domknięcie wydania 16.12.2026

**CONDITIONAL GO dla podstawy i osobno dla dziennego STANDARD w trybie obserwacyjnym.** Pakiet `435b5fe95587eb6af63a235e20563a0bb68cfc07` na `feature/statistical-calibration-v0312`. Pakiet `e103494689e914cf8d06210319fedc57bdebfdcb` jest punktem awaryjnym. Produkcja pozostaje na `a22f1ba939b3d6c9af095da3085e78ecc09864d7`. Wdrożenie i aktywacja wymagają decyzji administratora po aktualnym preflighcie.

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
