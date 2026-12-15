# GlobalPulse v0.3.1.2 · raport kalibracji

## Odtwarzalność

Projektowanie użyło ziarna `design` i próby 32 replik na scenariusz. Kod prototypu oraz zestawu odbiorowego zamrożono w `f80622a`, po wcześniejszym zapisie protokołu `d96f1fa`. Polecenie `node scripts/calibrate-v0312.mjs holdout` wykonuje 256 nowych replik na przypadek i niezależną próbę strumieni. `node scripts/v0312-confirmation-stream.mjs` bada oddzielnie przypadek wcześniej wybranych hipotez. `node scripts/v0312-seasonal-stress.mjs` sprawdza dryf, przełączanie częstotliwości, skoki amplitudy i błąd pomiaru czynnika kontrolnego. Ciężkie testy są procesami lokalnymi Codex Cloud.

Porównanie numeryczne używa dziewięciu wartości rozkładu t z SciPy 1.17.0, w tym ogonów rzędu 10⁻¹²⁸. Testy osobno sprawdzają granice bloków alokacji, wybór opóźnienia i niecałkowitej częstości na treningu, niezależne odchylenie holdoutu, jawny wspólny czynnik, braki, rewizje i odstęp czasu. Przedział Wilsona dotyczy częstości zdarzenia w replikacjach. Zero zaobserwowanych błędów w replikacjach nadal ma dodatnią górną granicę niepewności.

## Poprzedni punkt odniesienia

Pierwszy prototyp oparty na znakach/e-LOND przy późnym indeksie wykrył silne efekty i opóźnienie w 256/256 prób, słaby efekt w 3/256. Wspólny cykl bez kontroli dał 256/256 pozornych akceptacji. Po odjęciu treningowej średniej tygodniowej regularny cykl 7-dniowy dał 0/256, a cykl 11-dniowy nadal 256/256. Ten test potwierdzał efekt po ręcznym ustaleniu prawidłowej metody i znaku. Nowy test obejmuje cały wybór na treningu, więc wyniki mocy nie są porównaniem tego samego eksperymentu.

## Próby poza symulacją

| Odbiór | Wynik |
| --- | --- |
| Node | 241/241 po usunięciu założenia o jednej partii czasowej w atrapach briefingów. Pierwszy bieg pod równoległą kalibracją miał 2 niepowodzenia istniejących testów briefingów z niepełną kolejką wejścia. Aplikacyjny limit 90 ms pozostał bez zmian. |
| Python | 2/2 |
| TypeScript i build | Przeszły. Ostrzeżenia istniejącego bundla o rozmiarze i dyrektywach biblioteki ikon. |
| Chromium | 1440 × 900 oraz 390 × 844 na syntetycznej bazie. Logowanie, 401 bez sesji, odrzucenie złego sortowania, wyszukiwanie katalogu, profil, szczegóły pary, widoki AI i grafu. Brak przewijania całej strony w poziomie. |
| Chromium na czas kalibracji | Mediana/maksimum odczytu katalogu w 8 żądaniach na widok 18,59/102,06 ms i 125,94/158,83 ms. To próby kompatybilności, bez estymacji reprezentatywnego p95 lub obciążenia Mikrusa. |
| SQLite offline | `quick_check` atrapy poprawny. 2 niekwalifikujące się profile, brak zapisu, 0 nowych bajtów SQLite. Próby PIT z kwalifikującą się parą wykonano na odtworzonym scenariuszu testowym w pamięci. |
| Rzeczywista baza | Brak kopii w Cloud. Odbiór całego zbioru i wpływu na kolejkę niezakończony. Punkt odniesienia 6055 tożsamości i 52 kwalifikacje starego planera jest pomiarem v0.3.1.1. |
