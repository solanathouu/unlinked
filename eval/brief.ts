// Gate G4 measurement: the verified brief on the three Swanson cases at their cutoff year.
//   node eval/brief.ts [--runs 3] [--cap 1.00]
// Per case: the deterministic brief (no key), then --runs (default 3) runs of Claude Haiku 5.5,
// plus --sonnet-runs (default 1) runs of Claude Sonnet 5.5 on raynaud-fish-oil.
// Records, per run: sentences produced, verified, struck (with reasons), the support rate of the
// raw LLM output, tokens and cost. Writes eval/results/brief-g4.json and the "Verified brief (gate
// G4)" section of eval/results/REPORT.md (between markers; `npm run eval` regenerates REPORT.md
// without it, rerun this script after it). Stops before a run that could cross the cost cap.
// Uses the compact stores (data/<case>.rl, rebuilt from the committed snapshots), what judges get.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import Anthropic from "@anthropic-ai/sdk";
import { deterministicBrief, gatherPack, verifyBrief, type BriefPack, type VerifiedBrief } from "../core/brief.ts";
import { BRIEF_MODELS, draftBrief } from "../core/brief-model.ts";
import { CASES } from "../pipeline/cases.ts";
import { loadApiKey, storeRunQuery } from "../pipeline/brief.ts";
import { ROOT, openStore } from "../pipeline/store.ts";

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
};
const RUNS = arg("--runs", 3);
const SONNET_RUNS = arg("--sonnet-runs", 1);
const CAP = arg("--cap", 1.0);
// Worst-case cost of one more run, used to stop before the cap (observed: Haiku about $0.002, Sonnet below $0.10).
const WORST = { [BRIEF_MODELS.haiku]: 0.01, [BRIEF_MODELS.sonnet]: 0.15 } as Record<string, number>;

if (!loadApiKey()) {
  console.error("eval/brief.ts needs ANTHROPIC_API_KEY (environment or .env).");
  process.exit(1);
}
const client = new Anthropic();
let spend = 0;

const summarize = (v: VerifiedBrief) => ({
  sentences: v.sentences.length, verified: v.verified, struck: v.struck, support_rate: v.support_rate, replays: v.queries,
  struck_sentences: v.sentences.filter((s) => s.status === "struck").map((s) => ({ text: s.text, path_ids: s.path_ids, work_ids: s.work_ids, reasons: s.reasons })),
  verified_sentences: v.sentences.filter((s) => s.status === "verified").map((s) => ({ text: s.text, path_ids: s.path_ids, work_ids: s.work_ids })),
});

