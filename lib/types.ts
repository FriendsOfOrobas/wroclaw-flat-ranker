export type Flag = 'TBS' | 'CESJA' | 'ODSTAPIENIE' | 'REZERWACJA' | 'DO_REMONTU' | 'BRAK_CZYNSZU' | 'WYDZIELENIE';

export type Listing = {
  id: string; // `${source}:${externalId}`
  fingerprint: string;
  source: string;
  url: string;
  urls: string[]; // every URL of the same flat (dedupe across portals)
  mode: 'sale' | 'rent';
  title: string;
  price: number;
  adminFee?: number;
  pricePerM2: number;
  area: number;
  rooms: number;
  roomsSplitPossible?: boolean;
  floor?: number;
  totalFloors?: number;
  elevator?: boolean | null;
  balcony?: boolean | null;
  dishwasher?: boolean | null;
  furnished?: boolean | null;
  toRenovate?: boolean | null;
  ownership?: 'wlasnosc' | 'spoldzielcze' | 'tbs' | 'inne' | null;
  market?: 'pierwotny' | 'wtorny';
  buildYear?: number;
  district?: string;
  street?: string;
  lat?: number;
  lng?: number;
  flags: Flag[];
  seller: 'private' | 'agency' | 'developer';
  firstSeenAt: string;
  lastSeenAt: string;
  lastCheckedAt: string;
  missedRuns?: number;
  status: 'active' | 'unverified' | 'gone';
  priceHistory: { at: string; price: number }[];
};
