import type { Flag, Listing } from '../lib/types';

export const stripHtml = (s = '') => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

type Features = Pick<Listing, 'elevator' | 'dishwasher' | 'furnished' | 'toRenovate' | 'balcony' | 'roomsSplitPossible' | 'flags'>;

/** Regex feature extraction from free text. Null = not mentioned (unknown), never false. */
export function extractFeatures(text: string): Features {
  const t = text.toLowerCase();
  const has = (re: RegExp) => (re.test(t) ? true : null);
  const flags: Flag[] = [];
  if (/\btbs\b|partycypacj/.test(t)) flags.push('TBS');
  if (/\bcesj/.test(t)) flags.push('CESJA');
  if (/odstąpieni|odstapieni/.test(t)) flags.push('ODSTAPIENIE');
  if (/rezerwacj|zarezerwowan/.test(t)) flags.push('REZERWACJA');
  const toRenovate = has(/do remontu|generalnego remontu|do odświeżenia|do odswiezenia|wymaga remontu/);
  if (toRenovate) flags.push('DO_REMONTU');
  const split = /możliwości[aą]? wydzielenia|mozliwosci[a]? wydzielenia|możliwość wydzielenia|do wydzielenia/.test(t);
  if (split) flags.push('WYDZIELENIE');
  return {
    elevator: /\bbez windy|brak windy|nie ma windy/.test(t) ? false : has(/\bwind[aąyz]/),
    dishwasher: has(/zmywark/),
    furnished: has(/umeblowan|w pełni wyposażon|w pelni wyposazon/),
    toRenovate,
    balcony: has(/balkon|taras|loggi/),
    roomsSplitPossible: split || undefined,
    flags,
  };
}

/** Merge: explicit structured value wins over text extraction. */
export function mergeBool(structured: boolean | null | undefined, text: boolean | null | undefined) {
  return structured ?? text ?? null;
}

export const fingerprint = (l: Pick<Listing, 'street' | 'floor' | 'area' | 'rooms'>) =>
  [(l.street ?? '').toLowerCase().replace(/^(ul\.|al\.|pl\.)\s*/, '').trim(), l.floor ?? '?', Math.round(l.area), l.rooms].join('|');
