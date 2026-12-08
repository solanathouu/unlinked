// Probability calibration (Platt, isotonic) and reliability / ECE.
import { fitLogReg, sigmoid } from "./logreg.ts";

export interface Platt {
  a: number;
  b: number;
}

/** Platt scaling: p = sigmoid(a * s + b), fitted by weighted maximum likelihood on scores s. */
export function fitPlatt(scores: ArrayLike<number>, y: ArrayLike<number>, weights?: ArrayLike<number>): Platt {
  const n = scores.length;
  const X = Float64Array.from(scores);
  const m = fitLogReg(X, y, n, 1, { lambda: 0, weights, scaler: null });
  return { a: m.coef[0], b: m.intercept };
}

export const applyPlatt = (c: Platt, s: number): number => sigmoid(c.a * s + c.b);

export interface Isotonic {
  x: number[]; // block upper score bounds, increasing
  p: number[]; // block probabilities
}

/** Weighted isotonic regression (pool adjacent violators), non-decreasing in score. */
export function fitIsotonic(scores: ArrayLike<number>, y: ArrayLike<number>, weights?: ArrayLike<number>): Isotonic {
  const idx = Array.from({ length: scores.length }, (_, i) => i).sort((a, b) => scores[a] - scores[b]);
  const val: number[] = [];
  const wt: number[] = [];
  const hi: number[] = [];
  for (const i of idx) {
    const w = weights ? weights[i] : 1;
    if (w === 0) continue;
    val.push(y[i]);
    wt.push(w);
    hi.push(scores[i]);
    while (val.length > 1 && val[val.length - 2] >= val[val.length - 1]) {
      const w2 = wt.pop()!;
      const v2 = val.pop()!;
      const h2 = hi.pop()!;
      const w1 = wt[wt.length - 1];
      val[val.length - 1] = (val[val.length - 1] * w1 + v2 * w2) / (w1 + w2);
      wt[wt.length - 1] = w1 + w2;
      hi[hi.length - 1] = h2;
    }
  }
  return { x: hi, p: val };
}

export function applyIsotonic(c: Isotonic, s: number): number {
  let lo = 0;
  let h = c.x.length - 1;
  if (s > c.x[h]) return c.p[h];
  while (lo < h) {
    const mid = (lo + h) >> 1;
    if (c.x[mid] >= s) h = mid;
    else lo = mid + 1;
  }
  return c.p[lo];
}

export interface ReliabilityBin {
  p_lo: number;
  p_hi: number;
  mean_p: number;
  frac_pos: number;
  weight: number; // share of total weight
  n: number; // pairs in the bin (unweighted)
}

/** Adaptive (equal weighted mass) reliability bins and expected calibration error. */
export function reliability(
  p: ArrayLike<number>,
  y: ArrayLike<number>,
  weights?: ArrayLike<number>,
  nBins = 15,
): { bins: ReliabilityBin[]; ece: number } {
  const n = p.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => p[a] - p[b]);
  let W = 0;
  for (let i = 0; i < n; i++) W += weights ? weights[i] : 1;
  const bins: ReliabilityBin[] = [];
  let ece = 0;
  let k = 0;
  let cum = 0;
  for (let bIdx = 0; bIdx < nBins && k < n; bIdx++) {
    const target = (W * (bIdx + 1)) / nBins;
    let sw = 0, sp = 0, sy = 0, cnt = 0;
    const start = k;
    while (k < n && (cum + sw < target - 1e-9 || cnt === 0 || bIdx === nBins - 1)) {
      const i = idx[k];
      const w = weights ? weights[i] : 1;
      sw += w;
      sp += w * p[i];
      sy += w * y[i];
      cnt++;
      k++;
      // keep ties together
      while (k < n && p[idx[k]] === p[idx[k - 1]]) {
        const j = idx[k];
        const wj = weights ? weights[j] : 1;
        sw += wj;
        sp += wj * p[j];
        sy += wj * y[j];
        cnt++;
        k++;
      }
    }
    if (sw === 0) continue;
    const meanP = sp / sw;
    const frac = sy / sw;
    bins.push({ p_lo: p[idx[start]], p_hi: p[idx[k - 1]], mean_p: meanP, frac_pos: frac, weight: sw / W, n: cnt });
    ece += (sw / W) * Math.abs(meanP - frac);
    cum += sw;
  }
  return { bins, ece };
}

/**
 * ECE with adaptive bins on a precomputed ascending order of p (fast path for the bootstrap).
 * Bins hold equal weighted mass; ties may straddle a bin edge here (unlike `reliability`).
 */
export function eceSorted(order: Int32Array, p: ArrayLike<number>, y: ArrayLike<number>, w: ArrayLike<number>, nBins = 15): number {
  let W = 0;
  for (let k = 0; k < order.length; k++) W += w[order[k]];
  if (W === 0) return NaN;
  let ece = 0, bin = 0, sw = 0, sp = 0, sy = 0, cum = 0;
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    const wi = w[i];
    if (wi === 0) continue;
    sw += wi;
    sp += wi * p[i];
    sy += wi * y[i];
    cum += wi;
    if (cum >= (W * (bin + 1)) / nBins - 1e-9 || k === order.length - 1) {
      ece += Math.abs(sp - sy) / W;
      sw = sp = sy = 0;
      bin++;
    }
  }
  if (sw > 0) ece += Math.abs(sp - sy) / W;
  return ece;
}
