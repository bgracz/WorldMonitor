# Knowledge Engine v0.3.0

## Architektura i kontrakty

Express, React, SQLite. Bieżące źródła i agent PREMIUM działają w tym samym
procesie co dotychczas. Jeden worker z limitem starej generacji V8 96 MiB, młodej generacji 16 MiB i
oddzielnym cache SQLite 16 MiB przetwarza partie z tej samej bazy WAL.
Wyzwalacze zapisują klucze zmienionych danych do `kg_inbox` w transakcji
źródła. Worker zapisuje graf, licznik i pozycję wejścia atomowo. Wysoki
priorytet mają nowe dane. Stała kotwica i kursory `(czas,rowid)` wyznaczają
przedziały 7, 30 i 90 dni. Skan nie pobiera ponownie źródeł. Zmiana
algorytmu wymaga własnego kursora oraz przygotowanego zakresu rekonstrukcji.
Kontrakt wersjonowany jest przez `kg-3` dla nowych relacji.

| Tabela | Kontrakt |
| --- | --- |
| `kg_entities`, `kg_aliases`, `kg_unresolved` | Typowane identyfikatory z przestrzenią dostawcy. Alias ma pochodzenie. Niejednoznaczność nie powoduje scalenia. |
| `kg_evidence`, `kg_sources`, `kg_mentions` | Kompaktowy fakt, URL, jakość, pochodzenie, fingerprint i odsyłacz do encji. Niezależność nieznanych publisherów nie jest liczona. |
| `kg_observations` | Miara, jednostka, waluta, okres, częstotliwość, dostępność, jakość, link i rewizja. Ponowny identyczny odczyt zachowuje tożsamość. |
| `kg_relations`, `kg_relation_evidence`, `kg_revisions` | Krawędź kierunkowa lub kanonicznie posortowana symetryczna. Do 16 wspierających i 16 podważających dowodów oraz do 16 istotnych rewizji. |
| `kg_hypotheses`, `kg_hypothesis_reviews` | Kontrakty na hipotezę i jej ocenę według stanu wiedzy na czas sformułowania. Przyszłe wersje dostarczą wykonanie. |
| `kg_state`, `kg_inbox`, `kg_daily_metrics`, `kg_resource_metrics`, `kg_daily_resources` | Kursory, kolejka, metryki robocze, próbki godzinowe i podsumowania dzienne. |

Czas pomiaru, punkt lub przedział zdarzenia, publikacja, pozyskanie i
indeksowanie mają odrębne pola. Czas publikacji artykułu nie opisuje daty
zdarzenia. Historyczny snapshot bez czasu wpłynięcia ma `NULL` w
`available_at`. Zapytanie punktowe wykorzystuje czas indeksowania jako
konserwatywną granicę. `current` to bieżąca wartość serii. Rewizja pozostaje
w `supersedes`. Warstwa źródeł cenowych odróżnia m.in. Brent spot, WTI
spot i waluty kwotowane. Brak weekendowego odczytu pozostaje brakiem.

## Relacje i dowody

Wspólne jawne encje i indeks czasu zawężają pulę do najwyżej 100 kandydatów
na zdarzenie. Okna wynoszą 7 dni dla ropy, 30 dla handlu i 30 dla pozostałych
kontrolowanych tematów. Okna są parametrem silnika. Dla dalszych czasowo dopasowań wymagany jest dodatkowy wspólny kontekst nagłówków. Filtr czasu, rodzaju
encji, duplikacji treści i zgodności kontekstu ogranicza publikację.
Geografia sama nie tworzy związku gospodarczego. Wynik jakości rozkłada się
na jakość źródła, identyfikację, niezależne pochodzenia, kompletność, jednostki,
przesłanki czasowe i sprzeczne dowody. Ocena nie jest prawdopodobieństwem.

