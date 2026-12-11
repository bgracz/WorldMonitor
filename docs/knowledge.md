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
