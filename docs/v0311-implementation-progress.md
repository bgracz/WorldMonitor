# v0.3.1.1 · Analytical Quality & Reliability

Gałąź `feature/analytical-quality-reliability-v0311`. Punkt wyjścia to produkcja `9414fd2` i dokumentacja audytowa `72a975c`. Wdrożenie wymaga końcowej zgody administratora.

## Punkt odniesienia · 15.12.2026 13:02:40 CET

Mikrus MCP, host d141. Wersja v0.3.1 i pięć flag aktywnych. RAM cgroup 460918784 B (MemoryHigh 448 MiB, MemoryMax 512 MiB), CPU 70% rdzenia, zero automatycznych restartów. Wolny dysk 2767 MiB, SQLite 818745344 B, WAL 1048576 B. Kolejki graf / DX 108 / 0. 120801 obserwacji, ledger 153. Twarde limity 2048 MiB danych / 1792 MiB SQLite. Dane i ustawienia pozostają bez zmian.

## A1 · PortWatch

Dwa pojedyncze zapytania diagnostyczne (po jednym dla tego samego publicznego zapytania portów i cieśnin, bez backfillu) zwróciły HTTP 200 z kopertą ArcGIS `error.code=429`. Dostawca raportował limit 6000 jednostek/min i Retry after 60 sec. Parser odrzucał brak features jako zmianę schematu. Odróżniono 429, błąd ArcGIS, nieprawidłowe rekordy, niepełną stronę i niespójny identyfikator/okres/miarę. Wszystkie ścieżki PortWatch rozpoznają kopertę. Wspólny scheduler respektuje przerwę między adapterami, DX zachowuje trwały backoff i kursory. Próba nie ustala przyczyny wcześniejszych pojedynczych błędów ani zgodności pełnej odpowiedzi w chwili limitu. Brak kolejnych prób dostawcy. Testy `node --test server/data.test.mjs`: 20/20.

Następny krok: A2 kontrakt modelu i ponowienia offline, następnie A3–A5. B, D, E i F pozostają otwarte. Produkcja, Compute Lab, limity i koszt testów AI bez zmian.

## A2 · kontrakt i ponowienia offline

Schemat dostawcy i walidator korzystają ze wspólnych granic tablic i długości. Chronione ponowienie zachowuje przyczynę, korzysta z osobnej wersji kontraktu, mniejszej liczby dowodów, maksymalnie jednego punktu na sekcję i instrukcji odpowiedniej do błędu. Dotychczasowy Budget Guard i lokalna walidacja twierdzeń pozostają aktywne. Pełne `npm test`: 217/217, w tym ponowienie po restarcie i miesięczna symulacja. Brak zapytań modelu. Zgodność słownika schematu z rzeczywistym dostawcą i cel 90% wymagają późniejszej obserwacji. Kolejny krok: A3/A4, ograniczenie kosztu pomiarów grafu i rozbicie przestrzeni.

## A3/A4 · pomiary zasobów

Pełny rozkład dowodów grafu odświeża się co 30 minut tylko przy pustej kolejce i zgodzie Guard na pracę w tle. Liczniki lekkie nadal aktualizują się normalnie. Jeden odczyt agregatów SQLite zastępuje dwa skany dbstat. Podział stron według kategorii jest zapisywany w dotychczasowych metrykach maksymalnie co sześć godzin, po zgodzie Guard. GUI pokazuje czas pomiaru. Migawki odróżniają wielkość indeksów od tabel. Nie przypisujemy bajtów kursorom backfillu bez pomiaru. Dane grafu, harmonogram retencji i limity bez zmian. Testy aplikacji 218/218 i build TypeScript/Vite przechodzą. Pomiar produkcyjny po aktualizacji nie został wykonany. Kolejny krok: A5.

## A5 · diagnostyka jakości

