import type { Listing } from './types';

const norm = (s = '') => s.toLowerCase().replace(/^(ul\.|al\.|pl\.)\s*/, '').trim();

/** Same flat on several portals: street + floor + rooms equal, area ±0.5 m², price ±2%. Keeps first, merges urls. */
export function dedupe(listings: Listing[]): Listing[] {
  const out: Listing[] = [];
  for (const l of listings) {
    const dup = l.street && out.find((o) =>
      norm(o.street) === norm(l.street) && o.floor === l.floor && o.rooms === l.rooms &&
      Math.abs(o.area - l.area) <= 0.5 && Math.abs(o.price - l.price) <= 0.02 * o.price);
    if (dup) {
      dup.urls = [...new Set([...dup.urls, ...l.urls])];
      if (dup.status !== 'active' && l.status === 'active') Object.assign(dup, { status: 'active', lastSeenAt: l.lastSeenAt });
    } else out.push({ ...l, urls: [...l.urls] });
  }
  return out;
}
