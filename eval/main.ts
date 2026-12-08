// npm run eval: temporal link prediction benchmark (protocol: docs/specs/2026-12-08-eval-protocol.md).
// Writes eval/results/benchmark-T2015.json, eval/results/model.json and eval/results/REPORT.md.
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { type FeatureName, FEATURE_SETS, F, NF, pairFeatures, type CoGraph } from "../core/features.ts";
import { fitLogReg, logit, sigmoid } from "../core/logreg.ts";
import { fitPlatt, applyPlatt, reliability } from "../core/calibrate.ts";
import { makeRng, shuffle, type Rng } from "../core/rng.ts";
import { resampleCounts, stratifiedCounts } from "../core/bootstrap.ts";
import { rocAuc, averagePrecision, firstPositiveRank, hitAt } from "../core/metrics.ts";
import { type CalibratedModel, type ModelBundle, pairInterval, weightHistograms } from "../core/confidence.ts";
import { loadBenchmarkWorks, FILTER, TOPICS, YEARS, SELECT } from "./data.ts";
import { buildCorpus, sliceAt, type Slice } from "./corpus.ts";
import { naturalSet, swapSet, splitByPair, subset, openSources, type PairSet } from "./sets.ts";
import { rawMatrix, rowsOf, designMatrix, logits, calibrated, fitCalibrated, baselineScore, baselineCalInput } from "./models.ts";
import { evaluateSet, sourceMetrics, meanPredObs, type Scorer } from "./evaluate.ts";
import { relateCheck } from "./relate-check.ts";
import { forecastCutoffs, forecastPrevalence, prevalenceAt, shiftProb } from "./prior-shift.ts";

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

function scorersFor(raw: Float64Array): Scorer[] {
  const out: Scorer[] = [];
  for (const name of ["full", "no_path", "no_idf", "full_cos"]) {
    const s = logits(models[name], raw);
    out.push({ name, scores: s, probs: calibrated(models[name], s) });
  }
  const sFull = logits(models.full, raw);
  out.push({ name: "full_uncalibrated", scores: sFull, probs: Float64Array.from(sFull, sigmoid) });
  for (const b of BASELINES) {
    const s = baselineScore(raw, b);
    out.push({ name: b, scores: s, probs: Float64Array.from(s, (x) => applyPlatt(basePlatt[b], baselineCalInput(b, x))) });
  }
  return out;
}

// ---------- test: natural set ----------
const scTe = scorersFor(rawTe);
const diffs: Array<[string, string]> = BASELINES.map((b) => ["full", b] as [string, string]).concat([
  ["full", "no_path"],
  ["full", "no_idf"],
  ["full_cos", "full"],
  ["full_cos", "cosine"],
  ["full_cos", "pa"],
]);
const natural = evaluateSet(scTe, natTest.set.y, natTest.set.w, makeRng(SEED + 3), B, { pr: true, diffs });
phase("test_natural_bootstrap");
log(`natural test: full AUC ${natural.by_scorer.full.roc_auc.value.toFixed(4)}, pa AUC ${natural.by_scorer.pa.roc_auc.value.toFixed(4)}`);

// reliability bins (point estimates) for the full model and the uncalibrated variant
const reliabilityFull = reliability(scTe[0].probs!, natTest.set.y, natTest.set.w);
const reliabilityRaw = reliability(scTe.find((x) => x.name === "full_uncalibrated")!.probs!, natTest.set.y, natTest.set.w);

// ---------- amendment A2: prior shift ----------
const fcPoints = forecastCutoffs(T_TEST).map((t) => ({ t, prevalence: prevalenceAt(corpus, t, K, M) }));
const piTrain = sliceInfo(train).prevalence;
const piForecast = forecastPrevalence(fcPoints, T_TEST);
const piTest = sliceInfo(test).prevalence;
const pBefore = scTe.find((x) => x.name === "full")!.probs!;
const pAfter = Float64Array.from(pBefore, (p) => shiftProb(p, piTrain, piForecast));
const pOracle = Float64Array.from(pBefore, (p) => shiftProb(p, piTrain, piTest));
const a2Eval = evaluateSet(
  [
    { name: "before", scores: pBefore, probs: pBefore },
    { name: "after", scores: pAfter, probs: pAfter },
    { name: "oracle", scores: pOracle, probs: pOracle },
  ],
  natTest.set.y,
  natTest.set.w,
  makeRng(SEED + 20),
  B,
  { pr: false, diffs: [], auc: false },
);
const priorShift = {
  forecast_points: fcPoints,
  train_prevalence: piTrain,
  forecast_prevalence: piForecast,
  test_prevalence: piTest,
  ece: { before: a2Eval.by_scorer.before.ece, after: a2Eval.by_scorer.after.ece, oracle: a2Eval.by_scorer.oracle.ece },
  mean_pred_obs: {
    before: meanPredObs(pBefore, natTest.set.y, natTest.set.w),
    after: meanPredObs(pAfter, natTest.set.y, natTest.set.w),
    oracle: meanPredObs(pOracle, natTest.set.y, natTest.set.w),
  },
  reliability_after: reliability(pAfter, natTest.set.y, natTest.set.w),
  helped: a2Eval.by_scorer.after.ece!.ci95[1] < a2Eval.by_scorer.before.ece!.ci95[0],
};
phase("prior_shift");
log(`A2 prior shift: forecast ${piForecast.toExponential(2)} (test ${piTest.toExponential(2)}), ECE ${a2Eval.by_scorer.before.ece!.value.toExponential(2)} -> ${a2Eval.by_scorer.after.ece!.value.toExponential(2)}`);