`LOCATED_IN` i `PART_OF` wynikają z kodów i klasyfikacji źródła,
`MENTIONED_IN` z jawnych nazw. Dwa materiały z dopasowaną encją dają
`RELATED_TO` albo `SAME_TOPIC`. `OBSERVED_FOR` i `SUPPORTS` zapisują
pomiar. `PRECEDES` dotyczy rozłącznych okresów zgodnej serii.
`EXPOSED_TO` nazywa mierzony surowiec. `DEPENDS_ON` wskazuje walutę
kwotowaną. `CONTRADICTS` zachowuje nowszy i poprzedni różny odczyt tej
samej serii i okresu. Powielenie sygnału nie nadaje mu niezależności.
Hipotezy GPT-OSS nie zapisują krawędzi grafu. Korekta v2 odróżnia stawki energii od ceł. Oznacza poprzednie błędne krawędzie jako nieaktualne i zachowuje ich dowody oraz rewizje. Typy statystyczne i
przyczynowe mają deklaracje dla kolejnych wersji i nie powstają w v0.3.0.

## Graph Explorer i API

Po zalogowaniu otwórz **AI → Knowledge Graph**. Szukaj po nazwie lub aliasie,
np. Brent, WTI, Polska, Rotterdam albo Handel międzynarodowy. Kliknij wynik
i opcjonalnie ustaw drugi węzeł jako cel ścieżki. Kliknięcie krawędzi otwiera
jej źródła, typ, kierunek, okres, komponenty jakości i rewizje. Widok
Chronologia pokazuje odczyty oraz publikacje. Ścieżki analityczne mają
początkowe zbiory energii i transportu, handlu i infrastruktury oraz
geopolityki i gospodarki. Materiały z tych kategorii zapewniają kontekst.
Wolumeny dostaw i skutki cenowe wymagają odrębnych danych.

Całe `/api/knowledge` jest za wspólną sesją. Odczyty `search`, `entity/:id`,
`relation/:id`, `graph?id=&target=&depth=&quality=&type=&from=&to=&asOf=`,
`timeline?ids=`, `series/:id`, `cases/:name`, `insights`, `operations`
są ograniczone. Czas w API to milisekundy UTC. BFS ma maks. 6 kroków ręcznie,
4 dla zastosowań automatycznych, 150 węzłów, 250 krawędzi i budżet 100 ms
sprawdzany między krokami. Series udostępnia do 2000 rekordów. `POST /control` wybiera profil, pauzę,
konserwację lub raport przez zamknięty kontrakt i kontrolę Origin.

## Storage Guard i Resource Guard

ECO 30, BALANCED 100, PERFORMANCE do 200 rekordów w partii. Worker wybiera
partię po pomiarze pamięci, CPU, obciążenia, opóźnienia event loop i stanu
dysku. Wysokie obciążenie i próg 1800 MiB ograniczają historię. Ostrzeżenie
wynosi 1600 MiB. Przy 1952 MiB wstrzymywane są zapisy wzrostowe, co zostawia
96 MiB rezerwy do granicy 2048 MiB. SQLite ma oddzielny limit 1792 MiB
ustawiany na obu połączeniach. Przy mniej niż 1500 MiB wolnego retencja źródeł skraca się do 7 dni, a przy mniej niż 750 MiB bramka odrzuca zapisy wzrostowe.
GlobalPulse mierzy także WAL, SHM, pozostałe pliki w katalogu danych,
strony wolne i kategorie SQLite przez `dbstat`.

Konserwacja używa ograniczonych operacji usuwania, `wal_checkpoint(PASSIVE)`
i małej partii `incremental_vacuum` przy odpowiednim wolnym miejscu.
Nie ma automatycznego pełnego `VACUUM`. Zegar Europe/Warsaw wykonuje
dobowy punkt konserwacji raz na lokalną datę; regularna praca i wznowienie
historii są ważniejsze od sztywnej godziny. Kandydaci o ograniczonym
wsparciu mają 14 dni, przy presji 2 dni. Krawędzie czasowe mają do 730 dni,
szczegółowe odczyty i agregaty źródłowe do 730 dni, godzinowe metryki 90, dobowe 730.
Standardowa retencja aplikacji i trwały rejestr kosztów pozostają odrębne.
Starsze wartościowe krawędzie zachowują własne kompaktowe dowody.
Logi systemd i katalogi wydań/kopii leżą poza katalogiem danych.

