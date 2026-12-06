import type { Listing } from '../../lib/types';

/** What a source yields; run.ts adds identity/availability/history fields. */
export type Raw = Omit<Listing, 'fingerprint' | 'urls' | 'firstSeenAt' | 'lastSeenAt' | 'lastCheckedAt' | 'status' | 'priceHistory' | 'missedRuns'> & {
  needsDetail?: boolean;
};

export type Source = {
  name: string;
  list(): Promise<Raw[]>;
  /** Fills coords/description-derived fields. Called only for new or price-changed listings. */
  detail?(r: Raw): Promise<Raw>;
};
