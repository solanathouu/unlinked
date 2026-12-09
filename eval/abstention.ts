// Replicate refits, per-pair intervals and abstention threshold selection (protocol A1),
// shared by the main experiment and the era model (A5).
import type { CoGraph, FeatureName } from "../core/features.ts";
import { fitLogReg, logit, type LogReg } from "../core/logreg.ts";
import { fitPlatt } from "../core/calibrate.ts";
import { shuffle, type Rng } from "../core/rng.ts";
import { resampleCounts, stratifiedCounts } from "../core/bootstrap.ts";
import { rocAuc, averagePrecision } from "../core/metrics.ts";
import { type CalibratedModel, type ModelBundle, pairInterval, weightHistograms } from "../core/confidence.ts";
import { subset, type PairSet } from "./sets.ts";

/** Bootstrap replicates: logistic refit on a stratified resample of train (warm start), Platt refit on a resample of validation. */
export function fitReplicates(
  cols: FeatureName[],
  XTr: Float64Array,
  setTr: PairSet,
  XVa: Float64Array,
  setVa: PairSet,
  main: LogReg,
  n: number,
  rng: Rng,
): CalibratedModel[] {
  const replicates: CalibratedModel[] = [];
  const idx = Int32Array.from({ length: setTr.y.length }, (_, i) => i);
  const groupsTr = [idx.filter((i) => setTr.y[i] === 1), idx.filter((i) => setTr.y[i] === 0)];
  const countsTr = new Float64Array(setTr.y.length);
  const countsVa = new Float64Array(setVa.y.length);
  const d = cols.length;
  for (let r = 0; r < n; r++) {
    stratifiedCounts(groupsTr, setTr.y.length, rng, countsTr);
    const lr = fitLogReg(XTr, setTr.y, setTr.y.length, d, { lambda: 1e-4, weights: countsTr, init: main, scaler: main.scaler });
    resampleCounts(setVa.y.length, rng, countsVa);
    const s = new Float64Array(setVa.y.length);
    for (let i = 0; i < s.length; i++) s[i] = logit(lr, XVa.subarray(i * d, i * d + d));
    const wv = Float64Array.from(countsVa, (c, i) => c * setVa.w[i]);
    replicates.push({ cols, lr, platt: fitPlatt(s, setVa.y, wv) });
  }
  return replicates;
}

/** All positives plus a sample of negatives, negative weights rescaled. */
export function abstentionSample(s: PairSet, rng: Rng, nNeg: number): { set: PairSet; note: string } {
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < s.y.length; i++) (s.y[i] ? pos : neg).push(i);
  const keep = shuffle(neg, rng).slice(0, Math.min(nNeg, neg.length));
  const scale = neg.length / keep.length;
  const sub = subset(s, pos.concat(keep).sort((a, b) => a - b));
  for (let i = 0; i < sub.y.length; i++) if (!sub.y[i]) sub.w[i] *= scale;
  return { set: sub, note: `all ${pos.length} positives + ${keep.length} of ${neg.length} sampled negatives (weights rescaled by ${scale.toFixed(3)})` };
}

export function intervalsFor(g: CoGraph, s: PairSet, bundle: ModelBundle, seed: number, keyOf: (i: number) => number = (i) => i) {
  const hist = weightHistograms(g);
  const n = s.y.length;
  const p = new Float64Array(n);
  const widthAbsRaw = new Float64Array(n); // pre-registered: raw hi - lo
  const widthLogit = new Float64Array(n); // amendment A1
  let rawExcludes = 0;
  for (let i = 0; i < n; i++) {
    const r = pairInterval(g, s.u[i], s.v[i], bundle, hist, seed, [keyOf(s.u[i]), keyOf(s.v[i])]);
    p[i] = r.p;
    widthAbsRaw[i] = r.raw_hi - r.raw_lo;
    widthLogit[i] = r.width_logit;
    if (r.p < r.raw_lo || r.p > r.raw_hi) rawExcludes++;
  }
  return { p, widthAbsRaw, widthLogit, rawExcludesShare: rawExcludes / n };
}

export function retainedMetrics(p: Float64Array, width: Float64Array, s: PairSet, w: number) {
  const idx: number[] = [];
  let W = 0;
  let Wk = 0;
  for (let i = 0; i < p.length; i++) {
    W += s.w[i];
    if (width[i] <= w) {
      idx.push(i);
      Wk += s.w[i];
    }
  }
  const pp = Float64Array.from(idx, (i) => p[i]);
  const yy = Uint8Array.from(idx, (i) => s.y[i]);
  const ww = Float64Array.from(idx, (i) => s.w[i]);
  return {
    width_threshold: w,
    coverage: Wk / W,
    positives_retained: yy.reduce((a, b) => a + b, 0),
    roc_auc: rocAuc(pp, yy),
    pr_auc: averagePrecision(pp, yy, ww),
  };
}

/** Thresholds at weighted coverage 0.05, 0.10, ..., 1.00 plus every 0.01 between 0.80 and 1.00. */
export function widthGrid(width: Float64Array, s: PairSet): number[] {
  const order = Array.from(width.keys()).sort((a, b) => width[a] - width[b]);
  const W = s.w.reduce((a, b) => a + b, 0);
  const targets = new Set<number>();
  for (let c = 5; c <= 100; c += 5) targets.add(c / 100);
  for (let c = 80; c <= 100; c++) targets.add(c / 100);
  const out: number[] = [];
  let cum = 0;
  const ts = Array.from(targets).sort((a, b) => a - b);
  let t = 0;
  for (const i of order) {
    cum += s.w[i];
    while (t < ts.length && cum >= ts[t] * W - 1e-9) {
      out.push(width[i]);
      t++;
    }
  }
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

/** A1 criterion: maximum retained weighted PR AUC with coverage >= 0.8. */
export function chooseThreshold(p: Float64Array, width: Float64Array, s: PairSet) {
  const curve = widthGrid(width, s).map((w) => retainedMetrics(p, width, s, w));
  const ok = curve.filter((r) => r.coverage >= 0.8);
  const chosen = ok.reduce((a, b) => (b.pr_auc > a.pr_auc ? b : a), ok[0]);
  return { curve, chosen };
}

export const quant = (x: Float64Array, q: number): number => {
  const v = Array.from(x).sort((a, b) => a - b);
  return v[Math.floor(q * (v.length - 1))];
};
