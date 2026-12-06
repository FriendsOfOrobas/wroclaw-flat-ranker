# Wrocław Flat Ranker — specyfikacja dla Claude Code

Cel: aplikacja webowa (Vercel), która sama zbiera ogłoszenia mieszkań z wielu portali, deduplikuje je, ocenia wg moich kryteriów, pokazuje rankingi, mapę, wykresy historyczne i prosty model ML. Ma być **deployowalna od razu** po wygenerowaniu repo.

Użytkownik: student z Wrocławia (zna TypeScript/Python, ma homelab). Język UI: polski.

---

## 0. Decyzje już podjęte (nie pytaj ponownie)

| Temat | Decyzja |
|---|---|
| Hosting UI | Vercel (Hobby/free), Next.js (App Router, TypeScript) |
| Scraper | **GitHub Actions** (cron co ~6 h) → zapis do bazy → UI tylko czyta |
| Zakres v1 | **MVP**: Otodom + OLX + Domiporta, scoring z wagami, ranking, mapa, wykres ceny/m². Reszta portali, deweloperzy, agencje, ML w kolejnych milestone'ach |
| Bonusy stanu | **Oba** dają punkty: „umeblowane" i „do remontu" (osobne wagi) |
| Kryterium „obrzerza 0" | Interpretacja: **odległość od granicy/obrzeży miasta**; im dalej od obrzeży (bliżej centrum), tym więcej punktów. Znak i skala konfigurowalne — **do potwierdzenia z użytkownikiem** |
| Facebook | **Nie scrapować** (logowanie, regulamin). Zamiast tego: formularz „Dodaj ogłoszenie z linku" (ręczny import, patrz §7) |

---

## 1. Architektura

```
GitHub Actions (cron, 2–4x/dzień)
   └─ scraper/ (Node 20 + TypeScript, cheerio; Playwright tylko jako fallback)
        ├─ sources/*.ts   (po jednym module na portal)
        ├─ normalize + dedupe + geocode (cache)
        ├─ availability check
        ├─ scoring snapshot (opcjonalnie), ML (M4)
        └─ upsert → Postgres (Neon przez Vercel Marketplace)  ── lub fallback: JSON w gałęzi `data`
Vercel (Next.js)
   ├─ /            ranking (tabela, filtry, presety, suwaki wag — przeliczanie client-side)
   ├─ /mapa        Leaflet + OSM
   ├─ /historia    wykresy (Recharts)
   ├─ /analiza     ML / okazje
   ├─ /dodaj       import ręczny z linku
   └─ /ustawienia  wagi, progi, punkty odniesienia
```

Uzasadnienie: Vercel Hobby ma crony max raz dziennie, ograniczony czas funkcji i brak sensownej przeglądarki; scraping z Vercela jest też częściej blokowany. Actions są darmowe (sprawdź aktualne limity minut — w repo publicznym są nielimitowane, w prywatnym jest miesięczny limit). **Zweryfikuj w dokumentacji aktualne limity free tier** Vercela, Neona i Actions przed finalizacją, nie zakładaj liczb z pamięci.

Baza: Neon Postgres (free) — potrzebne zapytania historyczne. Fallback bez infrastruktury: scraper commituje `data/listings.json` i `data/history.ndjson` na gałąź `data`, a UI czyta je z raw.githubusercontent.com (+ revalidate 1 h). Zaimplementuj warstwę `Repo` jako interfejs, żeby dało się podmienić.

Cache (to jest wprost prośba użytkownika, bo nie zna możliwości free tier):
- scraper: nie pobieraj ponownie ogłoszenia, jeśli URL był sprawdzony < N godzin temu i nic się nie zmieniło (hash treści listy),
- geokodowanie: tabela `geocode_cache(query → lat,lng)`, Nominatim max 1 req/s, własny User-Agent,
- UI: ISR (`revalidate: 3600`) dla stron danych, scoring liczony w przeglądarce na gotowych cechach.

---

## 2. Źródła

