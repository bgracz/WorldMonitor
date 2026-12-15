# GlobalPulse v0.3.1.2 · status odbioru

Gałąź `feature/statistical-calibration-v0312`. Punkt odniesienia aplikacji `a22f1ba939b3d6c9af095da3085e78ecc09864d7`, dokumentacja produkcyjna odziedziczona z `a006e6c`. Prace i testy w Codex Cloud. Stan produkcji na początku projektu wynika z przekazanego punktu odniesienia i raportu wdrożeniowego.

## Werdykt

**NO GO dla wdrożenia v0.3.1.2.** Cel kalibracji silnych efektów w zadeklarowanym regularnym dziennym zakresie syntetycznym ma werdykt **GO w tym zakresie**, a odbiór na rzeczywistej izolowanej kopii **CONDITIONAL GO**. Przywrócono osiągalne progi i uzyskano 93,75%, 90,63%, 93,75% mocy dla silnych dodatnich, ujemnych i opóźnionych efektów po 2048 wcześniejszych indeksach. Przy złożonej sezonowości wyniki pozornych akceptacji zależą od generatora. Czynniki ukryte i słabo mierzone ograniczają interpretację. Zakres tygodniowy (76,56% w trzecim odbiorze), kwalifikacja realnych par, rejestr workera, kontrola trwałości, Event Studies i publikacja nie przeszły wszystkich bramek. [Wyniki i przedziały niepewności](v0312-calibration-report.md).

## Zmiany i zakres

- Prototyp przygotowuje strukturę czasową i opóźnienie w treningu, a późniejszą próbę wykorzystuje do potwierdzenia jednej hipotezy. Alokacja alfa w blokach dyadycznych sumuje się do 0,05, a ciągła statystyka ma rozdzielczość odpowiednią dla bardzo małych p. Kontrola FWER obowiązuje pod założeniami opisanymi w [metodologii](v0312-statistical-methodology.md).
- Dopasowanie to empiryczna współzmienność po ustalonych kontrolach. Nieobserwowany nieokresowy czynnik może dać taki sam wynik jak bezpośrednia zależność. Do grafu i AI potrzebne są odrębne bramki.
- Odbiór offline czyta izolowaną bazę w trybie `readOnly` i `query_only`, weryfikuje dwa odrębne cutoffy i odmawia w razie luk, późnych rewizji, przesuniętych okresów i podwójnych odczytów. W wyznaczonych granicach przenosi identyfikatory dowodów. Przegląd par jest ograniczony jako próba odbiorowa. Nie zastępuje planera autorytatywnego.
- Dzienne i tygodniowe szeregi ciągłe mają osobne progi. Godzinowe wymagają jawnego kontraktu DST i znaczenia znacznika czasu, sesyjne wymagają uzgodnienia kalendarzy pary. Dwa lata dają około 24 okresów miesięcznych, 8 kwartalnych lub 2 roczne. Przy tej historii test z osobną próbą potwierdzenia nie ma jeszcze wykazanej mocy. Katalog nadal może przechowywać i oceniać te serie metodami opisowymi.

## Odtworzenie odbioru

```bash
node scripts/calibrate-v0312.mjs design
node scripts/calibrate-v0312.mjs holdout
node scripts/calibrate-v0312.mjs holdout-3
node scripts/v0312-seasonal-stress.mjs third
node scripts/v0312-database-replay.mjs /tmp/gp-v0312/restore/globalpulse.sqlite 2026-12-15T19:00:00Z 100
```

W ostatnim poleceniu użyć daty znanej dla konkretnej autoryzowanej kopii. Jeżeli katalog na niej nie jest zbudowany, wykonać profilowanie na osobnym odtworzeniu zgodnie z `scripts/v0311-acceptance.mjs`, sprawdzając PIT na właściwych odczytach. Należy też zweryfikować kompletność i kalendarze dla reprezentatywnych par, przebadać równoległe odczyty API w docelowych ograniczeniach i wykonać pomiar wzrostu zapisów dla trwałego planera. Syntetyczna baza GUI z poprzedniego testu nie stanowi rzeczywistej kopii produkcyjnej.

