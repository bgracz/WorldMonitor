# v0.3.0 · Data Expansion

## Aktywacja

W WebSSH jako root uruchom `bash /opt/globalpulse/data-credentials.sh`.
Puste pole zachowuje stan, wpisanie wartości tworzy lub zastępuje odpowiedni
plik root 0600 i osobny drop-in 95-GP_*.conf. Skrypt nie dotyka OpenRouter.
Po wprowadzeniu przynajmniej jednej wartości przeładuje systemd i uruchomi
ponownie wyłącznie globalpulse.service. Po restarcie sprawdź Centrum źródeł
→ Szeregi i sankcje. Skonfigurowanie klucza nie potwierdza jeszcze odpowiedzi.

- [EIA](https://www.eia.gov/opendata/register.php) – zarejestruj bezpłatny klucz Open Data, pole GP_EIA_API_KEY. Bieżące WPSR działa bez niego.
- [GIE](https://agsi.gie.eu/) – zarejestruj konto i uzyskaj klucz w ustawieniach API. Sprawdź uprawnienia AGSI+ i ALSI oraz [warunki](https://iip.gie.eu/data-usage). Pole GP_GIE_API_KEY.
- [ENTSO-E](https://transparency.entsoe.eu/) – zarejestruj konto, wystąp o dostęp do REST API, po zatwierdzeniu wygeneruj security token w profilu. Pole GP_ENTSOE_API_TOKEN.
- [UN Comtrade](https://comtradedeveloper.un.org/) – wybierz bezpłatną subskrypcję, skopiuj jej primary key do GP_COMTRADE_API_KEY.

Użyj wyłącznie uprawnień bez płatnych przekroczeń. Jeśli wymagany jest
płatny plan, pomiń pole. W razie problemu wstrzymaj dostawcę w GUI.
Przed włączeniem dużego importu po aktywacji nowego dostawcy wstrzymaj
historię w GUI i porównaj jednostki, dostępność okresów oraz zajętość
pierwszych partii z [katalogiem](data-sources.md).

## Przepływ i jakość

Scheduler źródeł przekazuje do dwóch bieżących pobrań lub jedno historyczne
do istniejącej puli. Proces używa JSON, ograniczonego XML lub CSV.
Listy pochodzą ze stałych adresów, a przekierowania OFAC i EIA podlegają
liście dozwolonych hostów i ścieżek. Python 3 ze standardową biblioteką
czyta duże listy ze stdin bez dostępu do poświadczeń środowiska. Nie zapisuje
plików odpowiedzi. Najpierw porównywane są kompletność i unikatowość
identyfikatorów. Usunięcia wymagają dwóch poprawnych odczytów, ubytki
ponad 2% albo ponad 500 zmian w jednej partii wymagają weryfikacji.
Śledzimy organizacje. Historia zmian powstaje od pierwszego porównania.
Lista wyjściowa nie generuje zdarzeń. Daty wykrycia i daty aktów są odrębne.

dx_jobs zapisuje kolejny termin, kursor, blokady, błędy i znaczniki HTTP.
dx_usage zlicza zapytania. Po walidacji transakcja aktualizuje dx_series,
dx_pending oraz kg_inbox i kursor. Ten sam worker zapisuje encje, obserwacje
oraz dowody i usuwa pozycję z kolejki atomowo. Ponowny rozruch uzupełnia
brakujące odsyłacze oczekujących pozycji. Identyczny stan serii i okresu
nie powoduje kolejnego wpisu. Zmienione wartości lub flagi tworzą rewizję.
Czas dostępności jest konserwatywnie czasem pobrania. Okresy UTC są
lewostronnie domknięte. Brak wartości nie jest zerem. Liczba luk dotyczy
wnętrza zakresu między skrajnymi odczytami według nominalnego kroku,
bez oszacowania nieopublikowanych jeszcze końcowych odczytów.
Zmiana w GUI dotyczy sąsiednich okresów, procenty porównuje się w pp.

PortWatch uzupełnia historię wstecz co 10 dni danych, ERA5 co 30,
GIE co 15, Comtrade co 120 i ENTSO-E co 3. Pozostałe krótkie szeregi
wykorzystują jeden plik lub zapytanie. Nie ma sztucznej codziennej
replikacji. Zakończenie skanu nie oznacza kompletności. Priorytet mają
bieżące pobrania. Wstrzymanie następuje m.in. przy ponad 600 oczekujących
pomiarach, a historii również przy 1600 MiB danych, poniżej 1500 MiB
wolnego dysku, spowolnieniu lub 115 tys. nowych obserwacji dx.
Ten ostatni próg jest wspólny dla wszystkich dostawców i może skrócić
dostępną historię po aktywacji kolejnych. Limity fizyczne oraz retencja
pomiarów 730 dni pozostają nadrzędne.

Sesja chroni GET /api/data (cache 90 s, przeliczenie w workerze),
GET /api/data/history?id=dx:… (do 730 punktów) oraz POST /api/data/control
(source, field paused lub hold, value typu logicznego). GUI odczytuje
podsumowanie raz na minutę w widocznej karcie. Strategia doboru kontekstu
jest w server/data/context.mjs. Briefingi i Analyst korzystają z odczytów
dostępnych przed odcięciem, z zachowaniem limitów PREMIUM. Feed pokazuje
wyniki istniejących raportów. Import nie zleca zadań modelowi.

## Wdrożenie i rollback

npm test, npm run build, spójna kopia SQLite i konfiguracji, quick_check,
foreign_key_check, nowe wydanie z Git i skompilowanym dist. Zależności i
zasoby wspólne pozostają identyczne. Dodatkowy skrypt administracyjny
deploy/data-credentials.sh umieść poza katalogiem wydań w /opt/globalpulse
z prawami root 0700. Przełącz current i GP_RELEASE, uruchom usługę, sprawdź
HTTPS, autoryzację, metryki, kursory i źródła. Nie zmieniaj tagu v0.3.0.

Rutynowe cofnięcie tej rewizji na Mikrusie jako root zachowuje aktualną bazę.
Sprawdź, czy ustawienia po wdrożeniu nie były zmieniane.

```bash
set -eu
cd /opt/globalpulse
previous=$(cat pre-data-v030/release)
test -f "$previous/server/index.mjs"
ln -s "$previous" current.rollback
systemctl stop globalpulse.service
mv -Tf current.rollback current
cp -a pre-data-v030/settings /etc/globalpulse/settings
systemctl start globalpulse.service
systemctl is-active globalpulse.service
```

Kopia pre-data-v030/before.sqlite służy wyłącznie do awaryjnego odzyskiwania
uszkodzonej bazy. Cofnięcie pliku bazy usunęłoby nowe zapisy, w tym koszty.

## Pojemność i walidacja

Na odrębnej SQLite na Mikrusie rzeczywiste próbki Eurostat, NY Fed,
Open-Meteo oraz PortWatch zajmowały około 6,7–7,4 kB/odczyt ze starym
modelem grafu i 3,1–3,8 kB z kompaktnym zapisem (przyrost liczby stron
po checkpoint, z indeksami, przed dodatkowymi kosztami kolejki i WAL).
Przykładowe pomiary to 3192 B HICP, 3562 B GSCPI, 3803 B ERA5, 3655 B
porty i 3267 B cieśniny. Bieżące EIA i listy zmierzono przy imporcie
produkcyjnym łącznie z pozostałymi źródłami. Brak niezależnych próbek
z kont wymagających klucza. Łączny budżet pierwszej fali przy 42
szeregach PortWatch, 48 ERA5, 10 tygodniowych WPSR, miesięcznych
i kwartalnych Eurostat i GSCPI to około 68,5 tys. odczytów w 730 dni.
Przy założeniu 4–5 kB na odczyt wraz z narzutem indeksów i rozdrobnieniem
to około 261–327 MiB plus listy, zmiany, rewizje, WAL i chwilowa kolejka.
Nie obejmuje przyrostu wcześniejszych modułów. Dodatkowe klucze mogą
wypełnić wspólny próg historii przed pobraniem dwóch lat. Nie zakładaj
pełnego pokrycia. Przed zwiększeniem zakresu zmierz ponownie koszt stron.

Testy kontraktów w server/data.test.mjs używają kontrolowanych danych.
Uruchom npm test oraz npm run build. Weryfikuj źródła oddzielnie przez
porównanie okresu, wartości i jednostek z dostawcą. Kontroluj w SQLite
dx_jobs.error, dx_pending, kg_inbox, kg_observations.current i obecność
kg_evidence. Nie wywołuj płatnego testu modelu przy kontroli źródeł.
