# GlobalPulse v0.3.1.2 · Odbiór 16.12.2026

**CONDITIONAL GO dla pakietu podstawowego i ograniczonego, dziennego trybu obserwacyjnego jako oddzielnego etapu.** Pakiet `e103494689e914cf8d06210319fedc57bdebfdcb`, gałąź `feature/statistical-calibration-v0312`. Produkcja nadal na `a22f1ba939b3d6c9af095da3085e78ecc09864d7`, bez zmiany flag, limitów ani usługi. Pierwsze przełączenie może dotyczyć wyłącznie podstawy z nowym workerem wyłączonym. Kolejny etap wymaga pomiaru na aktualnych danych i przy rzeczywistej presji zasobowej. Obserwacja generuje przyszłe testy, więc pierwszy wynik z poprawnym PIT może powstać dopiero 235 dni po rejestracji. Nie przeprowadzano płatnych zapytań AI.

## Rozwiązane i otwarte blokery

Mamy działający zintegrowany silnik dzienny z rejestrem, planowaniem, niezmiennym alfa, walidacją po przyszłym oknie, monitorowaniem rewizji, odrębnymi flagami i widokiem. Raportuje współzmienność po preprocessingu, zachowuje dowody, pokazuje granice prób, reszty i ograniczenia. Rejestr sprawdza dowody co tydzień, zapisuje późniejszą ocenę kierunku na nowym oknie 48 dni oraz po 90 dniach sygnalizuje potrzebę dalszej walidacji. Monitoring kierunku ma charakter opisowy i nie wydaje kolejnego testu statystycznego.

| Funkcjonalność | Zaimplementowana | Zwalidowana | Gotowa do wdrożenia | Gotowa do aktywacji | Pozostałe warunki |
| --- | --- | --- | --- | --- | --- |
| Podstawa v0.3.1.2 | Tak | Migracja na rzeczywistej kopii, testy aplikacji i rollback na syntetycznej | **CONDITIONAL GO** | Po zgodzie | Preflight, świeża kopia, kontrola limitów i aktualnego PID |
| Ciągłe dane dzienne UTC | Tak | Kalibracja i rzeczywisty przesiew treningowy | **CONDITIONAL GO** | Warunkowo w trybie obserwacyjnym | Pomiar po podstawie na aktualnej bazie, warunki modelu w dłuższym horyzoncie |
| Dane tygodniowe | Prototyp offline | Moc poniżej progu | **NO GO** | Wyłączone | Rozdzielny profil modeli i prospektywny odbiór |
| Pozostałe częstotliwości | Istniejące statystyki opisowe | Bez nowego potwierdzenia | **INSUFFICIENT EVIDENCE** | Wyłączone dla Discovery | Kalendarze sesyjne i historia cykli |
| Tryb obserwacyjny | Tak | Worker, migracja, rejestr, API, GUI, regresja flag | **CONDITIONAL GO** | Po przejściu bramek dziennych | Akceptacja obciążenia rozgrzanego workera |
| Event Studies | Stary pilotaż Coinbase/BTC | Testy syntetyczne, bez realnego odbioru | **INSUFFICIENT EVIDENCE** | Wyłączone | Wymienność placebo, zdarzenia, wielokrotność |
| Nowa publikacja grafu | Zablokowana konstrukcyjnie | Istniejący łańcuch przechodzi regresję | **NO GO** | Wyłączona | Pochodzenie, kwalifikacja i aktualność wyników prospektywnych |
| Nowe dowody dla AI | Zablokowane konstrukcyjnie | Regresje istniejących pakietów i atrap | **NO GO** | Wyłączone | Niezależny odbiór grafu i całej nowej ścieżki |

## Realne dane i PIT

