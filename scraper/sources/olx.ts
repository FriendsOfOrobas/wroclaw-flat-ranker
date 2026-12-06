import { extractFeatures, mergeBool, stripHtml } from '../extract';
import { get } from '../http';
import type { Raw, Source } from './types';

export const OLX_URL = 'https://www.olx.pl/api/v1/offers/?offset=0&limit=50&category_id=14&city_id=19701&filter_float_price:to=450000&sort_by=created_at:desc';
const ROOMS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4 };

type OlxOffer = {
  id: number; url: string; category?: { id: number }; title: string; description: string; business: boolean;
  map?: { lat: number; lon: number }; location?: { district?: { name: string } };
  params: { key: string; value: { key?: string; value?: number; label?: string } }[];
};

export function parseOlx(json: string): { items: Raw[]; next?: string } {
  const d = JSON.parse(json) as { data: OlxOffer[]; links?: { next?: { href: string } } };
  const items = d.data.flatMap((o): Raw[] => {
    // category_id=14 filter still leaks rentals (15) into results
    if (o.category && o.category.id !== 14) return [];
    const p = (k: string) => o.params.find((x) => x.key === k)?.value;
    const price = p('price')?.value, area = Number(p('m')?.key);
    if (!price || !area) return [];
    const floorKey = p('floor_select')?.key ?? '';
    const floor = floorKey === 'floor_0' ? 0 : floorKey.startsWith('floor_') ? Number(floorKey.slice(6)) : undefined;
    const furniture = p('furniture')?.key;
    const text = `${o.title}\n${stripHtml(o.description)}`;
    const f = extractFeatures(text);
    // OLX titles often carry the street ("ul. Żytnia ..."); keep it for dedupe/JN zone.
    const street = /\b(?:ul\.|ulica|al\.)\s*([A-ZŁŚŻŹĆŃÓĘĄ][\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ.-]+(?:\s[A-ZŁŚŻŹĆŃÓĘĄ][\wąćęłńóśźż-]+)?)/.exec(text)?.[1];
    return [{
      ...f,
      id: `olx:${o.id}`, source: 'olx', url: o.url, mode: 'sale', title: o.title,
      price, pricePerM2: Math.round(price / area), area, rooms: ROOMS[p('rooms')?.key ?? ''] ?? 1, floor,
      furnished: mergeBool(furniture === 'yes' ? true : furniture === 'no' ? false : null, f.furnished),
      market: p('market')?.key === 'primary' ? 'pierwotny' : 'wtorny',
      district: o.location?.district?.name, street,
      lat: o.map?.lat, lng: o.map?.lon,
      seller: o.business ? 'agency' : 'private',
    }];
  });
  return { items, next: d.links?.next?.href };
}

export const olx: Source = {
  name: 'olx',
  async list() {
    const out: Raw[] = [];
    for (let url: string | undefined = OLX_URL, n = 0; url && n < 20; n++) {
      const page = parseOlx(await get(url, 'application/json'));
      out.push(...page.items);
      url = page.next;
    }
    return out;
  },
};
