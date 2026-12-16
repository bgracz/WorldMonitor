# GlobalPulse v0.3.1.2 · checkpoint

Gałąź `feature/statistical-calibration-v0312` z `a006e6c`, z kodem aplikacji produkcyjnej `a22f1ba939b3d6c9af095da3085e78ecc09864d7` i późniejszymi raportami. Mikrus pozostaje poza środowiskiem testowym. W Cloud nie znaleziono autoryzowanej kopii danych produkcyjnych. Istniejąca mała baza to atrapa GUI.

## A–C · protokół przed testem

Zapisano analizę awarii poprzednich metod, wybór testu, interpretację i progi akceptacji w [metodologii](v0312-statistical-methodology.md). Następny krok to implementacja odizolowanego prototypu, porównanie numeryczne z SciPy i kalibracja ze zbiorami projektowym oraz końcowym. Dopiero po odbiorze należy rozważyć włączenie metody do istniejącego planera.


## A–D · prototyp i odczyt izolowany

Commit `f80622a` zamraża prototyp do niezależnego pomiaru. Przeszły referencyjne wartości SciPy i test cyklu 11,6 z przesunięciem. Dodano odczyt katalogu i powtórzenie hipotezy na dwóch wyraźnie ograniczonych oknach PIT. Próba lokalnej atrapy kończy się dwoma niekwalifikowanymi profilami i SQLite quick_check `ok`, bez zapisu. Brak autoryzowanej kopii rzeczywistej w Cloud. Odbiór końcowy uruchomiono na ziarnie `holdout`.


## C · nowe warianty po wynikach niezależnych

- `f80622a` przywrócił moc po tysiącach testów przy ciągłym rozkładzie. Pełny odbiór potwierdził granicę 80% dla mocnych efektów, lecz test dodatkowy dał 28/256 pozornych powiązań przy przełączaniu nieznanego cyklu.
- `15252ed` bada lokalne widma reszt i blokuje przełączanie cykli. Odbiór `holdout-2` wykazał jednocześnie niedostateczną moc, gdy liczne okna niezależnie mogły zawetować wynik.
- `b817a11` stosuje korektę liczby lokalnych testów dla budżetu diagnostycznego. Złożono protokół przed odbiorem `holdout-3` na nowych ziarnach. [Wyniki](v0312-calibration-report.md).
- Następny krok po pomiarze to rozstrzygnięcie, czy obsługiwany zakres sezonowości i moc przechodzą wspólną bramkę. Gdy nie przechodzą, utrzymać prototyp offline i przetestować warunkowy model stanów z jawnie zmieniającymi się cyklami, mierząc błąd prognozy w nowych reżimach na odrębnej próbce.


## Checkpoint · trzeci niezależny odbiór

Wyniki dzienne zaliczają ustalony próg mocy (240/256, 232/256, 240/256), w teście zmiany częstotliwości 0/256 i zmiennej sezonowości 3/256. Tygodniowy zakres 196/256 pozostaje niewystarczający. Oddzielny pomiar 242 testy Node, 2 Python, TS i build, Chromium desktop i telefon zaliczone. Odczyt PIT źródła z poprawionym veto jest gotowy i działa na bazie syntetycznej. Brak odtworzenia realnej SQLite w Cloud.

**Dokładna czynność po wznowieniu:** po uzyskaniu dostępu do autoryzowanej izolowanej kopii z katalogiem uruchomić `node scripts/v0312-database-replay.mjs /tmp/gp-v0312/restore/globalpulse.sqlite <cutoff-ISO> 100`. Potwierdzić rzeczywiste daty obserwowalności, udział szeregów z ciągłym okresem i dominujące przyczyny odmowy. Następnie zaprojektować prospektywny rejestr niepowtarzalnych okien i przydziałów alfa, dokonać weryfikacji obciążeniowej na kopii i dopiero podjąć decyzję o trybie obserwacyjnym. Zakres tygodniowy wymaga odrębnego, prerejestrowanego rozwiązania. Nie zmieniano flag ani produkcji.

## 16.12.2026 · rejestr dzienny i odtworzenie Mikrusa

Istniejące archiwum zweryfikowano po skompresowanym i dekompresowanym SHA-256, dekompresja 847 523 840 B i SQLite quick_check poprawny. Odczyt wszystkich 6055 tożsamości daje 10 serii z pełnym treningiem PIT i 45 par różnych encji. Próba 100 okien retrospektywnych miała 100 odmów z powodu historii niedostępnej przy zadeklarowanym odcięciu. Nie uznano backfillu za dane znane w przeszłości.

Nowy rejestr, worker i widok obsługują przyszłe potwierdzenie dzienne. Równoczesna rezerwacja, restart, niezmienny indeks i poziom alfa, późniejsza rewizja, ścieżka blokady grafu i AI przeszły testy. Osobny test wydania potwierdzi liczbę kandydatów na realnej kopii, efektywność pod obciążeniem i zachowanie bazy po powrocie do kodu poprzedniego wydania.


## Checkpoint wydania · e103494

Pakiet i manifest gotowe. 245 Node, 2 Python, TS i Vite, Chromium desktop/mobilny, komplet testów rejestru, pełny rollback na syntetycznej bazie, realna migracja dwa razy i sprawdzenie hashy bez zmian chronionego materiału. Finalna kalibracja 192 strumienie, 0/192 z fałszywą akceptacją. W dziennym zakresie 238/256, 229/256 i 231/256 silnych efektów utrzymanych do indeksu 1 000 001. W realnej bazie przesiano 45 par, odłożono 12 kandydatów wymagających przyszłych danych. Sprzątanie odzyskało 809,77 MiB. Produkcja, konfiguracja, flagi i koszty bez zmian.