Archiwum `pre-v0311-rollout-20261215`, odcięcie 15.12 19:01:23 UTC, skompresowane 283 632 167 B i źródłowa SQLite 847 523 840 B. Zgodne oba SHA-256 z manifestem, SQLite quick_check `ok`. Kod kwalifikacji przeszedł wszystkie 6055 tożsamości stronicami bez budowania drugiego katalogu. Z 122 468 wierszy wejściowych wybrał 122 287 obserwacji PIT, 156 pomiarów z dodatkową wersją i 150 z połączoną rewizją. 2317 obserwacji nie ma zapisanego czasu dostępności i używa konserwatywnie czasu indeksacji. W dopuszczonych odczytach nie było uzupełnionych dat publikacji dowodu. Najświeższe metadane odczytano z produkcji wyłącznie do odczytu. Archiwum pozostaje osobną migawką.

| Częstotliwość | Tożsamości |
| --- | ---: |
| Dzienna | 4339 |
| Tygodniowa | 21 |
| Miesięczna | 495 |
| Kwartalna | 18 |
| Roczna | 677 |
| Migawki i zdarzenia | 505 |

Długość historii układa się następująco 5679 poniżej 30, 38 w przedziale 30–59, 80 w 60–107, 93 w 108–199, 69 w 200–419 i 96 z co najmniej 420 okresami. Są 34 niezweryfikowane kalendarze rynkowe i 4 serie NYSE. Do dziennej metody weszło 10 serii z pełnym PIT w oknie treningowym. Odmowy objęły 4200 z niedostateczną liczbą okresów, 90 za starych przy odcięciu, 1754 poza zakresem metody i 1 z luką lub spóźnioną dostępnością. Z wszystkich 45 par różnych encji przesiew wskazał 12 kandydatów, 16 efektów zbyt słabych oraz 17 par bez wystarczającej wariancji lub stopni swobody. Katalog nie wykazał zarejestrowanych jawnych czynników kontrolnych dla tego zakresu. Kalendarze sesyjne i UTC pozostają rozdzielone.

W archiwum nominalnie istnieje 4558 par z nakładającymi się ciągami o długości co najmniej 420 okresów, lecz próbka 100 par dała 100 odmów PIT na treningu retrospektywnym. Archiwum zawiera backfill, którego nie można przenieść przed chwilę dostępności. Liczba prospektywnych wyników w kopii jest nadal zerowa. Liczba kandydatów nie jest liczbą rzeczywistych odkryć.

## Finalna kalibracja

[Protokół i wyniki](v0312-calibration-report.md). Conditional t i alokacja dyadyczna kontrolują lifetime FWER 5% pod założeniem poprawnych warunkowo wartości p. W trzech scenariuszach silnych przy 420 okresach uzyskano 238/256, 229/256 i 231/256 i wynik utrzymał się do indeksu 1 000 001. W modelu o grubych ogonach silny efekt przeszedł w 102/256. Kontrola jakości pozwala odmówić, a dokładność rozkładu t poza zadeklarowanym modelem pozostaje niepotwierdzona. Tygodniowy wynik od indeksu 2049 to 188/256. Krótszy zakres dzienny ma obiecujące wyniki w wybranych symulacjach, bez pokrycia całej bramki i bez aktywacji.

192 strumienie po 2056 pozycji, ze wspólnym zestawem ustalonych treningów i niezależnym losowaniem przyszłych prób, dały 0/192 fałszywych akceptacji przy wszystkich hipotezach zerowych i 0/192 w strumieniu mieszanym. Górna granica 95% Wilsona 1,96% w obu, empiryczny FDR strumienia mieszanego 0%. W pełni zerowy strumień objął 10 752 potwierdzenia po przesiewie. W strumieniach mieszanych wykryto 1356/1536 późnych silnych efektów. Wyniki opisują warunkowy eksperyment na danych syntetycznych.

Miesięczne, kwartalne i roczne szeregi zachowują metody opisowe. Przykład selektywnego wydłużenia do 10 lat dla 25 miesięcznych szeregów to około 2400 dodatkowych pomiarów. Przy założonych 4–12 KiB na pomiar z indeksem i pochodzeniem koszt wyniósłby około 9–28 MiB. To scenariusz planistyczny do pomiaru na konkretnej strukturze, bez zmiany retencji.

## Rejestr, wydajność i rollback

