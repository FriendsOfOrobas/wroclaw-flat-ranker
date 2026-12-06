import { extractFeatures, mergeBool, stripHtml } from '../extract';
import { get } from '../http';
import type { Raw, Source } from './types';

const LIST = 'https://www.otodom.pl/pl/wyniki/sprzedaz/mieszkanie/dolnoslaskie/wroclaw/wroclaw/wroclaw?priceMax=450000&limit=72&page=';
const NUM: Record<string, number> = { GROUND: 0, FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SEVENTH: 7, EIGHTH: 8, NINTH: 9, TENTH: 10, ABOVE_TENTH: 11, ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX_OR_MORE: 6 };

const nextData = (html: string) => {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('otodom: no __NEXT_DATA__ (layout changed?)');
  return JSON.parse(m[1]).props.pageProps;
};

type Loc = { locationLevel: string; name: string };
type Item = {
  id: number; title: string; slug: string; areaInSquareMeters: number; roomsNumber: string; floorNumber?: string;
  totalPrice?: { value: number }; rentPrice?: { value: number }; isPrivateOwner: boolean; extendedAdvertiserType?: string;
  location: { address?: { street?: { name: string } }; reverseGeocoding?: { locations: Loc[] } };
};

export function parseOtodomList(html: string): { items: Raw[]; totalPages: number } {
  const { searchAds } = nextData(html).data;
  const items = (searchAds.items as Item[]).flatMap((it): Raw[] => {
    const price = it.totalPrice?.value, area = it.areaInSquareMeters;
    if (!price || !area) return [];
    const locs = it.location.reverseGeocoding?.locations ?? [];
    // Deepest level is the osiedle (e.g. Nadodrze), district level is the dzielnica; keep both for filtering.
    const district = locs.filter((l) => ['district', 'residential'].includes(l.locationLevel)).map((l) => l.name).join(', ') || undefined;
    const f = extractFeatures(it.title);
    return [{
      ...f,
      id: `otodom:${it.id}`, source: 'otodom', url: `https://www.otodom.pl/pl/oferta/${it.slug}`, mode: 'sale', title: it.title,
      price, adminFee: it.rentPrice?.value, pricePerM2: Math.round(price / area), area,
      rooms: NUM[it.roomsNumber] ?? 1, floor: it.floorNumber ? NUM[it.floorNumber] : undefined,
      district, street: it.location.address?.street?.name?.replace(/^(ul\.|al\.|pl\.)\s*/, ''),
      seller: it.isPrivateOwner ? 'private' : it.extendedAdvertiserType === 'developer' ? 'developer' : 'agency',
      needsDetail: true,
    }];
  });
  return { items, totalPages: searchAds.pagination.totalPages };
}

export function parseOtodomDetail(html: string, r: Raw): Raw {
  const ad = nextData(html).ad;
  const ch = Object.fromEntries((ad.characteristics as { key: string; value: string }[]).map((c) => [c.key, c.value]));
  const feats: string[] = [...(ad.features ?? []), ...((ad.featuresByCategory ?? []) as { values: string[] }[]).flatMap((c) => c.values ?? [])];
  const text = `${r.title}\n${stripHtml(ad.description)}\n${feats.join(', ')}`;
  const f = extractFeatures(text);
  const has = (re: RegExp) => (feats.some((x) => re.test(x.toLowerCase())) ? true : null);
  const own = ch.building_ownership;
  return {
    ...r, ...f,
    elevator: mergeBool(has(/^winda/), f.elevator),
    dishwasher: mergeBool(has(/zmywark/), f.dishwasher),
    furnished: mergeBool(has(/meble/), f.furnished),
    balcony: mergeBool(has(/balkon|taras|loggi/), f.balcony),
    lat: ad.location?.coordinates?.latitude, lng: ad.location?.coordinates?.longitude,
    totalFloors: ch.building_floors_num ? Number(ch.building_floors_num) : undefined,
    buildYear: ch.build_year ? Number(ch.build_year) : undefined,
    market: ch.market === 'primary' ? 'pierwotny' : 'wtorny',
    ownership: own === 'full_ownership' ? 'wlasnosc' : own === 'limited_ownership' ? 'spoldzielcze' : own ? 'inne' : null,
    adminFee: ch.rent ? Number(ch.rent) : r.adminFee,
    needsDetail: false,
  };
}

export const otodom: Source = {
  name: 'otodom',
  async list() {
    const first = parseOtodomList(await get(LIST + 1));
    const out = [...first.items];
    for (let p = 2; p <= Math.min(first.totalPages, 15); p++) out.push(...parseOtodomList(await get(LIST + p)).items);
    return out;
  },
  async detail(r) {
    return parseOtodomDetail(await get(r.url), r);
  },
};
