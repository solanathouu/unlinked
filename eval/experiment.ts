// Lighter experiment used by amendments A3 (domain transfer) and A4 (robustness cutoff):
// same sets, model, baselines, natural and hard sets, open discovery, A2 prior shift.
import { execSync } from "node:child_process";
import { type FeatureName, FEATURE_SETS, NF, pairFeatures } from "../core/features.ts";
import { fitPlatt, applyPlatt, reliability } from "../core/calibrate.ts";
import { makeRng } from "../core/rng.ts";
import { firstPositiveRank, hitAt } from "../core/metrics.ts";
import type { CalibratedModel } from "../core/confidence.ts";
import type { Corpus, Slice } from "./corpus.ts";
import { sliceAt } from "./corpus.ts";
import { naturalSet, swapSet, splitByPair, subset, openSources } from "./sets.ts";
import { rawMatrix, rowsOf, logits, calibrated, fitCalibrated, baselineScore, baselineCalInput } from "./models.ts";
import { evaluateSet, sourceMetrics, meanPredObs, type Scorer } from "./evaluate.ts";
import { forecastCutoffs, forecastPrevalence, prevalenceAt, shiftProb } from "./prior-shift.ts";

const SEED = 20261208;
const B = 1000;
const K = 5;
const M = 2;
const BASELINES: FeatureName[] = ["pa", "cn", "aa", "cosine"];

export interface LightOptions {
  corpus: Corpus;
  Ttrain: number;
  Ttest: number;
  ownName: string; // name of the model trained here
  external?: { name: string; model: CalibratedModel };
  log: (s: string) => void;
  firstYear?: number; // first corpus year (default 1995)
  minForecastYear?: number; // earliest cutoff used by the A2 forecast (default 2000)
}

const sliceInfo = (s: Slice, firstYear = 1995) => ({
  cutoff: s.T,
  graph_years: `${firstYear}..${s.T - 1}`,
  label_years: `${s.T}..${s.T + 4}`,
  works_before_cutoff: s.nWorks,
  eligible_terms: s.eligibleList.length,
  linked_pairs: s.linkedEligible,
  positives: s.positives.length,
  unlinked_non_positive_pairs: s.uNeg,
  prevalence: s.positives.length / (s.positives.length + s.uNeg),
});

