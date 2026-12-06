import geo from '../config/geo.json';
import presets from '../config/presets.json';
import { distM, distToPolylineM, insidePolygon, type LatLng } from './geo';
import type { Listing } from './types';

export type Config = Omit<(typeof presets)['kupno-300k'], 'hardMax' | 'commute'> & { hardMax: number | null; commute: 'avg' | 'max' };
export const PRESETS = presets as unknown as Record<string, Config>;
export const DEFAULT_CONFIG = PRESETS['kupno-300k'];

const refs = geo.refs as unknown as Record<string, LatLng>;
const boundary = geo.boundary as unknown as LatLng[];
const exclusion = geo.exclusion as unknown as { name: string | null; path: LatLng[] }[];
const exclusionNames = new Set(exclusion.flatMap((e) => (e.name ? [norm(e.name)] : [])));
export const REF_POINTS = refs;
export const COMMUTE_POINTS: LatLng[] = [refs.joannitow, refs.mostGrunwaldzki, refs.zakladowa];

// Red (0) → green (≥85); shared by list and map so the same score reads the same color.
export const scoreColor = (s: number) => `hsl(${Math.max(0, Math.min(120, s * 1.4))}, 65%, 38%)`;

export const FILTERS = ['brak współrzędnych', 'dzielnica', 'strefa Jedności Narodowej', 'TBS/cesja/odstąpienie', 'nie mieszkanie / błędne dane', 'metraż', 'piętro bez windy', 'twardy limit ceny'] as const;
export type FilterName = (typeof FILTERS)[number];

export type Part = { label: string; value: number; detail: string };
export type Scored = Listing & { score: number; parts: Part[]; excludedBy: FilterName | null; badges: string[] };

function norm(s = '') {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/^(ul\.|al\.|pl\.|ulica|aleja)\s*/, '').trim();
}
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sigma = (x: number) => 1 / (1 + Math.exp(-x));

/** Logistic price penalty: 0 at p0, monotonic, asymptote pMax. */
export function pricePenalty(p: number, c: Pick<Config, 'p0' | 'c' | 's' | 'pMax'>) {
  if (p <= c.p0) return 0;
  const base = sigma((c.p0 - c.c) / c.s);
  return (c.pMax * (sigma((p - c.c) / c.s) - base)) / (1 - base);
}

export const commuteMin = (km: number) => (km * 1.3 * 60) / 15; // bike 15 km/h, detour 1.3

export function inJNZone(p: LatLng, street?: string) {
  for (const e of exclusion) {
    const d = distToPolylineM(p, e.path);
    if (d < 40) return true;
    if (d < 300 && street && e.name && norm(street) === norm(e.name)) return true;
  }
  // Listing names an excluded street but coords are imprecise (portals often snap to street centroid).
  return !!street && exclusionNames.has(norm(street)) && distToPolylineM(p, exclusion.flatMap((e) => e.path)) < 600;
}

function filterReason(l: Listing, c: Config, pos: LatLng | null): FilterName | null {
  if (!pos) return 'brak współrzędnych';
  const districts = c.excludedDistricts.map(norm);
  if (districts.some((d) => norm(l.district).includes(d))) return 'dzielnica';
  if (c.excludeJN && inJNZone(pos, l.street)) return 'strefa Jedności Narodowej';
  if (l.mode === 'sale' && l.flags.some((f) => f === 'TBS' || f === 'CESJA' || f === 'ODSTAPIENIE')) return 'TBS/cesja/odstąpienie';
  // Containers, ROD plots, parking spots and 1 zł/1 m² typos otherwise top the ranking.
  if (l.mode === 'sale' && (l.price < 100_000 || l.area < 15)) return 'nie mieszkanie / błędne dane';
  if (l.area < c.minArea) return 'metraż';
  if ((l.floor ?? 0) > 1 && l.elevator === false) return 'piętro bez windy';
  if (c.hardMax && l.price > c.hardMax) return 'twardy limit ceny';
  return null;
}

