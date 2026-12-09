// Lighter experiment used by amendments A3 (domain transfer) and A4 (robustness cutoff):
// same sets, model, baselines, natural and hard sets, open discovery, A2 prior shift.
import { execSync } from "node:child_process";
import { FEATURE_SETS } from "../core/features.ts";
import { fitPlatt, reliability } from "../core/calibrate.ts";
import { makeRng } from "../core/rng.ts";
import type { CalibratedModel } from "../core/confidence.ts";
import type { Corpus, Slice } from "./corpus.ts";
import { sliceAt } from "./corpus.ts";
import { naturalSet, swapSet, splitByPair, subset } from "./sets.ts";
import { rawMatrix, rowsOf, fitCalibrated, baselineScore, baselineCalInput } from "./models.ts";
import { meanPredObs } from "./evaluate.ts";
import { forecastCutoffs, forecastPrevalence, prevalenceAt } from "./prior-shift.ts";
import { SEED, B, BASELINES, scorersFor, naturalAndHard, priorShiftBlock, openDiscoveryBlock } from "./testphase.ts";
import { freezeSetting } from "./frozen.ts";

const K = 5;
const M = 2;

export interface LightOptions {
  corpus: Corpus;
  Ttrain: number;
  Ttest: number;
  ownName: string; // name of the model trained here
  external?: { name: string; model: CalibratedModel };
  log: (s: string) => void;
  firstYear?: number; // first corpus year (default 1995)
  minForecastYear?: number; // earliest cutoff used by the A2 forecast (default 2000)
  freezeAs?: string; // write eval/frozen/<freezeAs>.json.gz (test inputs for `npm run eval -- verify`)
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
  const modelNames = Object.keys(models);
  const diffs: Array<[string, string]> = [];
  for (const mName of modelNames) for (const b of BASELINES) diffs.push([mName, b]);
  if (o.external) diffs.push([o.external.name, o.ownName]);
  const scTe = scorersFor(rawTe, models, basePlatt, false);
  const { natural, hard } = naturalAndHard(scTe, scorersFor(rawHard, models, basePlatt, false), natTest.set, hardTest, diffs);
  log(`natural and hard test done (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const open = openDiscoveryBlock(test, models, [...modelNames, ...BASELINES]);
  // calibration: mean predicted vs observed for every model; A2 prior shift for the model trained here
  const fcPoints = forecastCutoffs(o.Ttest, o.minForecastYear).map((t) => ({ t, prevalence: prevalenceAt(corpus, t, K, M) }));
  const fc = { points: fcPoints, train: sliceInfo(train).prevalence, forecast: forecastPrevalence(fcPoints, o.Ttest), test: sliceInfo(test).prevalence };
  const pOwn = scTe.find((s) => s.name === o.ownName)!.probs!;
  const priorShift = priorShiftBlock(pOwn, natTest.set, fc, false);
  const meanPred = Object.fromEntries(scTe.map((s) => [s.name, meanPredObs(s.probs!, natTest.set.y, natTest.set.w)]));
  if (o.freezeAs) freezeSetting(o.freezeAs, corpus, test, models, basePlatt, { points: fc.points, train: fc.train, forecast: fc.forecast });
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
    prior_shift: priorShift,
    seconds: (Date.now() - t0) / 1000,
  };
}