## Konfiguracja, weryfikacja i wdrożenie

`GP_KG_AI_CONTEXT=1` dopuszcza do sześciu powiązanych faktów z adresem i
znanym czasem dostępności, wyłącznie w istniejących wywołaniach GPT-OSS.
Router, dostęp, 48/1500 prób, budżet 1 USD, harmonogram i briefingi bez zmian.
Propozycje wynikające wyłącznie z grafu nie planują płatnego wywołania.
`GP_PAUSE_KNOWLEDGE=1` zapobiega startowi workera przy awarii. Pauza z GUI
wstrzymuje indeksowanie, a odczyty i kontrola zasobów pozostają dostępne.

`npm test`, `npm run build`, `node scripts/knowledge-holdout.mjs`,
`node scripts/knowledge-benchmark.mjs`. Zestaw kontraktowy ma 118 encji
i 120 wariantów relacji, niezależnych od testów jednostkowych. Warianty
relacji pochodzą z 20 scenariuszy i nie zastępują korpusu zweryfikowanych
publikacji. Pomiar 100 tys. wydarzeń jest syntetyczny, wykonywany poza
Mikrusem i nie uruchamia dostawców. Dodatkowo sprawdź przeglądarkę oraz
surowe odczyty i dowody rzeczywiście przetworzone na produkcji.

Wdróż budowę z commita w katalogu release. Skopiuj SQLite mechanizmem
`node:sqlite.backup` i zachowaj ustawienia. Zweryfikuj kopię, schemat i
`foreign_key_check`. Systemd przełącza symlink atomowo. Po weryfikacji
ustaw flagę AI i opublikuj tag. Plan rotacji zachowuje aktualne wydanie,
sprawdzone poprzednie i dwie zweryfikowane kopie przy dostępnym miejscu.
Starsze kopie mogą być rotowane oddzielnie po potwierdzeniu odtwarzania.

Rollback bez cofania bazy. Ustaw `GP_KG_AI_CONTEXT=0` i
`GP_PAUSE_KNOWLEDGE=1` dla ograniczonego rollbacku. Pełny rollback
symlinku i ustawień wykonuje się z zatrzymaną usługą. Przy powrocie
do wydania sprzed Knowledge Engine usuń wyłącznie wyzwalacze `kg_*_insert` i
`kg_*_update` powiązane z tabelami wejściowymi, aby nie rosła kolejka
bez workera. Tabele grafu i rejestr kosztów zachowaj. Kopia jest
awaryjnym źródłem przy uszkodzeniu DB, z analizą zmian od chwili jej wykonania.

## Kolejne wersje

v0.3.1 wykorzysta okresy pomiarów, częstotliwość, jakość i wersję do
szeregów oraz badań opóźnienia. v0.3.2 wykorzysta historyczny stan wiedzy,
hipotezy i wskazania alternatyw. v0.3.3 wymaga osobnego sprawdzenia
metodologii, jakości i rozliczenia zasobów.

## Rewizja Resource Expansion

Produkcyjna usługa ma jeden worker. Systemd egzekwuje MemoryHigh 448 MiB,
MemoryMax 512 MiB i CPUQuota 70%. Knowledge Engine spowalnia przy 55%
CPU procesu, wstrzymuje pracę przy 80% pamięci cgroup lub gdy VPS ma
poniżej 160 MiB RAM dostępnego. Czas operacji zapisu ogranicza profil do
maksymalnie około 90 ms pracy na partię przed zatwierdzeniem. Cache
głównego SQLite wynosi 32 MiB, a cache workera 16 MiB.

Bieżące zdarzenia mają limit 2 mln i 90 dni, grupy 100 tys. i 90 dni,
stare powiązania Intelligence 12 tys. Dokumenty poza briefingami mają
limit 30 tys. i 180 dni. Briefingi mają 730 dni. Rejestr finansowy i
oceny są bezterminowe. Diagnostyka techniczna ma 14 dni. Gdy baza zbliża
się do limitu stron, konserwacja usuwa najpierw porcje najstarszych
surowych zdarzeń i krótkotrwałe dane. Zachowuje to miejsce na szeregi i
dowody. Oddzielny kursor `backfill-quotes-730-v1` uzupełnia wyłącznie
notowania zachowane w SQLite i starsze niż pierwotne okno. Nie odtwarza
usuniętych pomiarów. Pierwotny kursor pozostaje w bazie.