Mikrus: rejestr bazowy EU FSF miał 1850 pozycji, OFAC 10146, a dx_changes zero rekordów. Integracja świadomie indeksuje udokumentowane zmiany po bazowym imporcie, więc nie wygenerowano sztucznych zdarzeń ani krawędzi Sankcje. Sześć zadań AGSI ma ręczny hold tylko dla historii, 24 ENTSO-E pozostają w pauzie. Stary wpis statusu `fred` miał jedną porażkę i żadnego sukcesu, bieżące źródła mają ID poszczególnych szeregów. Nie usuwano historycznego statusu ani nie zmieniano poprawnych adapterów na podstawie wpisu bez zachowanej odpowiedzi.

Jedno zadanie cluster nadal miało started 08:00:15 UTC przy kolejnych udanych zadaniach. Agent odzyskuje wygasłe wykonania cluster pod własną blokadą tick, ponawia spod zachowanego kursora i po trzech wykonaniach oznacza błąd. Inne rodzaje zadań pozostają poza tym odzyskiem. Nowe rewizje pomiarów otrzymują REVISES do starszego odczytu, zachowane historyczne krawędzie zostają w bazie. Etykieta nowego węzła zawiera serię, okres i wartość. Testy aplikacji 218/218 i build. Następny krok: B1–B4, trwały katalog z kursorem i kolejką dirty.

## B · pierwszy przebieg katalogu

`GP_DYNAMIC_STATISTICS=1` udostępnia addytywny katalog SQLite, zachowując klucze serii v0.3.1. Kursor odkrywa źródłową tabelę obserwacji po rowid, do 96 wierszy na partię. Wyzwalacze współdzielą kolejkę dirty dla tej samej tożsamości. Worker rozdziela partie bieżące, skan historii i profilowanie. Profil zawiera pokrycie, rewizje, zakres i decyzje według metod. Niezweryfikowane kalendarze rynkowe nie imputują braków. Dodatkowe metody mają jawny stan PENDING. Interfejs katalogu ma wyszukiwanie i paginację, a stan istniejących endpointów pozostaje kompatybilny przy wyłączonej fladze.

Testy aplikacji 219/219, TypeScript/Vite przechodzą. Pozostają test danych produkcyjnych na kopii, pełna historia profili, rankingi i wykresy B5 oraz pomiar tempa. Wyłączenie flagi usuwa tylko wyzwalacze zapisu dirty, pozostawiając stan i wyniki. Przed rollbackiem binariów do v0.3.1 należy zdjąć wyzwalacze w tej samej procedurze. Kolejny krok D1/D2, deterministyczna matematyka z walidacją czasową.

## D1/D2 · metody w izolacji

`server/statistics/dependence.mjs` liczy Pearson i Spearman z uwzględnieniem remisów, zmiany względem poprzedniego kanonicznego okresu i przesunięcia −1/0/+1. Wymaga dwóch oddzielnych migawek PIT, nie interpoluje luk. Każde okno wymaga sześciu pełnych bloków po osiem pomiarów. 999 deterministycznych permutacji bloków służy wyłącznie warunkowej ocenie istotności przy przybliżonej wymienności bloków. Kontrola dynamiki i zależności czasowej odrzuca zbyt niestabilne okna. Benjamini–Yekutieli obejmuje sześć testów jednej izolowanej pary, z p=1 dla nietestowalnych przypadków. Walidacja chronologiczna stosuje korektę Bonferroniego oraz zgodność kierunku i stabilność w oknach kroczących. Brak skalibrowanego przedziału ufności. Nie ma globalnej kontroli kolejnych rodzin i nic nie jest publikowane na podstawie tych funkcji.

5/5 testów syntetycznych. Pearson sprawdzony z Python statistics.correlation. Sprawdzono dodatni i ujemny efekt z opóźnieniem, trendy pozorne, zmianę reżimu, brak okresów, konflikt częstotliwości, daty dostępności, duplikaty, autokorelację i brak wariancji. Kod nie jest podpięty do produkcyjnego workera. Następny krok D3/D4: zaprojektować trwałe rodziny kandydatów oraz korektę na poziomie tej kolejki przed jakąkolwiek publikacją.

## E3/E5 · selekcja i briefing

