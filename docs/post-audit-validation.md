# GlobalPulse v0.3.0 · weryfikacja po audycie

14.12.2026, Europe/Warsaw. Punktem odniesienia był aktywny na Mikrusie commit `552b9ef263b6213ef834dd2caa2e8b91d0e412e6`. Gałąź robocza `feature/post-audit-validation-v030`. Odczyty diagnostyczne wykonano bez dopisywania zdarzeń do produkcji i bez zamawiania generacji OpenRouter.

## Wyniki produkcyjne przed optymalizacją

Porównanie wykorzystuje dwa przedziały po 20 h 43 min 27 s. Granica to 13.12 o 13:49:49 CET, początek uruchomienia poprawek Quality & Reliability. Odczyt końcowy 14.12 o 10:33:16 CET. Nie jest to pełna doba. Porównanie zawiera różne pory dnia i wolumeny źródeł. Przedziały liczone według czasu publikacji wydarzenia, ostatniego zdarzenia w grupie i czasu zapisu wywołania. Stan grup został odczytany po obu przedziałach, zatem może uwzględniać późniejszą deduplikację.

| Wskaźnik | Przed Q&R | Po Q&R |
|---|---:|---:|
| Wydarzenia / grupy | 5 197 / 5 156 | 5 946 / 5 884 |
| Sejsmologia, wydarzenia / grupy | 235 (4,52%) / 234 (4,54%) | 210 (3,53%) / 197 (3,35%) |
| Wywołania · pełne / częściowe / odrzucone | 27 · 7 / 11 / 9 | 28 · 7 / 10 / 11 |
| Wywołania sejsmologii | 19 | 2 |
| Opublikowane dokumenty zdarzeniowe GPT · sejsmologia / wszystkie | 31 / 34 | 0 / 15 |
| Koszt ogółem / odrzuceń (USD) | 0,01702818 / 0,00596817 | 0,01528209 / 0,00660375 |
| Udział odrzuceń w koszcie | 35,05% | 43,21% |
| Udział sejsmologii w koszcie | 61,81% | 5,25% |
| Tokeny wejścia / wyjścia / reasoning | 32 710 / 39 123 / 20 609 | 31 821 / 34 495 / 18 149 |
| Utworzone alerty | 27 cyber | 1 pogodowy |

Pierwotna kontrola z AUDIT.md miała inne okno i wykazała 37/41 analiz sejsmicznych, 62,01% udziału w koszcie oraz 45,65% kosztu odrzuceń. W równym oknie udział odrzuceń wzrósł. Koszt liczy się raz z rejestru wywołania, również przy batchu. Reasoning mieści się w tokenach wyjściowych.

W oknie po Q&R wystąpiło 20 wywołań zdarzeniowych, pięć regionalnych, trzy briefingowe wraz z jednym dodatkowym tygodniowym. Wywołania zdarzeń rozłożyły się na geopolitykę (5), lotnictwo (5), gospodarkę (4), sejsmologię (2), konflikt, Europę, ostrzeżenia i advisory (po 1). Powstało 5 dokumentów lotniczych, 4 gospodarcze, 4 geopolityczne, 1 europejski i 1 konfliktowy. Brak dokumentów zdarzeniowych o energii, handlu, infrastrukturze i technologii. Dane tych domen występowały w materiałach briefingowych. FAA nadal może zajmować znaczącą część puli. Po południu i w nocy opublikowano m.in. komunikaty o zatrzymaniu ruchu w Austin, Miami, Dallas i Fort Lauderdale. Brak dowodu, że te konkretne pozycje wyparły ważniejsze wydarzenie. Zliczone odrzucenia to 4 błędy dat, 2 błędy liczb/jednostek, 2 odrzucenia batch, 2 ucięcia i 1 błąd schematu. Zrzut telemetrii z 14.12 o 10:33 zliczał 426 decyzji skanowania i 144 pominięcia z powodu braku istotnej zmiany w niepełnej dobie UTC, a 13.12 odpowiednio 1656 przeglądów i 384 pominięcia bez zmiany przez całą dobę UTC i obie rewizje. Ponowne rozpatrzenie tej samej grupy może powiększyć licznik. Z tego zapisu nie można odtworzyć pełnego historycznego rankingu wszystkich kandydatów.

