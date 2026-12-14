# v0.3.0 Quality & Reliability Update

## I · P1-06, P2-04 · kontrola w toku

13.12.2026 13:27 CET. Produkcja aa234fa, poprzedni katalog 39ad7fc, 4300 MiB wolne, 569 MiB bazy, WAL 1 MiB i SHM 32 KiB. Kopie pre-comtrade, pre-data i pre-gui zajmują 431, 285 i 526 MiB. Nowy katalog pre-quality-v030 ma własną kopię ustawień, ścieżkę powrotu i SQLite Online Backup. Próba odtworzenia w prywatnej sieci systemd z CPU 15%, pamięcią 180 MiB, bez źródeł i AI. Powrót przez atomową zmianę current na zapisaną ścieżkę i restart globalpulse, zawsze z bieżącą bazą. Nie usuwać kopii. Planowane addytywne tabele małych kolejek i liczników, bez przebudowy grafu. Zmierzyć rzeczywistą różnicę na kopii przed przełączeniem.

## II · P1-01, P1-02 PARTIAL
15/15 Knowledge. Zmieniony test kolejki wymaga zachowania poprzedniej wartości zamiast jej utraty. Odczyt PIT wymaga indeksacji i dostępności, osobny rejestr wersji po poprzedniku. Jednorazowy kursor reconcile-v2 sprawdza notowania, zachowane migawki i pomiary USGS po historii. DX korzysta z dx_pending, brak drugiej pełnej kopii źródłowej. Katalog na kopii przez node scripts/series-quality.mjs PLIK. Nieznana dokładna przyczyna luki wrześniowej.

## III · P1-03 PARTIAL
36/36 Intelligence, Premium i Quality. Test migracji briefingu używa M6,8 zamiast M7,1 ponieważ pilne M7,1 uruchamia teraz dodatkowy priorytet rank. Katalogi do 2 s i 8 km wymagają zgodnej głębokości, skali i magnitudy lub wspólnego ID. 17 km pozostaje niepewne. Bez scalania historii.

## IV · P1-04 PARTIAL, P2-01 FIXED / PRODUCTION VALIDATION PENDING
6/6 testów. Historia klasyfikowana przy odczycie, bez aktualizacji flag przeczytania. Kursor updated + ID. GP_WATCH_PRODUCTS to opcjonalne nazwy rozdzielone przecinkiem, dopasowanie nie potwierdza ekspozycji.

## V · P1-05 i P2-06 PARTIAL
68/68 w testach jakości, kontraktów i raportów. Nowy kontrakt v2, reguły odrzucania niepopartych twierdzeń i stref, ocena redakcyjna odrębna od walidacji. Nie gwarantuje prawdziwości.

## VI · P2-02 PARTIAL
30/30 źródła i zapis. NVD okno zmian i kursor w transakcji strony. Łączna lokalna pula GIE 150/dobę z odcięciem historii od 100, zachowany ręczny hold AGSI. ALSI dostępne tylko dtmi.lng. Premium Times zwróciło HTML 200, SANS i MercoPress XML 200. GDELT 21 kolejnych 429, respektujemy Retry-After. Brak danych o przyczynie po stronie dostawcy.

## VII · P2-03, P3-01 PARTIAL
Build i Chromium 7 rozmiarów, brak przepełnienia. Nowe oznaczenia, ostatnia selekcja i koszt raz na wywołanie. Na kopii node scripts/quality-window.mjs PLIK START_ISO po 24/72/168 h. Porównać też próbkę niezakwalifikowanych, alertów i raportów z dowodami, lokalne etykiety nie mierzą poprawności.

## VIII · P1-06, P2-04 PARTIAL
28/28. Usunięto cięcie retencji do tygodnia i awaryjne kasowanie 1200 zdarzeń. Raport pojemności tylko wskazuje kopie i wydania do przeglądu, nie usuwa. Baza z 13:28 CET przeszła quick_check, integrity_check oraz foreign_key_check. Ranking dbstat na kopii w rejestrze.

