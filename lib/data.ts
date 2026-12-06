import seed from '../data/seed.json';
import { dedupe } from './dedupe';
import type { Listing } from './types';

// Public repo: scraper pushes listings.json to the `data` branch; read it straight from raw.githubusercontent.
const BASE = process.env.DATA_URL ?? 'https://raw.githubusercontent.com/FriendsOfOrobas/wroclaw-flat-ranker/data';

export type Meta = { updatedAt: string; sources: Record<string, string> };

export async function loadListings(): Promise<{ listings: Listing[]; meta: Meta | null; fromSeed: boolean }> {
  try {
    const [l, m] = await Promise.all(
      ['listings.json', 'meta.json'].map((f) => fetch(`${BASE}/${f}`, { next: { revalidate: 3600 } }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))),
    );
    return { listings: dedupe(l), meta: m, fromSeed: false };
  } catch {
    return { listings: seed as Listing[], meta: null, fromSeed: true };
  }
}