const cases: any[] = [];
const runs: any[] = [];
for (const c of CASES.filter((x) => existsSync(`${ROOT}data/snapshots/${x.id}/nodes.jsonl`))) {
  const { db, conn, path } = openStore(c.id, { compact: true });
  const rq = storeRunQuery(conn);
  const year = c.cutoff_year;
  const pack: BriefPack = await gatherPack(c, year, rq);
  const det = await verifyBrief(deterministicBrief(pack), pack, rq);
  // The no-key brief over every ranked year (cutoff - 4 .. cutoff), not only the cutoff.
  const detYears: { year: number; sentences: number; verified: number }[] = [];
  for (let y = year - 4; y <= year; y++) {
    const p = y === year ? pack : await gatherPack(c, y, rq);
    const v = y === year ? det : await verifyBrief(deterministicBrief(p), p, rq);
    detYears.push({ year: y, sentences: v.sentences.length, verified: v.verified });
  }
  cases.push({ case: c.id, year, store: path, paths: pack.paths.map((p) => ({ id: p.id, b: p.b.name, n_ab: p.n_ab, n_bc: p.n_bc })), deterministic: summarize(det), deterministic_by_year: detYears });
  console.log(`${c.id} ${year}: deterministic brief ${det.verified}/${det.sentences.length} verified`);
  const plan = [...Array(RUNS).fill(BRIEF_MODELS.haiku), ...(c.id === "raynaud-fish-oil" ? Array(SONNET_RUNS).fill(BRIEF_MODELS.sonnet) : [])];
  for (const [i, model] of plan.entries()) {
    if (spend + WORST[model] > CAP) {
      console.log(`  skip ${model} run: spend $${spend.toFixed(4)} + worst case $${WORST[model]} would cross the cap $${CAP}`);
      runs.push({ case: c.id, year, model, skipped: "cost cap" });
      continue;
    }
    const t = Date.now();
    const d = await draftBrief(client, model, pack);
    spend += d.cost_usd;
    const v = d.brief ? await verifyBrief(d.brief, pack, rq) : null;
    const row = {
      case: c.id, year, model, served_by: d.model, run: i + 1, stop_reason: d.stop_reason, failure: d.failure, dropped_beyond_6: d.dropped,
      input_tokens: d.input_tokens, output_tokens: d.output_tokens, cost_usd: Number(d.cost_usd.toFixed(6)), seconds: (Date.now() - t) / 1000,
      ...(v ? summarize(v) : { sentences: 0, verified: 0, struck: 0, support_rate: null }),
    };
    runs.push(row);
    console.log(`  ${model} run ${i + 1}: ${row.verified}/${row.sentences} verified${row.failure ? ` (${row.failure})` : ""}, ${row.input_tokens}+${row.output_tokens} tokens, $${row.cost_usd.toFixed(5)}; running spend $${spend.toFixed(4)}`);
    for (const s of (row as any).struck_sentences ?? []) console.log(`    struck: ${s.reasons.join("; ")}`);
  }
  conn.close();
  db.close();
}

const done = runs.filter((r) => !r.skipped);
const byModel = (m: string) => {
  const rs = done.filter((r) => r.model === m);
  const sentences = rs.reduce((a, r) => a + r.sentences, 0);
  const verified = rs.reduce((a, r) => a + r.verified, 0);
  return {
    model: m, runs: rs.length, failed_runs: rs.filter((r) => r.failure).length, sentences, verified, struck: sentences - verified,
    raw_support_rate: sentences ? verified / sentences : null,
    runs_at_100pct: rs.filter((r) => r.sentences > 0 && r.verified === r.sentences).length,
    cost_usd: Number(rs.reduce((a, r) => a + r.cost_usd, 0).toFixed(6)),
  };
};
// The run this one replaces, kept for comparison (read from the committed file, not retyped).
const prevPath = `${ROOT}eval/results/brief-g4.json`;
const prev = existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")) : null;
const previous = prev ? { commit: prev.commit, summary: prev.summary, deterministic_all_years: prev.deterministic_all_years ?? null } : null;
const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
const out = {
  gate: "G4: 100% of the sentences displayed as facts are verified by a replayed path; struck sentences are displayed struck, never as facts.",
  command: "node eval/brief.ts",
  generated_at: new Date().toISOString(), commit,
  checks: [
    "cites at least one path; every cited path id is in the pack",
    "path-replay.cypher: each cited path exists as of the cutoff (both edges n >= 1); its counts, first years and the case totals equal the pack",
    "edge-evidence.cypher: each cited work is evidence of an edge of a cited path, published up to the cutoff, with the pack's title and year",
    "every number written in the sentence equals a number of the cited paths or works",
    "no year after the cutoff",
    "terms-in-text.cypher: every mechanism-like MeSH concept named in the sentence is a term of a cited path, or is named in a cited work's title or sentence; the bridge of an uncited path may not be named next to counts of a cited path",
  ],
  limits: "The checks are mechanical (paths, works, numbers, years, concept names). They do not judge whether a sentence's wording is entailed by the evidence it cites, and a number is checked against all the cited paths and works, not bound to the concept it describes in the sentence.",
  models: { haiku: BRIEF_MODELS.haiku, sonnet: BRIEF_MODELS.sonnet }, effort: "medium", max_sentences: 6,
  cost_cap_usd: CAP, total_cost_usd: Number(spend.toFixed(6)),
  summary: [byModel(BRIEF_MODELS.haiku), byModel(BRIEF_MODELS.sonnet)],
  deterministic: cases.map((c) => ({ case: c.case, sentences: c.deterministic.sentences, verified: c.deterministic.verified })),
  deterministic_all_years: { briefs: cases.reduce((a, c) => a + c.deterministic_by_year.length, 0), sentences: cases.reduce((a, c) => a + c.deterministic_by_year.reduce((b: number, y: any) => b + y.sentences, 0), 0), verified: cases.reduce((a, c) => a + c.deterministic_by_year.reduce((b: number, y: any) => b + y.verified, 0), 0) },
  previous,
  cases, runs,
};
writeFileSync(`${ROOT}eval/results/brief-g4.json`, JSON.stringify(out, null, 1) + "\n");

