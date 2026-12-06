import { extractFeatures, mergeBool, stripHtml } from '../extract';
import { get } from '../http';
import type { Raw, Source } from './types';

const BASE = 'https://www.domiporta.pl';
const LIST = `${BASE}/mieszkanie/sprzedam/dolnoslaskie/wroclaw?Price.To=450000&PageNumber=`;

const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&nbsp;/g, ' ');
const num = (s = '') => Number(decode(s).replace(/[^\d,]/g, '').replace(',', '.'));

export function parseDomiportaList(html: string): Raw[] {
  return [...html.matchAll(/<article class="sneakpeak[^"]*" data-detail-id="(\d+)"[\s\S]*?<\/article>/g)].flatMap(([a, id]): Raw[] => {
    const href = /href="(\/nieruchomosci\/[^"]+)"/.exec(a)?.[1];
    const price = num(/sneakpeak__price_value">([^<]+)/.exec(a)?.[1]);
    const area = num(/details_item--area"[^>]*>([^<]+)/.exec(a)?.[1]);
    const rooms = num(/details_item--room"[^>]*>([^<]+)/.exec(a)?.[1]) || 1;
    if (!href || !price || !area) return [];
    // title="... mieszkanie Wrocław, Fabryczna, Popowice, Popowicka" → [miasto, dzielnica, osiedle?, ulica]
    const parts = decode(/<a title="[^"]*mieszkanie ([^"]+)"/.exec(a)?.[1] ?? '').split(',').map((s) => s.trim());
    return [{
      id: `domiporta:${id}`, source: 'domiporta', url: BASE + href, mode: 'sale', title: decode(/<a title="([^"]+)"/.exec(a)?.[1] ?? ''),
      price, pricePerM2: Math.round(price / area), area, rooms,
      district: parts.slice(1, -1).join(', ') || undefined, street: parts.length > 2 ? parts.at(-1) : undefined,
      seller: 'agency', flags: [], needsDetail: true,
    }];
  });
}

type Ld = {
  '@type': string; name: string; description?: string; address?: { streetAddress?: string };
  itemOffered?: { floorLevel?: string; amenityFeature?: { name: string }[]; geo?: { latitude: number; longitude: number }; additionalProperty?: { name: string; value: string }[] };
  seller?: { '@type': string };
};

export function parseDomiportaDetail(html: string, r: Raw): Raw {
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]) as Ld).find((d) => d['@type'] === 'RealEstateListing');
  if (!ld) throw new Error('domiporta: no RealEstateListing JSON-LD');
  const desc = stripHtml(/<div class="description__panel">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ld.description ?? '');
  const amen = (ld.itemOffered?.amenityFeature ?? []).map((a) => a.name.toLowerCase());
  const f = extractFeatures(`${r.title}\n${desc}\n${amen.join(', ')}`);
  const has = (re: RegExp) => (amen.some((x) => re.test(x)) ? true : null);
  const prop = (n: string) => ld.itemOffered?.additionalProperty?.find((p) => p.name.startsWith(n))?.value;
  const floor = ld.itemOffered?.floorLevel;
  return {
    ...r, ...f,
    elevator: mergeBool(has(/^winda/), f.elevator),
    furnished: mergeBool(has(/umeblowan/), f.furnished),
    balcony: mergeBool(has(/balkon|taras|loggi/), f.balcony),
    floor: floor == null ? undefined : /parter/i.test(floor) ? 0 : Number(floor) || undefined,
    totalFloors: Number(prop('Liczba pięter')) || undefined,
    street: ld.address?.streetAddress ?? r.street,
    lat: ld.itemOffered?.geo?.latitude, lng: ld.itemOffered?.geo?.longitude,
    seller: ld.seller?.['@type'] === 'Person' ? 'private' : 'agency',
    needsDetail: false,
  };
}

export const domiporta: Source = {
  name: 'domiporta',
  async list() {
    const out: Raw[] = [];
    for (let p = 1; p <= 30; p++) {
      const items = parseDomiportaList(await get(LIST + p));
      if (!items.length || items.every((i) => out.some((o) => o.id === i.id))) break; // past last page
      out.push(...items);
    }
    return out;
  },
  async detail(r) {
    return parseDomiportaDetail(await get(r.url), r);
  },
};
