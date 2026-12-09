// npm run eval -- verify: recompute every test metric, interval and claim from the frozen inputs in
// eval/frozen/ (no OpenAlex key, no corpus) and assert equality with the committed results.
// Not recomputable without the corpus, and therefore taken from the results files: the training fits
// (frozen as fitted models), the prevalences at earlier cutoffs (A2 forecast inputs) and the
// validation-chosen abstention thresholds. Everything computed on the test cutoff is recomputed.
import { existsSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { reliability } from "../core/calibrate.ts";
import { makeRng, shuffle } from "../core/rng.ts";
import type { ModelBundle } from "../core/confidence.ts";
import { thawSetting, frozenPath, type Thawed } from "./frozen.ts";
import { rawMatrix } from "./models.ts";
import { meanPredObs } from "./evaluate.ts";
import { abstentionSample, intervalsFor } from "./abstention.ts";
import { relateCheck } from "./relate-check.ts";
import { buildScoreboard } from "./scoreboard.ts";
import { loadSwanson } from "./swanson.ts";
import { SEED, BASELINES, scorersFor, naturalAndHard, priorShiftBlock, degreeBinsBlock, openDiscoveryBlock, abstentionTestBlock } from "./testphase.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const read = (p: string) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);

const failures: string[] = [];
function diff(a: unknown, b: unknown, path: string, out: string[], max = 20): void {
  if (out.length >= max) return;
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object") {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    for (const k of keys) diff((a as R)[k], (b as R)[k], `${path}.${k}`, out, max);
    return;
  }
  if (!close(a, b)) out.push(`${path}: recomputed ${JSON.stringify(a)}, committed ${JSON.stringify(b)}`);
}
/** Equal, or both numbers within a relative 1e-9: floating-point sums differ in the last digits across platforms (macOS vs Linux CI). */
function close(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "number" || typeof b !== "number") return false;
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
}
function check(label: string, recomputed: unknown, committed: unknown): void {
  const r = json(recomputed);
  const d: string[] = [];
  if (!isDeepStrictEqual(r, committed)) diff(r, committed, label, d);
  if (d.length === 0) {
    log(`ok   ${label}`);
    return;
  }
  failures.push(label);
  log(`FAIL ${label}\n  ${d.join("\n  ")}`);
}

function testCounts(t: Thawed) {
  const nPos = t.positives.length;
  return {
    works_before_cutoff: t.f.n_works,
    eligible_terms: t.eligibleList.length,
    linked_pairs: t.slice.linkedEligible,
    positives: nPos,
    unlinked_non_positive_pairs: t.uNeg,
    prevalence: nPos / (nPos + t.uNeg),
  };
}
const pick = (o: R, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k]]));

const recomputed: Record<string, R> = {};

// ---------- light settings (A3, A4, A5) ----------
const LIGHT = [
  { id: "robustness-T2010", file: "eval/results/robustness-T2010.json", own: "full" },
  { id: "transfer-vascular", file: "eval/results/transfer-vascular.json", own: "vascular_trained", external: "headache_as_is" },
  { id: "era-1980", file: "eval/results/era-1985.json", own: "era_full" },
];

function verifyLight(s: (typeof LIGHT)[number]) {
  const committed = read(s.file);
  if (!committed || !existsSync(frozenPath(s.id))) return log(`skip ${s.id} (no results or frozen file)`);
  const t = thawSetting(s.id);
  const models = t.f.models;
  const rawTe = rawMatrix(t.g, t.nat);
  const rawHard = rawMatrix(t.g, t.hard);
  const modelNames = Object.keys(models);
  const diffs: Array<[string, string]> = [];
  for (const m of modelNames) for (const b of BASELINES) diffs.push([m, b]);
  if (s.external) diffs.push([s.external, s.own]);
  const scTe = scorersFor(rawTe, models, t.f.base_platt, false);
  const { natural, hard } = naturalAndHard(scTe, scorersFor(rawHard, models, t.f.base_platt, false), t.nat, t.hard, diffs);
  const counts = testCounts(t);
  const fc = { ...t.f.forecast, test: counts.prevalence };
  const pOwn = scTe.find((x) => x.name === s.own)!.probs!;
  const r = {
    test_counts: counts,
    test_natural: natural,
    test_hard: hard,
    open_discovery: openDiscoveryBlock(t, models, [...modelNames, ...BASELINES]),
    mean_pred_obs: Object.fromEntries(scTe.map((x) => [x.name, meanPredObs(x.probs!, t.nat.y, t.nat.w)])),
    reliability_own: reliability(pOwn, t.nat.y, t.nat.w),
    prior_shift: priorShiftBlock(pOwn, t.nat, fc, false),
  };
  check(`${s.id}.test_counts`, r.test_counts, pick(committed.slices.test, Object.keys(counts)));
  for (const k of ["test_natural", "test_hard", "open_discovery", "mean_pred_obs", "reliability_own", "prior_shift"] as const) check(`${s.id}.${k}`, r[k], committed[k]);
  recomputed[s.file] = { ...committed, ...json(r), slices: { ...committed.slices, test: { ...committed.slices.test, ...json(counts) } } };
}

