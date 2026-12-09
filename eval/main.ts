// npm run eval: temporal link prediction benchmark (protocol: docs/specs/2026-12-08-eval-protocol.md).
// Writes eval/results/benchmark-T2015.json, eval/results/model.json and eval/results/REPORT.md.
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { type FeatureName, FEATURE_SETS } from "../core/features.ts";
import { fitPlatt, reliability } from "../core/calibrate.ts";
import { makeRng, shuffle } from "../core/rng.ts";
import { type CalibratedModel, type ModelBundle } from "../core/confidence.ts";
import { loadBenchmarkWorks, FILTER, TOPICS, YEARS, SELECT } from "./data.ts";
import { buildCorpus, sliceAt, type Slice } from "./corpus.ts";
import { naturalSet, swapSet, splitByPair, subset } from "./sets.ts";
import { rawMatrix, rowsOf, designMatrix, fitCalibrated, baselineScore, baselineCalInput } from "./models.ts";
import { relateCheck } from "./relate-check.ts";
import { freezeSetting } from "./frozen.ts";
import { scorersFor, naturalAndHard, priorShiftBlock, degreeBinsBlock, openDiscoveryBlock, abstentionTestBlock } from "./testphase.ts";
import { fitReplicates, abstentionSample, intervalsFor, retainedMetrics, widthGrid } from "./abstention.ts";
import { forecastCutoffs, forecastPrevalence, prevalenceAt } from "./prior-shift.ts";

const SEED = 20261208;
const B = 1000;
const N_REPLICATES = 50;
const T_TRAIN = 2010;
const T_TEST = 2015;
const K = 5;
const M = 2;
const BASELINES: FeatureName[] = ["pa", "cn", "aa", "cosine"];
const INTERVAL_NEG_SAMPLE = 20_000;

const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const timings: Record<string, number> = {};
let tPhase = Date.now();
const phase = (name: string) => {
  timings[name] = (Date.now() - tPhase) / 1000;
  tPhase = Date.now();
};

// ---------- corpus ----------
const loaded = await loadBenchmarkWorks(log);
const corpus = buildCorpus(loaded.works, loaded.names);
const train = sliceAt(corpus, T_TRAIN, K, M);
const test = sliceAt(corpus, T_TEST, K, M);
const sliceInfo = (s: Slice) => ({
  cutoff: s.T,
  graph_years: `${YEARS[0]}..${s.T - 1}`,
  label_years: `${s.T}..${s.T + 4}`,
  works_before_cutoff: s.nWorks,
  eligible_terms: s.eligibleList.length,
  linked_pairs: s.linkedEligible,
  positives: s.positives.length,
  window_one_comention_negatives: s.windowOne,
  unlinked_non_positive_pairs: s.uNeg,
  prevalence: s.positives.length / (s.positives.length + s.uNeg),
});
log(`corpus: ${loaded.fetched} works, ${corpus.V} terms; train positives ${train.positives.length}, test positives ${test.positives.length}`);
phase("corpus");

// ---------- sets ----------
const rngTrain = makeRng(SEED);
const natTrain = naturalSet(train, rngTrain);
const [trIdx, vaIdx] = splitByPair(natTrain.set, rngTrain);
const setTr = subset(natTrain.set, trIdx);
const setVa = subset(natTrain.set, vaIdx);
const natTest = naturalSet(test, makeRng(SEED + 1));
const hardTest = swapSet(test, makeRng(SEED + 2));
log(`sets: train ${setTr.y.length}, validation ${setVa.y.length}, test natural ${natTest.set.y.length}, test hard ${hardTest.y.length}`);

const rawTrAll = rawMatrix(train.g, natTrain.set);
const rawTr = rowsOf(rawTrAll, trIdx);
const rawVa = rowsOf(rawTrAll, vaIdx);
const rawTe = rawMatrix(test.g, natTest.set);
const rawHard = rawMatrix(test.g, hardTest);
phase("sets_and_features");
log("features computed");

// ---------- models ----------
const fits = Object.fromEntries(
  (["full", "no_path", "no_idf", "full_cos"] as const).map((name) => [name, fitCalibrated(FEATURE_SETS[name], rawTr, setTr.y, rawVa, setVa.y, setVa.w)]),
);
const models: Record<string, CalibratedModel> = Object.fromEntries(Object.entries(fits).map(([k, v]) => [k, v.model]));
// baselines: raw score for ranking, Platt on validation for calibration
const basePlatt = Object.fromEntries(
  BASELINES.map((b) => [b, fitPlatt(Array.from(baselineScore(rawVa, b), (x) => baselineCalInput(b, x)), setVa.y, setVa.w)]),
);
phase("fit");
log(`models fitted: calibration full=${fits.full.calibration} (validation Platt ECE ${fits.full.val_ece_platt.toExponential(2)})`);

