# GlobalPulse

Używaj bieżącego checkoutu. Przed zmianami przeczytaj HANDOVER.md. Utrzymuj jeden proces i bezpłatne źródła danych. Każde wywołanie modelu, także test, prowadź przez router PREMIUM i Budget Guard. Limit to 1 USD miesięcznie, model GPT-OSS 120B na Google Vertex przez OpenRouter. Zmiany dostawcy i limitu wymagają decyzji administratora. Nie dodawaj sekretów ani wygenerowanych danych do Gita. Sprawdzaj typy, testy i build przed wdrożeniem. Publikuj wersję powiązaną z commitem.

Weryfikuj każdą rezerwację w SQLite względem pul i okien UTC. Briefingi mają odrębne terminy Europe/Warsaw. Testy harmonogramu używają atrap dostawcy. Zmiany walidatora wymagają testów równoważnych jednostek oraz odrzucenia fałszywych wartości.

Odczyty Feed i wyników korzystają wyłącznie z SQLite. Wiąż publikację z dokładnym identyfikatorem wywołania w tej samej transakcji co zapis dokumentu. Przy odtwarzaniu historii opieraj odnośniki na zachowanych identyfikatorach.

Knowledge Engine używa tej samej bazy SQLite i jednego workera. Migracje
muszą zachować kształt tabel używanych w poprzednim wydaniu. Zachowuj
oddzielnie czasy pomiaru, publikacji, pobrania i indeksowania. Publikowana
krawędź wymaga odtwarzalnego dowodu. Graf i Feed nigdy nie zlecają
dodatkowego GPT-OSS. Testy historii i obciążenia wykonuj na kopii lub
danych testowych poza produkcją. Progi i procedurę rollbacku opisuje
`docs/knowledge.md`.

Rewizja Resource Expansion stosuje 2048 MiB danych operacyjnych i 730 dni
odczytów liczbowych. Utrzymuj atomowe kursory oraz UPSERT kolejki także
wewnątrz wyzwalaczy. Chroń rezerwę briefingów i Analyst wersją kompaktową
żądania. Testy rozbudowanego kontekstu i budżetu korzystają z atrap.

W rewizji Briefing Intelligence & AI Reliability buduj raport bazowy przed
wywołaniem modelu. Zmieniaj kontrakty w `server/intelligence/contracts.mjs`
razem z testami odwołań, liczb, dat i izolacji błędnych ustaleń. Nie publikuj
odpowiedzi bez pewnego rozliczenia. Powtórzenie planowego briefingu wymaga
osobnej rezerwacji i powiązania retry_of. Odtworzenie historyczne ogranicz
do informacji dostępnych przed końcem raportu. Zachowuj poprzednie dokumenty.

Rewizja GUI & Knowledge Explorer zachowuje lokalny format preferencji paneli.
Testuj odstępy po zmianie wysokości bez przenoszenia paneli podczas odczytu.
Wskaźniki grafu muszą odróżniać stan, utworzenia i zmianę netto. Zachowuj
oryginalne znaczenie historycznych pomiarów UTC oraz granice Europe/Warsaw.
Zapytania katalogowe wykonuje istniejący worker. Nie dodawaj wywołań modelu
do monitoringu. Zasady i benchmark opisuje docs/knowledge.md.

Data Expansion v0.3.0 używa server/data, dx_jobs i jednego istniejącego
workera grafu. Zawsze testuj adapter na oficjalnych danych przed uznaniem
go za aktywny. Wersje list porównuj dopiero po walidacji kompletności.
Dane odczytuj z SQLite, bez dodatkowych wywołań modelu. Poświadczenia
dostarczaj z systemd. Patrz docs/data-sources.md i docs/data-expansion.md.

UN Comtrade rozróżnia zapis reportera i agregat dostawcy w oryginalnej
klasyfikacji HS. Zachowuj status miary i jednostkę oraz związany z nią dowód.
Odpowiedź na limicie 500 lub z niespójną liczbą rekordów nie przesuwa kursora.
Waliduj miary osobno. Przy częściowym zapisie pozostaw informację o błędzie
i zachowaj ostatni sukces oraz kursor. Sprawdzaj dx_usage przed diagnostyką
z kluczem i zachowuj limit 80 żądań dziennie UTC.
