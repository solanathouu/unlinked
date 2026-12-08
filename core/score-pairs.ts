// Score (A, C) pairs as of a cutoff year for the app (protocol amendment A5).
// Input: works with their year and MeSH term ids (the model was trained on MeSH-only graphs).
// The graph uses works with year < cutoff and terms with at least k earlier works, exactly as in the benchmark.
import { buildGraph, type Edge } from "./features.ts";
import { pairInterval, weightHistograms, type ModelBundle } from "./confidence.ts";
import { forecastPrevalence, shiftProb } from "./prior.ts";

export interface ScoredPair {
  a: string;
  c: string;
  p: number | null; // calibrated probability that A and C are co-mentioned by >= 2 works within 5 years
  lo: number | null; // 90% interval, centred on p on the logit scale
  hi: number | null;
  abstain: boolean;
  reason: "ok" | "wide_interval" | "not_eligible" | "already_linked";
  prior_shift: { from: number; to: number } | null;
}

export function scorePairsAsOf(
  works: ReadonlyArray<{ year: number; terms: readonly string[] }>,
  cutoff: number,
  pairs: ReadonlyArray<readonly [string, string]>,
  bundle: ModelBundle,
  // priorShift defaults to false: in the era test (eval/results/era-1985.json, amendment A5) the A2 shift
  // made calibration worse (mean predicted / observed 1.18 without, 0.13 with). Opt in explicitly.
  opts: { k?: number; seed?: number; priorShift?: boolean } = {},
): ScoredPair[] {
  const k = opts.k ?? 5;
  const index = new Map<string, number>();
  const df: number[] = [];
  const termLists: number[][] = [];
  let nWorks = 0;
  for (const w of works) {
    if (w.year >= cutoff) continue;
    const ts = [...new Set(w.terms)].map((t) => {
      let i = index.get(t);
      if (i === undefined) {
        i = df.length;
        index.set(t, i);
        df.push(0);
      }
      return i;
    });
    if (ts.length === 0) continue;
    nWorks++;
    for (const i of ts) df[i]++;
    termLists.push(ts.sort((x, y) => x - y));
  }
  const V = df.length;
  const counts = new Map<number, number>();
  for (const ts of termLists)
    for (let x = 0; x < ts.length; x++) {
      if (df[ts[x]] < k) continue;
      for (let y = x + 1; y < ts.length; y++) {
        if (df[ts[y]] < k) continue;
        const key = ts[x] * V + ts[y];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  const edges: Edge[] = [];
  for (const [key, n] of counts) edges.push({ u: Math.floor(key / V), v: key % V, n });
  const g = buildGraph(V, nWorks, df, edges);
  const hist = weightHistograms(g);
  let shift: { from: number; to: number } | null = null;
  if ((opts.priorShift ?? false) && bundle.train_prevalence && bundle.forecast_points?.length) {
    shift = { from: bundle.train_prevalence, to: forecastPrevalence(bundle.forecast_points, cutoff) };
  }
  const adj = (x: number) => (shift ? shiftProb(x, shift.from, shift.to) : x);
  return pairs.map(([a, c]) => {
    const u = index.get(a);
    const v = index.get(c);
    const none = { a, c, p: null, lo: null, hi: null, abstain: true, prior_shift: shift };
    if (u === undefined || v === undefined || df[u] < k || df[v] < k) return { ...none, reason: "not_eligible" as const };
    if (counts.has(Math.min(u, v) * V + Math.max(u, v))) return { ...none, reason: "already_linked" as const };
    const r = pairInterval(g, u, v, bundle, hist, opts.seed);
    return {
      a,
      c,
      p: adj(r.p),
      lo: adj(r.lo),
      hi: adj(r.hi),
      abstain: r.abstain,
      reason: r.abstain ? ("wide_interval" as const) : ("ok" as const),
      prior_shift: shift,
    };
  });
}