Włączenie `GP_ADVANCED_STATISTICS=1` przy dynamicznym katalogu uruchamia tylko dzienny tryb obserwacyjny. Wyłączenie zatrzymuje obliczenia bez kasowania rezerwacji. Atomowy zapis jednego uporządkowanego klucza pary, indeksu, alfa, cutoffów i modelu odbywa się w SQLite. Współbieżne połączenia dostają jeden indeks. Restart pozostawia kandydatowi oryginalny termin, nawet jeśli usługa uruchomi się po nim. Limit to 128 oczekujących i 1024 łącznych rezerwacji, jeden krok co najmniej co 15 sekund i nowe pary co najmniej co 15 minut, z rotacją i ograniczeniem odczytów. Współdzielimy istniejącego Workera i Resource Guard. Wygaszenie potwierdzenia jest osobną decyzją, a monitoring nie przydziela alfa drugi raz.

- Na rzeczywistej kopii odczyt przy 12% CPU z limitem 128 MiB i I/O 4 MiB/s. 45,89 s wall, 5,48 s CPU, 93,63 MiB szczytu RSS. P95 profilu 25,13 ms, 0 nowych bajtów SQLite w odczycie.
- Dwie migracje potwierdziły identyczne SHA-256 122 468 obserwacji, 123 342 dowodów, 153 wpisów ledgera, 19 stanów metod i 7 wpisów stanu grafu. Nowy kursor katalogu pojawił się addytywnie. Przyrost 180 224 B, celowany integrity_check i FK nowych tabel poprawne. Na syntetycznej bazie pełny integrity_check i FK poprawne. Powrót do `a22f1ba` na tej samej syntetycznej bazie zachował rejestr i zwrócił stare API z katalogiem włączonym i nową analizą wyłączoną.
- Równoległe żądania Cloud na uruchomionej aplikacji z osobnym workerem, 40 odczytów na trasę i ekran, 4 klienty. P95 7,73–16,92 ms dla Discovery, 35,60–45,47 ms dla szczegółów pary, 5,16–5,60 ms dla katalogu, 8,60–9,11 ms dla Knowledge Operations. Zimne szczegóły pary 42,22 ms, odpowiedź około 95 kB przed kompresją. Po rozpakowaniu finalnego archiwum osobny test pakietu dał p95 szczegółów 48,29–48,48 ms i p95 przeglądu Discovery 8,06–23,73 ms, po 40 odczytów na trasę i ekran. Chromium 1440 × 900 i 390 × 844 przeszedł z autoryzacją i dwiema seriami diagnostycznymi, bez poziomego przewijania. RSS procesu na końcu krótkiego pomiaru około 169 MiB. Syntetyczny pomiar nie zastępuje testu rozgrzanej instancji na Mikrusie. Nie uruchomiono drugiej pełnej usługi na VPS ze względu na koszt mierzonego procesu, jego zalecany dodatkowy limit 160 MiB i istniejącą presję hosta.
- Node 245/245, Python 2/2, porównanie SciPy, TS i build. Testy briefingów po korekcie opróżniania partii nadal weryfikują tryb LLM, właściwy dowód, pulę, liczbę wywołań i deterministyczne zachowanie lokalnej próby. Bez zmian progów ani ilości kwalifikujących się danych testowych.
- Użycie dodatkowego katalogu testowego przed sprzątaniem 849 129 472 B, po 28 672 B. Odzysk z artefaktów 849 100 800 B (809,77 MiB). Usunięto tylko własne odtworzenie i pakiety skryptów po zamknięciu jednostek i kontroli otwartych plików. Źródłowe archiwum, produkcja, wydania i krótkie logi pozostały.

## Bezpieczeństwo Mikrusa i wieczorny preflight

