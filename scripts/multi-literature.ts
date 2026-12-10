// The 3 and 4 literature test of docs/specs/2026-12-10-multi-literature-protocol.md:
//   node scripts/multi-literature.ts [--only <n>] [--traces <dir>]
// Each question runs once, live (core/agents.ts, Claude Haiku 5.5, OpenAlex with the keys of .env, the 1,000-work
// sample, v2d). Writes eval/results/multi-literature.json (one entry per question, merged by number, so a void run
// can be run again alone). --traces <dir> also keeps each run's events and store rows there (not committed).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { nearSame, runAgents } from "../core/agents.ts";
import type { AgentEvent } from "../core/agent-events.ts";
import { nodeAgentDeps } from "./node-agent-deps.ts";
import { ROOT } from "../pipeline/store.ts";

export const QUESTIONS: { q: string; named: number; kind: string }[] = [
  { q: "As of 1985, what concepts connect fish oil, Raynaud's disease and migraine?", named: 3, kind: "medicine, past year" },
  { q: "As of 1988, what links magnesium, migraine and epilepsy?", named: 3, kind: "medicine, past year" },
  { q: "As of 1990, what connects estrogen, Alzheimer's disease and osteoporosis?", named: 3, kind: "medicine, past year" },
  { q: "As of 1995, what links aspirin, colorectal cancer, Alzheimer's disease and stroke?", named: 4, kind: "medicine, past year" },
  { q: "What connects the gut microbiome, depression and obesity?", named: 3, kind: "medicine, today" },
  { q: "What links air pollution, Alzheimer's disease, diabetes and depression?", named: 4, kind: "medicine, today" },
  { q: "What connects lithium-ion batteries, solar panels and data centers?", named: 3, kind: "outside medicine, today" },
  { q: "What links urban heat islands, green roofs, air pollution and energy consumption?", named: 4, kind: "outside medicine, today" },
  { q: "What connects machine learning, protein folding and drug discovery?", named: 3, kind: "outside medicine, today" },
  { q: "What do coral reefs, ocean acidification, fisheries and tourism have in common?", named: 4, kind: "outside medicine, today" },
];

const MIN_EVIDENCE = 3; // the protocol's threshold per spoke
const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const only = arg("--only") !== null ? Number(arg("--only")) : null;
const traces = arg("--traces");
const OUT = `${ROOT}eval/results/multi-literature.json`;
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { results: [] };
const results: Record<string, any>[] = prev.results;