GPT-OSS ma do 20 tys. B kontekstu, do 4096 tokenów wyjściowych,
24 dowody, 6 faktów z grafu, 3 grupy i 90 s timeoutu. Rezerwacja liczy
rzeczywisty rozmiar końcowego żądania z bezpiecznym narzutem i
zadeklarowanym limitem odpowiedzi. Pakiet kompaktowy ma do 10 tys. B
całego żądania i 2048 tokenów wyjścia. Do tego pakietu odnosi się
rezerwa przyszłych briefingów i Analyst. Pełny pakiet korzysta z nadwyżki
po zabezpieczeniu rezerw lub schodzi do wersji kompaktowej. Żadna
ścieżka nie omija weryfikacji ceny, limitu klucza ani budżetu 1 USD.

W konfiguracji Mikrusa tylko `70-resource-expansion.conf` zmienia limity
systemd. Rollback do wcześniejszego v0.3.0 przywraca poprzedni symlink
oraz kopię `settings`, usuwa ten drop-in i wykonuje daemon-reload. Bieżące
SQLite i bezpieczne wyzwalacze zachowaj. Kopia SQLite jest przeznaczona do
odtworzenia po uszkodzeniu. Zachowaj istniejący tag v0.3.0.

Porównanie partii po wdrożeniu uruchamia `node scripts/resource-profile.mjs
<tylko-odczyt.sqlite> <ścieżka-poprzedniego-releasu>`. Importuje ograniczoną
próbkę zdarzeń, grup i notowań do trzech baz w pamięci, bez wywołań modelu
i bez zmian profilu produkcji. Czas pakietu obejmuje też zatwierdzenie i
wpływ schedulera systemowego. Nie jest ścisłym limitem transakcji.

## v0.3.0 · GUI & Knowledge Explorer Update

Dashboard zachowuje identyfikatory paneli, ich kolejność, zwinięcia i ukrycia
w aktualnych preferencjach (bez migracji). Mapa, boczny panel i szeroki Feed
pozostają na swoich miejscach. Masonry przypisuje kolejne widoczne karty do
najkrótszej kolumny. Przy zwykłej zmianie wysokości ResizeObserver przesuwa
tylko karty pod nią. Zmiana liczby kolumn, kolejności, widoczności i zwinięć
pozwala przydzielić miejsca ponownie. Odstęp wynosi 8 px. Progi CSS to 810,
1130 i 1740 px.

W AI → Knowledge Graph otwórz historię lub jakość. Suwak wykresu wybiera
pomiar, a przyciski serii przełączają ich widoczność. Kliknięcie typu
relacji otwiera zmiany tego typu. Karta domeny filtruje listę encji.
Nazwa otwiera podgraf. Linia ciągła ma kierunek, przerywana jest symetryczna.
Powrót do listy zachowuje filtry w bieżącym widoku. Wybór nowego korzenia
centruje graf. Odczyt tego samego korzenia zachowuje pozycje i powiększenie.

### Dane i interpretacja

* kg_flow zawiera stan początkowy i przyrostowe liczniki INSERT i DELETE
  dla encji, relacji, obserwacji i dowodów. Triggery działają w transakcji
  zmiany. Widoczny stan encji pomija nieaktywne. Obejmuje grupy, pomiary
  i twierdzenia. Obserwacje obejmują wersje. Relacje obejmują krawędzie
  techniczne. Zmiana netto to różnica stanów. Utworzenia i usunięcia
  wynikają z różnic odpowiednich liczników.
