# GlobalPulse v0.3.0 · General System Audit · 13.12.2026

**CONDITIONAL GO.** Prace nad statystyką pojedynczych, zweryfikowanych serii mają sens po przejściu bramek opisanych na końcu. Nie dopuszczać jeszcze automatycznej analizy strumienia zdarzeń ani uruchomienia pełnych 4 GiB na tym dysku.

## Stan i metoda

Mikrus, 13 grudnia od 08:23 CET (UTC+1). Aktywne od 12.12 13:17 CET wydanie /opt/globalpulse/current → releases/aa234fa3bed726a44314ba53e3d80e79a213e428. GitHub feature/data-expansion-v030 na 9f84985 różni się wyłącznie HANDOVER i docs/data-sources. Audyt na audit/general-system-v030, bez wdrożenia. Sprawdzono artefakty wersji OSINT (events), Intelligence (intel_document), PREMIUM (ledger), Smart Scheduling (slot), Feed (call_results), graf (kg_*), Resource Expansion (cgroup), Briefing (brief-1), GUI (rollup, test klienta), DX (dx_jobs.note, import po poprawce). Dowodem jest stan funkcji i migracji, nie osobny certyfikat wszystkich poprzednich wydań.

Odczyty mode=ro, query_only, osobne zapytania bez wspólnego długiego snapshotu. Okna macierzy zamykają się 07:25 UTC. Pomiary punktowe mogą się różnić przy aktywnym zapisie. Wnioski jakościowe to ocena Codexa na celowych próbkach, nie niezależny zbiór referencyjny. Nie wykonywano zleceń AI, restartów, zmian alertów, konfiguracji ani konserwacji.

## Architektura i scheduler · WARN

server/scheduler.mjs:5–50 pilnuje jednej iteracji, terminów, backoffu i zajętych hostów. Dla źródła bez URL i provider kluczem jest ID, więc kilka ID jednego dostawcy nie daje gwarancji serializacji po hoście. DX ma własne kursory, limity, etap dx_pending i zapis w workerze. Zdarzenia i szeregi mają różne drogi do grafu. Wyzwalacze kg_inbox oraz transakcyjne kursory chronią wznowienie. Intelligence grupuje zdarzenia niezależnie od grafu. Model dostaje wybrane dowody przez router. React czyta wyniki przez Express. Wspólny plik WAL upraszcza spójność, ale wolne synchroniczne zapytanie, awaria procesu lub brak miejsca wpływają na wiele modułów. Sesje i blokady procesu są ulotne. Nie ma uzasadnienia do zmiany silnika bazy na podstawie tych pomiarów.

## Źródła i Data Expansion · WARN

[Katalog 216 skonfigurowanych wejść](docs/audit/sources.csv) z interwałem minutowym, ostatnim sukcesem UTC, serią błędów, liczbami z source_hour (godziny 499116–499207, skrajne niepełne), najpóźniejszym ts wydarzenia i dokładnymi dopasowaniami ID w dowodach grafu i raportów. 153 RSS/Atom, 29 periodic, 31 delayed, 3 model. 215/216 miało sukces, 212/216 bez aktualnego błędu ok. 08:26. Historyczny status fred z błędem CSV nie jest aktywnym ID. Nie mieszać z fred-brent itd. GDELT bez sukcesu, 20 kolejnych błędów HTTP 429. Premium Times 15 błędów parsera, ostatni sukces 11.12. Mercopress i SANS po jednym błędzie sieci/parsera. Brak trwałego szeregu czasu odpowiedzi i wszystkich prób na źródło. Nie wyliczam z serii błędów procentu dostępności. Puste pole oznacza brak pomiaru lub atrybutu. Dopasowanie po ID pomija pośrednie cytowania i alternatywne ID. Brak trafienia nie dowodzi braku integracji.

|Dostawca|min|odebrano|dodano|duplikaty|dowody grafu|cytowania briefingów|rola i ograniczenie|
|---|---:|---:|---:|---:|---:|---:|---|
|USGS|5|2429237|1334|2427903|158|11|powtarzane okno tygodniowe, dobre parametry zdarzeń|
|EMSC|10|103000|338|102662|0|0|druga lokalizacja tego samego zjawiska możliwa|
|NVD|60|12450|3068|9382|0|53|pierwsze 150 w oknie dobowym bez stronicowania, ryzyko niepełności|
|CISA KEV|60|22750|121|10247|0|0|ważny sygnał wykorzystania, nie cały katalog CVE|
|FAA|10|4025|64|3961|0|15|ograniczenia operacyjne wymagają dekodowania zakresu|

Liczniki received, added i duplicates nie muszą tworzyć rozłącznego podziału, np. CISA. Nie zakładać niezależności kanałów ani sumować rekordów odrzuconych i ponownie odczytanych jako nowych. Dla podstawowych źródeł brak indywidualnej księgowości bajtów, pełnej historii błędów, potwierdzenia kompletności i audytu wszystkich licencji. Wykorzystanie wewnętrzne, bez zgody na dalszą redystrybucję. Warunki, definicje i adresy DX w [katalogu](docs/data-sources.md). Nie zweryfikowano praw do rozszerzonego wykorzystania. Szczególnie istotne są warunki GIE, niekomercyjny Open-Meteo oraz ograniczenia Comtrade.

### DX, odczyty 08:24–08:33 CET

Sukces oznacza co najmniej jedno pobranie. Koniec to liczba kursorów -1. Okresy oznaczają różne początki w całym źródle, mogą się pokrywać dla różnych częstotliwości. Wykorzystanie lokalne od 00 UTC, dodatkowo limit 20 tys./miesiąc na nazwę. Pełny [przekrój serii i jednostek](docs/audit/series.csv). Wszystkie 69 603 obserwacje DX bieżące w sensie wersji, brak wcześniejszych rewizji w tej próbce. Brak aktywnego błędu w dx_jobs. Klucze obecne dla EIA, GIE i ONZ. WPSR osobno.

|źródło|sukcesy|koniec|serie|odczyty / okresy|próby / limit|ocena|
|---|---|---:|---:|---|---|---|
|EIA|5/5|5|13|1175 / 120|5/150|11 tygodniowych po 103, 2 miesięczne po 21|
|WPSR|1/1|1|10|10 / 1|2/150|tydzień do 04.12, porównać definicje przed łączeniem z API|
|AGSI|6/6|0|30|480 / 16|6/150|26.11–11.12, hold=1 we wszystkich sześciu, bieżące aktywne|
|ALSI|6/6|5|6|4279 / 728|150/150|2 dawne błędy, tylko dtmi.lng, 60 luk wewnętrznych w 3 celach|
|ENTSO-E|0/24|0|0|0|0/650|brak widocznego poświadczenia i paused=1 w 24 zadaniach|
|Eurostat|10/10|10|88|1667 / 23|10/150|70 miesięcznych i 18 kwartalnych|
|PortWatch|2/2|2|42|30306 / 723|6/150|do 06.12, szacunki ton i liczby przejść oddzielnie|
|Comtrade|18/18|18|879|7663 / 22|49/80|66 historycznych błędów, 1739 duplikatów, teraz 0 błędów|
|NY Fed|1/1|1|1|23 / 23|1/150|I 2025–XI 2026|
|OFAC|1/1|1|—|10146 wpisów|2/150|stan początkowy|
|EU FSF|1/1|1|—|1850 wpisów|2/150|stan początkowy, brak zmian w dx_changes dla obu list|
|ERA5|6/6|0|48|24000 / 660|50/50|240–660 dni, odczyty punktowe do 05.12|

**Potwierdzenie poprawki ONZ.** 462 serie roczne po jednym roku i 417 miesięcznych po 1–22 odczyty, 352 luki między pierwszym i ostatnim miesiącem w 65 seriach. Brak raportowania, zmiana klasyfikacji lub brak przepływu wymagają rozdzielenia, brak nie oznacza zera. Zachowany oficjalny preview 202606, reporter 616, import H6 grupa 10, agregat, partner 0 oraz 156 zgodny z produkcją co do USD (36 809 939 i 98 333). Nie sumować partnera ze światem. O 08:32 z VPS bezpośrednio porównano też Eurostat sts_inpp_m PL NSA X 2026 126,7 (2021=100), NY Fed XI 1,078670907 σ oraz PortWatch chokepoint6 z 21.12.2024, 48 tranzytów tankowców. Wszystkie zgodne. Pozostałe źródła sprawdzono wewnętrznie, bez nowych zapytań z kluczami i bez omijania limitów. Dla ALSI nie wykazano pokrycia inventory ani sendOut. server/data/context.mjs:8 preferuje niedostępne lngInventory.energy, dtmi.lng nie jest jego zamiennikiem.