// ---------- test: hard set ----------
const scHard = scorersFor(rawHard).filter((s) => s.name !== "full_uncalibrated");
const hard = evaluateSet(
  scHard.map((s) => ({ name: s.name, scores: s.scores })),
  hardTest.y,
  hardTest.w,
  makeRng(SEED + 4),
  B,
  { pr: false, diffs },
);
phase("test_hard_bootstrap");
log(`hard test: full AUC ${hard.by_scorer.full.roc_auc.value.toFixed(4)}, pa AUC ${hard.by_scorer.pa.roc_auc.value.toFixed(4)}`);

// ---------- AUC per degree bin (quartiles of deg_min over the natural test set) ----------
const degMin = Float64Array.from({ length: natTest.set.y.length }, (_, i) => rawTe[i * NF + F.deg_min]);
const sortedDeg = Array.from(degMin).sort((a, b) => a - b);
const q = [0.25, 0.5, 0.75].map((p) => sortedDeg[Math.floor(p * (sortedDeg.length - 1))]);
const edges = [-Infinity, ...q, Infinity];
const degreeBins = [];
for (let k = 0; k < 4; k++) {
  const idx: number[] = [];
  for (let i = 0; i < degMin.length; i++) if (degMin[i] > edges[k] && degMin[i] <= edges[k + 1]) idx.push(i);
  const y = Uint8Array.from(idx, (i) => natTest.set.y[i]);
  const npos = y.reduce((a, b) => a + b, 0);
  const label = `deg_min in (${edges[k] === -Infinity ? 0 : edges[k]}, ${edges[k + 1] === Infinity ? "max" : edges[k + 1]}]`;
  if (npos < 5 || npos === y.length) {
    degreeBins.push({ bin: label, n_pairs: idx.length, n_pos: npos, metrics: null });
    continue;
  }
  const sc = scTe
    .filter((s) => s.name !== "full_uncalibrated")
    .map((s) => ({ name: s.name, scores: Float64Array.from(idx, (i) => s.scores[i]) }));
  const m = evaluateSet(sc, y, new Float64Array(idx.length).fill(1), makeRng(SEED + 10 + k), B, {
    pr: false,
    diffs: BASELINES.map((b) => ["full", b] as [string, string]).concat([["full_cos", "cosine"]]),
  });
  degreeBins.push({ bin: label, n_pairs: idx.length, n_pos: npos, metrics: m });
}
phase("degree_bins");
log("degree bins done");

// ---------- open discovery ----------
const sources = openSources(test, makeRng(SEED + 5), 300);
const posBySource = new Map<number, Set<number>>();
for (const [u, v] of test.positives) {
  if (!posBySource.has(u)) posBySource.set(u, new Set());
  if (!posBySource.has(v)) posBySource.set(v, new Set());
  posBySource.get(u)!.add(v);
  posBySource.get(v)!.add(u);
}
const openNames = ["full", "no_path", "no_idf", "full_cos", ...BASELINES];
const rr: Record<string, number[]> = Object.fromEntries(openNames.map((n) => [n, []]));
const hit: Record<string, number[]> = Object.fromEntries(openNames.map((n) => [n, []]));
let candidatesTotal = 0;
{
  const buf = new Float64Array(NF);
  for (const u of sources) {
    const cands: number[] = [];
    for (const v of test.eligibleList) if (v !== u && !test.isLinked(u, v)) cands.push(v);
    candidatesTotal += cands.length;
    const raw = new Float64Array(cands.length * NF);
    cands.forEach((v, k) => {
      pairFeatures(test.g, u, v, buf);
      raw.set(buf, k * NF);
    });
    const y = Uint8Array.from(cands, (v) => (posBySource.get(u)!.has(v) ? 1 : 0));
    for (const name of openNames) {
      const s = name in models ? logits(models[name], raw) : baselineScore(raw, name as FeatureName);
      const rank = firstPositiveRank(s, y);
      rr[name].push(1 / rank);
      hit[name].push(hitAt(rank, 10));
    }
  }
}
const open = {
  sources: sources.length,
  mean_candidates_per_source: candidatesTotal / sources.length,
  mrr: sourceMetrics(rr, makeRng(SEED + 6), B),
  hit_at_10: sourceMetrics(hit, makeRng(SEED + 7), B),
};
phase("open_discovery");
log(`open discovery: full MRR ${open.mrr.full.value.toFixed(4)}, pa MRR ${open.mrr.pa.value.toFixed(4)}`);