for (const [i, item] of QUESTIONS.entries()) {
  if (only !== null && i + 1 !== only) continue;
  const base = nodeAgentDeps();
  let oaCalls = 0;
  const deps = { ...base, fetchJson: (url: string) => { oaCalls++; return base.fetchJson(url); } };
  const events: AgentEvent[] = [];
  const times: number[] = [];
  const t0 = Date.now();
  let error: string | null = null;
  try {
    await runAgents(item.q, deps, (e) => { events.push(e); times.push(Date.now() - t0); });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  const plan = events.find((e) => e.type === "plan") as Extract<AgentEvent, { type: "plan" }> | undefined;
  const store = events.find((e) => e.type === "store:ready") as Extract<AgentEvent, { type: "store:ready" }> | undefined;
  const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
  const concepts = store?.concepts ?? [];
  // the concordance query's rows, and those the analyst could offer (threshold on every spoke, not restating a literature)
  const cq = events.find((e) => e.type === "query:start" && e.name === "concordance") as Extract<AgentEvent, { type: "query:start" }> | undefined;
  const crows = ((cq && (events.find((e) => e.type === "query:rows" && e.id === cq.id) as any)?.rows) ?? []) as any[];
  const passing = crows.filter((r) => (r.n as number[]).every((n) => n >= MIN_EVIDENCE) && !concepts.some((k) => nearSame(String(r.name), k.name)));
  const sentences = answer?.sentences ?? [];
  const isConc = (s: { pathIds: string[] }) => s.pathIds.some((p) => p.startsWith("K"));
  const concSentences = sentences.filter(isConc);
  const concLeads = answer?.paths.filter((p) => p.kind === "concordance") ?? [];
  const r = {
    n: i + 1, question: item.q, kind: item.kind, fields_named: item.named,
    ok: !!answer, error, seconds, llm_cost_usd: answer?.costUsd ?? null, openalex_calls: oaCalls,
    year: plan?.year ?? null, term_source: plan?.termSource ?? null,
    literatures: plan?.literatures.map((l) => l.topic) ?? [], concepts: concepts.map((c) => c.name),
    concordances_ranked: crows.length, concordances_passing: passing.length,
    top_concordances: passing.slice(0, 5).map((x) => `${x.name} (${(x.n as number[]).join(", ")})`),
    concordance_leads: concLeads.map((p) => `${p.bridge.name}: ${p.spokes!.map((s) => `${s.term.name} ${s.n}`).join(", ")}`),
    pair_leads: answer?.paths.filter((p) => p.kind !== "concordance").map((p) => `${p.a.name} - ${p.bridge.name} - ${p.c.name}`) ?? [],
    sentences: sentences.length, verified: sentences.filter((s) => s.status === "verified").length,
    concordance_sentences: concSentences.length, concordance_verified: concSentences.filter((s) => s.status === "verified").length,
    meaning: Object.fromEntries(["supported", "not_addressed", "contradicted"].map((v) => [v, sentences.filter((s) => s.meaning?.verdict === v).length])),
    concordance_contradicted: concSentences.filter((s) => s.meaning?.verdict === "contradicted").length,
    notice: answer?.notice ?? null,
    answer: sentences.map((s) => ({ text: s.text, paths: s.pathIds, status: s.status, reasons: s.reasons, meaning: s.meaning?.verdict ?? null })),
  };
  const success = r.ok && r.literatures.length === item.named && concLeads.some((p) => p.spokes!.length >= 3)
    && r.concordance_sentences > 0 && r.concordance_verified === r.concordance_sentences && r.concordance_contradicted === 0;
  Object.assign(r, { success });
  const at = results.findIndex((x) => x.n === r.n);
  if (at >= 0) results[at] = r; else results.push(r);
  results.sort((x, y) => x.n - y.n);
  if (traces) {
    mkdirSync(`${traces}/${r.n}`, { recursive: true });
    writeFileSync(`${traces}/${r.n}/trace.json`, JSON.stringify({ version: 1, question: item.q, recorded_at: new Date().toISOString(), model: (events[0] as any)?.model ?? null, times, events }));
    const rows = base.rows();
    writeFileSync(`${traces}/${r.n}/nodes.jsonl`, rows.nodes.map((x) => JSON.stringify(x)).join("\n") + "\n");
    writeFileSync(`${traces}/${r.n}/rels.jsonl`, rows.rels.map((x) => JSON.stringify(x)).join("\n") + "\n");
  }
  console.log(`${r.n}. ${success ? "SUCCESS" : r.ok ? "answered" : "ERROR"} ${seconds}s ${item.q}\n   lits: ${r.literatures.join(" | ")} (${r.term_source}, ${r.year})\n   concordances: ${r.concordances_ranked} ranked, ${r.concordances_passing} passing; leads: ${r.concordance_leads.join("; ") || "none"}\n   ${r.ok ? `${r.verified}/${r.sentences} verified (concordance ${r.concordance_verified}/${r.concordance_sentences}), LLM ${r.llm_cost_usd} USD` : `error: ${error}`}`);
  writeFileSync(OUT, JSON.stringify(summary(), null, 2) + "\n");
}

function summary() {
  const ok = results.filter((r) => r.ok);
  return {
    about: "3 and 4 literature test of docs/specs/2026-12-10-multi-literature-protocol.md: ten questions fixed before any run, each run once, live. A question succeeds if the planner keeps every field it names, the answer has a concordance across 3 or more literatures, every concordance sentence replays and none is judged contradicted. Failures are kept.",
    command: "node scripts/multi-literature.ts", method: "v2d", model: "claude-haiku-5-5", sample_per_literature: 1000, run_at: new Date().toISOString(),
    questions: QUESTIONS.length, run: results.length, answered: ok.length, succeeded: results.filter((r) => r.success).length,
    sentences: ok.reduce((s, r) => s + r.sentences, 0), verified: ok.reduce((s, r) => s + r.verified, 0),
    concordance_sentences: ok.reduce((s, r) => s + r.concordance_sentences, 0), concordance_verified: ok.reduce((s, r) => s + r.concordance_verified, 0),
    llm_cost_usd: Math.round(ok.reduce((s, r) => s + (r.llm_cost_usd ?? 0), 0) * 1e5) / 1e5,
    results,
  };
}