Pakiet rozróżnia błąd przygotowania, brak dowodów, niepełny materiał i brak nowej wartości. Istotna zmiana w grupie z wiarygodnym, świeżym doniesieniem może wejść do istniejącej puli bez wyniku liczbowego. Ręczne pytanie z dopasowanymi faktami nie wymaga sztucznej anomalii. Zachowano budżet, selekcję priorytetu oraz walidację po stronie aplikacji. Lokalne NWS bez udokumentowanej skali przekrojowej traci 24 punkty, nadal może znaleźć się w raporcie. Testy `npm test`: 225/225, offline. Pozostają pakiety publikowanych zależności, widoki faktów i metryki wykorzystania dowodów. Następny krok: D3/D4 kolejka i rodziny testów, a po niej D5–D8 oraz E1/E2/E4/E6.

## D3–D8 · kolejka i event study, częściowy odbiór

Flaga `GP_ADVANCED_STATISTICS=1` przy aktywnym katalogu włącza pracę na istniejącym workerze tylko przy pustej kolejce grafu, zgodzie Guard i dysku poniżej ostrzeżenia. Planner zapisuje kursor oraz rodzinę do dwóch par przed obliczeniami. Kandydatów wybiera z ograniczonej strony o wspólnej częstotliwości i nakładających się zakresach, z rotacją i preferencją innych domen. SQLite wznawia rozpoczętą rodzinę. Po ukończeniu korekta obejmuje również przypadki bez wyliczonego p-value. Pierwszy widok pokazuje prawdziwe stany par i rodzin. Nie ma jeszcze pełnego pokrycia katalogu, priorytetów grafowych, korekty między rodzinami ani publikacji relacji. Wyniki pozostają w oddzielnych tabelach. Flagi domyślnie wyłączone.

`studyEvent()` zgłasza empiryczną zmianę względem benchmarku. Wymaga wiarygodnego zdarzenia, czasu dostępności, zgodnych odczytów i jawnej listy czasów zdarzeń nakładających się. Oddziela estymację sprzed zdarzenia, rozłączne okna placebo i późniejszy efekt. Funkcja jest sprawdzona na izolowanych danych i nie jest zintegrowana z workerem ani AI. Oblicza wynik odkrycia bez publikacji związku przyczynowego.

Testy końcowego checkpointu: 227/227 Node, 2/2 Python, TypeScript/Vite, git diff --check. Bez prób płatnych. Powrót do pracy: zweryfikować kompletność i tempo planera na odtworzonej kopii SQLite, domknąć historię i UX katalogu, globalną strategię rodzin i event studies, potem wersjonowany zapis dowodów w grafie i E2/E4/E6. Oddzielnie przeprowadzić odbiór migracji, rollbacku, zasobów i GUI. Wydanie [NO GO](v0311-release-report.md). Produkcja pozostaje `9414fd2`.

## Wznowienie · katalog i próba odtworzenia

15.12.2026 o 13:29:58 CET Mikrus nadal `9414fd2`, CPU 70%, MemoryMax 512 MiB, 0 restartów, 2766 MiB wolnych. Po sprawdzeniu miejsca uruchomiono prywatną jednostkę `gp-v0311-restore-review` z istniejącej kopii `pre-v031-acceptance`. Zweryfikowany manifest SHA-256, kopia robocza ok. 689 MiB, pomiar przy 20% CPU, 170 MiB i ograniczeniu I/O 4 MiB/s. Nie uruchomiono aplikacji ani połączeń AI. Pełen wynik jest jeszcze w toku. Skrypt `scripts/v0311-acceptance.mjs` porównuje skróty chronionych rekordów, kwalifikuje katalog, sprawdza FK, integralność i krok wycofania wyzwalaczy.

Naprawiono zdublowany blok handlera API statystyk. Dodano jawny kalendarz NYSE dla istniejącego zakresu 2026–2027 i nie imputuje się braków w nieudokumentowanych latach. Profil ma trwałą, dzienną historię zmian i widok metod. Katalog ma sortowanie nazw, historii i pokrycia, filtr metody/statusu i przyrost. Testy statystyki 9/9 i build przechodzą. Następny krok: korekta między rodzinami, sprawiedliwy planer i wynik próby kopii. Nadal bez wdrożenia.