**MVP (M1–M2):**
1. **Otodom** — strony list i ogłoszeń to Next.js; dane siedzą w `<script id="__NEXT_DATA__">`. Parsuj JSON zamiast HTML. Uwaga: blokuje część zapytań (u mnie pobieranie pojedynczych ogłoszeń zwracało błąd klienta), więc zrób: realistyczny User-Agent, przerwy 1–3 s, backoff, a w razie 403 fallback na Playwright.
2. **OLX** — ma publiczne API JSON (`olx.pl/api/v1/offers`); **zweryfikuj endpoint i `category_id` w DevTools**, nie zgaduj. Pola atrybutów (m², pokoje, piętro, winda, umeblowane, zwierzęta) są w `params`.
3. **Domiporta** — HTML + JSON-LD, dobry do parsowania.

**M3+ (kolejno):** Gratka, Morizon, Adresowo, Tabelaofert, Nieruchomosci-online, Gumtree, agregatory (Trovit/Mitula — tylko do odkrywania, dane brać z oryginału), strony biur (SkyHouse, WRE, Kompas, Tecnocasa, New Place, Evesta, Digital Broker…), deweloperzy (Archicom, Ronson, Vantage, Dom Development i inni — lista konfigurowalna), TBS jako źródło *wynajmu* (osobny typ).

Interfejs źródła:
```ts
interface Source {
  id: string;
  discover(preset: Preset): AsyncIterable<ListingRef>;   // lista URL-i
  fetchListing(ref: ListingRef): Promise<RawListing>;
  parse(raw: RawListing): Listing;
  isAlive(ref: ListingRef): Promise<AliveStatus>;         // patrz §4
}
```
Zasady: szanuj `robots.txt`, limituj tempo (≈1 req/s na domenę), nie zbieraj danych osobowych (imion, telefonów sprzedających), loguj błędy per źródło i **nigdy nie wywracaj całego runu przez jedno źródło**. Scraping może naruszać regulaminy portali — dodaj wzmiankę w README i trzymaj niską częstotliwość.

---

## 3. Model danych

```ts
type Listing = {
  id: string;               // `${source}:${externalId}`
  fingerprint: string;      // do dedupe między portalami
  source: string; url: string;
  mode: 'sale' | 'rent';
  title: string;
  price: number;            // PLN
  adminFee?: number;        // czynsz administracyjny
  totalMonthly?: number;    // tylko rent: price + adminFee (patrz §9, pułapka)
  pricePerM2: number;
  area: number; rooms: number; roomsSplitPossible?: boolean;
  floor?: number; totalFloors?: number;
  elevator?: boolean | null;       // null = nieznane
  balcony?: boolean | null; dishwasher?: boolean | null;
  furnished?: boolean | null; toRenovate?: boolean | null;
  petsOk?: boolean | null;         // rent
  ownership?: 'wlasnosc' | 'spoldzielcze' | 'tbs' | 'inne' | null;
  market?: 'pierwotny' | 'wtorny';
  district?: string; street?: string; lat?: number; lng?: number;
  flags: ('TBS'|'CESJA'|'ODSTAPIENIE'|'REZERWACJA'|'DO_REMONTU'|'BRAK_CZYNSZU')[];
  seller: 'private' | 'agency' | 'developer';
  firstSeenAt: string; lastSeenAt: string; lastCheckedAt: string;
  status: 'active' | 'unverified' | 'gone';
  priceHistory: { at: string; price: number }[];
};
```

**Deduplikacja:** ten sam lokal pojawia się pod wieloma URL-ami i na wielu portalach (widziałem to nawet w jednym wyniku Otodomu). Klucz: znormalizowana ulica + piętro + area (±0,5 m²) + cena (±2%) + liczba pokoi; przy kolizji zachowaj wszystkie URL-e w `urls[]` i wybierz kanoniczny.