Późniejszy odczyt tych samych okien dał 34 zaakceptowane i 26 odrzuconych wyników grup zdarzeniowych przed wdrożeniem oraz 15 i 11 po wdrożeniu. Najwięcej zdarzeń w oknie po Q&R dostarczyły Hugging Face (1621), NWS (567), USGS (180), arXiv ML (172), Times of India (171), Indian Express (163) i NVD (151, w tym 7 oznaczonych wysoko przez źródło). Tylko jedna grupa ostrzeżenia miała poziom 4 w późniejszym odczycie. Limity rozkładały próby na godziny od 14:00 do 10:00 CET, z najwyżej trzema w przedziale 21:00–21:59 podczas tygodniowego raportu. Pomiar liczby prób w godzinie nie zastępuje walidacji limitu przesuwnego 3/min.

### Jakość dokumentów i briefingów

Przejrzano tytuły i opublikowane ustalenia 19 dokumentów GPT z przedziału, wraz z przypisanymi dowodami w zapisanym kontekście. 15 dotyczyło zdarzeń, 3 regionów, 1 raportu porannego. Wszystkie mają zapisaną etykietę „streszczenie źródeł”. Przegląd ręczny odróżnia użyteczne obserwacje o lokalnych zakłóceniach FAA (5) od przekrojowej analizy. Przykłady streszczeń to komunikat o poparciu kandydatury Mélenchona w Politico, sondaż RMF i odczyt indyjskiej inflacji hurtowej. Przy materiale The Conversation przypisanie „ponad 70%” do wydatków gospodarstw w Nigerii ma oparcie w cytacie. Wnioski o zachowaniu wyborców są hipotezami opartymi na pojedynczym materiale. Regionalne podsumowania USA obejmują rzeczywiste zatrzymania ruchu i ostrzeżenia NWS, ale przeważa wyliczenie. Regionalny dokument o Europie opiera się m.in. na komunikacie FCDO o Serbii bez niezależnej relacji. W analizach nie potwierdzono poprawy do kategorii pełnowartościowej syntezy. Ręczna kwalifikacja dotyczyła opublikowanych pól i przytoczonego materiału. Brak niezależnej weryfikacji publikacji u wszystkich wydawców.

- **Weekly 13.12** · raport lokalny, 22 tematy. Rozdziela domeny i pomiary. Wywołanie nr 126 zatrzymało się na 4096 tokenach wyjścia. Dodatkowe wywołanie nr 130 odpadło na `schema.array_too_short`. Razem 0,00266184 USD. Zapisano osobno oryginał i próbę rewizji. Raport nie zawiera zaakceptowanej syntezy tygodnia.
- **Evening 13.12** · raport lokalny, 14 tematów. Obejmuje m.in. oczekiwania wobec CPI i decyzji banków centralnych, materiał o Sumach oraz sygnał BGP IODA. Przyczyną przejścia na reguły była `przerwa-dostawcy`. Zaplanowane zadanie nie odraczało się podczas tej konkretnej blokady, choć istniało aktywne okno. Poprawka odracza do końca przerwy dostawcy w dotychczasowym oknie i przez tę samą kolejkę. Regresja sprawdza brak przedwczesnego raportu, restart, ponowienie kontraktu i jedno powiązanie publikacji.
- **Morning 14.12** · częściowy GPT, 11 tematów, 0,00176067 USD. Źródło wspiera ryzyko cyfrowych komponentów w dużych projektach fotowoltaicznych i magazynach. Uogólnienie na całą energetykę wykracza poza ten dowód. Zestawienie z benchmarkiem SwingState nie uzasadnia wspólnego wniosku. Zmiana własności aktywów BP sama nie wykazuje zmniejszenia podaży. To realne ograniczenia nadal istotne w Quality Gate. Sama obecność poprawnych odwołań nie rozstrzyga zakresu znaczeniowego.

