# Statistical Discovery · bramka metodologiczna v0.3.1.1

Zachowana metoda testuje Pearsona i Spearmana dla pierwszych różnic. Kwalifikuje do weryfikacji dopiero dwa rozłączne okna point-in-time z odstępem. Minimum 108 okresów pozwala pomieścić obie próby i odstęp. Przy retencji 730 dni daje użyteczny materiał głównie dla serii dziennych. Brak kwalifikacji serii tygodniowych, miesięcznych i kwartalnych pozostaje widoczny w katalogu. Zmiany progów i retencji wymagają osobnego uzasadnienia.

## Rozdzielczość obecnej metody

Przy 999 permutacjach najmniejsze p to 0,001. Już dla jednej pary i sześciu hipotez próg skorygowany wymaga co najmniej 0,006 dostępnego alfa. Od trzeciej rodziny budżet 0,05/[k(k+1)] jest mniejszy. Przedział decyzji pusty z definicji otrzymuje kod `permutation-resolution`. Nierozstrzygnięte wyniki z poprzedniej próby zawierają ograniczenia mocy i rozdzielczości.

## Kandydat do zastąpienia testu potwierdzającego

Eksploracja wybiera kierunek, przesunięcie, sposób przygotowania danych i okno przed rozpoczęciem potwierdzenia. Przyszłe, rozłączne bloki dostarczają znaków ustalonej statystyki. Przy warunkowej symetrii znaku pod hipotezą zerową względem z góry znanego predyktora i przeszłości iloczyn czynników `1 + λ S` ma wartość oczekiwaną najwyżej 1. Test ten dotyczy symetrii znaku statystyki blokowej. Dla przedziału 384 obserwacji inny jest cel inferencji niż dla krótkookresowego pomiaru korelacji Pearsona.

Dla indeksu testu `k` w przedziale od `2^j` do `2^(j+1)-1` używamy `γ_k = 1/[2^j (j+1)(j+2)]`. Suma wag to 1. Hipotezę odrzuca e-LOND przy `E_k ≥ 1/[α γ_k (1+R_{k-1})]`, gdzie `R` oznacza liczbę wcześniejszych odrzuceń. Na zdarzeniu odrzucenia wkład do fałszywych odkryć jest nie większy niż `α γ_k E_k`. Sumowanie i poprawne wartości e dają kontrolę FDR przy dowolnej zależności między testami. Założenie o poprawności wartości e wymaga osobnego sprawdzenia dla procesu czasowego. Rejestr musi przechowywać wspólną, trwałą kolejność, zarezerwowaną hipotezę i informacje o oknie oraz blokować powtórne użycie tej samej próby do potwierdzenia tej samej zależności.

## Kalibracja poza VPS

`node scripts/calibrate-v0311-discovery.mjs` stosuje 256 replikacji, 2048 testów znakowych pod pełnym nullem i 384 odczyty w próbie potwierdzającej. Bramka użyteczności wymaga co najmniej 80% mocy dla silnych, stabilnych efektów przy indeksie 1024, górnej granicy Wilsona do 7,5% pod pełnym nullem i przejścia kontroli wspólnej sezonowości i zaniku efektu. Symulacja warunkuje kierunek i przesunięcie na poprawnym wyborze w eksploracji. To pomiar mocy samego potwierdzenia.

| Scenariusz | Akceptacje / replikacje |
| --- | ---: |
| Co najmniej jedno odrzucenie w 2048 testach z uczciwymi znakami | 9/256, 3,52% [1,86%; 6,55%] |
| Silny efekt dodatni, ujemny i opóźnienie o okres | 256/256 w każdym |
| Słaby efekt | 3/256 |
| Silny efekt na połowie historii | 0/256 |
| Zanik efektu w próbie walidacyjnej | 0/256 |
| Niezależność, wspólny wolny trend, niezależne AR(1) | 0/256 w każdym |
| Silna wspólna sezonowość bez bezpośredniego związku | 256/256 |

Scenariusz sezonowy narusza wymaganą warunkową symetrię bez modelu wspólnych uwarunkowań. Zatem bramka nie została zaliczona. Wynik uzasadnia rozwój zamrożonego preprocessingu szacowanego przed okresem potwierdzenia oraz kontrolę symetrii, braków i powtórzonej walidacji. Prototyp pozostaje poza produkcyjnym planerem. Nie kalibrowano kwartalnego lub miesięcznego testu na danych z tak krótką historią. Certyfikacja publikacji i przekazywanie zależności do AI pozostają zablokowane.

Druga próba zamroziła tygodniowe średnie faz z 280 oddzielnych odczytów treningowych. Wspólna siedmiodniowa sezonowość spadła z 256/256 do 0/256 akceptacji. Silny efekt pozostał wykrywalny 256/256. Wspólny cykl jedenastodniowy, którego model tygodniowy nie opisywał, nadal został zaakceptowany 256/256. Podpisana bramka metodologiczna pozostaje niezaliczona.
