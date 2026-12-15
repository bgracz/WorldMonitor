# GlobalPulse v0.3.1.1 · wdrożenie etapowe

15.12.2026, Mikrus d141. Gałąź `feature/analytical-quality-reliability-v0311`. Pakiet aplikacji `a22f1ba939b3d6c9af095da3085e78ecc09864d7`. Pakiet działa na [produkcji](https://globalpulse.bieda.it/). Poprzedni stabilny commit to `9414fd2c1c0174fdd1c64bb77637c884f50408d5`.

## Działania i ochrona danych

- Zweryfikowano zakończone testy i brak otwartych plików oraz odwołań do `/opt/globalpulse/v0311-restore-review`. Zweryfikowano SHA źródłowej kopii i usunięto tylko odtworzenie robocze, archiwa testowe, tymczasowe poświadczenia oraz skasowano stan failed czterech zakończonych jednostek testowych. Wolne miejsce wzrosło z 2 124 447 744 B do 2 870 837 248 B. Odzysk 746 389 504 B, ok. 712 MiB. Rozmiar `/opt/globalpulse` spadł z 3548 do 2836 MiB przy jednokrotnym liczeniu hardlinków.
- Zachowane kopie `pre-quality-v030`, `pre-live-visual-v030`, `pre-post-audit-v030`, `pre-v031-acceptance` oraz istniejące konfiguracje rollbacku. Katalog wydań zajmował 307 MiB przy jednokrotnym liczeniu dowiązań. Zachowano wydania potrzebne do odtworzenia oraz wcześniejsze pakiety. Dzienniki systemowe współdzieliły miejsce z innymi usługami. Ich 95,5 MiB i prywatne katalogi aktywnej usługi pozostawiono.
- Świeży snapshot SQLite Backup API ok. 808 MiB zapisano wraz z konfiguracją i wskazaniem poprzedniego pakietu w `/opt/globalpulse/pre-v0311-rollout-20261215`. Zachowano skompresowaną kopię 283 632 167 B, manifest oraz SHA-256. Dekomprymowany strumień dał dokładnie ten sam skrót co kopia robocza, a `quick_check` przeszedł. Przy pełnej kopii roboczej zostało 1656 MiB. Odbiór pakietu i rollback korzystały z jednego odtworzenia. Po obu testach potwierdzono sumę archiwum i usunięto 872 906 752 B wyłącznie z roboczego odtworzenia oraz tymczasowego poświadczenia. Po sprzątaniu było 2463 MiB wolnych. Rezerwa to 1500 MiB plus 128 MiB na przewidywany wzrost.
- Uzupełniono inwentaryzację backupów o manifesty skompresowanych kopii, rozmiar, wiek, wskazanie wydania i identyfikację zgodnych skrótów. Dopasowanie manifestów wskazuje kandydatów do sprawdzenia. Retencja pełnych kopii wymaga osobnej weryfikacji i autoryzacji.

## Zasoby

| Odczyt przed wdrożeniem, 19:54 CET | Wartość |
| --- | --- |
| VPS | 1 GiB RAM, 459 MiB MemAvailable, 0 swap, uptime 871 dni |
| GlobalPulse | RSS 285,4 MiB, cgroup 417,3 MiB, anon 261,1 MiB, file 151,1 MiB |
| Cgroup | MemoryHigh/Max 448/512 MiB, CPUQuota 70%, `memory.high` 246 735, max/OOM/OOM kill 0, restarty 0 |
| PSI avg60 całego VPS | CPU some 43,01%, pamięć full 18,95%, I/O full 14,99% |
| PSI avg60 GlobalPulse | CPU full 0,85%, pamięć full 0,00%, I/O full 2,75% |
| SQLite i kolejki | 847 511 552 B + WAL 1 MiB i SHM 32 KiB, kg_inbox 0, dx_pending 0, jedno wykonywane zadanie Intelligence |

Pozostałe usługi obejmują DeskBuddy, PM2, Nginx i host systemowy. W 24 zapisanych próbach godzinowych najmniejszy MemAvailable wyniósł 407,8 MiB przy ok. 260,5 MiB pamięci anonimowej GlobalPulse. Po uwzględnieniu dotychczasowej pamięci anonimowej usługi dojście do pełnego limitu 576 MiB zostawia w tym pomiarze ok. 92 MiB bez małej części pamięci jądra. To mniej niż 160 MiB rezerwy Guard. Limity 448/512 MiB pozostają właściwe przy tej presji, braku swapu i równoległych usługach. Limit 70% CPU i limity operacyjne 2048/1792 MiB zachowano.

## Gotowość poszczególnych modułów

| Moduł | Werdykt | Uzasadnienie |
| --- | --- | --- |
| Kopia i odzysk miejsca | GO | Zweryfikowana kompresja, SHA, kopia SQLite i zachowane kopie unikalne |
| Wyższe limity pamięci | NO GO | Punkt najniższej rezerwy z 24 godzin i stały brak swapu |
| Poprawki niezawodności, PortWatch, AI, Briefing, Guard, Storage, Graph Quality | GO | Konkretny pakiet, migracja, rollback i zdrowie usługi na produkcji potwierdzone |
| Dynamiczny katalog | GO z obserwacją | Standardowy zimny odczyt 29,81 ms, p95 czterech tras 101,39 ms. Opcjonalne zimne sortowanie według pokrycia trwało 540,60 ms. Katalog rozpoczął indeksację na produkcji. |
| Advanced Statistical Discovery | NO GO | Pilotaż testu e-LOND odzyskał moc przy indeksie 1024, ale nie odrzucił pozornego wyniku przy wspólnej sezonowości |
| Event Studies | INSUFFICIENT EVIDENCE | Efekt, brak efektu i wspólny szok benchmarku sprawdzone offline. Brak reprezentatywnego odbioru zdarzeń na rzeczywistych danych. |
| Publikacja zależności i kontekst AI | NO GO | Wymagają zaliczenia bramki metodologii i ponownej walidacji na rzeczywistych wynikach. |

236 testów Node, 2 Python, TypeScript/Vite i Chromium 1440×900, 390×844 przeszły lokalnie. Zakres GUI obejmował sesję, katalog, profil, szczegóły pary, briefingi, operacje AI, analityka i graf. Ostatnie testy oraz skrypty operacyjne nie zmieniają kodu uruchomieniowego pakietu. Mikrus przetestował pakiet o podanym pełnym commicie przy limitach 30% CPU, 220 MiB RAM i I/O po 8 MiB/s. Dwie migracje, kontrola integrity/FK i porównanie chronionych rekordów przeszły. Po wyłączeniu wyzwalaczy katalogu uruchomiono kod `9414fd2` na tej samej kopii. Zgodność całego ledgera potwierdzona. Plan zapytań katalogu wybiera indeks `si_catalog_recent` i klucz serii po stronie profilu.

Świeża kopia zachowała 63 209 zdarzeń, 122 468 obserwacji, 218 392 relacje i 153 rekordy ledgera. Katalog znalazł 6055/6055 tożsamości w 1276 partiach. Profilowanie dało 60 READY, 463 LIMITED, 4309 z krótką historią, 41 problemów jakości i 1182 nieobsługiwane kontrakty. Przebieg z planowaniem zużył 19,11 s CPU, 401,05 s wall, szczyt RSS programu 78,05 MiB i około 24,06 MiB dodatkowej SQLite. Sekwencyjny p95 funkcji odczytu katalogu wyniósł 3,04 ms. Planer obecnej metody objął 52/52 wstępnie kwalifikujące się szeregi, 189 rodzin i 378 prób par. Wyniki pozostały nierozstrzygnięte. Pomiary nie obejmują pracy na ostrej bazie.

[Kalibracja metodologii i wyniki](v0311-discovery-methodology.md) · [Historia odbiorów](v0311-implementation-progress.md)

## Przełączenie produkcji

Podstawowy zakres wystartował o 20:19:42 CET. Pierwsza próba publicznego odczytu przekroczyła limit czasu w trakcie rozruchu. Kolejne kontrole potwierdziły 200 na HTTPS, 401 na chronionych trasach oraz zgodność dokumentu HTML z pakietem serwowanym bezpośrednio przez aplikację. Cgroup potwierdził 448/512 MiB i CPU 70%. Scheduler zakończył cztery zadania cluster po starcie. Kontrola celowana SQLite była poprawna, a 153 rozliczone historyczne rekordy ledgera miały identyczny skrót przed przełączeniem, po starcie i po aktywacji katalogu.

Katalog wystartował o 20:21:46 CET po zaliczeniu odczytów i stabilności podstawy. Do 20:22:45 CET odkrył 41 serii, 1 została profilowana, 4 czekały na referencję w kolejce zmian, a kursor przeszedł do rekordu 96. W tym samym pomiarze kolejki grafu i Data Expansion miały zero wpisów. Aplikacja odpowiadała 200 na HTTPS i 401 na chronionych trasach katalogu oraz grafu. Nowe tabele przeszły celowaną kontrolę kluczy obcych.

| Flagi produkcyjne | Stan |
| --- | --- |
| `GP_STATISTICS`, `GP_REASONING`, `GP_STRUCTURED_EVIDENCE`, `GP_BRIEFING_V031` | 1 |
| `GP_DYNAMIC_STATISTICS` | 1 |
| `GP_ADVANCED_STATISTICS`, `GP_EVENT_STUDIES`, `GP_STATISTICAL_PUBLICATION`, `GP_AI_STATISTICAL_EVIDENCE` | 0 |

Benchmark katalogu obejmował 40 odczytów każdej trasy i 30 czterotrasowych cykli. Mediana katalogu 4,22 ms, p95 72,55 ms, pierwszy odczyt 29,81 ms. Dla statystyk p95 wyniósł 79,26 ms w podstawie i 79,62 ms z katalogiem. Wariant sortowania według pokrycia przekroczył 500 ms tylko w próbie zimnej. Jego p95 wyniósł 74,58 ms. RSS pakietu z katalogiem w izolacji wyniósł 125,75 MiB, wobec 120,73 MiB starego pakietu. Guard rejestrował presję przy wymuszonej małej pamięci testowej. Ocena zawęża się do badanego obciążenia i konfiguracji.

Rollback uruchamia poprzedni pakiet z pierwotnym plikiem ustawień i odłącza dwa wyzwalacze katalogu przed startem starego kodu. Pozostawia bieżącą SQLite, ledger i kursory. Zarchiwizowana kopia służy wyłącznie odtworzeniu w razie uszkodzenia. Skrypt `rollout-live.sh` w prywatnym katalogu zabezpieczył oba przełączenia. Usunięto zakończone pośrednie kopie skryptów wdrożeniowych. Zachowano finalny skrypt, pakiet, manifesty i logi.

## Równe okna pomiarów

| Pomiar | v0.3.1 przed zmianą | v0.3.1.1 podstawa | v0.3.1.1 katalog |
| --- | ---: | ---: | ---: |
| Okno | 60,35 s | 60,12 s | 60,10 s |
| Najwyższe próbkowane użycie cgroup | 379,07 MiB | 282,62 MiB | 185,00 MiB |
| RSS przy końcu okna | 280,88 MiB | 193,01 MiB | 170,84 MiB |
| Anonimowa / plikowa przy końcu | 259,45 / 114,56 MiB | 137,41 / 127,11 MiB | 121,08 / 61,05 MiB |
| Najniższe MemAvailable | 419,68 MiB | 540,91 MiB | 560,11 MiB |
| CPU średnie, procent rdzenia | 1,267% | 0,802% | 1,005% |
| PSI pamięci full w cgroup | 0,006% | 0,002% | 0,035% |
| PSI I/O full w cgroup | 1,675% | 0,760% | 0,648% |
| PSI pamięci full całego VPS | 20,000% | 17,920% | 20,497% |
| Przyrost memory.high / max / OOM / OOM kill | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |

Krótki pomiar po restarcie nie oddaje rozgrzanego cache ani obciążenia całej doby. Limity efektywne nadal wynoszą 448/512 MiB i 70% CPU. O 20:23:28 widocznych było 48 serii, 3 profile, kursor 192, 2 oczekujące wpisy grafu, 0 zmian katalogu i 0 wpisów DX. SQLite 849 592 320 B, WAL 1 MiB i SHM 32 KiB. Około 2463 MiB wolnych. `quick_check(si_state)` zwrócił ok, a kontrola FK katalogu nie wykazała naruszeń. Zero automatycznych restartów. Okno naturalnych analiz po wdrożeniu dopiero się zaczyna. Próby odbiorowe nie zlecały wywołań modelu.

## Kontrola po przełączeniu

- Po 24 h sprawdzić świeżość PortWatch, backlog katalogu i grafu, błędy API, naturalne błędy walidacji AI oraz `memory.high` i PSI w równych oknach.
- Po 72 h porównać liczbę ponowień, skuteczność pierwszej próby, pokrycie metod, przyrost SQLite i najwolniejsze zapytania.
- Po 7 dniach sprawdzić koszty, jakość briefingów, rezerwę VPS i odtwarzalność kopii. Warunkiem eksperymentu obserwacyjnego jest zaliczenie kalibracji dla serii ze wspólnymi uwarunkowaniami, rozłącznymi okresami i konserwatywnym traktowaniem danych skąpych.
