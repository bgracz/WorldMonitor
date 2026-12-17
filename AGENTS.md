# GlobalPulse

Używaj bieżącego checkoutu. Przed zmianami przeczytaj HANDOVER.md. Utrzymuj jeden proces i bezpłatne źródła danych. Każde wywołanie modelu, także test, prowadź przez router PREMIUM i Budget Guard. Limit to 1 USD miesięcznie, model GPT-OSS 120B na Google Vertex przez OpenRouter. Zmiany dostawcy i limitu wymagają decyzji administratora. Nie dodawaj sekretów ani wygenerowanych danych do Gita. Sprawdzaj typy, testy i build przed wdrożeniem. Publikuj wersję powiązaną z commitem.

Weryfikuj każdą rezerwację w SQLite względem pul i okien UTC. Briefingi mają odrębne terminy Europe/Warsaw. Testy harmonogramu używają atrap dostawcy. Zmiany walidatora wymagają testów równoważnych jednostek oraz odrzucenia fałszywych wartości.

Odczyty Feed i wyników korzystają wyłącznie z SQLite. Wiąż publikację z dokładnym identyfikatorem wywołania w tej samej transakcji co zapis dokumentu. Przy odtwarzaniu historii opieraj odnośniki na zachowanych identyfikatorach.

Knowledge Engine używa tej samej bazy SQLite i jednego workera. Migracje
muszą zachować kształt tabel używanych w poprzednim wydaniu. Zachowuj
oddzielnie czasy pomiaru, publikacji, pobrania i indeksowania. Publikowana
krawędź wymaga odtwarzalnego dowodu. Graf i Feed nigdy nie zlecają
dodatkowego GPT-OSS. Testy historii i obciążenia wykonuj na kopii lub
danych testowych poza produkcją. Progi i procedurę rollbacku opisuje
`docs/knowledge.md`.

Rewizja Resource Expansion stosuje 2048 MiB danych operacyjnych i 730 dni
odczytów liczbowych. Utrzymuj atomowe kursory oraz UPSERT kolejki także
wewnątrz wyzwalaczy. Chroń rezerwę briefingów i Analyst wersją kompaktową
żądania. Testy rozbudowanego kontekstu i budżetu korzystają z atrap.

W rewizji Briefing Intelligence & AI Reliability buduj raport bazowy przed
wywołaniem modelu. Zmieniaj kontrakty w `server/intelligence/contracts.mjs`
razem z testami odwołań, liczb, dat i izolacji błędnych ustaleń. Nie publikuj
odpowiedzi bez pewnego rozliczenia. Powtórzenie planowego briefingu wymaga
osobnej rezerwacji i powiązania retry_of. Odtworzenie historyczne ogranicz
do informacji dostępnych przed końcem raportu. Zachowuj poprzednie dokumenty.

Rewizja GUI & Knowledge Explorer zachowuje lokalny format preferencji paneli.
Testuj odstępy po zmianie wysokości bez przenoszenia paneli podczas odczytu.
Wskaźniki grafu muszą odróżniać stan, utworzenia i zmianę netto. Zachowuj
oryginalne znaczenie historycznych pomiarów UTC oraz granice Europe/Warsaw.
Zapytania katalogowe wykonuje istniejący worker. Nie dodawaj wywołań modelu
do monitoringu. Zasady i benchmark opisuje docs/knowledge.md.

Data Expansion v0.3.0 używa server/data, dx_jobs i jednego istniejącego
workera grafu. Zawsze testuj adapter na oficjalnych danych przed uznaniem
go za aktywny. Wersje list porównuj dopiero po walidacji kompletności.
Dane odczytuj z SQLite, bez dodatkowych wywołań modelu. Poświadczenia
dostarczaj z systemd. Patrz docs/data-sources.md i docs/data-expansion.md.

UN Comtrade rozróżnia zapis reportera i agregat dostawcy w oryginalnej
klasyfikacji HS. Zachowuj status miary i jednostkę oraz związany z nią dowód.
Odpowiedź na limicie 500 lub z niespójną liczbą rekordów nie przesuwa kursora.
Waliduj miary osobno. Przy częściowym zapisie pozostaw informację o błędzie
i zachowaj ostatni sukces oraz kursor. Sprawdzaj dx_usage przed diagnostyką
z kluczem i zachowuj limit 80 żądań dziennie UTC.

## Audyt 13.12.2026 i cele v0.3.1

Audyty prowadź od aktywnego commita, produkcję badaj tylko do odczytu. Oddziel pomiary z czasem i mianownikiem od symulacji, poprzednich wyników i nieweryfikowalnych obszarów. Testy obciążenia i atrapy AI uruchamiaj w izolacji. Publikuj tylko dokumentację i bezpieczne materiały. Audyt nie upoważnia do wdrożenia, zmiany limitów ani kosztów.

