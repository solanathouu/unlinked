// Protocol amendment A2: prior-shift (Saerens) adjustment with a prevalence forecast made from
// earlier cutoffs only.
import type { Corpus } from "./corpus.ts";
import { sliceAt } from "./corpus.ts";

const odds = (p: number): number => p / (1 - p);

/** Natural prevalence at cutoff t: positives / (positives + unlinked negatives). */
export function prevalenceAt(c: Corpus, t: number, k = 5, m = 2): number {
  const sl = sliceAt(c, t, k, m);
  return sl.positives.length / (sl.positives.length + sl.uNeg);
}

/** Earlier cutoffs usable at T: T-15, T-10, T-5 with t >= 2000. */
export const forecastCutoffs = (T: number): number[] => [T - 15, T - 10, T - 5].filter((t) => t >= 2000);

/** OLS of ln(prevalence) on year, evaluated at T. */
export function forecastPrevalence(points: Array<{ t: number; prevalence: number }>, T: number): number {
  const n = points.length;
  if (n === 1) return points[0].prevalence;
  const mt = points.reduce((a, p) => a + p.t, 0) / n;
  const my = points.reduce((a, p) => a + Math.log(p.prevalence), 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const p of points) {
    sxy += (p.t - mt) * (Math.log(p.prevalence) - my);
    sxx += (p.t - mt) ** 2;
  }
  return Math.exp(my + (sxy / sxx) * (T - mt));
}

/** Saerens prior shift of a calibrated probability from prevalence piFrom to piTo. */
export function shiftProb(p: number, piFrom: number, piTo: number): number {
  const o = odds(p) * (odds(piTo) / odds(piFrom));
  return o / (1 + o);
}
