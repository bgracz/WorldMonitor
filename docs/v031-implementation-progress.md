# GlobalPulse v0.3.1 · checkpointy implementacji

Stan WIP. Punkt odniesienia to produkcyjny `94878f40b57546590c614f38d7ccafd88a3875cc`.
Gałąź startuje od `0a0c2c7`, który dodaje wyłącznie dokumentację do tego wydania. Ostatni bezpieczny commit produkcyjny pozostaje `94878f4`. Nie zmieniono produkcji, migracji ani flag.

| Etap | Stan i następny krok |
| --- | --- |
| A · Fundamenty | Zakończono WIP. Próbka Mikrusa, tożsamość szeregu, PIT, migracja i flagi przeszły kontrole. |
| B · Statystyka | Kod i testy WIP. Metody, rejestr, integracja worker. Akceptacja wydajności pozostaje w H. |
| C · Reasoning | Kod i testy WIP. Pakiety z ograniczonym wyszukiwaniem, metadanymi i rozbieżnościami. |
| D · Reliability | Kod i 61 testów WIP. Kontrakt opt-in, deterministyczne renderowanie i regresje. |
| E · Briefingi | Kod i testy WIP. Trzy terminy, dane statystyczne i zachowanie trybu lokalnego. |
| F · Źródła | Kod i weryfikacja bez aktywacji. US Treasury Fiscal Data, dwa nominalne szeregi. |
| G · GUI i zasoby | Kod i test UI zakończone. Zmiana twardych limitów pozostaje warunkowa. |
| H · Akceptacja | Regresje zaliczone. Wymagana kopia, migracja na odtworzeniu i etapowa aktywacja. |

Przyrostowe obliczenia powinny wykonywać się w istniejącym workerze i pod jego Resource Guard. Odczyty GUI oraz pakiety dowodowe używają gotowych wyników. Rewizja znana dopiero po dacie analizy nie może zmieniać jej wejścia. Zachować obecną retencję i ograniczenia AI. Nie zamawiano płatnych testów.

Mikrus przy starcie zadania potwierdził 1024 MiB RAM, 498 MiB dostępne, cgroup 387,5 MiB, 397 zdarzeń high i zero max/OOM/kill/restartów. 3558 MiB dostępnych na dysku. SQLite 713506816 B, WAL 1 MiB. Kwota 70% pozostaje aktywna.

## Etap A · kwalifikacja i odczyt punktowy

Zakończono lokalne fundamenty etapu A. Zmiany w `server/statistics/{policy,history,storage}.mjs` oraz `server/statistics.test.mjs`. 4 testy sprawdzają flagi, addytywną idempotentną migrację, cztery zegary i rewizje, jednostki, zera i brakujące dni. Próbka 17 szeregów z Mikrusa dała 5 READY, 11 LIMITED, 1 INSUFFICIENT_HISTORY. Wyniki i kontrakt są w [dokumentacji statystycznej](statistical-intelligence.md). Migracji na Mikrusie nie uruchamiano. Wszystkie flagi v0.3.1 nadal wyłączone.

Następny krok etapu B: dodać obliczenia bez użycia ostatniego punktu w baseline, a rejestr sygnałów podpiąć do istniejącego workera. Sprawdzić deduplikację po rewizji, odroczenie pod obciążeniem i zachowanie dotychczasowych kursorów. Bez zmian limitu CPU i dysku. Wdrożenie NO-GO do ukończenia A–E i akceptacji H.

## Etap B · statystyka w workerze

Gotowy kod obliczeń `server/statistics/methods.mjs`, rejestr `engine.mjs`, wpięcie workera przez `server/{index,knowledge/controller,knowledge/worker,knowledge/scheduler}.mjs`. Flaga jest domyślnie wyłączona. Regresje obejmują arytmetykę, zero, PIT, zmiany po rewizji, brak fałszywych alertów przy stałej bazie, wznowienie i deduplikację. Szczegóły okien w dokumentacji. Produkcja, migracja i flagi bez zmian. Następny krok etapu C to ograniczony pakiet rozumowania z dowodami, nadrzędnym odcięciem, statystyką i wykrywaniem sprzeczności. Obciążenie końcowe i akceptacja z reprezentatywną kopią pozostają w H.

## Etap C · kontekst i powiązania

Gotowy kod `server/reasoning/packet.mjs` i testy `server/reasoning.test.mjs`. Agent wykorzystuje ustrukturyzowane wyniki i ogranicza płatne wywołania bez materiału, gdy flaga jest aktywna. Pakiet odróżnia pomiar, materiał źródłowy, rozbieżność i wspólną encję. Nie gwarantuje kompletności rewizji starszych wzmianek. Dokumentacja w [Intelligence Reasoning](intelligence-reasoning.md). Testy Reasoning, Analyst i Router bez płatnych połączeń. Produkcja bez zmian. Następny krok etapu D to warunkowy kontrakt cytowania faktów i niezależna weryfikacja publikacji po stronie aplikacji.