// ---------- per-hypothesis intervals: replicate refits ----------
const cols = FEATURE_SETS.full;
const XTr = designMatrix(rawTr, cols);
const sVaMainInputs = designMatrix(rawVa, cols);
const replicates: CalibratedModel[] = [];
{
  const rng = makeRng(SEED + 8);
  const groupsTr = [Int32Array.from(trIdx.keys()).filter((i) => setTr.y[i] === 1), Int32Array.from(trIdx.keys()).filter((i) => setTr.y[i] === 0)];
  const countsTr = new Float64Array(setTr.y.length);
  const countsVa = new Float64Array(setVa.y.length);
  const d = cols.length;
  for (let r = 0; r < N_REPLICATES; r++) {
    stratifiedCounts(groupsTr, setTr.y.length, rng, countsTr);
    const lr = fitLogReg(XTr, setTr.y, setTr.y.length, d, {
      lambda: 1e-4,
      weights: countsTr,
      init: models.full.lr,
      scaler: models.full.lr.scaler,
    });
    resampleCounts(setVa.y.length, rng, countsVa);
    const s = new Float64Array(setVa.y.length);
    for (let i = 0; i < s.length; i++) s[i] = logit(lr, sVaMainInputs.subarray(i * d, i * d + d));
    const wv = Float64Array.from(countsVa, (c, i) => c * setVa.w[i]);
    replicates.push({ cols, lr, platt: fitPlatt(s, setVa.y, wv) });
  }
}
phase("replicate_refits");
log(`${N_REPLICATES} replicate models refitted`);

function abstentionSample(s: PairSet, rng: Rng): { set: PairSet; note: string } {
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < s.y.length; i++) (s.y[i] ? pos : neg).push(i);
  const keep = shuffle(neg, rng).slice(0, Math.min(INTERVAL_NEG_SAMPLE, neg.length));
  const scale = neg.length / keep.length;
  const sub = subset(s, pos.concat(keep).sort((a, b) => a - b));
  for (let i = 0; i < sub.y.length; i++) if (!sub.y[i]) sub.w[i] *= scale;
  return { set: sub, note: `all ${pos.length} positives + ${keep.length} of ${neg.length} sampled negatives (weights rescaled by ${scale.toFixed(3)})` };
}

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

function intervalsFor(g: CoGraph, s: PairSet) {
  const hist = weightHistograms(g);
  const n = s.y.length;
  const p = new Float64Array(n);
  const widthAbsRaw = new Float64Array(n); // pre-registered: raw hi - lo
  const widthLogit = new Float64Array(n); // amendment A1
  let rawExcludes = 0;
  for (let i = 0; i < n; i++) {
    const r = pairInterval(g, s.u[i], s.v[i], bundleNoAbstain, hist, SEED);
    p[i] = r.p;
    widthAbsRaw[i] = r.raw_hi - r.raw_lo;
    widthLogit[i] = r.width_logit;
    if (r.p < r.raw_lo || r.p > r.raw_hi) rawExcludes++;
  }
  return { p, widthAbsRaw, widthLogit, rawExcludesShare: rawExcludes / n };
}

function retainedMetrics(p: Float64Array, width: Float64Array, s: PairSet, w: number) {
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

const widthGrid = (width: Float64Array, s: PairSet): number[] => {
  // thresholds at weighted coverage 0.05, 0.10, ..., 1.00 plus every 0.01 between 0.80 and 1.00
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
};

const quant = (x: Float64Array, q: number) => {
  const v = Array.from(x).sort((a, b) => a - b);
  return v[Math.floor(q * (v.length - 1))];
};
const valSample = abstentionSample(setVa, makeRng(SEED + 9));
const valInt = intervalsFor(train.g, valSample.set);
const testSample = abstentionSample(natTest.set, makeRng(SEED + 11));
const testInt = intervalsFor(test.g, testSample.set);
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
    test_curve: widthGrid(wt, testSample.set).map((w) => retainedMetrics(testInt.p, wt, testSample.set, w)),
    test_at_threshold: retainedMetrics(testInt.p, wt, testSample.set, chosen.width_threshold),
    test_width_quantiles: { p10: quant(wt, 0.1), p50: quant(wt, 0.5), p90: quant(wt, 0.9) },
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
  degree_bins: { edges_deg_min_quartiles: q, bins: degreeBins },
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
  train_prevalence: piTrain,
};
writeFileSync("eval/results/model.json", JSON.stringify(bundle) + "\n");
log(`wrote eval/results/benchmark-T2015.json and model.json in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