// ---------- test phase (shared with `npm run eval -- verify`) ----------
const scTe = scorersFor(rawTe, models, basePlatt, true);
const diffs: Array<[string, string]> = BASELINES.map((b) => ["full", b] as [string, string]).concat([
  ["full", "no_path"],
  ["full", "no_idf"],
  ["full_cos", "full"],
  ["full_cos", "cosine"],
  ["full_cos", "pa"],
]);
const { natural, hard } = naturalAndHard(scTe, scorersFor(rawHard, models, basePlatt, true), natTest.set, hardTest, diffs);
phase("test_bootstrap");
log(`natural test: full AUC ${natural.by_scorer.full.roc_auc.value.toFixed(4)}, pa AUC ${natural.by_scorer.pa.roc_auc.value.toFixed(4)}; hard: full ${hard.by_scorer.full.roc_auc.value.toFixed(4)}`);

// reliability bins (point estimates) for the full model and the uncalibrated variant
const reliabilityFull = reliability(scTe[0].probs!, natTest.set.y, natTest.set.w);
const reliabilityRaw = reliability(scTe.find((x) => x.name === "full_uncalibrated")!.probs!, natTest.set.y, natTest.set.w);

// ---------- amendment A2: prior shift ----------
const fcPoints = forecastCutoffs(T_TEST).map((t) => ({ t, prevalence: prevalenceAt(corpus, t, K, M) }));
const fc = { points: fcPoints, train: sliceInfo(train).prevalence, forecast: forecastPrevalence(fcPoints, T_TEST), test: sliceInfo(test).prevalence };
const priorShift = priorShiftBlock(scTe.find((x) => x.name === "full")!.probs!, natTest.set, fc, true);
phase("prior_shift");
log(`A2 prior shift: forecast ${fc.forecast.toExponential(2)} (test ${fc.test.toExponential(2)})`);

freezeSetting("main-T2015", corpus, test, models, basePlatt, { points: fc.points, train: fc.train, forecast: fc.forecast });
const degreeBins = degreeBinsBlock(rawTe, natTest.set, scTe);
phase("degree_bins");
const open = openDiscoveryBlock(test, models, ["full", "no_path", "no_idf", "full_cos", ...BASELINES]);
phase("open_discovery");
log(`open discovery: full MRR ${open.mrr.full.value.toFixed(4)}, pa MRR ${open.mrr.pa.value.toFixed(4)}`);


// ---------- per-hypothesis intervals: replicate refits ----------
const cols = FEATURE_SETS.full;
const XTr = designMatrix(rawTr, cols);
const XVa = designMatrix(rawVa, cols);
const replicates = fitReplicates(cols, XTr, setTr, XVa, setVa, models.full.lr, N_REPLICATES, makeRng(SEED + 8));
phase("replicate_refits");
log(`${N_REPLICATES} replicate models refitted`);

const bundleNoAbstain: ModelBundle = {
  name: "unlinked-logreg",
  version: "1",
  trained_on: `benchmark corpus (headache, pain and peripheral nerve MeSH graph), graph < ${T_TRAIN}, labels ${T_TRAIN}..${T_TRAIN + 4}`,
  calibration: fits.full.calibration,
  main: models.full,
  replicates,
  level: 0.9,
  abstain_scale: "logit",
  abstain_width: Infinity,
};

const valSample = abstentionSample(setVa, makeRng(SEED + 9), INTERVAL_NEG_SAMPLE);
const valInt = intervalsFor(train.g, valSample.set, bundleNoAbstain, SEED);
const testSample = abstentionSample(natTest.set, makeRng(SEED + 11), INTERVAL_NEG_SAMPLE);
const testInt = intervalsFor(test.g, testSample.set, bundleNoAbstain, SEED);
function abstentionRule(scale: "absolute" | "logit") {
  const wv = scale === "absolute" ? valInt.widthAbsRaw : valInt.widthLogit;
  const wt = scale === "absolute" ? testInt.widthAbsRaw : testInt.widthLogit;
  const valCurve = widthGrid(wv, valSample.set).map((w) => retainedMetrics(valInt.p, wv, valSample.set, w));
  const ok = valCurve.filter((r) => r.coverage >= 0.8);
  const chosen = ok.reduce((a, b) => (b.pr_auc > a.pr_auc ? b : a), ok[0]);
  return {
    scale,
    validation_curve: valCurve,
    chosen_on_validation: chosen,
    width_threshold: chosen.width_threshold,
    ...abstentionTestBlock(testInt.p, wt, testSample.set, chosen.width_threshold),
  };
}
const ruleAbs = abstentionRule("absolute");
const ruleLogit = abstentionRule("logit");
const exported = ruleLogit.chosen_on_validation.pr_auc >= ruleAbs.chosen_on_validation.pr_auc ? ruleLogit : ruleAbs;
phase("intervals_and_abstention");
log(`abstention: absolute w* ${ruleAbs.width_threshold.toExponential(2)} keeps ${ruleAbs.test_at_threshold.positives_retained} positives; logit w* ${ruleLogit.width_threshold.toFixed(3)} keeps ${ruleLogit.test_at_threshold.positives_retained}`);