## D3/D4 · rotacja partnerów i korekta między rodzinami

Każda zatwierdzona rodzina otrzymuje trwały numer przed obliczeniami. Lokalna korekta obejmuje wszystkie sześć testów na parę, w tym testy niewykonane. Reguła między rodzinami wydaje `0,05/(k(k+1))` na rodzinę `k`, a w niej wymaga korekty Bonferroniego dla obu prób. Suma nominalnych budżetów wynosi maksymalnie 0,05 pod warunkiem poprawnej kalibracji p-value. Obecne p-value oparte na permutacjach bloków zależą od założeń o procesie i rozdzielczości testu. Późniejsze rodziny mogą pozostać nierozstrzygnięte przy tej rozdzielczości. Nie przedstawiamy ich jako odkryć. Rodziny bez rezerwacji nie przechodzą kwalifikacji publikacji.

Osobny trwały kursor partnera dla każdej serii umożliwia przejście dalej niż pierwsza strona kandydatów. Planer nadal preferuje partnera z innej domeny obok pary eksploracyjnej. Testy zależności 8/8. Następny krok: dokument dowodowy i ograniczona publikacja do grafu oraz odbiór planera na kopii.

## D6 · wersjonowany zapis dowodów

`GP_STATISTICAL_PUBLICATION` pozwala workerowi zapisać osobny węzeł ustalenia w grafie i dwie krawędzie `STATISTICAL_ASSOCIATION`. W tym samym zatwierdzeniu SQLite rejestr zapisuje rodzinę, parę, metodę, opóźnienie, wersję i dokładny zestaw identyfikatorów dowodów. Wymaga przejścia korekty globalnej oraz dostępności wszystkich dowodów w czasie odcięcia. Odczyt bieżący pomija wpisy z niedostępnymi dowodami lub krawędziami, zachowując historię rejestru. Flaga domyślnie wyłączona. 9/9 testów zależności, w tym idempotencja, FK i dowód z przyszłości. Następny krok: szczegóły pary w API i GUI, selekcja dowodów dla AI oraz kolejka badań zdarzeń.

## D5/D7 · worker badań zdarzeń i szczegóły pary

`GP_EVENT_STUDIES=1` uruchamia ograniczoną kolejkę na tym samym workerze pod kontrolą Guard. Kursor i oczekiwanie na koniec okna są trwałe. Pierwszy obsługiwany zakres obejmuje dzienne szeregi USD Coinbase z BTC jako benchmarkiem. Wymaga oficjalnego dowodu ze sprawdzonym czasem, jawnej relacji do konkretnego instrumentu i danych dostępnych przed zdarzeniem. Do oceny używa dotychczasowego testu placebo. Rezultaty zachowują status eksploracyjny i nie trafiają jako relacje zwalidowane do grafu ani do AI. Brak takich zdarzeń w bazie jest prawidłowym stanem kolejki. Odbiór na kilku rodzajach rzeczywistych zdarzeń pozostaje otwarty.

Statistical Discovery pokazuje stany par i rodzin, pokrycie rotacji, liczbę publikacji i kolejkę event studies. Szczegóły pary udostępniają oba szeregi na własnych osiach, granicę próby, wyniki walidacji, korektę, liczbę dowodów i linki do dostępnych źródeł. 19/19 testów statystyki/zależności, TypeScript/Vite i sprawdzenie diff. Następny krok: integracja gotowych dowodów z Reasoning Packet i pomiary użycia w AI.

Na odtworzonej kopii ze stanu sprzed v0.3.1 katalog odkrył 6028/6028 rzeczywistych tożsamości 113 110 pomiarów. Wyniki profili: 31 READY, 491 LIMITED, 4309 INSUFFICIENT_HISTORY, 40 DATA_QUALITY_ISSUE, 1157 UNSUPPORTED. 1179 stron odkrywania, 60,78 s wall dla skanowania, 341,47 s wall dla skanowania i profilowania przy limitowanym I/O, 9,82 s czasu CPU, 80,94 MiB szczyt RSS, przyrost SQLite 17,75 MiB. p95 odczytu funkcji endpointu 102,21 ms w 16 sekwencyjnych próbach. Pomiary nie obejmują ruchu HTTP ani finalnego kodu workera. Sprawdzenie integralności kopii trwa.