## IX · P2-04, P2-05 PARTIAL
177/177, build OK, npm audit --omit=dev bez zgłoszeń. Pomiar odstępów Guard do 30 s bez mostkowania restartów. Rezerwa logowania dla znanych przeglądarek w obrębie procesu. Próba odtworzenia zakończona z 401 i porównaniem liczników, kursora i rejestru kosztów.

## X · Regresja i próba migracji
180/180 i build TS OK. Na odtworzonej kopii dwukrotna migracja, 100 wejść uzgodnienia, quick_check i FK OK. 145537 stron po próbie, 145530 przed. Katalog 3990 grup szeregów. Chromium 7 wymiarów i 2 cykle nawigacji z odświeżaniem bez wywołań modelu. Po pierwszym replay ograniczono też lokalne NWS w kategoriach temperatury i powodzi. Poprawiono ścieżkę trafienia cache i dobór okresu HS.

## XI · P2-02 PARTIAL · kanały bez publikacji
Wydanie 0d20be4 przełączono 12:49:49 UTC. Po restarcie arXiv ML zwrócił prawidłowy RSS o wielkości 892 B bez item. Test rozróżnia pełny pusty kanał, ucięcie XML i HTML. 181/181, build TS OK. Bez zmiany migracji.

## Odbiór 13.12.2026 · Europe/Warsaw

Pierwsza poprawka RSS c4b7c89d3c07f59e17f429510c46b6c80e4bed67, gałąź feature/quality-reliability-v030. Poprzedni stabilny aa234fa3bed726a44314ba53e3d80e79a213e428. Zmiana 13:49:49, poprawka pustego kanału RSS 13:52:48. Nie zmieniano domeny, kluczy, limitów ani tagów. [Rejestr ustaleń](audit-remediation.md).

### Próba na danych zachowanych

Na odizolowanej kopii z 13:28, przez `node scripts/quality-replay.mjs PLIK 2026-12-13T07:25:00Z`. Identyczne wejście dla obu reguł, okno 36 h dla grup, 48 h dla alertów, profil BALANCED bez personalizacji. Użyto zachowanych rekordów z datą ostatniego zdarzenia w oknie. Mogą uwzględniać późniejsze korekty. CSV z audytu nie zawierały pełnego wejścia. To porównanie selekcji przed kontrolą zmian, budżetu i cooldownu. Nie symuluje faktycznej publikacji ani cen.

|Próba|Poprzednia|Nowa|
|---|---|---|
|Do oceny przez kolejkę|36 z limitem 36, 25 sejsmicznych, 10 powodziowych, 1 komunikat|24 z 424, lotnictwo 7, geo 5, konflikt 3, bezpieczeństwo 3, gospodarka 2, energia 2, świat i komunikaty po 1|
|Poziom grup|36 poziomu 2|13 poziomu 0, 3 poziomu 1, 8 poziomu 2|
|Z linkiem i opisem|36/36|24/24|
|Potencjalne alerty grupowe od poziomu 3 przed limitem|30 cyber|0|
|Czas odczytu i wyboru|1233 ms, alerty 639 ms|21 ms po rozgrzaniu, alerty 70 ms|

400 poza wyborem, w tym 35 CVSS, 50 ostrzeżeń lokalnych, 20 sejsmicznych, 13 FAA i 282 bez wystarczającego sygnału ogólnego. Pierwsza próba jeszcze promowała 30 regionalnych ostrzeżeń NWS poza kategorią warning. Ta próba służyła dostrojeniu. Brak krytycznych w starej próbce uniemożliwia oszacowanie czułości. Sprawdzić również 7 przypadków FAA wobec treści ograniczeń. Z 390 pomiarów 29 par niepewnych i zero wiarygodnych połączeń w tej próbie. W starszych rekordach często brakuje głębokości i skali. W 128 punktach z odwołaniami heurystyka oznaczyła 33 do kontroli, w tym 1 strefę czasu. Nie jest to liczba dowiedzionych błędów. RSS procesu na końcu próby 58,1 MiB. Różne rozgrzanie cache i kolejność zapytań wykluczają wniosek o trwałym przyspieszeniu.

### Testy i pomiary