* kg_rollup przechowuje tylko agregaty. Próbka kolejki przed każdą partią
  workera (typowo 1,35 s w BALANCED, 8 s bez pracy, 15 s przy pauzie).
  Zapis co około minutę oraz przy zmianie okresu. Restart może utracić
  niezapisane próbki ostatniej minuty, bez utraty liczników przepływu.
  Godziny UTC przez 90 dni, doby Europe/Warsaw przez 730 dni. Dobowy
  punkt odniesienia to ostatni pomiar z 90 sekund przed północą.
  Przy braku wiarygodnej próbki lub zerowym mianowniku brak procentu.
  Pierwsza i bieżąca doba mogą być niepełne. Dane do 7 dni są godzinowe.
  Starsze migawki kg_resource_metrics i kg_daily_resources zachowują czas
  pomiaru UTC. Ich zmiany netto są opisane osobno. Bez interpolacji.
* Kolejka to kg_inbox, wiek od najstarszego queued, maksimum zaobserwowane
  i średnia arytmetyczna próbek. Pauzy i spowolnienia to liczby próbek,
  nie czas trwania. Tempo mierzy rekordy na sekundę pracy partii.
  Dane live i historia liczone oddzielnie. Porównanie stanu w ostatnich
  trzech okresach nie określa kompletności źródeł. Praca archiwalna ma
  własne kursory. kg_daily_metrics pozostaje w UTC.
* Worker odczytuje strukturę i jakość co 5 minut przy dostępnych zasobach.
  Wykresy korzystają z ostatniej próbki okresu. Dla wcześniejszych pomiarów
  dostępne są tylko udokumentowane i sporne. Rozkład wsparcia liczy
  bezpośrednie wpisy support, przeciwne dowody liczy oddzielnie. Brak
  wsparcia wymaga sprawdzenia. Rozpoznane origin pomijają nieznane
  pochodzenie medialne i nie stanowią gwarancji niezależności.
  Rozmiar KG to suma stron z dbstat przypisanych do nazw kg_ w istniejącej
  migawce godzinowej, bez automatycznych indeksów o innych nazwach.
* Katalog v1 filtruje aktywne encje po typach i jawnych identyfikatorach.
  Relacje domeny to unikalne krawędzie dotykające jej członków. Obszary
  mogą się nakładać. Ranking liczy różne krawędzie z aktualizacją w oknie
  24 h, 7 lub 30 dni. Rozdziela pierwsze zapisy od aktualizacji, wyłącza
  węzły pomiarów i twierdzeń. Może zawierać backfill, którego nie można
  wiarygodnie oddzielić w starych rekordach. Utworzenie encji przybliża
  first_seen. Zmiana statusu wymaga zachowanej wcześniejszej rewizji.
  Nowy dowód bez zapisu rodzaju zmiany pozostaje zwykłą aktualizacją.

### Odczyty GET /api/knowledge

Wymagana sesja. overview zwraca liczniki i stan workera, growth?days=
przyjmuje 1, 7, 30, 90, 365, 730. domains daje katalog. entities przyjmuje
q (prefiks nazwy lub aliasu), country, region, type, domain, first, since
(daty UTC), minimalne links, proofs, samples i sort spośród recent, name,
first, links, proofs, samples. activity?days=1,7,30 wybiera pojedynczy zakres.
discoveries domyślnie preferuje tematyczne i strukturalne zależności,
all=1 obejmuje wszystkie, type ogranicza do jednego typu. Obie listy
używają page od zera, 25 pozycji. Błędne parametry zwracają 400.
Cache obejmuje maksymalnie 40 kluczy, odpowiednio 4 s dla liczników,
120 s dla katalogu i aktywności, 24 s dla pozostałych. Odczyty ciężkie
działają na jednym istniejącym workerze, maksymalnie cztery w toku.
Po 4 s API może zwrócić 503. Polling 30 s i 20 s dla zasobów zatrzymuje
się w tle, powrót uruchamia odczyt. Ręczne odświeżenie respektuje cache.
Równoczesne identyczne żądania współdzielą wynik. Preferencja gp.knowledge.poll
jest lokalna. Odczyty nie uruchamiają AI.