## E2/E4/E6 · dowody w Reasoning Packet i AI Operations

`GP_AI_STATISTICAL_EVIDENCE` przy aktywnej publikacji i kontrakcie strukturalnym pozwala na maksymalnie dwa świeże, zwalidowane wyniki w pakiecie. Wybór dla analizy i AI Analyst zależy od podmiotu lub pytania. Briefingi mogą korzystać z szerszego pokrycia. Obliczenia nie są przekazywane modelowi do poprawiania. Operacja kontraktu `facts-v3` wskazuje identyfikator gotowego wyniku, a aplikacja renderuje metodę, współczynnik z próby walidacyjnej, okres, przesunięcie i liczebność. Ustalenie ma przejście do grafu. Brak wyniku jawnie opisano w briefingu. Odczyty pakietów działają bez nowych wywołań modelu.

AI Operations liczy odwołania w zaakceptowanych sekcjach, rozróżnia pomiary i zwalidowane powiązania, pokazuje hipotezy i zachowane powody pominięcia. Pokrycie telemetrii widoczne osobno, bez retroaktywnego przypisywania wyniku historycznym odpowiedziom. Pełny zestaw Node przechodził 232/232 przed dodaniem testu renderowania. Następny krok: odbiór planera i GUI, izolowana migracja finalnej rewizji, końcowy raport.

## B/D · wydajność i trwała rotacja

Priorytet aktualizacji świeżo zmienionych szeregów naprzemiennie z profilowaniem historycznym. Osobna, trwała kolejka agreguje zmiany dla tej samej serii. Diagnostyka odrzuconych testów zachowuje próbkę dowodów i pierwotne liczebności. Pełne identyfikatory pozostają przy wynikach, które przeszły walidację. Test 26 szeregów po kolejnych symulowanych restartach sprawdził przetworzenie wszystkich kotwic i 25 partnerów pierwszej kotwicy, w tym spoza pierwszej strony. 20/20 testów statystyki. Pierwsza próba odtworzenia zakończyła się `CATALOG AND RESTORE PASS` z zachowaniem skrótów chronionych rekordów i pełną kontrolą SQLite. Następny krok: odbiór finalnych migracji i planera na tej samej izolowanej kopii oraz GUI i HTTP na kontrolowanej instancji.

## D · oddzielenie próby i jawny limit rozdzielczości

Wersja `paired-differences-block-permutation-v2` zostawia odstęp jednego bloku między historią odkrywania a walidacją i pokazuje jego granice w szczegółach. Katalog sprawdza jeszcze przed planowaniem minimalną długość okna i zgodność częstości. Przy 730 dniach historia miesięczna i tygodniowa zasadniczo nie daje 108 okresów potrzebnych w tym wariancie. Przy małym budżecie alfa wynik otrzymuje osobne `permutation-resolution`. Włączanie publikacji zależy od oceny metodologicznej tej rozdzielczości i kalibracji na wymagających przykładach. 20/20 testów katalogu i zależności.

Playwright/Chromium w 1440×900 i 390×844, izolowany serwer Express i dane testowe. Sprawdzono rzeczywiste logowanie, 401 bez sesji, HTTP 400 dla złego parametru, filtr katalogu, historię profilu, wykres oraz szczegóły próby walidacyjnej. Bez przepełnienia w poziomie i bez błędów JS. W każdej szerokości osiem odczytów HTTP, mediana 7,38 / 5,01 ms, maksimum 12,16 / 6,70 ms. To próba funkcjonalna, z której nie wnioskujemy o p95 Mikrusa.

## D7 · historia pracy Statistical Discovery

