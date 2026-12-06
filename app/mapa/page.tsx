import { MapClient } from '@/components/MapClient';
import { loadListings } from '@/lib/data';

export const revalidate = 3600;

export default async function MapPage() {
  const { listings } = await loadListings();
  return <MapClient listings={listings.filter((l) => l.status !== 'gone')} />;
}
