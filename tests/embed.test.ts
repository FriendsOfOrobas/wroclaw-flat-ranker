import { describe, expect, it } from 'vitest';
import { pca, tsne } from '../lib/embed';

// Two tight clusters 10 apart along axis 0; axis 1 is small noise.
const X = Array.from({ length: 40 }, (_, i) => [i < 20 ? -5 : 5, ((i * 7) % 5) / 10, 0]);
const sep = (Y: number[][]) => {
  const c = (a: number[][]) => [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length];
  const [a, b] = [c(Y.slice(0, 20)), c(Y.slice(20))];
  const spread = Math.max(...Y.slice(0, 20).map((p) => Math.hypot(p[0] - a[0], p[1] - a[1])));
  return Math.hypot(a[0] - b[0], a[1] - b[1]) / (spread || 1e-9);
};

describe('embeddings', () => {
  it('pca finds the dominant axis', () => {
    const { comps } = pca(X);
    expect(Math.abs(comps[0].v[0])).toBeGreaterThan(0.99);
    expect(comps[0].explained).toBeGreaterThan(0.9);
  });
  it('tsne keeps clusters apart', () => {
    expect(sep(tsne(X, { perplexity: 5, iters: 300 }))).toBeGreaterThan(2);
  });
});