**Postęp.** server/data/engine.mjs:39–55,117–127 preferuje bieżące pobrania, dopuszcza jedną partię historyczną, odstęp 240 s na zadanie, blokadę przy 600 oczekujących (warunek >600) i 115 tys. odczytów DX. Od 12.12 13:17 do pomiaru ALSI +2989, AGSI +30. ALSI pozostał jeden kursor na 04.01.2025, ok. 2 porcje po 15 dni po odnowieniu puli 14.12 01:00 CET, jeśli API zwróci pełne dane. Open-Meteo pozostało ok. (6×723−3000)/30 ≈ 45 porcji, przy 50/d i 6 bieżących około 1–2 kolejnych okien UTC. AGSI bez ETA przy hold. Dla ENTSO-E brak ETA. To scenariusze przy dostępności i miejscu, nie obietnica kompletności. DX zakończony kursor może nadal mieć luki i rewizje.

## Knowledge Graph · WARN

O 08:25 CET 123 131 encji, 155 465 relacji, 94 672 obserwacje, 95 094 dowody. Od ostatniego lokalnego zamknięcia 96 691 / 127 082 / 71 054 / 71 419, więc netto +26 440 / +28 383 / +23 618 / +23 675. Odczyty statusu są asynchroniczne. Udokumentowane 126 302 → 154 617, ograniczone 694 → 763, sporne 77 → 77, nieaktualne 8 → 8. Późniejszy odczyt 08:29 wykazał 123 617 aliasów, 155 598 rewizji, 204 185 przypisań support, 77 oppose, 0 krawędzi bez żadnego przypisania. Sporne są SUPPORTS. O 08:33 brak kg_unresolved nie dowodzi braku wieloznaczności. Suma rejected z czterech dni UTC 4773 (546+1320+1982+925). 51 etykiet origin na 106 różnych ID źródeł, w tym wspólny media-origin-undetermined. Nie da się potwierdzić liczby niezależnych redakcji na tej podstawie.

W [macierzy](docs/audit/exposure.csv) rozkłady wszystkich typów, namespaces i pochodzenia. DX obejmuje m.in. 880 celów trade, 88 economy, 59 energy, 48 climate, 42 shipping. Graf zawiera 94 672 OBSERVATION i 25 075 CLAIM, ale tylko 209 EVENT_GROUP i 2 ORGANIZATION. 94 720/95 094 dowodów pomiarowych. OBSERVED_FOR 60,90%, PRECEDES 19,04%, SUPPORTS 16,13%, strukturalne LOCATED_IN + PART_OF + DEPENDS_ON + EXPOSED_TO 2649/155465 (1,70%). SAME_TOPIC 282, MENTIONED_IN 414, RELATED_TO 2703 (także klasyfikacja), CONTRADICTS 77. Wiele krawędzi potwierdza samą definicję pomiaru. DX w graph.mjs:159–181 nie tworzy pełnego zestawu CLAIM i PRECEDES dla każdego odczytu. Do analizy historii używać serii, nie liczby krawędzi. Wzrost po imporcie w dużej części techniczny. Zapis live obejmuje także import DX, dlatego nie rozdzielam liczbowo całego backfillu i wiedzy bieżącej.

### Kontrola warstwowa 08:29–08:39

Ostatnie wg rowid 10 krawędzi każdego typu (3 EXPOSED_TO), ich końce oraz do 2 dowodów. Sprawdzono nazwy, typy, źródła, fragmenty, kierunki i semantykę. Oddzielnie po 10 pomiarów z 9 liczbowych źródeł DX oraz ECB i USGS. Kryterium poprawności wewnętrznej to zgodność z zachowanym dowodem, a nie potwierdzenie prawdy o świecie. Zestaw nie jest próbą losową ani estymatorem precision/recall.

|próba|zgodne w sprawdzonym zakresie|wykazane błędne|niejednoznaczne|bez wystarczającej kontroli|
|---|---:|---:|---:|---:|
|138 różnych końców|128|0|10|0|
|103 krawędzie|91|0|12|0|
|110 odczytów|110|0|0|0|

10 LOCATION o etykiecie Tokio wymaga klucza komórki, sama nazwa nie rozstrzyga tożsamości. Wśród końców także 30 obserwacji, 23 instrumenty, 20 twierdzeń, 14 wskaźników, 10 grup, 8 państw i 8 wydarzeń. Brak dowodu błędnego scalenia w tej próbie. 10 SAME_TOPIC uznano ostrożnie za niejednoznaczne analitycznie (w tym Indie–Kanada i USA–Wietnam połączone szerokim słowem handel) oraz 2 RELATED_TO z USGS do „Pogoda i środowisko” przez topic:climate (normalization.mjs:183). Nie traktować tego jako danych o klimacie. 10/10 PRECEDES ten sam cel, miara, źródło, jednostka i rozłączne okresy w poprawnej kolejności. Rozróżnienie rewizji XRP/USD 1,0597 i 1,0608 to zmiana odczytu, nie spór dwóch niezależnych instytucji. 103/103 miały dwa różne końce i odczytany dowód. W 110/110 potwierdzono obecność wartości i jednostki w tekście, zgodne źródło i czas pomiaru, URL i chronologię indeksowania. USGS punktowy, pozostałe okresowe. Dowód często generowany z tego samego rekordu, więc kontrola zewnętrzna węższa. W samej próbce 110 odczytów ponownie sprawdzono u dostawcy m.in. trzy przykłady Eurostat, NY Fed i Ormuz, pozostałych 107 nie uznaję za niezależnie zweryfikowane. To samo ograniczenie dotyczy identyfikacji i relacji.

Przykłady do znalezienia przez wyszukiwarkę encji, inspektor i chronologię (wartość w dowodzie, bez wnioskowania o przyczynach).

* Eksport LNG · US, IX 2026, EIA 532 547 MMCF. OBSERVED_FOR do serii eksportu, nie do zapasu.
* AGSI withdrawal · NL, 11.12, GIE 609,1 GWh/day. LOCATED_IN Netherlands dodatkowo wiąże szereg z krajem.
* Ceny producentów NSA · PL, X 2026, Eurostat 126,7. OBSERVED_FOR do indeksu 2021=100, nie procent inflacji.
* n_tanker · Ormuz, 21.12.2024, IMF 48 tranzytów. Wymiar chokepoint6 wiąże serię ze szlakiem, nie z tonażem.
* GSCPI · Global, XI 2026, NY Fed 1,078670907 σ. Seria miesięczna, nie wskazuje konkretnej przyczyny.
* EUR/ZAR → ZAR przez DEPENDS_ON. W dowodzie ECB 18,5219 ZAR/EUR. Zależność definicyjna waluty kwotowanej.

## Information Relevance i koszty · FAIL dla wyboru zdarzeń

[Macierz udziałów](docs/audit/exposure.csv) i [rozliczenie](docs/audit/ledger.csv) zawierają n, mianowniki i procenty w oknach 24 h, 72 h i 0 = cała zachowana historia poszczególnych tabel. Zera nie generują sztucznych wierszy. Każdy wymiar jest alternatywnym przekrojem. events oznacza ostatni fetched (store.mjs:82–89 nadpisuje go dla części rekordów przestrzennych), groups ostatni czas zdarzenia, selection ostatnie touched na zakres, dokument i alert created, graf indexed_at lub first_seen. Źródło grupy albo analizy to pierwszy dowód. Wiersze selection drugiego wymiaru są przyczynami. Węzły opisuje namespace, relacje origin. Nie ma pewnego przypisania wszystkich krawędzi do domeny. Nie utożsamiać okien z kohortą tych samych rekordów. Źródła od 09.12, część ts zdarzeń sięga września. W briefingach liczono pozycje group i osobno evidence, także ręczne i replay. Znak ? oznacza brak przypisania. W 24 h aż 59/86 dowodów raportów nie ma etykiety kategorii.

|ostatnie 24 h|sejsmologia|cyber|lotnictwo|mianownik|
|---|---:|---:|---:|---:|
|ostatnio pobrane wydarzenia|2906|520|22|9465|
|grupy wg last|233|207|22|5821|
|ostatnie wpisy selekcji|147|1|23|193|
|opublikowane analizy wydarzeń GPT|37|0|3|41|
|odrzucone grupy wywołań event|29|0|0|29|
|alerty|0|42|0|42|
|tematy raportów|0|4 (IODA)|0|25|
|próby, wszystkie pule|22|0|1|32|
|udział w USD|62,01%|0%|3,61%|0,02037564 USD|

W tym samym oknie po ts było 199 USGS i 37 EMSC. Wysoka liczba ponownych odczytów nie tłumaczy 90,24% publikacji. 71 grup trzęsień miało poziom ≥2. Wszystkie 37 opublikowanych miały poziom 2. Żadna analiza event GPT z 88 w historii nie dotyczyła kategorii gospodarka, energia, handel, tech czy geo. Występowały one w raportach. Nie jest to dowód, że nie analizowano ich nigdzie.