* 168 wcześniej, obecnie 181/181, brak pominiętych. npm run build z tsc, ostrzeżenia bundlera. Miesiąc symulowany przez router z atrapą kosztów, 1468 prób, 66 raportów, 279 odpowiedzi Analyst, 7 ponowień, 8 odrzuceń i 0,71725923 USD. Bez płatnej próby. Bez zmian limitu 1 USD, 3/48/1500. Sprawdzić po pierwszym pełnym okresie.
* Lokalny Chromium z wyłączonymi dostawcami, 1920×1080, 1440×900, 1366×768, 768×1024, 390×844, 375×812 i 844×390. Login, Feed, handel, źródła i graf bez przepełnienia lub błędów JS. Identyczny scenariusz do liczników grafu jak w audycie. Dashboard 934–2166 → 926–1335 ms (16–20 → 16–18 żądań), graf 331–448 → 368–464 ms (6). Pojedyncze przejścia, bez wniosków o p95. Dodatkowo widoki AI, Brent, ścieżki, zasoby, odczyt i archiwizacja testowego alertu. Po 31,5 s na 1440 i 390 po 14 żądań. Brak ruchu do modelu. Pełnej nawigacji nie powtarzano po zmianie wyłącznie RSS.
* Izolowana kopia i odtworzenie przeszły quick_check, integrity_check i foreign_key_check. Po dwóch migracjach i próbce 100 wejść ponownie quick_check i FK OK. Różnica 7 stron po 4096 B obejmuje próbkę. Produkcja po migracji quick_check OK i brak naruszeń FK. Po ostatnim restarcie HTTPS / i /api/session 200, Dashboard i Operations bez sesji 401. Po pierwszym przełączeniu dwie próby z Mikrusa przekroczyły 5 s, powtórki poprawne. Proxy środowiska Cloud odmawia tunelu HTTPS. Logowanie testowane lokalnie i na kopii z zastępczym poświadczeniem, bez użycia hasła produkcyjnego.
* 13:49:33 → 13:55:50 CET. SQLite 570 → 572 MiB wg du, wolne 3158 → 3155 MiB. Encje 125833 → 125852, obserwacje 96017 → 96025, relacje 159518 → 159551, dowody 96444 → 96455. 42205 → 42247 wydarzeń. Obie kolejki KG i DX 0 na końcu, 59 historycznych błędów zadań AI, zero nowych. 235 dokumentów, 176 alertów. 118 prób, 57543930 nanoUSD, brak rezerw nierozliczonych. Cgroup 335 → 172 MiB, CPU ok. 1,6% rdzenia od poprzedniego startu → 2,2% przez 182 s z rozruchem i uzgodnieniem. Różne okna. Bez OOM i samoczynnych restartów. 72019 zdarzeń high przed restartem nie jest czasem presji. Kontrola systemd nie wykazała nowych niesprawnych jednostek.
* Wstępny backfill 45845 wejść w fazie zakończonej. Osobne uzgodnienie 7352 sprawdzonych wejść i 6 nowych wersji o 13:55:50. Na kopii 12.09 Fed Funds, BTC, ETH, ADA, XRP i SOL przeszły od zera do jednej zgodnej wersji, nadal po jednej po powtórzeniu. Na produkcji potwierdzono każdą bieżącą wersję. Ponowne pobranie identycznego odczytu nie uruchamiało samo naprawy. Pierwotna przyczyna luki nieznana.
* DX 81 zadań bez zapisanego bieżącego błędu. ENTSO-E 24 pauzy, AGSI 6 hold historii, ALSI 5/6 zakończonych, Comtrade 18/18 i EIA v2 5/5. Wg audytu Comtrade 352 wewnętrzne luki w 65 seriach, ALSI 60 w trzech. Nie utożsamiać końca kursora z kompletnością. Statusy podstawowe 210 bez błędu, 7 z błędem (w tym 6 sprzed przełączenia). Sprawdzić świeże odpowiedzi GDELT, Premium Times, IODA, ISS, NVD i starego ID fred przed uznaniem ich za sprawne. arXiv ML sprawdzone niezależnie nowym adapterem, panel czeka na kolejny cykl.

### Rozmiary i rotacja

