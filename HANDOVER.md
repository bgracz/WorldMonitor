# GlobalPulse v0.2.1 PREMIUM

React/TypeScript/Vite, Leaflet + MarkerCluster, Express/Node 24 i SQLite. Jeden proces obsługuje dashboard, API i scheduler. v0.2 dodaje tabele `intel_*`, pełnotekstowy indeks i indeks kursora zdarzeń do istniejącego SQLite. Hasło i Nginx bez zmian. Filtry obserwowane i warstwy są zapisywane lokalnie w przeglądarce. Restart kończy sesje.

## Uruchomienie i wdrożenie

`npm ci`, `python3 data/build_reference.py`, `npm test`, `npm run build`. Wskaż `REFERENCE_INPUT`, aby użyć lokalnego cache otwartych zbiorów. Katalog `reference/` jest generowany i pomijany w Git. Lokalnie ustaw hash przez `node deploy/password.mjs /ścieżka/login.json` (hasło na stdin), ustaw `GP_CREDENTIAL` i wykonaj `npm start`. `GP_PAUSE_SOURCES=1` wyłącza scheduler na potrzeby testu.

Mikrus dawid141, https://globalpulse.bieda.it/. Wyślij `dist`, `reference`, `server`, `deploy`, `data/feeds.txt`, manifest i lockfile do `/opt/globalpulse/releases/<commit>`. Nadaj prawo odczytu plików wydania i wykonaj `npm ci --omit=dev`. Przed zmianą wydania wykonaj spójną kopię SQLite przez `node:sqlite.backup` i kopię konfiguracji z zachowaniem właściciela oraz trybu. Przełącz `/opt/globalpulse/current`, ustaw commit w `/etc/globalpulse/settings` i uruchom `globalpulse.service`. Dane /var/lib/globalpulse. Backend loopback 8793, istniejący Nginx TLS 8794. Login z /etc/globalpulse/login.json. Przy zmianie hasła w WebSSH użyj Basha do odczytu bez echa, przekaż hasło przez stdin do skryptu i zrestartuj usługę.

GitHub `bgracz/WorldMonitor` (prywatny), gałąź rozwoju `feature/ai-premium-v021`. Origin zawiera też historyczną `globalpulse-v0.1`. Autoryzowany dashboard API podaje hash wydania.

## Dane

Rejestr RSS/Atom w `data/feeds.txt` przeszedł próbę pobrania na Mikrusie. Stan odczytu i liczba zapisanych rekordów są mierzone w produkcji. Geografia wydawcy jest odrębna od geografii zdarzenia. Współrzędne z dostawcy albo jawnie oznaczony punkt krajowy raportu. Country Explorer korzysta z Natural Earth, World Countries (ODbL), World Bank, OurAirports (domena publiczna), WRI (CC BY 4.0) i zapisanych zdarzeń. Eksport obejmuje metadane do 1000 wyników z filtrów i wprowadza ochronę przed formułami arkuszy.

Transport obejmuje dobowe zawinięcia w portach, kategorie jednostek, dobowe przejścia przez przesmyki i zakłócenia IMF PortWatch. adsb.lol dostarcza zagęszczenie wybranych linii cywilnych wokół sześciu węzłów, FAA raporty dla USA. Opcjonalny `GP_AISSTREAM_KEY` obsługuje selekcję cywilną w trzech zdefiniowanych strefach i krótkotrwałe pozycje w pamięci. Bez klucza warstwa jest niedostępna. PortWatch i model Open-Meteo mają odrębne oznaczenia odczytów i wielkości. ISS to prognozowana pozycja z CelesTrak.