Zrzuty z testowej bazy Chromium w [docs/gui](gui/) przedstawiają Dashboard
i graf przed zmianą i po niej, w tym rozwinięte widoki na telefonie.
Następne etapy to audyt ogólny, ocena poprawek, v0.3.1 Statistical Intelligence,
v0.3.2 Causal & Hypothesis Engine i v0.3.3 Adaptive Learning & Risk Index.
Układ i eksplorator są już częścią v0.3.0.

### Pomiary 12.12.2026

Chromium na bazie testowej, mediana 7 rozmiarów ekranu. Od nawigacji przez
logowanie do widocznego Feed 578 → 489 ms (mediana 6 żądań API w obu).
Przed zmianą pusty ekran grafu z nagłówkiem 217 ms przed zainicjowaniem
odczytów. Po zmianie 354 ms do widocznych liczników (6 żądań). Punkty
końcowe są różne. Przy 1440 px na tych samych danych zrzut Dashboardu
po skalowaniu do szerokości 1080 miał wysokość 1670 → 1455 px.

Express po lokalnym gnieździe Unix na izolowanej kopii SQLite na Mikrusie,
20 powtórzeń z cache, jedno wejście zimne i grupa trzech równoczesnych.
Czasy w ms, wielkość JSON przed kompresją. To test API bez kosztów sieci.

| GET | Zimny | p50 | p95 | Maks. z 3 | B |
|---|---:|---:|---:|---:|---:|
| overview | 17,8 | 0,7 | 2,7 | 3,4 | 1736 |
| growth 7 dni | 2,5 | 0,9 | 3,4 | 1,4 | 7176 |
| domains | 1821,1 | 0,5 | 1,6 | 2,3 | 3147 |
| activity 24 h | 173,8 | 0,4 | 1,5 | 1 | 752 |
| discoveries | 4,2 | 0,5 | 19,9 | 1,9 | 10241 |
| entities | 6,1 | 0,4 | 0,9 | 1,1 | 5305 |
| entities wg dowodów | 802,5 | 0,5 | 7 | 2,1 | 4782 |

Opóźnienie p95 pętli w tym teście 14,4 ms przy rozdzielczości 10 ms.
Przed wdrożeniem ostatnia próbka produkcyjna wyniosła 41,8 ms przy
rozdzielczości 40 ms. Porównanie tych prób nie mierzy zmiany wydajności.
EXPLAIN QUERY PLAN potwierdził indeksy kg_visible i kg_edge_type_time.
Cztery nowe indeksy jawne zajmowały około 3,5 MiB, tabele kg_flow i
kg_rollup po 4 KiB przy inicjalizacji. Obserwuj koszt sortowania po
dowodach i czasy zimnego katalogu w trakcie audytu.

## Data Expansion v0.3.0

Katalog wykorzystuje przestrzenie dx:energy, dx:climate, dx:shipping,
dx:trade i dx:economy. Wyszukaj nazwę serii albo kliknij jej wiersz
na Dashboardzie i wybierz „Dowody i historia w grafie”. Szereg ma własną
encję ECONOMIC_INDICATOR. Każdy punkt ma OBSERVED_FOR oraz dowód źródłowy.
Do odczytu chronologii wystarczy indeks kg_series. Nie tworzymy dodatkowego
CLAIM i PRECEDES dla każdego punktu nowych serii. Poprzednie wersje wskazuje
supersedes. Wpisy OFAC i UE wiążemy z programem przez konkretne zdarzenie
zmiany rejestru. Wspólna nazwa nie łączy organizacji między rejestrami.
Szczegóły w [opisie importu](data-expansion.md) i [katalogu](data-sources.md).

Roadmapa po tej rewizji obejmuje osobny audyt ogólny, decyzję o poprawkach,
Statistical Intelligence 0.3.1, Causal & Hypothesis Engine 0.3.2 oraz
Adaptive Learning & Risk Index 0.3.3.

## Quality & Reliability · wersje i uzgodnienie
Klucz szeregu uwzględnia cel, źródło, miarę, jednostkę, walutę i częstotliwość. W obrębie okresu ID nowej obserwacji zależy także od poprzednika. Wcześniejszy stan notowania czekającego w kg_inbox zostaje w kg_quote_pending do zatwierdzenia transakcji workera. Spóźniona kopia z wcześniejszym fetched nie zastępuje nowszej wersji. Identyczna wartość, jakość i koniec okresu nie generują rewizji. Historia sprzed migracji może nie obejmować wszystkich stanów pośrednich.