Następny krok po zgodzie administratora to aktualne sprawdzenie zasobów, integralna świeża kopia i etap podstawowy z nowym workerem wyłączonym. Rezerwacja trybu obserwacyjnego tylko po pomiarze rozgrzanego workera oraz ocenie PID, MemoryHigh, PSI, API, ledgera i kursorów. Szczegóły i osobne werdykty w [raporcie](v0312-final-acceptance-report.md).

## Completion · wersjonowany rejestr oraz STANDARD

Rejestr badań oddziela parę od badania. Migracja zachowuje tabele checkpointu, przenosi rezerwacje i historię do nowego schematu oraz wyrównuje wspólny licznik z dotychczasową sekwencją SQLite. Następna próba może rozpocząć wyłącznie rozłączne okno. Przetestowano 15 kolejnych badań tej samej pary w ponad czteroletnim horyzoncie symulacji, zmiany profilu, wielokrotne otwarcia, równoczesne transakcje i kompresję zakończonych badań bez utraty dowodów. Próg aktywnych zadań dostosowuje Resource Guard. Pierwsza sprawdzona ścieżka dodatkowych metadanych to data wydania EIA WPSR, przechowywana obok czasu pobrania i indeksacji. Testy ukierunkowane 25/25.

W niezależnej kalibracji STANDARD zaliczył bramkę silnych efektów, także z dwiema sezonowościami. SHORT-TERM pozostał poniżej bramki przy dwóch sezonowościach. Zrealizowana liczba rezerwacji w eksperymencie strumieniowym to 63 po 2056 przesiewach, nie 2056 hipotetycznych ordinal. Empiryczny FWER 4/192, górna granica Wilsona 5,23%. Domyślna konfiguracja nadal to LONG-TERM. STANDARD jest odrębnym kandydatem do odbioru na realnej kopii. Kolejny krok to odczyt profili z archiwum, eksploracja kalendarzy i odbiór łańcucha publikacji.

## Completion · rzeczywiste dane, eksploracja i ścieżka dowodowa

Odtworzenie tej samej kopii zweryfikowało 11 szeregów i 55 par dla SHORT-TERM oraz 10 szeregów i 45 par dla STANDARD i LONG-TERM. Każdy profil wskazał 12 kandydatów przed walidacją. Dla 100 par retrospektywnych oba szeregi zawierały okresy w dzisiejszym przekroju archiwum, ale dane nie były dostępne przy faktycznym historycznym odcięciu. Zachowano dawne zegary. EIA WPSR wnosi odrębną datę wydania z precyzją dnia, gdy dostawca ją jawnie podał.

EXPLORATORY pokazuje dopasowane zmiany, Pearsona i Spearmana dla tych samych okresów, także sesji, tygodni i miesięcy. Nie daje p ani potwierdzenia. Oddzielny pilot Event Studies obsługuje trzy zamrożone horyzonty, kontroluje nakładanie i pokazuje rangę placebo. Publikacja i AI mają osobne flagi. Łańcuch testowy obejmuje utrzymany kierunek, dowody, graf, pakiet rozumowania, briefing i odebranie faktu z AI po rewizji, przed przeliczeniem grafu. Nowe flagi publikacji, AI i Event Studies pozostają wyłączone w rekomendacji. Następny krok to odbiór finalnego pakietu, wydajność i rollback do obu wersji.


## Completion · checkpoint pakietu 435b5fe

252 testy Node, 2 Python, TS i build. Odczyt i rejestr na realnej kopii, pełne integrity_check i FK poprawne przy zachowaniu ledgera. Fizyczne sprzątanie odzyskało około 810 MiB. Plan po zgodzie obejmuje tylko podstawę, potem niezależny etap obserwacji STANDARD. Utrzymać `e103494` oraz `a22f1ba` jako punkty powrotu i nie usuwać rejestru. [Raport](v0312-final-completion-report.md).


## Final Blocker Resolution

Wersja zdarzeń v3 używa wspólnego maksimum na rozłącznych blokach i
diagnostyki F. Niezależny odbiór wykazał, że zmiana wariancji narusza test
nominalny również po części veto. Brak uprawnienia do formalnej publikacji.
Odbiór planera wykonał 768 oddzielnych strumieni SQLite z losowanymi treningami.
Naprawa NBP dopisuje datę publikacji tabeli A podczas bieżącej normalizacji
i osobnego ograniczonego przebiegu, zachowując rzeczywisty moment indeksacji.
Alerty w Discovery pokazują wyłącznie nadal weryfikowalne publikacje.
Kalendarz NBP rozpoznaje święta i brakujące sesje. Odbiór finalnego
commita `a219092` zamknięty dla podstawy. 260 Node, 2 Python, TS,
build, dwukrotna migracja, Chromium i trzy ścieżki rollbacku na kopii.
Dokładne metryki, reprodukcja i odrębne bramki w [raporcie](v0312-final-completion-report.md).

Kolejne uruchomienie wymaga potwierdzenia aktualnej rezerwy dysku i nowej
zgody administratora. Następna czynność to preflight i spójna kopia.
Na Mikrusie wolne miejsce nie wystarczało na pełne odtworzenie i przyjęty
margines. Nie startować procedury bez autoryzowanej ścieżki odtworzenia.
Jeżeli priorytetem są nadal prace metodologiczne, zacząć od osobnego
projektu dla warunkowej heteroskedastyczności w Event Studies i strumieni
z wieloma faktycznymi rezerwacjami. Nie powtarzać obecnego przesiewu
bez zmiany hipotezy lub zakresu.
