# Łańcuch dostaw · GlobalPulse v0.3.1.1

Panel zachowuje identyfikator `maritime`, wcześniejsze ustawienia Masonry i warstwy mapy. Ruch portowy oznacza zawinięcia w portach obserwowanych przez IMF PortWatch. Tranzyty opisują ruch obserwowany w cieśninach i kanałach. Oba wskaźniki mierzą aktywność. Nie estymują maksymalnej przepustowości infrastruktury. Historia i porównania jednej i siedmiu dób wymagają istniejących pomiarów z odpowiednich dat.

Podstawowy odczyt ArcGIS REST ma pierwszeństwo. Awaria pozwala sięgnąć po oficjalny eksport ArcGIS Hub filtrowany do jednej doby oraz niewielki wykaz referencyjny. Fallback odrzuca zbyt duże, niedokończone, zduplikowane i niespójne eksporty oraz respektuje cooldown po HTTP 429. Zachowany ostatni dobry odczyt nadal posiada rzeczywistą datę i oznaczenie świeżości. Zakłócenia PortWatch korzystają z dotychczasowego źródła.

NGA dostarcza aktywny wykaz `broadcast-warn` z parametrem `status=A`. Lista odnawia się co trzy godziny, wygasa po 12 godzinach i jest atomowo zastępowana po walidacji. Historia zdarzeń zachowuje oryginalną datę wydania i oficjalny dowód. Na mapę trafiają komunikaty z pojedynczą, jednoznaczną pozycją opublikowaną przez NGA. Treść wielopunktowa i ostrzeżenia bez pozycji pozostają w liście.

FRED udostępnia miesięczne `PCU483111483111` (PPI transportu oceanicznego, VI 1988=100, bez korekty sezonowej) i `TSIFRGHT` (aktywność usług transportu towarowego, 2000=100, z korektą sezonową). Panel wyświetla historię do 730 dni oraz zmianę w punktach między sąsiednimi miesiącami. To indeksy USA. Stawki kontenerowe dla poszczególnych tras nie są publikowane. Normalizacja miesięczna trafia do grafu i dynamicznego katalogu przez istniejący worker. Nadal obowiązują kwalifikacja metod i bramki publikacji.

## Źródła AIS