Warstwa konfliktów agreguje UCDP GED 26.1 po państwie i roku (2023–2025), wypełnienie mapy używa roku 2025 i granic Natural Earth. Odtworzenie po pobraniu publicznego [GED 26.1](https://ucdp.uu.se/downloads/ged/ged261-csv.zip): `python3 data/build_conflicts.py ged261-csv.zip reference reference/conflicts.json`. UNHCR agreguje liczbę osób według kraju pochodzenia i roku. Panel kraju pokazuje historię GED oraz źródła i okresy obu zbiorów. Nie używamy geometrii taktycznej.

W monitorze danych dostępne są źródła NOAA, CISA, NVD, IODA, WHO RSS, NASA, EMSC, UK FCDO, U.S. State Department, The Space Devs, Hugging Face i dotychczasowe źródła. GDELT i ReliefWeb wykazały odpowiednio timeout i 403. FIRMS obsługuje opcjonalny `GP_FIRMS_KEY` w konfiguracji serwera. Dostęp ACLED/UCDP i pełny AIS wymagają sprawdzenia uprawnień. Zasięg, historia i terminy danych rynkowych zależą od źródeł.

Retencja 90 dni wydarzeń, 365 dni agregatów i kursów, 350 tys. wydarzeń, maks. ok. 844 MiB samego SQLite przy stronach 4 KiB. Checkpoint WAL, rotacja zarządzana przez journald i limit logowania w systemd. Wstrzymanie zapisów poniżej 750 MiB wolnego, skrócenie retencji do siedmiu dni poniżej 1,5 GiB. Sześć równoległych kolejek, pojedynczy odczyt na host RSS, walidatory HTTP, adaptacyjny interwał i backoff.

World Monitor rozdziela katalog warstw od renderera, używa klastrów zależnych od zoomu, stopniowego pokazywania szczegółów i ustawień paneli. GlobalPulse adaptuje te mechanizmy na Leaflet (BSD), MarkerCluster (MIT), Leaflet.heat (BSD) i istniejącym API z zakresem widoku oraz kompresją. Kod World Monitor pozostaje pod AGPL-3.0; implementacja GlobalPulse jest niezależna. Presety, ulubione, przezroczystość, układ i siedem instrumentów są zapisane lokalnie. Brak WIG20 i złota zastępują odpowiednio Dow Jones i WTI. Test wizualny obejmuje 1440 × 900, 1920 × 1080 i emulację iPhone'a.

## Intelligence v0.2.1 PREMIUM

Jeden worker, trwała kolejka w SQLite i ścieżka deterministyczna działająca także podczas awarii dostawcy. Pamięć FTS, alerty, powiązania i AI Analyst z historią. Harmonogram Europe/Warsaw, briefingi 07:00 i 21:00, tygodniowy w niedzielę 20:00. `GP_PAUSE_INTELLIGENCE=1` wyłącza worker do testów. Analizy 90 dni (`GP_AI_RETENTION_DAYS`, 14–90), briefingi 365 dni, statystyki pracy 400 dni. Oceny i rejestr finansowy pozostają w bazie. Diagnostyka wywołań 14 dni, plus ostatni błąd. Migracja dodaje `intel_premium_calls` i `intel_premium_meta`.

Darmowe modele zastąpiono po powtarzających się 429. OpenRouter Chat Completions, `openai/gpt-oss-120b`, `only: ["google-vertex"]`, brak fallbacku i narzędzi, `require_parameters:true`, `data_collection:"deny"`, reasoning medium, 2048 tokenów wyjściowych łącznie z reasoning, 10 000 bajtów kontekstu i 60 s timeoutu. Strict JSON Schema zawiera enum rzeczywiście przekazanych dowodów. Backend samodzielnie sprawdza zakończenie, strukturę, liczby, daty i odwołania. Sprawdzenie automatyczne ma ograniczony zakres semantyczny. Testy jakości zawierają 32 scenariusze do przeglądu merytorycznego bez automatycznych wywołań płatnych.

Cennik Vertex zweryfikowany przez API 10.12.2026: 0,09 USD / mln wejścia, 0,36 USD / mln wyjścia. Pułap żądania 0,10 i 0,40 USD / mln oraz 0 USD / wywołanie. Router sprawdza katalog, miesięczny limit klucza i saldo konta przez OpenRouter przed wysłaniem. Budget Guard używa całkowitych nanoUSD, transakcyjnej rezerwacji z zapasem na ramkowanie, limitów 3/min, 24/dobę, 600/miesiąc UTC z 6 próbami dziennie dla briefingu i analityka. Brak `usage.cost` i timeout pozostawiają rezerwację, także po zmianie miesiąca. Dla zapisanego ID generacji worker próbuje potwierdzić koszt w OpenRouter. Przypadek bez ID wymaga uzgodnienia z dostawcą. Płatne odrzucenia są rozliczane; kolejka po restarcie nie wysyła ponownie płatnego zadania o tym samym ID. Nie są przechowywane pełne prompty ani surowe odpowiedzi. [Routing OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection#max-price)

| Próba wcześniejsza | Tokeny wej. / wyj. / reasoning | Koszt USD | Wynik |
|---|---:|---:|---|
| CoreWeave, fragment angielskiej analizy | 117 / 16 / 0 | 0,00000623 | Odrzucona |
| CoreWeave, puste tablice, 0,93 s | 214 / 19 / 0 | 0,00000965 | Odrzucona |
| Google, przetłumaczone klucze, 3,64 s | 197 / 826 / 91 | 0,00031509 | Odrzucona |
| Google Vertex, przykładowy JSON w promptcie, 4,81 s | 314 / 631 / 295 | 0,00025542 | Zaakceptowana |

### Mikrus

Klucz `/etc/globalpulse/ai-openrouter.key`, root 0600. Systemd korzysta z istniejącego `90-openrouter.conf` i `LoadCredential`. Limit klucza 1 USD z resetem miesięcznym potwierdzony przez `/key`. Usuń `GP_AI_OPENROUTER_FREE_ACCOUNT` z ustawień. W `/etc/globalpulse/settings`:

```dotenv
GP_AI_PREMIUM_ENABLED=1
GP_AI_AUTOMATION_ENABLED=0
GP_AI_OPENROUTER_MODEL=openai/gpt-oss-120b
GP_AI_OPENROUTER_PROVIDER=google-vertex
GP_AI_MONTHLY_BUDGET_USD=1.00
GP_AI_DAILY_REQUEST_LIMIT=24
GP_AI_MONTHLY_REQUEST_LIMIT=600
GP_AI_MAX_OUTPUT_TOKENS=2048
GP_AI_REASONING_EFFORT=medium
```

Po przełączeniu wydania i restarcie `globalpulse.service` użyj **Test Connection** w AI Operations albo jednorazowo uruchom jako root `node /opt/globalpulse/current/deploy/test-ai.mjs --paid-test`. Obie ścieżki stosują ten sam router, rejestr, limity i 120-sekundowy cooldown. Dopiero po zaakceptowaniu i rozliczeniu testu ustaw `GP_AI_AUTOMATION_ENABLED=1` i zrestartuj usługę. Weryfikuj koszty, status dostawcy i faktyczne publikacje w AI Operations. Kurs 4 PLN/USD jest kalkulacyjny. Brak potwierdzonego limitu, salda albo cennika zatrzymuje wywołania.

### Rollback

Ustaw `GP_AI_PREMIUM_ENABLED=0` i `GP_AI_AUTOMATION_ENABLED=0`, usuń `GP_AI_OPENROUTER_FREE_ACCOUNT` oraz ewentualne `GP_AI_OLLAMA_URL` i `GP_AI_OLLAMA_MODEL` w `/etc/globalpulse/settings`. Przestaw `/opt/globalpulse/current` na poprzednie wydanie, wpisz odpowiadający mu commit w `GP_RELEASE` i zrestartuj `globalpulse.service`. Zweryfikuj publiczne HTTPS i odpowiedź 401 z prywatnego API. Pozostaw bieżące SQLite i poświadczenie systemd. Zachowuje to historię kosztów, danych i analiz. Kopia SQLite przed wdrożeniem służy wyłącznie do odtworzenia po uszkodzeniu bazy.

### Weryfikacja wydania

Sprawdzono 64 testy Node, kompilację i przebiegi Chromium 1440 × 900 oraz emulację iPhone 13 390 × 844. Testy lokalne używają atrap odpowiedzi dostawcy. Obejmują cztery historyczne odpowiedzi, naliczenie kosztu odrzuceń, migrację, współbieżność rezerwacji, restart, limity, 429, zgodność z dowodami, briefing, Analyst i ochronę nowych ścieżek.

Wdrożenie 10.12.2026 na Mikrusie zachowało domenę, login, klucz i istniejące rekordy. Przed migracją zapisano spójną kopię bazy i konfiguracji w `/opt/globalpulse/pre-v021`; plik `release` wskazuje wydanie do rollbacku. Potwierdzono `PRAGMA quick_check`, start systemd, HTTP 200 na stronie oraz 401 dla prywatnego API i 403 dla zapisu bez odpowiedniego Origin. Test Connection przez produkcyjny router dał wynik zaakceptowany po 2,995 s, koszt 0,00026370 USD, tokeny 610 wejścia / 580 wyjścia, w tym 294 reasoning. Po sprawdzeniu rejestru włączono automatyzację.

Commit produkcyjny i tag `v0.2.1` wskazują `9fb31aaa051a639b3ed7b9ef8b7c7b29efadcdac`. Pierwszy opublikowany briefing PREMIUM zawierał odwołania do 14 dowodów i wszystkie trzy sekcje. Trwał 5,537 s, kosztował 0,00056043 USD i zużył 1547 tokenów wejścia oraz 1170 wyjścia, w tym 737 reasoning. Trzy wcześniejsze płatne odpowiedzi briefingu odrzucono na walidacji liczb lub dat; pokazano wersję deterministyczną i rozliczono wywołania. Regresje obejmują wartości z separatorami tysięcy, zapis zakresów, odwołania i daty lokalne komunikatów względem UTC. Po publikacji raportu rejestr obejmował pięć prób za 0,00269388 USD i zero rezerwacji nierozliczonych. AI Analyst zweryfikowano w przeglądarce z kontrolowaną odpowiedzią testową.
