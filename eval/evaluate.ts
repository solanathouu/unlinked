// Metrics with stratified bootstrap intervals, computed jointly for several scorers so that
// paired differences use the same resamples.
import { rocAuc, averagePrecision, sortAsc } from "../core/metrics.ts";
import { eceSorted } from "../core/calibrate.ts";
import { percentileCI, stratifiedCounts } from "../core/bootstrap.ts";
import type { Rng } from "../core/rng.ts";

export interface Estimate {
  value: number;
  ci95: [number, number];
}

export interface Scorer {
  name: string;
  scores: Float64Array; // ranking score
  probs?: Float64Array; // calibrated probability, when ECE is wanted
}

export interface SetMetrics {
  n_pairs: number;
  n_pos: number;
  by_scorer: Record<string, { roc_auc: Estimate; pr_auc?: Estimate; ece?: Estimate }>;
  diff_vs: Record<string, Record<string, { roc_auc: Estimate; pr_auc?: Estimate }>>; // diff_vs[a][b] = a - b
}

const est = (value: number, reps: Float64Array): Estimate => ({ value, ci95: percentileCI(reps) });

/**
 * y: labels; w: prevalence weights (all 1 for unweighted sets); weightedPR: compute PR AUC and ECE with w.
 * diffs: list of [a, b] scorer name pairs.
 */
export function evaluateSet(
  scorers: Scorer[],
  y: Uint8Array,
  w: Float64Array,
  rng: Rng,
  B: number,
  opts: { pr: boolean; diffs: Array<[string, string]>; auc?: boolean },
): SetMetrics {
  const n = y.length;
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < n; i++) (y[i] ? pos : neg).push(i);
  const groups = [Int32Array.from(pos), Int32Array.from(neg)];
  const orders = scorers.map((s) => sortAsc(s.scores));
  const pOrders = scorers.map((s) => (s.probs ? sortAsc(s.probs) : null));
  const point = scorers.map((s, k) => ({
    auc: rocAuc(s.scores, y, undefined, orders[k]),
    ap: opts.pr ? averagePrecision(s.scores, y, w, orders[k]) : NaN,
    ece: s.probs ? eceSorted(pOrders[k]!, s.probs, y, w) : NaN,
  }));
  const reps = scorers.map(() => ({ auc: new Float64Array(B), ap: new Float64Array(B), ece: new Float64Array(B) }));
  const counts = new Float64Array(n);
  const cw = new Float64Array(n);
  for (let b = 0; b < B; b++) {
    stratifiedCounts(groups, n, rng, counts);
    for (let i = 0; i < n; i++) cw[i] = counts[i] * w[i];
    scorers.forEach((s, k) => {
      if (opts.auc !== false) reps[k].auc[b] = rocAuc(s.scores, y, counts, orders[k]);
      if (opts.pr) reps[k].ap[b] = averagePrecision(s.scores, y, cw, orders[k]);
      if (s.probs) reps[k].ece[b] = eceSorted(pOrders[k]!, s.probs, y, cw);
    });
  }
  const by: SetMetrics["by_scorer"] = {};
  scorers.forEach((s, k) => {
    by[s.name] = { roc_auc: est(point[k].auc, reps[k].auc) };
    if (opts.pr) by[s.name].pr_auc = est(point[k].ap, reps[k].ap);
    if (s.probs) by[s.name].ece = est(point[k].ece, reps[k].ece);
  });
  const idx = new Map(scorers.map((s, k) => [s.name, k]));
  const diff: SetMetrics["diff_vs"] = {};
  for (const [a, bName] of opts.diffs) {
    const ka = idx.get(a)!;
    const kb = idx.get(bName)!;
    const dAuc = reps[ka].auc.map((x, i) => x - reps[kb].auc[i]);
    diff[a] ??= {};
    diff[a][bName] = { roc_auc: est(point[ka].auc - point[kb].auc, dAuc) };
    if (opts.pr) diff[a][bName].pr_auc = est(point[ka].ap - point[kb].ap, reps[ka].ap.map((x, i) => x - reps[kb].ap[i]));
  }
  return { n_pairs: n, n_pos: pos.length, by_scorer: by, diff_vs: diff };
}

/** Mean of per-source values with a bootstrap over sources. */
/** Weighted mean predicted probability and observed positive rate. */
export function meanPredObs(p: ArrayLike<number>, y: ArrayLike<number>, w: ArrayLike<number>) {
  let W = 0, sp = 0, sy = 0;
  for (let i = 0; i < p.length; i++) {
    W += w[i];
    sp += w[i] * p[i];
    sy += w[i] * y[i];
  }
  return { mean_predicted: sp / W, observed_rate: sy / W, ratio: sp / sy };
}

export function meanWithCI(values: number[], rng: Rng, B: number): Estimate {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const reps = new Float64Array(B);
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += values[rng.int(n)];
    reps[b] = s / n;
  }
  return est(mean, reps);
}

/** Paired bootstrap over sources: same resampled sources for every scorer. */
export function sourceMetrics(perScorer: Record<string, number[]>, rng: Rng, B: number): Record<string, Estimate> {
  const names = Object.keys(perScorer);
  const n = perScorer[names[0]].length;
  const reps: Record<string, Float64Array> = Object.fromEntries(names.map((k) => [k, new Float64Array(B)]));
  const pick = new Int32Array(n);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < n; i++) pick[i] = rng.int(n);
    for (const k of names) {
      let s = 0;
      for (let i = 0; i < n; i++) s += perScorer[k][pick[i]];
      reps[k][b] = s / n;
    }
  }
  return Object.fromEntries(names.map((k) => [k, est(perScorer[k].reduce((a, b) => a + b, 0) / n, reps[k])]));
}
