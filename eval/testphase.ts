// Everything computed on a test cutoff from the test graph, the test pairs and the fitted models.
// Shared by the experiments (main.ts, experiment.ts) and by `npm run eval -- verify`, which reruns it
// from the frozen inputs in eval/frozen/ with no OpenAlex key.
import { type CoGraph, type FeatureName, F, NF, pairFeatures } from "../core/features.ts";
import { sigmoid } from "../core/logreg.ts";
import { applyPlatt, reliability, type Platt } from "../core/calibrate.ts";
import { makeRng } from "../core/rng.ts";
import { firstPositiveRank, hitAt } from "../core/metrics.ts";
import type { CalibratedModel } from "../core/confidence.ts";
import { openSources, type PairSet } from "./sets.ts";
import { logits, calibrated, baselineScore, baselineCalInput } from "./models.ts";
import { evaluateSet, sourceMetrics, meanPredObs, type Scorer } from "./evaluate.ts";
import { shiftProb } from "./prior-shift.ts";
import { retainedMetrics, widthGrid, quant } from "./abstention.ts";

export const SEED = 20261208;
export const B = 1000;
export const BASELINES: FeatureName[] = ["pa", "cn", "aa", "cosine"];

/** What open discovery needs from a test slice. */
export interface TestGraph {
  g: CoGraph;
  eligibleList: Int32Array;
  isLinked: (u: number, v: number) => boolean;
  positives: Array<[number, number]>;
}

/** Scorers in a fixed order: the models, optionally the uncalibrated `full`, then the baselines. */
export function scorersFor(raw: Float64Array, models: Record<string, CalibratedModel>, basePlatt: Record<string, Platt>, withUncalibrated: boolean): Scorer[] {
  const out: Scorer[] = [];
  for (const [name, m] of Object.entries(models)) {
    const s = logits(m, raw);
    out.push({ name, scores: s, probs: calibrated(m, s) });
  }
  if (withUncalibrated) {
    const sFull = logits(models.full, raw);
    out.push({ name: "full_uncalibrated", scores: sFull, probs: Float64Array.from(sFull, sigmoid) });
  }
  for (const b of BASELINES) {
    const s = baselineScore(raw, b);
    out.push({ name: b, scores: s, probs: Float64Array.from(s, (x) => applyPlatt(basePlatt[b], baselineCalInput(b, x))) });
  }
  return out;
}

export function naturalAndHard(scNat: Scorer[], scHard: Scorer[], nat: PairSet, hard: PairSet, diffs: Array<[string, string]>) {
  const natural = evaluateSet(scNat, nat.y, nat.w, makeRng(SEED + 3), B, { pr: true, diffs });
  const hardM = evaluateSet(
    scHard.filter((s) => s.name !== "full_uncalibrated").map((s) => ({ name: s.name, scores: s.scores })),
    hard.y,
    hard.w,
    makeRng(SEED + 4),
    B,
    { pr: false, diffs },
  );
  return { natural, hard: hardM };
}

/** Amendment A2 on the calibrated probabilities pBefore. Main adds the oracle and the reliability bins after the shift. */
export function priorShiftBlock(
  pBefore: Float64Array,
  nat: PairSet,
  fc: { points: Array<{ t: number; prevalence: number }>; train: number; forecast: number; test: number },
  main: boolean,
) {
  const pAfter = Float64Array.from(pBefore, (p) => shiftProb(p, fc.train, fc.forecast));
  const scorers: Scorer[] = [
    { name: "before", scores: pBefore, probs: pBefore },
    { name: "after", scores: pAfter, probs: pAfter },
  ];
  const pOracle = main ? Float64Array.from(pBefore, (p) => shiftProb(p, fc.train, fc.test)) : null;
  if (pOracle) scorers.push({ name: "oracle", scores: pOracle, probs: pOracle });
  const ev = evaluateSet(scorers, nat.y, nat.w, makeRng(SEED + 20), B, { pr: false, diffs: [], auc: false });
  const out: Record<string, unknown> = {
    forecast_points: fc.points,
    train_prevalence: fc.train,
    forecast_prevalence: fc.forecast,
    test_prevalence: fc.test,
    ece: main ? { before: ev.by_scorer.before.ece, after: ev.by_scorer.after.ece, oracle: ev.by_scorer.oracle.ece } : { before: ev.by_scorer.before.ece, after: ev.by_scorer.after.ece },
    mean_pred_obs: main
      ? { before: meanPredObs(pBefore, nat.y, nat.w), after: meanPredObs(pAfter, nat.y, nat.w), oracle: meanPredObs(pOracle!, nat.y, nat.w) }
      : { before: meanPredObs(pBefore, nat.y, nat.w), after: meanPredObs(pAfter, nat.y, nat.w) },
  };
  if (main) out.reliability_after = reliability(pAfter, nat.y, nat.w);
  out.helped = ev.by_scorer.after.ece!.ci95[1] < ev.by_scorer.before.ece!.ci95[0];
  return out;
}

