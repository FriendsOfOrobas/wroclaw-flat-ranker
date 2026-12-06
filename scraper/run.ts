import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Listing } from '../lib/types';
import { fingerprint } from './extract';
import { domiporta } from './sources/domiporta';
import { gratka } from './sources/gratka';
import { olx } from './sources/olx';
import { otodom } from './sources/otodom';
import type { Raw, Source } from './sources/types';

const SOURCES: Source[] = [olx, otodom, domiporta, gratka]; // olx first: OLX Group's CDN seems to 403 the runner IP after ~400 otodom requests
const DATA_DIR = process.env.DATA_DIR ?? 'data';
const MAX_DETAILS = Number(process.env.MAX_DETAILS ?? 700); // ~1.2 s each; keeps a run under ~15 min
const GONE_RETENTION_DAYS = 30;

/** Pure merge of one source's fresh list into previous state. Exported for tests. */
export function mergeSource(prev: Listing[], fresh: Raw[], source: string, now: string): Listing[] {
  const byId = new Map(prev.filter((l) => l.source === source).map((l) => [l.id, l]));
  const out: Listing[] = [];
  for (const r of fresh) {
    const { needsDetail: _, ...raw } = r;
    const old = byId.get(r.id);
    byId.delete(r.id);
    const priceHistory = old ? [...old.priceHistory] : [];
    if (!old || old.price !== r.price) priceHistory.push({ at: now, price: r.price });
    out.push({
      ...raw,
      fingerprint: fingerprint(raw),
      urls: [r.url],
      firstSeenAt: old?.firstSeenAt ?? now,
      lastSeenAt: now,
      lastCheckedAt: now,
      missedRuns: 0,
      status: 'active',
      priceHistory,
    });
  }
  // Not on the list this run: 1 miss → unverified, 2+ → gone.
  for (const l of byId.values()) {
    const missedRuns = (l.missedRuns ?? 0) + 1;
    const keep = l.status !== 'gone' || Date.parse(now) - Date.parse(l.lastSeenAt) < GONE_RETENTION_DAYS * 864e5;
    if (keep) out.push({ ...l, missedRuns, lastCheckedAt: now, status: missedRuns >= 2 ? 'gone' : 'unverified' });
  }
  return out;
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  const file = join(DATA_DIR, 'listings.json');
  const prev: Listing[] = await readFile(file, 'utf8').then(JSON.parse, () => []);
  const prevById = new Map(prev.map((l) => [l.id, l]));
  const now = new Date().toISOString();
  let next: Listing[] = [];
  let details = 0;
  const report: Record<string, string> = {};

  // ONLY=olx scrapes a subset (e.g. OLX from a home IP, since it 403s on GitHub runners); the rest keep their records.
  const only = process.env.ONLY?.split(',');
  for (const src of SOURCES) {
    if (only && !only.includes(src.name)) {
      next.push(...prev.filter((l) => l.source === src.name));
      report[src.name] = 'pominięte';
      continue;
    }
    try {
      const fresh = await src.list();
      const enriched: Raw[] = [];
      for (const r of fresh) {
        const old = prevById.get(r.id);
        // Reuse detail-derived fields when the listing is known and unchanged.
        if (old && old.price === r.price && old.lat != null) enriched.push({ ...old, ...stripUndef(r), lat: old.lat, lng: old.lng, needsDetail: false });
        else if (r.needsDetail && src.detail && details < MAX_DETAILS) {
          details++;
          enriched.push(await src.detail(r).catch((e) => (console.warn(`detail ${r.id}: ${e}`), r)));
        } else enriched.push(old ? { ...old, ...stripUndef(r) } : r);
      }
      next.push(...mergeSource(prev, enriched, src.name, now));
      report[src.name] = `${fresh.length} ogłoszeń`;
    } catch (e) {
      // Source broken: keep its previous records untouched so they don't go "gone".
      next.push(...prev.filter((l) => l.source === src.name));
      report[src.name] = `BŁĄD: ${e}`;
    }
  }
  await writeFile(file, JSON.stringify(next));
  await writeFile(join(DATA_DIR, 'meta.json'), JSON.stringify({ updatedAt: now, sources: report, details }, null, 2));
  console.log(report, { details, total: next.length });
  if (Object.values(report).every((v) => v.startsWith('BŁĄD'))) process.exit(1);
}

const stripUndef = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

if (process.argv[1]?.endsWith('run.ts')) main();