Sprawdzaj istotność od wejścia przez deduplikację, wybór i koszt do wszystkich widoków, użyteczność analiz i alertów, brak wypierania ważnych sygnałów oraz zachowanie dowodów i dostępności czasowej. Mierz też pominięcia. Wagi, progi, nowe moduły i zmiany schedulera w AUDIT.md są rekomendacjami do zatwierdzenia.

Sprzęt dostosowujemy do potrzeb projektu. Optymalizacja nie może trwale pogarszać funkcjonalności. Zatwierdzone cele v0.3.1 to 3072 MiB danych i CPUQuota 80% jednego rdzenia. **Nie obowiązują jeszcze na produkcji** (2048 MiB, 70%). Wymagają osobnej bezpiecznej zmiany i weryfikacji rezerwy dysku. Pozostają MemoryHigh 448 MiB, MemoryMax 512 MiB, 730 dni obserwacji, AI 1 USD/miesiąc i 3/48/1500 prób na minutę/dobę/miesiąc. Szczegółowe progi Guard i SQLite wymagają decyzji. Roadmapa bez zmian, kolejny kompleksowy audyt przed v0.4.

## Quality & Reliability v0.3.0
Jakość informacji ma pierwszeństwo przed liczbą zapisów. Zachowuj funkcjonalność, usuwaj zbędne koszty, a uzasadnione skalowanie sprzętu proponuj administratorowi z pomiarami. Nie poświęcaj cicho wartościowej historii. Stosuj wspólną ocenę istotności przed kolejką, alertem i publikacją. Wymagaj dowodów, czasu dostępności i pochodzenia. Nie promuj niepotwierdzonych twierdzeń ani nie wydawaj środków na parafrazy. Sprawdzaj braki oraz fałszywe odrzucenia. Każda poprawka wymaga regresji. Przed przełączeniem wydania sprawdź pojemność i odtwarzalność kopii. Usunięcie wcześniejszej kopii wymaga osobnej zgody. Zachowaj roadmapę z AUDIT.md i bramki z docs/audit-remediation.md.

## Intelligence, Live Data & Visual Experience
Ostatnie transakcje Coinbase przechowuj w ograniczonej pamięci procesu, z czasem dostawcy. Nie dopisuj ich do historii dziennych świec. Wyświetlaj datę pomiaru, udane pobranie i rodzaj serii. Jedno zestawienie PortWatch powinno zawierać jedną dobę z publikacji dostawcy. Powtórzenie raportu tygodniowego jest rozliczane przez Budget Guard w dostępnej puli automatycznej. Przy odtworzeniu używaj dowodów i okresu pierwotnego dokumentu.

## Post-Audit Production Validation v0.3.0
Projektuj dla 1 GiB RAM VPS. W pierwszej kolejności utrzymuj bieżące pobrania i nowe dane grafu. Uwzględniaj memory.stat, PSI, zdarzenia cgroup i rezerwę VPS, zachowując istniejący limit 448/512 MiB i kwotę CPU 70%. Traktuj szacowaną pamięć roboczą jako wskaźnik strategii Guard. Dysk i limity SQLite pozostają niezależne. Przed przełączeniem używaj planu pojemności, manifestu sumy oraz zweryfikowanego odtworzenia. Zachowuj poprzednie wydanie i dwie zweryfikowane kopie. Usuwaj starszą kopię po zatwierdzeniu konkretnej nazwy i weryfikacji dwóch sum. Porównuj wydatki AI raz na próbę, podawaj dokładne czasy i mianowniki. Zobacz docs/post-audit-validation.md.

GlobalPulse jest priorytetową aplikacją VPS. Zatwierdzenie priorytetu nie zmienia kwot systemd i nie upoważnia do ograniczania innych usług. Inwentaryzacja World Monitor służy wyłącznie weryfikacji pokrycia. Zachowuj niezależność kodu i infrastruktury, integruj dane pierwotne ze źródłem, historią i właściwymi widokami. Nie usuwaj po cichu wartościowej historii.

## Statistical & Analytical Intelligence v0.3.1

Pracuj sekwencyjnie od [checkpointu](docs/v031-implementation-progress.md). Zachowuj point-in-time w statystykach i pakietach. Używaj typowanych faktów F, źródła i ograniczeń, z deterministycznym renderowaniem pomiarów. Rozdziel sygnał, powiązanie, rozbieżność i hipotezę. Statystyki współdzielą worker Knowledge, a endpoint odświeżania zwraca gotowy wynik. Flagi aktywuj w kolejności po weryfikacji kopii. Zielony test z atrapą nie dowodzi poprawy kosztów ani analiz na żywo. Cel danych 3072 MiB i CPU 80% wymagają pomiaru zapewniającego bezpieczne działanie. MemoryHigh i MemoryMax pozostają 448/512 MiB.

## Analytical Quality & Reliability v0.3.1.1

