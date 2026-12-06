import { Ranker } from '@/components/Ranker';
import { loadListings } from '@/lib/data';

export const revalidate = 3600;

export default async function Home() {
  const { listings, meta, fromSeed } = await loadListings();
  return (
    <>
      {fromSeed ? <p className="muted">Dane przykładowe: scraper jeszcze nie opublikował danych.</p> : (
        <p className="sources">
          <span className="muted">Aktualizacja {new Date(meta!.updatedAt).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' })}</span>
          {Object.entries(meta!.sources).map(([k, v]) => (
            <span key={k} className={`chip ${v.startsWith('BŁĄD') ? 'err' : ''}`} title={v}>{k}: {v.startsWith('BŁĄD') ? 'niedostępne' : v.replace(' ogłoszeń', '')}</span>
          ))}
        </p>
      )}
      <Ranker listings={listings} />
    </>
  );
}
