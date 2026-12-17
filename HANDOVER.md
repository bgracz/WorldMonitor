## Łańcuch dostaw · odbiór czterech etapów

Pakiet lokalnie zaliczył PortWatch, FRED, NGA i opcjonalny Open Waters v0.
PortWatch pobiera większe okna REST ze stronicowaniem do 1000 i oblicza
średnie siedmiodniowe oraz porównanie roczne. Eksport Hub weryfikowany
17.12.2026 nadal zwraca `202 ConvertingData`; wariant dobowy zwraca
`404`. FRED zapisuje oba szeregi miesięczne bez klucza. NGA JSON zwraca
`503`; używane są oficjalne biuletyny awaryjne. Archiwum NGA ma oddzielną
warstwę SQLite, dzięki czemu po rollbacku starsza wersja nie rysuje
zachowanych ostrzeżeń jako aktualnych.

Open Waters pozostaje w trybie v1 przy braku ustawienia trybu. Opcjonalny
v0 wymaga `GP_OPENWATERS_KEY`; pozycje bez zweryfikowanego pochodzenia
są pomijane. Integracje Kystverket i Digitraffic zachowano.

Produkcja od 17.12.2026 08:30:23 CET:
`dbab794b74898a5df467d1a10783bfe81975c464` (v0.3.1.1).
285/285 testów Node, build TypeScript/Vite, testy Chromium etapów
oraz 18 testów pakietu na Mikrusie. Manifest i rollout z zachowaniem
ledgera zaliczone. Po rozgrzaniu HTTPS 200 i chroniony endpoint 401.
O 08:31:45 zero restartów awaryjnych i OOM, cgroup 244 MiB, wolne
1861 MiB. Limity CPU i RAM bez zmian.

PortWatch pobrał 70 odczytów dla pięciu tras z tygodni do 13.12.2025
i 13.12.2026. NGA zachowała 415 ostrzeżeń z biuletynów z 16.12.2026,
19:05 UTC; 6 punktów w promieniu Ormuzu i 3 w promieniu Panamy. FRED
zachowuje niżej opisane najnowsze wartości obu serii. Open Waters v1
i Digitraffic zaliczyły odczyt po starcie; Kystverket nadal zgłasza
timeout. W produkcji nie ustawiono tokenu Open Waters v0.

Kontrola 17.12.2026 o 11:18 CET: produkcja nadal działa na
`dbab794`, HTTPS 200 i chroniony endpoint 401, bez awaryjnych restartów.
Starsze wydanie `f0fcb3b` jest dostępne w `/opt/globalpulse/releases`.
Katalogu `/opt/globalpulse/pre-supply-final-20261217` i awaryjnej kopii
`pre-foundation-20261216/backup.sqlite` nie było już pod zapisanymi
ścieżkami. Przy ewentualnym rollbacku kodu najpierw zabezpieczyć aktualne
ustawienia, zmienić tylko `GP_RELEASE` na pełny commit poprzedniego
wydania, przywrócić odpowiadający mu symlink `current` i zrestartować
usługę z bieżącą SQLite. Odtworzenie bazy wymaga osobnej zweryfikowanej
kopii.

Scalono linię wdrożeniową do `main`. Zweryfikowany Git bundle wszystkich
20 gałęzi sprzed porządkowania znajduje się w prywatnym katalogu
`/workspace/worldmonitor-github-Ue1z9096` wraz z jego SHA-256 i listą
referencji. Na GitHubie pozostała gałąź `main`. Tagów nie zmieniano.

## AIS · Open Waters, Kystverket i Digitraffic

Źródło główne Open Waters korzysta z natywnego WebSocket v1 oraz
opcjonalnego `GP_OPENWATERS_KEY`. Digitraffic działa przez REST gzip.
Kystverket używa publicznego TCP/NMEA. Próby z Mikrusa potwierdziły
anonimowy Open Waters, REST i MQTT Digitraffic. Próba Kystverket
przekroczyła limit czasu na połączeniu. Tryb zgodny z AISStream v0
wymaga tokenu i został pominięty w integracji produkcyjnej.

Wspólna deduplikacja MMSI, krótkotrwała pamięć, siatka z progami
liczebności i oddzielne agregaty dostawców. Resource Guard wstrzymuje
pobrania podczas presji. PortWatch jest niezależny. Zakres, warunki
użycia i polecenia konfiguracji opisuje `docs/supply-chain.md`.

Produkcja v0.3.1.1 od 17.12.2026 06:55:53 CET:
`f0fcb3ba6d44845bb53e1ceb8e3e164e6e4b6c1e`. Testy: 272/272 Node,
TypeScript/Vite, Chromium 1440 × 900 i 390 × 844, manifest, HTTPS 200
i chronione API 401. Próba adaptera na Mikrusie wykazała 141 unikatowych
MMSI w pięciu spośród siedmiu obszarów Open Waters i 14 komórek mapy.
Digitraffic zapisał próbkę 593 statków w Bałtyku z dowodem w grafie.
Kystverket nadal zgłasza timeout TCP. PortWatch zachował ostatnie
udane pomiary 2071 portów oraz 28 cieśnin i kanałów.
W naturalnym cyklu o 06:58:24 Open Waters zapisał dwa agregaty i dwa
dowody: 80 statków w próbce Kanału La Manche/Rotterdamu oraz 50 w próbce
Malakki/Singapuru. O 06:58:36 usługa aktywna, bez restartów awaryjnych,
cgroup 177,6 MiB, wolne 1870 MiB. Limity 448/512 MiB i CPU 70%.

Rollback: przywrócić symlink i ustawienia z `supply.previous` oraz
`supply.settings` w `/opt/globalpulse/pre-ais-cc0-20261217` i
zrestartować usługę z bieżącą SQLite. Pakiet sprzed wymiany AIS jest
zapisany jako poprzednie wydanie w `/opt/globalpulse/pre-ais-20261217`.

## Supply Chain Monitor · v0.3.1.1

Panel Łańcuch dostaw wykorzystuje dotychczasowy slot Masonry, IMF PortWatch
i statystyki. Dodano ograniczony eksport ArcGIS Hub, źródło NGA, miesięczne
indeksy FRED i agregację AIS w RAM. Wiadomości pokazują angielskie treści
redakcyjne, a lotnictwo ma widok Zjawiska. Zachowano historię i flagi
statystyczne. Instrukcja poświadczenia AIS w `docs/supply-chain.md`.

Produkcja od 17.12.2026 06:24:28 CET: `56f3f32a1d8ee6172ab7aa9e0f5e5710d9143c87`.
Odbiór: 267 testów Node, TypeScript, build, Chromium 1440 × 900 i
390 × 844, manifesty, HTTPS 200 i chroniony endpoint 401. Po korekcie
klucza FRED porównano rzeczywiste dane: 23 odczyty PPI (XI 2026:
587,672) i 21 odczytów TSI (IX 2026: 135,8), 44 dowody, dwie
tożsamości w katalogu. PortWatch REST: 2071 portów, 28 cieśnin, 0
rekordów w ostatnim odczycie zakłóceń. NGA zwraca HTTP 503. Dwie
próby ograniczonych eksportów dobowych Hub zwróciły HTTP 404.
Filtr wyłączył 25 nieangielskich kanałów. AIS czeka na poświadczenie.

O 06:25:29 cgroup 180,5 MiB (przed etapami 350,6 MiB, różny wiek
procesów), wolne 1879 MiB (przed 1886), SQLite 1 031 073 792 B,
KG/DX 0/0, zero awaryjnych restartów, memory.high/max i OOM
w okresie pomiaru ostatniego uruchomienia. Ledger zachował 157
wierszy. Flagi LONG-TERM i Event Studies 1, publikacja oraz nowe
dowody dla AI 0. Limity 448/512 MiB i CPU 70%.

Manifesty i rollback w `/opt/globalpulse/pre-supply-fix-20261217`
oraz `/opt/globalpulse/pre-supply-20261216`. Przywracać zapisane
`supply.settings` i symlink z `supply.previous` oraz restartować
usługę z bieżącą SQLite. Zweryfikowana awaryjna kopia bazy jest w
`/opt/globalpulse/pre-foundation-20261216`.

## Produkcja · Resource Guard i tryby obserwacyjne v0.3.1.1

Wdrożenie 16.12.2026 CET etapami. Kod `0a4627b260a52e7f52a648e751f674b2211827b8`.
Po korekcie Guard osobno włączono Discovery o 20:13:02 i Event Studies
o 20:13:55. Wszystkie trzy etapy zaliczyły HTTPS 200, chronione API 401
i zachowanie ledgera. 263 testy Node, 2 Python, TS i build. Bez płatnych
prób. Limity 448/512 MiB i CPU 70%.

Guard rozdziela PSI usługi, korzenia cgroup kontenera i hosta. Decyzje
o pamięci używają lokalnego PSI, dostępnego RAM, memory.events i limitów.
Lokalna presja CPU/I/O może spowolnić analitykę. Hostowe PSI służy
diagnostyce. GUI pokazuje RAM, CPU i I/O oraz some avg10/avg300 dla trzech
poziomów. Zachowano twarde progi, histerezę i priorytet danych bieżących.

Aktywne `GP_ADVANCED_STATISTICS=1`, `GP_STATISTICAL_PROFILE=LONG-TERM`
i `GP_EVENT_STUDIES=1`, oba tryby obserwacyjne. Planer odrzucił pierwszą
parę na przesiewie. Event Studies ma aktywną flagę, lecz do 20:15:20
nie przesunęło kursora podczas spowolnienia Guard. O 20:15:38
kursor przeszedł do rekordu 96. Brak zakwalifikowanych badań zdarzeń. `GP_STATISTICAL_PUBLICATION=0` i
`GP_AI_STATISTICAL_EVIDENCE=0` do rzeczywistej walidacji. Alerty o
publikacjach dziedziczą bramkę grafu. Opisowe alerty/anomalie, EXPLORATORY,
katalog, dotychczasowe Reasoning i briefingi działają. STANDARD miał
ryzyko fałszywych akceptacji po zmianie cykli. SHORT-TERM nie przeszedł
bramki błędu i konfiguracja wybiera jeden profil. Formalne Event Studies
nie przeszło kalibracji przy zmianie wariancji.

O 20:10 RAM usługi 314 MiB, RAM dostępny 510 MiB, kolejka KG 275,
SQLite 995 430 400 B i wolne 1923 MiB. O 20:14:35 RAM usługi 126 MiB,
RAM dostępny 581 MiB, KG/DX 0/0, SQLite 995 385 344 B, wolne 1920 MiB.
PSI RAM some avg300 host/kontener/usługa 19,95/0,83/0,31% przed
i 20,64/0,84/0,00% po. Próba po starcie ma krótsze okno cgroup.
O 20:15:38 RAM usługi 213 MiB, KG/DX 10/0. Brak
restartów awaryjnych, memory.high, max i OOM w ostatnim etapie.

