import { Charts } from '@/components/Charts';
import { loadListings } from '@/lib/data';
import { featureMatrix, FEATURES, pca, tsne } from '@/lib/embed';
import { DEFAULT_CONFIG, rank } from '@/lib/scoring';

export const revalidate = 3600;

export default async function ChartsPage() {
  const { listings } = await loadListings();
  // Embed only flats that pass default filters: junk rows would dominate the components.
  const base = rank(listings.filter((l) => l.status !== 'gone'), DEFAULT_CONFIG).kept;
  const X = featureMatrix(base);
  const { points, comps } = pca(X);
  const axes = comps.map((c) => ({
    explained: c.explained,
    top: c.v.map((w, j) => ({ name: FEATURES[j], w })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 3),
  }));
  return <Charts listings={base} pca={points} tsne={tsne(X)} axes={axes} />;
}
