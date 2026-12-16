# Odbiór blokad v0.3.1.2

Protokół ustalony przed uruchomieniem nowych ziaren odbiorowych.

- Event Studies ocenia [1, 3, 5] wspólnie. Jeden model OLS na 60 wcześniejszych zwrotach, 48 rozłącznych pięciodniowych bloków po estymacji, odstęp siedem dni od cutoff. Udokumentowane nakładające się zdarzenia wykluczają bloki placebo lub okno obserwacji. Braki w danych pozostają podstawą odmowy.
- Wspólna ranga to porównanie maksymalnej bezwzględnej, standaryzowanej reakcji z taką samą statystyką każdego bloku. Model F używa trzech kontrastów o pełnym rzędzie i macierzy błędu prognozy zawierającej niepewność modelu OLS. Rozkład F obowiązuje przy z góry ustalonym projekcie i niezależnych, homoskedastycznych normalnych innowacjach względem egzogenicznego benchmarku. Diagnostyka nie ustanawia tych założeń.
- Dla zdarzeń wykonujemy 384 replikacje na scenariusz, z odrębnymi ziarnami, przy nominalnym teście 5% oraz rozłożeniu alfa jak w istniejącym rejestrze na ordinalach 1, 2049 i 10 001. Zliczamy p surowe, p z veto i rangę placebo. Scenariusze zerowe obejmują IID, wspólny szok benchmarku, skorelowane reszty, zmienne fazy, zmiany skali i T3. Kryterium ewentualnego formalnego zakresu obejmuje górną granicę Wilsona ≤5% dla błędu całego strumienia i dolną ≥80% dla wcześniej zadeklarowanego silnego stabilnego efektu. Wynik przy 5% dla pojedynczej próby służy wyłącznie porównaniu ze skalą nominalną wraz z przedziałem.
- Dla korelacji niezależny odbiór obejmuje 384 strumienie zerowe i 384 mieszane. Liczebność pozwala utrzymać górną granicę 95% Wilsona poniżej 5% przy najwyżej 10 strumieniach z fałszywą akceptacją. W każdym strumieniu generujemy nowe wejścia, rejestrujemy po przesiewie przez faktycznego planera SQLite i rozliczamy zgodnie z kolejnością zakończenia. Kolejne pełne okna uruchamiamy przy zmianie wybranego profilu. Prawdziwy sygnał rezerwowany po późnym prefiksie raportujemy oddzielnie, bez łączenia przedziału z oszacowaniem zerowym od indeksu 1.
- Efekt silny w mieszanym teście korelacji ma korelację innowacji 0,85. Mieszany strumień traktuje te pary jako alternatywę i jawnie oddziela od par bez związku. Nieobserwowany wspólny czynnik, który rzeczywiście wywołuje współzmienność, nie jest zerem dla tej definicji. Osobno raportujemy wielokrotne kierunki oraz wrażliwość na cykle, korelację czasową i grube ogony.
- Zatwierdzony punkt powrotu 435b5fe, testy produkcyjnych flag w izolacji. Przy braku rezerwy dysku i czasu na pełne odtworzenie wykorzystujemy wyłącznie bezpieczne odczyty z zatwierdzonego archiwum. Bez testowych wywołań modelu oraz zmian produkcji.

## Feature freeze · Protokół niezależnego odbioru

Wyniki przesiewu służą wyborowi okien. W odbiorze parametry są zamrożone.

- Tygodniowy kandydat 44/56 okresów i odstęp 4 tygodnie. Wariant
  SHORT-TERM 120/80 dób i odstęp 8 dób. W obu przypadkach pozostaje
  zamrożony test t, profil diagnostyczny, dobór opóźnienia na treningu
  i dotychczasowe progi. Tygodniowy podstawowy zakres kalibracji to
  ciągłe, stacjonarne innowacje gaussowskie z silnym stabilnym efektem.
  Cykl jest osobnym zakresem ocenianym niezależnie. Dla krótkiego
  profilu bramka obejmuje także dwie stabilne sezonowości.
- Odporny kandydat to zamrożony, ograniczony wynik X i binarna etykieta Y
  względem mediany treningu. Test dokładny warunkuje na wagach i liczbie
  etykiet dodatnich. Znak i opóźnienie ustala trening. Podstawowy zakres
  to wymienne etykiety Y warunkowo względem treningu i predyktora przy
  hipotezie zerowej. Zmienna wariancja może temu przeczyć. Heteroskedastyczność,
  autokorelacja, zmienne cykle i nieobserwowane czynniki stanowią osobne
  wyzwania. Hipoteza dotyczy zależności kierunku od wartości drugiej serii,
  a nie ogólnej równości współczynnika Pearsona do zera.
- Liczebność 384 na scenariusz, z nowymi ziarnami, kierunkiem dodatnim,
  ujemnym i opóźnieniem, dwiema sezonowościami, ciężkimi ogonami,
  wartościami niestabilnymi i efektami o różnej sile. Raport oddziela
  ordinale 1, 2049, 10 001 i 100 001. Wymagana dolna granica Wilsona
  95% mocy ≥80% dla zadeklarowanego silnego efektu przy ordinalu 2049.
  Górna granica Wilsona 95% FWER ≤5% w 384 niezależnych strumieniach
  danego testu. Każdy pomiar FWER definiuje przed testem 16 prób zerowych
  po selekcji z mocnego treningu, z gaussowskim, t3, niezależnym AR,
  zmienną wariancją i cyklem w osobnych warstwach. Przypadki stresowe
  nie rozszerzają twierdzeń o formalne gwarancje.
- Osobna próba trwałości planera rezerwuje kolejne badania od ordinalu
  1, z dwoma profilami, 18 terminami badań, wspólnymi ekspozycjami
  i uruchamianiem świeżej instancji workera. Sprawdza sumę faktycznie
  przydzielonych wartości, brak podwójnego przydziału i moc demonstracyjną
  w końcówce. To jedna trajektoria, bez przedziału FWER.

Odrębny zakres sesyjny po przesiewie z szokami świątecznymi. Hipoteza
dotyczy wyłącznie jednoczesnych zwrotów pomiędzy kolejnymi dniami
kalendarzowymi, kiedy obie daty są sesjami tego samego, zweryfikowanego
kalendarza. Dni przerw są od początku poza zdefiniowaną próbą zwrotów,
jednak każda oczekiwana obserwacja musi mieć zachowany dowód PIT.
Okna są rozłączne i obejmują po co najmniej 64 takich zwrotów. Dla tej
hipotezy bez przesunięcia, przy niezależnym gaussowskim błędzie Y o
stałej wariancji warunkowo względem X, używamy rozkładu t z n–2 stopniami
swobody i wspólnego wydatkowania alfa. Dla NYSE i NBP osobno wykonujemy
384 próby siły efektu na każdy znak i 384 niezależne strumienie po
osiem hipotez dla braku efektu oraz wspólnego szoku ograniczonego do
zwrotu pomiędzy sesjami przez przerwę. AR z pamięcią po selekcji dni
stanowi test poza zakresem. Progi i poziom alfa pozostają takie jak
wyżej. Kwalifikacja automatyczna wymaga dowodów na założenia modelu.
