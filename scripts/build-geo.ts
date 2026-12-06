// One-off: builds config/geo.json (reference points, city boundary, Jedności Narodowej exclusion zone) from OSM.
import { writeFileSync } from 'node:fs';

const UA = 'wroclaw-flat-ranker/0.1 (github.com/FriendsOfOrobas)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function nominatim(q: string, extra = '') {
  await sleep(1100); // Nominatim policy: max 1 req/s
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}${extra}`, { headers: { 'User-Agent': UA } });
  const [hit] = await r.json();
  if (!hit) throw new Error(`nominatim: no result for ${q}`);
  return hit;
}
const pt = async (q: string) => { const h = await nominatim(q); return [+h.lat, +h.lon] as [number, number]; };

const refs = {
  rynek: await pt('Rynek, Wrocław'),
  joannitow: await pt('Joannitów, Wrocław'),
  mostGrunwaldzki: await pt('Most Grunwaldzki, Wrocław'),
  zakladowa: await pt('Zakładowa, Wrocław'),
};
const tri = await Promise.all(['Traugutta, Wrocław', 'Kościuszki, Wrocław', 'Pułaskiego, Wrocław'].map(pt));
const trojkat: [number, number] = [tri.reduce((s, p) => s + p[0], 0) / 3, tri.reduce((s, p) => s + p[1], 0) / 3];

const city = await nominatim('Wrocław', '&polygon_geojson=1&polygon_threshold=0.0005&featuretype=city');
const g = city.geojson;
const ring: [number, number][] = (g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.sort((a: any, b: any) => b[0].length - a[0].length)[0][0])
  .map(([lng, lat]: number[]) => [lat, lng]);

// Street graph around Jedności Narodowej: intersections = OSM nodes shared by >= 2 road ways.
const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|primary_link|secondary_link|tertiary_link';
const q = `[out:json][timeout:90];way["highway"~"^(${ROADS})$"](51.105,16.995,51.145,17.075);out geom;`;
const ov = await (await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'User-Agent': UA } })).json();
type Way = { id: number; nodes: number[]; geometry: { lat: number; lon: number }[]; tags: { name?: string } };
const ways: Way[] = ov.elements;
const useCount = new Map<number, number>();
for (const w of ways) for (const n of new Set(w.nodes)) useCount.set(n, (useCount.get(n) ?? 0) + 1);
const coord = new Map<number, [number, number]>();
for (const w of ways) w.nodes.forEach((n, i) => coord.set(n, [w.geometry[i].lat, w.geometry[i].lon]));

// Split ways into edges between intersections (or way ends).
type Edge = { a: number; b: number; name?: string; path: [number, number][] };
const edges: Edge[] = [];
for (const w of ways) {
  let start = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (i === w.nodes.length - 1 || (useCount.get(w.nodes[i]) ?? 0) > 1) {
      edges.push({ a: w.nodes[start], b: w.nodes[i], name: w.tags.name, path: w.nodes.slice(start, i + 1).map((n) => coord.get(n)!) });
      start = i;
    }
  }
}
const adj = new Map<number, Edge[]>();
for (const e of edges) for (const n of [e.a, e.b]) adj.set(n, [...(adj.get(n) ?? []), e]);

// BFS: hop 0 = every intersection on Jedności Narodowej; walk 2 intersections away from it.
const HOPS = 2;
const isJN = (e: Edge) => /Jedności Narodowej/i.test(e.name ?? '');
const depth = new Map<number, number>();
const excluded = new Set<Edge>(edges.filter(isJN));
for (const e of excluded) { depth.set(e.a, 0); depth.set(e.b, 0); }
let frontier = [...depth.keys()];
for (let d = 1; d <= HOPS; d++) {
  const next: number[] = [];
  for (const n of frontier) for (const e of adj.get(n) ?? []) {
    excluded.add(e);
    const m = e.a === n ? e.b : e.a;
    if (!depth.has(m)) { depth.set(m, d); next.push(m); }
  }
  frontier = next;
}
const exclusion = [...excluded].map((e) => ({ name: e.name ?? null, path: e.path.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]) }));
if (!exclusion.some((e) => /Jedności/.test(e.name ?? ''))) throw new Error('Jedności Narodowej not found in Overpass result');

writeFileSync('config/geo.json', JSON.stringify({ refs: { ...refs, trojkat }, boundary: ring.map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]), exclusion, exclusionHops: HOPS }));
console.log('refs', refs, 'trojkat', trojkat, 'boundary pts', ring.length, 'exclusion edges', exclusion.length, 'streets', [...new Set(exclusion.map((e) => e.name))].join(', '));
