# GlobalPulse v0.1.0

Kod niezależny. React/TypeScript/Vite, Leaflet + MarkerCluster i granice Natural Earth (public domain). Jeden Express/Node 24 obsługuje frontend, API, scheduler i SQLite. Hasło jednego użytkownika przez scrypt, losowe sesje z 12-godzinnym TTL, kontrola Origin, limity prób. Produkcja używa Secure/HttpOnly/SameSite=Strict; restart kończy sesje.

## Uruchomienie i wdrożenie

`npm ci`, `npm test`, `npm run build`. Lokalnie utwórz hash przez `node deploy/password.mjs /ścieżka/login.json` (hasło na stdin), ustaw `GP_CREDENTIAL` i wykonaj `npm start`. `GP_PAUSE_SOURCES=1` wyłącza scheduler na potrzeby testu. API działa domyślnie na 127.0.0.1:8793.

Mikrus dawid141, https://globalpulse.bieda.it/. Wyślij z chmury dist, serwer, package i lockfile oraz pliki deploy do nowego `/opt/globalpulse/releases/<commit>`. Nadaj procesowi prawo odczytu plików wydania (`chmod -R a+rX dist server deploy`), a następnie zainstaluj przez `npm ci --omit=dev`. Ustaw symlink `/opt/globalpulse/current`, commit w `/etc/globalpulse/settings` i zrestartuj `globalpulse.service`. Dane w `/var/lib/globalpulse`. Systemd czyta hash z `/etc/globalpulse/login.json`. Procedura zmiany hasła: przez SSH lub konsolę Mikrusa z uprawnieniami root przekaż wybrane hasło do `node /opt/globalpulse/current/deploy/password.mjs` przez stdin i zrestartuj usługę. Nginx udostępnia 8794/TLS wyłącznie proxy Mikrusa, backend 8793/loopback. Uruchom `nginx -t` przed przeładowaniem.

GitHub: `bgracz/WorldMonitor`, gałąź `globalpulse-v0.1` (token integracji nie pozwala stworzyć prywatnego `bgracz/globalPulse`). Kod aplikacji, konfiguracja wdrożenia i zależności przypięte przez lockfile. Produkcja pokazuje hash wydania tylko w uwierzytelnionym API.

## Dane i ograniczenia

USGS (początkowo ostatni tydzień, pełny zakres narasta z czasem), NASA EONET, GDACS, Open-Meteo, BBC World i Europe, RMF24, UN News, NASA News, GDELT, NBP, ECB, FRED, Coinbase, Hacker News i GitHub. Panel prezentuje status każdego źródła, system zachowuje ostatni prawidłowy odczyt. NASA FIRMS wymaga klucza. CoinGecko zamieniono na odczyt zakończonych sesji dobowych Coinbase. GDELT może zgłaszać timeout. Polsat i TVN nie zwróciły użytecznego RSS podczas weryfikacji. Kursy dzienne są opóźnione, brak stałego źródła DAX, WIG20 i złota. Pogoda ekstremalna z modelu Open-Meteo dla ośmiu wybranych miast. Wiadomości i geopolityka bez punktu z potwierdzonych danych są dostępne w strumieniu i na osi czasu. Wysoki priorytet pochodzi z magnitudy/statusu USGS, alertu GDACS lub progów pogody. Stan źródła i daty odczytu są widoczne na stronie.

Przedziały 5–120 min, do trzech źródeł naraz i wykładniczy backoff. Domyślna retencja 30 dni szczegółów i 365 dni agregatów oraz kursów, 60 tys. wydarzeń, 224 MiB SQLite, WAL z checkpointami. Poniżej 400 MiB wolnego retencja szczegółów spada do 7 dni, poniżej 200 MiB zapisy są wstrzymane. Regiony to lokalizacje raportowane przez źródła. Trend 30 dni stabilizuje się w trakcie gromadzenia historii.

## Skrócony audyt World Monitor

World Monitor ma panele tematyczne w Vite/TypeScript, 2D deck.gl/MapLibre i globus 3D, agreguje RSS i API poprzez backend/warstwy proxy oraz aktualizuje źródła niezależnie. Architektura ma szerszy zestaw integracji, zależności i bardziej wymagający rendering niż potrzebuje ten VPS. AGPL-3.0 upstream. GlobalPulse wykorzystuje pomysł warstwowej mapy, statusów źródeł i osobnych interwałów. Kod i zasoby projektu są niezależne.
