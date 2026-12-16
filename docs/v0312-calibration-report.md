# GlobalPulse v0.3.1.2 · raport kalibracji

## Odtwarzalność

Projektowanie użyło ziarna `design` i próby 32 replik na scenariusz. Kod prototypu oraz zestawu odbiorowego zamrożono w `f80622a`, po wcześniejszym zapisie protokołu `d96f1fa`. Polecenie `node scripts/calibrate-v0312.mjs holdout` wykonuje 256 nowych replik na przypadek i niezależną próbę strumieni. `node scripts/v0312-confirmation-stream.mjs` bada oddzielnie przypadek wcześniej wybranych hipotez. `node scripts/v0312-seasonal-stress.mjs` sprawdza dryf, przełączanie częstotliwości, skoki amplitudy i błąd pomiaru czynnika kontrolnego. Ciężkie testy są procesami lokalnymi Codex Cloud.

Porównanie numeryczne używa dziewięciu wartości rozkładu t z SciPy 1.17.0, w tym ogonów rzędu 10⁻¹²⁸. Testy osobno sprawdzają granice bloków alokacji, wybór opóźnienia i niecałkowitej częstości na treningu, niezależne odchylenie holdoutu, jawny wspólny czynnik, braki, rewizje i odstęp czasu. Przedział Wilsona dotyczy częstości zdarzenia w replikacjach. Zero zaobserwowanych błędów w replikacjach nadal ma dodatnią górną granicę niepewności.

## Poprzedni punkt odniesienia

Pierwszy prototyp oparty na znakach/e-LOND przy późnym indeksie wykrył silne efekty i opóźnienie w 256/256 prób, słaby efekt w 3/256. Wspólny cykl bez kontroli dał 256/256 pozornych akceptacji. Po odjęciu treningowej średniej tygodniowej regularny cykl 7-dniowy dał 0/256, a cykl 11-dniowy nadal 256/256. Ten test potwierdzał efekt po ręcznym ustaleniu prawidłowej metody i znaku. Nowy test obejmuje cały wybór na treningu, więc wyniki mocy nie są porównaniem tego samego eksperymentu.

## Próby poza symulacją

| Odbiór | Wynik |
| --- | --- |
| Node | 242/242 po usunięciu założenia o jednej partii czasowej w atrapach briefingów. Pierwszy bieg pod równoległą kalibracją miał 2 niepowodzenia istniejących testów briefingów z niepełną kolejką wejścia. Aplikacyjny limit 90 ms pozostał bez zmian. |
| Python | 2/2 |
| TypeScript i build | Przeszły. Ostrzeżenia istniejącego bundla o rozmiarze i dyrektywach biblioteki ikon. |
| Chromium | 1440 × 900 oraz 390 × 844 na syntetycznej bazie. Logowanie, 401 bez sesji, odrzucenie złego sortowania, wyszukiwanie katalogu, profil, szczegóły pary, widoki AI i grafu. Brak przewijania całej strony w poziomie. |
| Chromium na czas kalibracji | Mediana/maksimum odczytu katalogu w 8 żądaniach na widok 18,59/102,06 ms i 125,94/158,83 ms. To próby kompatybilności, bez estymacji reprezentatywnego p95 lub obciążenia Mikrusa. |
| SQLite offline | `quick_check` atrapy poprawny. 2 niekwalifikujące się profile, brak zapisu, 0 nowych bajtów SQLite. Próby PIT z kwalifikującą się parą wykonano na odtworzonym scenariuszu testowym w pamięci. |
| Rzeczywista baza | Brak kopii w Cloud. Odbiór całego zbioru i wpływu na kolejkę niezakończony. Punkt odniesienia 6055 tożsamości i 52 kwalifikacje starego planera jest pomiarem v0.3.1.1. |

## Zamrożony prototyp · niezależny odbiór