Wykryte braki jakości mają różne przyczyny. Format i ucięcie są zdiagnozowane, błędy dat i wartości mają niezależne kody. Zwięzłe lub jednorodne dowody ograniczają syntezę, a przypisanie prawidłowych refs nie wystarcza do wykluczenia uogólnienia. Nie zmieniano progów kontraktu, promptu, budżetu, liczby chronionych prób ani dostawcy.

### Centrum alertów

Archiwum zawierało 177 rekordów, w tym 160 historycznych NVD. Nowy poziom 4 to `Tornado Warning` NWS z czasem wygaśnięcia w komunikacie. Zmniejszył się napływ kontekstu CVE/CVSS. Kandydatów bez aktualnego dowodu/KEV blokuje selekcja. Powtórzenie kwalifikacji o 10:33 na 443 grupach z dostępnego stanu odrzuciło 442 poniżej progu i jedną po wygaśnięciu. Nie znaleziono w tej chwili kwalifikowanego pominięcia. To odtworzenie nie rekonstruuje całego dnia. Paginację z remisem czasu, ścieżkę pilną bez AI, archiwizację i odczyt sprawdzono regresyjnie. Ocena niezależna od lokalnej ekspozycji nadal nie jest możliwa. Wyciszenie nie zmienia zapisów historycznych. Pełnej czułości na prawdziwe alarmy nie potwierdzono przy jednym alercie i bez niezależnego katalogu zdarzeń referencyjnych.

### Graf i czas

Stan z 10:33 to 150 656 encji, 191 511 relacji, 112 609 obserwacji, 113 167 dowodów, 2 oczekujące rekordy i pusta kolejka DX. Zero relacji bez jakiegokolwiek przypiętego dowodu w sprawdzonej migawce. Łańcuchu A → B → A z dwoma osiągalnymi poprzednikami i tą samą serią oraz okresem nie znaleziono w aktywnym grafie. Zachowanie potwierdza test izolowany, nie naturalna produkcyjna próbka. Poprzedni test uzgodnienia z 13.12 przywrócił sześć pominiętych notowań z 12.09 z jedną wersją i dowodem na serię. Odczyty PIT filtrują okres, dostępność i indeksowanie, co regresja sprawdza na wersjach w kolejności dostępu innej niż kolejność okresów. Dawnych dat publikacji i danych usuniętych przez retencję nie można odtworzyć. Rozrost grafu obejmuje węzły pomiarów i relacje techniczne. Dane nie pozwalają utożsamić tego wzrostu z nowymi ustaleniami analitycznymi.

### Stan źródeł

[Migawka 217 rejestrowanych źródeł schedulera](post-audit-source-status.csv) zawiera daty ostatniego sukcesu i próby, licznik wyniku, błąd oraz przewidywany termin sprawdzenia. 216 miało wcześniejszy sukces, 211 nie wykazywało błędu w chwili odczytu. Błędy: `fred` niepoprawny CSV starszego integratora, `gdelt` HTTP 429, `premiumtimes` HTML zamiast RSS, `ioda`, `port-activity` i `rocketlaunch` timeout. IODA miał 104 zachowane sygnały, GDELT 22. NVD i naprawione kanały RSS bez zgłoszonego błędu w tej próbce. NVD w ostatnim pobraniu 8 wpisów. Brak błędu i liczba wpisów nie dowodzą kompletności. Limity i backoff dostawców zachowano.

