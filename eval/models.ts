// Feature matrices, model fitting and scoring for the benchmark.
import { type CoGraph, type FeatureName, F, NF, pairFeatures, transform } from "../core/features.ts";
import { fitLogReg, logit } from "../core/logreg.ts";
import { fitPlatt, applyPlatt, fitIsotonic, applyIsotonic, reliability } from "../core/calibrate.ts";
import type { CalibratedModel } from "../core/confidence.ts";
import type { PairSet } from "./sets.ts";

export const LAMBDA = 1e-4;

/** Raw feature matrix (row-major, NF columns). */
export function rawMatrix(g: CoGraph, s: PairSet): Float64Array {
  const n = s.y.length;
  const X = new Float64Array(n * NF);
  const buf = new Float64Array(NF);
  for (let i = 0; i < n; i++) {
    pairFeatures(g, s.u[i], s.v[i], buf);
    X.set(buf, i * NF);
  }
  return X;
}

export function rowsOf(X: Float64Array, idx: ArrayLike<number>): Float64Array {
  const out = new Float64Array(idx.length * NF);
  for (let k = 0; k < idx.length; k++) out.set(X.subarray(idx[k] * NF, idx[k] * NF + NF), k * NF);
  return out;
}

export function designMatrix(raw: Float64Array, cols: FeatureName[]): Float64Array {
  const n = raw.length / NF;
  const d = cols.length;
  const X = new Float64Array(n * d);
  const out = new Float64Array(d);
  for (let i = 0; i < n; i++) {
    transform(raw.subarray(i * NF, i * NF + NF), cols, out);
    X.set(out, i * d);
  }
  return X;
}

export function logits(m: CalibratedModel, raw: Float64Array): Float64Array {
  const n = raw.length / NF;
  const d = m.cols.length;
  const X = designMatrix(raw, m.cols);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = logit(m.lr, X.subarray(i * d, i * d + d));
  return out;
}

export function calibrated(m: CalibratedModel, s: ArrayLike<number>): Float64Array {
  return Float64Array.from(s, (x) => (m.iso ? applyIsotonic(m.iso, x) : applyPlatt(m.platt, x)));
}

export interface FitResult {
  model: CalibratedModel;
  calibration: "platt" | "isotonic";
  val_ece_platt: number;
  val_positives: number;
}

/**
 * Fit the logistic model on train rows, calibrate on validation rows (prevalence-weighted).
 * trainW: optional row weights (bootstrap counts). valW: prevalence weights (times bootstrap counts).
 * allowIsotonic: protocol rule (more than 200 validation positives and Platt ECE above 0.01).
 */
export function fitCalibrated(
  cols: FeatureName[],
  rawTr: Float64Array,
  yTr: ArrayLike<number>,
  rawVa: Float64Array,
  yVa: ArrayLike<number>,
  valW: ArrayLike<number>,
  trainW?: ArrayLike<number>,
  allowIsotonic = true,
  init?: { coef: number[]; intercept: number; scaler: { mean: number[]; std: number[] } },
): FitResult {
  const d = cols.length;
  const nTr = yTr.length;
  const lr = fitLogReg(designMatrix(rawTr, cols), yTr, nTr, d, {
    lambda: LAMBDA,
    weights: trainW,
    init,
    scaler: init?.scaler,
  });
  const m: CalibratedModel = { cols, lr, platt: { a: 1, b: 0 } };
  const sVa = logits(m, rawVa);
  m.platt = fitPlatt(sVa, yVa, valW);
  let valPos = 0;
  for (let i = 0; i < yVa.length; i++) if (yVa[i] && valW[i] > 0) valPos++;
  const pPlatt = calibrated(m, sVa);
  const valEce = reliability(pPlatt, yVa, valW).ece;
  let calibration: "platt" | "isotonic" = "platt";
  if (allowIsotonic && valPos > 200 && valEce > 0.01) {
    m.iso = fitIsotonic(sVa, yVa, valW);
    calibration = "isotonic";
  }
  return { model: m, calibration, val_ece_platt: valEce, val_positives: valPos };
}

/** A single-feature baseline: raw score for ranking, Platt on log1p(score) (cosine: raw) for calibration. */
export function baselineScore(raw: Float64Array, name: FeatureName): Float64Array {
  const n = raw.length / NF;
  return Float64Array.from({ length: n }, (_, i) => raw[i * NF + F[name]]);
}
export const baselineCalInput = (name: FeatureName, x: number): number => (name === "cosine" ? x : Math.log1p(x));