Największe tabele i indeksy wg dbstat na kopii, MiB. Nie usuwano indeksów. Szczególnej uwagi wymagają kolejne migawki, indeksy relacji, rewizje i koszt dowodów. Zachować śledzenie pochodzenia zamiast kasowania historii.

|Obiekt|MiB|
|---|---:|
|kg_relations|77.29|
|kg_revisions|44.57|
|intel_groups|41.36|
|kg_evidence|27.72|
|sqlite_autoindex_kg_relation_evidence_1|23.16|
|intel_changes|22.77|
|kg_observations|21.91|
|events|20.04|
|kg_relation_evidence|20.0|
|sqlite_autoindex_kg_relations_2|17.57|
|kg_entities|15.46|
|kg_visible|12.2|
|sqlite_autoindex_intel_terms_1|11.91|
|kg_evidence_links|11.39|
|kg_edge_b|10.97|
|intel_terms|10.92|
|kg_aliases|10.8|
|kg_edge_a|10.58|
|sqlite_autoindex_kg_revisions_1|9.74|
|sqlite_autoindex_kg_aliases_1|9.22|
|kg_series|8.77|
|sqlite_autoindex_kg_relations_1|8.48|
|search_data|7.01|
|sqlite_autoindex_kg_entities_1|6.9|
|kg_evidence_origin|5.93|

### Wdrożenie i wycofanie

1. Zweryfikować commit, brak aktywnego deploymentu, wolne miejsce i właściwego użytkownika wewnątrz przestrzeni montowań usługi DynamicUser. Z aktualnego checkoutu `python3 scripts/capacity.py /opt/globalpulse/releases/POPRZEDNI_SHA` to raport do kontroli, bez usuwania. Minimum dla nowej próby to 2 × aktualny plik SQLite + 1536 MiB wolnego, dodatkowo uwzględnić rozmiar stagingu i ruch innych usług. Odrzucić wdrożenie przy presji Guard.
2. Nowy katalog pod /opt/globalpulse z trybem 0700, kopia /etc/globalpulse/settings przez cp -a i readlink -f current do previous. Zachować LoadCredential. W nowym katalogu pod PrivateNetwork=yes z limitem 15% CPU i 180 MiB uruchomić scripts/verify-restore.py przez absolutną ścieżkę z RELEASE ustawionym na katalog wydania. Wymaga Pythona z obsługą schematu SQLite. Sprawdzić wynik RESTORE PASS, zapisać sumę backup.sqlite. Próbę scripts/quality-migration.mjs wykonywać tylko na pliku restore/globalpulse.sqlite w tej samej izolacji. Nigdy na bazie czynnej ani kopii bazowej.
3. Po regresji i push zbudować wydanie w releases/SHA. Zweryfikować sumę paczki. Identyczne zależności mogą korzystać z hardlinków bez edycji w miejscu. Zmienić wyłącznie GP_RELEASE, atomowo przełączyć current i zrestartować globalpulse. Sprawdzić HTTPS, odmowę anonimowych odczytów, limity, quick_check i FK po migracji, kursory i ledger.
4. Powrót z tej rewizji do stanu sprzed zmian. Jako administrator w /opt/globalpulse sprawdzić, że wartość previous wskazuje aa234fa i porównać ustawienia bez ujawniania ich zawartości. W oknie serwisowym wykonać poniższe polecenia. Zostawić aktywną bazę wraz z nowymi dokumentami i kosztami. Stare wydanie nie przetworzy kolejki prior. Przy niepustej kolejce wstrzymać worker do ponownego uruchomienia wersji zgodnej z tym typem. Nie opróżniać kolejki ręcznie.

```sh
set -eu
cd /opt/globalpulse
old=$(cat pre-quality-v030/previous)
test "$old" = /opt/globalpulse/releases/aa234fa3bed726a44314ba53e3d80e79a213e428
test -r "$old/server/index.mjs"
ln -s "$old" .rollback-quality
sed -i "s/^GP_RELEASE=.*/GP_RELEASE=${old##*/}/" /etc/globalpulse/settings
mv -Tf .rollback-quality current
systemctl restart globalpulse
systemctl is-active globalpulse
curl -fsS https://globalpulse.bieda.it/api/session
```

