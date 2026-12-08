// Percentile bootstrap helpers.
import type { Rng } from "./rng.ts";

/** Multinomial resample counts over n items. */
export function resampleCounts(n: number, rng: Rng, out: Float64Array = new Float64Array(n)): Float64Array {
  out.fill(0);
  for (let i = 0; i < n; i++) out[rng.int(n)]++;
  return out;
}

/** Stratified resample: each group of indices is resampled within itself. */
export function stratifiedCounts(groups: Int32Array[], n: number, rng: Rng, out: Float64Array = new Float64Array(n)): Float64Array {
  out.fill(0);
  for (const g of groups) for (let k = 0; k < g.length; k++) out[g[rng.int(g.length)]]++;
  return out;
}

export function quantile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Percentile interval at level (e.g. 0.95), NaN replicates dropped. */
export function percentileCI(values: ArrayLike<number>, level = 0.95): [number, number] {
  const v = Array.from(values).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const a = (1 - level) / 2;
  return [quantile(v, a), quantile(v, 1 - a)];
}
