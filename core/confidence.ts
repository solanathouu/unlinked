// Calibrated scoring of one pair and its per-hypothesis interval.
// Interval = percentiles over model replicates (refitted on bootstrap resamples of the
// train and validation pairs) combined with resampled evidence (each edge count n around
// the pair replaced by a Poisson(n) draw, i.e. a bootstrap resample of the supporting works).
import { type CoGraph, type FeatureName, NF, pairFeatures, transform } from "./features.ts";
import { type LogReg, logit } from "./logreg.ts";
import { type Platt, type Isotonic, applyPlatt, applyIsotonic } from "./calibrate.ts";
import { type Rng, makeRng } from "./rng.ts";
import { quantile } from "./bootstrap.ts";

export interface CalibratedModel {
  cols: FeatureName[];
  lr: LogReg;
  platt: Platt;
  iso?: Isotonic; // used instead of Platt when present
}

/** Everything the pipeline needs to fill p / lo / hi / abstain (serialisable as JSON). */
export interface ModelBundle {
  name: string;
  version: string;
  trained_on: string;
  calibration: string;
  main: CalibratedModel;
  replicates: CalibratedModel[];
  level: number; // 0.9
  abstain_width: number; // abstain when hi - lo > abstain_width
}

const raw = new Float64Array(NF);

export function scoreRaw(m: CalibratedModel, rawFeatures: Float64Array): number {
  const s = logit(m.lr, transform(rawFeatures, m.cols));
  return m.iso ? applyIsotonic(m.iso, s) : applyPlatt(m.platt, s);
}

export function scorePair(g: CoGraph, u: number, v: number, m: CalibratedModel): number {
  return scoreRaw(m, pairFeatures(g, u, v, raw));
}

/** Per-node counts of incident edges with weight 1..8 (used to resample degrees). */
export function weightHistograms(g: CoGraph): Int32Array {
  const h = new Int32Array(g.nTerms * 8);
  for (let x = 0; x < g.nTerms; x++)
    for (let k = g.offsets[x]; k < g.offsets[x + 1]; k++) {
      const n = g.w[k];
      if (n <= 8) h[x * 8 + (n - 1)]++;
    }
  return h;
}

function binomial(c: number, q: number, rng: Rng): number {
  if (c * q * (1 - q) > 25) {
    let u = rng.next();
    while (u === 0) u = rng.next();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
    return Math.min(c, Math.max(0, Math.round(c * q + z * Math.sqrt(c * q * (1 - q)))));
  }
  let s = 0;
  for (let i = 0; i < c; i++) if (rng.next() < q) s++;
  return s;
}

/** Resampled degree: each incident edge of weight k vanishes with probability exp(-k) (Poisson draw of 0). */
function resampleDeg(g: CoGraph, hist: Int32Array, x: number, rng: Rng): number {
  let dropped = 0;
  for (let k = 1; k <= 8; k++) {
    const c = hist[x * 8 + k - 1];
    if (c > 0) dropped += binomial(c, Math.exp(-k), rng);
  }
  return g.deg[x] - dropped;
}

export interface PairScore {
  p: number;
  lo: number;
  hi: number;
  abstain: boolean;
}

/**
 * Calibrated probability of the pair with its interval. `hist` = weightHistograms(g), computed once per graph.
 * Deterministic for a given seed.
 */
export function pairInterval(
  g: CoGraph,
  u: number,
  v: number,
  bundle: ModelBundle,
  hist: Int32Array,
  seed = 20261208,
): PairScore {
  const rng = makeRng(seed ^ (u * 73856093) ^ (v * 19349663));
  const p = scorePair(g, u, v, bundle.main);
  const du = g.offsets[u + 1] - g.offsets[u];
  const dv = g.offsets[v + 1] - g.offsets[v];
  const wu = new Float64Array(du);
  const wv = new Float64Array(dv);
  // positions of common neighbours
  const pu: number[] = [];
  const pv: number[] = [];
  let i = g.offsets[u];
  let j = g.offsets[v];
  while (i < g.offsets[u + 1] && j < g.offsets[v + 1]) {
    const a = g.nbr[i];
    const b = g.nbr[j];
    if (a < b) i++;
    else if (a > b) j++;
    else {
      pu.push(i - g.offsets[u]);
      pv.push(j - g.offsets[v]);
      i++;
      j++;
    }
  }
  const reps = new Float64Array(bundle.replicates.length);
  const f = new Float64Array(NF);
  for (let r = 0; r < bundle.replicates.length; r++) {
    for (let k = 0; k < pu.length; k++) {
      wu[pu[k]] = rng.poisson(g.w[g.offsets[u] + pu[k]]);
      wv[pv[k]] = rng.poisson(g.w[g.offsets[v] + pv[k]]);
    }
    const ov = {
      wu,
      wv,
      degU: resampleDeg(g, hist, u, rng),
      degV: resampleDeg(g, hist, v, rng),
      dfU: rng.poisson(g.df[u]),
      dfV: rng.poisson(g.df[v]),
    };
    reps[r] = scoreRaw(bundle.replicates[r], pairFeatures(g, u, v, f, ov));
  }
  reps.sort();
  const a = (1 - bundle.level) / 2;
  const lo = quantile(reps, a);
  const hi = quantile(reps, 1 - a);
  return { p, lo, hi, abstain: hi - lo > bundle.abstain_width };
}