// ---------- Relate cross-check ----------
const rngRel = makeRng(SEED + 12);
const posIdx: number[] = [];
const negIdx: number[] = [];
for (let i = 0; i < natTest.set.y.length; i++) (natTest.set.y[i] ? posIdx : negIdx).push(i);
const relPairs = shuffle(posIdx, rngRel)
  .slice(0, 100)
  .concat(shuffle(negIdx, rngRel).slice(0, 100))
  .map((i) => [natTest.set.u[i], natTest.set.v[i]] as [number, number]);
const relate = relateCheck(corpus, test, relPairs, ".cache/eval/benchmark-T2015.rl", log);
phase("relate_check");
if (relate.mismatches > 0) {
  console.error(`Relate cross-check FAILED: ${relate.mismatches} of ${relate.pairs_checked} pairs differ`);
  process.exitCode = 1;
}
log(`relate check: ${relate.pairs_checked} pairs, ${relate.mismatches} mismatches`);

// ---------- write ----------
const gitCommit = execSync("git rev-parse HEAD").toString().trim();
const gitDirty = execSync("git status --porcelain -- core eval :!eval/results").toString().trim().length > 0;
const coefTable = (m: CalibratedModel) => Object.fromEntries(m.cols.map((c, k) => [c, m.lr.coef[k]]));
const result = {
  protocol: "docs/specs/2026-12-08-eval-protocol.md",
  command: "npm run eval",
  git_commit: gitCommit,
  git_dirty_core_eval: gitDirty,
  generated_at: new Date().toISOString(),
  seed: SEED,
  bootstrap_resamples: B,
  corpus: {
    source: "OpenAlex works API",
    filter: FILTER,
    select: SELECT,
    topics: TOPICS.map(([id, name]) => ({ id, name })),
    years: YEARS,
    meta_count: loaded.metaCount,
    works_fetched: loaded.fetched,
    works_with_mesh: loaded.withMesh,
    distinct_terms_after_stop_list: corpus.V,
    distinct_co_mentioned_pairs: corpus.pairKey.length,
    term_definition: "MeSH descriptor UI, qualifiers ignored, stop list pipeline/terms.ts",
    eligibility_k: K,
    positive_min_comentions_m: M,
    openalex: loaded.openalex,
  },
  slices: { train: sliceInfo(train), test: sliceInfo(test) },
  sets: {
    train_rows: setTr.y.length,
    train_positives: setTr.y.reduce((a, b) => a + b, 0),
    validation_rows: setVa.y.length,
    validation_positives: setVa.y.reduce((a, b) => a + b, 0),
    train_negative_weight: natTrain.weight,
    test_natural_rows: natTest.set.y.length,
    test_natural_negatives: natTest.nNeg,
    test_negative_weight: natTest.weight,
    test_hard_rows: hardTest.y.length,
  },
  models: Object.fromEntries(
    Object.entries(fits).map(([k, f]) => [
      k,
      {
        features: f.model.cols,
        coefficients_standardised: coefTable(f.model),
        intercept: f.model.lr.intercept,
        irls_iterations: f.model.lr.iterations,
        converged: f.model.lr.converged,
        calibration: f.calibration,
        platt: f.model.platt,
        validation_ece_platt: f.val_ece_platt,
        validation_positives: f.val_positives,
      },
    ]),
  ),
  baselines_platt: basePlatt,
  test_natural: natural,
  test_hard: hard,
  degree_bins: degreeBins,
  open_discovery: open,
  reliability: { full: reliabilityFull, full_uncalibrated: reliabilityRaw },
  prior_shift: priorShift,
  abstention: {
    interval: `90% percentile interval over ${N_REPLICATES} replicates (model refit + Poisson evidence resampling), centred on p on the logit scale (amendment A1)`,
    validation_sample: valSample.note,
    test_sample: testSample.note,
    raw_interval_excludes_point_share_test: testInt.rawExcludesShare,
    raw_interval_excludes_point_share_validation: valInt.rawExcludesShare,
    preregistered_absolute: ruleAbs,
    amendment_logit: ruleLogit,
    exported_rule: exported.scale,
  },
  relate_check: relate,
  timings_seconds: { ...timings, total: (Date.now() - t0) / 1000 },
};
mkdirSync("eval/results", { recursive: true });
writeFileSync("eval/results/benchmark-T2015.json", JSON.stringify(result, null, 1) + "\n");
const bundle: ModelBundle = {
  ...bundleNoAbstain,
  abstain_scale: exported.scale,
  abstain_width: exported.width_threshold,
  train_prevalence: fc.train,
};
writeFileSync("eval/results/model.json", JSON.stringify(bundle) + "\n");
log(`wrote eval/results/benchmark-T2015.json and model.json in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
