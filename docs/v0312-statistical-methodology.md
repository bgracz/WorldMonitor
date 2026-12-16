# Statistical Discovery v0.3.1.2 · protokół przed odbiorem

## Cel i wcześniejsze błędy

Estymujemy kierunkową w czasie współzmienność po uwzględnieniu określonej bazy trendu, cykli, filtra autoregresyjnego i dostępnych czynników. Nieobserwowany czynnik może wyjaśnić także stabilny wynik poza próbą. Hipoteza dotyczy współczynnika predyktora w modelu warunkowym, bez wnioskowania przyczynowego.

Poprzednie kodowanie p jako wielokrotności 0,001 i malejąca alokacja alfa dawały pusty obszar akceptacji. Zastąpienie tego e-LOND usunęło tę barierę, lecz dowód FDR nadal wymaga poprawnych wartości e. Symetria znaków bloków nie zachodzi przy niewymodelowanej wspólnej sezonowości. Losowa permutacja sąsiadujących bloków również nie jest dokładnym testem dla ogólnego procesu stacjonarnego. Silna autokorelacja, zmienne fazy, integracja i wspólne szoki mogą naruszyć oba modele. Niedostateczna moc i historia są odrębnymi przyczynami.

## Porównanie i wybór do próby

- BY ogranicza FDR dla zależnych testów w zaplanowanej rodzinie z poprawnymi p. Niezależne resetowanie rodzin nie daje kontroli globalnej. Przy małej próbie i dyskretnych p wielu hipotezom brakuje rozdzielczości.
- e-LOND pozwala na ciągłą kontrolę FDR przy zależnych e-values, lecz poprawność bazowego testu znakowego nie została wykazana w realistycznych danych. FDR nie jest FWER.
- HAC wymaga kalibracji dla małych, zależnych prób. Blokowy bootstrap wymaga m.in. odpowiedniej stacjonarności i osiągalnej rozdzielczości. Na tym etapie oba pozostają alternatywami do testu ciągłego.
- Identyfikowalna hipoteza regresyjna w chronologicznej próbie daje ciągły rozkład t przy poprawnym, warunkowo gaussowskim i sferycznym błędzie. To podejście porównamy z wcześniejszymi testami. Sygnały łamania założeń prowadzą do odmowy. Diagnostyka nie dowodzi spełnienia założeń.

## Protokół

W treningu rozpoznajemy trend i częstotliwości spoza ustalonej listy przy pomocy przeszukiwania harmonicznego, następnie estymujemy filtr AR(1) reszt lub różnicujemy sygnał bliski procesowi z pierwiastkiem jednostkowym. Model zamrażamy przed walidacją. Stały zestaw możliwych opóźnień to −1, 0 i +1 okresu. Trening wybiera dokładnie jedno. Przerwa chronologiczna i brakujące okresy nie są interpolowane. Czynniki zewnętrzne muszą być jawnie wskazane przed walidacją i dostępne do chwili pomiaru dla danego okna. Procedura wykrywa nieliniowe wzorce jedynie jako możliwy problem modelu, bez formalnego testu nieliniowych zależności.

Uwaga metodologiczna: współczynniki z treningu są zamrożone. W regresji testowej projekcja na wcześniej zdefiniowaną bazę jest elementem statystyki t, z odjęciem odpowiedniej liczby stopni swobody. Nie wybiera częstotliwości ani opóźnienia ponownie. Dokładność rozkładu t dotyczy przypadku, gdy po ustalonym filtrowaniu błąd jest warunkowo iid normalny z zerową średnią, stałą wariancją i egzogenicznym predyktorem. Przy estymowanym AR jest to model roboczy. Korelacja reszt oraz kontrola rozkładu i wariancji nie wystarczą do potwierdzenia tych założeń dla rzeczywistych danych.

