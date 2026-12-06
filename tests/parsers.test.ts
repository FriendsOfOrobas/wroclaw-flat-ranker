import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dedupe } from '../lib/dedupe';
import { extractFeatures } from '../scraper/extract';
import { mergeSource } from '../scraper/run';
import { parseDomiportaDetail, parseDomiportaList } from '../scraper/sources/domiporta';
import { parseGratkaDetail, parseGratkaList } from '../scraper/sources/gratka';
import { parseOlx } from '../scraper/sources/olx';
import { parseOtodomDetail, parseOtodomList } from '../scraper/sources/otodom';

const fx = (f: string) => readFileSync(new URL(`../scraper/__fixtures__/${f}`, import.meta.url), 'utf8');
const sane = (r: { price: number; area: number; rooms: number; id: string }) => {
  expect(r.price).toBeGreaterThan(10000);
  expect(r.area).toBeGreaterThan(10);
  expect(r.rooms).toBeGreaterThanOrEqual(1);
  expect(r.id).toMatch(/^\w+:\d+$/);
};

describe('parsers (offline fixtures)', () => {
  it('olx', () => {
    const { items } = parseOlx(fx('olx.json'));
    expect(items.length).toBe(1); // 2 of 3 fixture offers are rentals (category 15)
    items.forEach(sane);
    expect(items[0].lat).toBeTypeOf('number');
  });
  it('otodom list + detail', () => {
    const { items, totalPages } = parseOtodomList(fx('otodom-list.html'));
    expect(items.length).toBe(3);
    expect(totalPages).toBeGreaterThan(1);
    items.forEach(sane);
    const d = parseOtodomDetail(fx('otodom-ad.html'), items[0]);
    expect(d.lat).toBeCloseTo(51.07, 1);
    expect(d.totalFloors).toBe(3);
    expect(d.ownership).toBe('wlasnosc');
  });
  it('gratka list + detail', () => {
    const items = parseGratkaList(fx('gratka-list.html'));
    expect(items.length).toBe(3);
    items.forEach(sane);
    const d = parseGratkaDetail(fx('gratka-ad.html'), items[0]);
    expect(d.lat).toBeCloseTo(51.15, 1);
    expect(d.lng).toBeCloseTo(17.13, 1);
    expect(d).toMatchObject({ floor: 3, totalFloors: 3, buildYear: 2021, market: 'wtorny', ownership: 'wlasnosc', elevator: true, balcony: false, seller: 'agency' });
  });
  it('domiporta list + detail', () => {
    const items = parseDomiportaList(fx('domiporta-list.html'));
    expect(items.length).toBe(3);
    items.forEach(sane);
    const d = parseDomiportaDetail(fx('domiporta-ad.html'), items[0]);
    expect(d.lat).toBeCloseTo(51.13, 1);
    expect(d.floor).toBe(6);
    expect(d.elevator).toBe(true);
    expect(d.furnished).toBe(true);
  });
});

describe('extractFeatures', () => {
  it('reads flags and features from text', () => {
    const f = extractFeatures('Kawalerka z możliwością wydzielenia 2 pokoi, do remontu, TBS, rezerwacja, zmywarka, loggia');
    expect(f.flags).toEqual(expect.arrayContaining(['TBS', 'REZERWACJA', 'DO_REMONTU', 'WYDZIELENIE']));
    expect([f.dishwasher, f.balcony, f.toRenovate, f.roomsSplitPossible]).toEqual([true, true, true, true]);
    expect(extractFeatures('budynek bez windy').elevator).toBe(false);
    expect(extractFeatures('ładne mieszkanie').elevator).toBeNull();
  });
});

describe('availability + dedupe', () => {
  const raw = { id: 'olx:1', source: 'olx', url: 'https://olx.pl/1', mode: 'sale' as const, title: 't', price: 300000, pricePerM2: 10000, area: 30, rooms: 1, flags: [], seller: 'private' as const, street: 'Żytnia', floor: 2 };
  it('absent once → unverified, twice → gone; price change recorded', () => {
    let s = mergeSource([], [raw], 'olx', '2026-01-01T00:00:00Z');
    s = mergeSource(s, [{ ...raw, price: 290000 }], 'olx', '2026-01-02T00:00:00Z');
    expect(s[0].priceHistory.map((p) => p.price)).toEqual([300000, 290000]);
    s = mergeSource(s, [], 'olx', '2026-01-03T00:00:00Z');
    expect(s[0].status).toBe('unverified');
    s = mergeSource(s, [], 'olx', '2026-01-04T00:00:00Z');
    expect(s[0].status).toBe('gone');
  });
  it('merges the same flat from two portals', () => {
    const a = mergeSource([], [raw], 'olx', '2026-01-01T00:00:00Z')[0];
    const b = { ...a, id: 'otodom:9', source: 'otodom', url: 'https://otodom.pl/9', urls: ['https://otodom.pl/9'], area: 30.3, price: 304000 };
    const out = dedupe([a, b]);
    expect(out).toHaveLength(1);
    expect(out[0].urls).toHaveLength(2);
  });
});
