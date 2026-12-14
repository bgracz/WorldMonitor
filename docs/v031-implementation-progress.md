# GlobalPulse v0.3.1 · checkpointy implementacji

Stan WIP. Punkt odniesienia to produkcyjny `94878f40b57546590c614f38d7ccafd88a3875cc`.
Gałąź startuje od `0a0c2c7`, który dodaje wyłącznie dokumentację do tego wydania. Ostatni bezpieczny commit produkcyjny pozostaje `94878f4`. Nie zmieniono produkcji, migracji ani flag.

| Etap | Stan i następny krok |
| --- | --- |
| A · Fundamenty | Zweryfikowano GitHub, Mikrusa i zakres uprawnień. Następnie odczytać ograniczone próbki, określić tożsamość szeregu i kwalifikację punktową oraz test migracji. |
| B · Statystyka | Oczekuje. Metody na obserwacjach bez interpolacji, oznaczenie wersji oraz rejestr sygnałów. |
| C · Reasoning | Oczekuje. Ograniczony odczyt dowodów i kontekstu prawidłowego czasowo. |
| D · Reliability | Oczekuje. Fakty z trwałymi identyfikatorami, walidacja punktów i rekonstrukcje regresji. |
| E · Briefingi | Oczekuje. Trzy dotychczasowe terminy i nowe pakiety w obecnych pulach. |
| F · Źródła | Oczekuje. Kwalifikacja pierwotnych dostawców i aktywacja po sprawdzeniu pełnej ścieżki. |
| G · GUI i zasoby | Oczekuje. Paleta, widoki, telemetria oraz sprawdzenie limitu 3072 MiB i kwoty CPU 80%. |
| H · Akceptacja | Oczekuje. Testy kopii, zagregowane pomiary, rollback i osobna aktywacja flag. |

Przyrostowe obliczenia powinny wykonywać się w istniejącym workerze i pod jego Resource Guard. Odczyty GUI oraz pakiety dowodowe używają gotowych wyników. Rewizja znana dopiero po dacie analizy nie może zmieniać jej wejścia. Zachować obecną retencję i ograniczenia AI. Nie zamawiano płatnych testów.

Mikrus przy starcie zadania potwierdził 1024 MiB RAM, 498 MiB dostępne, cgroup 387,5 MiB, 397 zdarzeń high i zero max/OOM/kill/restartów. 3558 MiB dostępnych na dysku. SQLite 713506816 B, WAL 1 MiB. Kwota 70% pozostaje aktywna.
