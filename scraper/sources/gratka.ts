import { extractFeatures, mergeBool, stripHtml } from '../extract';
import { get } from '../http';
import type { Raw, Source } from './types';

const LIST = 'https://gratka.pl/nieruchomosci/mieszkania/wroclaw?cena-calkowita:max=450000';

const ldJson = (html: string) => {
  const m = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('gratka: no JSON-LD');
  return JSON.parse(m[1]) as { '@graph': any[] };
};

type Offer = {
  name: string; price: string; url: string;
  itemOffered: { address?: { streetAddress?: string; addressLocality?: string }; description?: string; numberOfRooms?: number; floorLevel?: number; floorSize?: { value: string } };
};

export function parseGratkaList(html: string): Raw[] {
  const offers: Offer[] = ldJson(html)['@graph'].find((g) => g['@type'] === 'Product')?.offers?.offers ?? [];
  return offers.flatMap((o): Raw[] => {
    const id = /\/ob\/(\d+)/.exec(o.url)?.[1];
    const price = Number(o.price);
    const area = Number(o.itemOffered.floorSize?.value);
    if (!id || !price || !area) return [];
    const a = o.itemOffered.address;
    return [{
      id: `gratka:${id}`, source: 'gratka', url: o.url, mode: 'sale', title: o.name,
      price, pricePerM2: Math.round(price / area), area, rooms: o.itemOffered.numberOfRooms || 1,
      floor: o.itemOffered.floorLevel, district: a?.addressLocality?.replace(/^Os\.\s*/, '') || undefined, street: a?.streetAddress,
      seller: 'agency', flags: [], needsDetail: true,
    }];
  });
}

export function parseGratkaDetail(html: string, r: Raw): Raw {
  const offer = ldJson(html)['@graph'].find((g) => g['@type'] === 'Offer');
  const row = (label: string) =>
    new RegExp(`informationTableLabel"[^>]*>${label}</span>[\\s\\S]*?itemValue"[^>]*>([^<]*)<`).exec(html)?.[1].trim();
  const yes = (label: string) => (row(label) ? row(label) === 'Tak' : null);
  const amen = [...html.matchAll(/icon-list-tile__title[^>]*>([^<]+)</g)].map((m) => m[1].toLowerCase());
  // Coords live only in the Nuxt payload: {"latitude":<ref>,"longitude":<ref>},<lat>,<lng>
  const geo = /"center":\d+,"zoom":\d+\},\{"latitude":\d+,"longitude":\d+\},([\d.]+),([\d.]+)/.exec(html);
  const owner = /\\"owner\\":\\"([^"\\]+)/.exec(html)?.[1] ?? '';
  const floor = row('Piętro');
  const own = row('Forma własności')?.toLowerCase();
  const f = extractFeatures(`${r.title}\n${stripHtml(offer?.description)}\n${amen.join(', ')}`);
  const balcony = ['Balkon', 'Taras', 'Loggia'].map(yes);
  return {
    ...r, ...f,
    elevator: mergeBool(amen.some((a) => a.startsWith('winda')) || null, f.elevator),
    furnished: mergeBool(amen.some((a) => a === 'meble') || null, f.furnished),
    balcony: mergeBool(balcony.includes(true) ? true : balcony.every((b) => b === false) ? false : null, f.balcony),
    floor: floor == null ? r.floor : /parter/i.test(floor) ? 0 : Number(floor.split('/')[0]) || r.floor,
    totalFloors: Number(row('Liczba pięter')) || undefined,
    buildYear: Number(row('Rok budowy')) || undefined,
    market: row('Rynek') === 'Pierwotny' ? 'pierwotny' : row('Rynek') === 'Wtórny' ? 'wtorny' : undefined,
    ownership: own?.startsWith('własn') ? 'wlasnosc' : own?.startsWith('spółdz') ? 'spoldzielcze' : own ? 'inne' : null,
    lat: geo ? Number(geo[1]) : undefined, lng: geo ? Number(geo[2]) : undefined,
    seller: /prywat/.test(owner) ? 'private' : /dewelop/.test(owner) ? 'developer' : 'agency',
    needsDetail: false,
  };
}

export const gratka: Source = {
  name: 'gratka',
  async list() {
    const out: Raw[] = [];
    for (let p = 1; p <= 30; p++) {
      // Gratka 404s on page=1 and on pages past the last one.
      const html = await get(p === 1 ? LIST : `${LIST}&page=${p}`).catch((e) => (p > 1 && String(e).includes('HTTP 404') ? '' : Promise.reject(e)));
      if (!html) break;
      const items = parseGratkaList(html);
      if (!items.length || items.every((i) => out.some((o) => o.id === i.id))) break; // past last page
      out.push(...items);
    }
    return out;
  },
  async detail(r) {
    return parseGratkaDetail(await get(r.url), r);
  },
};