Zamknięcie rodziny zatwierdza w tej samej transakcji dzienny agregat par, rzeczywiście obliczonych testów i wyników, w tym niedostatecznej historii i rozdzielczości. GUI pokazuje ostatnie 30 zachowanych dni. Rodziny bez wcześniejszego pomiaru nie otrzymują wstecznie zer. 20/20 testów katalogu/zależności. Następny krok: odbiór limitów API, odtworzenia i wycofania po pełnym zestawie zmian.

## F · odbiór ponownego odtworzenia i HTTP

O 18:37 CET potwierdzono produkcję `9414fd2`, 305,9 MiB cgroup, CPUQuota 70%, MemoryHigh/Max 448/512 MiB, 0 restartów i OOM kill. SQLite 803,9 MiB, wal 1,10 MiB, wolne 2030 MiB z kopią roboczą. Powtórna próba rejestru zakończyła się błędem braku referencji w pakiecie testowym. Wznowiono z istniejącym plikiem referencyjnym i tymi samymi limitami. Podłączono kolejny test HTTP i rollbacku w `gp-v0311-http-review` po zaliczeniu `gp-v0311-final-retry`. Nie użyto produkcyjnych poświadczeń i nie uruchomiono źródeł. Test HTTP ma oddzielny limit 256 MiB i CPU 25%.

W zbiorze referencyjnym porównano Pearson i Spearman z SciPy, w tym remisy rang. Test kontraktu `facts-v3` przechodzi pełne lokalne renderowanie i walidację cytatu odwołującego się do okresu walidacji. Świeża kopia dla rollout potrzebuje ok. 804 MiB plus WAL i zapas. Przy 2030 MiB wolnych nowa pełna kopia naruszyłaby próg rezerwy 1500 MiB. Żadnej kopii nie usuwano. Następny krok: zebrać wyniki obu jednostek, wyjaśnić ewentualne regresje oraz zapisać osobne decyzje dla rollout A/B, odkrywania i publikacji.

## F/B · rzeczywista rotacja i optymalizacja odczytów

Na odtworzeniu druga próba zakwalifikowała wstępnie 19 serii i w 48 symulowanych godzinach zaplanowała wszystkie 19. Zakończyło się 158 rodzin i 225 prób par, wszystkie nierozstrzygnięte. Planer z poprzedniego checkpointu zużył 5,46 s CPU i 38,40 s wall przy 20% CPU i I/O po 4 MiB/s. Nowszy wariant dodaje odstęp między próbami, dlatego tej liczby nie traktujemy jako pomiaru dla nowej metody. Próba ponownego profilowania wykazała 16 READY, 506 LIMITED i p95 595,81 ms funkcji katalogu pod obciążeniem I/O. To spowodowało dodanie wspólnej 15-sekundowej migawki agregatów, deduplikacji HTTP w cache ograniczonym do ośmiu wpisów i indeksu sortowania domyślnego. Potrzebny ponowny pomiar zimnego i ciepłego odczytu.

Dwie niezależne kolumny w widoku statystycznym ograniczają puste miejsce pod niskimi panelami. Po tej zmianie ponowna emulacja w 1440×900 i 390×844 przeszła bez przepełnienia. 20/20 ukierunkowanych testów i build.

## B2 · profil także dla serii niekwalifikowanych

Rejestr zachowuje datę pierwszego i ostatniego okresu, rewizje, liczebność oraz pokrycie także wtedy, gdy częstotliwość nie kwalifikuje się do metod. Dla rocznych okresów spodziewaną liczbę wyznacza kalendarz roczny. GUI pokazuje okresy, geografię i miary opisowe, w tym odchylenie standardowe próbki. Zmiana wersji profilu powoduje stopniową aktualizację pod kontrolą istniejącej kolejki. Testy statystyki/zależności 20/20 i build. Następny krok: wyniki HTTP, wycofania i cache na Mikrusie.