Proponujemy kontrolę lifetime FWER przez sumę wag. W bloku indeksów od 2^j do 2^(j+1)−1 każda hipoteza dostaje 0,05/[2^j(j+1)(j+2)]. Suma alfa wynosi 0,05. Przy warunkowo poprawnych p i zarezerwowanym indeksie przed potwierdzeniem stosujemy nierówność sumy, bez niezależności między hipotezami. Nie ma podłogi 1/(B+1). Próg nadal maleje, a potrzebna minimalna siła efektu rośnie. Wynik przybliżony nieskalibrowany w wymaganym zakresie pozostaje eksperymentalny. Nie wolno odnawiać budżetu przy restarcie i ponownie testować zamkniętego okna.

## Bramki kalibracji zapisane przed końcowym odbiorem

- Niezależne repliki pełnego pipeline’u, z odrębnymi i jawnymi ziarnami dla projektowania i końcowego odbioru. Odbiór obejmuje co najmniej 256 replik na scenariusz, z 95% przedziałami Wilsona dla zdarzeń binarnych.
- Nominalne 5% lifetime FWER. Empiryczna górna granica 95% do 7,5% pod pełną hipotezą zerową w zakresie deklarowanego modelu oraz osobna kontrola szkodliwych naruszeń założeń. Nie rozszerzamy zakresu modelu na podstawie samych nieodrzuceń w symulacji.
- Dolna granica 95% mocy co najmniej 80% przy silnym stabilnym efekcie |ρ| około 0,8, na 420 regularnych odczytach, po 2048 wcześniejszych indeksach. Osobno znak dodatni, ujemny i poprawne opóźnienie. Raportujemy również umiarkowane i słabe efekty, zanik i niestabilność.
- Kontrola fałszywych akceptacji wspólnej sezonowości, także wielokrotnej, niecałkowitej, przesuniętej i zmiennej. Wspólny nieregularny czynnik zewnętrzny badamy z jawną kontrolą oraz osobno jako czynnik nieobserwowany. Ten drugi wariant wyznacza granice interpretacji.
- Odbiór rzeczywistych danych, odporność na restart, pochodzenie dowodów, zasoby oraz cały łańcuch publikacji to odrębne bramki. Wyniki syntetyczne nigdy nie aktywują automatycznie publikacji.

## Wariant drugiego odbioru po wykryciu zmian reżimu

Dodatkowy test poza pierwotnym odbiorem wykazał 28/256 akceptacji przy skokowych zmianach wspólnej częstotliwości. Pełnozakresowe widmo rozkłada energię takiego sygnału między częstotliwości, więc jego największa składowa może wyglądać niegroźnie. Stosujemy bramkę lokalnej stacjonarności widma w obu resztach i reszcie regresji. Przed próbą określamy dwa rozmiary okien (36 i 72), połowiczne nakładanie, próg autokorelacji lokalnej 0,7 oraz minimalną lokalną koncentrację `max(0.39, 3.9 log(n)/n)`. Wykrycie struktury prowadzi do odmowy, bez ponownego dopasowania modelu w teście. To reguła diagnostyczna, której zdolność odrzucania i koszt mocy oceniamy na nowych ziarnach `holdout-2` i drugiej próbie sezonowej z innym terminarzem zmian.

Estymator, p i próg główny pozostają takie jak w zamrożonym prototypie. Wariant może wyłącznie zawetować wynik, więc przy tych samych hipotezach każda jego fałszywa akceptacja jest w zbiorze akceptacji wersji podstawowej. Bez odrębnych założeń veto nie gwarantuje kalibracji dla procesów poza modelem. Próbę pełnych strumieni zachowujemy jako porównanie starszej reguły. Dla nowej sprawdzamy moc i scenariusze na osobnym ziarnie. Wspólne czynniki ukryte i błąd pomiaru obserwowanego czynnika nie są objęte założeniem poprawnie określonej bazy.

## Trzeci wariant · korekta wielu diagnostyk lokalnych

