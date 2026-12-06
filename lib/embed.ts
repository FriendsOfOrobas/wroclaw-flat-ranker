import { distM } from './geo';
import { REF_POINTS } from './scoring';
import type { Listing } from './types';

export const FEATURES = ['cena', 'metraż', 'zł/m²', 'pokoje', 'piętro', 'km od Rynku', 'rok budowy', 'rynek pierwotny'];

const median = (a: number[]) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };

/** One row per listing, z-scored per column; missing floor / build year → column median. */
export function featureMatrix(ls: Listing[]): number[][] {
  const raw = ls.map((l) => [
    l.price, l.area, l.pricePerM2, l.rooms, l.floor ?? NaN,
    l.lat != null && l.lng != null ? distM([l.lat, l.lng], REF_POINTS.rynek) / 1000 : NaN,
    l.buildYear ?? NaN, l.market === 'pierwotny' ? 1 : 0,
  ]);
  return FEATURES.map((_, j) => {
    const col = raw.map((r) => r[j]), med = median(col);
    const v = col.map((x) => (Number.isFinite(x) ? x : med));
    const mean = v.reduce((s, x) => s + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length) || 1;
    return v.map((x) => (x - mean) / sd);
  }).reduce<number[][]>((rows, col) => (col.forEach((x, i) => (rows[i] ??= []).push(x)), rows), []);
}

/** Top-2 principal components by power iteration with deflation. */
export function pca(X: number[][]) {
  const d = X[0].length, n = X.length;
  const C = Array.from({ length: d }, (_, a) => Array.from({ length: d }, (_, b) => X.reduce((s, r) => s + r[a] * r[b], 0) / n));
  const trace = C.reduce((s, r, i) => s + r[i], 0);
  const comps: { v: number[]; explained: number }[] = [];
  for (let k = 0; k < 2; k++) {
    let v = Array.from({ length: d }, (_, i) => 1 / (i + 1));
    for (let it = 0; it < 300; it++) {
      const w = C.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));
      const norm = Math.hypot(...w) || 1;
      v = w.map((x) => x / norm);
    }
    const lambda = C.reduce((s, r, i) => s + v[i] * r.reduce((t, x, j) => t + x * v[j], 0), 0);
    comps.push({ v, explained: lambda / trace });
    for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) C[a][b] -= lambda * v[a] * v[b];
  }
  return { points: X.map((r) => comps.map((c) => r.reduce((s, x, j) => s + x * c.v[j], 0))), comps };
}

/** Exact t-SNE (O(n²) per step), deterministic seed. shortcut: fine for ~1k points, use Barnes-Hut beyond that. */
export function tsne(X: number[][], { perplexity = 30, iters = 500, seed = 1 } = {}) {
  const n = X.length, P = new Float64Array(n * n), D = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) D[i * n + j] = X[i].reduce((s, x, k) => s + (x - X[j][k]) ** 2, 0);
  const target = Math.log(perplexity);
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = Infinity, beta = 1;
    for (let t = 0; t < 50; t++) {
      let sum = 0, h = 0;
      for (let j = 0; j < n; j++) if (j !== i) { const p = Math.exp(-D[i * n + j] * beta); P[i * n + j] = p; sum += p; h += beta * D[i * n + j] * p; }
      const H = Math.log(sum || 1e-12) + h / (sum || 1e-12);
      for (let j = 0; j < n; j++) P[i * n + j] /= sum || 1e-12;
      if (Math.abs(H - target) < 1e-5) break;
      if (H > target) { lo = beta; beta = hi === Infinity ? beta * 2 : (beta + hi) / 2; } else { hi = beta; beta = (beta + lo) / 2; }
    }
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const p = Math.max((P[i * n + j] + P[j * n + i]) / (2 * n), 1e-12); P[i * n + j] = P[j * n + i] = p; }

  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const Y = Array.from({ length: n }, () => [rnd() * 1e-2, rnd() * 1e-2]);
  const lr = Math.max(n / 12, 50); // sklearn's "auto" rate; a fixed 200 blows up small inputs
  const vel = Y.map(() => [0, 0]), gains = Y.map(() => [1, 1]), Q = new Float64Array(n * n);
  for (let it = 0; it < iters; it++) {
    const exag = it < 100 ? 4 : 1, mom = it < 250 ? 0.5 : 0.8;
    let sumQ = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const q = 1 / (1 + (Y[i][0] - Y[j][0]) ** 2 + (Y[i][1] - Y[j][1]) ** 2);
      Q[i * n + j] = Q[j * n + i] = q; sumQ += 2 * q;
    }
    // Gradients from the current Y for every point first; updating Y in place mid-sweep makes it diverge.
    const G = Y.map((yi, i) => {
      let g0 = 0, g1 = 0;
      for (let j = 0; j < n; j++) if (j !== i) {
        const q = Q[i * n + j], m = (exag * P[i * n + j] - q / sumQ) * q;
        g0 += m * (yi[0] - Y[j][0]); g1 += m * (yi[1] - Y[j][1]);
      }
      return [g0 * 4, g1 * 4];
    });
    G.forEach((g, i) => g.forEach((gk, k) => {
      gains[i][k] = Math.sign(gk) === Math.sign(vel[i][k]) ? gains[i][k] * 0.8 : gains[i][k] + 0.2;
      gains[i][k] = Math.max(gains[i][k], 0.01);
      vel[i][k] = mom * vel[i][k] - lr * gains[i][k] * gk;
      Y[i][k] += vel[i][k];
    }));
  }
  return Y;
}