| Scenariusz | Akceptacje / 256 | 95% Wilson |
| --- | ---: | ---: |
| Niezależne białe szumy | 0 | 0,00%–1,48% |
| Niezależne AR(1) 0,55 | 0 | 0,00%–1,48% |
| Niezależne AR(1) 0,89 | 0 | 0,00%–1,48% |
| Niezależne błądzenia losowe | 0 | 0,00%–1,48% |
| Wspólny trend | 0 | 0,00%–1,48% |
| Trzy wspólne cykle | 0 | 0,00%–1,48% |
| Nieznany cykl niecałkowity | 0 | 0,00%–1,48% |
| Wspólny cykl ze zmienną amplitudą i fazą | 7 | 1,33%–5,54% |
| Jednorazowy skok fazy w walidacji | 0 | 0,00%–1,48% |
| Wspólny trend i dwa cykle | 0 | 0,00%–1,48% |
| Wspólny czynnik, kontrola dokładna | 0 | 0,00%–1,48% |
| Wspólny czynnik nieobserwowany | 252 | 96,05%–99,39% |
| Silny efekt dodatni, indeks 2049 | 254 | 97,20%–99,79% |
| Silny efekt ujemny, indeks 2049 | 250 | 94,98%–98,92% |
| Silny efekt z opóźnieniem, indeks 2049 | 253 | 96,61%–99,60% |
| Umiarkowany efekt, indeks 2049 | 251 | 95,51%–99,16% |
| Słaby efekt, indeks 2049 | 3 | 0,40%–3,39% |
| Zanik efektu w walidacji | 0 | 0,00%–1,48% |
| Zmiana znaku w walidacji | 0 | 0,00%–1,48% |
| Wspólna zmiana wariancji bez efektu | 0 | 0,00%–1,48% |
| Wspólne wartości odstające | 0 | 0,00%–1,48% |
| Brak w walidacji przy silnym efekcie | 0 | 0,00%–1,48% |
| Niespójna liczba okresów w walidacji | 0 | 0,00%–1,48% |
| Za krótki szereg dobowy | 0 | 0,00%–1,48% |
| Silny efekt w 104 tygodniach, indeks 2049 | 220 | 81,15%–89,67% |
| Silny efekt przy dwóch cyklach, indeks 2049 | 249 | 94,46%–98,67% |


Wszystkie 253 akceptacje opóźnionego scenariusza wybrały właściwe przesunięcie. Granica mocy 80% przy 420 odczytach i późnym indeksie została zaliczona dla obu znaków i opóźnienia w tym zakresie eksperymentu. To wynik dla określonych generatorów, w tym dla silnego efektu o |ρ| około 0,82. Dane tygodniowe mają osobny wynik 220/256 przy pełnych 104 tygodniach i regularnym kalendarzu. Niespójne lub nieznane kalendarze nie są zastępowane interpolacją.

Pełne strumienie obejmowały 64 repliki po 2056 zerowych kandydatów, mieszając krótkie niezależne, wspólne sezonowe i autoregresyjne procesy. FWER 0/64 (95% Wilson 0–5,66%). W 64 odpowiadających strumieniach mieszanych empiryczny FDR wyniósł 0%, a po indeksie 4096 przyjęto 499/512 silnych dodatnich efektów. Przebieg całego zestawu zużył 315,54 s CPU, 330,46 s czasu i 116,25 MiB szczytowego RSS w Cloud. Pomiar obejmuje również przypadki odrzucone w przesiewie.

Osobna próba wcześniej wybranych hipotez wygenerowała 131 072 walidacje, podała numeryczne p w 120 490 z nich i dała 1/64 strumienie z fałszywą akceptacją. Empiryczny FWER 1,56%, 95% Wilson 0,28–8,33%, więc ta węższa próba nie rozstrzyga górnego progu 7,5%. Silny efekt o |ρ| około 0,9 po 2048 wcześniejszych próbach przeszedł w 61/64 replikacji (95,31%, 95% Wilson 87,10–98,39%). Koszt zestawu 125,70 s CPU, 129,46 s czasu, 77,32 MiB RSS.

Dodatkowy stres sezonowy dał 0/256 dla ciągłego dryfu częstotliwości, 28/256 dla skokowego przełączania częstotliwości i 2/256 przy skokach amplitudy. Przy błędnie zmierzonym czynniku kontrolnym rzeczywista współzmienność po tej niepełnej kontroli pozostała w 253/256 przypadków. Te wyniki odrzucono jako podstawę szerszej publikacji. Późniejsze obliczenia nie unieważniają faktu, że pierwszy model narusza założenia dla takich procesów.


