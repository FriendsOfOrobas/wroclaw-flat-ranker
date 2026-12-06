'use client';
import { useMemo, useState } from 'react';
import { distM } from '@/lib/geo';
import { rank, REF_POINTS, scoreColor, type Scored } from '@/lib/scoring';
import type { Listing } from '@/lib/types';
import { useConfig } from '@/lib/useConfig';

type Axis = { explained: number; top: { name: string; w: number }[] };
type Get = (l: Scored, i: number) => number | undefined;

const W = 560, H = 340, M = { l: 58, r: 14, t: 12, b: 42 };
const num = (n: number) => n.toLocaleString('pl-PL', { maximumFractionDigits: 1 });
const ticks = (lo: number, hi: number) => {
  const raw = (hi - lo) / 5, p = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(+v.toFixed(6));
  return out;
};
const rynekKm = (l: Listing) => (l.lat != null && l.lng != null ? distM([l.lat, l.lng], REF_POINTS.rynek) / 1000 : undefined);
const axisText = (a: Axis) => `${Math.round(a.explained * 100)}% zmienności; najwięcej waży: ${a.top.map((t) => `${t.name} ${t.w > 0 ? '↑' : '↓'}`).join(', ')}`;

function Scatter({ title, note, rows, x, y, xLabel, yLabel, ticksOn = true }: {
  title: string; note: string; rows: Scored[]; x: Get; y: Get; xLabel: string; yLabel: string; ticksOn?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = rows.flatMap((l, i) => { const a = x(l, i), b = y(l, i); return a != null && b != null ? [{ l, a, b }] : []; })
    .sort((p, q) => p.l.score - q.l.score); // best on top
  const [x0, x1] = [Math.min(...pts.map((p) => p.a)), Math.max(...pts.map((p) => p.a))];
  const [y0, y1] = [Math.min(...pts.map((p) => p.b)), Math.max(...pts.map((p) => p.b))];
  const px = (v: number) => M.l + ((v - x0) / (x1 - x0 || 1)) * (W - M.l - M.r);
  const py = (v: number) => H - M.b - ((v - y0) / (y1 - y0 || 1)) * (H - M.t - M.b);
  const h = hover != null ? pts[hover] : null;

  return (
    <figure className="chart">
      <figcaption><b>{title}</b><small>{note}</small></figcaption>
      <div className="plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${pts.length} mieszkań`}>
          {ticksOn && ticks(x0, x1).map((t) => <g key={`x${t}`}><line x1={px(t)} x2={px(t)} y1={M.t} y2={H - M.b} /><text x={px(t)} y={H - M.b + 16} textAnchor="middle">{num(t)}</text></g>)}
          {ticksOn && ticks(y0, y1).map((t) => <g key={`y${t}`}><line x1={M.l} x2={W - M.r} y1={py(t)} y2={py(t)} /><text x={M.l - 6} y={py(t) + 4} textAnchor="end">{num(t)}</text></g>)}
          <text x={(M.l + W - M.r) / 2} y={H - 6} textAnchor="middle" className="axis">{xLabel}</text>
          <text transform={`translate(14 ${(M.t + H - M.b) / 2}) rotate(-90)`} textAnchor="middle" className="axis">{yLabel}</text>
          {pts.map((p, k) => (
            <circle key={p.l.id} cx={px(p.a)} cy={py(p.b)} r={k === hover ? 7 : 4.5} fill={p.l.excludedBy ? 'var(--muted)' : scoreColor(p.l.score)}
              onMouseEnter={() => setHover(k)} onClick={() => window.open(p.l.urls[0], '_blank', 'noopener')} />
          ))}
        </svg>
        {h && (
          <div className="tip" style={{ left: `${(px(h.a) / W) * 100}%`, top: `${(py(h.b) / H) * 100}%` }}>
            <b>{h.l.street ?? 'ulica nieznana'}</b>, {h.l.district}<br />
            {num(h.l.price)} zł · {num(h.l.area)} m² · {h.l.rooms} pok. · wynik {h.l.score.toFixed(0)}
            <small>kliknij kropkę, żeby otworzyć ogłoszenie</small>
          </div>
        )}
      </div>
    </figure>
  );
}

export function Charts({ listings, pca, tsne, axes }: { listings: Listing[]; pca: number[][]; tsne: number[][]; axes: Axis[] }) {
  const [config] = useConfig();
  // Re-score with the viewer's own settings, keeping server order so embedding rows line up.
  const rows = useMemo(() => {
    const { kept, excluded } = rank(listings, config);
    const byId = new Map([...kept, ...excluded].map((s) => [s.id, s]));
    return listings.map((l) => byId.get(l.id)!);
  }, [listings, config]);

  return (
    <>
      <p className="legend">{rows.length} mieszkań z rankingu. Kolor kropki to wynik:
        {[20, 40, 60, 80].map((s) => <span key={s}><i style={{ background: scoreColor(s) }} />{s}</span>)}
        <span><i style={{ background: 'var(--muted)' }} />odrzucone przez twoje filtry</span>
      </p>
      <div className="charts">
        <Scatter title="Cena a metraż" note="Kropki pod resztą to tanio jak na swoją wielkość." rows={rows}
          x={(l) => l.area} y={(l) => l.price / 1000} xLabel="metraż (m²)" yLabel="cena (tys. zł)" />
        <Scatter title="Cena za m² a odległość od Rynku" note="Im dalej od centrum, tym zwykle taniej za metr." rows={rows}
          x={rynekKm} y={(l) => l.pricePerM2} xLabel="odległość od Rynku (km)" yLabel="zł/m²" />
        <Scatter title="Cena za m² a rok budowy" note="Tylko ogłoszenia z podanym rokiem budowy." rows={rows}
          x={(l) => l.buildYear} y={(l) => l.pricePerM2} xLabel="rok budowy" yLabel="zł/m²" />
        <Scatter title="PCA: mapa podobieństwa (liniowa)" note={`Oś X: ${axisText(axes[0])}. Oś Y: ${axisText(axes[1])}.`} rows={rows}
          x={(_, i) => pca[i][0]} y={(_, i) => pca[i][1]} xLabel="składowa 1" yLabel="składowa 2" ticksOn={false} />
        <Scatter title="t-SNE: grupy podobnych mieszkań" note="Bliskie kropki to podobne mieszkania (cena, metraż, piętro, lokalizacja, rok). Odległości między grupami nic nie znaczą." rows={rows}
          x={(_, i) => tsne[i][0]} y={(_, i) => tsne[i][1]} xLabel="" yLabel="" ticksOn={false} />
      </div>
    </>
  );
}
