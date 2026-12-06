# Wrocław Flat Ranker

Ranking mieszkań na sprzedaż we Wrocławiu (Otodom, OLX, Domiporta) według własnej funkcji oceny. Specyfikacja: `SPEC.md`.

- **UI**: Next.js (App Router) na Vercel Hobby. Czyta tylko dane, nic nie scrapuje.
- **Scraper**: GitHub Actions co 6 h (`.github/workflows/scrape.yml`), zapisuje `listings.json` + `meta.json` na gałąź `data`.
- **Dane w UI**: `https://raw.githubusercontent.com/<owner>/<repo>/data/listings.json` (ISR, odświeżanie co 1 h; zmienna `DATA_URL` nadpisuje). Bez gałęzi `data` UI pokazuje `data/seed.json`.

## Lokalnie

```bash
npm i
npm test            # parsery na fixture'ach offline + scoring + golden rows
npm run scrape      # pełny scrape do ./data (~30 min, ~700 wejść w szczegóły)
npm run dev         # bez gałęzi `data` pokazuje seed
```

## Presety

`config/presets.json` — `kupno-300k` (domyślny) i `kupno-380k-twardy-limit`. W UI suwaki zmieniają konfigurację na żywo (zapis w localStorage), „Eksport JSON” daje gotowy obiekt do wklejenia do `presets.json`.

## Dodanie źródła

1. `scraper/sources/<nazwa>.ts`: eksportuj `Source` (`name`, `list()`, opcjonalnie `detail()`), parsery jako czyste funkcje `string → Raw[]`.
2. Zapisz przycięty HTML/JSON do `scraper/__fixtures__/` i dodaj test w `tests/parsers.test.ts`.
3. Dopisz źródło do listy w `scraper/run.ts`.

## Geo

`config/geo.json` generuje `npm run build-geo` (Overpass): granica miasta, punkty odniesienia, ulica Jedności Narodowej + ulice w odległości ≤2 skrzyżowań (wykluczane).

## Limity darmowe (sprawdź aktualne)

- GitHub Actions: publiczne repo — minuty bez limitu; cron może się opóźniać i wyłącza się po 60 dniach braku aktywności w repo.
- Vercel Hobby: tylko użytek niekomercyjny; limity funkcji/transferu wystarczają z zapasem (strony są statyczne + ISR).
- raw.githubusercontent.com: rate-limit na IP, ale Vercel cache'uje odpowiedź na 1 h.

## ToS

Scraping portali może naruszać ich regulaminy. Projekt jest do prywatnego użytku: niska częstotliwość (co 6 h), opóźnienia między zapytaniami, cache szczegółów ogłoszeń. Nie publikuj danych dalej.