/** ROC AUC per quartile of deg_min over the natural test set. */
export function degreeBinsBlock(rawTe: Float64Array, nat: PairSet, scTe: Scorer[]) {
  const degMin = Float64Array.from({ length: nat.y.length }, (_, i) => rawTe[i * NF + F.deg_min]);
  const sortedDeg = Array.from(degMin).sort((a, b) => a - b);
  const q = [0.25, 0.5, 0.75].map((p) => sortedDeg[Math.floor(p * (sortedDeg.length - 1))]);
  const edges = [-Infinity, ...q, Infinity];
  const bins = [];
  for (let k = 0; k < 4; k++) {
    const idx: number[] = [];
    for (let i = 0; i < degMin.length; i++) if (degMin[i] > edges[k] && degMin[i] <= edges[k + 1]) idx.push(i);
    const y = Uint8Array.from(idx, (i) => nat.y[i]);
    const npos = y.reduce((a, b) => a + b, 0);
    const label = `deg_min in (${edges[k] === -Infinity ? 0 : edges[k]}, ${edges[k + 1] === Infinity ? "max" : edges[k + 1]}]`;
    if (npos < 5 || npos === y.length) {
      bins.push({ bin: label, n_pairs: idx.length, n_pos: npos, metrics: null });
      continue;
    }
    const sc = scTe.filter((s) => s.name !== "full_uncalibrated").map((s) => ({ name: s.name, scores: Float64Array.from(idx, (i) => s.scores[i]) }));
    const m = evaluateSet(sc, y, new Float64Array(idx.length).fill(1), makeRng(SEED + 10 + k), B, {
      pr: false,
      diffs: BASELINES.map((b) => ["full", b] as [string, string]).concat([["full_cos", "cosine"]]),
    });
    bins.push({ bin: label, n_pairs: idx.length, n_pos: npos, metrics: m });
  }
  return { edges_deg_min_quartiles: q, bins };
}

/** Open discovery: up to 300 source terms, every unlinked eligible candidate ranked. */
export function openDiscoveryBlock(t: TestGraph, models: Record<string, CalibratedModel>, names: string[]) {
  const sources = openSources(t as Parameters<typeof openSources>[0], makeRng(SEED + 5), 300);
  const posBySource = new Map<number, Set<number>>();
  for (const [u, v] of t.positives) {
    if (!posBySource.has(u)) posBySource.set(u, new Set());
    if (!posBySource.has(v)) posBySource.set(v, new Set());
    posBySource.get(u)!.add(v);
    posBySource.get(v)!.add(u);
  }
  const rr: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  const hit: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  let candidatesTotal = 0;
  const buf = new Float64Array(NF);
  for (const u of sources) {
    const cands: number[] = [];
    for (const v of t.eligibleList) if (v !== u && !t.isLinked(u, v)) cands.push(v);
    candidatesTotal += cands.length;
    const raw = new Float64Array(cands.length * NF);
    cands.forEach((v, k) => {
      pairFeatures(t.g, u, v, buf);
      raw.set(buf, k * NF);
    });
    const y = Uint8Array.from(cands, (v) => (posBySource.get(u)!.has(v) ? 1 : 0));
    for (const name of names) {
      const s = name in models ? logits(models[name], raw) : baselineScore(raw, name as FeatureName);
      const rank = firstPositiveRank(s, y);
      rr[name].push(1 / rank);
      hit[name].push(hitAt(rank, 10));
    }
  }
  return {
    sources: sources.length,
    mean_candidates_per_source: candidatesTotal / sources.length,
    mrr: sourceMetrics(rr, makeRng(SEED + 6), B),
    hit_at_10: sourceMetrics(hit, makeRng(SEED + 7), B),
  };
}

/** Test side of an abstention rule whose threshold was chosen on validation. */
export function abstentionTestBlock(p: Float64Array, width: Float64Array, sample: PairSet, threshold: number) {
  return {
    test_curve: widthGrid(width, sample).map((w) => retainedMetrics(p, width, sample, w)),
    test_at_threshold: retainedMetrics(p, width, sample, threshold),
    test_width_quantiles: { p10: quant(width, 0.1), p50: quant(width, 0.5), p90: quant(width, 0.9) },
  };
}