## Etap D · kontrakt i regresje

`server/reasoning/claims.mjs`, kontrakty, walidator i router mają ścieżkę opt-in. Model cytuje fakty F i wybiera operacje. Treść faktów renderuje aplikacja, a zakres i zgodność sprawdza oddzielny walidator. Testy rekonstruują 11 klas odrzuceń i cztery przypadki mylące, korzystając z atrap i dokumentacji. 61 testów sekcji Reliability, Premium i Quality zakończonych wynikiem pozytywnym. [Kontrakt](structured-evidence.md). Flagi i produkcja bez zmian. Następny krok etapu E to Morning/Evening/Weekly, pakiety i test całego toru z atrapą dostawcy.

## Etap E · pipeline briefingów

`server/reasoning/briefings.mjs`, integracja w istniejącym agencie, porównanie tygodnia i sekcja kontekstu w `src/briefing.tsx`. Morning, Evening i Weekly przeszły symulację z osobnymi chronionymi miejscami, stałym odcięciem, referencjami F i zachowanym raportem lokalnym. 86 testów z sekcji Briefing, Premium, Statistical i Reliability oraz build z TypeScript. Produkcja, migracja i flagi bez zmian. Następny krok etapu F: zweryfikować najwyżej ocenionego dostawcę w publicznym katalogu i przeprowadzić jego pełny kontrakt przez istniejący Data Expansion. Potem GUI i testy końcowe.

## Etap F · publiczne źródło fiskalne

Zweryfikowano wskazany katalog i rzeczywistą odpowiedź US Treasury Fiscal Data. Nowy dostawca przechodzi istniejący Data Expansion, SQLite, wykrycie rewizji, dowód, graf, odczyt raportów, Analyst i kwalifikację w statystyce. Test przechodzi pełną ścieżkę na kontrolowanych obserwacjach. Seria BLS pozostaje kandydatem z niezweryfikowanymi warunkami. Szczegóły [katalogu](data-sources.md). Treasury oczekuje na oddzielną aktywację, produkcja i migracje bez zmian. Następny krok etapu G: widoki statystyki i reasoningu, paleta, monitoring i rozdzielenie progów zasobów.

## Etap G · GUI, telemetria i cele zasobów

Gotowe widoki Statistical Intelligence, historia i podgląd materiału dowodowego, agregaty Knowledge Quality i AI Operations oraz paleta v0.3.1. Odczyty wykonuje istniejący worker, przegląd liczy gotowe wyniki co 30 s, a historia i pakiet są pobierane na żądanie. TypeScript, build i rzeczywisty Chromium 1440 × 900 oraz emulowane 390 × 844 przeszły. Sprawdzono uwierzytelnienie, odmowę anonimowych odczytów, walidację identyfikatora, wykres, dowody i brak poziomego przepełnienia. Próba nie wykonywała zapytań dostawcy AI.

O 12:28:27 CET Mikrus nadal `94878f4`, 3554 MiB wolnych, SQLite 718868480 B, WAL 1 MiB, cgroup 347,6 MiB, 7693 zdarzeń high i zero max/OOM/kill/restartów. 2048 MiB efektywne, 3072 MiB cel raportowany w aplikacji i w skrypcie pojemności. Kwota 70% do potwierdzenia w testach H. Zmodyfikowano `src/{statistics,intelligence,knowledge}.tsx`, `src/live-visual.css`, `server/statistics/api.mjs`, API, worker, monitoring i `scripts/capacity.py`. Następny krok etapu H to zweryfikowana kopia, test migracji i obciążenia na odtworzeniu, komplet regresji oraz kontrolowane przełączenie. Produkcja, migracja i flagi bez zmian.

## Etap H · akceptacja przed przełączeniem

Pełny zestaw aplikacji 215/215 i Python 2/2. Testy wykryły zastrzeżony alias SQL `full` w monitoringu. Poprawiono alias, uruchomiono cały zestaw ponownie i dodano próbę odczytu AI Operations w Chromium. Skrypt `scripts/v031-acceptance.mjs` bada idempotencję migracji, wyniki na rzeczywistej kopii, normalny i zwiększony odczyt, rozmiar tabel, restarty, zachowanie ledgera i kursorów, integrity/FK oraz bramki zasobów. Jest uruchamiany tylko na odtworzeniu przez opcję `VERIFY_CANDIDATE` narzędzia kopii. Nadal NO-GO przed CANDIDATE PASS, RESTORE PASS, SHA-256 i pomiarem produkcji. Następny krok: staging i uruchomienie izolowanej kopii.

