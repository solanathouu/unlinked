// Protocol amendment A2: prevalence measured at earlier cutoffs; the forecast and the shift live in core/prior.ts.
import type { Corpus } from "./corpus.ts";
import { sliceAt } from "./corpus.ts";
export { forecastPrevalence, shiftProb } from "../core/prior.ts";

/** Natural prevalence at cutoff t: positives / (positives + unlinked negatives). */
export function prevalenceAt(c: Corpus, t: number, k = 5, m = 2): number {
  const sl = sliceAt(c, t, k, m);
  return sl.positives.length / (sl.positives.length + sl.uNeg);
}

/** Earlier cutoffs usable at T: T-15, T-10, T-5, not before minYear (at least five years of graph). */
export const forecastCutoffs = (T: number, minYear = 2000): number[] => [T - 15, T - 10, T - 5].filter((t) => t >= minYear);
