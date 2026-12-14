# GlobalPulse v0.3.1 · raport wydania

## Status odbioru

GlobalPulse v0.3.1 działa na [Mikrusie](https://globalpulse.bieda.it/) od 14.12.2026 12:51:59 CET. Rollout zakończony o 12:52:37 CET. Aktywny commit `9414fd2c1c0174fdd1c64bb77637c884f50408d5` z gałęzi `feature/statistical-analytical-intelligence-v031`. Poprzednie wydanie `94878f40b57546590c614f38d7ccafd88a3875cc` pozostało dostępne do rollbacku. Dokumentacja na tej gałęzi może mieć późniejszy commit niż pakiet produkcyjny.

| Etap | Zaimplementowano | Zweryfikowano |
| --- | --- | --- |
| A | Kontrakty, kwalifikacja, flagi, migracja addytywna | 17 rzeczywistych szeregów, PIT, duplikaty, wersje i jednostki |
| B | Baseline, trend, EWMA, Z, MAD, momentum, sezonowość dobowa, rejestr | Arytmetyka referencyjna, rewizje, restart, braki i zera. Wydajność sprawdzona na odtworzonej kopii |
| C | Ograniczony odczyt dowodów, statystyki, podmioty, rozbieżności | Zgodność zakresu, dat i pochodzenia na SQLite z atrapami |
| D | Strukturalne fakty F i bezpieczne renderowanie operacji | Rekonstrukcje 11 odrzuceń i 4 mylących wyników, izolacja batch, rozliczenie atrap |
| E | Pakiety Morning, Evening, Weekly, starsze dane odniesienia | Pełny tor z atrapą, terminy Europe/Warsaw, pule i tryb bez płatnej próby |
| F | US Treasury Fiscal Data, dwa szeregi USD, dowody i link do dostawcy | 59 okresów potwierdzonych na oficjalnym API, test ścieżki do grafu i Analyst. Na produkcji 118 zweryfikowanych pomiarów w dwóch szeregach |
| G | Widoki statystyki i pakietów, jakość, paleta, cele zasobów | Chromium 1440 × 900 i emulowane 390 × 844, 401, historia, pakiet, AI Operations, brak przepełnienia |
| H | Paczka, narzędzie akceptacji, checkpointy i plan rollout | Regresje 215/215, 2/2 Python, TypeScript i build. Spójna kopia, odtworzenie i etapowe wdrożenie zaliczone |

Próba A dała 5 szeregów READY, 11 LIMITED i 1 INSUFFICIENT_HISTORY (GIE AGSI). Dwa kolejne szeregi Treasury są w katalogu i mają własne pomiary oraz dowody. Porównania miesięczne pozostały opisowe, a dni robocze nie mają uznawanych automatycznie kalendarzy świąt u wszystkich wydawców. Prognoz i silnika przyczynowego ta wersja nie publikuje. Usterki GPT z poprzedniego pomiaru stały się przypadkami negatywnymi walidatora. Korzyści kosztowe i jakość prawdziwych analiz wymagają oceny po uruchomieniu. Nie zamawiano płatnych testów.

BLS pozostaje kandydatem z niezakończoną kontrolą warunków. ENTSO-E pozostaje wyłączony do kwalifikacji dostępu. Punkt odniesienia źródeł i limity Treasury znajdują się w [katalogu](data-sources.md).

## Kopia, zasoby i rollback

Kopia `/opt/globalpulse/pre-v031-acceptance` rozpoczęta 14.12.2026 o 12:32:30 CET. Jednostka `gp-pre-v031-acceptance.service` używa PrivateNetwork i CPU 25% przy limicie 220 MiB RAM. Skrypt testuje spójność, integrity/FK, odtworzenie, start odizolowanego backendu oraz normalne i zwiększone odczyty na odtworzeniu. Usuwa wyłącznie swój katalog odtworzeniowy i zastępcze poświadczenie. Warunki przełączenia to CANDIDATE PASS, RESTORE PASS, zgodny SHA-256, wolna przestrzeń, brak OOM i zdrowy stan aplikacji. Kandydat testu odtworzenia `f9160fb` ma wspólny silnik z paczką `9414fd2`, która dodaje wąską, odrębnie sprawdzoną kompatybilność rollbacku Treasury.

Bieżące 3548 MiB wolnych przed kopią i wymagane 2910 MiB dopuszczają kopię. Model z zachowaniem obecnych kopii i rezerwą 1536 MiB przy 3072 MiB operacyjnych potrzebuje 10066 MiB wolnych przed wzrostem. Brakuje około 6517 MiB. Pozostaje 2048 MiB efektywnie, 1792 MiB SQLite i 3072 MiB celu. 448/512 MiB RAM aplikacji i jeden worker BALANCED. Kwota 70% pozostaje przy tej aktywacji. Pomiar produkcji wykazał presję pamięci i VPS nadal ma 1 GiB RAM. Nie wyłączono innych usług i nie usuwano poprzednich kopii.

O 12:50:31 CET zakończono pełną kontrolę kopii i odtworzenia. Kopia 719249408 B, quick_check i integrity_check zwróciły ok, kontrola FK zero naruszeń. Start odtworzenia potwierdził 401. Dwie migracje, ponowne otwarcie bazy i odczyty zachowały liczniki, kursory i ledger 149 prób z kosztem 0,074155320 USD. Obliczenia 17 szeregów na odtworzonej bazie p95 584 ms, 32 mieszane kombinacje historia + pakiet p95 980 ms. Test trwał 277,3 s wraz z kontrolą SQLite, zużył 13,83 s CPU, szczytowy RSS Node wyniósł 79,9 MiB. Nowe tabele i indeksy zajęły 92 KiB, rejestr sygnałów miał zero wyników. Ograniczony test na Mikrusie pracował z kwotą 25%, limitem 220 MiB i PSI pamięci 3,25% pod koniec. Licznik max wzrósł, OOM pozostał na 0. Pomiar opóźnień dotyczy izolacji i nie określa p95 interfejsu produkcyjnego. Po odtworzeniu pozostało 2858 MiB wolnych.

Przed przełączeniem sprawdzono wynik w `result`, zgodność konfiguracji i `sha256sum -c backup.sha256`. Skrypt `rollout.sh` w prywatnym katalogu kopii przeprowadził kolejne restarty GUI, statystyk, reasoningu, dowodów, briefingów i Treasury. Każdy etap sprawdza cgroup, HTTPS/sesję, 401 i aktywność usług. Po statystykach wymaga pierwszego rzeczywistego wyniku. Niepowodzenie Treasury wstrzymuje źródło. Niepowodzenie bramki głównej cofa aplikację. Zawsze zachowuje bieżącą bazę. Cofnięcie na v0.3.0 wyprowadza tylko nowe rekordy rejestru dostawców do `dx_rollout_archive`, przy zatrzymanej usłudze. Odczyty, dowody, kolejki i ledger nie są czyszczone. Nowa wersja przywraca rejestr i jego kursory. W razie uszkodzenia SQLite użyć kopii jako procedury awaryjnej po uzgodnieniu nowych zapisów.

## Aktywacja i pierwsza weryfikacja produkcyjna

| Funkcja | Kontrola po aktywacji, CET 14.12.2026 | Stan |
| --- | --- | --- |
| Kod i GUI | 12:51:59 | HTTPS 200 i API 401 bez sesji |
| Statistical Intelligence | 12:52:04 | Pierwszy zapis z rzeczywistej bazy przed następnym etapem |
| Intelligence Reasoning | 12:52:24 | Historia EUR/PLN 253 punkty, odczyt pakietu zwrócił fakt ze źródłem |
| AI Reliability 2.0 | 12:52:28 | Granica porównań `2026-12-14T12:52:25+01:00` |
| Briefing Intelligence | 12:52:32 | Aktywny, oczekuje na naturalny briefing |
| US Treasury Fiscal Data | 12:52:36 | Import udany, flaga włączona |

Stan Treasury o 12:53:22 CET to 118 pomiarów USD od 16.09.2026 do 10.12.2026, 59 dni publikacji w każdym szeregu. Wszystkie rekordy mają odnośnik do Fiscal Data i powiązanie OBSERVED_FOR. Kursor bieżącego importu zachowany. Dalsza historia pozostaje w planowym cyklu pobrań.

Przed i po przełączeniu rejestr AI zawierał 149 prób, 0 nierozliczonych i 0,074155320 USD kosztu. W czasie weryfikacji nie przybyło wywołań modelu. Bez zmian limitu 1 USD, dostawcy i pul. Na produkcji systemd, nginx, PM2 i DeskBuddy były aktywne. O 12:53:22 dziennik ostrzeżeń usługi od finału był pusty. Test GUI z autoryzowaną sesją na Chromium wykonano w izolacji. Produkcja potwierdziła HTTPS, status sesji i odmowy bez sesji. Naturalny briefing pozostaje do sprawdzenia.

O 12:58:08 CET backfill Treasury osiągnął 242 obserwacje, wszystkie z dowodami i powiązaniami grafu. Zakres 18.06–10.12.2026. Worker miał już produkcyjny wynik READY dla 102 tygodniowych pomiarów zapasów ropy EIA. Pierwsze 8 szeregów z rynku i walut było LIMITED. Pozostałe obliczenia są wykonywane przyrostowo. Bez aktywnego sygnału w tym oknie.

| Pomiar | Przed, 12:41:31 CET podczas izolowanej kopii | Po, 12:58:08 CET |
| --- | ---: | ---: |
| Pamięć cgroup | 372,1 MiB | 388,8 MiB |
| Pamięć anonimowa i cache plikowe | 231,7 + 136,0 MiB | 193,6 + 191,9 MiB |
| Dostępny RAM VPS | 420,0 MiB | 481,2 MiB |
| SQLite | 719695872 B | 721694720 B |
| Wolny dysk | 2859 MiB | 2857 MiB |
| Kolejki graf / DX | 273 / 0 | 3 / 0 |
| Obserwacje grafu | 113111 | 113456 |
| OOM / automatyczne restarty | 0 / 0 | 0 / 0 |

CPU po wdrożeniu wynosiło średnio 5,25% rdzenia w 15 s o 12:53:22–12:53:37 CET. Od ostatniego restartu do próbki 12:58:08 licznik wykazał około 12 s CPU. PSI full avg60 w próbce po wdrożeniu wyniosło 0,72%. Różne fazy zbierania danych, rozgrzewania cache i kopii uniemożliwiają przypisanie zmiany między tymi próbkami samej aktualizacji. Kolejna próbka o 13:00:43 wykazała 443,8 MiB cgroup i 442 zdarzenia high od restartu przy zerze max i OOM. Kolejka grafu miała 74 pozycje, DX 0. Resource Guard okresowo pauzował z powodu PSI pamięci, więc pierwsze przejście przez cały katalog trwa dłużej. Podobne pauzy odnotowano także przed przełączeniem. Kolejka wzrosła do 117 o 13:01:49 i zmalała do 15 do 13:03:05, zgodnie z pierwszeństwem bieżącego grafu. Ostatnia próbka miała 447,8 MiB pamięci cgroup, w tym 219,2 MiB anon i 224,2 MiB cache plikowego, 602 zdarzenia high, zero max/OOM i zero automatycznych restartów. Wolny dysk 2848 MiB, SQLite 722137088 B, WAL 10485432 B. Obliczone 9 z 19 szeregów, bez aktywnego sygnału. Pierwsze przejście katalogu i naturalny briefing pozostają do obserwacji. Porównać liczbę i długość pauz w równych oknach po wdrożeniu.

## Obserwacja po aktywacji

- Po 24 h sprawdzić cgroup, PSI, memory.events, kolejki, wiek statystyk, pierwsze naturalne briefingi, błędy źródeł i rozliczenia AI.
- Po 72 h porównać jakość oraz koszty na równych przedziałach, ocenić niezależność dowodów, rewizje, trafność sygnałów i import Treasury.
- Po 7 dniach ręcznie sprawdzić syntezę i Weekly, udział wydatków na odrzucenia, stabilność, wzrost bazy i brak pomijania obszarów. Osobno ocenić gotowość do v0.3.2. Rozdzielać pomiar dla każdej aktywnej flagi, a krótsze okno opisywać jako niepełne.

Do porównania okien użyj `node scripts/quality-window.mjs PLIK_SQLITE DATA_ISO`
na odizolowanej kopii. Dla analizy kontraktu punktem odniesienia jest chwila
aktywacji `GP_V031_EVIDENCE_AT`. Dla sygnałów i importu porównaj odrębne
momenty aktywacji z tabeli wdrożeniowej, `si_state` i `dx_jobs`.
