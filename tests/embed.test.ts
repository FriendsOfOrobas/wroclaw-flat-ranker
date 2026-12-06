import { describe, expect, it } from 'vitest';
import { pca, tsne } from '../lib/embed';

// Two tight clusters 10 apart along axis 0; axis 1 is small noise.
const X = Array.from({ length: 40 }, (_, i) => [i < 20 ? -5 : 5, ((i * 7) % 5) / 10, 0]);
// t-SNE keeps local neighbourhoods, not global distances: each point's nearest neighbour should share its cluster.
const nnPurity = (Y: number[][]) => Y.filter((p, i) => {
  const j = Y.reduce((best, q, k) => (k !== i && Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(p[0] - Y[best][0], p[1] - Y[best][1]) ? k : best), i === 0 ? 1 : 0);
  return (i < 20) === (j < 20);
}).length / Y.length;

describe('embeddings', () => {
  it('pca finds the dominant axis', () => {
    const { comps } = pca(X);
    expect(Math.abs(comps[0].v[0])).toBeGreaterThan(0.99);
    expect(comps[0].explained).toBeGreaterThan(0.9);
  });
  it('tsne keeps clusters apart', () => {
    expect(nnPurity(tsne(X, { perplexity: 5, iters: 300 }))).toBe(1);
  });
});