W razie uszkodzenia SQLite zatrzymać zapisy, zachować uszkodzony stan, osobno uzgodnić późniejsze koszty, dokumenty i kolejki przed awaryjnym przywróceniem. Nie usuwać WAL/SHM. Nie wykonywać pełnego VACUUM pod presją. Retencja 90 dni zdarzeń, 180 analiz, 730 odczytów i briefingów, 14 diagnostyki. Ledger i oceny trwałe. Dwie najnowsze zweryfikowane kopie oraz obecne i poprzednie stabilne wydanie to docelowy zestaw po zatwierdzonej rotacji. Zachować także znane dobre wydanie sprzed migracji do zamknięcia obserwacji. Nie przeprowadzano rotacji, pozostawiono kopię, próbę odtworzenia (569 MiB) i stare wydania. Brak zatwierdzonego zewnętrznego nośnika.

Obecne 10 GiB i 1 GiB RAM bez swap pozwalają na bieżący ruch pod nadzorem. Przed 4 GiB planować co najmniej 20 GiB przy zewnętrznej drugiej kopii i 2 GiB RAM. Rekomendacja 25–30 GiB i 2 GiB RAM wynika z 4 GiB danych, 8 GiB na dwie kopie, 4 GiB próby odtworzenia i zapasu na system, WAL, staging oraz inne usługi. Ponownie zmierzyć tempo wzrostu i cgroup po tygodniu. Sprzętu i limitów nie zmieniono.

### Okna kontroli

Na spójnej kopii po 14, 16 i 20 grudnia 2026 o 13:53 CET wykonać z katalogu wydania:

```sh
node scripts/quality-window.mjs PLIK 2026-12-13T12:52:48Z
node scripts/series-quality.mjs PLIK
```

