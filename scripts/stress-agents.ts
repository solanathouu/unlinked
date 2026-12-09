// Stress test of the five agents on hard and odd questions: node scripts/stress-agents.ts [--only <n>]
// Each question runs live (core/agents.ts, Claude Haiku 5.5, OpenAlex, in-memory Relate store). Writes
// eval/results/agents-stress.json: per question the outcome (answer or error message), time, literatures,
// leads, sentences verified and struck, queries, LLM cost. Failures are kept, not retried.
import { writeFileSync } from "node:fs";
import { runAgents } from "../core/agents.ts";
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

const only = process.argv.includes("--only") ? Number(process.argv[process.argv.indexOf("--only") + 1]) : null;
const results: Record<string, unknown>[] = [];
for (const [i, item] of QUESTIONS.entries()) {
  if (only !== null && i !== only) continue;
  const deps = nodeAgentDeps();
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
  };
  results.push(r);
  console.log(`${i}. ${r.ok ? "OK " : "ERR"} ${r.seconds}s ${item.q}\n   lits: ${r.literatures.join(" | ")} (${r.term_source})\n   ${r.ok ? `${r.verified}/${r.sentences} verified, ${r.leads.length} leads: ${r.leads.join("; ")}` : `error: ${error}`}`);
}
if (only === null) {
  const ok = results.filter((r) => r.ok);
  const sum = (k: string) => ok.reduce((s, r: any) => s + r[k], 0);
  const out = {
    about: "Stress test of the five agents on 12 questions (8 regular, 4 edge cases). Each ran once, live, as of the current year. Failures are kept; a question the planner declines counts as declined, not answered.",
    command: "node scripts/stress-agents.ts", model: "claude-haiku-5-5", run_at: new Date().toISOString(),
    answered: ok.length, declined: results.filter((r: any) => /^The planner declined/.test(r.error ?? "")).length, questions: results.length,
    sentences: sum("sentences"), verified: sum("verified"),
    llm_cost_usd: Math.round(ok.reduce((s, r: any) => s + (r.llm_cost_usd ?? 0), 0) * 1e5) / 1e5,
    results,
  };
  writeFileSync(`${ROOT}eval/results/agents-stress.json`, JSON.stringify(out, null, 2) + "\n");
  console.log(`\n${out.answered}/${out.questions} answered, ${out.declined} declined; ${out.verified}/${out.sentences} sentences verified; LLM ${out.llm_cost_usd} USD`);
}
