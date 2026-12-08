// Small statistics helpers shared by the pipeline and the ranking.

/** Two-sided normal quantile for the confidence levels we use. */
export const Z = { 0.9: 1.6448536269514722, 0.95: 1.959963984540054 } as const;

/**
 * Wilson score interval for a binomial proportion k / n.
 * Returns [lo, hi] in [0, 1]; for n = 0 returns [0, 1] (no information).
 */
export function wilson(k: number, n: number, z: number = Z[0.95]): [number, number] {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || n < 0 || k > n) {
    throw new RangeError(`wilson: need integers 0 <= k <= n, got k=${k} n=${n}`);
  }
  if (n === 0) return [0, 1];
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  // Exact bounds at the edges (avoid 0.9999999999999999 from rounding).
  return [k === 0 ? 0 : Math.max(0, center - half), k === n ? 1 : Math.min(1, center + half)];
}

/** Smoothed inverse document frequency from a background sample: ln((N + 1) / (df + 1)). */
export function idf(n: number, df: number): number {
  return Math.log((n + 1) / (df + 1));
}

/** Number of entries in a sorted or unsorted year list that are <= year. */
export function countUpTo(years: readonly number[], year: number): number {
  let k = 0;
  for (const y of years) if (y <= year) k++;
  return k;
}

/** Round for JSON output (keeps files small and diffs stable). */
export function round(x: number, digits = 6): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