## Drugi odbiór · lokalna diagnostyka bez korekty własnych testów

Nowe ziarno i zmienne długości reżimów. Struktura o zmiennych fazie i amplitudzie 0/256, skokowy cykl 0/256, skoki amplitudy 0/256 (górne 95% Wilsona po 1,48%). Model warunkowy po niedokładnej kontroli wspólnego czynnika wciąż zaakceptował 128/256 przypadków. Moc przy późnym indeksie spadła do 157/256 dla silnych dodatnich efektów, 134/256 dla ujemnych i 135/256 dla opóźnionych. Wszystkie 135 przyjętych opóźnień były poprawne. Dolne granice mocy 55,24%, 46,24% i 46,62%. Założone 80% nie zostało zaliczone. W tygodniowym generatorze wypadło 217/256 (95% Wilson 79,85–88,65%). Umiarkowany efekt 135/256, słaby 2/256. Przebieg 98,70 s CPU, 97,92 s czasu, 84,26 MiB RSS, dodatkowy test stresowy 25,34 s CPU, 24,20 s czasu, 80,93 MiB RSS.

Spadek mocy uzasadnia osobną korektę wielokrotnych diagnostyk lokalnych. Trzeci wariant stosuje test koncentracji harmonicznej z kontrolą budżetu veto. Własne błędy testu diagnostycznego i właściwego testu zależności pozostają odrębnymi problemami.


## Trzeci odbiór · skorygowane veto widmowe

Zamrożenie `b817a11`. Ziarna `holdout-3` i `third` są odrębne od poprzedniego wariantu. W tabeli podano liczbę akceptacji na 256 replik i 95% Wilsona. Zachowanych opóźnień nie oceniano na próbie użytej do ich wyboru.

| Scenariusz | Akceptacje / 256 | 95% Wilson |
| --- | ---: | ---: |
| Silny efekt dodatni, 420 dni | 240 | 90,09–96,12% |
| Silny efekt ujemny, 420 dni | 232 | 86,43–93,62% |
| Silny efekt opóźniony, 420 dni | 240 | 90,09–96,12% |
| Silny efekt z dwiema sezonowościami, 420 dni | 227 | 84,20–92,00% |
| Efekt umiarkowany | 233 | 86,88–93,94% |
| Efekt słaby | 3 | 0,40–3,39% |
| Silny efekt, 104 tygodnie | 196 | 71,00–81,34% |
| Nieznany cykl o stałej niecałkowitej częstotliwości | 0 | 0–1,48% |
| Nieznane cykle o zmiennej fazie i amplitudzie | 3 | 0,40–3,39% |
| Ciągły dryf i skokowe zmiany częstotliwości, osobno | 0 w każdym | 0–1,48% |
| Skoki amplitudy w teście stresowym | 2 | 0,21–2,80% |
| Dobrze zmierzony wspólny czynnik | 0 | 0–1,48% |
| Wspólny czynnik nieobserwowany | 232 | 86,43–93,62% |
| Wspólny czynnik z niedokładną kontrolą | 244 | 91,99–97,30% |
| Białe szumy, niezależne AR, błądzenia, wspólny trend i zanik efektu, osobno | 0 w każdym | 0–1,48% |

Każdy z 240 zaakceptowanych opóźnionych przypadków miał poprawne przesunięcie. Cel 80% przy późnym indeksie został zaliczony dla zadeklarowanego dziennego zakresu silnych efektów. Zakres tygodniowy go nie zaliczył. Metoda nadal nieidentyfikowalna względem wspólnego nieznanego czynnika daje dopuszczalny sygnał współzmienności, niewystarczający do stwierdzenia związku swoistego. Stwierdzone 3/256 i 2/256 pozorne akceptacje przy trudnych wariantach sezonowych wyznaczają uwarunkowania wymagające sprawdzenia na danych rzeczywistych, nawet przy wyniku poniżej nominalnych 5%.