export function score(l: Listing, c: Config = DEFAULT_CONFIG): Scored {
  const pos: LatLng | null = l.lat != null && l.lng != null ? [l.lat, l.lng] : null;
  const excludedBy = filterReason(l, c, pos);
  const badges: string[] = [];
  if (l.flags.includes('REZERWACJA')) badges.push('REZERWACJA');
  if (l.toRenovate) badges.push('do remontu');
  if (l.roomsSplitPossible) badges.push('możliwość wydzielenia');
  if (l.status === 'unverified') badges.push('niezweryfikowane');
  if (!pos) return { ...l, score: 0, parts: [], excludedBy, badges };

  const rynekKm = distM(pos, refs.rynek) / 1000;
  const sRynek = rynekKm <= 3 ? 1 : 1 / (1 + Math.exp((rynekKm - 4) * 2));
  const times = COMMUTE_POINTS.map((r) => commuteMin(distM(pos, r) / 1000));
  const t = c.commute === 'max' ? Math.max(...times) : times.reduce((a, b) => a + b) / times.length;
  const sCommute = 1 - clamp((t - 10) / 25);
  const trojM = distM(pos, refs.trojkat);
  const sTroj = 1 - clamp((trojM - 600) / 600);
  const sLoc = 0.35 * sRynek + 0.45 * sCommute + 0.2 * sTroj;

  const edgeKm = insidePolygon(pos, boundary) ? distToPolylineM(pos, boundary) / 1000 : 0;
  const sEdge = c.edgeSign > 0 ? Math.min(edgeKm / 6, 1) : 1 - Math.min(edgeKm / 6, 1);
  const sArea = clamp((l.area - 20) / 40);
  const sRooms = l.roomsSplitPossible && l.rooms <= 1 ? 0.4 : l.rooms >= 3 ? 1 : l.rooms === 2 ? 0.8 : 0;

  const wSum = c.wLoc + c.wArea + c.wRooms + c.wEdge || 1;
  const base = (100 * (c.wLoc * sLoc + c.wArea * sArea + c.wRooms * sRooms + c.wEdge * sEdge)) / wSum;
  const pen = pricePenalty(l.price, c);
  const bonuses: [string, boolean | null | undefined, number][] = [
    ['umeblowane', l.furnished, c.bonusFurnished],
    ['do remontu', l.toRenovate, c.bonusRenovate],
    ['zmywarka', l.dishwasher, c.bonusDishwasher],
    ['balkon', l.balcony, c.bonusBalcony],
  ];
  const bonus = Math.min(20, bonuses.reduce((s, [, on, v]) => s + (on ? v : 0), 0));
  let elevPen = 0;
  if ((l.floor ?? 0) > 1 && l.elevator == null) {
    elevPen = 5;
    badges.push('winda?');
  }

  const parts: Part[] = [
    { label: 'Lokalizacja', value: (100 * c.wLoc * sLoc) / wSum, detail: `Rynek ${rynekKm.toFixed(1)} km · dojazd ${t.toFixed(0)} min · Trójkąt ${(trojM / 1000).toFixed(1)} km` },
    { label: 'Metraż', value: (100 * c.wArea * sArea) / wSum, detail: `${l.area} m²` },
    { label: 'Pokoje', value: (100 * c.wRooms * sRooms) / wSum, detail: `${l.rooms}${l.roomsSplitPossible ? ' (+wydzielenie)' : ''}` },
    { label: 'Od granicy miasta', value: (100 * c.wEdge * sEdge) / wSum, detail: `${edgeKm.toFixed(1)} km` },
    { label: 'Bonusy', value: bonus, detail: bonuses.filter(([, on]) => on).map(([n]) => n).join(', ') || '—' },
    { label: 'Kara za cenę', value: -pen, detail: `${l.price.toLocaleString('pl-PL')} zł` },
  ];
  if (elevPen) parts.push({ label: 'Brak info o windzie', value: -elevPen, detail: `piętro ${l.floor}` });
  return { ...l, score: Math.round((base - pen + bonus - elevPen) * 10) / 10, parts, excludedBy, badges };
}

export function rank(listings: Listing[], c: Config) {
  const scored = listings.map((l) => score(l, c));
  const funnel = Object.fromEntries(FILTERS.map((f) => [f, 0])) as Record<FilterName, number>;
  for (const s of scored) if (s.excludedBy) funnel[s.excludedBy]++;
  return { kept: scored.filter((s) => !s.excludedBy).sort((a, b) => b.score - a.score), excluded: scored.filter((s) => s.excludedBy), funnel };
}
