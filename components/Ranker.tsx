'use client';
import { useMemo, useState } from 'react';
import { FILTERS, PRESETS, rank, scoreColor, type Config, type Scored } from '@/lib/scoring';
import type { Listing } from '@/lib/types';
import { useConfig } from '@/lib/useConfig';

const SLIDERS: [keyof Config, string, number, number, number][] = [
  ['p0', 'Cena bez kary (p0)', 200000, 450000, 5000],
  ['c', 'Środek krzywej kary (c)', 250000, 450000, 5000],
  ['s', 'Stromość (s)', 5000, 60000, 1000],
  ['pMax', 'Maks. kara', 0, 100, 1],
  ['wLoc', 'Waga: lokalizacja', 0, 60, 1],
  ['wArea', 'Waga: metraż', 0, 40, 1],
  ['wRooms', 'Waga: pokoje', 0, 40, 1],
  ['wEdge', 'Waga: odległość od granicy', 0, 20, 1],
  ['minArea', 'Min. metraż', 0, 50, 1],
  ['bonusFurnished', 'Bonus: umeblowane', 0, 10, 1],
  ['bonusRenovate', 'Bonus: do remontu', 0, 10, 1],
  ['bonusDishwasher', 'Bonus: zmywarka', 0, 10, 1],
  ['bonusBalcony', 'Bonus: balkon', 0, 10, 1],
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

  return (
    <>
      <details className="panel">
        <summary><b>Ustawienia punktacji</b> <span className="muted">preset, wagi, kary i bonusy</span></summary>
        <div className="row" style={{ margin: '8px 0' }}>
          <select value="" onChange={(e) => e.target.value && setConfig(PRESETS[e.target.value])} aria-label="Preset">
            <option value="">Wczytaj preset…</option>
            {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <button onClick={exportJson}>Eksport JSON</button>
          <label><input type="checkbox" checked={config.commute === 'max'} onChange={(e) => set('commute', e.target.checked ? 'max' : 'avg')} /> dojazd: najgorszy z 3 punktów</label>
          <label><input type="checkbox" checked={config.edgeSign > 0} onChange={(e) => set('edgeSign', e.target.checked ? 1 : -1)} /> dalej od granicy = lepiej</label>
          <label><input type="checkbox" checked={config.excludeJN} onChange={(e) => set('excludeJN', e.target.checked)} /> wyklucz strefę Jedności Narodowej</label>
          <label>twardy limit ceny <input type="number" step={5000} style={{ width: 100 }} value={config.hardMax ?? ''} onChange={(e) => set('hardMax', e.target.value ? Number(e.target.value) : null)} /></label>
        </div>
        <div className="controls">
          {SLIDERS.map(([k, label, min, max, step]) => (
            <label key={k}>
              {label}: <b>{(config[k] as number).toLocaleString('pl-PL')}</b>
              <input type="range" min={min} max={max} step={step} value={config[k] as number} onChange={(e) => set(k, Number(e.target.value))} />
            </label>
          ))}
        </div>
      </details>

      <div className="panel funnel">
        <span className="big"><b>{kept.length}</b> z {visible.length} mieszkań spełnia warunki</span>
        <span className="muted">Odpadły przez:</span>
        {FILTERS.filter((f) => funnel[f]).map((f) => <span key={f} className="chip">{f} <b>{funnel[f]}</b></span>)}
      </div>

      <div className="row sort" style={{ marginBottom: 8 }}>
        <span className="muted">Sortuj:</span> {SORTS.map(([n], i) => <button key={n} className={i === sort ? 'on' : ''} onClick={() => setSort(i)}>{n}</button>)}
        <label><input type="checkbox" checked={showExcluded} onChange={(e) => setShowExcluded(e.target.checked)} /> pokaż odrzucone</label>
        <label><input type="checkbox" checked={showGone} onChange={(e) => setShowGone(e.target.checked)} /> pokaż nieaktualne</label>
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
    </>
  );
}