Drugi wariant odrzucił problematyczne reżimy, lecz zawetował zbyt wiele prawdziwych efektów. Próg pojedynczego maksimum stosowano wielokrotnie w nakładających się oknach, dla trzech reszt. Zastępujemy tę regułę testem lokalnej regresji harmonicznej. Z góry ustalamy okna 36 i 72, krok połowy okna oraz siatkę od jednego cyklu do poniżej częstotliwości Nyquista w krokach pół cyklu. Przy regresji z wyrazem wolnym i trendem oraz dwóch składowych harmonicznych lokalne R² daje p równe `(1−R²)^((n−4)/2)` pod gaussowskim modelem iid. Dzielimy budżet 0,10 przez wszystkie zadeklarowane diagnostyki w trzech resztach. Ogranicza to szansę zawetowania uczciwego wyniku przy poprawnych marginalnych diagnostykach. Regresja na pełnej próbie może zmieniać ich rozkład, więc procedura jest również sprawdzana empirycznie. To odrębna kontrola adekwatności, która może tylko zawetować wynik, bez zastępowania progu FWER właściwego testu.

Trzeci odbiór używa nowych ziaren `holdout-3` i `third` w teście stresowym. Warunki odbioru istotności, mocy i poprawności pozostają takie jak w pierwszym protokole. Oceniamy osobno, czy konserwatywna diagnostyka przepuszcza pozorne powiązania przy skokowych cyklach.

## Odbiór integracji · protokół z 16.12.2026

Pierwszy zakres workera używa wyłącznie ciągłej doby UTC. Zamrażamy 190 pomiarów treningowych, 8 dób odstępu od końca treningu i 222 przyszłe odczyty. Trening kończy się dwie doby przed rejestracją. Do zamknięcia potwierdzenia dajemy dostawcy 7 dni od końca ustalonego okna. Pozostałe częstotliwości raportujemy oddzielnie. W trybie obserwacyjnym dopuszczona interpretacja to współzmienność po preprocessingu, z jawnym zastrzeżeniem o czynnikach nieobserwowanych. Jawne kontrolki statystyczne pozostają zakresem eksperymentu offline. Wynik nie przechodzi automatycznie do publikacji, grafu ani AI.

Na nowym ziarnie badamy pełne strumienie po 2048 pozycji z zamrożonymi treningami i niezależnie losowanymi przyszłymi próbami dla każdego strumienia. Powtarzamy 192 strumienie, aby górny przedział Wilsona miał rozdzielczość wokół granicy 7,5%. W treningach strumienia występują kandydaci przesiani i kandydaci z wysokim efektem, który zanika pod nullem. W sparowanym strumieniu mieszanym wybrane pozycje dostają prawdziwe przyszłe efekty. Taki wynik ocenia błąd warunkowo względem użytego zestawu treningów. Oddzielny zestaw z 256 replikami na scenariusz ponownie losuje całe treningi i walidacje, bada moc na indeksach 2049, 4097, 10001, 100001, 1000001, niegaussowskie innowacje, harmoniki i rewizje. Progi i interpretacja pozostają zgodne z początkowym protokołem.

## Completion · zamrożone protokoły krótszych prób

SHORT-TERM to 96 pełnych dni treningu, osiem odstępu od jego końca, 60 walidacji i siedem rezerwy na publikację. STANDARD używa 144 i 100 dni przy tym samym odstępie. Ostatni pomiar treningu kończy się dwie doby przed rejestracją. Terminy od rejestracji wynoszą 73, 113 i 235 dni dla odpowiednio SHORT-TERM, STANDARD i LONG-TERM. Minima zachowują dobór opóźnienia wyłącznie w treningu. Profil jest ustalony dla badania przed odczytem walidacji, bez automatycznego wyboru profilu po wyniku. Każde badanie przechodzące przesiew pobiera kolejny ordinal wspólnego rejestru dla wszystkich profili. Rezerwacja już wydana pozostaje rozliczona także przy luce, rewizji, odrzuceniu i archiwizacji.