`/opt/globalpulse/pre-guard-20261216` zawiera pakiet z manifestem,
działające kopie ustawień i symlinków `base`, `discovery`, `events`.
Rollback ostatniej aktywacji przywraca `events.settings`, rollback
całości `base.settings` i ścieżkę z `base.previous`, z restartem i
kontrolą HTTP. Oba zachowują aktualną bazę. Zachowana zweryfikowana
kopia awaryjna `/opt/globalpulse/pre-foundation-20261216/backup.sqlite`.
Wolna przestrzeń nie pozwalała na równoległą pełną kopię z bezpieczną rezerwą.

## Produkcja · v0.3.1.1 — Statistical Foundation

Wdrożenie 16.12.2026 o 17:53:31 CET. Kod
`9cd1cc8089d9a7d1f8c7d771fc5c8815dd851a92` na
`feature/statistical-calibration-v0312`, poprzednie działające wydanie
`a22f1ba`, punkt powrotu z odbioru `435b5fe`. HTTPS 200 i chronione
endpointy 401, test ledgera i kopii SQLite przeszły. 262 Node, 2 Python,
TypeScript i build. Brak płatnych prób. Limity 448/512 MiB i CPU 70%.

Statystyki opisowe, EXPLORATORY, dynamiczny katalog i istniejące
briefingi są aktywne. Advanced Statistics, Event Studies, publikacja
statystyczna i nowe dowody AI mają wartość 0. LONG-TERM pozostaje
wyłączony z uwagi na presję zasobów po starcie. Buenos Aires Herald
i The Conversation Global pobrały odpowiednio 10 i 48 wpisów na
produkcji. Usunięto 16 kanałów, głównie powielające wydania językowe
i część pokrywających się kanałów ogólnych. Dane instytucjonalne bez zmian.

