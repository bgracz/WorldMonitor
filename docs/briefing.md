# Briefing Intelligence & AI Reliability · v0.3.0

## Raport

W AI → Briefingi spis otwiera sekcję, [E…] prowadzi do źródła, a lista
dowodów pokazuje oryginalny fragment i czas. Wskaźniki mają datę pomiaru,
dostępność, poprzedni odczyt i lokalnie obliczoną różnicę. Punkty procentowe
dotyczą różnicy dwóch poziomów procentowych. Brak pary daje kreskę.
Raporty o 07:00, 21:00 i w niedzielę o 20:00 używają czasu Europe/Warsaw.

`briefing.mjs` odczytuje do 24 najnowszych grup z kategorii na dobę,
osobno do 18 z regionu, 80 krytycznych oraz grupy połączone w grafie.
Indeks (cat,last) ogranicza pracę. Tygodniowy dobór obejmuje siedem próbek
dobowych. Przetwarzanie oddaje sterowanie pętli Node między kategoriami.
Wynik doboru łączy metadane, skalę, charakter zmiany, świeżość, sygnały
rynkowe i polityczne, geografię, źródła oraz powtarzalność.
Sąsiedztwo w grafie wymaga wspólnego konkretnego podmiotu i cytowanych
materiałów. Ograniczone wsparcie pozostaje oznaczone. Poprzednie
interpretacje są kontekstem wyłącznie po dopasowaniu źródeł. Sygnalizacja
nowości odnosi się do wyboru poprzedniego raportu. Wskaźniki pochodzą z
kg_observations. Starsze wersje odczytów ograniczają czasy indeksowania i
dostępności. Para ma zgodne źródło, serię, częstotliwość, jednostkę i walutę.
Raport tygodniowy szuka dziennej podstawy odległej przynajmniej o tydzień.
Zachowane źródła mogą mieć różne języki. Długość wynika z pokrycia.

## Kontrakty, bezpieczeństwo i koszty

`contracts.mjs` definiuje pola, granice, przykład i instrukcje dla
event, batch, country, pair, analyst, test, morning, evening i weekly w wersji
v1. Katalog OpenRouter 11.12 potwierdził dla google-vertex/global parametry
structured_outputs, response_format, reasoning i max_tokens. Nie potwierdza
egzekwowania każdego słowa kluczowego. Wysyłamy ścisłe obiekty, wymagane
pola, tablice, typy, zakaz dodatkowych kluczy i enum odwołań. Liczebność
oraz długości są w instrukcji i walidatorze. Raport ma summary, developments,
watchlist i uncertainties. Dokument zachowuje zgodność z dawnym polem
interpretation. Do modelu trafia prefiks do 24 dowodów, dokument lokalny
zachowuje również źródła spoza kontekstu.

`validation.mjs` dopuszcza BOM, zewnętrzne odstępy, pojedynczy blok Markdown
i usunięcie powtórzonych refs. Struktura i bezpieczeństwo poprzedzają
publikację. Błędy dowodów, dat, jednostek i liczb dyskwalifikują punkt.
Usuwamy zależne hipotezy i wskazania do obserwacji. Konieczne pozostaje
poprawne ustalenie główne. Reguły tekstowe nie zapewniają pełnej oceny
semantycznej ani rozpoznania wszystkich zależności. Błędne rozliczenie,
naruszenie bezpieczeństwa i ucięcie blokują publikację AI.
Statusy full, normalized, partial i rejected są niezależne od dokumentu
lokalnego rules. AI Operations → AI Reliability pokazuje przedziały ruchome.
Wyniki sprzed rewizji mają tylko starsze klasy. Szczegóły diagnostyczne
wygasają po 14 dniach. Liczniki sekcji i rejestr kosztów pozostają.

