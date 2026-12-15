# GlobalPulse v0.3.1.2 · checkpoint

Gałąź `feature/statistical-calibration-v0312` z `a006e6c`, z kodem aplikacji produkcyjnej `a22f1ba939b3d6c9af095da3085e78ecc09864d7` i późniejszymi raportami. Mikrus pozostaje poza środowiskiem testowym. W Cloud nie znaleziono autoryzowanej kopii danych produkcyjnych. Istniejąca mała baza to atrapa GUI.

## A–C · protokół przed testem

Zapisano analizę awarii poprzednich metod, wybór testu, interpretację i progi akceptacji w [metodologii](v0312-statistical-methodology.md). Następny krok to implementacja odizolowanego prototypu, porównanie numeryczne z SciPy i kalibracja ze zbiorami projektowym oraz końcowym. Dopiero po odbiorze należy rozważyć włączenie metody do istniejącego planera.


## A–D · prototyp i odczyt izolowany

Commit `f80622a` zamraża prototyp do niezależnego pomiaru. Przeszły referencyjne wartości SciPy i test cyklu 11,6 z przesunięciem. Dodano odczyt katalogu i powtórzenie hipotezy na dwóch wyraźnie ograniczonych oknach PIT. Próba lokalnej atrapy kończy się dwoma niekwalifikowanymi profilami i SQLite quick_check `ok`, bez zapisu. Brak autoryzowanej kopii rzeczywistej w Cloud. Odbiór końcowy uruchomiono na ziarnie `holdout`.