Kopia, oryginalne ustawienia, manifest i przełącznik znajdują się w
`/opt/globalpulse/pre-foundation-20261216`. Zwykły rollback wykonuje
`bash switch.sh 9cd1cc8089d9a7d1f8c7d771fc5c8815dd851a92 rollback`
w tym katalogu i zachowuje bieżącą SQLite. Starszy backup
`pre-quality-v030` zachowano w formie gzip z identycznym SHA-256 po
rozpakowaniu. Po wdrożeniu usunięto cztery odtwarzalne stare wydania
oraz zbędne sidecary tego archiwum. Odzyskano około 532 MiB łącznie
z kompresją. Po utworzeniu świeżego backupu i sprzątaniu było 1942 MiB
wolnego miejsca. [Roadmapa](docs/knowledge.md#zatwierdzona-roadmapa).

Szybki audyt o 17:46 CET wykazał 0 restartów i OOM, cgroup 409 MiB
oraz memory.high 34 806. KG miał 188 323 encje, 247 087 relacji
i 132 258 obserwacji, a kolejki KG i DX miały po 0. Ledger grudnia
0,07945533 USD na 156 prób, bez niezamkniętych kosztów, zachowany
po wdrożeniu. Ostatni wieczorny briefing był częściowy, a poranny
deterministyczny. Otwarte problemy źródeł to m.in. Climate Home 403,
FRED CSV, GDELT i ENTSO-E bez udanego pobrania. Po przełączeniu
kolejka KG chwilowo wzrosła do 118, a o 17:55:37 wróciła do 0.
Monitoring LONG-TERM wymaga oddzielnego okna stabilnych zasobów.

## v0.3.1.2 · Statistical Closure & Feature Freeze

Sprawdzony kod `d079ac7c7d3654fcdab257b1c1f8d1b31389e661`,
pakiet `/workspace/globalpulse-v0312-statistical-closure`.
262 Node, 2 Python, TS i build. Działające ścieżki są identyczne
bajtowo z pakietem `a219092`. Produkcja `a22f1ba`, punkt
powrotu `435b5fe`.

GO dla trwałego alokatora po 2304 rzeczywistych rezerwacjach i
dla testu jednoczesnych jednodniowych zwrotów NYSE/NBP przy IID
gaussowskim błędzie warunkowym. Dla automatycznej sesyjnej
kwalifikacji potrzebny jest rzeczywisty odbiór PIT i uzasadnienie
założeń. Nie podłączono metod odbiorowych do workera. SHORT-TERM,
tygodniowy, test odporny i Event Studies nie zaliczyły odpowiednich
bramek. STANDARD ma dodatkowo niejednoznaczny wynik przy zmianie
wspólnych cykli. Start podstawy z rozszerzonymi flagami w stanie 0.
Dzienny LONG-TERM w trybie obserwacyjnym można rozważyć oddzielnie
po zgodzie i pomiarze rozgrzanego workera. Następna czynność
operacyjna to preflight i potwierdzenie odtwarzalności kopii
przy zachowaniu rezerwy miejsca.
[Raport, manifest i statusy](docs/v0312-final-completion-report.md) · [Protokół](docs/v0312-blocker-protocol.md).

## v0.3.1.2 · Final Blocker Resolution

Kod `a2190927bc822ca4855a8187eac965e1dcc7ea71` na
`feature/statistical-calibration-v0312`. Pakiet i manifest w
`/workspace/globalpulse-v0312-final-blockers`. Zachowano `435b5fe` jako
punkt powrotu. Produkcja `a22f1ba`, bez przełączenia i płatnych prób AI.
**CONDITIONAL GO** dla podstawy i osobno trybu obserwacyjnego ciągłych
dób UTC STANDARD/LONG-TERM. Testy 260 Node, 2 Python, TS, build,
Chromium 1440 × 900 oraz 390 × 844, dwie migracje i rollback do
`a22f1ba`, `e103494`, `435b5fe`. Projekcja 761 realnych kursów NBP
potwierdziła precyzję dnia, zachowanie znaczników pobrania oraz trzy
pary eksploracyjne. Nie przybyło formalnych par PIT. Przy zdarzeniach
zmienna wariancja i brak danych kwalifikowanych blokują formalną
aktywację. Przed osobną decyzją administratora wykonać preflight
dysku, zapewnić przestrzeń na spójną kopię oraz potwierdzić realną
presję cgroup. Podstawa startuje z rozszerzonymi flagami na 0.
[Raport i manifest](docs/v0312-final-completion-report.md) · [Protokół](docs/v0312-blocker-protocol.md).

## v0.3.1.2 · Final Completion

Kod i manifest pakietu `435b5fe95587eb6af63a235e20563a0bb68cfc07`. Punkty powrotu `e103494` i działający na Mikrusie `a22f1ba`. **CONDITIONAL GO** dla pakietu podstawowego i oddzielnie dla STANDARD w trybie obserwacyjnym. Na kopii 10 gotowych treningów, 45 par i 12 rzeczywistych rezerwacji STANDARD oczekujących na przyszłe dane. W dwóch migracjach zachowano ledger, pełny test integralności i FK na kopii poprawny. Nie przełączano produkcji. Po decyzji administratora ponowić preflight, stworzyć świeżą kopię i uruchomić najpierw podstawę z rozszerzonymi flagami w stanie 0. STANDARD rozważyć po pomiarze rozgrzanego workera. Event Studies, graf i AI pozostają poza zakresem aktywacji. [Raport Completion i procedura](docs/v0312-final-completion-report.md).

## v0.3.1.2 · Odbiór 16.12.2026

Gałąź `feature/statistical-calibration-v0312`. Pakiet `e103494689e914cf8d06210319fedc57bdebfdcb` z manifestem w [raporcie końcowym](docs/v0312-final-acceptance-report.md). Na produkcji aktywny jest commit `a22f1ba`. **CONDITIONAL GO** dla podstawy i oddzielnie dla dziennego trybu obserwacyjnego, bez przełączenia produkcji. W archiwum PIT wykryto 6055 tożsamości, 10 dziennych treningów spełniających warunki, 45 par i 12 kandydatów. 100/100 prób retrospektywnych odmówionych zgodnie z PIT. Dwie migracje na rzeczywistej kopii zachowały ledger, dane i stan grafu. Regresje, Chromium, rollback na syntetycznej bazie i kontrola pakietu przeszły. Nowa publikacja, Event Studies i AI pozostają poza gotowym zakresem. Następna czynność po decyzji administratora to świeży preflight i odbiór podstawy z wyłączonymi flagami, potem niezależna kwalifikacja obserwacji. [Metoda](docs/v0312-statistical-methodology.md) · [Kalibracja](docs/v0312-calibration-report.md) · [Checkpoint](docs/v0312-implementation-progress.md).

## Rollout v0.3.1.1 · 15.12.2026

Produkcja działa na `a22f1ba` od 20:19:42 CET, katalog dynamiczny od 20:21:46 CET. Poprzedni stabilny commit `9414fd2`. Kopia w `pre-v0311-rollout-20261215`, testy migracji, HTTP i rollbacku zaliczone. Katalog zaczyna kwalifikację produkcyjną. Odkrywanie, event studies, publikacja i nowe dowody AI są wyłączone. Limity 448/512 MiB oraz CPUQuota 70%. Kolejne pomiary po 24 h, 72 h i 7 dniach. [Raport produkcyjny](docs/v0311-production-rollout-report.md).

## v0.3.1.1 · Analytical Quality & Reliability

Prace na `feature/analytical-quality-reliability-v0311`. Produkcja `9414fd2`. Etap A w zakresie ustalonych przyczyn, dynamiczny katalog, kandydaci statystyczni, odizolowane event study oraz częściowe E3/E5. 227 testów Node, 2 Python i build. Brak wdrożenia. [Checkpoint i następny krok](docs/v0311-implementation-progress.md) oraz [raport NO GO](docs/v0311-release-report.md). Najbliżej: odbiór planera i migracji na izolowanej kopii, walidacja rodzin, potem dowody grafu i AI. Wdrożenie wymaga końcowej zgody.

Nowy checkpoint katalogu obejmuje kalendarz, filtrowanie, historię profilu i poprawkę API. Izolowana próba odtworzenia trwa na Mikrusie. Szczegóły w dokumencie postępu.

Planer zachowuje kursor partnera i rezerwuje trwały budżet istotności dla kolejnych rodzin. Testy zależności 8/8. Szczegóły metody i ograniczenia rozdzielczości są w dokumencie postępu.

Zapis statystyczny w grafie jest addytywny i objęty osobną flagą. Zachowuje tożsamość rodziny i pełny zestaw identyfikatorów dowodów. Testy zależności 9/9.

Kopię sprzed v0.3.1 odtworzono w odizolowanej jednostce. Katalog wykazał 6028/6028 tożsamości. Worker badań zdarzeń i widok pary są w osobnym checkpoincie, 19/19 testów i build.

Pakiet dla AI Analyst i briefingów może odczytywać zwalidowane powiązania przez osobną flagę. AI Operations liczy fakty rzeczywiście wskazane w zaakceptowanych sekcjach i zachowane powody pominięcia.

Pierwszy odbiór odtworzenia zakończył się pełnym integrity_check, FK i zgodnością skrótów. Rotacja 26 szeregów po symulowanych restartach przechodzi. Najnowsza rewizja migracji jest nadal w odbiorze.

Chromium desktop i telefon zaliczyły logowanie, limity API, katalog i szczegóły pary. Metoda v2 odsuwa próbę walidacyjną o jeden blok i zgłasza zbyt małą rozdzielczość testu.

Statistical Discovery rejestruje dzienne obliczenia atomowo z zamknięciem rodziny. Widok pokazuje liczbę par, testów i wyniki, w tym rozdzielczość i niewystarczającą historię.

Na Mikrusie zakończyły się dwie kontrole odtworzenia i obie próby HTTP oraz rollbacku. W `docs/v0311-release-report.md` są bieżące wyniki i bramki wydania, w tym wolne miejsce potrzebne do świeżej kopii i rozdzielczość metody.

Test planera na kopii pokrył 19/19 wstępnie kwalifikowanych serii i zakończył 225 nierozstrzygniętych prób par. W odpowiedzi na wolny odczyt katalogu dodano ograniczone cache i indeks. Dalszy odbiór porównuje pierwsze i powtórne odczyty.

Profilowanie zachowuje metadane okresu i statystyki opisowe także dla serii odrzuconych przez reguły kwalifikacji. Nowy profil jest przeliczany przyrostowo.

Integracja statystyki z Reasoning Packet i briefingiem przeszła test od zapisu dowodu po wybór przez flagę, z tym samym identyfikatorem publikacji.

Mikrus zaliczył izolowany start dokładnego `9414fd2` na odtworzonej bazie po usunięciu wyzwalaczy katalogu. Rejestr finansowy ma ten sam skrót. Cache skrócił medianę katalogu do 6,33 ms. Pierwszy odczyt wyniósł 493,99 ms.

## Audyt powdrożeniowy v0.3.1 · 15.12.2026

[Kompletny raport i załączniki](docs/audit/v031-post-deployment-2026-12-15.md). Mikrus potwierdził v0.3.1 na `9414fd2`, bez automatycznych restartów i OOM w oknie audytu. Statystyka 19/19, 5 READY, 13 LIMITED, 1 INSUFFICIENT_HISTORY. Priorytety P1 obejmują PortWatch, kontrakty briefingów i presję zasobową. Skuteczność w badanym oknie 1/4 pełnych odpowiedzi AI. Efektywnie 2048 MiB danych, 1792 MiB SQLite, 448/512 MiB RAM i CPU 70%. Stabilność CONDITIONAL GO, v0.3.2 NO GO, Compute Lab INSUFFICIENT EVIDENCE. Audyt był wyłącznie w trybie odczytu.

## Aktywne prace v0.3.1

Produkcja v0.3.1 od 14.12.2026 12:51:59 CET, commit `9414fd2c1c0174fdd1c64bb77637c884f50408d5`. Gałąź `feature/statistical-analytical-intelligence-v031`. Rollout zakończony o 12:52:37 CET. Wszystkie pięć flag v0.3.1 włączono. Kopia i odtworzenie sprawdzone w `/opt/globalpulse/pre-v031-acceptance`. Poprzedni commit `94878f4`. 215 testów aplikacji, 2 Python, TS, build i dwa rozmiary Chromium. Granica Reliability `2026-12-14T12:52:25+01:00`.

Efektywnie 2048 MiB danych, 1792 MiB SQLite, CPU 70%, MemoryHigh/Max 448/512 MiB. Cel 3072 MiB odroczony z braku rezerwy miejsca. Pierwsze 118 obserwacji Treasury ma dowody i powiązania. Budżet 1 USD i rejestr kosztów zachowane. Następny krok to planowe kontrole 24 h, 72 h i 7 dni oraz ocena pierwszych naturalnie wygenerowanych briefingów. [Checkpointy](docs/v031-implementation-progress.md) i [raport wydania z rollbackiem](docs/v031-release-report.md).

# Intelligence, Live Data & Visual Experience · feature/intelligence-live-data-visual-v030

Hotfix PortWatch produkcyjnie od 14.12.2026 07:33 CET, commit 552b9ef263b6213ef834dd2caa2e8b91d0e412e6. Powtórzenie niezmienionych pomiarów odświeża termin ważności i zachowuje rowid oraz kolejkę. Test izolowany na 2099 rekordach z produkcji wykazał 2099 → 0 nowych wpisów przy powtórzeniu. 185/185, HTTPS 200 i API 401. Rollback do b6940f9 przez /opt/globalpulse/pre-portwatch-dedupe-v030/previous i settings.

Produkcja 13.12.2026 od 21:15 CET, commit b6940f9260b3fde62e31defe8d03c1a2127aabc1. Pierwsze przełączenie 21:10:51 CET. 184 testy, build z TypeScript i Chromium 1440, 1920 i emulacja iPhone 390 px. HTTPS i ochrona API sprawdzone z Mikrusa. Nowy katalog wydania i kopia w /opt/globalpulse/pre-live-visual-v030. Procedura powrotu w docs/quality-reliability.md.

Weekly z 13.12 zakończony obcięciem #126. Jedyna kontrolowana próba #130 rozliczona na 0,00081639 USD, odrzucona z powodu pustego summary. Wdrożono weekly-v3 z wymaganym obiektem i testami. Oryginał oraz odrzucona próba zachowane. Kolejna generacja zgodnie z harmonogramem. Coinbase 5 par USD potwierdzonych na VPS. PortWatch 2071 portów (1004 zero) i 28 cieśnin (2 zero), dobowe odczyty 4 i 6 grudnia. Daty z dostawcy. Pozostałe klasy aktywów używają oficjalnych danych okresowych. Osobny punkt odniesienia do obserwacji od 21:15:26 CET. Szczegóły w docs/quality-reliability.md.

# Quality & Reliability · feature/quality-reliability-v030

Produkcja 13.12.2026 18:35 CET · 21328c4671238cbeb376840264ee2121fb80cf77, v0.3.0 Quality & Reliability. 181/181, TS i build OK. [Odbiór, replay, okna i rollback](docs/quality-reliability.md) oraz [13 ustaleń](docs/audit-remediation.md). Po 20:01 i 21:31 CET sprawdzić cztery zmienione RSS. Kontrole po 24/72/168 h oraz rozstrzygnięcie GIE, presji pamięci, jakości odrzuceń i pominięć. NO-GO dla v0.3.1 do ponownej oceny.
Etap XIII · P2-02, P2-05 PARTIAL. Cztery zweryfikowane bezpośrednie adresy HTTPS, 181/181 i build. Uzgodnienie zakończone. Szczegóły w docs/quality-reliability.md.
Etap XII · P2-02 PARTIAL · bezpośredni kanał HTTPS Space.com. 181/181, build TS OK. Dostawca przekierowuje feeds/all kodem 301 do HTTP. Bezpośredni adres HTTPS feeds.xml zwrócił 50 wpisów na Mikrusie. Nie osłabiono zasad przekierowań. O 13:56:12 w produkcji każda z 6 naprawionych pozycji 12.09 ma zgodną wartość, jeden dowód i relację OBSERVED_FOR.
Etap XI · P2-02 PARTIAL · kanały bez publikacji. Wydanie 0d20be4 przełączono 12:49:49 UTC. Po restarcie arXiv ML zwrócił prawidłowy RSS o wielkości 892 B bez item. Test rozróżnia pełny pusty kanał, ucięcie XML i HTML. 181/181, build TS OK. Bez zmiany migracji.
Etap X · Regresja i próba migracji. 180/180 i build TS OK. Na odtworzonej kopii dwukrotna migracja, 100 wejść uzgodnienia, quick_check i FK OK. 145537 stron po próbie, 145530 przed. Katalog 3990 grup szeregów. Chromium 7 wymiarów i 2 cykle nawigacji z odświeżaniem bez wywołań modelu. Po pierwszym replay ograniczono też lokalne NWS w kategoriach temperatury i powodzi. Poprawiono ścieżkę trafienia cache i dobór okresu HS.
Etap IX · P2-04, P2-05 PARTIAL. 177/177, build OK, npm audit --omit=dev bez zgłoszeń. Pomiar odstępów Guard do 30 s bez mostkowania restartów. Rezerwa logowania dla znanych przeglądarek w obrębie procesu. Próba odtworzenia zakończona z 401 i porównaniem liczników, kursora i rejestru kosztów.
Etap VIII · P1-06, P2-04 PARTIAL. 28/28. Usunięto cięcie retencji do tygodnia i awaryjne kasowanie 1200 zdarzeń. Raport pojemności tylko wskazuje kopie i wydania do przeglądu, nie usuwa. Baza z 13:28 CET przeszła quick_check, integrity_check oraz foreign_key_check. Ranking dbstat na kopii w rejestrze.
Etap VII · P2-03, P3-01 PARTIAL. Build i Chromium 7 rozmiarów, brak przepełnienia. Nowe oznaczenia, ostatnia selekcja i koszt raz na wywołanie. Na kopii node scripts/quality-window.mjs PLIK START_ISO po 24/72/168 h. Porównać też próbkę niezakwalifikowanych, alertów i raportów z dowodami, lokalne etykiety nie mierzą poprawności.
Etap VI · P2-02 PARTIAL. 30/30 źródła i zapis. NVD okno zmian i kursor w transakcji strony. Łączna lokalna pula GIE 150/dobę z odcięciem historii od 100, zachowany ręczny hold AGSI. ALSI dostępne tylko dtmi.lng. Premium Times zwróciło HTML 200, SANS i MercoPress XML 200. GDELT 21 kolejnych 429, respektujemy Retry-After. Brak danych o przyczynie po stronie dostawcy.
Etap V · P1-05 i P2-06 PARTIAL. 68/68 w testach jakości, kontraktów i raportów. Nowy kontrakt v2, reguły odrzucania niepopartych twierdzeń i stref, ocena redakcyjna odrębna od walidacji. Nie gwarantuje prawdziwości.
Etap IV · P1-04 PARTIAL, P2-01 FIXED / PRODUCTION VALIDATION PENDING. 6/6 testów. Historia klasyfikowana przy odczycie, bez aktualizacji flag przeczytania. Kursor updated + ID. GP_WATCH_PRODUCTS to opcjonalne nazwy rozdzielone przecinkiem, dopasowanie nie potwierdza ekspozycji.
Etap III · P1-03 PARTIAL. 36/36 Intelligence, Premium i Quality. Test migracji briefingu używa M6,8 zamiast M7,1 ponieważ pilne M7,1 uruchamia teraz dodatkowy priorytet rank. Katalogi do 2 s i 8 km wymagają zgodnej głębokości, skali i magnitudy lub wspólnego ID. 17 km pozostaje niepewne. Bez scalania historii.
Etap II · P1-01, P1-02 PARTIAL. 15/15 Knowledge. Zmieniony test kolejki wymaga zachowania poprzedniej wartości zamiast jej utraty. Odczyt PIT wymaga indeksacji i dostępności, osobny rejestr wersji po poprzedniku. Jednorazowy kursor reconcile-v2 sprawdza notowania, zachowane migawki i pomiary USGS po historii. DX korzysta z dx_pending, brak drugiej pełnej kopii źródłowej. Katalog na kopii przez node scripts/series-quality.mjs PLIK. Nieznana dokładna przyczyna luki wrześniowej.
Etap I. P1-06/P2-04 PARTIAL. Produkcja aa234fa. Rozpoczęto weryfikację kopii, test składni narzędzia OK. Stan w docs/quality-reliability.md.

# GlobalPulse v0.3.0 Data Expansion · audyt 13.12.2026

Produkcja aa234fa3bed726a44314ba53e3d80e79a213e428, kod zgodny z bazą dokumentacji 9f84985. Gałąź audit/general-system-v030, [raport](AUDIT.md) i docs/audit/*.csv. Bez zmian usługi, kodu, danych, limitów i tagów. Odczyty z 13.12 mają pierwszeństwo przed wcześniejszymi informacjami o kluczach. EIA, GIE i Comtrade mają dostęp. ENTSO-E oczekuje. Comtrade 18/18 bez aktualnego błędu, 7663 obserwacje, luki w 65 seriach. Historia AGSI wstrzymana.

CONDITIONAL GO. 168/168 i build lokalnie. Brak pełnego potwierdzenia integralności SQLite. Najpierw decyzja administratora, weryfikacja spójnej kopii i przestrzeni, wersji A→B→A i dostępności czasowej. Dla strumienia zdarzeń konieczne poprawki deduplikacji, kwalifikacji do AI (37/41 publikacji event to wstrząsy), użyteczności alertów i weryfikacji treści. Rejestr i testy odbioru na końcu AUDIT.md. Nie aktywować 4 GiB na obecnym zapasie. Nie ma zgody na wdrożenie rekomendacji. Następnie zgodnie z roadmapą v0.3.1, v0.3.2, v0.3.3, kolejny kompleksowy audyt przed v0.4.

# GlobalPulse v0.3.0 — poprawka UN Comtrade

Produkcja od 12.12.2026 13:17 CET, commit aa234fa3bed726a44314ba53e3d80e79a213e428,
gałąź feature/data-expansion-v030. HTTPS 200 i API bez sesji 401.
Weryfikacja wdrożenia potwierdziła migrację kolumny note oraz zgodność
wszystkich 18 kursorów z kopią. Aplikacja działa na https://globalpulse.bieda.it/.

Weryfikacja po wdrożeniu o 13:17 CET: EIA v2 1175 obserwacji w 13 seriach
od 2024-12-14 do 2026-11-28, EIA WPSR 10 obserwacji w 10 seriach
za tydzień do 2026-12-04, GIE AGSI 450 w 30 seriach od 2026-11-26 do
2026-12-10, GIE ALSI 1290 w 6 seriach od 2026-04-15 do 2026-12-10.
Wszystkie miały przypisany dowód tego samego źródła i URL. UN Comtrade
miał 0 obserwacji w produkcji i 80/80 prób. Kolejna doba kwotowa
zaczyna się 13.12 o 01:00 CET. Historyczne błędy znikną po poprawnym
ponowieniu. W tym oknie nie zweryfikowano importu przez endpoint z kluczem.

Knowledge Guard w logach ostatnich 24 h odnotował 120 przejść do pauzy
CPU, 26 do presji pamięci i 189 do spowolnienia. To przejścia stanów,
a nie czas pauz. Godzinowe agregaty 11 dostępnych koszyków obejmowały
6487 próbek, w tym 93 z pauzą i 137 ze spowolnieniem. Po restarcie RAM
cgroup wynosił ok. 164 MiB. Budżet zasobów pozostaje 448/512 MiB i 70% CPU.
Rejestr PREMIUM bez przyrostu podczas kontroli: 86 wywołań, 0,03741732 USD.

W rzeczywistej odpowiedzi publicznego podglądu ONZ dla Polski (202606)
36/36 rekordów miało isAggregate=true, isReported=false i oryginalne H6.
W próbce USA za 2025 r. takich agregatów było 44/47, a 3 rekordy były
raportowane bezpośrednio. Poprzedni walidator wymagał isReported=true
dla każdego rekordu i odrzucał całe odpowiedzi. Podgląd dopuszcza jeden
okres na żądanie. Produkcyjny endpoint z kluczem ma odrębne zasady.
W chwili diagnozy GlobalPulse wykorzystał 80/80 jego lokalnych prób UTC.
Nie ponawiano płatnych analiz ani nadmiarowych prób z kluczem.

Adapter oznacza publikowany agregat i estymowaną masę, waliduje zakres,
periody, wersje HS H0–H6 i jednostki. Pomija konwersje oraz zera masy
używane jako brak odczytu. Błąd jednej miary nie blokuje zapisu pozostałych.
Uszkodzony lub ucięty pakiet jest odrzucany. Częściowy zapis nie zmienia
daty sukcesu ani kursora. Respektowany jest Retry-After i wspólny backoff
przy 429. Zapytanie pozostaje ograniczone do 12 towarów, 2 partnerów,
2 kierunków i maksymalnie 5 miesięcy lub 3 lat, czyli do 240 kombinacji
podstawowych w miesięcznym oknie przed dodatkowymi wariantami danych.
Pełna odpowiedź pod limitem może pomijać okresy niedostępne u reportera.

Weryfikacja dwóch oficjalnych odpowiedzi podglądu w odrębnej SQLite
na Mikrusie zapisała 114 pomiarów USD/kg, każdy z dowodem. npm test
przeszedł 168/168. Udał się build TypeScript i Vite. Rejestr produkcyjny
odnotowywał 4 historyczne sukcesy na 18 zadań, 16 aktualnych błędów i
zero zaindeksowanych odczytów UN Comtrade przed poprawką.
Poprzednie wydanie i konfiguracja w /opt/globalpulse/pre-comtrade-v030.
Rutynowy rollback przywraca symlink current i settings oraz zachowuje
bieżącą SQLite. Plik before.sqlite to kopia awaryjna.

# GlobalPulse v0.3.0 — Data Expansion

Produkcja od 12.12.2026 08:11 CET na https://globalpulse.bieda.it/.
Commit aplikacji 39ad7fcfe6be51853a678cd619ad4b1fcea3482b, gałąź
feature/data-expansion-v030, baza a499029 z dokumentacją f9e9ac8.
Tag v0.3.0 bez zmian. [Konfiguracja, aktywacja kluczy i rollback](docs/data-expansion.md),
[katalog źródeł](docs/data-sources.md), [graf](docs/knowledge.md).
Skrypt administracyjny umieszczony poza wydaniami w /opt/globalpulse/data-credentials.sh.

Stan o 08:17 CET. Zakończyły się wszystkie 22 pierwsze publiczne zadania.
W grafie 189 nowych serii, 3562 obserwacje z dowodami, 3766 węzłów i 3880
relacji przypisanych do rozszerzenia. Eurostat 88/1667, GSCPI 1/23,
ERA5 48/1440, IMF 42/422, EIA WPSR 10/10 (serie/obserwacje).
Listy organizacji OFAC 10146 i UE 1850, stan początkowy bez zdarzeń.
Porównano oba zbiory z pobranymi plikami oraz po jednej lub więcej wartości
każdego aktywnego źródła z jego publikacją. Brak błędów dx_jobs.
PortWatch wszedł w drugie okno, w kolejce 28 rekordów. Backfill trwa.
EIA v2, GIE AGSI i ALSI, ENTSO-E oraz UN Comtrade oczekują na klucze.
Ich kontrakty testowano lokalnie, brak potwierdzenia na koncie dostawcy.
Po aktywacji sprawdź format, jednostki, ograniczenia i zajętość pierwszych
próbek. Nie ogłaszaj zakończenia historii na podstawie pustej kolejki.

165/165 testów, build, Chromium 375–1920 px, bez sprzętowego iOS.
Kontrole produkcyjne obejmowały HTTPS 200, API bez sesji 401, quick_check ok,
brak naruszeń FK, wybór danych dla Analyst, lokalne raporty wszystkich
trzech typów w trybie odczytu. Bez płatnego testu. Zachowano 179 dokumentów
i 79 wpisów rejestru (0,03320388 USD). SQLite 284,9 → 299,3 MiB,
operacyjnie 303 MiB. Cgroup 172 MiB, średnie CPU w pierwszych 352 s
około 4% rdzenia, chwilowe pauzy CPU i spowolnienia Resource Guard.
Brak restartów i OOM. Bez zmian limitów, profilu i konfiguracji modelu.
Kopia przed aktualizacją w /opt/globalpulse/pre-data-v030. Rollback
przełącza wydanie i settings, pozostawia aktualną SQLite.
Następny etap to odrębny audyt ogólny przed decyzją o poprawkach i v0.3.1.

# GlobalPulse v0.3.0 — GUI & Knowledge Explorer Update

Produkcja od 12.12.2026 03:10 CET, commit `a499029e4b95f70be273558f75c90c4843bfe680`,
gałąź `feature/gui-knowledge-explorer-v030`, https://globalpulse.bieda.it/#knowledge.
Wersja oparta na c82e3a9 i jego dokumentacji. Tag v0.3.0 pozostał na 2c1308b.
[Metryki i obsługa](docs/knowledge.md) · [obrazy z testów](docs/gui/).
Zmiany obejmują Masonry, monitor i eksplorator. Bez zmian w regułach relacji
i PREMIUM. Wykonano build, 150 testów Node, Chromium na siedmiu rozmiarach,
testy przeciągania, powrotu po błędzie, ukrycia karty, odświeżania i zoomu.
Nie testowano WebKit ani fizycznego telefonu. Szeroki graf ma limity,
a rozmieszczenie etykiet na ekranie dotykowym wymaga czasem powiększenia.

Produkcja po przełączeniu miała 38 359 aktywnych encji, 63 370 relacji,
18 109 odczytów, 18 446 dowodów, 10 obszarów. Pierwsze 9 próbek obejmowało
10 przetworzonych rekordów, jeden pomiar pauzy i trzy spowolnienia.
Szczyt próbki 10, ostatnia kolejka 0. Historia grup domknięta (45 845),
notowania 4921, kursory zachowane. Dostępne 32 stare próbki od 10.12
19:15 CET. Dane o tworzeniu i usuwaniu, pełna jakość, średnie i maksima
kolejki dopiero od 12.12 03:10. Pełny dobowy punkt odniesienia wymaga
pomiaru przed północą. Zachowane 163 dokumenty i 72 wpisy kosztowe
(0,02819826 USD). HTTPS 200 i 401 bez sesji na nowych trasach.
quick_check ok, brak naruszeń kluczy obcych.

SQLite przed/po 268,7/272,5 MiB. RSS 232,5/173,3 MiB i cgroup 235,5/219,5
MiB. CPU średnio 1,27% od poprzedniego startu i 4,02% przez pierwsze 68 s
nowego wydania. Te okresy różnią się długością. Brak OOM i restartów.
Worker BALANCED, nie podnoszono limitów. Nowy katalog i ranking są cięższe
przy zimnym odczycie. Pierwsza próba na kopii podczas startu dała 503.
Dodano ponowienie przejściowego błędu i wykorzystanie niedawnego pomiaru
zamiast ponownego dbstat na starcie. Obserwuj czas odczytu i pauzy.

Rollback po zatrzymaniu globalpulse.service przełącza /opt/globalpulse/current
na ścieżkę z /opt/globalpulse/pre-gui-v030/release. Przywróć ustawienia
z settings w tym samym katalogu, uruchom usługę i sprawdź HTTPS, rejestr
i kursory. Zostaw aktualną SQLite z addytywnymi tabelami. Kopia online
final.sqlite przeszła quick_check i kontrolę FK. Tylko na wypadek uszkodzenia.
Nie cofaj rozliczeń. Po zmianie sprawdź odczyt plików jako globalpulse.

Kolejny etap to odrębny audyt ogólny i zatwierdzenie poprawek. Później
Statistical Intelligence v0.3.1, Causal & Hypothesis Engine v0.3.2,
Adaptive Learning & Risk Index v0.3.3. Nie powtarzaj wdrożenia GUI.

# GlobalPulse v0.3.0 · Briefing Intelligence & AI Reliability

Gałąź `feature/briefing-intelligence-v030`, baza wykonawcza `e1039be`.
[Silnik, kontrakty i audyt](docs/briefing.md). Bez zmiany tagu v0.3.0,
profilu BALANCED, dostawcy, budżetu, pamięci i limitów Resource Expansion.

Na Mikrusie działa `c82e3a9aaa211737bb7a08ea5db0b18eeaa835c1`
(11.12.2026 22:27 CET). HTTPS 200, chronione API 401 bez sesji,
quick_check ok, brak naruszeń FK. Pierwsze przełączenie poprawki cofnęła
kontrola gotowości z powodu praw odczytu. Przed przełączeniem następnych
wydań sprawdzaj import agenta i odczyt dist jako użytkownik globalpulse.
Wydanie 22ec730 wykonało jeden test #66, 4/4 sekcji, 0,00096390 USD.
Kontrola treści ujawniła przecenianie komunikatów FAA. Poprawkę c82e3a9
sprawdzono lokalnie na danych produkcyjnych bez następnego wywołania.
Następny krok to ocena zwykłych briefingów od 12.12 o 07:00 w AI Reliability.
Nie powtarzaj testu #66. Oryginał, rekonstrukcja i wydanie dodatkowe
pozostają trzema osobnymi dokumentami.

145 testów Node, build i Chromium 1440×900, 1920×1080 i iPhone 390×844.
Test syntetyczny na rzeczywistym routerze z atrapą API obejmuje 31 dni,
1468 prób, 66 zaplanowanych raportów, 279 pytań, 8 odrzuceń i 7 ponowień.
Przy symulowanych tokenach i cenach 0,09/0,36 USD za milion zużycie wynosi
0,70753086 USD. Konteksty briefingów 5368–10588 B. Cel 95% wymaga
pomiarów produkcyjnych.

Rollback z zatrzymaną usługą wykorzystuje ścieżkę z
`/opt/globalpulse/pre-briefing-v030/release` i kopię settings obok niej.
Przełącz symlink current, przywróć ustawienia i uruchom globalpulse.service.
Zachowaj bieżącą SQLite z dodatkowymi kolumnami. Przy oczekującym retry
wstrzymaj automatyzację PREMIUM na czas powrotu. Kopia before.sqlite służy
wyłącznie do odtwarzania po uszkodzeniu. Nie cofaj rozliczeń.
Nowsza zweryfikowana kopia published.sqlite obejmuje także wywołanie #66.
Do cofnięcia samej poprawki selekcji służy wydanie
`22ec730e755e7519d09dd153a332429c2251d21c` z settings-22ec730.

## GlobalPulse v0.3.0 · Resource Expansion

Poprzednia produkcja to `e1039bebecc115c78c33e54153b8bc85b6b21625`
z gałęzi `feature/resource-expansion-v030`. Parametry i rollback tej
rewizji znajdują się w [docs/knowledge.md](docs/knowledge.md).

React/TypeScript/Vite, Leaflet + MarkerCluster, Express/Node 24 i SQLite. Jeden proces obsługuje dashboard, API i scheduler. v0.2 dodaje tabele `intel_*`, pełnotekstowy indeks i indeks kursora zdarzeń do istniejącego SQLite. Hasło i Nginx bez zmian. Filtry obserwowane i warstwy są zapisywane lokalnie w przeglądarce. Restart kończy sesje.

## Uruchomienie i wdrożenie

`npm ci`, `python3 data/build_reference.py`, `npm test`, `npm run build`. Wskaż `REFERENCE_INPUT`, aby użyć lokalnego cache otwartych zbiorów. Katalog `reference/` jest generowany i pomijany w Git. Lokalnie ustaw hash przez `node deploy/password.mjs /ścieżka/login.json` (hasło na stdin), ustaw `GP_CREDENTIAL` i wykonaj `npm start`. `GP_PAUSE_SOURCES=1` wyłącza scheduler na potrzeby testu.

Mikrus dawid141, https://globalpulse.bieda.it/. Wyślij `dist`, `reference`, `server`, `deploy`, `data/feeds.txt`, manifest i lockfile do `/opt/globalpulse/releases/<commit>`. Nadaj prawo odczytu plików wydania i wykonaj `npm ci --omit=dev`. Przed zmianą wydania wykonaj spójną kopię SQLite przez `node:sqlite.backup` i kopię konfiguracji z zachowaniem właściciela oraz trybu. Przełącz `/opt/globalpulse/current`, ustaw commit w `/etc/globalpulse/settings` i uruchom `globalpulse.service`. Dane /var/lib/globalpulse. Backend loopback 8793, istniejący Nginx TLS 8794. Login z /etc/globalpulse/login.json. Przy zmianie hasła w WebSSH użyj Basha do odczytu bez echa, przekaż hasło przez stdin do skryptu i zrestartuj usługę.

GitHub `bgracz/WorldMonitor` (prywatny), gałąź rozwoju `feature/ai-intelligence-feed-v023`. Origin zawiera też historyczną `globalpulse-v0.1`. Autoryzowany dashboard API podaje hash wydania.

## Dane

Rejestr RSS/Atom w `data/feeds.txt` przeszedł próbę pobrania na Mikrusie. Stan odczytu i liczba zapisanych rekordów są mierzone w produkcji. Geografia wydawcy jest odrębna od geografii zdarzenia. Współrzędne z dostawcy albo jawnie oznaczony punkt krajowy raportu. Country Explorer korzysta z Natural Earth, World Countries (ODbL), World Bank, OurAirports (domena publiczna), WRI (CC BY 4.0) i zapisanych zdarzeń. Eksport obejmuje metadane do 1000 wyników z filtrów i wprowadza ochronę przed formułami arkuszy.

Transport obejmuje dobowe zawinięcia w portach, kategorie jednostek, dobowe przejścia przez przesmyki i zakłócenia IMF PortWatch. adsb.lol dostarcza zagęszczenie wybranych linii cywilnych wokół sześciu węzłów, FAA raporty dla USA. Opcjonalny `GP_AISSTREAM_KEY` obsługuje selekcję cywilną w trzech zdefiniowanych strefach i krótkotrwałe pozycje w pamięci. Bez klucza warstwa jest niedostępna. PortWatch i model Open-Meteo mają odrębne oznaczenia odczytów i wielkości. ISS to prognozowana pozycja z CelesTrak.

Warstwa konfliktów agreguje UCDP GED 26.1 po państwie i roku (2023–2025), wypełnienie mapy używa roku 2025 i granic Natural Earth. Odtworzenie po pobraniu publicznego [GED 26.1](https://ucdp.uu.se/downloads/ged/ged261-csv.zip): `python3 data/build_conflicts.py ged261-csv.zip reference reference/conflicts.json`. UNHCR agreguje liczbę osób według kraju pochodzenia i roku. Panel kraju pokazuje historię GED oraz źródła i okresy obu zbiorów. Nie używamy geometrii taktycznej.

W monitorze danych dostępne są źródła NOAA, CISA, NVD, IODA, WHO RSS, NASA, EMSC, UK FCDO, U.S. State Department, The Space Devs, Hugging Face i dotychczasowe źródła. GDELT i ReliefWeb wykazały odpowiednio timeout i 403. FIRMS obsługuje opcjonalny `GP_FIRMS_KEY` w konfiguracji serwera. Dostęp ACLED/UCDP i pełny AIS wymagają sprawdzenia uprawnień. Zasięg, historia i terminy danych rynkowych zależą od źródeł.

Retencja 90 dni wydarzeń, 365 dni agregatów i kursów, 350 tys. wydarzeń, maks. ok. 844 MiB samego SQLite przy stronach 4 KiB. Checkpoint WAL, rotacja zarządzana przez journald i limit logowania w systemd. Wstrzymanie zapisów poniżej 750 MiB wolnego, skrócenie retencji do siedmiu dni poniżej 1,5 GiB. Sześć równoległych kolejek, pojedynczy odczyt na host RSS, walidatory HTTP, adaptacyjny interwał i backoff.

World Monitor rozdziela katalog warstw od renderera, używa klastrów zależnych od zoomu, stopniowego pokazywania szczegółów i ustawień paneli. GlobalPulse adaptuje te mechanizmy na Leaflet (BSD), MarkerCluster (MIT), Leaflet.heat (BSD) i istniejącym API z zakresem widoku oraz kompresją. Kod World Monitor pozostaje pod AGPL-3.0; implementacja GlobalPulse jest niezależna. Presety, ulubione, przezroczystość, układ i siedem instrumentów są zapisane lokalnie. Brak WIG20 i złota zastępują odpowiednio Dow Jones i WTI. Test wizualny obejmuje 1440 × 900, 1920 × 1080 i emulację iPhone'a.

## Intelligence PREMIUM i historia v0.2.1

Jeden worker, trwała kolejka w SQLite i ścieżka deterministyczna działająca także podczas awarii dostawcy. Pamięć FTS, alerty, powiązania i AI Analyst z historią. Harmonogram Europe/Warsaw, briefingi 07:00 i 21:00, tygodniowy w niedzielę 20:00. `GP_PAUSE_INTELLIGENCE=1` wyłącza worker do testów. Analizy 90 dni (`GP_AI_RETENTION_DAYS`, 14–90), briefingi 365 dni, statystyki pracy 400 dni. Oceny i rejestr finansowy pozostają w bazie. Diagnostyka wywołań 14 dni, plus ostatni błąd. Migracja dodaje `intel_premium_calls` i `intel_premium_meta`.

Darmowe modele zastąpiono po powtarzających się 429. OpenRouter Chat Completions, `openai/gpt-oss-120b`, `only: ["google-vertex"]`, brak fallbacku i narzędzi, `require_parameters:true`, `data_collection:"deny"`, reasoning medium, 2048 tokenów wyjściowych łącznie z reasoning, 10 000 bajtów kontekstu i 60 s timeoutu. Strict JSON Schema zawiera enum rzeczywiście przekazanych dowodów. Backend samodzielnie sprawdza zakończenie, strukturę, liczby, daty i odwołania. Sprawdzenie automatyczne ma ograniczony zakres semantyczny. Testy jakości zawierają 32 scenariusze do przeglądu merytorycznego bez automatycznych wywołań płatnych.

Cennik Vertex zweryfikowany przez API 10.12.2026: 0,09 USD / mln wejścia, 0,36 USD / mln wyjścia. Pułap żądania 0,10 i 0,40 USD / mln oraz 0 USD / wywołanie. Router sprawdza katalog, miesięczny limit klucza i saldo konta przez OpenRouter przed wysłaniem. Budget Guard używa całkowitych nanoUSD, transakcyjnej rezerwacji z zapasem na ramkowanie, historycznych limitów v0.2.1 wynoszących 3/min, 24/dobę, 600/miesiąc UTC. Limity bieżącego wydania są poniżej. Brak `usage.cost` i timeout pozostawiają rezerwację, także po zmianie miesiąca. Dla zapisanego ID generacji worker próbuje potwierdzić koszt w OpenRouter. Przypadek bez ID wymaga uzgodnienia z dostawcą. Płatne odrzucenia są rozliczane; kolejka po restarcie nie wysyła ponownie płatnego zadania o tym samym ID. Nie są przechowywane pełne prompty ani surowe odpowiedzi. [Routing OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection#max-price)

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
GP_AI_DAILY_REQUEST_LIMIT=48
GP_AI_MONTHLY_REQUEST_LIMIT=1500
GP_AI_MAX_OUTPUT_TOKENS=2048
GP_AI_REASONING_EFFORT=medium
```

Po przełączeniu wydania i restarcie `globalpulse.service` użyj **Test Connection** w AI Operations albo jednorazowo uruchom jako root `node /opt/globalpulse/current/deploy/test-ai.mjs --paid-test`. Obie ścieżki stosują ten sam router, rejestr, limity i 120-sekundowy cooldown. Dopiero po zaakceptowaniu i rozliczeniu testu ustaw `GP_AI_AUTOMATION_ENABLED=1` i zrestartuj usługę. Weryfikuj koszty, status dostawcy i faktyczne publikacje w AI Operations. Kurs 4 PLN/USD jest kalkulacyjny. Brak potwierdzonego limitu, salda albo cennika zatrzymuje wywołania.

### Rollback

Ustaw `GP_AI_PREMIUM_ENABLED=0` i `GP_AI_AUTOMATION_ENABLED=0`, usuń `GP_AI_OPENROUTER_FREE_ACCOUNT` oraz ewentualne `GP_AI_OLLAMA_URL` i `GP_AI_OLLAMA_MODEL` w `/etc/globalpulse/settings`. Przestaw `/opt/globalpulse/current` na poprzednie wydanie, wpisz odpowiadający mu commit w `GP_RELEASE` i zrestartuj `globalpulse.service`. Zweryfikuj publiczne HTTPS i odpowiedź 401 z prywatnego API. Pozostaw bieżące SQLite i poświadczenie systemd. Zachowuje to historię kosztów, danych i analiz. Kopia SQLite przed wdrożeniem służy wyłącznie do odtworzenia po uszkodzeniu bazy.

### Weryfikacja wydania

Sprawdzono 64 testy Node, kompilację i przebiegi Chromium 1440 × 900 oraz emulację iPhone 13 390 × 844. Testy lokalne używają atrap odpowiedzi dostawcy. Obejmują cztery historyczne odpowiedzi, naliczenie kosztu odrzuceń, migrację, współbieżność rezerwacji, restart, limity, 429, zgodność z dowodami, briefing, Analyst i ochronę nowych ścieżek.

Wdrożenie 10.12.2026 na Mikrusie zachowało domenę, login, klucz i istniejące rekordy. Przed migracją zapisano spójną kopię bazy i konfiguracji w `/opt/globalpulse/pre-v021`; plik `release` wskazuje wydanie do rollbacku. Potwierdzono `PRAGMA quick_check`, start systemd, HTTP 200 na stronie oraz 401 dla prywatnego API i 403 dla zapisu bez odpowiedniego Origin. Test Connection przez produkcyjny router dał wynik zaakceptowany po 2,995 s, koszt 0,00026370 USD, tokeny 610 wejścia / 580 wyjścia, w tym 294 reasoning. Po sprawdzeniu rejestru włączono automatyzację.

Historyczny tag `v0.2.1` wskazuje `9fb31aaa051a639b3ed7b9ef8b7c7b29efadcdac`. Pierwszy opublikowany briefing PREMIUM zawierał odwołania do 14 dowodów i wszystkie trzy sekcje. Trwał 5,537 s, kosztował 0,00056043 USD i zużył 1547 tokenów wejścia oraz 1170 wyjścia, w tym 737 reasoning. Trzy wcześniejsze płatne odpowiedzi briefingu odrzucono na walidacji liczb lub dat; pokazano wersję deterministyczną i rozliczono wywołania. Regresje obejmują wartości z separatorami tysięcy, zapis zakresów, odwołania i daty lokalne komunikatów względem UTC. Po publikacji raportu rejestr obejmował pięć prób za 0,00269388 USD i zero rezerwacji nierozliczonych. AI Analyst zweryfikowano w przeglądarce z kontrolowaną odpowiedzią testową.

## Smart AI Scheduling v0.2.2

Budget Guard rezerwuje atomowo 3 próby na minutę, 48 dziennie i 1500 miesięcznie oraz maksymalnie 1 USD miesięcznie. Pule to 24 wydarzenia (w tym Test Connection), 6 obszarów, 6 powiązań, 3 briefingi i 9 pytań. Rano i wieczorem są osobne rezerwy briefingu, w niedzielę również na raport tygodniowy. Jedna dodatkowa próba briefingu jest dostępna od poniedziałku do soboty. W pozostałej części miesiąca odkładamy miejsce i pesymistyczny koszt zaplanowanych briefingów, co najmniej jednego pytania dziennie i niewykorzystanych chronionych miejsc bieżącej doby. Limity konta i saldo weryfikowane są przed wysłaniem. Odroczenie ma jawny powód.

Okna UTC przydzielają wydarzeniom dwie próby na dwie godziny, z jedną otwieraną na godzinę. Obszary otwierają się co cztery godziny od 00:00 UTC, powiązania od 02:00 UTC. Najwyżej jedna niewykorzystana próba przechodzi do następnego okna bez przenoszenia między dobami. Świeże zdarzenie o najwyższym priorytecie może przyspieszyć dwie przyszłe próby na dobę, które później obciążają właściwe okna. Profile sterują lokalnym przetwarzaniem i wyborem kandydatów. Warsaw obsługuje zmianę czasu dla 07:00, 21:00 i niedzieli 20:00.

Selekcja bierze pod uwagę ważność, wiek danych, wpływ, zaufanie i niezależność źródeł, obserwowane obszary, relacje, istotność zmiany, czas oczekiwania i szacowany rozmiar danych. Porównuje fakty z ostatnią analizą oraz ostatnią próbą. Powielony artykuł i techniczna rewizja nie powodują wywołania. Po odrzuceniu automatyczne ponowienie wymaga istotnej zmiany. Zadania odroczone wracają w nowym oknie i są ponownie oceniane; nieaktualne pozycje są pomijane.

Batch Intelligence używa maksymalnie trzech powiązanych tematycznie, geograficznie i czasowo grup. Kontrakt batch ma osobny obiekt i enum dowodów dla każdej grupy. Pojedyncze analizy zachowują poprzedni kontrakt. Tylko poprawne grupy są publikowane. Rejestr liczy pakiet i jego koszt raz. Walidator sprawdza jednostki, kontekst, daty i identyfikatory oraz dokładne przeliczenia skali i jednostek; niejednoznaczne zapisy wymagają zgodnego dowodu. Diagnostyka ogranicza się do identyfikatorów, przyczyny i oczyszczonych wielkości. AI Operations pokazuje 24 godziny doby UTC z godzinami warszawskimi, pule, blokady, skuteczność i szczegóły odrzucenia.

Migracja zachowuje wszystkie wiersze rejestru. Historyczne kategorie obciążają odpowiadające pule. Dawne ręczne briefingi rozliczamy w dostępnym miejscu dodatkowym, a nadmiar obciąża wydarzenia. Historyczne wywołania wydarzeń obciążają najwcześniejsze wolne okna. Przed zmianami z produkcji odczytano 16 prób za 0,00617472 USD, 8 zaakceptowanych, 6 odrzuconych z powodu liczb, 1 dat i 1 schematu. Dawna diagnostyka liczb nie wskazuje zakwestionowanej wartości, więc nie da się wiarygodnie przypisać przyczyny każdemu odrzuceniu.

Testy lokalne obejmują 48 godzin oraz pełne 31 dni. Przy stałym obciążeniu symulacja osiągnęła odpowiednio 96 i 1488 prób. Symulowane 1488 prób kosztowało 0,55056 USD przy zadanej stawce testowej; pomiar produkcji jest odrębny. Dwie doby bez kandydatów zużyły wyłącznie 24 prób chronionych. Weryfikacja obejmuje częściowe pakiety, brak mieszania dowodów, zmiany czasu, restart, błąd dostawcy, miesięczną rezerwę i limit finansowy.

Rollback używa ścieżki zapisanej w `/opt/globalpulse/pre-v022/release` i kopii `settings` z tego katalogu. Zatrzymaj usługę, atomowo przełącz symlink, przywróć ustawienia i uruchom usługę. Pozostaw działającą bazę oraz klucz. Kopia SQLite jest przeznaczona do odtworzenia po uszkodzeniu bazy, ponieważ przy rutynowym rollbacku usunęłaby nowszą historię.

### Produkcja v0.2.2

10.12.2026 wdrożono commit `0c6c510216903060a2e97d10eb680ab582a37955`, tag `v0.2.2`, na Mikrusie. HTTPS 200, prywatne API 401, zapis bez Origin 403, SQLite quick_check poprawny. Kopia sprzed migracji obejmuje 18 363 zdarzenia, 94 dokumenty, 56 alertów, rozmowę i 16 prób za 0,00617472 USD. Te same liczby odczytano po migracji. Klucz OpenRouter zachował limit 1 USD, poświadczenie systemd pozostało bez zmian. Automatyzacja włączona, profil BALANCED i interwał z profilu.

Trzy rzeczywiste próby Analyst. Diagnostyka dwóch odrzuconych wskazała kontekst ceny Brent oraz zapis roku. Obie sytuacje objęto regresjami. Końcowa odpowiedź jakościowa po polsku przeszła walidację, została opublikowana w wątku „Weryfikacja v0.2.2 · ropa Brent”, kosztowała 0,00045099 USD i trwała 5,477 s. Rejestr odczytany po aktywacji obejmował 19 prób za 0,00755208 USD, pozostało 0,99244792 USD i zero rezerwacji nierozliczonych. Selekcja wydarzeń czekała na 13:00 UTC, wieczorny briefing zachował swoją pulę. Pakiety 1–3 i częściową publikację sprawdzono na atrapach, produkcyjny rejestr w tym odczycie nie zawierał jeszcze pakietu.

89 testów Node, build oraz przebiegi Chromium 1440 × 900 i emulacja iPhone 390 × 844 przeszły. Po aktywacji próbka 15 s dała 4,09% CPU i 79 MiB RAM. Dane zajmowały 80 MiB, wydanie 105 MiB, kopia sprzed wdrożenia 78 MiB. Skuteczność i koszt automatycznych analiz należy porównywać po zebraniu rzeczywistych danych z pełnych okien.

## AI Intelligence Feed v0.2.3

Jeden panel jest częścią ustawień Dashboardu. Nowe instalacje i dotychczasowe ustawienia umieszczają go na górze; kolejność, zwinięcie i ukrycie zapisuje istniejący mechanizm układu. Ustalenia i obserwacje pochodzą z zapisanych interpretacji, hipotez oraz niepewności. Liczniki dnia używają strefy Europe/Warsaw. Istotne ustalenia to unikatowe stwierdzenia z analiz o wysokim priorytecie lub udokumentowanych odczytach urzędowych. Rozmowy Analyst pozostają w widoku rozmów.

Autoryzowany GET `/api/intelligence/feed` odczytuje SQLite, buforuje projekcję przez 45 s, a widoczny panel odświeża się co 60 s. `/api/intelligence/results` udostępnia filtry i kursor po czasie oraz ID. Link `#ai-document/<id>` otwiera dokładny zapis; `#ai-connection/<id>` prowadzi do dowodów powiązania wykrytego regułami. Pełne dokumenty wykorzystują istniejącą prezentację interpretacji i dowodów.

`intel_call_results` zapisuje cele przy rezerwacji i wynik walidacji na grupę. ID dokumentu powstaje w tej samej transakcji co publikacja, także przy częściowej akceptacji batch. Rejestr zachowuje referencję po retencji dokumentu. Historia starszych wywołań łączy wyłącznie zachowane dokładne ID; wpisy bez wystarczających danych mają jawny status. Punkty kontrolne pozwalają odtworzyć także wywołania powstałe podczas ewentualnego rollbacku.

Wdrożenie v0.2.3 zachowuje model, prompty, limity, scheduler i ustawienia PREMIUM. Weryfikuj odczyt Feed i API bez autoryzacji oraz integralność SQLite. Testy tego wydania używają atrap i odczytów, dzięki czemu weryfikacja panelu nie wymaga płatnego wywołania. Rollback używa poprzedniego symlinku i ustawień zapisanych w `/opt/globalpulse/pre-v023`; zachowaj bieżącą bazę z historią kosztów i powiązań.

### Produkcja v0.2.3

Wdrożono `6f759854aa7d09c30d050eecdc25b507f54ea318`, tag `v0.2.3`. SQLite quick_check poprawny, HTTPS 200 i prywatne endpointy Feed, wyników, dokumentów, powiązań oraz Operations zwróciły 401 bez sesji. Zachowano 102 dokumenty, 4 wiadomości rozmów i 22 wywołania za 0,00887040 USD. Odtworzono 12 dokładnych odnośników, w tym dwa dokumenty w każdym z dwóch produkcyjnych pakietów. Pięć kolejnych odczytów Feed i listy wyników pozostawiło rejestr na 22 wywołaniach z tym samym kosztem. W chwili weryfikacji Feed pokazał 11 zaakceptowanych analiz dnia, 9 grup z wynikami, 5 wyróżnionych interpretacji i zapisany briefing. Sekcja powiązań pokazywała stan pusty zgodny z bazą.

Przeszły 93 testy Node, build oraz próby Chromium 1440 × 900 i emulacja iPhone 390 × 844. Sprawdzono dokładny starszy dokument mimo nowszego wyniku tej samej grupy, częściową publikację, odbudowę historii, retencję, filtry, bezpośredni adres, zwijanie i ukrywanie panelu oraz brak ruchu do OpenRoutera z Feed. Produkcja zachowała harmonogram i konfigurację PREMIUM. Kopia sprzed wdrożenia znajduje się w `/opt/globalpulse/pre-v023`.

## v0.3.0 Knowledge Engine

### Audyt przed zmianą

Mikrus 10.12.2026, produkcja `6f75985`. VPS ma jeden rdzeń, 1024 MiB RAM, 526 MiB dostępne w próbce i 0 swap. Cgroup GlobalPulse ma 320 MiB i kwotę 45% rdzenia, chwilowo 148 MiB RAM. Load average 0,12 / 0,08 / 0,01. Kwot i usług współdzielonych nie zmieniamy. Oddzielny worker podlega temu samemu cgroup. Dysk ma 5,7 GiB wolnego. Dane operacyjne 92 MiB, SQLite 94 916 608 B, WAL 1 048 576 B, SHM 32 768 B, istniejące indeksy 31 375 360 B. Baza zawiera 21 120 zdarzeń, 20 978 grup, 7 741 notowań, 1 883 snapshoty, 106 dokumentów i 26 prób PREMIUM. W dwóch dostępnych dniach pozyskano 11 029 i 10 091 rekordów; drugi dzień był niepełny. Snapshoty PortWatch obejmują 1 067 portów i 28 cieśnin, a katalog notowań zawiera m.in. Brent, WTI, NBP, ECB, indeksy i krypto. Starych relacji `intel_connections` w odczycie było zero. Wydania zbiorczo 262 MiB, kopie pre-v015, pre-v020, pre-v021, pre-v022, pre-v023 około 253 MiB. Działają też nginx, DeskBuddy, PM2 i usługi wspólne.

Schemat `kg_*` jest addytywny. Limit 1024 MiB obejmuje katalog danych oraz SQLite/WAL/SHM. Limit stron na połączeniach zapisujących odpowiada 864 MiB SQLite; bramka wstrzymuje nowe zapisy z 48 MiB zapasem na pracę transakcji. Tabele źródłowe i rejestr kosztów pozostają współdzielone z v0.2.3.

Etap 2. Addytywny schemat grafu nie zmienia formatu tabel wejściowych. Odczyty
historyczne bez czasu pozyskania zachowują NULL. Pierwsze obsługiwane kontrakty
obejmują FRED, NBP, ECB, Coinbase i IMF PortWatch. Testy lokalne 96/96.

Etap 3. Indeksowanie przyrostowe łączy metadane zdarzeń i grup z odczytami
rynków i transportu. Kandydaci są wybierani po jawnej encji i czasie. Osobny
worker utrzymuje trwały kursor, wybierając nowe dane przed archiwum.
Zestawy kontraktowe i benchmark są w `scripts/knowledge-*.mjs`.

Etap 4. Knowledge Graph, Inspektor, Chronologia i ścieżki dostępne spod AI.
AI Intelligence Feed i istniejące karty prowadzą do dowodów. AI Operations
pokazuje próbki CPU, pamięci i dysku. Test Chromium 1440 × 900, 1920 × 1080,
390 × 844 z emulacją iPhone zaliczony na lokalnych danych testowych.

Etap 5. Kod v0.3.0 na `feature/knowledge-graph-v030`. Architektura,
kontrakty, Graph Explorer, Storage/Resource Guard, testy i rollback
w `docs/knowledge.md`. Kontekst grafu za `GP_KG_AI_CONTEXT=1`,
przez obecny router. Brak osobnych zadań modelu. Retencja grafu i
ustawienia nie wymagają zmiany systemd. Wydanie zachowuje strukturę
tabel używanych przez v0.2.3.

Pomiar poza Mikrusem, dane testowe. 100 000 zdarzeń i 7 693 grup.
Indeksowanie 46,2 s, odtworzenie 9,4 s, p50 BFS 8,68 ms, p95 18,73 ms.
Ponowne przetwarzanie dało identyczne liczby krawędzi i dowodów.
Zestaw kontraktowy 118 encji i 120 wariantów relacji. Encje P/R/F1
1,00/1,00/1,00, relacje 0,923/1,00/0,960, cztery fałszywe
dopasowania wspólnej organizacji. Zestaw nie zastępuje niezależnej
oceny relacji na rzeczywistych materiałach produkcyjnych.

Kontrola przykładowych relacji na Mikrusie wykryła pomylenie taryfy za
energię z cłem. Reguła `kg-2` ogranicza dopasowania do kontekstu handlu i
zachowuje ślad korekty w istniejących krawędziach.

### Produkcja v0.3.0 · 10.12.2026

- [GlobalPulse](https://globalpulse.bieda.it/) · `globalpulse.service` ·
  `2c1308b37b602f81603258b666286a866e52d1ba` · tag `v0.3.0`.
- Po pierwszym automatycznym rollbacku wykonano etapowy start workera,
  następnie wznowiono źródła i agenta. Włączono `GP_KG_AI_CONTEXT=1`.
  Dzienny/miesięczny limit 48/1500 i budżet 1 USD. Dotychczasowy ledger
  28 wywołań i 10 695 420 nano USD zachowany. Zero wywołań testowych
  OpenRouter. Bez zmian poświadczeń, domeny i limitów systemd.
- SQLite `quick_check=ok`, 0 złamanych referencji, 0 krawędzi bez
  wspierającego dowodu. HTTPS 200 i prywatne endpointy 401 bez sesji.
  Źródła i pozostałe usługi działały po wdrożeniu. Korekta `kg-2` oznaczyła
  8 krawędzi jako nieaktualne i zachowała dowody oraz rewizje.
- Próbka produkcyjna. 7 304 encje, 9 689 krawędzi, 3 024 dowody,
  2 803 odczyty, 391 odrzuconych kandydatów. Typy po kolei LOCATED_IN 1165,
  PART_OF 1247, MENTIONED_IN 79, OBSERVED_FOR 2803, RELATED_TO 1310,
  PRECEDES 148, SAME_TOPIC 102, EXPOSED_TO 3, DEPENDS_ON 29, SUPPORTS 2803.
  CONTRADICTS 0 w tym pomiarze. Kursor 7 dni w toku, 6 988 rekordów
  backfillu i pusta kolejka nowych danych w chwili pomiaru.
- Produkcyjne porównanie 100 notowań i 50 odczytów portów ze źródłowymi
  wierszami oraz 100 krawędzi strukturalnych i czasowych z surowymi
  rekordami lub definicją okresu. Wszystkie zgodne w tych próbkach.
  Przegląd materiałów wykazał błędną kwalifikację kontekstu taryfy
  energetycznej. Krawędź historyczna zachowana z jakością 0.
- Przykłady GUI. Brent spot → Ropa naftowa ← WTI spot, z odczytami FRED
  8.12. Rotterdam i Singapur prowadzą do sektora transportu morskiego,
  z udokumentowanymi zawinięciami 4.12. Materiały o eksporcie pojazdów z Chin
  i przygotowaniach UE do zmian polityki handlowej mają wspólny temat
  i odrębne dowody. Relacja `relation:b27146317fc2b72dbc79298cfd7dcfba`.
- Operacyjne dane ok. 92 → 112 MiB, graf w SQLite 15,4 MiB, WAL 1 MiB,
  wolne 5 672 MiB. Próbka workera po wdrożeniu ok. 3,6% rdzenia, RSS
  156 MiB; cgroup ok. 147 MiB w tej próbce i 218 MiB podczas startu.
  Konserwacja zmniejszyła odczyt rozmiaru o ok. 0,67 MiB. Usunięto
  wyłącznie przesłane paczki wdrożeniowe, zachowano starsze wydania i kopie.
- Spójna kopia i konfiguracja w `/opt/globalpulse/pre-v030/`.
  Sprawdzone poprzednie wydanie `6f759854aa7d09c30d050eecdc25b507f54ea318`.
  Powrót przez symlink i konfigurację, z bazą bieżącą i procedurą w
  [docs/knowledge.md](docs/knowledge.md).
- Końcowo 102/102 testów, build i weryfikacja Chromium 1440 × 900,
  1920 × 1080 oraz emulacja iPhone’a 390 × 844. Końcowy benchmark
  syntetyczny 100 tys. zdarzeń i 7 693 grup, 37,6 s indeksowania,
  8,7 s ponownego przetwarzania, p50 4,05 ms i p95 5,52 ms. Brak
  przyrostu liczby krawędzi i dowodów po powtórzeniu. 139,5 MiB całej testowej
  bazy, RSS 96,5 MiB średnio i 101,3 MiB w szczycie próbkowania.
- Zestaw relacji stanowią 120 wariantów z 20 scenariuszy. Weryfikacja
  100 relacji produkcyjnych sprawdza poprawność strukturalną, czasową i
  referencje. Pełny ręcznie oznaczony korpus publikacji i długotrwały trend
  zasobów pozostają do zebrania. Brak automatycznej ekstrakcji relacji
  przyczynowych. Łączenie encji ma wąskie reguły i nie próbuje dopasować
  dowolnych organizacji lub spółek po podobieństwie.

## v0.3.0 Resource Expansion

Gałąź `feature/resource-expansion-v030`, oparta na produkcji `2c1308b`.
Audyt 11.12 przed zmianą. VPS miał 1 rdzeń, 1024 MiB RAM, 474 MiB
dostępne, bez swap i 5 616 MiB wolnego. GlobalPulse ok. 236 MiB pamięci
cgroup i średnio ok. 1,19% rdzenia od ostatniego startu. Limity
250/320 MiB (high/max) oraz 45%. DeskBuddy, nginx i PM2 łącznie zajmowały
ok. 213 MiB. 0 restartów i OOM, 13 917 przekroczeń MemoryHigh,
7 SQLITE_BUSY workera i 58 błędów grupowania. W 16 próbkach archiwalnych
maks. ok. 228 MiB cgroup. Dawna telemetria nie zapisywała wszystkich
przejść Resource Guard. SQLite 173 461 504 B, WAL 1 048 576 B.
19 940 encji, 30 705 relacji, 8 841 obserwacji, kolejka 0 i ukończony
backfill 45 845 rekordów. Rejestr PREMIUM obejmował 49 prób.

Nowe progi, retencja, własny kursor notowań historycznych, pakiet
kompaktowy PREMIUM i procedura rollbacku opisane w
[docs/knowledge.md](docs/knowledge.md). Usunięto konflikt zagnieżdżonych
UPSERT kolejki przez jawne `ON CONFLICT DO UPDATE` w wyzwalaczu.
Zachowano ukończony kursor pierwotnego backfillu.

Wdrożenie 11.12 na Mikrusie, commit produkcji
`e1039bebecc115c78c33e54153b8bc85b6b21625`. Tag `v0.3.0` nadal
wskazuje poprzednie wydanie. Spójna kopia i środowisko rollbacku w
`/opt/globalpulse/pre-resource-v030`. Zachowano bazę roboczą i 50 prób
PREMIUM, których koszt w kopii wynosi 0,01914372 USD. Limity cgroup
po daemon-reload 448/512 MiB (high/max) oraz 70%. SQLite quick_check
poprawny, brak naruszeń referencji, HTTPS 200 i prywatne API 401 bez sesji.

Trzy powtórzenia izolowanego testu na rzeczywistych danych Mikrusa
(1000 zdarzeń, 842 grupy, 600 notowań). Mediany przepustowości stary
BALANCED / nowy BALANCED / PERFORMANCE wynoszą 2093 / 1857 / 1901
rekordów na sekundę. Mediany p95 ścieżki zapisu partii wynoszą ok.
76 / 95 / 107 ms. Liczba partii 62 / 30 / 20. Zysk PERFORMANCE nad
BALANCED w tej próbie to ok. 2,4%, przy dłuższych partiach. BALANCED
pozostaje profilem produkcyjnym. Ten test w pamięci nie mierzy blokad
na rzeczywistym pliku pod równoległym ruchem.

110 testów Node, build oraz odczyty przez Chromium 1440 × 900,
1920 × 1080 i 390 × 844. W symulacji całego miesiąca 1488 prób,
w tym 372 chronione, za 0,8184 USD według kosztu testowego.
Nie uruchamiano płatnych benchmarków ani prób Analyst.

Test syntetyczny 100 tys. zdarzeń plus 7 693 grup zachował liczbę relacji
i dowodów po powtórzeniu. Indeksowanie trwało 53,9 s, ponowne
przetworzenie 10,5 s, p95 zapytań grafu 14,0 ms. Regresje kontraktowe
zachowały precision 92,3%, recall 100%, F1 96,0% dla 120 wariantów relacji.
Dodatkowa regresja odrzuca związek odległy w czasie ze wspólnym tematem
bez wspólnego kontekstu. Pełny korpus prawdy produkcyjnej nie jest
częścią tej próby.

Po pierwszym cyklu schedulera zakończyło się 11 zadań grupowania.
Liczba grup wzrosła z 20 000 do 24 574, a kolejka grafu z puli 4 155
spadła do 586. Osobny test odtworzył dwa pobrania 54 zdarzeń IODA
i przeszedł bez konfliktu SQLite. Pojedyncza próba ponowienia na Mikrusie
zapisała 55 rekordów IODA i wyzerowała licznik błędów tego źródła.
W próbce o 10:12 UTC 26 533 encje, 43 770 relacji, 12 130 obserwacji.
Baza 211 714 048 B, graf 70 647 808 B, WAL 1 MiB. RAM cgroup 236,5 MiB.
W 15-sekundowej próbce po grupowaniu CPU 1,27%. Benchmark wykonano bez
zmiany konfiguracji produkcyjnej. Zero restartów i OOM, jedna przejściowa
blokada SQLite, 7 pauz przy presji CPU i 11 przejść do spowolnienia.
Inne usługi pozostały aktywne. Oryginalny kursor 45 845 rekordów zachowany.

Próbka 10:14 UTC. Kolejka po przetworzeniu zaległości spadła do zera.
Graf zawierał 29 203 encje, 49 106 relacji i 13 465 obserwacji. Baza
222 732 288 B, z czego 79 024 128 B w tabelach i indeksach grafu.
WAL 1 MiB, RAM cgroup 219 MiB, zero OOM i restartów. Osobny kursor
starszych notowań przetworzył 4 520 zachowanych rekordów i nadal pracował.
Stan źródeł, koszt i zachowana kopia są opisane powyżej.

Uzupełnienie z zachowanych notowań zakończyło się po 4 921 rekordach.
Końcowy odczyt wykazał pustą kolejkę, 30 005 encji, 50 694 relacje,
13 866 obserwacji i nadal 50 prób PREMIUM. SQLite quick_check poprawny.

## Post-Audit Production Validation & Resource Optimization

Gałąź `feature/post-audit-validation-v030`, produkcyjna podstawa `552b9ef263b6213ef834dd2caa2e8b91d0e412e6`. Raport [Post-Audit Validation](docs/post-audit-validation.md) zawiera przedziały pomiaru, 13 ustaleń, jakość dokumentów, wnioski dla v0.3.1 i plan zasobów. Limit VPS 1 GiB, systemd 448/512 MiB i CPU 70%, jeden worker BALANCED. Zmieniono ocenę presji RAM, wyświetlanie danych cgroup, odroczenie briefingu przy chwilowym cooldown i zabezpieczenia kopii. Brak migracji SQLite. Zachowano budżet AI i poświadczenia. W razie cofnięcia użyć `/opt/globalpulse/pre-post-audit-v030/previous` oraz kopii `settings`, pozostawiając nowszą bazę, kolejki i rejestr kosztów. Przy samym rollout zmienia się wyłącznie GP_RELEASE, atomowy symlink current i stan procesu systemd.

Produkcja 14.12.2026 od 10:50:36 CET `94878f40b57546590c614f38d7ccafd88a3875cc` na https://globalpulse.bieda.it/. Drugi rollout dołożył regresję sprzecznych przyczyn FAA do Resource Guard oraz odroczenia briefingu. 189 testów Node, 2 Python, TypeScript, build i izolowany Chromium 1440 × 900/390 × 844. Plan rotacji jest bez usuwania. Kopia bazowa `pre-post-audit-v030` z SHA-256 i RESTORE PASS, ustawienia poprzedniej rewizji w `pre-post-audit-qa-v030`. Budżet produkcyjny bez zmian, podczas przełączeń 146 prób i 0,07282602 USD, brak zamówionych testów płatnych. Decyzja dla kolejnego etapu CONDITIONAL GO na kwalifikowanych szeregach po decyzji administratora. Przed rozbudową produkcyjną potrzebna dłuższa obserwacja Guard, potwierdzenie jakości briefingów i zapas dysku.
