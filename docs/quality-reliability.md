# v0.3.0 Quality & Reliability Update

## I · P1-06, P2-04 · kontrola w toku

13.12.2026 13:27 CET. Produkcja aa234fa, poprzedni katalog 39ad7fc, 4300 MiB wolne, 569 MiB bazy, WAL 1 MiB i SHM 32 KiB. Kopie pre-comtrade, pre-data i pre-gui zajmują 431, 285 i 526 MiB. Nowy katalog pre-quality-v030 ma własną kopię ustawień, ścieżkę powrotu i SQLite Online Backup. Próba odtworzenia w prywatnej sieci systemd z CPU 15%, pamięcią 180 MiB, bez źródeł i AI. Powrót przez atomową zmianę current na zapisaną ścieżkę i restart globalpulse, zawsze z bieżącą bazą. Nie usuwać kopii. Planowane addytywne tabele małych kolejek i liczników, bez przebudowy grafu. Zmierzyć rzeczywistą różnicę na kopii przed przełączeniem.

## II · P1-01, P1-02 PARTIAL
15/15 Knowledge. Zmieniony test kolejki wymaga zachowania poprzedniej wartości zamiast jej utraty. Odczyt PIT wymaga indeksacji i dostępności, osobny rejestr wersji po poprzedniku. Jednorazowy kursor reconcile-v2 sprawdza notowania, zachowane migawki i pomiary USGS po historii. DX korzysta z dx_pending, brak drugiej pełnej kopii źródłowej. Katalog na kopii przez node scripts/series-quality.mjs PLIK. Nieznana dokładna przyczyna luki wrześniowej.

## III · P1-03 PARTIAL
36/36 Intelligence, Premium i Quality. Test migracji briefingu używa M6,8 zamiast M7,1 ponieważ pilne M7,1 uruchamia teraz dodatkowy priorytet rank. Katalogi do 2 s i 8 km wymagają zgodnej głębokości, skali i magnitudy lub wspólnego ID. 17 km pozostaje niepewne. Bez scalania historii.

## IV · P1-04 PARTIAL, P2-01 FIXED / PRODUCTION VALIDATION PENDING
6/6 testów. Historia klasyfikowana przy odczycie, bez aktualizacji flag przeczytania. Kursor updated + ID. GP_WATCH_PRODUCTS to opcjonalne nazwy rozdzielone przecinkiem, dopasowanie nie potwierdza ekspozycji.

## V · P1-05 i P2-06 PARTIAL
68/68 w testach jakości, kontraktów i raportów. Nowy kontrakt v2, reguły odrzucania niepopartych twierdzeń i stref, ocena redakcyjna odrębna od walidacji. Nie gwarantuje prawdziwości.

## VI · P2-02 PARTIAL
30/30 źródła i zapis. NVD okno zmian i kursor w transakcji strony. Łączna lokalna pula GIE 150/dobę z odcięciem historii od 100, zachowany ręczny hold AGSI. ALSI dostępne tylko dtmi.lng. Premium Times zwróciło HTML 200, SANS i MercoPress XML 200. GDELT 21 kolejnych 429, respektujemy Retry-After. Brak danych o przyczynie po stronie dostawcy.

## VII · P2-03, P3-01 PARTIAL
Build i Chromium 7 rozmiarów, brak przepełnienia. Nowe oznaczenia, ostatnia selekcja i koszt raz na wywołanie. Na kopii node scripts/quality-window.mjs PLIK START_ISO po 24/72/168 h. Porównać też próbkę niezakwalifikowanych, alertów i raportów z dowodami, lokalne etykiety nie mierzą poprawności.

## VIII · P1-06, P2-04 PARTIAL
28/28. Usunięto cięcie retencji do tygodnia i awaryjne kasowanie 1200 zdarzeń. Raport pojemności tylko wskazuje kopie i wydania do przeglądu, nie usuwa. Baza z 13:28 CET przeszła quick_check, integrity_check oraz foreign_key_check. Ranking dbstat na kopii w rejestrze.

## IX · P2-04, P2-05 PARTIAL
177/177, build OK, npm audit --omit=dev bez zgłoszeń. Pomiar odstępów Guard do 30 s bez mostkowania restartów. Rezerwa logowania dla znanych przeglądarek w obrębie procesu. Próba odtworzenia zakończona z 401 i porównaniem liczników, kursora i rejestru kosztów.

## X · Regresja i próba migracji
180/180 i build TS OK. Na odtworzonej kopii dwukrotna migracja, 100 wejść uzgodnienia, quick_check i FK OK. 145537 stron po próbie, 145530 przed. Katalog 3990 grup szeregów. Chromium 7 wymiarów i 2 cykle nawigacji z odświeżaniem bez wywołań modelu. Po pierwszym replay ograniczono też lokalne NWS w kategoriach temperatury i powodzi. Poprawiono ścieżkę trafienia cache i dobór okresu HS.

## XI · P2-02 PARTIAL · kanały bez publikacji
Wydanie 0d20be4 przełączono 12:49:49 UTC. Po restarcie arXiv ML zwrócił prawidłowy RSS o wielkości 892 B bez item. Test rozróżnia pełny pusty kanał, ucięcie XML i HTML. 181/181, build TS OK. Bez zmiany migracji.
