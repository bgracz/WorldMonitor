# Data Expansion · katalog v0.3.0

Źródła są przeznaczone do prywatnej analizy w zalogowanej sesji.
Adresy poniżej prowadzą do dokumentacji i warunków dostawców. Nie ma
automatycznej akceptacji umów, zakupu dostępu ani eksportu nowych zbiorów.
Przed zmianą sposobu użytkowania sprawdź obowiązujące licencje.
Kolumna „cykl” oznacza odpytywanie bieżące. Historia serii do 730 dni,
o ile dostęp i budżet na to pozwalają. Szczegóły wymiarów są zapisane
w dx_series.dimensions. Klucz encji dx to skrót identyfikatora zadania,
miary, jednostki, geografii, wymiarów i częstotliwości.

| Dostawca i dostęp | Zakres, jednostki i identyfikatory | Cykl |
|---|---|---|
| [EIA](https://www.eia.gov/opendata/documentation.php), [WPSR](https://www.eia.gov/petroleum/supply/weekly/), podawać EIA | psw02.2.csv bez klucza. Tylko Weekly, tydzień do daty Date włącznie. WCESTUS1, W_EPC0_SAX_YCUOK_MBBL, WCSSTUS1, WGTSTUS1, WDISTUS1 w tys. baryłek. WCRFPUS2, WCRIMUS2, WCREXUS2, WGFUPUS2 w tys. baryłek/d. WPULEUS3 w %. Wariant API v2 GP_EIA_API_KEY dodatkowo gaz w BCF i miesięczne wydobycie i LNG w MMCF. CSV obejmuje bieżący tydzień i kolejne publikacje. | 6 h |
| [GIE AGSI+](https://agsi.gie.eu/) i [ALSI](https://alsi.gie.eu/), [warunki](https://iip.gie.eu/data-usage), GP_GIE_API_KEY | Atrybucja GIE AGSI/ALSI. EU, PL, DE, FR, IT, NL. Dzienne full (%), gasInStorage, workingGasVolume (TWh), injection, withdrawal (GWh/d). ALSI lngInventory, dtsc, sendOut, dtrs, dtmi według dostępnych pól LNG, gazu i energii. Wymaga potwierdzenia jednostek na koncie. | 6 h |
| [ENTSO-E Transparency Platform](https://transparency.entsoe.eu/), GP_ENTSOE_API_TOKEN, zgodnie z zasadami ponownego wykorzystania platformy | PL, DE_LU, FR, CZ, ES, NL. Kody EIC w licensed.mjs. A65 obciążenie, A75 generacja według PSR, A11 wybrane kierunki PL–CZ, NL–DE_LU, FR–ES w MWh. OZE w % raportowanej generacji. A44 hurtowa średnia ważona czasem w EUR/MWh. Doba UTC, 96 kwadransów, moc MW razy czas, rozdzielczości 15/30/60 min. Dzień UTC może obejmować części dwóch lokalnych dób giełdowych. | 1 h |
| [Eurostat Statistics](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-introduction), bez klucza, wskazać Eurostat | PL, DE, FR, IT, ES, CZ, NL, EA21, EU27_2020 w dostępnych przekrojach. prc_hicp_minr RCH_A TOTAL/CP01/NRG w % r/r, une_rt_m PC_ACT SA, sts_inpr_m PRD i sts_trtu_m VOL_SLS SCA oraz sts_inpp_m PRC_PRR NSA (2021=100), ei_etea_m BAL_RT poza EA21 mln EUR NSA. Miesiące. Kwartalnie namq_10_gdp B1GQ CP_MEUR NSA i CLV_PCH_PRE SCA (% kw/kw). Zachowane flagi JSON-stat. | 24 h |
| [IMF PortWatch](https://portwatch.imf.org/), publiczne usługi ArcGIS, wskazać IMF PortWatch | Daily_Ports_Data, port1114 Rotterdam, port380 Gdańsk, port381 Gdynia, port1201 Singapur, port1188 Szanghaj. Dzienne zawinięcia ogółem, kontenerowce, tankowce, masowce, szacunki importu i eksportu (t). Daily_Chokepoints_Data, chokepoint1/2/5/6 Suez, Panama, Malakka, Ormuz, tranzyty ogółem, kontenerowce i tankowce. Bieżące mapy pozostają szerokie. | 3 h |
| [UN Comtrade](https://comtrade.un.org/en/api-docs), GP_COMTRADE_API_KEY, tylko bezpłatna subskrypcja i analiza wewnętrzna | C/M i C/A, HS z wersją odpowiedzi, M/X, reporter 842/156/616/276/250/826/392/410/699, partner świat i Chiny albo USA. 2709, 271111, 271121, 27, 2701, 72, 74, 10, 8541, 8542, 87, 84. Pozycje nakładają się, nie sumować. USD, kg i ilości wg jednostki. Dane raportera oraz publikowane agregaty UN Comtrade w oryginalnym HS, bez uzupełniania lustrzanego. Wartość i masa mają odrębne oznaczenia jakości. | 24 h |
| [Federal Reserve Bank of New York](https://www.newyorkfed.org/research/policy/gscpi), publiczny CSV, podawać autora i metodologię | GSCPI w odchyleniach standardowych. Ostatnia kolumna pliku interaktywnego, miesiąc wiersza. Kolejne rewizje od dnia rozpoczęcia monitoringu. | 24 h |
| [OFAC SLS](https://ofac.treasury.gov/sanctions-list-service), publiczny SDN.CSV | Numer wpisu, organizacje, program, skrót zmiany. Bez osób, samolotów i statków. Brak dat prawnych w podstawowym CSV. | 6 h |
| [Komisja Europejska](https://finance.ec.europa.eu/eu-and-world/sanctions-restrictive-measures/overview-sanctions-and-related-resources_en), publiczny XML FSF | logicalId, enterprise, programme, numer aktu, entryIntoForceDate i publikacja EUR-Lex jeśli podane. Tylko lista finansowa. Publiczny parametr pliku FSF to stała odsyłacza dystrybucyjnego. | 6 h |
| [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api), bezpłatne użytkowanie niekomercyjne, CC BY 4.0, ERA5 Copernicus/ECMWF | UTC, 7 dni opóźnienia. Warszawa, Gdańsk, Rotterdam, Essen, Houston, Szanghaj. Średnia, min, max °C, opad mm, wiatr maks. km/h, promieniowanie MJ/m². UTC-18C-v1 HDD=max(0,18−T), CDD=max(0,T−18) w K·d. Reanaliza punktowa. | 24 h |

Lokalne pułapy zapytań każdego dnia UTC wynoszą 50 dla archiwum pogody,
80 dla Comtrade, 650 dla ENTSO-E, po 150 dla pozostałych nazw dostawców.
Wspólny pułap na jedną nazwę to 20 000 w miesiącu UTC. To lokalne bezpieczniki,
nie deklaracja kwot przydzielonych przez dostawcę. Open-Meteo może liczyć
długie zakresy jako więcej jednostek. Monitor liczy żądania aplikacji.
Odpowiedź 429 respektuje Retry-After. Stan uruchomienia opisuje HANDOVER.md.

## Quality & Reliability · obserwacja wejść
Źródła z sources.mjs używają ręcznych przekierowań HTTPS z ograniczoną listą hostów. Po zmianie adresu nagłówki wejściowe nie są przekazywane. Błędy w monitorze mają słownik bez surowych odpowiedzi. source_perf liczy próby i powodzenie od migracji. RSS 2.0 z tytułem, linkiem i opisem może mieć zero wpisów. HTML nie zastępuje RSS. Kolejne 429 GDELT oznacza co najmniej 6 h oczekiwania. NVD pobiera do 100 rekordów na stronę wg lastModified, ze stałą górną granicą i minutą nakładania. Transakcja obejmuje zapis i source_cursor. Ograniczony okres publikacji w events nadal obowiązuje. GP_WATCH_PRODUCTS to opcjonalne frazy produktu oddzielone przecinkiem, bez potwierdzania lokalnej instalacji.

AGSI i ALSI mają wspólną lokalną pulę do 150 prób UTC/dobę i 20 tys./miesiąc. Historia jest dopuszczona poniżej 100/dobę, z uwzględnieniem Guard. Hold to trwała flaga wstrzymania historii. Nie ma informacji o autorze ani motywie ustawienia. Po potwierdzeniu licencji i limitu wznowić jeden kraj w panelu źródeł i sprawdzić cursor, błędy i jednostki przed kolejnym. dtmi.lng nie zastępuje zapasu LNG ani sendOut. Wymagane potwierdzenie słownika jednostek. Zapytania Analyst o import lub eksport ograniczono do obsługiwanych reporterów, kierunku, HS, partnera świat, USD lub kg i opcjonalnego okresu YYYY lub YYYY-MM. Przy pytaniach wieloznacznych zweryfikować kod ręcznie. Bez interpolacji, sumowania grup HS lub konwersji masy.

## Rewizja Intelligence, Live Data & Visual Experience
Coinbase Exchange public ticker, BTC, ETH, XRP, SOL i ADA w USD. Odczyt co pięć minut w pamięci, czas transakcji pochodzi z odpowiedzi, starszy wynik go nie przesuwa. Procent i wykres dzienny pochodzą z poprzednich zamknięć, oznaczonych osobno. FRED indeksy kasowe i spot, NBP i ECB fixing oraz FRED benchmarki miesięczne pozostają w szeregu okresowym. Brak uprawnionego bezpłatnego źródła odpowiednio częstych rzeczywistych indeksów i fixingów. Zwykła sesja NYSE uwzględnia kalendarz 2026–27. Status Nikkei i fixingów opisuje publikację. Harmonogram dostawcy może zmieniać się doraźnie.

PortWatch pobiera według ostatniej daty widocznej w osobnym zbiorze portów i cieśnin, bez podstawiania dnia dzisiejszego. Zero jest odczytem. Brak rekordu pozostaje brakiem. Ranking i mapa nie mieszają dni. Ostatni dostępny ranking może być opóźniony, a wygasłe snapshoty znikają z mapy. Historia służy wykresom i porównaniom dokładnych dób, jeśli graf posiada pomiary. AIS ma osobną zakładkę i korzysta z istniejącej konfiguracji cywilnej. Priorytet schedulera to bieżące DX, ceny i ruch morski, pozostałe bieżące źródła i backfill. Błąd źródła ma pierwszeństwo przed etykietą aktualności. Data odczytu pozostaje niezmienna przy ponowieniu.

## Kwalifikacja v0.3.1

Punkty odniesienia to publiczny [katalog World Monitor](https://www.worldmonitor.app/sources/) i [pokrycie](https://www.worldmonitor.app/reference/coverage/). Obydwie strony zwróciły 200. Potwierdzono obecność m.in. EIA, FRED, USGS, handlu i energii oraz szersze wskazania Treasury, IMF, World Bank i OFAC. GlobalPulse korzysta bezpośrednio ze źródeł. Nie używa kodu ani backendu World Monitor.

| Priorytet | Dostawca | Decyzja, koszt i ograniczenia |
| --- | --- | --- |
| 1 | [US Treasury Fiscal Data](https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/debt-to-the-penny) | Bezpłatne dane federalne, bez klucza. Dwa nominalne szeregi USD, jawna atrybucja do tabeli Treasury. Własny limit 2 żądań/dobę i strony po maks. 90 dni. Pierwszy odczyt 59 dni roboczych, 118 oczekiwanych punktów dwóch metryk. |
| 2 | [BLS](https://www.bls.gov/developers/) | Publiczny endpoint JOLTS zwrócił JSON. Strona warunków zwróciła 403 z Mikrusa. Przed włączeniem zweryfikować warunki i unikać traktowania pośredniej publikacji FRED jako niezależnego pomiaru BLS. |
| 3 | ENTSO-E | Adapter już jest. Ponowna kwalifikacja po zatwierdzonym dostępie, potwierdzeniu opóźnień i kosztu godzinowej historii. |
| 4 | World Bank, EIA, USGS i OFAC | Pokrycie istnieje w v0.3.0. Priorytetem jest uzupełnienie historii i jakość dowodów w konkretnym zbiorze. Brak uzasadnienia kolejnego kanału powielającego dane. |

Treasury publikuje dane liczbowe własnego długu w oficjalnym serwisie, bez uwierzytelnienia i opłat za wywołanie sprawdzonego endpointu. Wykorzystanie ograniczono do atrybuowanych obserwacji liczbowych i zgodnego linku do zestawu, bez kopiowania projektu serwisu. Opis API w [Treasury](https://fiscaldata.treasury.gov/api-documentation/).

Weryfikacja 14.12.2026. Pełny zakres 16.09–14.12 ma 59 rekordów, jeden arkusz JSON. Pomiary 10.12: 33 040 958 290 939,96 USD długu w rękach inwestorów i 40 806 765 587 446,26 USD długu ogółem. Nie mieszamy stanu długu z rentownością, inflacją, deficytem ani wartością realną. Kontrakt rozpoznaje walutę USD, odrzuca złą stronę, datę, powtórzenie i odwróconą relację składnik–ogółem. Brak odczytu w weekend nie jest zerem. Historia uzupełniana partiami pod istniejącym Guard.

`GP_TREASURY_DEBT=1` dopuszcza pobieranie po osobnej aktywacji na końcu rollout. Bez flagi Source Operations pokazuje źródło wyłączone. Import ma istniejącą ścieżkę dx_jobs → dx_pending → kg_inbox → obserwacja i dowód → kwalifikacja → Analyst/briefing/statystyka. Dług nominalny nie dostaje punktu na mapie ani sztucznego alertu. Aktywację produkcyjną należy odnotować oddzielnie. Szacunkowy koszt pierwszego importu to 0,45–0,57 MiB bez WAL. Pełne 730 dni daje około 1000 odczytów, szacunek 4–5 MiB. Rzeczywisty przyrost należy później odczytać z SQLite.
