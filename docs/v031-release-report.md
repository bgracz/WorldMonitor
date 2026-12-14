# GlobalPulse v0.3.1 · raport wydania

## Status odbioru

WIP. Na Mikrusie działa bazowe wydanie `94878f40b57546590c614f38d7ccafd88a3875cc`. Kandydat pakietu `9414fd2c1c0174fdd1c64bb77637c884f50408d5` jest ostemplowany i złożony w osobnym katalogu. Zmiany na gałęzi `feature/statistical-analytical-intelligence-v031`. Produkcja stanowi dotychczasowe źródło danych i ledger. Żadna funkcja v0.3.1 nie jest aktywna na produkcji.

| Etap | Zaimplementowano | Zweryfikowano |
| --- | --- | --- |
| A | Kontrakty, kwalifikacja, flagi, migracja addytywna | 17 rzeczywistych szeregów, PIT, duplikaty, wersje i jednostki |
| B | Baseline, trend, EWMA, Z, MAD, momentum, sezonowość dobowa, rejestr | Arytmetyka referencyjna, rewizje, restart, braki i zera. Wydajność na kopii w toku |
| C | Ograniczony odczyt dowodów, statystyki, podmioty, rozbieżności | Zgodność zakresu, dat i pochodzenia na SQLite z atrapami |
| D | Strukturalne fakty F i bezpieczne renderowanie operacji | Rekonstrukcje 11 odrzuceń i 4 mylących wyników, izolacja batch, rozliczenie atrap |
| E | Pakiety Morning, Evening, Weekly, starsze dane odniesienia | Pełny tor z atrapą, terminy Europe/Warsaw, pule i tryb bez płatnej próby |
| F | US Treasury Fiscal Data, dwa szeregi USD, dowody i link do dostawcy | 59 okresów potwierdzonych na oficjalnym API, test ścieżki do grafu i Analyst. Produkcyjny import wymaga aktywacji |
| G | Widoki statystyki i pakietów, jakość, paleta, cele zasobów | Chromium 1440 × 900 i emulowane 390 × 844, 401, historia, pakiet, AI Operations, brak przepełnienia |
| H | Paczka, narzędzie akceptacji, checkpointy i plan rollout | Regresje 215/215, 2/2 Python, TypeScript i build. Spójna kopia i jej odtworzenie w toku |

Próba A dała 5 szeregów READY, 11 LIMITED i 1 INSUFFICIENT_HISTORY (GIE AGSI). Dwa kolejne szeregi Treasury czekają na import. Porównania miesięczne pozostały opisowe, a dni robocze nie mają uznawanych automatycznie kalendarzy świąt u wszystkich wydawców. Prognoz i silnika przyczynowego ta wersja nie publikuje. Usterki GPT z poprzedniego pomiaru stały się przypadkami negatywnymi walidatora. Korzyści kosztowe i jakość prawdziwych analiz wymagają oceny po uruchomieniu. Nie zamawiano płatnych testów.

BLS pozostaje kandydatem z niezakończoną kontrolą warunków. ENTSO-E pozostaje wyłączony do kwalifikacji dostępu. Punkt odniesienia źródeł i limity Treasury znajdują się w [katalogu](data-sources.md).

## Kopia, zasoby i rollback

Kopia `/opt/globalpulse/pre-v031-acceptance` rozpoczęta 14.12.2026 o 12:32:30 CET. Jednostka `gp-pre-v031-acceptance.service` używa PrivateNetwork i CPU 25% przy limicie 220 MiB RAM. Skrypt testuje spójność, integrity/FK, odtworzenie, start odizolowanego backendu oraz normalne i zwiększone odczyty na odtworzeniu. Usuwa wyłącznie swój katalog odtworzeniowy i zastępcze poświadczenie. Warunki przełączenia to CANDIDATE PASS, RESTORE PASS, zgodny SHA-256, wolna przestrzeń, brak OOM i zdrowy stan aplikacji. Kandydat testu odtworzenia `f9160fb` ma wspólny silnik z paczką `9414fd2`, która dodaje wąską, odrębnie sprawdzoną kompatybilność rollbacku Treasury.

Bieżące 3548 MiB wolnych przed kopią i wymagane 2910 MiB dopuszczają kopię. Model z zachowaniem obecnych kopii i rezerwą 1536 MiB przy 3072 MiB operacyjnych potrzebuje 10066 MiB wolnych przed wzrostem. Brakuje około 6517 MiB. Pozostaje 2048 MiB efektywnie, 1792 MiB SQLite i 3072 MiB celu. 448/512 MiB RAM aplikacji i jeden worker BALANCED. Kwota 70% pozostaje do weryfikacji. Nie wyłączono innych usług i nie usuwano poprzednich kopii.

Przed formalnym przełączeniem sprawdzić wynik kandydata i odtworzenia w `result`, zgodność z bieżącą produkcją oraz `sha256sum -c backup.sha256`. Przygotowany `rollout.sh` w prywatnym katalogu kopii uruchamia kolejne restarty GUI, statystyk, reasoningu, dowodów, briefingów i Treasury. Każdy etap sprawdza cgroup, HTTPS/sesję, 401 i aktywność usług. Po statystykach wymaga pierwszego rzeczywistego wyniku. Niepowodzenie Treasury wstrzymuje źródło. Niepowodzenie bramki głównej cofa aplikację. Zawsze zachowuje bieżącą bazę. Cofnięcie na v0.3.0 wyprowadza tylko nowe rekordy rejestru dostawców do `dx_rollout_archive`, przy zatrzymanej usłudze. Odczyty, dowody, kolejki i ledger nie są czyszczone. Nowa wersja przywraca rejestr i jego kursory. W razie uszkodzenia SQLite użyć kopii jako procedury awaryjnej po uzgodnieniu nowych zapisów.

## Obserwacja po aktywacji

- Po 24 h sprawdzić cgroup, PSI, memory.events, kolejki, wiek statystyk, pierwsze naturalne briefingi, błędy źródeł i rozliczenia AI.
- Po 72 h porównać jakość oraz koszty na równych przedziałach, ocenić niezależność dowodów, rewizje, trafność sygnałów i import Treasury.
- Po 7 dniach ręcznie sprawdzić syntezę i Weekly, udział wydatków na odrzucenia, stabilność, wzrost bazy i brak pomijania obszarów. Osobno ocenić gotowość do v0.3.2. Rozdzielać pomiar dla każdej aktywnej flagi, a krótsze okno opisywać jako niepełne.