**Mechanizm.** events.mjs:34–60 wyklucza dopasowanie pomiarów sejsmicznych na podstawie tytułu, bez kolejnego etapu dopasowania fizycznego. Lokalny test M 1,01 z USGS dla obserwowanego USA dał 51 pkt i poziom 2. Oficjalność, punkt, obszar i świeżość wystarczają. storage.mjs:95 i agent.mjs:169–186 biorą maks. 250 z 36 h, po filtrze w BALANCED pierwsze 36, a dopiero później oceniają zmianę. Dla #98 wszystkie trzy miały 90 pkt (26 priorytet +12 świeżość +8 kategoria +9 zaufanie +0 potwierdzenia +12 obszar +24 nowość +0 oczekiwanie −1 koszt). selection.mjs:46–62 dopuszcza wspólny wyraz i kraj lub region w 12 h. To działa również dla ogólnej etykiety trzęsienia. 58/60 opublikowanych sejsmicznych GPT miało M <3. Z kolei dwie publikacje Al-Monitor i Dawn o warunkach porozumienia USA–Arabia Saudyjska to realny kandydat do przeglądu, grupa geo z wynikiem 27, poziom 0 poza progiem. Nie potwierdzono niezależności tekstów ani bezpośredniego wyparcia konkretnej publikacji z konkretnej kolejki.

W całej historii 6680 kandydatów i 1443 niezmienione wg intel_screen_daily (suma dni, mogą wracać). Stan 405 zakresów selection zawiera m.in. 88 bez istotnej zmiany, 56 poprzednich prób, 4 blokady okna, 1 puli. Brak pełnego dziennika wszystkich decyzji. Nie ma dowodu, że backfill lub ochrona briefingów spowodowały dominację. Brak bezpośrednich wywołań pair mimo 59 intel_connections. Automatyczne powiązania w agent.mjs:238–245 mają dodatkowe sito kraju i czasu. To odrębna selekcja od relacji grafu.

### PREMIUM · WARN

Od 10.12 07:33 UTC do odcięcia, równocześnie całe 72 h. 111 prób, 40 ok (w tym test), 17 częściowych, 54 odrzucone. Opublikowano wynik 56 prób. Koszty odpowiednio 0,01866573 / 0,01045314 / 0,02446065 USD. Razem **0,05357952 USD**, 45,65% na odrzucenia. Brak NULL cost. To ledger aplikacji, bez niezależnej faktury. 116 704 wejścia, 119 656 wyjścia, w tym 63 288 reasoning, cached 4778. Średnio 6,45 s. Doba 9 pełnych + 12 częściowych + 11 odrzuconych, 37 392 / 47 251 / 25 078 tokenów, 7,10 s. Wszystkie odczyty bez retry_of, skuteczność ponowień nieznana. Maksimum 3 w ruchomej minucie, 35/33/32/11 prób w dobach UTC. W ostatnich 24 h 24 event, 6 region, 2 brief. Limitów 24/6/6/3/9 nie sumować w oknach kroczących jako testu dnia UTC. Kontrakt scheduling.mjs:2–10, budget.mjs:5–11, router.mjs:8–27 utrzymuje GPT-OSS 120B na Google Vertex, 20 kB, 4096, rezerwy, 3/48/1500 i 1 USD. Brak niezależnego pomiaru salda ani potwierdzenia infrastruktury każdej dawnej generacji.

Ledger przypisano przez intel_call_results do zachowanych grup. Każdy event płaci raz za cały batch, 149 pozycji (88 przyjętych, 61 odrzuconych), 76 prób. Reszta oddzielnie wg celu, bez rozdzielania kosztu raportu na tematy. 31 prób USGS kosztowało 0,01730403 USD. 32 NVD 0,00772182 USD. 8 FAA 0,00396468 USD. Pierwsze 65 prób 24/1/40, kolejne 46 po zmianie kontraktów 16/16/14. Użyteczny technicznie fragment 38,5% → 69,6%, pełne sukcesy 36,9% → 34,8%. Inny skład zadań, brak podstaw do przyczynowego przypisania zmiany. Po zmianie 30 odrzuceń pozycji z powodu liczb, 3 daty, 3 ucięcia, po jednym schemat i język. W całym ledgerze na poziomie prób 31 liczb, 9 odrzuconych batch, 7 schematów, 3 ucięcia, po 2 daty i język. Nie utożsamiać poziomów. 192/325 sekcji tam, gdzie zapisano liczniki. Szczegóły dawnych przypadków w docs/briefing.md:60–85. Brak surowych generacji uniemożliwia przypisanie wszystkich błędów modelowi lub walidatorowi.

## Analysis Quality · FAIL dla promocji niesprawdzonych wniosków

[Arkusz 40 dokumentów](docs/audit/review.csv) podaje ID, czas UTC, pierwszy dowód, werdykt i uzasadnienie. Próbka celowa, różne okresy, w tym zgłoszenia i dokumenty przed i po #66. Sprawdzałem główne twierdzenie, kontekst, przywołane fakty, liczbę i niezależność materiałów, wnioskowanie, braki, skutki i użyteczność. Dostępne były zapisane sekcje, fragmenty do dziesięciu dowodów na dokument oraz wybrane rozszerzone sprawdzenia. Ocena nie obejmuje każdej tezy długich raportów, oryginałów wszystkich artykułów ani pełnego promptu. Werdykt B obejmuje też mylące hipotezy oparte na zbyt słabej przesłance.

|tryb|W wartościowa|L ograniczona|S obserwacja lub skrót|B myląca/błędna|
|---|---:|---:|---:|---:|
|GPT 20|2|6|2|10|
|reguły 20|0|3|17|0|

* Russia 10.12 12:10 CET, country:RU:ed13c2f7fbb6f6c2c9eef83c41077b2c, przerwa-dostawcy. 1 grupa dobowa, 9 wybranych tygodniowych, wszystkie sejsmiczne. 09.12 08:08 CET USGS us6000uh6e (50,3629, 90,6033) i EMSC 20261209_0000091 (50,4557, 90,8003) obie M 4,5, różnica 1,082 s i ok. 17 km. Prawdopodobne dwa pomiary tego samego zjawiska. Bez zgodności głębokości, niepewności i potwierdzonego wspólnego ID nie liczyć automatycznie jako dwóch incydentów ani bezwarunkowo scalać.
* 12.12 21:00 CET EWR dwa komunikaty i MIA jeden, rzeczywisty batch #97, 0,00073512 USD, po jednym dowodzie. MIA E2 wskazuje SECURITY G20, uzasadnione pytanie o czas ograniczeń. EWR E3 podaje tylko „other”, przypuszczenie o przeciążeniu nie ma dodatkowego potwierdzenia. Ważny zakres ograniczenia, nie sam nagłówek Airport Closures.
* 22:00 CET #98, 0,00044820 USD za trzy publikacje. Minto 2,2 „typowym” bez rozkładu odniesienia, Gabbs 2,02 „umiarkowanej sile” bez takiej klasyfikacji źródłowej, Aguanga 1,01 przypisano odczuwalność bez danych o niej. Każda ma jeden materiał USGS. Filtr GPT działa zgodnie z etykietą. Format i refs nie zapewniają poparcia znaczenia. Dobry kontrprzykład region:Americas:e1f5ef6111bafc3e487422cd5c07fecb, łączy komunikaty E1/E5/E7/E8 i wyraźnie wskazuje brak bilansu szkód.
* Tryb regułowy stanowi osobny model w bazie. 86/89 historycznych dokumentów event tego typu to cyber. src/intelligence.tsx:83 pokazuje techniczny reason. W agent.mjs:387–402 najpierw 180 grup, potem różnorodność 9 i licznik ograniczony do 500, więc 500 nie dowodzi dokładnej populacji. selection.mjs:68–85 wyłącza rules z historii sukcesów, ale odnotowana próba bez istotnej zmiany może stłumić nowy wybór również po ustaniu przerwy. Sam dokument regułowy nie jest dowodem blokady. Ocenić oddzielnie przerwę techniczną i odpowiedź odrzuconą merytorycznie.

### Przykładowe skróty po korekcie, wyłącznie redakcyjne

1. **Rosja, 03–10.12.** W zestawie dominują pomiary sejsmiczne. Dwa katalogi podają M 4,5 w zbliżonym czasie i obszarze. Liczba odrębnych wstrząsów oraz skutki pozostają nieustalone. Sprawdzić korekty lokalizacji. Próbka nie wystarcza do syntezy sytuacji całego państwa.
2. **Transport, #97.** FAA sygnalizuje opóźnienia w Miami w związku z zabezpieczeniem G20. Newark zgłasza opóźnienia i program naziemny. Nie ma podstaw do wspólnej przyczyny ani do ogłoszenia pełnego zamknięcia. Sprawdzić czas obowiązywania i aktualizacje FAA.
3. **Handel, HS616M.** W czerwcu 2026 polski import HS 10 raportowany przez Comtrade wyniósł 36 809 939 USD, w tym 98 333 USD dla partnera Chiny. Agregat H6. Bez porównywalnego szeregu cen i masy nie przypisywać tej wartości zmianie wolumenu.

## Briefingi · WARN