W kontrolnym przeglądzie rollbacku znaleziono, że v0.3.0 zakłada dopasowanie każdego wpisu dx_jobs do własnego rejestru adapterów. Dodano atomową archiwizację wyłącznie nowych rekordów sterowania przy rollbacku oraz przywrócenie kursora przy ponownej instalacji. Dowody, obserwacje, dx_pending i zapis kosztów pozostają w tej samej bazie. Regresja Data Expansion 19/19. Staging bazowego kandydata `f9160fb` i próba kopii rozpoczęły się 14.12.2026 o 12:32:30 CET. 3548 MiB wolnych, próg bieżącej kopii 2910 MiB. Przy celu 3072 MiB i zachowanych kopiach brakuje 6517 MiB według konserwatywnego modelu. Produkcja, efektywny limit i flagi bez zmian.

Paczka `9414fd2` przygotowana 12:34:57 CET. O 12:36:00 w kopii zakończył się quick_check. Pełna kopia i test kandydata trwają w `gp-pre-v031-acceptance.service`. Wszystkie regresje po poprawce rollbacku powtórzono, 215/215. Skrypt kontrolowanej aktywacji zapisano jako `/opt/globalpulse/pre-v031-acceptance/rollout.sh` i jeszcze go nie uruchamiano. Kolejny krok: przeczytać wynik kandydata, sprawdzić RESTORE PASS i uruchomić rollout wyłącznie, gdy warunki są spełnione. [Raport](v031-release-report.md).

O 12:50:31 CET uzyskano CANDIDATE PASS i RESTORE PASS. Spójna kopia ma 719249408 B i manifest SHA-256. Kontrola integralności, kluczy obcych, odtworzenie i start z 401 przeszły. Na odtworzeniu dwukrotny zapis schematu, ponowne otwarcie SQLite i porównanie chronionych rekordów nie wykazały zmian danych wejściowych ani ledgera. 5 szeregów READY, 11 LIMITED, 1 INSUFFICIENT_HISTORY. 17 obliczeń, p95 584 ms, 32 mieszane odczyty p95 980 ms w izolowanym cgroup 220 MiB i CPU 25%. Rozmiar nowych tabel i indeksów 94208 B, szczyt Node 81788 KiB RSS, zero OOM. Bramka H do etapowego wdrożenia zaliczona. Następny krok: rollout z ponownym sprawdzeniem SHA-256, bieżącej konfiguracji i wolnego miejsca. Pozostają kwota 70%, MemoryHigh/Max 448/512 MiB i efektywne 2048 MiB danych.

Etap H został wdrożony na Mikrusie `9414fd2c1c0174fdd1c64bb77637c884f50408d5`. Od 12:51:59 do 12:52:37 CET kontrolowany rollout aktywował GUI, statystykę, reasoning, Structured Evidence, briefingi i Treasury. Jawna granica porównań Structured Evidence 14.12.2026 12:52:25 CET. Na początku importu obie kolejki chwilowo wzrosły do 115 wpisów, a o 12:52:56 CET obie były puste. 118 pomiarów fiskalnych, każdy z dowodem i powiązaniem, ledger 149/0 nierozliczonych i koszt 0,074155320 USD bez zmiany. Sprawdzono rzeczywisty zapis statystyki i pakiet z odnośnikiem do źródła. Nie zlecano dodatkowej próby GPT-OSS. Kontrole po 24 h, 72 h i 7 dniach w [raporcie](v031-release-report.md). Dalszy backfill, stabilność, pierwszy naturalny briefing i jakość rzeczywistych analiz podlegają dalszej obserwacji.

Po wdrożeniu potwierdzono 242 pomiary Treasury z dowodami, od 18.06 do 10.12.2026. Worker zapisał na produkcji m.in. szereg READY dla 102 tygodniowych pomiarów EIA. Pierwsze obliczenia oznaczyły 8 szeregów rynkowych LIMITED. Przy aktywnej ochronie zasobów puste pozycje katalogu wypełniają się z opóźnieniem. Kontynuować pomiary tempa, wieku statystyk i długości kolejki w docelowych oknach. 0 OOM, 0 automatycznych restartów, limit 448/512 MiB i kwota CPU 70% utrzymane.

O 13:03:05 CET kolejka zmalała ze 117 do 15 po pauzie zasobowej. Obliczenia pierwszych 9 z 19 szeregów i wznowienie grafu potwierdzone. Naturalna kontynuacja pierwszego przejścia pozostała w workerze bez zwiększania kwot. Stan ledgera nadal 149 prób, bez nowych kosztów w trakcie odbioru. Odbiór produkcyjny zakończony. Następna praca to udokumentowane okna obserwacji.