## Stan integracji

Prototyp nie jest wywoływany przez worker ani trasę HTTP. Zachowano schemat, publikacje, ledger i kursory wcześniejszej wersji. Regresje istniejącego kodu grafu, integracji z Reasoning Packet i flag przetestowano w pełnym zestawie Node. Odbiór nowego wyniku od obliczeń przez publikację do AI pozostaje otwarty. Analogicznie testy wznawiania poprzedniego planera nie pokrywają kolejności nowego testu.

Projekt workera powinien przydzielać jednym atomowym zapisem niepowtarzalną tożsamość pary, zablokowany cutoff, okno potwierdzenia, wersję, kontrolowany zestaw czynników oraz ordinal. Po restarcie odczytuje to samo okno i tę samą rezerwację. Nie powtarza decyzji na tej samej walidacji. Śledzenie późniejszej trwałości wymaga odrębnego okna i zapisania rewizji. Budżet błędu obejmuje wszystkie wyniki emitowane razem, także wcześniejsze wersje, jeśli mogły je publikować. Przegląd nie może odnawiać budżetu przy zmianie wersji algorytmu. Bufor prac powinien współdzielić Resource Guard i być ograniczony niezależnie od rozmiaru katalogu. Projekcja na graf musi zachować wszystkie znaczące identyfikatory dowodów, a nie tylko skrót diagnostyczny dla odrzuconych par.

## Plan flag i rollbacku

| Flaga | Werdykt | Następna bramka |
| --- | --- | --- |
| `GP_ADVANCED_STATISTICS` | NO GO | Odbiór modelu czasowego, trwała integracja, sprawdzenie na rzeczywistych danych i profil zasobów |
| `GP_EVENT_STUDIES` | INSUFFICIENT EVIDENCE | Punkt w czasie, oddzielne zdarzenia placebo i holdout, rodzina okien/wydarzeń, reprezentatywny odbiór Coinbase/BTC |
| `GP_STATISTICAL_PUBLICATION` | NO GO | Osobny odbiór pochodzenia dowodów, tożsamości hipotezy, niepowtarzania okien i trwałości |
| `GP_AI_STATISTICAL_EVIDENCE` | NO GO | Dopuszczone publikacje i test łańcucha dowodowego na kopii bez płatnych wywołań |

W dalszej kolejności tryb obserwacyjny workera, weryfikacja jakości i zasobów w równych oknach, ograniczony pilotaż Event Studies, decyzja o publikacji, a na końcu dopuszczenie wyniku do AI. Bieżący prototyp nie dodaje tabel, migracji ani nowych tras HTTP. Izolowany odczyt nie zmienia bazy. Ewentualna przyszła integracja workera wymaga flag, migracji addytywnej i sprawdzonego rollbacku pozostawiającego świeżą bazę, ledger i kursory.

## Event Studies

Audyt statyczny pilotażu wykazał, że używa BTC/USD do oceny nadzwyczajnych zmian dziennych cen pozostałych instrumentów Coinbase, a nie do estymacji przyczynowej. Benchmark może sam reagować na badaną informację, więc wynik odnosi się do wspólnego ruchu tego rynku. Kod bierze konserwatywny czas widoczności zdarzenia, odrębny okres 60 dni estymacji i 24 rozłączne okna placebo. Zależność zwrotów, sezonowość oraz zmiany zmienności mogą nadal podważyć wymienność placebo. Minimalne empiryczne p wynosi 1/25 i nie ma jeszcze kontroli błędu między licznymi zdarzeniami. Bieżący status `DISCOVERED` pozostaje eksploracyjny. Dalszy odbiór wymaga diagnostyki autokorelacji efektów placebo, testu niezależnej przyszłej replikacji, kontroli nałożonych zdarzeń i deklaracji rodziny przed analizą. Rozszerzenie domen wymaga benchmarków odpowiednich do ich mechanizmów i kalendarzy.