// REPORT.md section, every number read from `out`.
const pct = (x: number | null) => (x === null ? "n/a" : `${(100 * x).toFixed(1)}%`);
const L: string[] = [
  "<!-- brief-g4 -->",
  "## Verified brief (gate G4)",
  "",
  `Generated by \`node eval/brief.ts\` at commit \`${commit}\` from \`eval/results/brief-g4.json\`. Each case at its cutoff year, evidence pack = the top ${cases[0]?.paths.length ?? 0} closed-discovery paths with up to 3 evidence works per edge. Every sentence is replayed on the compact Relate store with the named queries \`path-replay\`, \`edge-evidence\` and \`terms-in-text\`; a sentence that fails a check is shown struck with the reason, never as a fact, so 100% of the sentences displayed as facts are verified (gate G4). The raw support rate below is the share of the model's sentences that passed, before striking.`,
  "",
  "| Model | Runs | Sentences | Verified | Struck | Raw support rate | Runs at 100% | Cost (USD) |",
  "|---|---|---|---|---|---|---|---|",
  ...out.summary.filter((s) => s.runs).map((s) => `| ${s.model} | ${s.runs} | ${s.sentences} | ${s.verified} | ${s.struck} | ${pct(s.raw_support_rate)} | ${s.runs_at_100pct} | ${s.cost_usd.toFixed(4)} |`),
  "",
  "| Case (cutoff) | Model | Run | Sentences | Verified | Struck reasons |",
  "|---|---|---|---|---|---|",
  ...done.map((r) => `| ${r.case} (${r.year}) | ${r.model} | ${r.run} | ${r.sentences} | ${r.verified} | ${r.failure ?? ((r.struck_sentences ?? []).flatMap((s: any) => s.reasons).join("; ") || "none")} |`),
  "",
  `Deterministic brief (no key, template sentences from the top paths): ${out.deterministic.map((d) => `${d.case} ${d.verified}/${d.sentences}`).join(", ")} verified at the cutoff; over the five ranked years of each case, ${out.deterministic_all_years.verified} of ${out.deterministic_all_years.sentences} sentences in ${out.deterministic_all_years.briefs} briefs.`,
  "",
  `Total spend ${out.total_cost_usd.toFixed(4)} USD (cap ${CAP.toFixed(2)}). Limit: ${out.limits}`,
  ...(previous ? ["", `Previous run (commit \`${previous.commit}\`, the verifier before this commit): ${previous.summary.filter((x: any) => x.runs).map((x: any) => `${x.model} ${x.verified}/${x.sentences} (${pct(x.raw_support_rate)})`).join(", ")}.`] : []),
  "",
  "Earlier runs of this script are in the git history of `eval/results/brief-g4.json`; each verifier or prompt change is named in its commit message.",
  "<!-- /brief-g4 -->",
];
const reportPath = `${ROOT}eval/results/REPORT.md`;
let report = readFileSync(reportPath, "utf8");
const section = L.join("\n");
if (report.includes("<!-- brief-g4 -->")) report = report.replace(/<!-- brief-g4 -->[\s\S]*<!-- \/brief-g4 -->/, section);
else report = report.replace("\n## Limits", `\n${section}\n\n## Limits`);
writeFileSync(reportPath, report);
console.log(`wrote eval/results/brief-g4.json and the gate G4 section of eval/results/REPORT.md; total spend $${spend.toFixed(4)}`);