Właściwy test i alokacja alfa pozostają niezmienione. Na tej samej próbie nowe veto może tylko usunąć akceptację, więc empiryczny 0/64 pełnych strumieni wcześniejszej wersji jest również górnym ograniczeniem wyniku skorygowanego algorytmu na **tamtych** strumieniach. To nie jest pomiar nowych pełnych strumieni. Trzeci zestaw zużył 81,24 s CPU, 78,49 s czasu i 117,82 MiB RSS, a test stresowy 25,88 s CPU, 24,56 s czasu i 82,61 MiB RSS. W osobnym pomiarze 100 par dziennych z dwoma cyklami i 100 par tygodniowych całe obliczenie miało dzienne p50/p95 22,60/68,10 ms i tygodniowe 1,17/2,01 ms przy równoległej kalibracji w Cloud. Proces łącznie 3,96 s CPU i 66,27 MiB RSS. Pomiar nie obejmuje workera z produkcyjnym SQLite ani cgroups Mikrusa.

### Werdykt

Usunięto dyskretną barierę progu i zaliczono dokładnie określony dzienny scenariusz syntetyczny. Założenia realnego błędu i procesu, retrospektywne daty dostępności, kwalifikacja tygodniowa, niepełne wspólne czynniki oraz bezpieczny przyszły rejestr pozostają bramkami wersji użytkowej. Wyniki częstotliwości miesięcznych i kwartalnych nie będą wymuszane skracaniem prób. Dopuszczalny kolejny krok to odbiór izolowanej kopii i budowa przyszłego planera, po czym dopiero eksperyment obserwacyjny. Brak podstaw do publikacji w grafie i podawania nowych wyników modelowi.


## Finalny odbiór 16.12.2026

Niezależna próba po integracji zachowała 238, 229 i 231 silnych efektów na 256 replik dziennych do indeksu 1 000 001. Umiarkowany efekt uzyskał 225, 225, 225, 224 i 215, a słaby 8, 4, 1, 0 i 0 na zadeklarowanych indeksach 2049, 4097, 10001, 100001 i 1000001. Dwie sezonowości przy silnym efekcie 226/256. Wariant krótkiego dnia 220, 220, 220, 214, 201. Wariant tygodniowy 188, 182, 179, 160, 133. Właściwe opóźnienie odzyskano we wszystkich przyjętych scenariuszach opóźnienia. Zmiana lag, znaku, wariancji, utrata efektu, luki, grube ogony pod nullem, wspólny trend i cykle w zadanych generatorach dały 0/256. Silne efekty z grubymi ogonami 102/256. Przy zewnętrznym czynniku nieobserwowanym lub błędnie zmierzonym współzmienność po dostępnych kontrolach wystąpiła w 224 i 233/256.

W 192 strumieniach zadeklarowano po 2056 pozycji, a wspólne treningi wskazały 56 kandydatów. Przy wszystkich hipotezach zerowych wykonano 10 752 potwierdzenia, 0/192 strumieni miało fałszywą akceptację, 95% Wilson 0–1,96%. Strumienie mieszane 0 fałszywych akceptacji i 6903 prawdziwe, w tym 1356/1536 po indeksie 2048. Pierwszą próbę ukończono w 134,65 s i 177,30 MiB RSS, zestaw pozostałych scenariuszy w 49,69 s i 116,08 MiB RSS w Cloud. Pomiar warunkuje błędy względem zamrożonych treningów. Nie uogólnia gwarancji t na niestacjonarne procesy albo niegaussowskie, zależne błędy. Wyniki w rzeczywistych danych i decyzje wdrożeniowe zawiera [raport końcowy](v0312-final-acceptance-report.md).

## Final Blocker Resolution

Nowe, z góry ustalone ziarna oraz rzeczywista ścieżka katalogu, kwalifikacji,
rejestru, zmiany profilu i powtórnego badania. Odtworzenie przez
`node scripts/v0312-planner-calibration.mjs 4`,
`node scripts/v0312-event-calibration.mjs` i
`node scripts/v0312-completion-calibration.mjs robust-screen`.
Pierwsze dwa polecenia generują wyniki odbioru, trzecie wyniki przesiewowe.
Wyniki i przedziały są w [raporcie](v0312-final-completion-report.md).
Liczby w zestawieniu wcześniejszych eksperymentów nie wchodzą do nowych
mianowników. Nie dokonano ponownego strojenia po wynikach odbioru.