series wybiera ostatnią znaną wersję każdego okresu po ograniczeniu dostępności i indeksacji przez cutoff. Brak czasu pozyskania ogranicza użycie do czasu indeksacji. Publikacja pozostaje osobnym, opcjonalnym polem dowodu. Nie używać bieżącej flagi current do odtwarzania przeszłości. Pozostałe odczyty grafu nie są pełną rekonstrukcją historyczną.

Po dotychczasowym backfillu, przy pustej kolejce i zgodzie Guard, kursor kg_state.reconcile-v2 przechodzi kolejno notowania, zachowane migawki (730 dni), wydarzenia (90 dni, pomiary USGS). Indeks 3 oznacza koniec przebiegu, processed liczy sprawdzone wejścia, added zapisane wersje. DX ma własną kolejkę. Nie zerować kursorów. Na odizolowanej kopii uruchom `node scripts/series-quality.mjs PLIK`. JSONL podaje wymiary, wersje, zakresy, rewizje, publikację i wewnętrzne luki kalendarzowe DX. Pozostałe serie wymagają sprawdzenia kalendarza i metodologii u wydawcy. Nie uzupełniać braków zerami. kg_rollup.duration przypisuje poprzedniemu stanowi odstępy do 30 sekund w jednym procesie i koszyku. Luki i restart nie są czasem pauzy. Licznik high w cgroup mierzy zdarzenia jądra.

## Resource Guard po weryfikacji z 14.12.2026

Każdy scheduler obserwuje osobno wykorzystanie cgroup, RSS, rezerwę VPS, anon, pliki aktywne/nieaktywne, zdarzenia pamięci i PSI. Szacunek pamięci roboczej odlicza do połowy czystego nieaktywnego cache, maksymalnie 64 MiB. Przy wzroście zużycia najpierw ogranicza historię, potem wielkość partii i tempo. Przy faktycznej presji ochroni zapis pauzą. Awaryjne odcięcie działa blisko MemoryMax, przy nowym zdarzeniu max/OOM lub zbyt małym zapasie systemu. Stabilne próbki przez 45 s umożliwiają wznowienie. Limity systemd i dysku pozostają bez zmian. Metryki służą ocenie presji, nie sumuje się RSS i cgroup. Szczegóły, pomiary oraz rozróżnienie bieżących i historycznych odczytów opisano w [weryfikacji produkcyjnej](post-audit-validation.md).

## Statistical & Analytical Intelligence v0.3.1

Obliczenia dzielą jeden worker Knowledge z bieżącym grafem. Mają pierwszeństwo
przed zadaniami historycznymi przy pustej kolejce nowych danych, bez pauzy
i przy włączonej zgodzie Guard na backfill. Jedno przebudowanie szeregu czeka
co najmniej 15 s na kolejne. Sprawdzenie niezmienionego szeregu przesuwa się
na następny po 8 s. Po ograniczeniu zasobów panel może nadal pokazywać
ostatni wyliczony wynik ze znacznikiem czasu.

`GP_STATISTICS`, `GP_REASONING`, `GP_STRUCTURED_EVIDENCE` i
`GP_BRIEFING_V031` tworzą łańcuch zależności. Wyłączenie wcześniejszej
flagi wyłącza funkcje zależne przy kolejnym starcie usługi.
`GP_TREASURY_DEBT` steruje źródłem niezależnie od tych flag.
`GP_V031_EVIDENCE_AT` wyznacza granicę dla porównywalnych okien Reliability.
`GP_DATA_TARGET_MIB` służy wyłącznie do prezentacji celu. Efektywny limit
zmienia się odrębną decyzją po pomiarach zapasu dysku, WAL i kopii. Szczegóły
aktywacji, kopii, bezpiecznego wycofania i pomiarów w [raporcie wydania](v031-release-report.md).

