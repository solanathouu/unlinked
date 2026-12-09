// Frozen test inputs (eval/frozen/<setting>.json.gz): enough to recompute every test metric with no
// OpenAlex key. Per setting: the eligible terms at the test cutoff, every pair of them ever co-mentioned
// in the corpus window with its years (so the graph as of the cutoff and the labels are recomputed),
// the fitted models and the baseline calibrations. The evaluated pairs are not stored: they are
// redrawn with the same seeds (natural and swap sets), which also checks the sampling.
import { gunzipSync, gzipSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildGraph, type CoGraph, type Edge } from "../core/features.ts";
import type { Platt } from "../core/calibrate.ts";
import type { CalibratedModel } from "../core/confidence.ts";
import type { Corpus, Slice } from "./corpus.ts";
import { naturalSet, swapSet, type PairSet } from "./sets.ts";
import { makeRng } from "../core/rng.ts";

const SEED = 20261208;

export interface FrozenSetting {
  setting: string;
  T: number;
  k: number;
  m: number;
  terms: string[];
  orig_index: number[]; // term index in the experiment corpus (keys the per-pair random stream of the intervals)
  names: string[];
  df: number[];
  n_works: number;
  pairs: { a: number[]; b: number[]; off: number[]; years: number[] };
  models: Record<string, CalibratedModel>;
  base_platt: Record<string, Platt>;
  forecast: { points: Array<{ t: number; prevalence: number }>; train: number; forecast: number };
}

export const frozenPath = (setting: string) => `eval/frozen/${setting}.json.gz`;

export function freezeSetting(
  setting: string,
  c: Corpus,
  sl: Slice,
  models: Record<string, CalibratedModel>,
  basePlatt: Record<string, Platt>,
  forecast: FrozenSetting["forecast"],
): void {
  const el = Array.from(sl.eligibleList);
  const map = new Map(el.map((t, i) => [t, i]));
  const pairs = { a: [] as number[], b: [] as number[], off: [0] as number[], years: [] as number[] };
  for (let p = 0; p < c.pairKey.length; p++) {
    const key = c.pairKey[p];
    const u = Math.floor(key / c.V);
    const v = key - u * c.V;
    if (!sl.eligible[u] || !sl.eligible[v]) continue;
    pairs.a.push(map.get(u)!);
    pairs.b.push(map.get(v)!);
    for (let k = c.pairOff[p]; k < c.pairOff[p + 1]; k++) pairs.years.push(c.pairYears[k]);
    pairs.off.push(pairs.years.length);
  }
  const f: FrozenSetting = {
    setting,
    T: sl.T,
    k: sl.k,
    m: sl.m,
    terms: el.map((t) => c.termIds[t]),
    orig_index: el,
    names: el.map((t) => c.termNames[t]),
    df: el.map((t) => sl.g.df[t]),
    n_works: sl.nWorks,
    pairs,
    models,
    base_platt: basePlatt,
    forecast,
  };
  mkdirSync("eval/frozen", { recursive: true });
  writeFileSync(frozenPath(setting), gzipSync(JSON.stringify(f), { level: 9 }));
}

export interface Thawed {
  f: FrozenSetting;
  g: CoGraph;
  eligibleList: Int32Array;
  eligible: Uint8Array;
  isLinked: (u: number, v: number) => boolean;
  positives: Array<[number, number]>;
  uNeg: number;
  nat: PairSet; // redrawn: naturalSet(slice, makeRng(SEED + 1)), as in the experiments
  natWeight: number;
  hard: PairSet; // redrawn: swapSet(slice, makeRng(SEED + 2))
  corpus: Corpus; // corpus-shaped view of the frozen pairs (for the Relate cross-check)
  slice: Slice;
}

export function thawSetting(setting: string): Thawed {
  const f = JSON.parse(gunzipSync(readFileSync(frozenPath(setting))).toString()) as FrozenSetting;
  const n = f.terms.length;
  const edges: Edge[] = [];
  const positives: Array<[number, number]> = [];
  let windowOne = 0;
  const { a, b, off, years } = f.pairs;
  for (let p = 0; p < a.length; p++) {
    let before = 0;
    let inWindow = 0;
    for (let k = off[p]; k < off[p + 1]; k++) {
      if (years[k] < f.T) before++;
      else if (years[k] < f.T + 5) inWindow++;
    }
    if (before > 0) edges.push({ u: a[p], v: b[p], n: before });
    else if (inWindow >= f.m) positives.push([a[p], b[p]]);
    else if (inWindow > 0) windowOne++;
  }
  const g = buildGraph(n, f.n_works, f.df, edges);
  const isLinked = (u: number, v: number): boolean => {
    let lo = g.offsets[u];
    let hi = g.offsets[u + 1] - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (g.nbr[mid] === v) return true;
      if (g.nbr[mid] < v) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  };
  const eligibleList = Int32Array.from({ length: n }, (_, i) => i);
  const eligible = new Uint8Array(n).fill(1);
  const uNeg = (n * (n - 1)) / 2 - edges.length - positives.length;
  const corpus: Corpus = {
    V: n,
    termIds: f.terms,
    termNames: f.names,
    workYear: new Int16Array(0),
    workTerms: [],
    pairKey: Float64Array.from(a, (x, p) => x * n + b[p]),
    pairOff: Int32Array.from(off),
    pairYears: Int16Array.from(years),
  };
  const positiveKeys = new Set(positives.map(([u, v]) => u * n + v));
  const slice: Slice = {
    T: f.T, k: f.k, m: f.m, g, eligible, eligibleList, nWorks: f.n_works, linkedEligible: edges.length,
    positives, positiveKeys, windowOne, uNeg, isLinked,
  };
  const natural = naturalSet(slice, makeRng(SEED + 1));
  return { f, g, eligibleList, eligible, isLinked, positives, uNeg, nat: natural.set, natWeight: natural.weight, hard: swapSet(slice, makeRng(SEED + 2)), corpus, slice };
}
