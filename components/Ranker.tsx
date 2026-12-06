'use client';
import { useMemo, useState } from 'react';
import { DEFAULT_CONFIG, FILTERS, PRESETS, rank, scoreColor, type Config, type Scored } from '@/lib/scoring';
import type { Listing } from '@/lib/types';
import { useConfig } from '@/lib/useConfig';

type Slider = [keyof Config, string, number, number, number, ((v: number) => string)?];
const tys = (v: number) => `${v / 1000} tys. zł`;
const WEIGHTS: Slider[] = [
  ['wLoc', 'Lokalizacja i dojazd', 0, 60, 1],
  ['wArea', 'Metraż', 0, 40, 1],
  ['wRooms', 'Liczba pokoi', 0, 40, 1],
  ['wEdge', 'Odległość od granicy miasta', 0, 20, 1],
];
const PRICE: Slider[] = [
  ['p0', 'Bez kary do', 200000, 450000, 5000, tys],
  ['pMax', 'Kara dla najdroższych (pkt)', 0, 100, 1],
];
const CURVE: Slider[] = [
  ['c', 'Kara rośnie najszybciej przy', 250000, 450000, 5000, tys],
  ['s', 'Jak łagodnie rośnie', 5000, 60000, 1000, tys],
];
const BONUSES: Slider[] = [
  ['bonusBalcony', 'Balkon', 0, 10, 1],
  ['bonusDishwasher', 'Zmywarka', 0, 10, 1],
  ['bonusFurnished', 'Umeblowane', 0, 10, 1],
  ['bonusRenovate', 'Do remontu', 0, 10, 1],
];
const SORTS: [string, (a: Scored, b: Scored) => number][] = [
  ['wynik', (a, b) => b.score - a.score],
  ['cena', (a, b) => a.price - b.price],
  ['zł/m²', (a, b) => a.pricePerM2 - b.pricePerM2],
  ['metraż', (a, b) => b.area - a.area],
  ['najnowsze', (a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt)],
];
const zl = (n: number) => `${n.toLocaleString('pl-PL')} zł`;
const num = (n: number) => n.toLocaleString('pl-PL', { maximumFractionDigits: 1 });
const floorText = (l: Scored) => (l.floor == null ? 'piętro ?' : l.floor === 0 ? 'parter' : `piętro ${l.floor}`) + (l.totalFloors ? ` z ${l.totalFloors}` : '');
const BADGE_TEXT: Record<string, string> = { 'winda?': 'brak info o windzie' };
const ago = (iso: string) => {
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  return h < 1 ? 'przed chwilą' : h < 48 ? `${Math.round(h)} h temu` : `${Math.round(h / 24)} dni temu`;
};