Wybrać complete=true. JSONL obejmuje 24, 72 i 168 godzin. Porównać z analogicznym przedziałem kończącym się przed 12:49:49 UTC i docs/audit/*.csv. Koszt w nanoUSD. Dla kategorii dzielić n przez sumę n osobno dla wydarzeń, dokumentów i prób. Porównać udział rejected, publikacje, kompletność raportów i przyczyny w Operations. Nie zliczać kosztu batch wielokrotnie. events używa czasu źródła, groups ostatniej aktualizacji materiału, dokumenty i alerty czasu zapisu. Godzinowe zasoby to bajty danych, procent CPU, bajty cgroup i kolejka. Sprawdzić też memory.events, dziennik Guard, dbstat, foreign_key_check i przyrost kursora. unsupported to stan na moment odczytu. Pełne godziny i częściowe brzegi rozpatrywać osobno. Multi oznacza grupę wielu artykułów, nie dowodzi duplikatu. Dla każdego okna sprawdzić ręcznie co najmniej po 10 wybranych i odrzuconych kandydatów z różnych domen, wszystkie pilne alerty i briefingi względem dowodów, czasu, skutków i wcześniejszych wersji. Brakujące przypadki oznaczyć jako brak próby. Obserwacja użyteczności wymaga niezależnej kontroli. Nie wykonuje się w tym celu ponownych generacji.

## XII · P2-02 PARTIAL · bezpośredni kanał HTTPS Space.com
181/181, build TS OK. Dostawca przekierowuje feeds/all kodem 301 do HTTP. Bezpośredni adres HTTPS feeds.xml zwrócił 50 wpisów na Mikrusie. Nie osłabiono zasad przekierowań. O 13:56:12 w produkcji każda z 6 naprawionych pozycji 12.09 ma zgodną wartość, jeden dowód i relację OBSERVED_FOR.

## XIII · P2-02 i P2-05 PARTIAL · pozostałe migracje RSS

Po pełniejszym cyklu ujawniono cztery dalsze przekierowania. Zamiast poszerzać uprawnienia całych hostów, wpisano docelowe kanały HTTPS. Daily News Egypt, The Register, GitHub Blog oraz Niebezpiecznik zwróciły odpowiednio 10, 50, 10 i 15 wpisów w próbie adaptera z VPS. W ostatnim przypadku oryginalny serwer wskazał HTTP. Sprawdzono FeedBurner po HTTPS i domenę artykułu. Bez zmian mechanizmu sesji, modelu, bazy i migracji. 181/181 testów i kompilacja z TypeScript. O 18:34 CET kursor uzgodnienia osiągnął indeks 3, 51698 sprawdzonych wejść, 6 przywróconych.

## XIV · odbiór produkcji i ograniczenia

Wydanie fc78d20 uruchomiono o 13:59:29 CET, docelowe **21328c4671238cbeb376840264ee2121fb80cf77** o 18:35:31 CET. Obie zmiany po c4b7c89 obejmują tylko katalog kanałów i dokumentację. Nie zmieniano struktury bazy. Identyfikator potwierdzono po przełączeniu dowiązania. HTTPS / i /api/session 200, anonimowy /api/dashboard i lokalny /api/intelligence/operations 401. Po zmianie katalogu można też wrócić tylko do fc78d20, stosując powyższą procedurę z katalogiem releases/fc78d20138c463f650ea6af3385d31123a6a1266 jako punktem powrotu.

O 18:34 CET arXiv ML i Space.com bez błędu schedulera. Nowe cztery kanały zweryfikowano z katalogu wydania jako użytkownik usługi przed restartem, bez zapisu do produkcji. Nie skasowano zapisanych błędów ani nie przyspieszono odpytywania. Pierwsze planowe odczyty Daily News i Niebezpiecznika ok. 20:01 CET, pozostałych dwóch ok. 21:31 CET. Sprawdzić status.last, failures oraz domenę publikacji po odczycie. Nadal obserwować GDELT, IODA, Premium Times i archiwalny identyfikator fred. NVD i ISS bez bieżącego błędu. Brak dowodu pełnego pokrycia.

O 18:35:46 CET 43686 wydarzeń, 128359 encji, 97268 obserwacji wszystkich wersji, 97706 dowodów, 163303 relacje, 240 dokumentów. Kolejki KG i DX puste, bez nowych błędów zadań AI. Wszystkie 81 zadań DX bez błędu, także wstrzymane. Bieżące wersje i liczba różnych dowodów były równe w każdym z poniższych źródeł. Zakresy opisują skrajne okresy, nieciągłości nadal występują.

|Źródło|Bieżące|Zakres|Jednostki w bazie|
|---|---:|---|---|
|EIA v2|1175|14.12.2024–28.11.2026|MBBL, MBBL/D, %, BCF, MMCF|
|GIE AGSI|480|26.11–11.12.2026|%, TWh, GWh/day|
|GIE ALSI|4279|14.12.2024–11.12.2026|10³ m³/d, dtmi.lng, do potwierdzenia|
|UN Comtrade|7663|01.01.2025–01.10.2026|USD, kg, u|

Między początkowym pomiarem i 18:35 CET naturalny scheduler wykonał 6 prób za 0,00263223 USD. Dwie poprawne, jedna częściowa i trzy odrzucone (strefa czasowa, ucięcie, daty w batch). Odrzucone kosztowały 0,00164349 USD. Łącznie 124 próby i 0,06017616 USD bez rezerw. W zbiorze nowych dokumentów cztery streszczenia i jedna obserwacja, brak etykiety pełnej analizy. Brak nowych alertów wymaga sprawdzenia pominięć. To wczesny sygnał, bez podstaw do stwierdzenia sukcesu jakościowego. Zachować początek obserwacji silnika 12:52:48 UTC. Dla ostatnich zmian kanałów stosować 17:35:31 UTC.

Przed ostatnim restartem cgroup 447,9 MiB w tym ok. 263 MiB pamięci plikowej, CPU 239,34 s przez 16495 s (ok. 1,45% jednego rdzenia), zero OOM i samoczynnych restartów. Od 14:00 CET dziennik odnotował 35 wejść w stan presji CPU i 9 w stan presji pamięci. W trzech pełnych koszykach UTC 14–16 próbkowane odstępy presji pamięci wyniosły łącznie ok. 828 s, CPU 120 s. Licznik high 26245 nie oznacza tylu pauz. Kolejka 57 przed restartem zeszła do zera. Po 15 s nowego procesu 123 MiB nie jest miarą pracy ustalonej. Baza wg du 588 MiB, wolne 3136 MiB. Brak podstaw do ekstrapolacji po kilku godzinach. Stare kopie i pliki odtworzenia pozostały na VPS.

## Intelligence, Live Data & Visual Experience
Podstawa produkcyjna 21328c4. Moment przełączenia tej rewizji stanowi osobny punkt odniesienia dla pomiarów selekcji i jakości. Raport niedzielny z 13.12 zakończył się `finish_reason=length`, 4096 tokenów wyjściowych, 725 reasoning, koszt 0,00184545 USD. Dawne ponowienie było wyłączone w niedzielę z powodu rezerwy dla wieczornego briefingu. Nowa próba wymaga dostępnego kredytu automatycznego, rozliczonego rodzica, aktualnego terminu i odrębnej rezerwacji kosztu. Legenda w archiwum przedstawia zapisany wynik walidacji. Przy odtwarzaniu czasu historycznego skrypt `node scripts/weekly-revision.mjs PLIK 2026-12-13 --enqueue` uruchamia się jako użytkownik usługi. Bez `--enqueue` wykonuje wyłącznie odczyt. Wersja AI ma własny identyfikator i powiązanie z oryginałem.

Zmiany GUI obejmują pasek operacyjny, system kolorów, wykresy odczytów, aktualność, kompaktowe sekcje energetyki i morskie, nawigację priorytetu mapy, Feed, raporty i warstwę wyglądu grafu oraz Operations. Preferencje Masonry i wymiary zapytań grafu zachowano. Testy 183/183. Chromium 1440 × 900, 1920 × 1080 i emulacja iPhone 390 × 844. Sprawdzono wykres, panel morski, filtrowanie, dostęp anonimowy i nawigację do grafu. Kalibracja wizualna na odizolowanych danych. Limity usługi i OpenRouter według Quality & Reliability.

Rollback aplikacji przez atomową zmianę `current` na katalog wydania sprzed wdrożenia zapisany w `/opt/globalpulse/pre-live-visual-v030/previous`, ustawienie tego samego SHA jako GP_RELEASE i restart usługi. Zachować bieżącą bazę, koszty, kolejki i runtime credentials. Przywracanie pliku SQLite tylko w razie awarii bazy. Po cofnięciu sprawdzić HTTPS, 401 na API, raporty i ledger.

Po wdrożeniu pierwsze zlecenie odtwarzające zatrzymał limit okna automatycznego. Rewizja pozwala tygodniowemu ponowieniu przyspieszyć jeden kredyt z następnego wolnego okna automatycznego w ramach dotychczasowego limitu dwóch przyspieszeń na dobę. Powtórzenie nie obciąża puli briefingów ani Analyst. Test symuluje zajęte bieżące i poprzednie okna oraz zachowanie wieczornej puli i dostępności Analyst.

Kontrolowane wywołanie #130 do raportu z 13.12 zakończyło się HTTP 200 i `finish_reason=stop`. GPT-OSS zwrócił tablicę bez elementów w polu summary, wbrew kontraktowi. Walidator odrzucił dokument AI, koszt 0,00081639 USD. Publikacja lokalna i identyfikatory dowodów oryginału pozostały w archiwum. W kontrakcie weekly-v3 podsumowanie jest wymaganym obiektem z text i refs. Na granicy walidacji jest zamieniane na jednopozycyjną listę do renderowania. Pusta tabela, błędny typ lub brak dowodów nadal są odrzucane. Zdejmujemy odrzuconą próbę z głównego Feed i oznaczamy ją w historii. Nie wykonano trzeciego płatnego wywołania. Kontrakt v3 potwierdzono lokalnie na testach, wynik rzeczywistej generacji oceni kolejny zaplanowany raport.

### Odbiór wdrożenia 13.12.2026

Pierwsze przełączenie na 303235f o 21:10:51 CET. Po poprawce schedulera 94b6272 o 21:13:07. Produkcja **b6940f9260b3fde62e31defe8d03c1a2127aabc1** od 21:15:26. Zależności i systemd bez zmian. Zachowane wydanie sprzed aktualizacji 21328c4. Snapshot SQLite z aktywnego trybu WAL przez Online Backup API przeszedł `quick_check`, `integrity_check` i `foreign_key_check`. Zachowano wcześniejszą kopię z udanym odtworzeniem. Katalog nowej kopii to `pre-live-visual-v030`, ustawienia 0600. Bez usuwania kopii.

184/184 testy, build i TypeScript. Nowe regresje obejmują puste podsumowanie tygodniowe, ograniczenia budżetowe, święto giełdowe, datę transakcji i odczyty zerowe PortWatch. Chromium na 1440 × 900, 1920 × 1080 i emulowanym iPhonie 390 × 844. Sprawdzono wykres, wybór warstwy i filtrowanie, zapamiętanie układu, widoki AI i Graf, stany puste oraz dwa cykle odświeżania bez błędu JavaScript i poziomego przepełnienia. Zrzuty przedstawiają wdrożony build na danych testowych. Z produkcji potwierdzono HTTPS 200 i 401 bez sesji. Logowanie testowane na osobnym poświadczeniu w izolowanym środowisku.

Po ręcznym odblokowaniu najbliższego przebiegu dwóch zadań PortWatch produkcja zapisała 2071 portów w dobie 04.12 (1004 odczyty zerowe) i 28 tranzytów w dobie 06.12 (2 odczyty zerowe). Zapisano status udanego pobrania. Po odświeżeniu kolejka grafu miała 1906 wpisów o 21:16 CET, kolejka DX 0. Dostęp Coinbase do wszystkich pięciu par sprawdzony z nowego adaptera na Mikrusie. O 21:16 CET SQLite ok. 597 MiB, wolne ok. 1928 MiB podczas izolowanego testu odtworzenia, cgroup ok. 127 MiB po restarcie i zero restartów automatycznych. Te odczyty są krótką próbą. Po ostatnim wywołaniu miesięczny rejestr zawierał 130 prób i 0,06454215 USD, bez nierozliczonych rezerw. Łączny koszt pierwszego wywołania tygodniowego i ponowienia to 0,00266184 USD.

### Hotfix PortWatch · 14.12.2026

Wydanie 552b9ef przełączono na Mikrusie o 07:33:03 CET. Zapis identycznej migawki portu lub cieśniny aktualizuje tylko czas ważności, więc wpis ma ten sam rowid i zachowuje ewentualne oczekujące zadanie grafu. Nowe albo zmienione pomiary korzystają z dotychczasowej ścieżki kolejki. Odczyty zerowe są zachowane. Testy 185/185. Na migawkach skopiowanych do bazy w pamięci, z bieżącej produkcji odczytanej w trybie read-only, ponowienie partii 2099 migawek dało 2099 zadań w starym wydaniu i 0 w nowym. Po przełączeniu produkcja potwierdziła 2071 portów, 28 cieśnin, 1004 zer portowych i 2 zera dla cieśnin. Pozostałe zadania w kolejce zachowano. Wpływ na pamięć cgroup wymaga porównania kolejnych cykli. Brak migracji SQLite. W razie cofnięcia użyć poprzedniego symlinku i ustawień z /opt/globalpulse/pre-portwatch-dedupe-v030, restartując aplikację na bieżącej bazie.

## Kopie i rollback po optymalizacji Resource Guard

`scripts/capacity.py` raportuje miejsce przed wdrożeniem, poprzednie wydanie, powiązania kopii i odzysk fizycznych bloków uwzględniający hardlinki. Obróbka SQLite działa w osobnym prywatnym katalogu. Kopia jest akceptowana po integralności, próbie odtworzenia i porównaniu sumy, z manifestem `verified.json` i wynikiem `RESTORE PASS`. Udana próba sama sprząta swój katalog odtworzenia. Do rotacji starszego artefaktu wymagana jest zatwierdzona nazwa i dwie nowsze kopie zweryfikowane od nowa przez SHA-256. Szczegóły przełączenia, zachowania bazy przy rollbacku oraz pomiary znajdują się w [raporcie powdrożeniowym](post-audit-validation.md).