- [Open Waters](https://openwaters.io/api/ais/) dostarcza bieżące próbki przez `wss://ais.openwaters.io/v1/stream`. Dostęp anonimowy jest bezpłatny dla użytku niekomercyjnego, z dwoma równoległymi połączeniami, dziesięcioma otwarciami na minutę i limitem 100 stopni kwadratowych na subskrypcję. Jeden strumień GlobalPulse obejmuje mniejsze pola strategiczne: Kanał La Manche, Skagerrak, Suez, Ormuz, Malakkę, Panamę i Szanghaj. Pole subskrypcji określa zakres próbki, a rzeczywisty zasięg zależy od odbiorników. Tryb zgodny z AISStream korzysta z osobnego `/v0/stream` i wymaga tokenu Open Waters. GlobalPulse domyślnie używa natywnego protokołu v1. Dla wdrożenia hobbystycznego można wybrać opcjonalny tryb v0 z tokenem.
- [Kystverket](https://www.kystverket.no/en/sea-transport-and-ports/ais/access-to-ais-data/) publikuje otwarty strumień NMEA na `153.44.253.27:5631`, na [NLOD 2.0](https://data.norge.no/nlod/en/2.0/). Obejmuje norweską strefę ekonomiczną i obszary ochronne Svalbardu oraz Jan Mayen, z wyjątkami dla małych jednostek rybackich i rekreacyjnych. Próbka z Mikrusa przekroczyła limit czasu na połączeniu TCP. Adapter używa krótkich sesji i backoffu.
- [Digitraffic](https://www.digitraffic.fi/en/marine-traffic/) dostarcza pozycje w regionie Bałtyku. Dane Fintraffic są udostępniane na [CC BY 4.0](https://www.digitraffic.fi/en/terms-of-service). GlobalPulse pobiera skompresowany GeoJSON REST co około cztery minuty z identyfikatorem `Digitraffic-User`. Mikrus potwierdził też sesję MQTT przez WebSocket, ale aplikacja korzysta z jednego odczytu REST na cykl.

Open Waters przekazuje jedynie użyteczne pozycje z otwartych strumieni Kystverket i Digitraffic oraz próbki AISHub przeznaczone do statystyk pochodnych. Obsługiwane są też indywidualne odbiory wolontariuszy z jawną licencją CC0, bez odtwarzania rekordów z bazy Open Waters. Przy danych wskazujemy atrybucję Open Waters AIS volunteer database (ODbL 1.0). W GUI są odnośniki do źródeł i zasad przypisania autorstwa. Zbiorcza mapa deduplikuje MMSI, używa siatki 0,1° i pomija komórki z mniej niż trzema statkami. Pamięć obejmuje do 1500 identyfikatorów łącznie, po 500 na dostawcę, ze świeżością do 8 minut. SQLite i graf otrzymują najwyżej jedną zagregowaną próbkę na dostawcę i obszar w godzinie. Liczebność próbki opisuje obserwowany ruch i nie służy do estymacji całkowitego ruchu. Próbki niepełne nie trafiają do historii. Resource Guard wstrzymuje pobrania podczas presji zasobowej.

Opcjonalny token Open Waters można umieścić w `/etc/globalpulse/GP_OPENWATERS_KEY` (root, tryb 0600) i załadować przez drop-in systemd:

```ini
[Service]
LoadCredential=GP_OPENWATERS_KEY:/etc/globalpulse/GP_OPENWATERS_KEY
```

Po zmianie konfiguracji wykonaj kontrolowany restart. Aplikacja przyjmuje również prywatną zmienną środowiskową `GP_OPENWATERS_KEY`. PortWatch pozostaje osobnym źródłem dobowych zawinięć i tranzytów.

## Strumień wydarzeń

Źródła redakcyjne korzystają z angielskiego kanału i lokalnej klasyfikacji języka tytułu oraz dłuższego opisu. Krótkie lub niejednoznaczne tytuły mogą zostać pominięte. W Wiadomościach stosuje się filtr przed stronicowaniem. Pozycje lotnicze znajdują się w Zjawiskach. Rekordy telemetryczne i instytucjonalne bez klasyfikacji redakcyjnej pozostają w widokach tematycznych. Ukrycie treści historycznych nie usuwa zapisów, dowodów ani powiązań.

W próbie z Mikrusa oba eksporty referencyjne Hub odpowiedziały danymi.
Filtrowane eksporty dobowe odpowiedziały HTTP 404, więc przełączenie na
rzeczywisty dobowy plik pozostaje niepotwierdzone. Odczyty REST PortWatch
były dostępne. NGA zwróciła HTTP 503. Moduł pokazuje niedostępność źródła
i nie tworzy zastępczych ostrzeżeń.

## Odbiór etapowy · Fracht FRED

Oba indeksy są odczytywane przez backend raz na dobę, bez klucza. Plik
CSV musi wskazywać oczekiwaną serię i zawierać chronologiczne, unikatowe
daty miesięczne. Puste odczyty nie powstają w SQLite. Po błędzie lub
pustym pliku ostatnia zapisana wartość i jej okres pozostają widoczne
jako nieaktualne. Zmiana miesiąc do miesiąca wymaga dwóch sąsiednich
miesięcy. Status źródeł pokazuje datę obserwacji i ostatnie udane pobranie
oddzielnie.

Odbiór lokalny korzystał z rzeczywistych CSV FRED. Ostatnie wartości:
PCU483111483111, listopad 2026, 587,672 pkt. TSIFRGHT, wrzesień 2026,
135,8 pkt. Źródła przypisano odpowiednio U.S. Bureau of Labor Statistics
oraz U.S. Bureau of Transportation Statistics.

## Odbiór etapowy · NGA

17.12.2026 oba warianty zapytania JSON zwracały 503. Oficjalna strona
awaryjna powiązana z odpowiedzią udostępniała pięć biuletynów tekstowych
(NAVAREA IV, NAVAREA XII, HYDROLANT, HYDROPAC i HYDROARC). Odczyt zapasowy
wymaga poprawnego nagłówka i aktualnej daty wszystkich pięciu plików.
Wynik nosi datę najstarszego biuletynu. Limit liczby ostrzeżeń w adapterze
jest lokalnym ograniczeniem, ponieważ limitu serwera nie potwierdzono.

Panel oznacza ostrzeżenia NGA w promieniu 100 km od punktu referencyjnego
PortWatch, jeśli komunikat podaje jeden jednoznaczny punkt. Nieobecność
przypisanego punktu nie stanowi oceny bezpieczeństwa cieśniny. Obszary
wielopunktowe pozostają w liście ostrzeżeń. Ostatni pełny zapis wraz z datą
przetrwa awarię i zostanie oznaczony jako nieaktualny. Dane NGA są
uzupełnieniem oficjalnych kanałów nawigacyjnych, zgodnie z deklaracją
SOLAS w biuletynach. Odczyt przypisuje autorstwo NGA Maritime Safety
Information i zachowuje link do oficjalnej publikacji. Nie potwierdzono
osobnych warunków dalszej redystrybucji całego feedu.

Odtworzenie biuletynów z 16.12.2026 19:05 UTC dało 415 komunikatów
z datą wydania. Pominięto siedem pozycji bez tej daty. Na podstawie
współrzędnych przypisano sześć ostrzeżeń do Ormuzu i trzy do Panamy.

## Odbiór etapowy · opcjonalny Open Waters v0

Lokalną konfigurację ładuje backend poleceniem
`node --env-file=.env server/index.mjs`. Plik `.env` jest ignorowany przez Git.

```dotenv
GP_OPENWATERS_MODE=v0
GP_OPENWATERS_KEY=
```

Dostęp osobisty jest bezpłatny w użytku niekomercyjnym. Dokumentacja
Open Waters podaje dwa strumienie i 400 stopni kwadratowych z tokenem
osobistym. GlobalPulse otwiera najwyżej jeden strumień Open Waters,
używa pól subskrypcji `APIKey` oraz `BoundingBoxes` i ogranicza sumę
pól do około 94 stopni kwadratowych. Tryb `off` wyłącza Open Waters.
Brak klucza w trybie v0 nie uruchamia połączenia. Tryb v1 pozostaje
domyślnym, zweryfikowanym źródłem agregatów.

Próba z Mikrusa bez tokenu zwróciła `Api Key Is Not Valid`. Subskrypcję
i dekodowanie v0 sprawdzono na zapisanych przykładach protokołu oraz
atrapie WebSocket. Dokumentowane ramki v0 nie gwarantują atrybucji
poszczególnych pozycji. Tylko pozycje z weryfikowalnym pochodzeniem mogą
zasilać mapę i agregaty. W trakcie awarii panel oznacza zachowane
zagregowane próbki jako nieaktualne. Identyfikatory MMSI i surowe
pozycje nie trafiają do SQLite ani do odpowiedzi API.