Niezależna próba przy nowym ziarnie obejmuje 256 replik na profil i scenariusz, silne efekty z dolną granicą Wilsona 80% przy 2049. indeksie, raport mocy umiarkowanej i słabej, wspólne cykle, dryf, niezależne AR(1) i grube ogony. Próba strumieniowa losuje odrębne walidacje dla 192 przebiegów po 2056 przesiewach. Wynik przesiewu, który w aplikacji nie tworzy badania, nie zwiększa ordinal w próbie. Mieszanina profili zostaje zadeklarowana przed losowaniem, a górny limit Wilsona dla FWER pozostaje 7,5%. Warunkowa poprawność p jest konieczna do formalnej gwarancji. EXPLORATORY nie wydaje p ani nie używa rejestru istotności.

## Zdarzenia v3 i kalendarz NBP

W zdarzeniach `daily-benchmark-joint-v3` wspólny model OLS estymuje
zwrot aktywa względem z góry wybranego benchmarku. Trzy kontrasty
skumulowanych zwrotów 1, 3 i 5 dni są zagnieżdżone. Ich przestrzeń
rozpinają niezależne konstrukcyjnie przyrosty dni 1, 2–3 i 4–5.
Macierz błędu prognozy zawiera część $C C^T$ oraz wkład niepewności
parametrów $C X_{out}(X_{train}^T X_{train})^{-1}X_{out}^T C^T$.
Rozkład $F_{3,58}$ ma zastosowanie przy niezależnych, gaussowskich
i homoskedastycznych innowacjach względem egzogenicznego benchmarku.
Pomocnicza ranga maksimum porównuje te same okna w maksymalnie 48
rozłącznych blokach bez nakładających się wiarygodnie datowanych zdarzeń.
Rozdzielczość jest technicznie wystarczająca wewnątrz jednego zdarzenia,
jednak wymienność bloków i ważność p pozostają warunkowe.
Oba wskazania służą wyłącznie diagnostyce. Przejście veto nie pozwala
formalnie opublikować efektu ani przydzielić mu p z gwarancją dla
strumienia. [Wyniki odbioru](v0312-final-completion-report.md)

Dla tabeli NBP A `EffectiveDate` oznacza dzień publikacji. W bazie
zapis ma precyzję `publication-date` i nie skraca czasu dostępności przed
pobraniem i indeksacją. Kalendarz opisowy uwzględnia polskie święta w
latach 2025–2027. Poza zakresem zwraca nieznany stan. Szeregi dopasowuje
się po identycznych sesjach, bez interpolacji brakującego fixingu.
Formalna procedura utrzymuje odrębny zakres ciągłych dób UTC.
[Dokumentacja API NBP](https://api.nbp.pl/en.html)

## Feature freeze · gwarancja sekwencji i wąski test sesyjny

Blok ordinali $2^j$ do $2^{j+1}-1$ zawiera $2^j$ prób o
łącznym budżecie $0{,}05/((j+1)(j+2))$. Budżety teleskopują do
0,05. Z nierówności sumy zdarzeń wynika kontrola FWER, jeśli przy
rezerwacji każda prawdziwa hipoteza zerowa ma warunkowo poprawne
p. Zależność par sama nie znosi tej implikacji. Selekcja i
zmiana reżimu mogą natomiast naruszyć jej przesłankę. Empiryczny
test rejestru z 2304 ordinalami uzupełnia test formuły do górnej
granicy bezpiecznych liczb całkowitych.

Sesyjny test formalny `same-calendar-one-day-log-returns-v1`
używa z góry ustalonych jednodniowych zwrotów bez opóźnienia,
w tym samym zweryfikowanym kalendarzu. Dwa rozłączne okna
wymagają kompletu zapisanych sesji i dowodów dostępnych przy
odcięciu. Estymator warunkuje na X, a test t z n–2 stopniami
swobody wymaga niezależnego homoskedastycznego błędu gaussowskiego
Y w potwierdzeniu. Efekt zmieniający się na przerwie rynkowej
pozostaje poza tą hipotezą. Metoda ma odbiór wyłącznie w tym modelu
i nadal wymaga uzasadnienia kwalifikacji rzeczywistych danych.
[Raport](v0312-final-completion-report.md)