16 dokumentów, w tym 5 GPT i 11 regułowych, ręczne warianty i rekonstrukcja nie są odrębnymi dniami. Brak tygodniowego w zbiorze, najbliższy termin w dniu audytu 20:00 Warszawa, pozostałe 07:00 i 21:00. Nie generowano raportu. Przed zmianą 53/110 pozycji tematów pochodziły z NVD, 24 z NWS, po 11 z FAA i USGS. Pięć nowszych dokumentów z replay i manual to 64 pozycje, 18 kategorii, 0 NVD i USGS, 4 FAA. Ostatnie dwa obejmują 25 pozycji i 86 dowodów, żadnej pozycji FAA, USGS ani NVD. Cztery cyber to IODA. To poprawa przekroju, bez dowodu niezależności lub unikalności każdego tematu. USA nadal wysoko, obecne m.in. Europa i Ameryka Południowa. W dowodach doby m.in. po 2 EIA, WPSR, IMF, GIE AGSI i Eurostat, 4 NY Fed, 1 Comtrade. 10 cytowań port-activity wymaga kontroli czasu dostępności.

11.12 wieczorem #62 odrzucono za schemat. Replay daje 14 tematów i 39 dowodów zamiast 10/15, m.in. porównanie EUR/PLN. Dwa ostatnie raporty zaczynają się od Freeze Warning. 12.12 wieczorem #95 częściowy, E1 i E22 to Warning oraz Watch, oba podają PST, model zmienił strefę na CST zachowując godzinę. 13.12 rano #109 odrzucono ze względu na język. Raport bazowy ma 11 tematów i 43 dowody, m.in. spór o sankcje naftowe w relacji Mercopress. Użyteczny także bez modelu. Najnowsza pozycja E1 dostała bonus „rynek lub podaż”. Test lokalny briefing.mjs:19–27,45 wykazał dopasowanie „gas ” w „Las Vegas NV” i zanik premii po zastąpieniu nazwą Nevada. To wykazany błąd klasyfikacji, sam nie dowodzi zmiany zwycięzcy rankingu. Model porównuje także zmiany wyboru, nowość w rankingu nie oznacza nowego faktu. Kontekst wspólnych podmiotów (briefing.mjs:205) ma ograniczenie przyczynowości. Brak kompletnego śladu wpływu grafu na konkretne odpowiedzi i pełnej kontroli rachunkowej wszystkich tabel raportów.

## Centrum alertów · FAIL

176 wpisów, 174 nieprzeczytane, 0 w archiwum, 171 poziomu 3 i 5 poziomu 4. 165 różnych tytułów cyber, 160 NVD z samym CVSS w summary, 5 KEV. Pozostałe 6 rynkowych i 5 pogodowych. Ani jednego lotniczego lub sejsmicznego. 170 wpisów w 31 współdzielonych chwilach utworzenia, serie do 7 naraz, jedna aktualizacja z updated > created. Powtarza się forma i powód eskalacji, nie ten sam identyfikator 165 razy.

[Próba 40](docs/audit/alerts.csv) zawiera wszystkie 11 spoza cyber, wskazane przypadki, co szósty wpis i uzupełnienie od najnowszych. 28 NVD wymaga wzbogacenia przed eskalacją, 1 KEV daje powód do sprawdzenia produktu, 6 zmian rynkowych podaje skalę i bazę, więc nadaje się do obserwacji, 5 ostrzeżeń tornadowych podaje miejsce i okno pilnej uwagi lokalnej. Po terminie ich widoczność w aktywnych nie sygnalizuje trwania zjawiska. Nie wykazano osobistej ekspozycji administratora.

**Droga sygnału.** expansion.mjs:83–92 zachowuje ID, czas publikacji, link, flagę sporu i pierwszy wynik CVSS 3.1 lub 4.0, gubi wersję skali. Dla 84979 w events puste summary i detail CVSS 9.9. NVD 227 high na 3068. Test lokalny samego 9,9 z flagą high dał 83 pkt i poziom 3. agent.mjs:31 odfiltrowuje rutynowe NVD dla AI, ale :209–235 dla alertów bierze 30 grup z 48 h, status oficjalny lub najwyższy poziom, ignoruje wyciszone. Limit 14 nowych/6 h, 7 na cykl wspólny dla kategorii, ryzyko zajęcia miejsca przed pilnym sygnałem. Rynek od 4% dodawany po grupach. Identyfikator grupy lub symbol i dzień, aktualizacja po zmianie rewizji po dwóch godzinach lub eskalacji. Wywołanie tylko przy n w agent.mjs:311. Brak automatycznego wygaśnięcia wg okna ważności, usuwanie wg wieku aktualizacji w storage.mjs:136. Archiwizacja ustawia seen, ponowienie aktualizuje seen bez zdjęcia archiwizacji. GUI ma filtry, grupę, warunkową mapę i źródła. Stronicowanie aktualizacji wyłącznie po czasie (intelligence/api.mjs:27–28, src/intelligence.tsx:250–275) pomija remisy. W pierwszych 28 pozycjach data graniczna obejmuje 30, w tym 3 równe. Dwie znikają na przejściu.

**Przykład do zatwierdzenia.** „NVD · CVE-2026-84979 · 9,9. Sygnał do sprawdzenia. W zapisanym rekordzie brak produktu, wersji, skutków i informacji o poprawce. Nie ustalono ekspozycji środowiska. Sprawdź [kartę NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-84979), komunikat producenta oraz zgodność z własnym wykazem oprogramowania.” Dwa inne wpisy 84976 i 150443 po 9,8 trafiły w tej samej sekundzie 12.12 21:10:02 CET. Dla trzech brak dopasowania w zachowanych tytułach KEV, co nie rozstrzyga wykorzystania. Potrzebne wzbogacenie przez ID, opis skutków, wersje, datę aktualizacji i zalecenie producenta. Nie wystarczy zmiana widoku. W przypadku KEV produkt może już być w tytule, np. JetBrains TeamCity w zbadanym alercie.

## Trwałość, wydajność i koszty przestrzeni

### SQLite i ciągłość · WARN, pełna integralność NOT VERIFIED

08:30–08:39 CET, 142 005 stron po 4096 B, 0 wolnych w próbce, WAL, 102 indeksy. O 08:38 SQLite 581 890 048 B, WAL 1 048 576, SHM 32 768. Wielkość pliku zmienia się w trakcie audytu. quick_check tabel intel_premium_calls i dx_jobs zwrócił ok. Polecenia obejmujące całą bazę i dbstat przekroczyły okno zdalnego odczytu. Kontrola FK obserwacji przerwana limitem czasu. Nie traktować tego jako wyniku pozytywnego ani dowodu uszkodzenia. Nie ponawiać ciężkich odczytów na aktywnej bazie. Pełny quick_check i foreign_key_check wymagają aktualnej zweryfikowanej kopii w odrębnym zadaniu. Poprzedni pozytywny wynik po wdrożeniu 12.12 nie obejmuje dzisiejszych zapisów.

Największe **obszary** wg istniejącego dbstat 07:30 CET (knowledge/scheduler.mjs:149–161) to knowledge 294,0 MiB, monitoring 170,2 i intelligence 87,2. Indeksy 223 MiB wliczone w obszary. Klasyfikacja po nazwie przypisuje automatyczne indeksy sqlite_autoindex do monitoring, nie traktować jej jak podziału własności. Brak wiarygodnego rankingu pojedynczych tabel i indeksów oraz osobnego kosztu encji, krawędzi i dowodu. Oszacowanie łącznego kosztu przyrostowego z dwóch okien UTC:

* 23:29–02:29, +22 369 obserwacji, +26 762 encje i +30 642 relacje. KG +54,2 MiB, ok. 2,54 kB/odczyt, cały plik +71,0 MiB, ok. 3,33 kB/odczyt łącznie z innymi zapisami.
* 02:29–06:30, +886 obserwacji, +1347 encji, +2624 relacje, KG +4,6 MiB, ok. 5,44 kB/odczyt. Różne proporcje węzłów i indeksów wykluczają jeden stały przelicznik.

EXPLAIN QUERY PLAN potwierdził indeks pokrywający kg_series dla licznika dx:* i kg_input_groups(last) z tymczasowym sortowaniem B-tree dla rankingu 250. COUNT po zakresie rośnie z liczbą obserwacji, nie jest stałoczasowy. data/api.mjs:10–19 wykonuje agregację i osobny odczyt na serię (1117 celów), przez workera z cache 90 s. Przy wzroście najpierw profilować zimny odczyt, porównać zbiorczy odczyt ostatnich dwóch punktów. Roczne zwiększenie pojemności nie uzasadnia w ciemno dodatkowego indeksu. Worker i store mają autocheckpoint 256, limit dziennika po zwolnieniu 1 MiB, PASSIVE przy konserwacji, stronowy limit 1792 MiB. Rozmiar aktywnego WAL nie jest twardo ograniczony do 1 MiB. Brak śladu czasu wszystkich transakcji.

