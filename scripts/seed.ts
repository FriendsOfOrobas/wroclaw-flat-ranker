// Builds data/seed.json from the spec's golden rows (§10) so the app deploys before the first scrape.
import { writeFile } from 'node:fs/promises';
import { extractFeatures, fingerprint } from '../scraper/extract';
import type { Listing } from '../lib/types';

const now = '2026-12-06T12:00:00.000Z';
const rows: [string, string, number, number, number, number | undefined, number, number, string][] = [
  ['Lotnicza', 'Przedmieście Świdnickie', 379000, 36.36, 2, 2, 51.1363464, 16.9500541, 'Mieszkanie 2 pokoje, winda, balkon'],
  ['Żytnia', 'Przedmieście Świdnickie', 370000, 35.41, 1, 1, 51.1016676, 17.0156762, 'Kawalerka z możliwością wydzielenia 2 pokoi, do remontu'],
  ['Miernicza', 'Przedmieście Oławskie', 369000, 32, 1, 5, 51.1024995, 17.0498601, 'Kawalerka na 5 piętrze, zmywarka'],
  ['Jedności Narodowej', 'Nadodrze', 369000, 38.91, 2, 2, 51.1189707, 17.0382832, 'REZERWACJA 2 pokoje przy Jedności Narodowej'],
  ['Ołbińska', 'Nadodrze', 349000, 33.89, 1, 3, 51.1231362, 17.0384993, 'Kawalerka Ołbin, umeblowana'],
  ['Świstackiego', 'Przedmieście Oławskie', 150000, 36, 1, 0, 51.0977929, 17.0504941, 'Mieszkanie TBS, odstąpienie partycypacji'],
];

const seed: Listing[] = rows.map(([street, district, price, area, rooms, floor, lat, lng, title], i) => {
  const l = {
    ...extractFeatures(title),
    id: `seed:${i}`, source: 'seed', url: 'https://github.com/FriendsOfOrobas/wroclaw-flat-ranker', urls: ['https://github.com/FriendsOfOrobas/wroclaw-flat-ranker'],
    mode: 'sale' as const, title: `${title} (dane przykładowe)`, price, area, rooms, floor, street, district, lat, lng,
    pricePerM2: Math.round(price / area), seller: 'private' as const,
    firstSeenAt: now, lastSeenAt: now, lastCheckedAt: now, status: 'active' as const, priceHistory: [{ at: now, price }],
  };
  return { ...l, fingerprint: fingerprint(l) };
});
await writeFile('data/seed.json', JSON.stringify(seed, null, 1));
