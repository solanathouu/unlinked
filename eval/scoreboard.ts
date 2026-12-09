// Compact, web-ready scoreboard built from the existing result files only (no recompute).
// Every number the web app or README shows must come from this file; `claims` point at them by JSON path.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

const PROTOCOL = "docs/specs/2026-12-08-eval-protocol.md";
const BASELINES = ["pa", "cn", "aa", "cosine"];

/** Value at a dotted path ("a.b.0.c"), undefined if missing. */
export function resolvePath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const key of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

const bins = (b: R[]) => b.map((x) => ({ p_lo: x.p_lo, p_hi: x.p_hi, mean_predicted: x.mean_p, observed_rate: x.frac_pos, weight: x.weight, n: x.n }));

function scorers(x: R, names: string[]) {
  const out: Record<string, R> = {};
  for (const k of names) {
    const n = x.test_natural.by_scorer[k];
    if (!n) continue;
    out[k] = {
      roc_auc: n.roc_auc,
      pr_auc: n.pr_auc ?? null,
      ece: n.ece ?? null,
      hard_roc_auc: x.test_hard.by_scorer[k]?.roc_auc ?? null,
      mrr: x.open_discovery.mrr[k] ?? null,
      hit_at_10: x.open_discovery.hit_at_10[k] ?? null,
    };
  }
  return out;
}

function diffVsPA(x: R, models: string[]) {
  const out: Record<string, R> = {};
  for (const m of models) {
    const d = x.test_natural.diff_vs[m]?.pa;
    if (!d) continue;
    out[m] = { roc_auc: d.roc_auc, pr_auc: d.pr_auc ?? null, hard_roc_auc: x.test_hard.diff_vs[m]?.pa?.roc_auc ?? null };
  }
  return out;
}

const sliceCounts = (s: R) => ({
  cutoff: s.cutoff,
  graph_years: s.graph_years,
  label_years: s.label_years,
  eligible_terms: s.eligible_terms,
  positives: s.positives,
  unlinked_negatives: s.unlinked_non_positive_pairs,
  prevalence: s.prevalence,
});

function lightSetting(x: R, label: string, models: string[], file: string) {
  return {
    label,
    source_file: file,
    command: x.command,
    git_commit: x.git_commit,
    corpus: {
      label: x.corpus.label,
      filter: x.corpus.filter,
      works: x.corpus.works_fetched,
      works_with_mesh: x.corpus.works_with_mesh,
      mesh_terms: x.corpus.distinct_terms_after_stop_list,
    },
    train: sliceCounts(x.slices.train),
    test: sliceCounts(x.slices.test),
    models,
    scorers: scorers(x, [...models, ...BASELINES]),
    diff_vs_pa: diffVsPA(x, models),
    mean_predicted_over_observed: Object.fromEntries(Object.entries(x.mean_pred_obs).map(([k, v]: [string, R]) => [k, v.ratio])),
    reliability: { calibrated: bins(x.reliability_own.bins) },
    prior_shift: {
      forecast_prevalence: x.prior_shift.forecast_prevalence,
      test_prevalence: x.prior_shift.test_prevalence,
      ratio_before: x.prior_shift.mean_pred_obs.before.ratio,
      ratio_after: x.prior_shift.mean_pred_obs.after.ratio,
      ece_before: x.prior_shift.ece.before,
      ece_after: x.prior_shift.ece.after,
      helped: x.prior_shift.helped,
    },
  };
}

interface Claim {
  id: string;
  text: string;
  path: string;
  value: number;
  ci95_path: string | null;
  ci95: [number, number] | null;
}

/** Expected recall@10 of a random ranking of N candidates: each published bridge that is a candidate is in the top 10 with probability min(10, N) / N; the others never are. */
export const randomRecallAt10 = (n: number, present = 1, total = 1): number => (present / total) * (Math.min(10, n) / n);

function swansonSetting(sw: { summary: R; candidates: Record<string, number>; present: Record<string, [number, number]> }) {
  const cases = sw.summary.cases
    .filter((c: R) => c.recall_at_10 !== undefined)
    .map((c: R) => ({
      case: c.case,
      role: c.role,
      bridges: c.bridges,
      candidates: sw.candidates[c.case],
      recall_at_10: c.recall_at_10,
      count_recall_at_10: c.count_recall_at_10,
      plain_recall_at_10: c.plain_recall_at_10,
      random_recall_at_10: c.random_recall_at_10 ?? randomRecallAt10(sw.candidates[c.case], ...(sw.present[c.case] ?? [1, 1])),
    }));
  return {
    label: "Swanson cases, closed discovery: rank the B terms between A and C as of the cutoff year",
    source_file: "data/swanson-v2-summary.json (pipeline lane) and data/snapshots/<case>/replay.json for candidate counts",
    command: sw.summary.command,
    protocol: sw.summary.protocol,
    random_baseline: "expected recall@10 of a random ranking = (published bridges that are candidates / published bridges) x min(10, candidates) / candidates",
    cases,
    gate_g1_v2: sw.summary.gate_g1_v2,
  };
}