// ---------- main setting ----------
function verifyMain() {
  const file = "eval/results/benchmark-T2015.json";
  const committed = read(file);
  if (!committed || !existsSync(frozenPath("main-T2015"))) return log("skip main-T2015 (no results or frozen file)");
  const t = thawSetting("main-T2015");
  const models = t.f.models;
  const bundle = read("eval/results/model.json") as ModelBundle;
  check("main-T2015.model_matches_model.json", models.full, bundle.main);
  const rawTe = rawMatrix(t.g, t.nat);
  const rawHard = rawMatrix(t.g, t.hard);
  const scTe = scorersFor(rawTe, models, t.f.base_platt, true);
  const diffs: Array<[string, string]> = BASELINES.map((b) => ["full", b] as [string, string]).concat([
    ["full", "no_path"],
    ["full", "no_idf"],
    ["full_cos", "full"],
    ["full_cos", "cosine"],
    ["full_cos", "pa"],
  ]);
  const { natural, hard } = naturalAndHard(scTe, scorersFor(rawHard, models, t.f.base_platt, true), t.nat, t.hard, diffs);
  const counts = testCounts(t);
  const fc = { ...t.f.forecast, test: counts.prevalence };
  // abstention (test side; thresholds were chosen on validation)
  const sample = abstentionSample(t.nat, makeRng(SEED + 11), 20_000);
  const ints = intervalsFor(t.g, sample.set, { ...bundle, abstain_width: Infinity }, SEED, (i) => t.f.orig_index[i]);
  const abst = committed.abstention;
  const rules = {
    preregistered_absolute: abstentionTestBlock(ints.p, ints.widthAbsRaw, sample.set, abst.preregistered_absolute.width_threshold),
    amendment_logit: abstentionTestBlock(ints.p, ints.widthLogit, sample.set, abst.amendment_logit.width_threshold),
  };
  // Relate cross-check, rebuilt from the frozen pairs and their years
  const relRng = makeRng(SEED + 12);
  const posIdx: number[] = [];
  const negIdx: number[] = [];
  for (let i = 0; i < t.nat.y.length; i++) (t.nat.y[i] ? posIdx : negIdx).push(i);
  const relPairs = shuffle(posIdx, relRng)
    .slice(0, 100)
    .concat(shuffle(negIdx, relRng).slice(0, 100))
    .map((i) => [t.nat.u[i], t.nat.v[i]] as [number, number]);
  const relate = relateCheck(t.corpus, t.slice, relPairs, ".cache/eval/verify-T2015.rl", log);
  const relKeys = ["relate_version", "terms", "co_occurs", "year", "pairs_checked", "mismatches", "max_abs_err_aa"];
  const r = {
    test_counts: counts,
    test_natural: natural,
    test_hard: hard,
    reliability: {
      full: reliability(scTe[0].probs!, t.nat.y, t.nat.w),
      full_uncalibrated: reliability(scTe.find((x) => x.name === "full_uncalibrated")!.probs!, t.nat.y, t.nat.w),
    },
    prior_shift: priorShiftBlock(scTe.find((x) => x.name === "full")!.probs!, t.nat, fc, true),
    degree_bins: degreeBinsBlock(rawTe, t.nat, scTe),
    open_discovery: openDiscoveryBlock(t, models, ["full", "no_path", "no_idf", "full_cos", ...BASELINES]),
  };
  check("main-T2015.test_counts", counts, pick(committed.slices.test, Object.keys(counts)));
  for (const k of ["test_natural", "test_hard", "reliability", "prior_shift", "degree_bins", "open_discovery"] as const) check(`main-T2015.${k}`, r[k], committed[k]);
  for (const [k, v] of Object.entries(rules)) check(`main-T2015.abstention.${k}`, v, pick(abst[k], Object.keys(v)));
  check("main-T2015.abstention.raw_interval_excludes_point_share_test", ints.rawExcludesShare, abst.raw_interval_excludes_point_share_test);
  check("main-T2015.relate_check", pick(relate, relKeys), pick(committed.relate_check, relKeys));
  const abstention = {
    ...abst,
    preregistered_absolute: { ...abst.preregistered_absolute, ...json(rules.preregistered_absolute) },
    amendment_logit: { ...abst.amendment_logit, ...json(rules.amendment_logit) },
    raw_interval_excludes_point_share_test: ints.rawExcludesShare,
  };
  recomputed[file] = {
    ...committed,
    ...json(r),
    abstention,
    relate_check: { ...committed.relate_check, ...json(pick(relate, relKeys)) },
    slices: { ...committed.slices, test: { ...committed.slices.test, ...json(counts) } },
  };
}

log("verify: recomputing test metrics from eval/frozen/ (no key needed)");
verifyMain();
for (const s of LIGHT) verifyLight(s);

// ---------- scoreboard and claims ----------
const sbCommitted = read("eval/results/scoreboard.json");
if (sbCommitted && recomputed["eval/results/benchmark-T2015.json"]) {
  const sb = buildScoreboard({
    main: recomputed["eval/results/benchmark-T2015.json"],
    robustness: recomputed["eval/results/robustness-T2010.json"] ?? read("eval/results/robustness-T2010.json") ?? undefined,
    transfer: recomputed["eval/results/transfer-vascular.json"] ?? read("eval/results/transfer-vascular.json") ?? undefined,
    era: recomputed["eval/results/era-1985.json"] ?? read("eval/results/era-1985.json") ?? undefined,
    swanson: loadSwanson(),
  });
  check("scoreboard.json (every metric, interval and claim)", sb, sbCommitted);
}

if (failures.length) {
  console.error(`verify FAILED: ${failures.length} block(s) differ: ${failures.join(", ")}`);
  process.exit(1);
}
log(`verify passed: every recomputed block equals the committed results (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
