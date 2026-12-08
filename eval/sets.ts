// Evaluation sets: natural-prevalence sample, degree-matched swap negatives, open-discovery sources.
import type { Rng } from "../core/rng.ts";
import { shuffle } from "../core/rng.ts";
import { pairKeyOf, type Slice } from "./corpus.ts";

export interface PairSet {
  u: Int32Array;
  v: Int32Array;
  y: Uint8Array;
  w: Float64Array; // prevalence weight: 1 for positives, uNeg / nNegSampled for negatives
}

export function toPairSet(pairs: Array<[number, number, number, number]>): PairSet {
  return {
    u: Int32Array.from(pairs, (p) => p[0]),
    v: Int32Array.from(pairs, (p) => p[1]),
    y: Uint8Array.from(pairs, (p) => p[2]),
    w: Float64Array.from(pairs, (p) => p[3]),
  };
}

export function subset(s: PairSet, idx: ArrayLike<number>): PairSet {
  return {
    u: Int32Array.from(idx, (i) => s.u[i]),
    v: Int32Array.from(idx, (i) => s.v[i]),
    y: Uint8Array.from(idx, (i) => s.y[i]),
    w: Float64Array.from(idx, (i) => s.w[i]),
  };
}

/** All positives plus `ratio` uniform negatives per positive (capped), without replacement. */
export function naturalSet(sl: Slice, rng: Rng, ratio = 100, cap = 500_000): { set: PairSet; nNeg: number; weight: number } {
  const V = sl.g.nTerms;
  const el = sl.eligibleList;
  const nNeg = Math.min(cap, ratio * sl.positives.length, sl.uNeg);
  const seen = new Set<number>();
  const rows: Array<[number, number, number, number]> = [];
  for (const [u, v] of sl.positives) rows.push([u, v, 1, 1]);
  const weight = sl.uNeg / nNeg;
  while (seen.size < nNeg) {
    const a = el[rng.int(el.length)];
    const b = el[rng.int(el.length)];
    if (a === b) continue;
    const key = pairKeyOf(V, a, b);
    if (seen.has(key) || sl.positiveKeys.has(key) || sl.isLinked(a, b)) continue;
    seen.add(key);
    rows.push([Math.min(a, b), Math.max(a, b), 0, weight]);
  }
  return { set: toPairSet(rows), nNeg, weight };
}

/** Degree deciles of eligible terms in the graph (0..9). */
export function degreeDeciles(sl: Slice): Int8Array {
  const el = Array.from(sl.eligibleList).sort((a, b) => sl.g.deg[a] - sl.g.deg[b] || a - b);
  const dec = new Int8Array(sl.g.nTerms).fill(-1);
  el.forEach((t, i) => (dec[t] = Math.floor((10 * i) / el.length)));
  return dec;
}

/** One swap negative per positive: a random endpoint replaced by a same-decile term, unlinked and not positive. */
export function swapSet(sl: Slice, rng: Rng): PairSet {
  const V = sl.g.nTerms;
  const dec = degreeDeciles(sl);
  const byDec: number[][] = Array.from({ length: 10 }, () => []);
  for (const t of sl.eligibleList) byDec[dec[t]].push(t);
  const rows: Array<[number, number, number, number]> = [];
  const used = new Set<number>();
  for (const [u, v] of sl.positives) {
    rows.push([u, v, 1, 1]);
    const keep = rng.next() < 0.5 ? u : v;
    const swap = keep === u ? v : u;
    const pool = byDec[dec[swap]];
    for (let tries = 0; tries < 1000; tries++) {
      const c = pool[rng.int(pool.length)];
      if (c === keep || c === swap) continue;
      const key = pairKeyOf(V, keep, c);
      if (used.has(key) || sl.positiveKeys.has(key) || sl.isLinked(keep, c)) continue;
      used.add(key);
      rows.push([Math.min(keep, c), Math.max(keep, c), 0, 1]);
      break;
    }
  }
  return toPairSet(rows);
}

/** Seeded split by pair, stratified by label: returns [trainIdx, valIdx]. */
export function splitByPair(s: PairSet, rng: Rng, trainFrac = 0.7): [number[], number[]] {
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < s.y.length; i++) (s.y[i] ? pos : neg).push(i);
  shuffle(pos, rng);
  shuffle(neg, rng);
  const cp = Math.round(pos.length * trainFrac);
  const cn = Math.round(neg.length * trainFrac);
  const tr = pos.slice(0, cp).concat(neg.slice(0, cn)).sort((a, b) => a - b);
  const va = pos.slice(cp).concat(neg.slice(cn)).sort((a, b) => a - b);
  return [tr, va];
}

/** Up to n source terms among those with at least one positive (seeded). */
export function openSources(sl: Slice, rng: Rng, n = 300): number[] {
  const s = new Set<number>();
  for (const [u, v] of sl.positives) {
    s.add(u);
    s.add(v);
  }
  const all = Array.from(s).sort((a, b) => a - b);
  return shuffle(all, rng).slice(0, n).sort((a, b) => a - b);
}
