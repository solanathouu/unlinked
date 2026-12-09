// npm run eval [-- main|transfer|robustness]  (default: all, in that order)
// Protocol: docs/specs/2026-12-08-eval-protocol.md (main protocol + amendments A1 to A4).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { ModelBundle } from "../core/confidence.ts";
import { loadBenchmarkWorks, HEADACHE, VASCULAR, VASCULAR_ERA, VASCULAR_ERA_EXTENDED, domainFilter, type Domain } from "./data.ts";
import { buildCorpus, sliceAt } from "./corpus.ts";
import { buildEraBundle } from "./era.ts";
import { lightExperiment } from "./experiment.ts";
import { writeReport } from "./report.ts";
import { buildScoreboard } from "./scoreboard.ts";
import { loadSwanson } from "./swanson.ts";

const cmd = process.argv[2] ?? "all";
if (!["all", "main", "transfer", "robustness", "era", "report", "verify"].includes(cmd)) {
  console.error(`unknown sub-command ${cmd}; use main, transfer, robustness, era, report, verify or nothing for all`);
  process.exit(2);
}
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const RESULTS = {
  main: "eval/results/benchmark-T2015.json",
  transfer: "eval/results/transfer-vascular.json",
  robustness: "eval/results/robustness-T2010.json",
  era: "eval/results/era-1985.json",
};

async function load(domain: Domain) {
  const loaded = await loadBenchmarkWorks(log, domain);
  return { loaded, corpus: buildCorpus(loaded.works, loaded.names) };
}
const corpusInfo = (domain: Domain, l: Awaited<ReturnType<typeof load>>) => ({
  domain: domain.id,
  label: domain.label,
  filter: domainFilter(domain.topics, domain.years),
  topics: domain.topics.map(([id, name]) => ({ id, name })),
  meta_count: l.loaded.metaCount,
  works_fetched: l.loaded.fetched,
  works_with_mesh: l.loaded.withMesh,
  distinct_terms_after_stop_list: l.corpus.V,
  openalex: l.loaded.openalex,
});

if (cmd === "verify") {
  await import("./verify.ts");
  process.exit(process.exitCode ?? 0);
}

if (cmd === "all" || cmd === "main") {
  log("main experiment (protocol + A1 + A2)");
  await import("./main.ts");
}

if (cmd === "all" || cmd === "transfer") {
  log("A3: domain transfer (vascular)");
  const bundle = JSON.parse(readFileSync("eval/results/model.json", "utf8")) as ModelBundle;
  const l = await load(VASCULAR);
  const r = lightExperiment({
    corpus: l.corpus,
    Ttrain: 2010,
    Ttest: 2015,
    ownName: "vascular_trained",
    external: { name: "headache_as_is", model: bundle.main },
    log,
    freezeAs: "transfer-vascular",
  });
  writeFileSync(RESULTS.transfer, JSON.stringify({ amendment: "A3", command: "npm run eval -- transfer", corpus: corpusInfo(VASCULAR, l), ...r }, null, 1) + "\n");
}

if (cmd === "all" || cmd === "robustness") {
  log("A4: robustness cutoff T=2010 (train 2005)");
  const l = await load(HEADACHE);
  const r = lightExperiment({ corpus: l.corpus, Ttrain: 2005, Ttest: 2010, ownName: "full", log, freezeAs: "robustness-T2010" });
  writeFileSync(RESULTS.robustness, JSON.stringify({ amendment: "A4", command: "npm run eval -- robustness", corpus: corpusInfo(HEADACHE, l), ...r }, null, 1) + "\n");
}

if (cmd === "all" || cmd === "era") {
  log("A5: era-matched model (1966..1985)");
  let domain = VASCULAR_ERA;
  let l = await load(domain);
  const positives1980 = sliceAt(l.corpus, 1980).positives.length;
  const extended = positives1980 < 300; // pre-declared fallback rule
  if (extended) {
    domain = VASCULAR_ERA_EXTENDED;
    l = await load(domain);
  }
  const eraTest = lightExperiment({ corpus: l.corpus, Ttrain: 1975, Ttest: 1980, ownName: "era_full", log, firstYear: 1966, minForecastYear: 1970, freezeAs: "era-1980" });
  const exp = buildEraBundle(l.corpus, log);
  writeFileSync("eval/results/model-1985.json", JSON.stringify(exp.bundle) + "\n");
  writeFileSync(
    RESULTS.era,
    JSON.stringify(
      {
        amendment: "A5",
        command: "npm run eval -- era",
        corpus: corpusInfo(domain, l),
        fallback_rule: { positives_at_1980_in_base_corpus: positives1980, extended },
        ...eraTest,
        export: exp.info,
      },
      null,
      1,
    ) + "\n",
  );
}

const read = (p: string) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
const main = read(RESULTS.main);
if (main) {
  const extra = { transfer: read(RESULTS.transfer), robustness: read(RESULTS.robustness), era: read(RESULTS.era), swanson: loadSwanson() };
  writeReport(main, "eval/results/REPORT.md", extra);
  writeFileSync("eval/results/scoreboard.json", JSON.stringify(buildScoreboard({ main, ...extra })) + "\n");
  log("wrote eval/results/REPORT.md and eval/results/scoreboard.json");
}
log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
