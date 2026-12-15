# GlobalPulse v0.3.1.2 · status odbioru

Gałąź `feature/statistical-calibration-v0312`. Punkt odniesienia aplikacji `a22f1ba939b3d6c9af095da3085e78ecc09864d7`, dokumentacja produkcyjna odziedziczona z `a006e6c`. Prace i testy w Codex Cloud. Stan produkcji na początku projektu wynika z przekazanego punktu odniesienia i raportu wdrożeniowego.

## Zmiany i zakres

- Prototyp przygotowuje strukturę czasową i opóźnienie w treningu, a późniejszą próbę wykorzystuje do potwierdzenia jednej hipotezy. Geometryczna alokacja czasu testowania jest niepotrzebna: jawna alokacja alfa w blokach dyadycznych daje zbieżną sumę 0,05, a ciągła statystyka ma rozdzielczość odpowiednią dla bardzo małych p. Kontrola FWER obowiązuje pod założeniami opisanymi w [metodologii](v0312-statistical-methodology.md).
- Dopasowanie to empiryczna współzmienność po ustalonych kontrolach. Nieobserwowany nieokresowy czynnik może dać taki sam wynik jak bezpośrednia zależność. Do grafu i AI potrzebne są odrębne bramki.
- Odbiór offline czyta izolowaną bazę w trybie `readOnly` i `query_only`, weryfikuje dwa odrębne cutoffy i odmawia w razie luk, późnych rewizji, przesuniętych okresów i podwójnych odczytów. W wyznaczonych granicach przenosi identyfikatory dowodów. Przegląd par jest ograniczony jako próba odbiorowa. Nie zastępuje planera autorytatywnego.
- Dzienne i tygodniowe szeregi ciągłe mają osobne progi. Godzinowe wymagają jawnego kontraktu DST i znaczenia znacznika czasu, sesyjne wymagają uzgodnienia kalendarzy pary. Dwa lata dają około 24 okresów miesięcznych, 8 kwartalnych lub 2 roczne. Przy tej historii test z osobną próbą potwierdzenia nie ma jeszcze wykazanej mocy. Katalog nadal może przechowywać i oceniać te serie metodami opisowymi.

## Odtworzenie odbioru

```bash
node scripts/calibrate-v0312.mjs design
node scripts/calibrate-v0312.mjs holdout
node scripts/v0312-database-replay.mjs /tmp/gp-v0312/restore/globalpulse.sqlite 2026-12-15T19:00:00Z 100
```

W ostatnim poleceniu użyć daty znanej dla konkretnej autoryzowanej kopii. Jeżeli katalog na niej nie jest zbudowany, wykonać profilowanie na osobnym odtworzeniu zgodnie z `scripts/v0311-acceptance.mjs`, sprawdzając PIT na właściwych odczytach. Należy też zweryfikować kompletność i kalendarze dla reprezentatywnych par, przebadać równoległe odczyty API w docelowych ograniczeniach i wykonać pomiar wzrostu zapisów dla trwałego planera. Syntetyczna baza GUI z poprzedniego testu nie stanowi rzeczywistej kopii produkcyjnej.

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
