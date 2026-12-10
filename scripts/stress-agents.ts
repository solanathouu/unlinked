// Stress test of the five agents on hard and odd questions: node scripts/stress-agents.ts [--only <n>]
// Each question runs live (core/agents.ts, Claude Haiku 5.5, OpenAlex, in-memory Relate store). Writes
// eval/results/agents-stress.json: per question the outcome (answer or error message), time, literatures,
// leads, sentences verified and struck, queries, LLM cost. Failures are kept, not retried.
import { writeFileSync } from "node:fs";
import { nearSame, runAgents } from "../core/agents.ts";
import type { AgentEvent } from "../core/agent-events.ts";
import { nodeAgentDeps } from "./node-agent-deps.ts";
import { ROOT } from "../pipeline/store.ts";

export const QUESTIONS: { q: string; kind: string }[] = [
  { q: "Could magnesium deficiency be involved in migraine?", kind: "medical, Swanson's second case" },
  { q: "What links estrogen to Alzheimer's disease?", kind: "medical, Swanson-style" },
  { q: "Why might gut bacteria influence Parkinson's disease?", kind: "medical, recent" },
  { q: "Can exercise reduce the symptoms of depression?", kind: "medical, broad" },
  { q: "What could make lithium-ion batteries safer?", kind: "engineering" },
  { q: "Can urban trees reduce heat waves in cities?", kind: "environment" },
  { q: "How can machine learning help predict earthquakes?", kind: "cross-field, computing" },
  { q: "How could microplastics affect soil fertility?", kind: "environment, recent" },
  { q: "fish oil", kind: "edge: one topic, no question" },
  { q: "Comment réduire l'empreinte carbone du ciment ?", kind: "edge: question in French" },
  { q: "What is the meaning of life?", kind: "edge: not a scientific question" },
  { q: "Is there a link between blockchain and quantum gravity?", kind: "edge: unrelated fields" },
];

// --v2d: the generic-bridge filter (docs/specs/2026-12-09-agents-v2d-threshold-protocol.md, Part A); output agents-stress-v2d.json
const METHOD = process.argv.includes("--v2d") ? "v2d" : "v2c";
// --tag <t>: a later measurement of the same method (docs/specs/2026-12-10-agents-fixes-amendment.md); output ...-<t>.json
const TAG = process.argv.includes("--tag") ? `-${process.argv[process.argv.indexOf("--tag") + 1]}` : "";
/** Part B of the same protocol: a pair is kept if one of its ranked bridges has >= 3 works on each side. */
const MIN_EVIDENCE = 3;
const only = process.argv.includes("--only") ? Number(process.argv[process.argv.indexOf("--only") + 1]) : null;
const results: Record<string, unknown>[] = [];
for (const [i, item] of QUESTIONS.entries()) {
  if (only !== null && i !== only) continue;
  const deps = { ...nodeAgentDeps(), method: METHOD } as const;
  const events: AgentEvent[] = [];
  const t0 = Date.now();
  let error: string | null = null;
  try {
    await runAgents(item.q, deps, (e) => events.push(e));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const plan = events.find((e) => e.type === "plan") as Extract<AgentEvent, { type: "plan" }> | undefined;
  const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
  const store = events.find((e) => e.type === "store:ready") as Extract<AgentEvent, { type: "store:ready" }> | undefined;
  const works = events.filter((e) => e.type === "fetch:page").reduce((s, e: any) => s + e.works.length, 0);
  const r = {
    question: item.q, kind: item.kind, ok: !!answer, error, seconds: Math.round((Date.now() - t0) / 100) / 10,
    term_source: plan?.termSource ?? null, literatures: plan?.literatures.map((l) => l.topic) ?? [],
    concepts: store?.concepts.map((c) => c.name) ?? [], works,
    queries: events.filter((e) => e.type === "query:start").length,
    leads: answer?.paths.map((p) => `${p.a.name} - ${p.bridge.name} - ${p.c.name}`) ?? [],
    sentences: answer?.sentences.length ?? 0,
    verified: answer?.sentences.filter((s) => s.status === "verified").length ?? 0,
    struck: answer?.sentences.filter((s) => s.status === "struck").map((s) => ({ text: s.text, reasons: s.reasons })) ?? [],
    llm_cost_usd: answer?.costUsd ?? null,
    // Part B: per pair, the best min(n_ab, n_bc) among its ranked rows (top 30), after the analyst's filters
    pair_support: pairSupport(events),
  };
  results.push(r);
  console.log(`${i}. ${r.ok ? "OK " : "ERR"} ${r.seconds}s ${item.q}\n   lits: ${r.literatures.join(" | ")} (${r.term_source})\n   ${r.ok ? `${r.verified}/${r.sentences} verified, ${r.leads.length} leads: ${r.leads.join("; ")}` : `error: ${error}`}`);
}
if (only === null) {
  const ok = results.filter((r) => r.ok);
  const sum = (k: string) => ok.reduce((s, r: any) => s + r[k], 0);
  const out = {
    about: "Stress test of the five agents on 12 questions (8 regular, 4 edge cases). Each ran once, live, as of the current year. Failures are kept; a question the planner declines counts as declined, not answered.",
    command: `node scripts/stress-agents.ts${METHOD === "v2d" ? " --v2d" : ""}${TAG ? ` --tag ${TAG.slice(1)}` : ""}`, method: METHOD, model: "claude-haiku-5-5", run_at: new Date().toISOString(),
    answered: ok.length, declined: results.filter((r: any) => /^The planner declined/.test(r.error ?? "")).length, questions: results.length,
    sentences: sum("sentences"), verified: sum("verified"),
    llm_cost_usd: Math.round(ok.reduce((s, r: any) => s + (r.llm_cost_usd ?? 0), 0) * 1e5) / 1e5,
    results,
  };
  writeFileSync(`${ROOT}eval/results/agents-stress${METHOD === "v2d" ? "-v2d" : ""}${TAG}.json`, JSON.stringify(out, null, 2) + "\n");
  console.log(`\n${out.answered}/${out.questions} answered, ${out.declined} declined; ${out.verified}/${out.sentences} sentences verified; LLM ${out.llm_cost_usd} USD`);
}

function pairSupport(events: AgentEvent[]) {
  const store = events.find((e) => e.type === "store:ready") as Extract<AgentEvent, { type: "store:ready" }> | undefined;
  const concepts = store?.concepts ?? [];
  const ends = new Set(concepts.map((k) => k.id));
  return events.flatMap((e, i) => {
    if (e.type !== "query:start" || e.agent !== "analyst" || !e.name.startsWith("closed-discovery")) return [];
    const rows = ((events.find((r, j) => j > i && r.type === "query:rows" && r.id === e.id) as Extract<AgentEvent, { type: "query:rows" }> | undefined)?.rows ?? []) as Record<string, unknown>[];
    const a = concepts.find((k) => k.id === e.params.a)?.name ?? String(e.params.a), c = concepts.find((k) => k.id === e.params.c)?.name ?? String(e.params.c);
    const kept = rows.filter((r) => !ends.has(String(r.b)) && !nearSame(String(r.name), a) && !nearSame(String(r.name), c));
    return [{ a, c, best_min_n: Math.max(0, ...kept.map((r) => Math.min(Number(r.n_ab), Number(r.n_bc)))), kept_by_min_evidence: kept.some((r) => Number(r.n_ab) >= MIN_EVIDENCE && Number(r.n_bc) >= MIN_EVIDENCE) }];
  });
}
