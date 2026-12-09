# GlobalPulse v0.1.6

React/TypeScript/Vite, Leaflet + MarkerCluster, Express/Node 24 i SQLite. Jeden proces obsługuje dashboard, API i scheduler. v0.1.6 nie zmienia schematu SQLite. Hasło i Nginx bez zmian. Filtry obserwowane i warstwy są zapisywane lokalnie w przeglądarce. Restart kończy sesje.

## Uruchomienie i wdrożenie

`npm ci`, `python3 data/build_reference.py`, `npm test`, `npm run build`. Wskaż `REFERENCE_INPUT`, aby użyć lokalnego cache otwartych zbiorów. Katalog `reference/` jest generowany i pomijany w Git. Lokalnie ustaw hash przez `node deploy/password.mjs /ścieżka/login.json` (hasło na stdin), ustaw `GP_CREDENTIAL` i wykonaj `npm start`. `GP_PAUSE_SOURCES=1` wyłącza scheduler na potrzeby testu.

Mikrus dawid141, https://globalpulse.bieda.it/. Wyślij `dist`, `reference`, `server`, `deploy`, `data/feeds.txt`, manifest i lockfile do `/opt/globalpulse/releases/<commit>`. Nadaj prawo odczytu plików wydania i wykonaj `npm ci --omit=dev`. Przełącz `/opt/globalpulse/current`, ustaw commit w `/etc/globalpulse/settings` i uruchom `globalpulse.service`. Dane /var/lib/globalpulse. Backend loopback 8793, istniejący Nginx TLS 8794. Login z /etc/globalpulse/login.json. Przy zmianie hasła w WebSSH użyj Basha do odczytu bez echa, przekaż hasło przez stdin do skryptu i zrestartuj usługę.

GitHub `bgracz/WorldMonitor` (prywatny), gałąź rozwoju `feature/v0.1.6-visual-map-experience`. Origin zawiera też historyczną `globalpulse-v0.1`. Autoryzowany dashboard API podaje hash wydania.

## Dane

Rejestr RSS/Atom w `data/feeds.txt` przeszedł próbę pobrania na Mikrusie. Stan odczytu i liczba zapisanych rekordów są mierzone w produkcji. Geografia wydawcy jest odrębna od geografii zdarzenia. Współrzędne z dostawcy albo jawnie oznaczony punkt krajowy raportu. Country Explorer korzysta z Natural Earth, World Countries (ODbL), World Bank, OurAirports (domena publiczna), WRI (CC BY 4.0) i zapisanych zdarzeń. Eksport obejmuje metadane do 1000 wyników z filtrów i wprowadza ochronę przed formułami arkuszy.

Transport obejmuje dobowe zawinięcia w portach, kategorie jednostek, dobowe przejścia przez przesmyki i zakłócenia IMF PortWatch. adsb.lol dostarcza zagęszczenie wybranych linii cywilnych wokół sześciu węzłów, FAA raporty dla USA. Opcjonalny `GP_AISSTREAM_KEY` obsługuje selekcję cywilną w trzech zdefiniowanych strefach i krótkotrwałe pozycje w pamięci. Bez klucza warstwa jest niedostępna. PortWatch i model Open-Meteo mają odrębne oznaczenia odczytów i wielkości. ISS to prognozowana pozycja z CelesTrak.

Warstwa konfliktów agreguje UCDP GED 26.1 po państwie i roku (2023–2025), wypełnienie mapy używa roku 2025 i granic Natural Earth. Odtworzenie po pobraniu publicznego [GED 26.1](https://ucdp.uu.se/downloads/ged/ged261-csv.zip): `python3 data/build_conflicts.py ged261-csv.zip reference reference/conflicts.json`. UNHCR agreguje liczbę osób według kraju pochodzenia i roku. Panel kraju pokazuje historię GED oraz źródła i okresy obu zbiorów. Nie używamy geometrii taktycznej.

W monitorze danych dostępne są źródła NOAA, CISA, NVD, IODA, WHO RSS, NASA, EMSC, UK FCDO, U.S. State Department, The Space Devs, Hugging Face i dotychczasowe źródła. GDELT i ReliefWeb wykazały odpowiednio timeout i 403. FIRMS obsługuje opcjonalny `GP_FIRMS_KEY` w konfiguracji serwera. Dostęp ACLED/UCDP i pełny AIS wymagają sprawdzenia uprawnień. Zasięg, historia i terminy danych rynkowych zależą od źródeł.

Retencja 90 dni wydarzeń, 365 dni agregatów i kursów, 350 tys. wydarzeń, maks. ok. 844 MiB samego SQLite przy stronach 4 KiB. Checkpoint WAL, rotacja zarządzana przez journald i limit logowania w systemd. Wstrzymanie zapisów poniżej 750 MiB wolnego, skrócenie retencji do siedmiu dni poniżej 1,5 GiB. Sześć równoległych kolejek, pojedynczy odczyt na host RSS, walidatory HTTP, adaptacyjny interwał i backoff.

World Monitor rozdziela katalog warstw od renderera, używa klastrów zależnych od zoomu, stopniowego pokazywania szczegółów i ustawień paneli. GlobalPulse adaptuje te mechanizmy na Leaflet (BSD), MarkerCluster (MIT), Leaflet.heat (BSD) i istniejącym API z zakresem widoku oraz kompresją. Kod World Monitor pozostaje pod AGPL-3.0; implementacja GlobalPulse jest niezależna. Presety, ulubione, przezroczystość, układ i siedem instrumentów są zapisane lokalnie. Brak WIG20 i złota zastępują odpowiednio Dow Jones i WTI. Test wizualny obejmuje 1440 × 900, 1920 × 1080 i emulację iPhone'a.