**Test rewizji, odtworzony lokalnie.** Pamięciowa baza, openStore + registerInputs + knowledge.live, ten sam okres Brent, 70 → 71 → 70. Worker obsłużył trzy zadania, quotes zakończyło na 70, graf current na 71. graph.mjs:134–143 dla danych spoza DX tworzy ID z wartości i pomija istniejący ID nawet jeśli historyczny. Istniejący test knowledge.test.mjs:41–56 kończy się po pierwszej zmianie. Nie dowodzi to wystąpienia takiej sekwencji na VPS. O 08:39 dla 1460 dopasowanych notowań Coinbase zero różnic wartości. Jednak z 1465 notowań pięć z 12.09.2026 nie ma odpowiednika w grafie (BTC, ETH, XRP, SOL, ADA), również brak tej daty dla f-dff (364/365). kg_inbox=0, starszy kursor done. Przyczyna tej konkretnej luki nieustalona. Nie przypisuję jej automatycznie błędowi rewizji. storage.mjs:117 uruchamia aktualizację po zmianie wartości, więc ponowne pobranie identycznego punktu samo nie gwarantuje naprawy.

**Czas wiedzy.** O 08:33 94 613 różnych aktualnych kluczy target/metric/okres/częstotliwość/jednostka, brak duplikatu na tej projekcji. O 08:35 w późniejszym odczycie 2317 z 94 711 bez available_at, w tym 2134 wpisy portowe. Dwie wartości port-activity na cel są różnymi miarami calls i tanker-calls z 04.12, nie dwoma dniami. Dla DX available_at=fetched_at. queries.mjs:136–138 ogranicza dostępność i indexed_at, ale zwraca różne wersje. Do obliczeń trzeba jawnie wybrać ostatnią wersję znaną na datę graniczną, nie dzisiejszą current dla przeszłości i nie wszystkie rewizje. historyczne ts bez czasu publikacji nie pozwala testować reakcji rynku w dniu publikacji.

### Scheduler i zasoby · WARN

Cluster 2352 done i 59 failed ERR_SQLITE_ERROR z 10–11.12 UTC, 107 zakończonych rank i 26 region, po jednym czekającym na następną godzinę. W 72 h 60 wystąpień SQLITE_ERROR w dzienniku usługi, brak trafień SQLITE_BUSY, database is locked i out of memory w tej agregacji. Nie sumować błędów logów z błędami zadań. Nie ustalono treści wszystkich dawnych błędów. KG 45 845 rekordów w fazach 7/30/90 zakończonych, późniejszy skan 4921 notowań done. Worker priorytetyzuje live przed historią, zadania DX trafiają także do live. Stan kolejki KG 2 → 76 → 54 → 0 w odczytach ok. 08:29–08:39, dx_pending 0. Dane nadal napływają.

|metryka|ostatnie 24 koszyki godzinowe|dostępna część 72 h|
|---|---:|---:|
|próbki kolejki|13791|17273 (30 koszyków)|
|średnia / zaobserwowany szczyt|30,83 / 1292|31,89 / 1292|
|największy zarejestrowany lag|316,5 s|316,5 s|
|próbki pauzy / spowolnienia|347 / 229|392 / 283|
|live / history KG|80578 / 0|105812 / 0|
|CPU procesu średnia / maks. z próbek|1,67 / 10,61%|1,27 / 10,61% (61 pomiarów)|
|RAM cgroup średnia / maks.|289,7 / 392,7 MiB|242,0 / 392,7 MiB|
|RSS średnia / maks.|232,7 / 260,3 MiB|213,1 / 260,3 MiB|
|event loop średnia / maks.|41,72 / 49,25 ms|42,70 / 59,97 ms|

Niepełne godziny na końcach, ostatnia próbka zasobów 06:30 UTC, rollup do 07:25 UTC. 80 578 / 2032,45 s raportowanego czasu partii ≈ 39,6 rekordów/s pracy, nie stała szybkość dopływu. Pauzy to próbki, nie incydenty ani sekundy, kadencja zależy od stanu. Brak dowodu stałego zalegania, nie ma ciągłej telemetrii innych projektów.

VPS 1 rdzeń, RAM 1024 MiB, dostępne 459 MiB, swap 0, load 0,02/0,08/0,08 o 08:23. Inne duże procesy ok. 81/67/45/43 MiB RSS, nie sumować z cache i całym cgroup. GlobalPulse 373 → 291 → 354 MiB o 08:23, 08:27, 08:38. Trzy dwusekundowe różnice usage_usec o 08:27 ok. 0,070%, 0,075%, 0,106% jednego rdzenia, średnio ok. 1,7% od startu. 0 restartów, OOM, max i throttled w usłudze, ale memory.events high 53 530 → 55 151. To rzeczywista presja także poza godzinowymi próbkami. Nie można przypisać zmian wyłącznie DX lub wykluczyć wpływu audytu. Działa 70%, MemoryHigh 448 i Max 512 MiB, jeden worker, brak nadpisania domyślnego BALANCED (100, w presji 30), heap 96/16 MiB, cache 32/16. Zachować, bez PERFORMANCE.

### Dysk, kopie i v0.3.1 · FAIL dla pełnych 4 GiB

Dysk 9980 MiB, dostępne 4315 → 4302 → 4314 MiB. /var/lib/globalpulse wskazuje na private/globalpulse, nie liczyć ponownie. W katalogu danych poza SQLite i WAL/SHM telemetria podaje 0 B. /opt/globalpulse/releases 278 MiB, 15 wydań, aktywne node_modules 75 MiB zawarte w wydaniach. /var/log 135, /tmp 9, /var/cache 10, /home 33 MiB łącznie, bez inspekcji treści innych projektów. Kopie pre-gui 526 MiB (dwa pliki), pre-data 285, pre-comtrade 431. Cztery pliki 268943360 / 281804800 / 298708992 / 451325952 B, root 0600. Obecny stan po porządkach nie dowodzi, kto usunął wcześniejsze pliki. Audyt niczego nie usuwał. Maintenance 03:00 CET raportuje odzysk 2 294 840 B, nie jest to oszczędność audytu.

Przy dzisiejszych 556 MiB przyrost do 4096 wymaga 3540 MiB. Pozostałoby 774 MiB, mniej niż rezerwa 1024, jeszcze przed kolejną kopią. Pełne 4 GiB **nie są bezpieczne**. Dla porównania przy 2048 pozostałoby 2822, a przy dodatkowej kopii 1792 tylko 1030. Proponowane 3840 SQLite, 3200 ostrzeżenie, 3600 optymalizacja, 4000 stop i bufor 96 są logicznie uporządkowane, lecz obecny system skraca historię już poniżej 1500 wolnych (store.mjs:105). Zachować wyższy próg wolnego miejsca, zarezerwować miejsce na trwające zapisy, sprawdzoną kopię i przygotowanie następnej. Przy pełnym DB i dwóch kopiach przed rotacją trzeba liczyć przejściowo nawet 4096 + 3×3840 + 1500 MiB plus system, wydania i inne usługi. Nawet przy utrzymaniu tylko jednej obecnej kopii potrzeba dodatkowo co najmniej 4566 MiB dla 3840 i rezerwy 1500 po dojściu do 4096, bez wzrostu sąsiadów. Wcześniejsza rotacja może odzyskać część, nie pokrywa tej różnicy.

**Scenariusz zapotrzebowania w MiB, nie pomiar przyszłości.** Poza skokiem importu 02:29–06:30 UTC plik urósł o ok. 10 MiB w 4 h, w oknie 19:29–23:29 o ok. 11 MiB. Zastosowano 556 + 90 jednorazowej rezerwy na dalszy import (~27 tys. × 3,33 kB) + mnożnik × (30×min(d,730) dla KG + 18×min(d,90) dla monitoringu + 12×min(d,180) dla Intelligence). Uproszczone grupowanie po retencjach, bez przyszłych usług. Udziały na podstawie przyrostów 4,6/3,3/2,1 MiB w drugim oknie dnia audytu. Zbyt krótka historia na prognozę punktową. Pomija część długowiecznych indeksów, rewizji, raportów i trwałego ledgera. Rzeczywiste ograniczenia mogą zatrzymać wzrost znacznie wcześniej.

|dni|0,5×|1×|1,5×|
|---:|---:|---:|---:|
|7|856|1066|1276|
|30|1546|2446|3346|
|90|3346|6046|8746|
|365|8011|15376|22741|
|730|13486|26326|39166|

W środkowym wariancie presja SQLite ok. dnia 19, nie czekać do 90. Tylko trzy strumienie migawkowe w 24 h dodały 5737 dowodów. Rutynowe tidy usuwa do 350 starych obserwacji co 6 h i w oknie 03:00, czyli rzędu 1400–1750/d. Jeśli tempo przetrwa do wygaśnięcia, retencja może nie nadążyć. Pod presją SQLite od ok. 1768 MiB lub danych od 1800 MiB tryb urgent może kasować 1200 najstarszych wydarzeń w kolejnych cyklach bez testu wieku (scheduler.mjs:124,195–210). Nie stwierdzono bieżącego uruchomienia tej ścieżki. Kontrolować pojemność teraz, nie po utracie historii.

### Rekomendacje do osobnej decyzji