export function lightExperiment(o: LightOptions) {
  const t0 = Date.now();
  const { corpus, log } = o;
  const train = sliceAt(corpus, o.Ttrain, K, M);
  const test = sliceAt(corpus, o.Ttest, K, M);
  const rngTrain = makeRng(SEED);
  const natTrain = naturalSet(train, rngTrain);
  const [trIdx, vaIdx] = splitByPair(natTrain.set, rngTrain);
  const setTr = subset(natTrain.set, trIdx);
  const setVa = subset(natTrain.set, vaIdx);
  const natTest = naturalSet(test, makeRng(SEED + 1));
  const hardTest = swapSet(test, makeRng(SEED + 2));
  const rawAll = rawMatrix(train.g, natTrain.set);
  const rawTr = rowsOf(rawAll, trIdx);
  const rawVa = rowsOf(rawAll, vaIdx);
  const rawTe = rawMatrix(test.g, natTest.set);
  const rawHard = rawMatrix(test.g, hardTest);
  const fit = fitCalibrated(FEATURE_SETS.full, rawTr, setTr.y, rawVa, setVa.y, setVa.w);
  const models: Record<string, CalibratedModel> = { [o.ownName]: fit.model };
  if (o.external) models[o.external.name] = o.external.model;
  const basePlatt = Object.fromEntries(
    BASELINES.map((b) => [b, fitPlatt(Array.from(baselineScore(rawVa, b), (x) => baselineCalInput(b, x)), setVa.y, setVa.w)]),
  );
  const scorersFor = (raw: Float64Array): Scorer[] => {
    const out: Scorer[] = [];
    for (const [name, m] of Object.entries(models)) {
      const s = logits(m, raw);
      out.push({ name, scores: s, probs: calibrated(m, s) });
    }
    for (const b of BASELINES) {
      const s = baselineScore(raw, b);
      out.push({ name: b, scores: s, probs: Float64Array.from(s, (x) => applyPlatt(basePlatt[b], baselineCalInput(b, x))) });
    }
    return out;
  };
  const modelNames = Object.keys(models);
  const diffs: Array<[string, string]> = [];
  for (const mName of modelNames) for (const b of BASELINES) diffs.push([mName, b]);
  if (o.external) diffs.push([o.external.name, o.ownName]);
  const scTe = scorersFor(rawTe);
  const natural = evaluateSet(scTe, natTest.set.y, natTest.set.w, makeRng(SEED + 3), B, { pr: true, diffs });
  log(`natural test done (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const hard = evaluateSet(
    scorersFor(rawHard).map((s) => ({ name: s.name, scores: s.scores })),
    hardTest.y,
    hardTest.w,
    makeRng(SEED + 4),
    B,
    { pr: false, diffs },
  );
  // open discovery
  const sources = openSources(test, makeRng(SEED + 5), 300);
  const posBySource = new Map<number, Set<number>>();
  for (const [u, v] of test.positives) {
    if (!posBySource.has(u)) posBySource.set(u, new Set());
    if (!posBySource.has(v)) posBySource.set(v, new Set());
    posBySource.get(u)!.add(v);
    posBySource.get(v)!.add(u);
  }
  const names = [...modelNames, ...BASELINES];
  const rr: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  const hit: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  const buf = new Float64Array(NF);
  let candTotal = 0;
  for (const u of sources) {
    const cands: number[] = [];
    for (const v of test.eligibleList) if (v !== u && !test.isLinked(u, v)) cands.push(v);
    candTotal += cands.length;
    const raw = new Float64Array(cands.length * NF);
    cands.forEach((v, k) => {
      pairFeatures(test.g, u, v, buf);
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
  const open = {
    sources: sources.length,
    mean_candidates_per_source: candTotal / sources.length,
    mrr: sourceMetrics(rr, makeRng(SEED + 6), B),
    hit_at_10: sourceMetrics(hit, makeRng(SEED + 7), B),
  };
  // calibration: mean predicted vs observed for every model; A2 prior shift for the model trained here
  const piTrain = sliceInfo(train).prevalence;
  const fcPoints = forecastCutoffs(o.Ttest, o.minForecastYear).map((t) => ({ t, prevalence: prevalenceAt(corpus, t, K, M) }));
  const piForecast = forecastPrevalence(fcPoints, o.Ttest);
  const piTest = sliceInfo(test).prevalence;
  const pOwn = scTe.find((s) => s.name === o.ownName)!.probs!;
  const pAfter = Float64Array.from(pOwn, (p) => shiftProb(p, piTrain, piForecast));
  const a2 = evaluateSet(
    [
      { name: "before", scores: pOwn, probs: pOwn },
      { name: "after", scores: pAfter, probs: pAfter },
    ],
    natTest.set.y,
    natTest.set.w,
    makeRng(SEED + 20),
    B,
    { pr: false, diffs: [], auc: false },
  );
  const meanPred = Object.fromEntries(scTe.map((s) => [s.name, meanPredObs(s.probs!, natTest.set.y, natTest.set.w)]));
  log(`experiment done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return {
    git_commit: execSync("git rev-parse HEAD").toString().trim(),
    git_dirty_core_eval: execSync("git status --porcelain -- core eval :!eval/results").toString().trim().length > 0,
    generated_at: new Date().toISOString(),
    seed: SEED,
    bootstrap_resamples: B,
    slices: { train: sliceInfo(train, o.firstYear), test: sliceInfo(test, o.firstYear) },
    sets: {
      train_rows: setTr.y.length,
      validation_rows: setVa.y.length,
      test_natural_rows: natTest.set.y.length,
      test_negative_weight: natTest.weight,
      test_hard_rows: hardTest.y.length,
    },
    own_model: {
      name: o.ownName,
      calibration: fit.calibration,
      coefficients_standardised: Object.fromEntries(fit.model.cols.map((c, k) => [c, fit.model.lr.coef[k]])),
      intercept: fit.model.lr.intercept,
      converged: fit.model.lr.converged,
    },
    external_model: o.external?.name ?? null,
    test_natural: natural,
    test_hard: hard,
    open_discovery: open,
    mean_pred_obs: meanPred,
    reliability_own: reliability(pOwn, natTest.set.y, natTest.set.w),
    prior_shift: {
      forecast_points: fcPoints,
      train_prevalence: piTrain,
      forecast_prevalence: piForecast,
      test_prevalence: piTest,
      ece: { before: a2.by_scorer.before.ece, after: a2.by_scorer.after.ece },
      mean_pred_obs: { before: meanPredObs(pOwn, natTest.set.y, natTest.set.w), after: meanPredObs(pAfter, natTest.set.y, natTest.set.w) },
      helped: a2.by_scorer.after.ece!.ci95[1] < a2.by_scorer.before.ece!.ci95[0],
    },
    seconds: (Date.now() - t0) / 1000,
  };
}