Test integracyjny sprawdza publikację, włączenie i wyłączenie flagi Reasoning Packet, dobór według encji i ten sam identyfikator dowodu w briefingu. Testy zależności 11/11. Ponowny test HTTP po dodaniu cache został ustawiony w kolejce za testem wycofania na Mikrusie. Próby pracują na tym samym katalogu odtworzenia w kolejności bez równoległego zapisu.

Drugi test izolowanej bazy zakończył się `CATALOG AND RESTORE PASS`, także dla rozszerzonego zestawu chronionych rekordów. Próba HTTP wymagała uzupełnienia statycznego `data/feeds.txt` w pakiecie testowym i wyboru właściwego ciasteczka sesji po logowaniu. Obie poprawki dotyczą wyłącznie uruchomienia odbioru. Test ponowiono na tym samym odtworzeniu z wcześniej przygotowanym pakietem v0.3.1 i obydwoma wariantami odczytu v0.3.1.1.

HTTP na Mikrusie przy CPU 25%, RAM 256 MiB i I/O po 4 MiB/s. Worker gotowy i login działa. Zimny odczyt katalogu 712,81 → 493,99 ms, mediana 400,20 → 6,33 ms, p95 cyklu trzech tras 688,00 → 145,46 ms. Pierwszy test wycofania zakończył się `HTTP AND OLD RELEASE ROLLBACK PASS` ze startem dokładnego `9414fd2` i identycznym hashem rejestru finansowego. Drugi pakiet przeszedł pomiar API, trwa jego powtórzenie wycofania. Dodatkowy test Chromium potwierdził renderowanie AI Analyst, briefingów, AI Operations i Knowledge Graph w obu szerokościach.

## F · zamknięcie próby wycofania

15.12.2026 o 18:58 CET jednostka `gp-v0311-http-verified` zakończyła się sukcesem. Obie próby `HTTP AND OLD RELEASE ROLLBACK PASS`, w tym wariant z cache i ponownym uruchomieniem v0.3.1. Bez modyfikacji produkcji i bez dodatkowych połączeń AI. Pełne wdrożenie pozostaje NO GO. Kolejne prace to ocena zimnego katalogu, kalibracja kontroli rodzin przy docelowej przepustowości i zapewnienie zweryfikowanej świeżej kopii przy zachowaniu wymaganej rezerwy miejsca. Szczegóły w raporcie wydania.

## Rollout · kopia i wydajność katalogu

Zgoda administratora obejmuje etapowe wdrożenie po zaliczeniu bramek. Mikrus zwolnił 746 389 504 B po usunięciu wyłącznie zakończonego odtworzenia `v0311-restore-review`. Sprawdzono zamknięte jednostki i uchwyty, brak odwołań oraz SHA zachowanego źródłowego backupu. O 19:58 CET ruszyła spójna kopia SQLite w `pre-v0311-rollout-20261215`. Produkcja miała 448/512 MiB i CPU 70%.

Katalog aktualizuje agregaty źródeł, domen, przyrostów i kwalifikacji w transakcji z odpowiednim zapisem. Standardowe odczyty omijają rozpakowywanie wszystkich profili. GUI ujawnia efektywny status flag. Świeżą kopię zachowujemy jako archiwum zweryfikowane strumieniowo i używamy jej pełnego odtworzenia do odbioru finalnego.

## Rollout · stan produkcyjny

Mikrus działa na `a22f1ba939b3d6c9af095da3085e78ecc09864d7` od przełączenia podstawy o 20:19:42 CET. Katalog aktywny od 20:21:46 CET. Odbiór pakietu, baza i rollback z potwierdzonym zachowaniem ledgera przeszły. Świeże skompresowane archiwum pozostaje w `pre-v0311-rollout-20261215`, robocze odtworzenie wysprzątano. Podniesienie RAM odłożono na podstawie pomiarów, katalog działa pod efektywnym 448/512 MiB, CPUQuota 70%. Zaawansowana statystyka, event studies, publikacja oraz dowody statystyczne dla AI pozostają wyłączone. Kolejna praca to kontrole 24 h, 72 h i 7 dni oraz walidacja statystyki na wspólnych uwarunkowaniach. [Raport produkcyjny](v0311-production-rollout-report.md)