* Przed każdym wydaniem obliczyć miejsce na staging, WAL, spójną kopię online SQLite i margines innych usług. Zachować bieżące i poprzednie sprawdzone wydanie oraz maksymalnie dwie ostatnie zweryfikowane kopie po rotacji. Przed usunięciem starszej sprawdzić sumę, quick_check, FK, odczyt ledgera i kursorów, test odtworzenia na izolowanej ścieżce oraz możliwość uruchomienia starego kodu. Przy braku miejsca alarm i przerwanie wdrożenia. Opcjonalna kompresja po pomiarze, osobna szyfrowana kopia poza VPS na zatwierdzonym zasobie. Jeden serwer nie chroni przed utratą wolumenu.
* Poprzednie wydanie 39ad7fc istnieje, wskazanie w pre-comtrade-v030/release rozwiązuje się. Rutynowy rollback oznacza zatrzymanie usługi w oknie, atomowy powrót symlinku i zgodnej konfiguracji, start na bieżącej bazie i kontrolę HTTPS, sesji, SQLite, kosztów i kursorów. Stary adapter Comtrade miał błąd. Odtworzenie starszej bazy wyłącznie awaryjnie po zabezpieczeniu nowszego stanu. Nie testowano przełączenia.
* Przed 4 GiB zoptymalizować zakres powtarzanych zapisów i sprawdzić rotację. Zmierzyć 7–14 dni bez początkowych importów. Jeśli wolne miejsce po odjęciu planowanego wzrostu i backupu spadnie poniżej 1500 MiB lub do limitu pozostaje mniej niż dwa cykle wydawnicze, rozszerzyć przestrzeń. Utrzymać wartościowe serie. Dla DX warunkowy pilot 150 tys. zamiast 115 tys. dopiero po uzyskaniu miejsca i pomiarach. Dodatkowe 35 tys. przy 3,33–5,44 kB to ok. 111–182 MiB plus margines. To ograniczenie historii, nie wszystkich zapisów live. Najpierw dostępność AGSI, luki i poprawny zakres ALSI, potem kolejne kraje. Dłuższy szereg miesięczny ma niski koszt, ale wymaga odrębnej decyzji ponad 730 dni.
* 80% CPU warunkowo po pomiarze równoległej pracy usług. Zostawia nominalnie 20% rdzenia, bez gwarancji dla każdego procesu. Utrzymać próg spowolnienia 55%, load 0,8/1,35, loop 80/180 ms, presję przy 80% cgroup i minimum 160 MiB RAM. Najpierw rejestrować czas presji, nie tylko liczbę próbek. Jeśli przy rosnącej kolejce, stałym dopływie i opóźnieniu >15 min przez godzinę proces dochodzi do 70%, a inni zużywają poniżej 20%, przetestować 80%. Przy równoczesnej presji innych usług rozważyć dodatkowy rdzeń. Przy trwałych high, braku 160 MiB lub OOM zapewnić zapas RAM VPS przed zmianą pamięci usługi. Sam wzrost CPU nie rozwiązuje presji pamięci. Progi decyzyjne są propozycją.

## Dodatkowa kontrola istotności według zegara źródłowego

W załączniku exposure sekcja event_time wykorzystuje ts (może być publikacją, pomiarem lub czasem zdarzenia), brcat to podzbiór high=1, groups_by_job to stany zadań utworzonych w oknie, document_quality jakość dokumentów GPT event. Powtórny przekrój wykonany o 08:44 CET z tą samą granicą czasową, może objąć późno otrzymane dane. **239/5935 (4,03%)** wstrząsów po ts, w tym 202 USGS i 37 EMSC. Pierwszy odczyt przed dopływem korekt dał 199 i 37. Po tej samej osi w grupach 233/5821 (4,00%), w publikacjach 37/41. Wśród 5935 aż 1825 z hfmodels. Wszystkie 11 pozycji high z tej doby pochodzi z NVD. Alertów może być więcej, bo wybór obejmuje grupy do 48 h wstecz. 33 pełne dokumenty event i 8 częściowych z 41. W historii 9 częściowych z 88 i 23 bez współczesnej etykiety, nie imputować jakości legacy. 758 zadań utworzonych w dobie, w tym 702 cluster, 24 rank i 24 connections. 756 ukończonych, 2 oczekiwały. Agregaty intel_daily mają 125 odroczeń i 0 cache w 5 zachowanych dobach, to inna metryka niż cached tokens.

## Bezpieczeństwo · WARN

O 08:27 z VPS HTTPS / zwróciło 200 (198 ms), /api/data i /api/knowledge/operations bez sesji 401 (80 i 127 ms). To próbki dostępności, nie opóźnienie autoryzowanych analiz. Nginx na 8794 TLS 1.2/1.3, wymuszone Host i proto, ciało do 8k. Express nasłuchuje na loopback, kontroluje host/proto, JSON 4 kB, POST wymaga zgodnego Origin, bez otwartego CORS. scrypt, timingSafeEqual, 8 prób/15 min globalnie, losowe 32 B, przechowywany hash, 12 h, do 32 sesji, Secure/HttpOnly/SameSite Strict i __Host- dla HTTPS (index.mjs:39–86,204). Restart unieważnia sesję. Globalny limit może pogorszyć dostępność logowania. DynamicUser, NoNewPrivileges, ProtectSystem=strict. Sprawdzone pliki kluczy i kopie ustawień root 0600. Nie odczytywano sekretów.

W kontrolowanych ścieżkach parametry SQL są wiązane, limity serwerowe, bez dowolnych poleceń, React tekstowy i CSP, store.mjs:17–25 filtruje schematy URL i dane logowania. Router odrzuca przekierowania, DX ma ograniczone wyjątki 302 bez kluczy (engine.mjs:74–82), starszy fetch sources.mjs:17 dopuszcza follow, zalecana spójna polityka hostów. Scheduler zapisuje skrócony message błędu, sam limit długości nie zapewnia redakcji sekretów. Nie znaleziono dowodu wycieku w sprawdzonych polach. Traktować dane i pytania jako niezaufane, zachować brak narzędzi modelu i testy wstrzyknięć. npm audit --omit=dev wykazał 0 zgłoszeń dla zależności wykonawczych. Nie obejmuje to gwarancji bezpieczeństwa całego łańcucha, pełnej konfiguracji TLS i logów, testów ofensywnych ani wszystkich tras.

## GUI, testy i ekspozycja · PASS dla prób nawigacji, WARN dla użyteczności

13.12 08:25 oraz 08:35–08:38 CET, izolowana SQLite i lokalny Chromium z blokadą OpenRouter. 168/168 npm test, 0 pominiętych, 14,93 s, npm run build z tsc zakończony, ostrzeżenia bundlera, JS 613,83 kB przed gzip. 7 rozmiarów 1920×1080, 1440×900, 1366×768, 768×1024, 390×844, 375×812 i 844×390. Login, Feed, historia handlu, 12 źródeł DX, graf i liczniki, odmowa anonimowych odczytów i POST control. Zero przepełnienia strony i błędów JS. Od rozpoczęcia nawigacji przez otwarcie wykresu i źródeł do pomiaru Dashboardu 934–2166 ms, 16–20 żądań. Graf 331–448 ms, 6 żądań. Dodatkowo 1440 i 390 px, Brent, chronologia, ścieżki, zasoby, AI Intelligence, Analyst, briefingi, alerty z lokalnym odczytaniem i archiwizacją, Operations, powrót do grafu. Po 31,5 s na obu 14 żądań API łącznie z pozostałym pollingiem, brak błędów strony. Nie dowodzi to 14 identycznych zapytań. Brak płatnego ruchu testowego.

Masonry i mapa czytelne w badanych widokach, na telefonie zakładki AI przechodzą do drugiej linii. Dotarcie do grafu wymaga przewijania. Źródła i filtry są dostępne, lecz początkowa kolejność kart może tworzyć obraz dominacji. feed.mjs:97–129 bierze 15 ostatnich, tylko 5 highlights i 5 pozycji obserwacji, ranking ponownie premiuje oficjalność, poziom i świeżość. Głębszy filtr nie przywróci tekstu nigdy niezakwalifikowanego do modelu. Country Explorer pobiera 20 zdarzeń, mapa limituje 700/1050/1500 wg zoomu (index.mjs:118,160). Analyst wybiera 7 z puli dopasowań (agent.mjs:365–377), kontekst DX wybiera do jednego szeregu na źródło, dla Comtrade LIKE '%' bez wymogu konkretnego produktu (data/context.mjs:9–19). Ryzyko nietrafnego kontekstu. W Knowledge Explorer pokazywać osobno aktywność pomiarową i nowe ustalenia. W widokach ogólnych proponuję domyślną syntezę i wyraźne oznaczenia źródło/obserwacja/interpretacja/hipoteza oraz zachowanie pełnego dostępu w warstwach i listach.

