// Benchmark corpus: works -> term indices -> dated pair index -> graph as of a cutoff, labels.
import { buildGraph, type CoGraph, type Edge } from "../core/features.ts";

export interface BenchWork {
  year: number;
  terms: string[]; // MeSH descriptor UIs after the stop list, deduplicated
}

export interface Corpus {
  V: number;
  termIds: string[]; // index -> descriptor UI
  termNames: string[];
  workYear: Int16Array;
  workTerms: Int32Array[]; // sorted term indices per work
  // dated pair index: unique pairs sorted by key = u * V + v (u < v), years sorted per pair
  pairKey: Float64Array;
  pairOff: Int32Array; // length nPairs + 1
  pairYears: Int16Array;
}

export function buildCorpus(works: BenchWork[], names: Map<string, string>): Corpus {
  const index = new Map<string, number>();
  const termIds: string[] = [];
  for (const w of works)
    for (const t of w.terms)
      if (!index.has(t)) {
        index.set(t, termIds.length);
        termIds.push(t);
      }
  const V = termIds.length;
  const workYear = new Int16Array(works.length);
  const workTerms: Int32Array[] = [];
  let nInst = 0;
  works.forEach((w, i) => {
    workYear[i] = w.year;
    const ts = Int32Array.from(new Set(w.terms.map((t) => index.get(t)!))).sort();
    workTerms.push(ts);
    nInst += (ts.length * (ts.length - 1)) / 2;
  });
  // pair instances (key, year), sorted by key then year
  const keys = new Float64Array(nInst);
  const yrs = new Int16Array(nInst);
  let p = 0;
  for (let i = 0; i < works.length; i++) {
    const ts = workTerms[i];
    for (let a = 0; a < ts.length; a++)
      for (let b = a + 1; b < ts.length; b++) {
        keys[p] = ts[a] * V + ts[b];
        yrs[p++] = workYear[i];
      }
  }
  const order = new Int32Array(nInst);
  for (let i = 0; i < nInst; i++) order[i] = i;
  order.sort((x, y) => keys[x] - keys[y] || yrs[x] - yrs[y]);
  const pk: number[] = [];
  const off: number[] = [0];
  const pairYears = new Int16Array(nInst);
  for (let k = 0; k < nInst; k++) {
    const i = order[k];
    pairYears[k] = yrs[i];
    if (pk.length === 0 || keys[i] !== pk[pk.length - 1]) {
      if (pk.length > 0) off.push(k);
      pk.push(keys[i]);
    }
  }
  off.push(nInst);
  return {
    V,
    termIds,
    termNames: termIds.map((t) => names.get(t) ?? t),
    workYear,
    workTerms,
    pairKey: Float64Array.from(pk),
    pairOff: Int32Array.from(off),
    pairYears,
  };
}

/** Number of years in the sorted slice [s, e) that are < y. */
function countBelow(ys: Int16Array, s: number, e: number, y: number): number {
  let lo = s;
  let hi = e;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ys[m] < y) lo = m + 1;
    else hi = m;
  }
  return lo - s;
}

export interface Slice {
  T: number;
  k: number;
  m: number;
  g: CoGraph;
  eligible: Uint8Array;
  eligibleList: Int32Array;
  nWorks: number; // N_T
  linkedEligible: number; // eligible pairs with n_T > 0
  positives: Array<[number, number]>; // u < v
  positiveKeys: Set<number>;
  windowOne: number; // eligible unlinked pairs with exactly 1 co-mention in the window (counted as negatives)
  uNeg: number; // exact number of eligible unlinked non-positive pairs
  isLinked: (u: number, v: number) => boolean;
}

/** Graph as of the end of year T-1 on eligible terms (df >= k), and labels from [T, T+4]. */
export function sliceAt(c: Corpus, T: number, k = 5, m = 2): Slice {
  const df = new Float64Array(c.V);
  let nWorks = 0;
  for (let i = 0; i < c.workTerms.length; i++) {
    if (c.workYear[i] >= T || c.workTerms[i].length === 0) continue;
    nWorks++;
    for (const t of c.workTerms[i]) df[t]++;
  }
  const eligible = new Uint8Array(c.V);
  const el: number[] = [];
  for (let t = 0; t < c.V; t++)
    if (df[t] >= k) {
      eligible[t] = 1;
      el.push(t);
    }
  const edges: Edge[] = [];
  const positives: Array<[number, number]> = [];
  const positiveKeys = new Set<number>();
  let windowOne = 0;
  const nPairs = c.pairKey.length;
  for (let p = 0; p < nPairs; p++) {
    const key = c.pairKey[p];
    const u = Math.floor(key / c.V);
    const v = key - u * c.V;
    if (!eligible[u] || !eligible[v]) continue;
    const s = c.pairOff[p];
    const e = c.pairOff[p + 1];
    const before = countBelow(c.pairYears, s, e, T);
    if (before > 0) {
      edges.push({ u, v, n: before });
      continue;
    }
    const inWindow = countBelow(c.pairYears, s, e, T + 5) - before;
    if (inWindow >= m) {
      positives.push([u, v]);
      positiveKeys.add(key);
    } else if (inWindow > 0) windowOne++;
  }
  const g = buildGraph(c.V, nWorks, df, edges);
  const nE = el.length;
  const uNeg = (nE * (nE - 1)) / 2 - edges.length - positives.length;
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
  return {
    T, k, m, g, eligible, eligibleList: Int32Array.from(el), nWorks,
    linkedEligible: edges.length, positives, positiveKeys, windowOne, uNeg, isLinked,
  };
}

/** Pair key with u < v. */
export const pairKeyOf = (V: number, a: number, b: number): number => (a < b ? a * V + b : b * V + a);