**Ekstrakcja cech z opisu** (regexy PL, gdy portal nie ma pola): `winda`, `zmywark`, `umeblowan|w pełni wyposażon`, `do remontu|generalnego remontu|do odświeżenia`, `balkon|taras|loggia`, `rezerwacja`, `TBS|partycypacj|cesj|odstąpieni`, „1 pokój z możliwością wydzielenia 2".

---

## 4. Dostępność ogłoszeń (wprost prośba użytkownika)

Wyniki wyszukiwania bywają stare (widziałem ogłoszenia z datą aktualizacji sprzed roku i zniknięte oferty, które nadal wisiały w cache wyszukiwarki). Dlatego:
1. Ogłoszenie, którego nie ma na liście z bieżącego runu → `status = unverified`; po **2 kolejnych runach** nieobecności → `gone`.
2. Dla każdego aktywnego ogłoszenia co run wykonaj lekkie sprawdzenie (HEAD/GET): 404/410/przekierowanie na listę/komunikat „ogłoszenie nieaktualne" → `gone`.
3. Pole `lastCheckedAt` i znaczek „sprawdzone X h temu" w UI. Ogłoszenia `unverified` wyszarzone, `gone` ukryte (z toggle'em).
4. Wykryj `REZERWACJA` w tytule i pokaż jako badge (nie wykluczaj).

---

## 5. Scoring (serce aplikacji)

Wszystko w jednym module `lib/scoring.ts` (czysty TS, bez zależności od serwera), uruchamialnym w przeglądarce i w Node. **Wagi, progi i punkty odniesienia z pliku `config/presets.json` + edytowalne w UI (suwaki), przeliczanie na żywo.**

### 5.1 Twarde filtry (wykluczają)
- dzielnice **Nadodrze** i **Ołbin** → pomijane (lista konfigurowalna),
- **strefa wykluczenia wokół ul. Jedności Narodowej**: użytkownik nie chce też ulic stycznych/sąsiadujących z nią, nawet jeśli portal podaje inną dzielnicę. Implementacja: geokoduj oś ul. Jedności Narodowej (odcinek, nie punkt) i wyklucz oferty w buforze `excludeBufferM` od tej linii (domyślnie 500 m, konfigurowalne w UI i w presecie), obok wykluczenia po nazwie dzielnicy. W lejku filtrów pokaż osobno „odpadło przez dzielnicę" i „odpadło przez strefę Jedności Narodowej". Brak współrzędnych → wyklucz tylko po nazwie dzielnicy i dodaj badge „blisko Jedności Narodowej? sprawdź",
- `ownership = tbs` lub flagi TBS/CESJA/ODSTAPIENIE → pomijane w trybie `sale` (to najem, nie własność; TBS Wrocław ostrzega przed sprzedażą mieszkań TBS). W UI toggle „pokaż wykluczone",
- `area < 20` m² (próg konfigurowalny; użytkownik testował też 30),
- **winda obowiązkowa, gdy `floor > 1`**: `elevator === false` → wykluczone; `elevator === null` (nieznane) → **nie wykluczaj**, ale daj badge „winda do weryfikacji" i karę; uwaga: ta reguła wytnie większość kamienic bez windy.

### 5.2 Wynik 0–100
```
score = Σ wᵢ·sᵢ  (suma wag normalizowana do 100)  −  pricePenalty  + bonusy
```
Domyślne wagi (konfigurowalne): lokalizacja 40, powierzchnia 15, pokoje 15, obrzeża 5, bonusy do +20 łącznie.