Tylko zaplanowany briefing po błędzie formatu, ucięciu lub pustej odpowiedzi
może raz użyć dodatkowego miejsca poza niedzielą. Restart zachowuje payload
kolejki. UNIQUE(job), UNIQUE(retry_of) i jedna transakcja Budget Guard
zabezpieczają ponowienie. Druga próba wymaga znanego kosztu, bieżącej doby
UTC, wieku do godziny, backoffu i przejścia kontroli rezerw. Wykorzystuje
do 10 dowodów. Brak możliwości ponowienia pozostawia raport lokalny.
Manualny test nie ponawia wywołania. Parametry PREMIUM i Resource Expansion
pozostają bez zmian. Testy `npm test` korzystają z atrap.

## Audyt do wywołania 65, 11.12.2026 21:03 UTC

| Zakres | Pełne / częściowe / odrzucone | USD pełne / częściowe / odrzucone | Wejście / wyjście / w tym reasoning | Średnio |
|---|---|---|---|---|
| Całość i 72 h | 24 / 1 / 40 | 0,00946089 / 0,00042030 / 0,01415655 | 60506 / 51645 / 27482 | 5927 ms |
| 24 h | 9 / 0 / 23 | 0,00349092 / 0 / 0,00708381 | 26825 / 22668 / 11959 | 6313 ms |

Pierwsze wywołanie 10.12 07:33 UTC. Odrzucenia pochłonęły 58,89% i 66,99%
wydatków. Pełne wyniki w całej historii i w oknie dobowym wyniosły
odpowiednio 15/42 i 6/24 dla wydarzeń, 4/12 i 2/6 dla regionów, 3/7 i 1/2
dla briefingów, 1/3 i brak prób dla Analyst, 1/1 i brak prób dla testów.
Brak wywołań pair. Batch 12/15 grup, w ostatniej dobie 3/5. Kolejno
#21 2/2, #22 2/2, #29 2/3, #31 3/3, #36 0/2 i #50 3/3.

W całej historii i dobie odpowiednio liczby 29/16, schemat 7/5, daty 2/1,
cały batch 1/1 i język 1/0. Przy liczbach odnotowano 18 razy 2026,
w tym 17 dopasowanych tytułów CVE, raz 16, trzy niezgodne jednostki,
jeden kontekst i sześć bez precyzyjnej przyczyny. Nie zachowano oryginalnego
tekstu modelu. Dla 15 prób podano 1627–5180 B kontekstu, średnio 2384 B,
14 razy limit 2048 i raz 3072. Dla pozostałych 50 brak pomiaru. Finish stop
zapisano dla 25, dla 40 brak pola. Brak etykiety pakietu sprzed wdrożenia
uniemożliwia miarodajne porównanie trybu kompaktowego z pełnym.

Wywołanie #62 miało status HTTP 200, etap 2, 15 dowodów, 5180 B kontekstu,
7067 B żądania, 1818/1477 tokenów z 807 reasoning, limit 3072 i 0,00069534
USD. Rejestr wskazuje 13,931 s, dokument 14,042 s. Pole błędu schematu
pozostaje nieznane. Oryginał zawierał 4 grupy cyber i 3 ostrzeżenia na 10.

## Kontrola po wdrożeniu 11.12.2026

Oryginał #62 zachowano. Odtworzenie `replay:evening:2026-12-11:v030`
z granicą 20:00 UTC wykorzystało 14 tematów, 39 dowodów, 21 wskaźników
i jedno dopasowanie o ograniczonym wsparciu dotyczące ropy. W źródłach
figurowały m.in. materiały o cenach ropy, regulacji taryf energetycznych
i wymianie handlowej. Pięć serii portowych nie miało porównywalnej pary.
Pierwotnie raport zawierał 10 tematów, 15 dowodów, pięć notowań i cztery
ogólne powiązania. Odtworzenie trwało 144 ms bez OpenRouter. Zachowane
wersje danych ograniczają rekonstrukcję.

Dodatkowy raport `manual:brief:reliability-v030-20261211` dla późniejszego
okresu użył wolnego miejsca w puli. Test #66 na 22ec730 zakończył się
po 18,315 s w routerze, stop, pełny kontrakt evening-v1, bez normalizacji
i ponowienia. Z 39 dowodów wysłano 24, kontekst 10 429 B, limit 4096,
wejście 3618, wyjście 1773 z 867 reasoning. Koszt 0,00096390 USD,
łącznie 0,02500164 USD, bez otwartych rezerwacji. Poprawna struktura
czterech sekcji nie przesądza o trafności interpretacji.

