# Łańcuch dostaw · GlobalPulse v0.3.1.1

Panel zachowuje identyfikator `maritime`, wcześniejsze ustawienia Masonry i warstwy mapy. Ruch portowy oznacza zawinięcia w portach obserwowanych przez IMF PortWatch. Tranzyty opisują ruch obserwowany w cieśninach i kanałach. Oba wskaźniki mierzą aktywność. Nie estymują maksymalnej przepustowości infrastruktury. Historia i porównania jednej i siedmiu dób wymagają istniejących pomiarów z odpowiednich dat.

Podstawowy odczyt ArcGIS REST ma pierwszeństwo. Awaria pozwala sięgnąć po oficjalny eksport ArcGIS Hub filtrowany do jednej doby oraz niewielki wykaz referencyjny. Fallback odrzuca zbyt duże, niedokończone, zduplikowane i niespójne eksporty oraz respektuje cooldown po HTTP 429. Zachowany ostatni dobry odczyt nadal posiada rzeczywistą datę i oznaczenie świeżości. Zakłócenia PortWatch korzystają z dotychczasowego źródła.

NGA dostarcza aktywny wykaz `broadcast-warn` z parametrem `status=A`. Lista odnawia się co trzy godziny, wygasa po 12 godzinach i jest atomowo zastępowana po walidacji. Historia zdarzeń zachowuje oryginalną datę wydania i oficjalny dowód. Na mapę trafiają komunikaty z pojedynczą, jednoznaczną pozycją opublikowaną przez NGA. Treść wielopunktowa i ostrzeżenia bez pozycji pozostają w liście.

FRED udostępnia miesięczne `PCU483111483111` (PPI transportu oceanicznego, VI 1988=100, bez korekty sezonowej) i `TSIFRGHT` (aktywność usług transportu towarowego, 2000=100, z korektą sezonową). Panel wyświetla historię do 730 dni oraz zmianę w punktach między sąsiednimi miesiącami. To indeksy USA. Stawki kontenerowe dla poszczególnych tras nie są publikowane. Normalizacja miesięczna trafia do grafu i dynamicznego katalogu przez istniejący worker. Nadal obowiązują kwalifikacja metod i bramki publikacji.

## Włączenie AISStream

Utwórz darmowy klucz na [AISStream](https://aisstream.io/). Zapisz go w `/etc/globalpulse/GP_AISSTREAM_KEY`, właściciel `root:root`, tryb `0600`. Dodaj w drop-in jednostki `globalpulse.service`:

```ini
[Service]
LoadCredential=GP_AISSTREAM_KEY:/etc/globalpulse/GP_AISSTREAM_KEY
```

Wykonaj `systemctl daemon-reload` i kontrolowany restart usługi. Po konfiguracji sprawdź status AISStream w Źródłach oraz widok „Ruch AIS”. Istniejące prywatne ustawienie środowiskowe `GP_AISSTREAM_KEY` jest także obsługiwane. Klucza nie należy umieszczać w Gicie ani na froncie. Próbki z rotacyjnych stref cywilnych mają limit 1500 statków i 8 minut retencji w pamięci. Przeglądarka otrzymuje zagęszczenie w siatce 0,05° bez identyfikatorów statków. Surowe pozycje nie trafiają do SQLite, grafu ani AI.

## Strumień wydarzeń

Źródła redakcyjne korzystają z angielskiego kanału i lokalnej klasyfikacji języka tytułu oraz dłuższego opisu. Krótkie lub niejednoznaczne tytuły mogą zostać pominięte. W Wiadomościach stosuje się filtr przed stronicowaniem. Pozycje lotnicze znajdują się w Zjawiskach. Rekordy telemetryczne i instytucjonalne bez klasyfikacji redakcyjnej pozostają w widokach tematycznych. Ukrycie treści historycznych nie usuwa zapisów, dowodów ani powiązań.

W próbie z Mikrusa oba eksporty referencyjne Hub odpowiedziały danymi.
Filtrowane eksporty dobowe odpowiedziały HTTP 404, więc przełączenie na
rzeczywisty dobowy plik pozostaje niepotwierdzone. Odczyty REST PortWatch
były dostępne. NGA zwróciła HTTP 503. Moduł pokazuje niedostępność źródła
i nie tworzy zastępczych ostrzeżeń.