export function Ranker({ listings }: { listings: Listing[] }) {
  const [config, setConfig] = useConfig();
  const [sort, setSort] = useState(0);
  const [showGone, setShowGone] = useState(false);
  const [showExcluded, setShowExcluded] = useState(false);

  const visible = useMemo(() => listings.filter((l) => showGone || l.status !== 'gone'), [listings, showGone]);
  const { kept, excluded, funnel } = useMemo(() => rank(visible, config), [visible, config]);
  const rows = useMemo(() => [...(showExcluded ? [...kept, ...excluded] : kept)].sort(SORTS[sort][1]), [kept, excluded, showExcluded, sort]);
  const set = (k: keyof Config, v: unknown) => setConfig({ ...config, [k]: v });

  const exportJson = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }));
    a.download = 'preset.json';
    a.click();
  };

  const sliders = (rows: Slider[]) => rows.map(([k, label, min, max, step, fmt]) => (
    <label key={k} className="slider">
      <span>{label}<b>{fmt ? fmt(config[k] as number) : (config[k] as number)}</b></span>
      <input type="range" min={min} max={max} step={step} value={config[k] as number} onChange={(e) => set(k, Number(e.target.value))} />
    </label>
  ));

  return (
    <div className="layout">
      <aside className="filters">
        <fieldset className="basic">
          <legend>Filtry</legend>
          <label className="slider">
            <span>Cena maks.</span>
            <input type="number" step={5000} placeholder="bez limitu" value={config.hardMax ?? ''} onChange={(e) => set('hardMax', e.target.value ? Number(e.target.value) : null)} />
          </label>
          {sliders([['minArea', 'Metraż min.', 0, 50, 1, (v) => `${v} m²`]])}
          <label><input type="checkbox" checked={config.excludeJN} onChange={(e) => set('excludeJN', e.target.checked)} /> bez okolic ul. Jedności Narodowej</label>
          <label><input type="checkbox" checked={!showGone} onChange={(e) => setShowGone(!e.target.checked)} /> tylko aktualne ogłoszenia</label>
          <label><input type="checkbox" checked={showExcluded} onChange={(e) => setShowExcluded(e.target.checked)} /> pokaż też odrzucone (szare)</label>
        </fieldset>

        <details className="adv">
        <summary>Zaawansowane: wagi, kara za cenę, bonusy</summary>
        <fieldset>
          <legend>Co jest dla ciebie ważne</legend>
          <p className="hint">Im dalej w prawo, tym bardziej liczy się w wyniku.</p>
          {sliders(WEIGHTS)}
          <label><input type="checkbox" checked={config.edgeSign > 0} onChange={(e) => set('edgeSign', e.target.checked ? 1 : -1)} /> wolę dalej od granicy miasta</label>
          <label className="slider">
            <span>Dojazd liczony jako</span>
            <select value={config.commute} onChange={(e) => set('commute', e.target.value)}>
              <option value="avg">średnia z 3 miejsc</option>
              <option value="max">najdłuższy z 3 miejsc</option>
            </select>
          </label>
        </fieldset>

        <fieldset>
          <legend>Cena</legend>
          <p className="hint">Droższe mieszkania tracą punkty.</p>
          {sliders(PRICE)}
          <details>
            <summary className="hint">Kształt krzywej kary</summary>
            {sliders(CURVE)}
          </details>
        </fieldset>

        <fieldset>
          <legend>Bonusy (pkt)</legend>
          {sliders(BONUSES)}
        </fieldset>

        <div className="row">
          <select value="" onChange={(e) => e.target.value && setConfig(PRESETS[e.target.value])} aria-label="Preset">
            <option value="">Wczytaj preset…</option>
            {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <button onClick={() => setConfig(DEFAULT_CONFIG)}>Przywróć domyślne</button>
          <button onClick={exportJson}>Zapisz jako JSON</button>
        </div>
        </details>
      </aside>

      <section>
      <div className="panel funnel">
        <span className="big"><b>{kept.length}</b> z {visible.length} mieszkań spełnia warunki</span>
        <span className="muted">Odpadły przez:</span>
        {FILTERS.filter((f) => funnel[f]).map((f) => <span key={f} className="chip">{f} <b>{funnel[f]}</b></span>)}
      </div>

      <div className="row sort" style={{ marginBottom: 8 }}>
        <span className="muted">Sortuj:</span> {SORTS.map(([n], i) => <button key={n} className={i === sort ? 'on' : ''} onClick={() => setSort(i)}>{n}</button>)}
      </div>

      <div className="list">
        {rows.map((l) => {
          const loc = l.parts.find((p) => p.label === 'Lokalizacja');
          return (
            <article key={l.id} className={`card ${l.status}`}>
              <div className="head">
                <span className="score" style={{ background: l.excludedBy ? 'var(--muted)' : scoreColor(l.score) }} title="wynik">{l.excludedBy ? '✕' : l.score.toFixed(0)}</span>
                <div className="addr">
                  <a href={l.urls[0]} target="_blank" rel="noreferrer" title={l.title}>{l.street ?? 'ulica nieznana'}</a>
                  <small>{l.district ?? 'dzielnica nieznana'}{loc ? `. ${loc.detail}` : ''}</small>
                </div>
              </div>
              <div className="stats">
                <div><b>{zl(l.price)}</b><small>{num(l.pricePerM2)} zł/m²</small></div>
                <div><b>{num(l.area)} m²</b><small>{l.rooms} pok.</small></div>
                <div><b>{floorText(l).replace('piętro ', '')}</b><small>piętro</small></div>
              </div>
              {(l.excludedBy || l.badges.length > 0) && (
                <div className="badges">
                  {l.excludedBy && <span className="badge red">odrzucone: {l.excludedBy}</span>}
                  {l.badges.map((b) => <span key={b} className={`badge ${b === 'REZERWACJA' ? 'red' : ''}`}>{BADGE_TEXT[b] ?? b}</span>)}
                </div>
              )}
              {l.parts.length > 0 && (
                <div className="parts" aria-label="Skąd wynik">
                  {l.parts.filter((p) => Math.abs(p.value) >= 0.5).map((p) => (
                    <span key={p.label} className={p.value < 0 ? 'neg' : ''} title={p.detail}>{p.label} {p.value > 0 ? '+' : '−'}{Math.abs(p.value).toFixed(0)}</span>
                  ))}
                </div>
              )}
              <footer>
                {l.urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer">{new URL(u).hostname.replace('www.', '')}</a>)}
                <span className="muted">dodane {ago(l.firstSeenAt)}</span>
                {l.priceHistory.length > 1 && <span className="muted">było {zl(l.priceHistory[0].price)}</span>}
              </footer>
            </article>
          );
        })}
      </div>
      </section>
    </div>
  );
}