| Zbiór DX | Serie / bieżące obserwacje | Ostatni okres UTC i ograniczenie |
|---|---:|---|
| EIA | 13 / 1164 | 28.11. MBBL/D, MBBL, MMCF, %, BCF. tygodniowe i miesięczne |
| EIA WPSR | 10 / 10 | 28.11. dodatkowa migawka raportu, nie szereg dzienny |
| GIE AGSI | 30 / 510 | 12.12. TWh, GWh/day, %. 6 wstrzymanych backfilli, odczyty najnowsze działają |
| GIE ALSI | 6 / 4302 | 12.12. 10³ m³/d, tylko raportowany strumień send-out. 6/6 końcowych kursorów |
| IMF PortWatch | 42 / 30 264 | 06.12. zawinięcia, tranzyty, t (estymacja). Ostatnia szeroka doba portów 04.12. timeout odświeżenia portów o 10:27, wcześniejszy sukces o 07:26 CET |
| UN Comtrade | 879 / 7663 | 01.10. USD, kg, u. 18/18 zadań z sukcesem i końcowym kursorem, brak bieżącego błędu. Okres zależy od reportera |
| Eurostat | 88 / 1667 | 01.11. %, 2021=100, mln EUR. 10/10 zadań z sukcesem |
| NY Fed GSCPI | 1 / 23 | 01.11. σ, miesięczny |
| Open-Meteo / ERA5 | 48 / 33 484 | 07.12. km/h, °C, K·d, MJ/m², mm. 5/6 zakończonych zakresów |
| OFAC i EU FSF | listy, po 1 zadaniu | Obydwa ostatnie przebiegi udane |
| ENTSO-E | 0 / 0 | 24 zadania wstrzymane, źródło bez aktywnych danych |

W monitorze morskim wiek daty pomiaru zależy od publikacji PortWatch, a jeden timeout dodatkowo opóźnia sprawdzenie nowych danych. W monitorze gospodarczym NBP i źródła notowań rynkowych miały udane odczyty, z osobną datą obserwacji. Codzienne pobieranie miesięcznego GSCPI, Eurostat i Comtrade nie tworzy codziennych pomiarów. EIA nadal miała okres 28.11 mimo nowych udanych pobrań. GIE pokrywa nowszy okres. Starego statusu `fred` nie utożsamia się ze stanem każdego instrumentu FRED. GDELT, Premium Times i timeouty pozostają otwarte. Brak potwierdzonego alternatywnego adresu Premium Times zgodnego z polityką źródeł.

### Status 13 ustaleń

| ID | Werdykt | Dalsza praca i wpływ na v0.3.1 |
|---|---|---|
| P1-01 | Częściowo zweryfikowane. Test A → B → A i ponowne indeksowanie zaliczone. Brak takiej pełnej sekwencji w pobranej próbce produkcyjnej. | Obserwacja prawdziwej rewizji. Gotowość poszczególnych serii wymaga osobnego sprawdzenia. |
| P1-02 | Częściowo zweryfikowane. Sześć odzyskanych notowań i regresja PIT, brak niezależnego potwierdzenia kompletności każdego źródła. | Zawęzić statystykę do zatwierdzonych serii i okresów. |
| P1-03 | Poprawa produkcyjna, duża redukcja dominacji sejsmologii. Lotnictwo nadal stanowi 5/15 analiz. | Dłuższy pomiar i przegląd pominiętych kandydatów. Nie blokuje prac na wybranych szeregach. |
| P1-04 | Poprawa jakości zasilania alertów, jeden kwalifikowany pilny NWS. | Czułość wymaga obserwacji, ekspozycja KEV wymaga danych o produktach. |
| P1-05 | Otwarty. Brak pełnowartościowej analizy w oknie i potwierdzony przykład zbyt szerokiej tezy. | Potrzebna kontrola zakresu twierdzeń i niezależności dowodów. Blokada użycia LLM jako etykiet prawdy. |
| P1-06 | Wdrożono weryfikację kopii i narzędzie polityki rotacji. Przestrzeń niewystarczająca na dwa pełne backupy, staging i odtworzenie bazy przy docelowych 4 GiB. | Brak odrębnego nośnika. Blokada podniesienia limitu danych. |
| P2-01 | Paginacja pokryta testem remisu i nawigacją w Chromium. | Obserwacja produkcyjna. |
| P2-02 | Częściowo zweryfikowane. Zestaw statusów powyżej, NVD bez błędu i kilka utrzymujących się problemów sieciowych. | Śledzić kompletność NVD i PortWatch, niezależnie od statystyki zatwierdzonych serii. |
| P2-03 | Częściowo zweryfikowane. Testy ścisłego dopasowania HS, waluty i okresu. Znaczenie artykułu i zgodność geograficzna nadal wymagają oceny. | Selektywnie dopuszczać dane o znanym kontrakcie i jakości. |
| P2-04 | Próg pamięci potwierdzony i zastąpiony oceną presji. Dane z odcinków są próbkowane, przyczyna 59 starych awarii pozostaje nieznana. | Porównać co najmniej dobę po przełączeniu, w tym pełniejszy cykl SQLite. |
| P2-05 | Bez regresji odmowy anonimowych odczytów, hostów przekierowań i limitów logowania. | Kontrola pełnego cyklu aliasów i logów. Nie blokuje prac lokalnych. |
| P2-06 | Otwarty. 43,21% kosztu to odrzucenia w nowym oknie. Regresja i naprawa odroczenia briefingu, przyczyny poszczególnych odrzuceń odnotowano. | Kontrola następnych planowych briefingów i prób. Blokada rozszerzenia płatnej pracy przed poprawą jakości. |
| P3-01 | Rozdzielone metryki RAM, PSI, cache i cgroup, stabilny układ w Chromium. | Brak pełnego historycznego pochodzenia importów, brak testu fizycznego iPhone'a. |

