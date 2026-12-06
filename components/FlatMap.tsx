'use client';
import 'leaflet/dist/leaflet.css';
import { useMemo, useState } from 'react';
import { Circle, CircleMarker, MapContainer, Popup, Rectangle, TileLayer, Tooltip } from 'react-leaflet';
import { rank, REF_POINTS } from '@/lib/scoring';
import type { Listing } from '@/lib/types';
import { useConfig } from '@/lib/useConfig';

const CELL = 0.006; // ~670 m lat × ~420 m lng
const MIN_N = 3;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const scoreColor = (s: number) => `hsl(${Math.max(0, Math.min(120, s * 1.4))}, 80%, 45%)`;

export default function FlatMap({ listings }: { listings: Listing[] }) {
  const [config] = useConfig();
  const [grid, setGrid] = useState(false);
  const { kept } = useMemo(() => rank(listings, config), [listings, config]);

  const cells = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const l of listings) if (l.lat != null && l.lng != null) {
      const k = `${Math.floor(l.lat / CELL)},${Math.floor(l.lng / CELL)}`;
      m.set(k, [...(m.get(k) ?? []), l.pricePerM2]);
    }
    const all = [...m.values()].filter((v) => v.length >= MIN_N).map(median);
    const lo = Math.min(...all), hi = Math.max(...all);
    return [...m].filter(([, v]) => v.length >= MIN_N).map(([k, v]) => {
      const [i, j] = k.split(',').map(Number), med = median(v);
      return { i, j, med, n: v.length, t: hi > lo ? (med - lo) / (hi - lo) : 0.5 };
    });
  }, [listings]);

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <label><input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} /> warstwa mediany zł/m² (min. {MIN_N} ogłoszenia w kratce)</label>
        <span className="muted">{kept.length} w rankingu · kolor = wynik (punktacja z ustawień rankingu)</span>
      </div>
      <MapContainer id="map" center={REF_POINTS.rynek} zoom={13}>
        <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {grid && cells.map((c) => (
          <Rectangle key={`${c.i},${c.j}`} bounds={[[c.i * CELL, c.j * CELL], [(c.i + 1) * CELL, (c.j + 1) * CELL]]}
            pathOptions={{ weight: 0, fillOpacity: 0.35, fillColor: `hsl(${(1 - c.t) * 120}, 80%, 45%)` }}>
            <Tooltip>{c.med.toLocaleString('pl-PL')} zł/m² (n={c.n})</Tooltip>
          </Rectangle>
        ))}
        {[3000, 4000].map((r) => <Circle key={r} center={REF_POINTS.rynek} radius={r} pathOptions={{ weight: 1, dashArray: '4', fill: false }} />)}
        {Object.entries(REF_POINTS).map(([n, p]) => (
          <CircleMarker key={n} center={p} radius={6} pathOptions={{ color: '#000', fillColor: '#fff', fillOpacity: 1 }}><Tooltip>{n}</Tooltip></CircleMarker>
        ))}
        {kept.map((l) => (
          <CircleMarker key={l.id} center={[l.lat!, l.lng!]} radius={7} pathOptions={{ color: scoreColor(l.score), fillOpacity: 0.8, opacity: l.status === 'active' ? 1 : 0.4 }}>
            <Popup>
              <b>{l.score.toFixed(0)} pkt</b> · {l.price.toLocaleString('pl-PL')} zł · {l.area} m² · {l.rooms} pok.<br />
              {l.street}, {l.district}<br />
              {l.urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>{new URL(u).hostname.replace('www.', '')}</a>)}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </>
  );
}