Kontynuuj według [checkpointu](docs/v0311-implementation-progress.md). Prowadź obliczenia tylko w istniejącym chronionym workerze. Zachowuj point-in-time dla każdej migawki, rodziny testów ustalaj przed obliczeniami i oddzielaj odkrycie od walidacji. Przydatny brak odkryć jest prawidłowym wynikiem. Compute Lab pozostaje opcjonalny. Nie uruchamiaj go w tej wersji. Limity i koszt dostawcy pozostają według ustaleń produkcyjnych. Administrator zatwierdził etapowe wdrożenie tej rewizji po pozytywnym odbiorze poszczególnych flag.

Odbiór prowadź na izolowanym odtworzeniu, używając `scripts/v0311-acceptance.mjs` i `scripts/v0311-api-acceptance.mjs`. Zapisuj parametry limitów cgroup, rzeczywiste dane testu i bramki flag z [raportu wydania](docs/v0311-release-report.md). Aktywacja publikacji wiąże się z oceną rozdzielczości i kalibracji metod.

Katalog zapisuje agregaty przyrostowo w transakcji profilu. Odtworzenie rollout ma kompletne archiwum, manifest i rezerwę 1500 MiB powiększoną o przewidywany wzrost. Sprzątanie dotyczy wyłącznie własnego odtworzenia po odbiorze. Limity na Mikrusie to 448/512 MiB z uwagi na zmierzoną rezerwę VPS oraz CPUQuota 70%. Szczegóły w [raporcie wdrożenia](docs/v0311-production-rollout-report.md).


## Statistical Calibration & Discovery v0.3.1.2

Kontynuuj według [checkpointu](docs/v0312-implementation-progress.md). Zamrażaj algorytm i kryteria przed niezależną kalibracją. Przy zmianie po odbiorze wyznacz nowy zestaw końcowy. Zachowuj cutoffy PIT, kontrolę kolejności testów i oddzielaj współzmienność od związku przyczynowego. Prototyp i ciężkie symulacje uruchamiaj offline w Codex Cloud. Produkcja, efektywne limity i flagi wymagają osobnej decyzji po odbiorze.


Odbiór 16.12.2026. Przywracaj SQLite przez SQLite Backup API lub zweryfikowane archiwum, zachowując rezerwę 1500 MiB i margines wzrostu. `GP_ADVANCED_STATISTICS` aktywuje dzienne badania prospektywne z niepowtarzalną rezerwacją PIT. W odbiorze Completion publikacja i AI mają niezależne bramki i pozostają wyłączone w konfiguracji rekomendowanej. Przechowuj rejestr i ledger także przy powrocie do wcześniejszego pakietu. Wydanie przygotuj przez `scripts/v0312-package.sh` oraz oddzielnie zweryfikuj istniejące pliki referencyjne i zależności lockfile. [Bramki odbioru](docs/v0312-final-acceptance-report.md).


Completion v0.3.1.2 zachowuje jeden licznik alfa dla wszystkich profili i poprzedniego pakietu. STANDARD używa 113 dób do zamknięcia przyszłego okna, LONG-TERM 235 dób. SHORT-TERM pozostaje poza produkcyjnym planerem. Eksploracja historyczna oraz Event Studies nie rezerwują alfa i nie trafiają jako wyniki potwierdzone do grafu ani AI. Przy rollbacku do `e103494` lub `a22f1ba` ustaw `GP_ADVANCED_STATISTICS=0` i zachowaj bieżącą SQLite. [Odbiór Completion](docs/v0312-final-completion-report.md).

W finalnym odbiorze v0.3.1.2 zachowuj pakiet 435b5fe jako punkt powrotu.
Formalny zapis grafu i wykorzystanie wyników przez AI mają odrębne bramki.
Ranga zdarzeń v3 i wartość F są diagnostyczne. Raportuj liczbę rzeczywistych
rezerwacji po przesiewie i zakres ordinali, a nie licz przesiewów jako
wykonanych testów. Datę NBP A zachowuj w precyzji dnia razem z
rzeczywistym czasem pobrania i indeksacji. [Odbiór i procedura](docs/v0312-final-completion-report.md).

## Zatwierdzona roadmapa GlobalPulse

GlobalPulse to hobbystyczny projekt badawczy. Wybieraj użyteczne dane,
sprawdzalne wnioski i rozwój wiedzy proporcjonalny do skali projektu.
News preferuje niezależne, bezpłatne kanały anglojęzyczne z różnych regionów.
Interfejs i analizy pozostają po polsku.

- v0.3.1.1 — Statistical Foundation
- v0.3.2 — Discovery & Reasoning
- v0.3.3 — Adaptive Intelligence
- v0.3.4 — Global Risk Intelligence
- Kompleksowy audyt przed v0.4 — Autonomous Research Platform

Panel Łańcuch dostaw zachowuje identyfikator `maritime`. Fallback Hub musi
potwierdzić kompletność jednej doby. Surowe wiadomości AIS pozostają w RAM.
Klasyfikacja języka i filtr widoków nie usuwają rekordów historycznych.
Konfigurację i semantykę jednostek opisuje `docs/supply-chain.md`.
