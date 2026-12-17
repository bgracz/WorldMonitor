# GlobalPulse · Przekazanie projektu

## 1. Stan produkcji

Ostatnia weryfikacja Mikrusa **17.12.2026, 11:22 CET**. Produkcja działa na
**v0.3.1.1**, commit `dbab794b74898a5df467d1a10783bfe81975c464`.
Usługa `globalpulse.service` była aktywna, bez awaryjnych restartów. HTTPS
zwrócił 200, chroniony endpoint 401. Gałąź robocza repozytorium to `main`.

- **Łańcuch dostaw.** PortWatch REST dostarcza odczyty pięciu wąskich gardeł, FRED dostarcza oba indeksy miesięczne, a ostrzeżenia NGA pochodzą z oficjalnych biuletynów tekstowych. Open Waters v1 i Digitraffic odnotowały udane odczyty. [Dokumentacja](docs/supply-chain.md)
- **Statystyka.** LONG-TERM i Event Studies działają w trybie obserwacyjnym (`GP_ADVANCED_STATISTICS=1`, `GP_STATISTICAL_PROFILE=LONG-TERM`, `GP_EVENT_STUDIES=1`). Publikacja i przekazywanie nowych dowodów do AI są wyłączone (`GP_STATISTICAL_PUBLICATION=0`, `GP_AI_STATISTICAL_EVIDENCE=0`).
- **Limity.** MemoryHigh 448 MiB, MemoryMax 512 MiB, CPUQuota 70%. Budżet PREMIUM to 1 USD miesięcznie. [Zasady projektu](AGENTS.md)

## 2. Wdrożenie i rollback

Przed wdrożeniem sprawdź aktywny commit, zapas RAM i dysku, stan kolejek,
oczekujące wywołania PREMIUM oraz dostępność spójnej kopii SQLite. Zachowaj
aktualne ustawienia i ścieżkę symlinku `/opt/globalpulse/current`. Po starcie
zweryfikuj HTTPS 200, chronione API 401, ciągłość ledgera i brak OOM.

Poprzednie wydanie `f0fcb3ba6d44845bb53e1ceb8e3e164e6e4b6c1e` jest
dostępne w `/opt/globalpulse/releases`. Przy rollbacku kodu:

1. Zabezpiecz aktualne ustawienia i potwierdź dostępność poprzedniego wydania.
2. Ustaw `GP_RELEASE` na pełny commit wydania powrotnego i atomowo przełącz symlink `current` na odpowiadający mu katalog. Zachowaj bieżącą SQLite.
3. Zrestartuj `globalpulse.service` i ponów kontrole wersji, HTTPS, autoryzacji oraz ledgera.

Katalog wdrożeniowy `/opt/globalpulse/pre-supply-final-20261217` i awaryjna
kopia `/opt/globalpulse/pre-foundation-20261216/backup.sqlite` były
nieobecne podczas ostatniej kontroli. Odtworzenie danych wymaga osobnej,
zweryfikowanej kopii SQLite. Archiwum Git gałęzi sprzed porządkowania jest
w prywatnym katalogu `/workspace/worldmonitor-github-Ue1z9096`.

## 3. Otwarte kwestie

| Obszar | Stan |
| --- | --- |
| ArcGIS Hub CSV | Eksport zwracał `202 ConvertingData`, a wariant dobowy `404`. Podstawowy PortWatch REST działa. |
| NGA JSON | Endpoint zwracał `503`. Odczyt zapasowy z pięciu oficjalnych biuletynów działa. |
| Kystverket | Połączenie TCP z Mikrusa przekracza limit czasu. |
| Open Waters v0 | Opcjonalny tryb wymaga `GP_OPENWATERS_KEY`. Odbiór danych na żywo z tokenem pozostaje niepotwierdzony. Domyślne v1 działa. |
| Kopia awaryjna SQLite | Brak kopii pod ostatnią udokumentowaną ścieżką. Potwierdź aktualną lokalizację i odtwarzalność przed kolejnym wdrożeniem. |

## 4. Następny etap

**v0.3.2 — Discovery & Reasoning** jest następnym etapem zatwierdzonej
roadmapy. Przed aktywacją publikacji lub przekazywania nowych wyników
statystycznych do AI obowiązuje odrębny odbiór. [Roadmapa](docs/knowledge.md#zatwierdzona-roadmapa)

[Archiwum wcześniejszych wdrożeń, pomiarów i decyzji](docs/archive/handover-2026-12-17.md)