**Lokalizacja `s_loc` ∈ [0,1]** — ma być wysoka dla opisanych kryteriów, reszta gorzej punktowana, nie odrzucana:
- dystans w linii prostej do Rynku: 1,0 dla ≤ 3 km, spadek logistyczny z punktem środkowym ≈ 4 km (użytkownik chce „do 3–4 km od Rynku"),
- dojazd do **trzech punktów**: ul. Joannitów (uczelnia), Most Grunwaldzki (uczelnia), ul. Zakładowa (adres potwierdzony przez użytkownika jako punkt dojazdów). Czas dojazdu: v1 = odległość prosta × 1,3 / ~15 km/h jako przybliżenie; v2 = GTFS MPK Wrocław (użytkownik ma już symulację opartą o GTFS) lub OSRM/ORS. `s_commute = 1 − clamp((t_śr − 10)/(35 − 10))`, gdzie `t_śr` to średnia (lub max — przełącznik) z trzech punktów,
- bonus za okolicę „Trójkąt Wrocławski" (Traugutta / Kościuszki / Pułaskiego), gdzie użytkownik mieszka i jest mu dobrze,
- `s_loc = 0.35·s_rynek + 0.45·s_commute + 0.20·s_trójkąt` (wagi do ustawienia).

**Obrzeża `s_edge`:** odległość od granicy miasta (poligon granicy Wrocławia z OSM, jednorazowy plik GeoJSON w repo): `min(d_krawędź / 6 km, 1)`. Przełącznik znaku.

**Powierzchnia `s_area`:** `clamp((A − 20)/(60 − 20), 0, 1)` — „im więcej tym lepiej", >20 m².

**Pokoje `s_rooms`:** 1 → 0; 2 → 0,8; 3+ → 1; „1 pokój z możliwością wydzielenia 2" → 0,4. (2+ pokoje to duży plus.)

**Bonusy (punkty dodawane, wagi w UI):** umeblowane +5, do remontu +5 (**oba działają jednocześnie**, bo użytkownik chce je oba premiować), zmywarka +4, balkon/taras +3.

**Kara za cenę (logistyczna, nie odrzuca):** próg `p0 = 300 000 zł` (tryb sale; konfigurowalny, w rent: 3500 zł z czynszem).
```
σ(x) = 1/(1+e^(−x))
pen(p) = 0                                              dla p ≤ p0
pen(p) = Pmax · (σ((p−c)/s) − σ((p0−c)/s)) / (1 − σ((p0−c)/s))   dla p > p0
domyślnie: p0=300 000, c=360 000, s=25 000, Pmax=50
```
Krzywa startuje od zera w progu, rośnie najpierw wolno, potem szybko, i dąży do `Pmax`. Użytkownik zaakceptował tolerancję do ok. 80 tys. ponad próg (380 tys.), ale kara ma być rosnąca, nie ucinająca. Do podglądu w UI: mały wykres krzywej kary i suwaki `c`, `s`, `Pmax`.

**Kary brakujących danych:** `elevator = null` przy `floor>1`: −5; brak współrzędnych: lokalizacja liczona na poziomie dzielnicy (centroid) + badge.

### 5.3 Presety (kilka zestawień rankingowych)
1. `kupno-300k`: tryb sale, p0=300k, powyższe wagi.
2. `kupno-380k-twardy-limit`: te same wagi, ale `Pmax` wyższe i odcięcie > 380k.
3. `wynajem-3500`: tryb rent, próg 3500 zł **łącznie z czynszem administracyjnym**, ≥30 m², dla 2 osób → preferuj 2 oddzielne pokoje, winda, balkon (bonus), zmywarka (bonus), **zwierzęta terrarystyczne: filtr „akceptuje zwierzęta" lub „terrarium OK" → badge + zapytaj właściciela** (nie wykluczaj ofert z „bez zwierząt", tylko oznacz).
Preset = JSON (filtry + wagi + próg + sortowanie); użytkownik może zapisać własne (localStorage + eksport JSON).

---

## 6. UI

- **Ranking:** tabela sortowalna (score, cena, zł/m², m², pokoje, piętro, winda, dzielnica, wiek ogłoszenia, status dostępności), panel „dlaczego taki wynik" (rozbicie punktów na składniki), badge'e (REZERWACJA, brak windy do weryfikacji, do remontu, umeblowane, kamienica), link do oryginału (jeden z wymaganych atrybutów), kolumna „cena zmieniona" ze strzałką.
- **Mapa:** Leaflet + kafelki OSM; markery kolorowane wg score; warstwa **rozkładu ceny za m²** (heksagonalna lub siatka, mediana w komórce, minimum N ofert w komórce); punkty odniesienia (Rynek, Joannitów, Most Grunwaldzki, Zakładowa, Trójkąt) + okręgi 3 i 4 km od Rynku.
- **Historia:** mediana zł/m² per dzielnica w czasie, liczba aktywnych ofert, nowe vs zniknięte, historia ceny pojedynczego ogłoszenia, czas do zniknięcia ogłoszenia (proxy płynności rynku). Recharts.
- **Analiza / ML (M4):** patrz §8.
- **Dodaj link:** patrz §7.
- Mobile-first (użytkownik używa głównie telefonu), tryb ciemny.

---

## 7. Facebook i ręczne ogłoszenia

Facebooka nie scrapujemy. Zamiast tego `/dodaj`: użytkownik wkleja URL (dowolny: FB, Marketplace, strona agencji, deweloper) i/lub wypełnia formularz (cena, m², pokoje, piętro, winda, adres). Aplikacja próbuje pobrać metadane OpenGraph/JSON-LD; gdy się nie da, zostaje formularz. Wpis dostaje `source = 'manual'` i przechodzi przez ten sam scoring i sprawdzanie dostępności (tylko HEAD). Publiczne grupy FB o wynajmie/sprzedaży można podlinkować w UI jako „skróty do ręcznego przejrzenia".

---

## 8. ML (M4, opcjonalnie, nie blokuje deployu)

- **Model hedoniczny cen:** `log(cena/m²) ~ dzielnica/lokalizacja, area, rooms, floor, elevator, rynek, rok/typ budynku, stan`. Start: regresja grzbietowa; potem gradient boosting (LightGBM w Pythonie w Actions lub `ml-random-forest` w JS). Wynik: `predictedPricePerM2`, `residual` → lista **„okazji"** (najbardziej poniżej modelu) z przedziałem niepewności.
- **Uczciwość:** próbka jest mała i ogłoszeniowa (ceny ofertowe, nie transakcyjne), więc pokazuj R²/MAE na walidacji krzyżowej i ostrzeżenie. Nie używaj modelu do filtrowania, tylko jako dodatkowy sygnał/kolumnę.
- **Opcjonalnie:** prognoza czasu zniknięcia ogłoszenia, wykrywanie anomalii cenowych (duplikaty z inną ceną).

---

## 9. Lekcje z dotychczasowego researchu (uwzględnij w testach)

- **Czynsz nie podany ≠ 0.** Oferta „3000 zł" okazała się 4000 zł łącznie, bo czynsz był poza tytułem. Jeśli `adminFee` brak → flaga `BRAK_CZYNSZU`, `totalMonthly` nieznane, ostrzeżenie w UI, nie traktuj ceny jako sumy.
- „Legalne odstąpienie umowy TBS" / „cesja partycypacji" to **nie zakup własności** (najem w TBS Wrocław bez możliwości wykupu, partycypacja waloryzowana). Filtruj i oznaczaj.
- Wyniki wyszukiwania i cache wyszukiwarek zawierają stare oferty → sprawdzaj dostępność (§4).
- Ta sama oferta pod dwoma URL-ami w jednym wyniku → dedupe (§3).
- Tytuł ogłoszenia może przeczyć polu (np. „kawalerka z możliwością wydzielenia 2 pokoju" przy `rooms=2`) → heurystyka i badge.
- Region: przy 300 tys. zł oferty ≥30 m² w dobrej lokalizacji praktycznie nie istnieją; przy ~380 tys. są głównie kamienice do remontu bez windy — a reguła windy je wytnie. UI powinno pokazywać **ile ofert odpada przez który filtr** (lejek), żeby użytkownik widział, który próg decyduje.

---

## 10. Testy i dane startowe

- Fixtury HTML/JSON zapisane z każdego źródła (`scraper/__fixtures__/`), testy parserów (Vitest) uruchamiane bez sieci.
- Testy jednostkowe scoringu: krzywa kary (monotoniczność, `pen(p0)=0`, asymptota `Pmax`), filtry (Nadodrze/Ołbin, winda, TBS), pokoje, lokalizacja.
- Testy „złote": poniższe oferty z researchu powinny przejść parser i mieć sensowny ranking (sprawdź, czy nadal aktywne):

| Ulica / dzielnica | Cena | m² | Pokoje | Uwaga |
|---|---|---|---|---|
| Lotnicza, Przedmieście Świdnickie | 379 000 | 36,36 | 2 | „z potencjałem", winda do weryfikacji |
| Żytnia, Przedmieście Świdnickie | 370 000 | 35,41 | 2? | tytuł: kawalerka z możliwością wydzielenia 2 pokoju, do remontu |
| Miernicza, Przedmieście Oławskie | 369 000 | 32 | 1 | 5. piętro |
| Jedności Narodowej, Nadodrze | 369 000 | 38,91 | 2 | **wykluczone dzielnicą**, tytuł „REZERWACJA" |
| Ołbińska, Nadodrze | 349 000 | 33,89 | 1 | **wykluczone dzielnicą** |
| Świstackiego, Przedmieście Oławskie | 150 000 | 36 | 1 | **wykluczone: TBS / odstąpienie** |

---

## 11. Milestone'y z kryteriami akceptacji

**M0 — szkielet i deploy (od razu):** monorepo (`apps/web`, `scraper`, `packages/scoring`), Next.js na Vercel, Neon podpięty, `config/presets.json`, seedowe dane z §10, strona rankingu działa na seedzie. *Akceptacja: publiczny URL Vercel pokazuje ranking na danych seedowych.*

**M1 — scraping MVP:** Otodom + OLX + Domiporta, geokodowanie z cache, dedupe, sprawdzanie dostępności, workflow Actions (cron + `workflow_dispatch`). *Akceptacja: run kończy się < 15 min, wyniki w bazie, błąd jednego źródła nie przerywa reszty.*

**M2 — scoring i UI:** pełny scoring z §5, suwaki wag, presety, lejek filtrów, panel „dlaczego taki wynik", mapa z markerami i warstwą zł/m².

**M3 — historia i kolejne źródła:** wykresy historyczne, kolejne portale, strony biur i deweloperów, `/dodaj`.

**M4 — ML:** model hedoniczny + lista okazji + metryki jakości.

---

## 12. Checklist deployu

1. Repo GitHub; sekrety: `DATABASE_URL`, (opcjonalnie) `ORS_API_KEY`.
2. `vercel link`, integracja Neon z Marketplace, zmienne środowiskowe w Vercelu.
3. Migracje bazy (`drizzle` lub `prisma`; wybierz jedno) uruchamiane w CI.
4. Workflow `.github/workflows/scrape.yml`: cron co 6 h + ręczne uruchomienie, `timeout-minutes`, upload logów jako artefakt.
5. README: jak dodać nowe źródło, jak edytować presety, uwaga o regulaminach portali i limitach.
6. Zweryfikuj **aktualne** limity free tier (Vercel, Neon, Actions) i wpisz je do README.

---

## 13. Otwarte pytania do użytkownika (zapytaj przy pierwszej okazji)

- „Zakładowa": użytkownik potwierdził, że ul. Zakładowa (Wrocław) jako punkt dojazdów jest OK. Dopytaj tylko o numer budynku, jeśli geokodowanie ulicy da za duży rozrzut.
- Promień strefy wykluczenia wokół ul. Jedności Narodowej (domyślnie 500 m) — czy wystarczy.
- Potwierdzenie interpretacji „obrzerza 0" (odległość od granicy miasta, im dalej od obrzeży tym lepiej).
- Co oznaczało „Andresole odpadają" w jego wiadomości (portal Adresowo? inne ogłoszenia?).
- Czy tryb **wynajmu** ma być w v1, czy tylko kupno.