Poprzednie pomiary 12.12 w docs/knowledge.md:253–280 obejmowały krótszy scenariusz do Feed (489 ms), na kopii domains zimny 1821 ms i p95 ciepły 1,6 ms. Nie porównywać bezpośrednio ani nie przenosić na większą dzisiejszą bazę. Nie powtarzano pełnego testu DnD i migracji preferencji, każdej warstwy i interakcji inspektora, awarii sieci, każdej zmiany filtrów i zachowania zoomu, wielogodzinnej stabilności, VoiceOver ani Safari na fizycznym iPhonie. Autoryzowany widok produkcyjny nie był podstawą testów. Wnioski o treści pochodzą z bazy i kodu, wnioski o prezentacji z lokalnego klienta.

## Gotowość statystyczna · CONDITIONAL GO

Liczby w series.csv to grupy źródło × częstotliwość, min/max punktów current na cel i jednostkę, niekiedy kilka miar (port-activity). Daty to krańce okres_start, a nie publikacje. Luki liczone tylko dla DX pomiędzy skrajnymi zachowanymi okresami według kalendarza serii. ? oznacza brak takiej kontroli, w tym niezweryfikowane kalendarze handlowe. Nie imputować zer, nie zakładać stałej metodologii po zmianie wersji ani dostępności punktu od początku okresu. Dla każdej serii wymagać klucza źródło/encja/miara/wymiary/jednostka/waluta/częstotliwość/metoda, rozłącznych okresów i pochodzenia. Data pomiaru to osobna oś od publikacji, pobrania i indeksacji. Brak wystarczającej historii faktycznych opóźnień publikacji. Np. 08:44 ostatnie Brent 08.12, DFF 10.12, S&P i NBP EUR 11.12, BTC 12.12. To wiek okresu, nie czas niedostępności dostawcy.

Propozycje warunków do kalibracji, bez wdrażania metod. B = ruchoma baza, MAD i EWMA po min. 30 porównywalnych punktach i kontroli pokrycia (np. 90% okna). Z-score po min. 60, przy niezerowej wariancji i uzasadnionym rozkładzie lub na odpowiednich transformacjach. MAD=0 wymaga odrębnej obsługi. Trend opisowy od 12 okresów, bez wnioskowania o istotności. Sezonowość wymaga kilku pełnych cykli (propozycja min. 3). Anomalie dopiero po analizie zmian metodologii i walidacji na następnym okresie.

|szereg i domena|dostępność|co można rozpocząć po bramkach|ograniczenie|
|---|---|---|---|
|PortWatch, transport|721–723/dzienny cel|B, dzień tygodnia, trend, MAD tranzytów Ormuz|tony są estymacją, święta i przerwy AIS, za mało na roczną sezonowość|
|ERA5, klimat|240–660/dzienny|B i trend HDD18 Warszawa, porównania w jednej porze roku|punkt, model, bez wieloletniej normy klimatycznej|
|EIA, energia|103 tygodnie, 21 miesięcy|B, MAD i EWMA zapasów, trend LNG|sprawdzić datę końca tygodnia i rewizje, WPSR 1 bez bazy|
|GIE|ALSI 691–728, AGSI 16 dni|ALSI warunkowo B na ciągłych fragmentach, AGSI obserwacja|najpierw potwierdzić definicję dtmi i jednostkę, odblokowanie historii osobno|
|Eurostat|20–23 miesiące, 7 kwartałów|opis zmian HICP, niepewność PKB|rozróżnić r/r, kw/kw, NSA, SCA i rok bazowy|
|NY Fed|23 miesiące|trend GSCPI|brak dawnych wersji publikacyjnych|
|Comtrade|1–22 miesięczne, 1 roczny|trend tylko ciągłych serii ≥12, bez wniosków z jednego roku|HS, reporter, kierunek, partner, oszacowania, jednostki|
|FX, FRED, krypto|ECB 67, NBP 253, Brent 251, WTI 249, S&P 252, krypto 292 bieżące na parę|warunkowo B na zmianach i kontrola zmienności|najpierw kalendarze, luka 12.09 i poprawna obsługa wersji|
|ADS-B, meteo-grid, jakość powietrza|1–98, 120 i 62 próbek na cel, kilka dni|kontrola próbkowania|nieregularność i zmiany komórek, za krótka historia|
|legacy porty, populacja, sankcje, ENTSO-E|1 okres, baseline list, brak zasilania energii elektrycznej|tylko katalog|brak dynamiki lub dostępu|
|wiadomości, wstrząsy, cyber, FAA|ok. 4 dni pozyskania, różne okna publikacji|najpierw deduplikacja i ekspozycja|włączenie feedu, powtórki, powielone alerty i filtry imitują zmianę zjawiska|

**Metody odroczone.** Korelacje między domenami dopiero na jawnie zsynchronizowanych zmianach (np. dzienne tranzyty agregowane do tygodni EIA, bez powielania wartości tygodniowej), wspólnym pokryciu i kontroli trendów. Proponuję ≥100 wspólnych punktów po transformacji, oszacowanie efektywnej próby przy autokorelacji, z góry ustalone opóźnienia, korektę wielokrotnych testów i ocenę poza okresem doboru. Event studies wymagają odrębnych incydentów z wiarygodnym momentem informacji, okna kontrolnego, kalendarza rynku i niezależnej próby. Bez tego NO-GO dla wnioskowania z opóźnień. Nie mylić powtarzalnego cyklu pobrań z relacją gospodarczą.

v0.3.2 ma węzły, czasy, ścieżki i tabele hipotez, ale 0 kg_hypotheses. Potrzeba obserwowalnych warunków, alternatyw, czynników zakłócających, niezależnych originów i odtwarzania wersji. v0.3.3 ma 2 wpisy feedback, niewystarczające do uczenia. Brak wykazanej historii prognoz, etykiet wyniku, kalibracji, dryfu i bezpiecznego wycofywania wag. Są to zadania przyszłe. Użycie już dziś częstości alertów czy krawędzi jako ryzyka zniekształciłoby wyniki.

## Rejestr ustaleń i zależności

Nie potwierdzono P0. Numery P1 dotyczą wskazanego zastosowania. Prawdopodobieństwo opisuje powtarzalność problemu lub ryzyko skutku, bez przypisywania częstości populacji na podstawie prób celowych. Nakład S mały, M średni, L duży. Ścieżki skrócone jak w analizie powyżej. Wszystkie zmiany wymagają osobnej decyzji.

|ID i obszar|dowód, skutek i ryzyko|zalecenie i nakład|warunek oraz test odbioru|
|---|---|---|---|
|P1-01 wersje|knowledge/graph.mjs:134–143, 70→71→70 pozostawia 71. Pewne w reprodukcji, nieznana częstość. Błędna baza zmian|L, rozdzielić tożsamość wersji od wartości i ponownego odbioru|przed użyciem rewizji, odtworzyć A→B→A, A→A, restart i spóźnioną korektę. Jedna wersja bieżąca, poprawna historia dostępności|
|P1-02 czas i kompletność|knowledge/scheduler.mjs:76–115, storage.mjs:117, queries.mjs:136. Braki z 12.09 i brak czasu dostępności potwierdzone. Wysokie ryzyko błędnej chronologii|L, uzgodnienie źródło–graf, wersje na moment odcięcia, jawne luki, wykluczenie niepewnych serii|po 01 dla analiz historycznych. Test granicy retencji, DST, weekendu, opóźnionej publikacji i korekty. Zero przyszłych wersji w próbie|
|P1-03 wybór incydentów|intelligence/events.mjs:34–60, agent.mjs:169–186, selection.mjs:46–62. Wysokie, 37/41 i #98. Wypieranie domen, ryzyko wielokrotnego liczenia|L, wspólna tożsamość incydentu i selekcja przed płatną kolejką|przed użyciem częstości wydarzeń, testy sejsmiczne i mieszane poniżej|
|P1-04 ekspozycja alertów|expansion.mjs:83–92, agent.mjs:209–235,311. Szum potwierdzony 160/176, możliwe zajęcie limitu, brak dowodu utraty konkretnego pilnego alertu|M, wzbogacenie kontekstu, osobna ścieżka pilna i zbiorcze powiadomienia|wspólny ID z 03, test pełnej puli, eskalacji, archiwizacji, wyciszenia i awarii AI przed sygnałami do użytkownika|
|P1-05 wartość publikacji|briefing.mjs:19–27,45 i próbki review. Las VeGAS, #95 PST→CST. Powtarzalne błędy promocji i kontekstu, ryzyko fałszywego wniosku|L, granice terminów, kontrola treści po walidacji technicznej, jawny status skrótu|po 02–03 przed użyciem dokumentów jako wejścia. Test strefy, miejsca, sprzeczności, braku skutków, częściowej publikacji|
|P1-06 pojemność i odtwarzanie|knowledge/scheduler.mjs:124–143,195–210, scenariusz 774 MiB zapasu. Wysokie przy pełnym limicie, bieżącej awarii brak|M, zapewnić przestrzeń i zweryfikować kopię przed zmianą limitów|przed wzrostem obciążenia. Kopia na oddzielnej przestrzeni, pełne kontrole, próba odtworzenia, test progów i zatrzymania backfillu|
|P2-01 nawigacja|intelligence/api.mjs:27–28, src/intelligence.tsx:250–275, dwie pominięte pozycje, wysokie przy remisach|S, kursor czas + ID|bez zależności, lista z identycznym czasem na granicy stron, każdy ID dokładnie raz|
|P2-02 źródła|sources.csv i DX. Błędy wejść, pauzy, luki, niepewność ALSI, ograniczenie NVD. Wysokie dla pokrycia|M, oznaczenie zakresu, test jednostki z wydawcą, stronicowanie i kontrola limitów, decyzja o wznowieniu AGSI|przed włączeniem danej serii, test 429, brak klucza, zero vs brak, odpowiedź wielostronicowa i niepełna|
|P2-03 trafność grafu i GUI|knowledge/normalization.mjs:183, data/context.mjs:9–19, feed.mjs:97–129. Średnie, szerokie tematy i dobór niewłaściwego produktu|M, filtrowanie po wymiarach, oddzielić aktywność pomiarową od analitycznej|po 02, test HS, dwóch lokalizacji o tej samej nazwie, klimatu i sejsmiki, zachowania pełnej listy|
|P2-04 trwałość i obserwowalność|59 historycznych błędów cluster, liczniki memory.high i niepełne kontrole SQLite. Skutek nieustalony, ryzyko średnie|M, bezpieczne kody etapów błędu i metryki presji z czasem trwania|z 06, test przerwanej transakcji i wznowienia, zgodność liczników i kolejki|
|P2-05 granice zaufania|sources.mjs:17, index.mjs:39–86, scheduler. Ryzyko warunkowe przekierowań, logów i wspólnego limitu logowania|M, dozwolone hosty, redakcja błędów i izolacja limitów|bez zależności, kontrolowane atrapy odpowiedzi i dwóch klientów, zero sekretów w logu|
|P2-06 koszty|ledger.csv, 54/111 odrzuconych. Strata użyteczności potwierdzona, przyszły udział nieznany|M, śledzić przyczyny według kontraktu i koszt użytecznych wyników, bez luzowania walidacji|po 05, regresja na atrapach odrzuceń i przekroczenia budżetu|
|P3-01 interpretacja metryk|historyczny fred, krótkie okna, różne zegary. Średnie ryzyko złej interpretacji|S, rozdzielić aktywne i archiwalne ID, opisać zegar, próbki i udział backfillu|po 02, porównanie GUI z bazą dla niepełnej doby, braku historii oraz zmiany czasu|

