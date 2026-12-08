// npm run eval [-- main|transfer|robustness]  (default: all, in that order)
// Protocol: docs/specs/2026-12-08-eval-protocol.md (main protocol + amendments A1 to A4).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { ModelBundle } from "../core/confidence.ts";
import { loadBenchmarkWorks, HEADACHE, VASCULAR, domainFilter, type Domain } from "./data.ts";
import { buildCorpus } from "./corpus.ts";
import { lightExperiment } from "./experiment.ts";
import { writeReport } from "./report.ts";

const cmd = process.argv[2] ?? "all";
if (!["all", "main", "transfer", "robustness", "report"].includes(cmd)) {
  console.error(`unknown sub-command ${cmd}; use main, transfer, robustness, report or nothing for all`);
  process.exit(2);
}
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const RESULTS = {
  main: "eval/results/benchmark-T2015.json",
  transfer: "eval/results/transfer-vascular.json",
  robustness: "eval/results/robustness-T2010.json",
};

async function load(domain: Domain) {
  const loaded = await loadBenchmarkWorks(log, domain);
  return { loaded, corpus: buildCorpus(loaded.works, loaded.names) };
}
const corpusInfo = (domain: Domain, l: Awaited<ReturnType<typeof load>>) => ({
  domain: domain.id,
  label: domain.label,
  filter: domainFilter(domain.topics),
  topics: domain.topics.map(([id, name]) => ({ id, name })),
  meta_count: l.loaded.metaCount,
  works_fetched: l.loaded.fetched,
  works_with_mesh: l.loaded.withMesh,
  distinct_terms_after_stop_list: l.corpus.V,
  openalex: l.loaded.openalex,
});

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
  });
  writeFileSync(RESULTS.transfer, JSON.stringify({ amendment: "A3", command: "npm run eval -- transfer", corpus: corpusInfo(VASCULAR, l), ...r }, null, 1) + "\n");
}

if (cmd === "all" || cmd === "robustness") {
  log("A4: robustness cutoff T=2010 (train 2005)");
  const l = await load(HEADACHE);
  const r = lightExperiment({ corpus: l.corpus, Ttrain: 2005, Ttest: 2010, ownName: "full", log });
  writeFileSync(RESULTS.robustness, JSON.stringify({ amendment: "A4", command: "npm run eval -- robustness", corpus: corpusInfo(HEADACHE, l), ...r }, null, 1) + "\n");
}

const read = (p: string) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
const main = read(RESULTS.main);
if (main) {
  writeReport(main, "eval/results/REPORT.md", { transfer: read(RESULTS.transfer), robustness: read(RESULTS.robustness) });
  log("wrote eval/results/REPORT.md");
}
log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