16.12 06:37–06:52 CET ten sam PID 3115103, 0 restartów i OOM; `memory.high` pozostało 16 438, `memory.max` i `oom_kill` 0. Z 339,23 do 333,36 MiB użycia cgroup, RSS 230,59 do 228,31 MiB, MemAvailable 478 do 480 MiB. Chwilowe PSI hosta nadal wysokie, końcowe avg60 CPU some 48,26%, pamięć full 11,49%, I/O full 9,62%. Pomiar początkowy miał odpowiednio 44,42%, 10,55% i 13,28%. Nie przypisujemy zmian próbie ani nowej wersji. Produkcja miała 5163 wpisy katalogu i 781 profili, kolejka profilowania 4083, KG i DX po 0 w odczycie startowym. SQLite 926 384 128 B plus WAL 1 MiB i SHM 64 KiB. Wolna przestrzeń przed startem 2385 MiB, najniższy pomiar po odtworzeniu 1573 MiB i po sprzątaniu 2 497 884 160 B (2382,17 MiB). Limity efektywne 448/512 MiB, CPU 70%, dotychczasowe progi 2048/1792 MiB i AI 1 USD/48 dziennie.

1. Po zgodzie potwierdzić PID, aktywny commit, świeży `memory.events` i PSI, `MemAvailable`, stan kolejek i wolne miejsce. Zarezerwować minimum 1500 MiB po backupie, pakiecie, migracji i spodziewanym wzroście. Plik zapasowy pakować w zatwierdzonej ścieżce i nie zatrzymywać produkcji do przygotowania stabilnego backupu SQLite Backup API.
2. Zweryfikować backup i jego SHA-256, odczyt SQLite oraz zachować bezpieczną kopię bieżących ustawień, aktywnego symlinka, wydania i manifest aplikacji. Jeśli nowej kopii nie da się zweryfikować przy wymaganej rezerwie na Mikrusie, użyć możliwości w autoryzowanym środowisku albo wstrzymać przełączenie. Nie używać zwykłego kopiowania żywej bazy.
3. Przygotować odrębny katalog wydania. Po `sha256sum -c` sprawdzić `REVISION`, zależności lockfile i wygenerowany katalog `reference` z dotychczasowego zatwierdzonego wydania. Pakiet nie zawiera zależności, danych ani poświadczeń. Pliki referencyjne zachować identyczne. Kopia i odtwarzanie według polityki v0.3.1.1.
4. Najpierw podstawa z obecnymi ustawieniami katalogu i AI. `GP_ADVANCED_STATISTICS=0`, `GP_EVENT_STUDIES=0`, `GP_STATISTICAL_PUBLICATION=0`, `GP_AI_STATISTICAL_EVIDENCE=0`. Sprawdzić usługę, HTTPS, 401 bez sesji, version/REVISION, stabilność bindów, SQLite, ledger i kursory oraz kontrolę kosztów. Następnie osobno rozważyć `GP_ADVANCED_STATISTICS=1` wyłącznie dla obserwacji dziennej, po sprawdzeniu zasobów rozgrzanej podstawy.
5. Przy regresji pracy Discovery pozostawić dotychczasowy pakiet i wyłączyć jedną flagę. Przy błędach integralności, braku dostępności, OOM lub narastającej presji wykonać rollback do `a22f1ba` i ustawień z preflightu. Zachować bieżącą SQLite, ledger, kursory oraz rejestr. Odtworzenie starszej kopii dopiero przy uszkodzeniu bazy. Przed przełączeniem sprawdzić gotowość starej aplikacji na tych samych danych.
6. Po 24 h sprawdzić RSS, przyrost `memory.high`, PSI, API, kolejki, katalog i rejestr. Po 72 h porównać obciążenie i rosnący rozmiar, objęte domeny oraz odmowy. Po 7 dniach sprawdzić profile stabilności i rozkład napływu nowych obserwacji. Docelowo po terminach pierwszych prób porównać rzeczywiste odmowy, rewizje, kierunek efektów i koszty, przed decyzją o publikacji.

## Manifest pakietu

Plik `globalpulse-e103494689e914cf8d06210319fedc57bdebfdcb.tgz`, 591 879 B, SHA-256 `704c4f05f66ab7c70dd21c48b73ddc8e9352cdc18a5fb8c58178f125d4b7f916`. Budowa z drzewa dokładnego commita przez `scripts/v0312-package.sh`. Commit dokumentacyjny po tym pakiecie nie zmienia kodu. Produkcyjnego wdrożenia ani restartu nie wykonano.
