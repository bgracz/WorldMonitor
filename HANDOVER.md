# GlobalPulse v0.1.5

React/TypeScript/Vite, Leaflet + MarkerCluster, Express/Node 24 i SQLite. Jeden proces obsługuje dashboard, API i scheduler. Zmiany danych są addytywne. Hasło i Nginx bez zmian. Filtry obserwowane i warstwy są zapisywane lokalnie w przeglądarce. Restart kończy sesje.

## Uruchomienie i wdrożenie

`npm ci`, `python3 data/build_reference.py`, `npm test`, `npm run build`. Wskaż `REFERENCE_INPUT`, aby użyć lokalnego cache otwartych zbiorów. Katalog `reference/` jest generowany i pomijany w Git. Lokalnie ustaw hash przez `node deploy/password.mjs /ścieżka/login.json` (hasło na stdin), ustaw `GP_CREDENTIAL` i wykonaj `npm start`. `GP_PAUSE_SOURCES=1` wyłącza scheduler na potrzeby testu.

Mikrus dawid141, https://globalpulse.bieda.it/. Wyślij `dist`, `reference`, `server`, `deploy`, `data/feeds.txt`, manifest i lockfile do `/opt/globalpulse/releases/<commit>`. Nadaj prawo odczytu plików wydania i wykonaj `npm ci --omit=dev`. Przed pierwszą migracją tej wersji zrób kopię SQLite spójną z WAL. Przełącz `/opt/globalpulse/current`, ustaw commit w `/etc/globalpulse/settings` i uruchom `globalpulse.service`. Dane /var/lib/globalpulse. Backend loopback 8793, istniejący Nginx TLS 8794. Login z /etc/globalpulse/login.json. Przy zmianie hasła w WebSSH użyj Basha do odczytu bez echa, przekaż hasło przez stdin do skryptu i zrestartuj usługę.

GitHub `bgracz/WorldMonitor` (prywatny), gałąź rozwoju `feature/v0.1.5-data-expansion`. Origin zawiera też historyczną `globalpulse-v0.1`. Autoryzowany dashboard API podaje hash wydania.

## Dane

Rejestr RSS/Atom w `data/feeds.txt` przeszedł próbę pobrania na Mikrusie. Stan odczytu i liczba zapisanych rekordów są mierzone w produkcji. Geografia wydawcy jest odrębna od geografii zdarzenia. Współrzędne z dostawcy albo jawnie oznaczony punkt krajowy raportu. Country Explorer korzysta z Natural Earth, World Countries (ODbL), World Bank, OurAirports (domena publiczna), WRI (CC BY 4.0) i zapisanych zdarzeń. Eksport obejmuje metadane do 1000 wyników z filtrów i wprowadza ochronę przed formułami arkuszy.

Transport: agregaty wybranych linii cywilnych wokół sześciu węzłów z adsb.lol, komunikaty FAA dla USA i dobowe statystyki przesmyków IMF PortWatch. Pogoda i PM2,5 są próbkami modelu, ISS pozycją wyliczoną z elementów CelesTrak. Referencyjna infrastruktura nie pokazuje bieżącego stanu. Poligony krajów mają skalę Natural Earth 1:110 mln, pozostałe profile są dostępne przez wyszukiwarkę. Wideo działa przez oficjalne osadzenia YouTube na żądanie z linkami awaryjnymi.

W monitorze danych dostępne są źródła NOAA, CISA, NVD, IODA, WHO RSS, NASA, EMSC, UK FCDO, U.S. State Department, The Space Devs, Hugging Face i dotychczasowe źródła. GDELT i ReliefWeb wykazały odpowiednio timeout i 403. FIRMS obsługuje opcjonalny `GP_FIRMS_KEY` w konfiguracji serwera. Dostęp ACLED/UCDP i pełny AIS wymagają sprawdzenia uprawnień. Zasięg, historia i terminy danych rynkowych zależą od źródeł.

Retencja 90 dni wydarzeń, 365 dni agregatów i kursów, 350 tys. wydarzeń, maks. ok. 844 MiB samego SQLite przy stronach 4 KiB. Checkpoint WAL, rotacja zarządzana przez journald i limit logowania w systemd. Wstrzymanie zapisów poniżej 750 MiB wolnego, skrócenie retencji do siedmiu dni poniżej 1,5 GiB. Sześć równoległych kolejek, pojedynczy odczyt na host RSS, walidatory HTTP, adaptacyjny interwał i backoff.

World Monitor rozdziela katalog źródeł i warstw od dostawców, normalizuje RSS centralnie i odświeża osobne cache. Wykorzystuje deck.gl/MapLibre oraz oddzielne zasilanie ruchu lotniczego, energii i konfliktów. GlobalPulse pozostaje niezależny od kodu AGPL upstream.
