import { describe, expect, it } from 'vitest';
import seed from '../data/seed.json';
import { DEFAULT_CONFIG, PRESETS, pricePenalty, rank, score } from '../lib/scoring';
import type { Listing } from '../lib/types';

const c = DEFAULT_CONFIG;
const rows = seed as Listing[];
const byStreet = (s: string) => score(rows.find((l) => l.street === s)!, c);

describe('pricePenalty', () => {
  it('is 0 at and below p0', () => {
    expect(pricePenalty(c.p0, c)).toBe(0);
    expect(pricePenalty(200000, c)).toBe(0);
  });
  it('is monotonic and approaches pMax', () => {
    let prev = 0;
    for (let p = c.p0 + 5000; p <= 600000; p += 5000) {
      const v = pricePenalty(p, c);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(prev).toBeLessThan(c.pMax);
    expect(prev).toBeGreaterThan(c.pMax * 0.99);
  });
});

describe('golden rows (SPEC §10)', () => {
  it('excludes Jedności Narodowej, Ołbińska (Nadodrze) and the TBS/odstąpienie one', () => {
    expect(byStreet('Jedności Narodowej').excludedBy).not.toBeNull();
    expect(byStreet('Ołbińska').excludedBy).toBe('dzielnica');
    expect(byStreet('Świstackiego').excludedBy).toBe('TBS/cesja/odstąpienie');
    expect(byStreet('Jedności Narodowej').badges).toContain('REZERWACJA');
  });
  it('JN zone excludes by geometry even with a neutral district', () => {
    const jn = rows.find((l) => l.street === 'Jedności Narodowej')!;
    expect(score({ ...jn, district: 'Śródmieście' }, c).excludedBy).toBe('strefa Jedności Narodowej');
  });
  it('keeps Lotnicza, Żytnia, Miernicza; Żytnia gets split + renovate, Miernicza gets elevator-unknown penalty', () => {
    for (const s of ['Lotnicza', 'Żytnia', 'Miernicza']) expect(byStreet(s).excludedBy).toBeNull();
    const z = byStreet('Żytnia');
    expect(z.roomsSplitPossible).toBe(true);
    expect(z.badges).toEqual(expect.arrayContaining(['do remontu', 'możliwość wydzielenia']));
    expect(byStreet('Miernicza').badges).toContain('winda?');
  });
  it('central Żytnia beats peripheral Lotnicza', () => {
    expect(byStreet('Żytnia').score).toBeGreaterThan(byStreet('Lotnicza').score);
  });
  it('hard-limit preset cuts above 380k', () => {
    const r = rank([{ ...rows[0], price: 385000 }], PRESETS['kupno-380k-twardy-limit']);
    expect(r.funnel['twardy limit ceny']).toBe(1);
  });
  it('drops non-flats and typo prices', () => {
    const r = rank([{ ...rows[0], price: 17900 }, { ...rows[0], id: 'x', area: 14, pricePerM2: 3900 }], DEFAULT_CONFIG);
    expect(r.funnel['nie mieszkanie / błędne dane']).toBe(2);
  });
});