## Proponowany plan napraw i regresji

**Najpierw dane i bezpieczeństwo.** Potwierdzić integralność oraz odtwarzalność na spójnej kopii, rozliczyć przestrzeń wraz z WAL i następną kopią. Następnie naprawić wersjonowanie i prowadzić listę dopuszczonych serii z kalendarzem, jednostką, brakami i czasem dostępności. Nie usuwać oryginalnych dowodów. Nie uzupełniać nieznanej daty publikacji datą okresu.

**Przed wykorzystaniem zdarzeń i dokumentów.** Proponowany Intelligence Relevance Engine powinien rozdzielić zapis źródła, obserwację, kwalifikację do analizy oraz alert. Jedna decyzja o incydencie i uzasadnienie dostępne dla mapy, Feed, kraju, briefingu, Analyst i alertów. Widoki mogą wybierać różne poziomy szczegółowości. Zachować wyszukiwanie pełnego zbioru. Oceniać zmianę od ostatniego stanu, siłę dowodu, zakres, skutki, czas i zainteresowania. Po agregacji ograniczać powtórki, premiować pominięte istotne domeny przy podobnej wartości. Bez obowiązkowego zapełniania puli i bez sztywnego parytetu kategorii. Pilne potwierdzone ostrzeżenia muszą mieć drogę niezależną od LLM, bez obchodzenia limitów finansowych.

- Sejsmika. Dopasowanie po ID dostawcy i wzajemnych odwołaniach, następnie czas, odległość, głębokość, niepewność lokalizacji i rodzaj magnitudy. Przy niejednoznaczności zachować oba pomiary i możliwy duplikat. Do kalibracji M <3 zapis, 3–<5 agregacja, 5–<6 ekspozycja, od 6 rozważenie analizy. Na każdym poziomie uwzględnić lokalne tło, bliskość ludności, oficjalne ostrzeżenia, szkody i eskalację.
- Cyber i lotnictwo. Łączyć po dokładnym CVE, zachować producenta, wersje, KEV, udokumentowaną ekspozycję lub jej brak w danych. Grupować rutynowe zmiany. Dla FAA oceniać faktyczny zasięg, czas, zmianę ograniczenia i liczbę dotkniętych połączeń, jeśli znana. Sam kod lotniska nie świadczy o skali.
- Gospodarka, handel, energia i pogoda. Wymagać porównywalnego okresu, jednostki i definicji, zachować rewizje. Grupować ostrzeżenia według zjawiska, obszaru i okresu. Promować udokumentowane skutki oraz rzeczywistą zmianę sytuacji.

**Quality Gate do zatwierdzenia.** Po sprawdzeniu kontraktu weryfikować każde twierdzenie względem wskazanego dowodu, w tym strefę, jednostkę, miejsce, okres i rodzaj pomiaru. „Typowe” wymaga bazy, skutki wymagają źródła. Kontrola redakcyjna na niezależnej próbie powinna ocenić nową informację, znaczenie, alternatywy i konkretne braki. Parafraza pozostaje skrótem. Odrzucić zależne wnioski po utracie przesłanki. Przy awarii zachować użyteczny materiał źródłowy, oznaczyć pochodzenie. Nie zwiększać retry ani budżetu.

**Kryteria proponowane do osobnego zadania.** Aktualne regresje opisane powyżej nie potwierdzają łącznie poniższych zachowań. Dołożyć odrębne przypadki poza próbą kalibracyjną.

|próba|stan stwierdzony lub luka testu|oczekiwany wynik|
|---|---|---|
|rutynowe M1–2, brak innych kandydatów|płatne małe wstrząsy #98|0 wywołań i 0 alertów, wszystkie odczyty dostępne|
|dwa katalogi i sąsiedni wstrząs|podejrzenie dubletu w Rosji, brak rozstrzygnięcia|dla potwierdzonej pary jeden incydent i dwa dowody, odrębny wstrząs osobno|
|mały ze szkodami, duży pilny, niedostępny model|brak pełnego testu ścieżki|oba pilne sygnały widoczne w pierwszym cyklu, oznaczone źródło i czas|
|zalew USGS, NVD i FAA oraz ważny komunikat gospodarczy|37/41, 42/42, osobne listy w raportach|komunikat w pierwszej piątce kontrolnego zestawu i w briefingu, rutynowe dostępne w szczegółach|
|wysokie CVSS, KEV i potwierdzona ekspozycja|160 skrótów NVD|trzy różne uzasadnienia, zero przypisań ekspozycji bez dowodu|
|parafraza, niedozwolona zmiana czasu, brak przesłanki|próba review i #95|zero awansów samej parafrazy i zero błędnych twierdzeń w kontrolnym zestawie, dostępny fallback|
|restart, odmowa budżetu, pełne pule|istnieją testy limitów, brak całej kombinacji|zero podwójnych rezerwacji i utraty chronionych slotów, ≤1 USD także przy odrzuceniach|

Po akceptacji porównać te same wejścia w izolacji przed i po, następnie co najmniej pełny tydzień ekspozycji i kosztów z mianownikami, kontrolą pominięć i niezależnym przeglądem treści. Spadek liczby alertów sam nie wystarczy. Dalej doskonalić trafność kontekstu, nawigację, pokrycie źródeł i telemetrię w ramach zatwierdzonej roadmapy.

## Decyzja i granice audytu

**CONDITIONAL GO.** Technicznie WARN, jakość informacji FAIL w selekcji i publikacji. Po kontroli integralności, pojemności i zamknięciu P1-01/02 dla dopuszczonych serii można ograniczyć start do statystyki jednej serii w obecnych bezpiecznych zasobach. P1-03–05 blokują ścieżkę zdarzeń, sygnały użytkowe i używanie interpretacji jako danych. P1-06 blokuje zwiększenie zajętości do 4 GiB. Brak ENTSO-E i części historii ogranicza tylko właściwe szeregi.

Nie potwierdzono pełnej integralności bazy, odtworzenia kopii, każdego warunku licencyjnego, wszystkich wersji historycznych ani pełnej zgodności urządzeń. Brak niezależnej prawdy odniesienia dla całego grafu, danych o każdej pominiętej informacji i długiego szeregu obciążenia. Ograniczenia i niewykonane testy opisano przy pomiarach. Audyt nie upoważnia do zmian. Następnie decyzja administratora i poprawki, v0.3.1 Statistical Intelligence, v0.3.2 Causal & Hypothesis Engine, v0.3.3 Adaptive Learning & Risk Index. Kolejny kompleksowy audyt przed v0.4.