## Zasoby i zmiany w wydaniu

O 10:32:31 CET cgroup GlobalPulse 389,1 MiB, RSS głównego procesu ok. 235,8 MiB, anon 209,4 MiB, pliki 175,1 MiB (101,3 aktywne, 73,8 nieaktywne). PSI avg10 some/full 0/0. `memory.events` high 17 935, max/oom/oom_kill 0. Jądro nie eksportowało `memory.peak`. VPS miał 1024 MiB, 471 MiB dostępne, brak swapu, 4245 MiB wolnego dysku. DeskBuddy ok. 74,9 MiB cgroup, PM2 i procesy ok. 130,6 MiB (RSS backendu 67 MiB, proces nadrzędny ok. 45 MiB wewnątrz tego zakresu), Nginx 10,6 MiB. Systemowe zakresy init ok. 15,2 MiB, kontener 93,2 MiB i journal 11,2 MiB częściowo się pokrywają. Nie sumować ich z danymi cgroup. Pomiar administratora 430,1 MiB przy braku PSI pochodzi z innej chwili. W obu sytuacjach stare zatrzymanie opierało się wyłącznie na przekroczeniu 409,6 MiB i mogło wypaść przed `MemoryHigh`.

Nowa ocena korzysta z anon/stat, PSI i wzrostu liczników cgroup. Odlicza do połowy czystego nieaktywnego cache, maksymalnie 64 MiB i bez odliczania reszty plików. Szacunek służy wyłącznie do stopniowania reakcji. Próba z 430 MiB i niskim PSI blokuje backfill, zachowując możliwość przetwarzania nowych danych. Wyższe zużycie lub high ograniczają partie i tempo. PSI przy małym zapasie VPS lub cgroup może wywołać pauzę, 97% MemoryMax lub nowy max/OOM wywołuje awaryjną pauzę analityki. Przy brakującej telemetrii obowiązuje ostrożniejszy próg. Po pauzie wznowienie wymaga 45 s spokojnych próbek bez dłuższej luki. Data Expansion zmniejsza jednoczesność pod presją. Oba schedulery zachowują kolejki, a dysk i limit stron są niezależnymi blokadami zapisów. Wznowienie Resource Guard ma zakres życia procesu. Historyczne metryki nadal przechowują próbkowane odcinki.

W zapisanych godzinowych odcinkach od wdrożenia Q&R było około 2 h 51 min zakwalifikowanych jako presja pamięci oraz 41 min jako presja CPU. Próbki obejmowały około 20 h. Klasyfikacja pochodzi ze starego Guard i nie pozwala obliczyć rzeczywistego czasu zajęcia CPU ani potwierdzić ciągłości pauz w lukach pomiaru.