Problem jakościowy w #66 stanowiły trzy selektywne ograniczenia FAA.
W c82e3a9 selektor pomija m.in. ograniczenia dla wybranych lotów,
wymóg uprzedniej zgody i cykliczne przerwy. Zwraca maksymalnie jeden
komunikat FAA oraz różnicuje trzy pierwsze tematy. Interfejs dodaje
zastrzeżenie również podczas odczytu dotychczasowych raportów.
Weryfikacja bez publikacji dla końca okresu #66 na produkcji dała
11/14/22 tematy rano, wieczorem i w raporcie tygodniowym, odpowiednio
121/106/1374 ms czasu całkowitego. Licznik API pozostał na 66. To pomiary
jednorazowe. Przed aktualizacją RAM usługi wynosił 252,8 MiB i SQLite
255,1 MiB. Po 58 s od startu 212,1 MiB i 256,2 MiB. CPU średnio 1,38%
rdzenia w poprzednim wielogodzinnym oknie i 5,0% podczas pierwszej minuty
z rozruchem. Porównanie trendów wymaga dłuższej obserwacji.

## Quality & Reliability · interpretacja wyników
Reguły intelligence/relevance.mjs oddzielają katalog pomiarów od wyboru do kolejki. Pula ostatnich 20 grup z każdej kategorii plus dwie pule wysokiego priorytetu jest deduplikowana po ID. Pilność, kontekst skutków i pominięcie kategorii w ostatnich sześciu godzinach uzupełniają ocenę nowości, wieku i kosztu. Nie gwarantuje to wykrycia każdej ważnej wiadomości. Wstrząsy dopasowuje się po odwołaniach lub rygorystycznych warunkach czasowo-przestrzennych, przy wielu kandydatach pozostają osobne. Nie zmieniamy dawnych grup.

Po walidacji struktury sprawdzane są podstawy wybranych sformułowań w przywołanych dowodach, w tym strefy, odczuwalność, skutki, typowość i przyczynowość. Oznaczenie analizy z kontekstem wymaga porównania, ograniczeń i obserwacji na przyszłość. Jest to etykieta redakcyjna, bez gwarancji poprawności. Dokumenty starsze mogą nie mieć oceny. Lokalne skróty nie zastępują dowodów. AI Operations sumuje koszt jednej generacji raz także dla pakietów mieszanych. Przeglądaj wyrywkowo również pominięcia i sumy nierozliczone. Obowiązuje jedna ścieżka PREMIUM i dotychczasowy budżet.

## Pipeline v0.3.1

`GP_BRIEFING_V031=1` wymaga statystyk, reasoningu i strukturalnego kontraktu. Morning pyta o zmiany od Evening, Evening o stan dnia, Weekly o zmiany i trendy tygodnia, porównanie dostępnych okresów i luki. Dotychczasowy raport oparty na regułach pozostaje punktem wyjścia. Pakiet używa najwyżej pięciu tematów i sześciu kwalifikowanych, aktualnych odczytów, preferując zapisane anomalie. W Weekly zmiana wymaga wcześniejszego pomiaru odległego o 7–14 dni. Brak takiej pary zostaje brakiem danych. Publikacja cytuje konkretne fakty F i pokazuje lokalne obliczenia oraz ograniczenia obok dawnej tabeli wskaźników.

Tryb lokalny jest wciąż jawnie deterministyczny. Brak wiarygodnego materiału nie wywołuje modelu. Odroczenie po cooldown, deduplikacja, okna Europe/Warsaw, wersje dokumentów i istniejące zasady ponowienia oraz pul pozostają w obecnej kolejce i Budget Guard. Trzy testy z atrapą sprawdzają fakty F, raport deterministyczny, brak dodatkowej próby w tym trybie i użycie właściwego miejsca chronionego.
