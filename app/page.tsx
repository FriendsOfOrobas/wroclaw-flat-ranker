import { Ranker } from '@/components/Ranker';
import { loadListings } from '@/lib/data';

export const revalidate = 3600;

export default async function Home() {
  const { listings, meta, fromSeed } = await loadListings();
  return (
    <>
      <p className="muted">
        {fromSeed ? 'Dane przykładowe (seed) — scraper jeszcze nie opublikował danych.' : `Dane z ${new Date(meta!.updatedAt).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}. ${Object.entries(meta!.sources).map(([k, v]) => `${k}: ${v}`).join(' · ')}`}
      </p>
      <Ranker listings={listings} />
    </>
  );
}