export function buildScoreboard(files: { main: R; transfer?: R; robustness?: R; era?: R; swanson?: { summary: R; candidates: Record<string, number>; present: Record<string, [number, number]> } }) {
  const r = files.main;
  const mainModels = ["full", "full_cos", "no_path", "no_idf"];
  const settings: Record<string, R> = {
    main_T2015: {
      label: "Main benchmark: headache, pain and peripheral nerve literature, graph to 2014, links 2015 to 2019",
      source_file: "eval/results/benchmark-T2015.json",
      command: r.command,
      git_commit: r.git_commit,
      corpus: {
        label: "headache, pain and peripheral nerve",
        filter: r.corpus.filter,
        works: r.corpus.works_fetched,
        works_with_mesh: r.corpus.works_with_mesh,
        mesh_terms: r.corpus.distinct_terms_after_stop_list,
      },
      train: sliceCounts(r.slices.train),
      test: sliceCounts(r.slices.test),
      models: mainModels,
      post_hoc_models: ["full_cos"],
      scorers: scorers(r, [...mainModels, ...BASELINES]),
      diff_vs_pa: diffVsPA(r, mainModels),
      degree_bins: r.degree_bins.bins.map((b: R) => ({
        bin: b.bin,
        n_pairs: b.n_pairs,
        n_pos: b.n_pos,
        roc_auc: b.metrics ? Object.fromEntries(Object.entries(b.metrics.by_scorer).map(([k, v]: [string, R]) => [k, v.roc_auc])) : null,
      })),
      reliability: {
        uncalibrated: bins(r.reliability.full_uncalibrated.bins),
        calibrated: bins(r.reliability.full.bins),
        calibrated_prior_shift: bins(r.prior_shift.reliability_after.bins),
      },
      prior_shift: {
        forecast_prevalence: r.prior_shift.forecast_prevalence,
        test_prevalence: r.prior_shift.test_prevalence,
        ratio_before: r.prior_shift.mean_pred_obs.before.ratio,
        ratio_after: r.prior_shift.mean_pred_obs.after.ratio,
        ece_before: r.prior_shift.ece.before,
        ece_after: r.prior_shift.ece.after,
        helped: r.prior_shift.helped,
      },
      abstention: {
        rule: "abstain when the logit-scale width of the 90% interval exceeds the threshold (amendment A1)",
        threshold: r.abstention.amendment_logit.width_threshold,
        test_at_threshold: r.abstention.amendment_logit.test_at_threshold,
        curve: r.abstention.amendment_logit.test_curve,
        curve_columns: "width_threshold, coverage (weighted share of pairs kept), positives_retained, roc_auc and pr_auc of the kept pairs",
      },
      relate_check: {
        relate_version: r.relate_check.relate_version,
        pairs_checked: r.relate_check.pairs_checked,
        mismatches: r.relate_check.mismatches,
        query: "eval/queries/features.cypher",
      },
    },
  };
  if (files.robustness) settings.robustness_T2010 = lightSetting(files.robustness, "Robustness: same corpus, graph to 2009, links 2010 to 2014", ["full"], "eval/results/robustness-T2010.json");
  if (files.transfer)
    settings.transfer_vascular = lightSetting(
      files.transfer,
      "Transfer: platelets, antiplatelet therapy, fatty acids, nitric oxide; graph to 2014, links 2015 to 2019",
      ["headache_as_is", "vascular_trained"],
      "eval/results/transfer-vascular.json",
    );
  if (files.swanson) settings.swanson_closed = swansonSetting(files.swanson);
  if (files.era) settings.era_1980 = lightSetting(files.era, "Swanson era: vascular literature 1966 to 1979, links 1980 to 1984", ["era_full"], "eval/results/era-1985.json");

  const sb: R = {
    about: "Unlinked evaluation scoreboard. Every number shown by the web app or README comes from this file; regenerate with the command below.",
    protocol: PROTOCOL,
    command: "npm run eval -- report",
    generated_from: ["eval/results/benchmark-T2015.json", files.robustness && "eval/results/robustness-T2010.json", files.transfer && "eval/results/transfer-vascular.json", files.era && "eval/results/era-1985.json"].filter(Boolean),
    ci_level: 0.95,
    bootstrap_resamples: r.bootstrap_resamples,
    seed: r.seed,
    settings,
    claims: [] as Claim[],
  };

  const n3 = (v: number) => v.toFixed(3);
  const claim = (id: string, path: string, text: (v: number) => string, withCi = true) => {
    const value = resolvePath(sb, path) as number;
    const ciPath = withCi ? path.replace(/\.value$/, ".ci95") : null;
    const ci = ciPath ? (resolvePath(sb, ciPath) as [number, number]) : null;
    sb.claims.push({ id, text: text(value), path, value, ci95_path: ciPath, ci95: ci ?? null });
  };
  const m = "settings.main_T2015";
  claim("main_auc", `${m}.scorers.full.roc_auc.value`, (v) => `Frozen at the end of 2014, Unlinked ranks a pair that gets linked in 2015 to 2019 above one that does not with ROC AUC ${n3(v)}.`);
  claim("main_pa_auc", `${m}.scorers.pa.roc_auc.value`, (v) => `The popularity baseline (preferential attachment) reaches ROC AUC ${n3(v)} on the same pairs.`);
  claim("main_diff_pa", `${m}.diff_vs_pa.full.roc_auc.value`, (v) => `Unlinked beats preferential attachment by ${n3(v)} ROC AUC on paired bootstrap resamples.`);
  claim("main_hit10", `${m}.scorers.full.hit_at_10.value`, (v) => `For ${(100 * v).toFixed(0)}% of source concepts, a real future link is in Unlinked's top 10.`);
  claim("main_hit10_pa", `${m}.scorers.pa.hit_at_10.value`, (v) => `Preferential attachment puts a real future link in its top 10 for ${(100 * v).toFixed(0)}% of source concepts.`);
  claim("main_hard_full", `${m}.scorers.full.hard_roc_auc.value`, (v) => `When popularity is matched (hard set), Unlinked reaches ROC AUC ${n3(v)}.`);
  claim("main_hard_cosine", `${m}.scorers.cosine.hard_roc_auc.value`, (v) => `On that hard set, plain vector similarity does better, ROC AUC ${n3(v)}: this is where Unlinked loses.`);
  claim("main_ratio_before", `${m}.prior_shift.ratio_before`, (v) => `Calibrated at the 2010 cutoff, the probabilities are ${v.toFixed(2)} times too high on the 2015 test.`, false);
  claim("main_ratio_after", `${m}.prior_shift.ratio_after`, (v) => `A prior-shift correction using only pre-2015 data brings that ratio to ${v.toFixed(2)}.`, false);
  if (settings.robustness_T2010) claim("robust_auc", "settings.robustness_T2010.scorers.full.roc_auc.value", (v) => `Re-run five years earlier (graph to 2009), Unlinked reaches ROC AUC ${n3(v)}.`);
  if (settings.transfer_vascular) {
    claim("transfer_as_is", "settings.transfer_vascular.scorers.headache_as_is.roc_auc.value", (v) => `Applied as is to a vascular and platelet literature, the headache model reaches ROC AUC ${n3(v)}.`);
    claim("transfer_trained", "settings.transfer_vascular.scorers.vascular_trained.roc_auc.value", (v) => `A model trained on that vascular literature reaches ROC AUC ${n3(v)}.`);
    claim("transfer_ratio", "settings.transfer_vascular.mean_predicted_over_observed.headache_as_is", (v) => `But the headache model's probabilities there are ${v.toFixed(1)} times too high, so they are not shown on the Swanson cases.`, false);
  }
  if (settings.era_1980) {
    claim("era_auc", "settings.era_1980.scorers.era_full.roc_auc.value", (v) => `On Swanson-era literature (graph 1966 to 1979, links 1980 to 1984), the era model reaches ROC AUC ${n3(v)}.`);
    claim("era_pa_auc", "settings.era_1980.scorers.pa.roc_auc.value", (v) => `Preferential attachment reaches ROC AUC ${n3(v)} on the same era pairs.`);
    claim("era_ratio", "settings.era_1980.mean_predicted_over_observed.era_full", (v) => `In that era test the model's mean predicted probability is ${v.toFixed(2)} times the observed rate.`, false);
  }
  if (settings.swanson_closed) {
    const idx = settings.swanson_closed.cases.findIndex((c: R) => c.case === "raynaud-fish-oil");
    if (idx >= 0) {
      const base = `settings.swanson_closed.cases.${idx}`;
      claim("swanson_raynaud_recall", `${base}.recall_at_10`, (v) => `Frozen at the end of 1985, ${(v * 100).toFixed(0)}% of Swanson's bridges between Raynaud disease and fish oil are in Unlinked's top 10.`, false);
      claim("swanson_raynaud_count", `${base}.count_recall_at_10`, (v) => `Ranking bridges by raw co-occurrence counts puts ${(v * 100).toFixed(0)}% of them in the top 10.`, false);
      claim("swanson_raynaud_random", `${base}.random_recall_at_10`, (v) => `A random ranking of the ${settings.swanson_closed.cases[idx].candidates} candidates would put ${(v * 100).toFixed(0)}% of them in the top 10 on average.`, false);
    }
  }
  claim("relate_mismatches", `${m}.relate_check.mismatches`, (v) => `Recomputed in Cypher on a Relate store for ${sb.settings.main_T2015.relate_check.pairs_checked} pairs, the features differ from the TypeScript ones in ${v} cases.`, false);
  return sb;
}