Dla 1 GiB pozostają MemoryHigh 448 MiB, MemoryMax 512 MiB, CPUQuota 70% rdzenia, tryb BALANCED i jeden worker. Obciążenie pozostałych usług przy pomiarze nie uzasadnia zmiany ich limitów. CPUWeight wpływa względnie na konkurencję o CPU bez podnoszenia kwoty, IOWeight wymaga aktywnego kontrolera, MemoryLow może zmniejszać odzyskiwanie kosztem innych usług. Opcja CPUWeight 200 do pomiaru dopiero przy wykazanej konkurencji z procesami innych aplikacji. Brak dodatkowego priorytetu gwarantowanego. Nie używano drop_caches.

Dysk ok. 9,8 GiB. Po ręcznym odzyskaniu ok. 2,35 GiB przez administratora początkowo wolne ok. 4,2 GiB. Aktywna SQLite ok. 679 MiB. /opt/globalpulse obejmował dwie starsze kopie 596 i 570 MiB oraz około 294 MiB wydań współdzielących pliki. 4 GiB danych wymaga miejsca na plik aktywny, dwa backupy, odtworzenie i rezerwy WAL/staging/pozostałych usług. Zalecenie to co najmniej 20 GiB przy zewnętrznym archiwum i sprawdzonym rzeczywistym przyroście, ok. 25–30 GiB dla przechowywania dwóch pełnych lokalnych kopii i lokalnej próby odtworzenia. Nie zmieniano limitu 2048 MiB.

`scripts/capacity.py` planuje przestrzeń jako 2 × (SQLite + WAL) + 1536 MiB wolnego. Retencja chroni aktywne wydanie, poprzednie oraz wydania wskazywane przez backupy i `--keep`. Szacuje zwalniane przydzielone bloki tylko po uwzględnieniu liczby dowiązań inode. Ochrona kopii obejmuje prywatny katalog, spójne SQLite Backup API, kontrolę integralności/kluczy obcych, odtworzenie, próbny start odizolowanego backendu, plik sumy, manifest i status. Po zaliczeniu usuwa się wyłącznie katalog odtworzenia i zastępcze poświadczenie własnej próby. Plan jest domyślnie odczytem. Usunięcie zatwierdzonego starszego backupu wymaga `--remove-backup NAZWA` oraz dwóch nowszych sprawdzonych manifestów i sum. Starsza kopia z samym statusem RESTORE PASS zostaje chroniona do czasu uzyskania drugiej nowej kopii z manifestem. Historycznych wydań nie usuwa skrypt.

## Decyzja dla v0.3.1

**CONDITIONAL GO** dla prac lokalnych na wybranych zweryfikowanych szeregach po decyzji administratora. Zacząć od dziennych notowań walut/surowców i potwierdzonych regularnych odczytów EIA lub PortWatch, z oddzielną kontrolą jednostek, dni handlowych, dostępności, rewizji, braków i opóźnienia wydawcy. Stosować poziomy odniesienia, trendy, Z-score/MAD/EWMA i sezonowość tylko po kwalifikacji serii. Niska liczba miesięcznych obserwacji GSCPI, Eurostat i części przepływów Comtrade ogranicza wnioskowanie. Warunkiem rozszerzenia produkcyjnego jest obserwacja Guard przez pełny cykl pobrań, odtwarzalna kopia i wystarczająca przestrzeń. Jakość briefingów i analiz GPT wymaga niezależnej oceny, a wydatki na odrzucenia dalszej redukcji. Rozszerzenie źródeł może nastąpić po kwalifikacji bezpłatnych pierwotnych dostawców, z kompletną ścieżką do grafu, mapy, analityki, źródeł i telemetrii. Dzisiejsza rewizja nie rozpoczyna v0.3.1.

Kolejnym zakresem do decyzji jest niezależny dobór pierwotnych źródeł z przeglądem publicznego katalogu World Monitor. Nie wymaga jego kodu, API ani backendu. Zatwierdzony kierunek osobnej odświeżonej warstwy wizualnej to zachowanie układu i wspólne zmienne CSS. Paleta do kolejnego wydania to tło #080D14, panele #101D29, obramowania #34495B, akcent #FFAA45, wykresy #63D5F5 i tekst #F1F5F9.