Kolejny etap roadmapy to ocena jakości działających statystyk i briefingów.
Causal & Hypothesis Engine v0.3.2 pozostaje następny po tej ocenie.
Adaptive Learning & Risk Index pozostaje zakresem v0.3.3.

## Roadmapa po audycie v0.3.1

v0.3.1.1 Analytical Quality & Reliability obejmuje poprawę dostawców i kontraktów, dynamiczny katalog, wznawialne statystyki wieloszeregowe oraz analizy z dowodami. [Stan i kryteria odbioru](v0311-release-report.md). v0.3.2 Causal & Hypothesis Engine pozostaje kolejnym etapem po zweryfikowaniu metod, wiarygodności i stabilności. Compute Lab nie jest zależnością żadnego z tych etapów.

Katalog dynamiczny i Statistical Discovery zapisują profile, rodziny, walidację, agregaty i identyfikatory dowodów oddzielnie od zależności semantycznych. Publikacja do grafu i pakiety AI są niezależnymi etapami rollout. [Limity, metodologia i bramki wydania v0.3.1.1](v0311-release-report.md). Rodziny o niedostatecznej rozdzielczości pozostają w widoku diagnostycznym.

Rollout v0.3.1.1 priorytetyzuje poprawki bieżących operacji i katalog aktualizowany przyrostowo. Zwiększenie limitów RAM i publikacja powiązań wymagają zaliczenia odrębnych bramek. [Raport produkcyjny](v0311-production-rollout-report.md) · [Metodologia i granice aktywacji](v0311-discovery-methodology.md).

## Roadmapa v0.3.1.2 · Statistical Calibration & Discovery

Kolejny etap kontroli jakości statystycznej po produkcyjnym v0.3.1.1. Odbiór obejmuje zamrożony preprocessing, osobną próbę PIT, kontrolę błędu wielokrotnych porównań, nieznane cykle, kwalifikację w osobnych kalendarzach i izolowaną kopię danych. Warunkiem przyszłego uruchomienia jest udokumentowana praca trybu obserwacyjnego, kontrola zasobów oraz niezależne bramki Event Studies, grafu i AI. [Checkpoint](v0312-implementation-progress.md) · [Metodologia](v0312-statistical-methodology.md) · [Status wydania](v0312-release-report.md). Następny etap rozwoju to v0.3.2 po tym odbiorze.


W odbiorze 16.12.2026 zintegrowano prospektywny dzienny rejestr PIT. Pakiet podstawowy i zakres obserwacyjny mają osobne bramki. Event Studies, tygodniowe potwierdzanie oraz nowe dowody grafu i AI pozostają odroczone. Nie rozpoczynać fazy przyczynowej przed niezależną oceną realnej pracy systemu. [Raport odbioru](v0312-final-acceptance-report.md).


Odbiór Completion dodał STANDARD, wersjonowaną ponowną walidację, opisową eksplorację kalendarzy i niezależne bramki grafu, AI oraz Event Studies. Kolejne kroki to etapowa obserwacja dzienna i ponowna ocena zasobów. Metod przyczynowych nie aktywujemy na podstawie współzmienności. [Final Completion](v0312-final-completion-report.md).

Rewizja v0.3.1.2 kończy zakres opisowy o fixing NBP według jego
kalendarza publikacji. Dzienny Statistical Discovery ma osobną bramkę
obserwacyjną. Formalne Event Studies, formalne korelacje tygodniowe oraz
publikacja nowych wyników dla AI wymagają odrębnego odbioru. v0.3.2
pozostaje etapem po ocenie wiarygodności i stabilności. [Raport](v0312-final-completion-report.md).

## Zatwierdzona roadmapa

1. v0.3.1.1 — Statistical Foundation.
2. v0.3.2 — Discovery & Reasoning.
3. v0.3.3 — Adaptive Intelligence.
4. v0.3.4 — Global Risk Intelligence.
5. Kompleksowy audyt przed v0.4 — Autonomous Research Platform.

Zakres Statistical Foundation wykorzystuje potwierdzone funkcje
kandydata d079ac7. Odkrywanie obserwacyjne ma oddzielną bramkę zasobową.
