// Do the agents pick Swanson's bridges? node eval/agents-swanson.ts [--runs 3]
// Protocol (written before the runs): docs/specs/2026-12-09-agents-swanson-protocol.md.
// Each question runs live (core/agents.ts, Claude Haiku 5.5, OpenAlex with the keys of .env). The baseline is
// the deterministic analyst of core/agents.ts applied to the same run's closed-discovery rows.
// Writes eval/results/agents-swanson.json. Failures are kept, not retried.
import { writeFileSync } from "node:fs";
import { runAgents, nearSame } from "../core/agents.ts";
import type { AgentEvent } from "../core/agent-events.ts";
import { nodeAgentDeps } from "../scripts/node-agent-deps.ts";
import { ROOT } from "../pipeline/store.ts";
import { CASES } from "../pipeline/cases.ts";
import { bridgeLabel } from "../pipeline/replay.ts";

const QUESTIONS: Record<string, string> = {
  "raynaud-fish-oil": "As of 1985, could fish oil help people with Raynaud's syndrome?",
  "migraine-magnesium": "As of 1987, could magnesium help people with migraine?",
  "somatomedin-arginine": "As of 1989, could dietary arginine raise somatomedin C levels?",
  "alzheimer-estrogen": "As of 1995, could estrogen protect against Alzheimer's disease?",
};
const RUNS = process.argv.includes("--runs") ? Number(process.argv[process.argv.indexOf("--runs") + 1]) : 3;
// --v2d: the generic-bridge filter (docs/specs/2026-12-09-agents-v2d-threshold-protocol.md, Part A); output agents-swanson-v2d.json
const METHOD = process.argv.includes("--v2d") ? "v2d" : "v2c";
// --tag <t>: a later measurement of the same method (docs/specs/2026-12-10-agents-fixes-amendment.md); output ...-<t>.json
const TAG = process.argv.includes("--tag") ? `-${process.argv[process.argv.indexOf("--tag") + 1]}` : "";
/** Part B of the same protocol: a pair is kept if one of its ranked bridges has >= 3 works on each side. */
const MIN_EVIDENCE = 3;

type Row = Record<string, unknown>;
const results: Record<string, unknown>[] = [];
for (const c of CASES) {
  const question = QUESTIONS[c.id];
  for (let run = 1; run <= RUNS; run++) {
    const events: AgentEvent[] = [];
    const t0 = Date.now();
    let error: string | null = null;
    try { await runAgents(question, { ...nodeAgentDeps(), method: METHOD }, (e) => events.push(e)); } catch (e) { error = e instanceof Error ? e.message : String(e); }
    const plan = events.find((e) => e.type === "plan") as Extract<AgentEvent, { type: "plan" }> | undefined;
    const store = events.find((e) => e.type === "store:ready") as Extract<AgentEvent, { type: "store:ready" }> | undefined;
    const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
    const concepts = store?.concepts ?? [];
    const ends = new Set(concepts.map((k) => k.id));
    // The analyst's pairs, in order: each closed-discovery query and its rows, filtered as the agents filter them.
    const pairs = events.flatMap((e, i) => {
      if (e.type !== "query:start" || e.agent !== "analyst" || !e.name.startsWith("closed-discovery")) return [];
      const rows = (events.find((r, j) => j > i && r.type === "query:rows" && r.id === e.id) as Extract<AgentEvent, { type: "query:rows" }> | undefined)?.rows ?? [];
      const a = concepts.find((k) => k.id === e.params.a)!, cc = concepts.find((k) => k.id === e.params.c)!;
      return [{ a: a?.name ?? String(e.params.a), c: cc?.name ?? String(e.params.c), rows: rows.filter((r: Row) => !ends.has(String(r.b)) && !nearSame(String(r.name), a?.name ?? "") && !nearSame(String(r.name), cc?.name ?? "")) }];
    });
    // Deterministic analyst of core/agents.ts: top 3 for one pair; otherwise 2 per pair, alternating, at most 4.
    const queues = pairs.map((p) => p.rows.slice(0, pairs.length === 1 ? 3 : 2));
    const baseline: Row[] = [];
    while (baseline.length < 4 && queues.some((q) => q.length)) for (const q of queues) if (q.length && baseline.length < 4) baseline.push(q.shift()!);
    const label = (t: { id: string; name: string }) => bridgeLabel(t, c.bridges);
    const agentLeads = answer?.paths.map((p) => p.bridge) ?? [];
    const r = {
      case: c.id, role: c.role, question, run, ok: !!answer, error, seconds: Math.round((Date.now() - t0) / 100) / 10,
      literatures: plan?.literatures.map((l) => l.topic) ?? [], concepts: concepts.map((k) => `${k.name} (${k.id})`),
      concepts_are_case_ends: concepts.some((k) => k.id === c.a.id) && concepts.some((k) => k.id === c.c.id),
      agents_leads: agentLeads.map((b) => b.name),
      agents_bridges: agentLeads.map(label).filter(Boolean),
      agents_secondary: agentLeads.map((b) => bridgeLabel(b, c.secondary_bridges)).filter(Boolean),
      baseline_leads: baseline.map((b) => String(b.name)),
      baseline_bridges: baseline.map((b) => label({ id: String(b.b), name: String(b.name) })).filter(Boolean),
      bridge_ranks: c.bridges.map((bc) => {
        const ranks = pairs.map((p) => p.rows.findIndex((row) => bridgeLabel({ id: String(row.b), name: String(row.name) }, [bc]) !== null) + 1).filter((x) => x > 0);
        return { bridge: bc.label, rank: ranks.length ? Math.min(...ranks) : null };
      }),
      // Part B: per pair, the best min(n_ab, n_bc) among its ranked rows (top 30), and whether the rule keeps the run
      pair_support: pairs.map((p) => ({ a: p.a, c: p.c, best_min_n: Math.max(0, ...p.rows.map((row: Row) => Math.min(Number(row.n_ab), Number(row.n_bc)))) })),
      kept_by_min_evidence: pairs.some((p) => p.rows.some((row: Row) => Number(row.n_ab) >= MIN_EVIDENCE && Number(row.n_bc) >= MIN_EVIDENCE)),
      sentences: answer?.sentences.length ?? 0, verified: answer?.sentences.filter((s) => s.status === "verified").length ?? 0,
      llm_cost_usd: answer?.costUsd ?? null,
    };
    results.push(r);
    console.log(`${c.id} #${run} ${r.ok ? "OK " : "ERR"} ${r.seconds}s  agents: ${r.agents_leads.join(", ")} [${r.agents_bridges.join(", ")}]  baseline: ${r.baseline_leads.join(", ")} [${r.baseline_bridges.join(", ")}]${error ? `  error: ${error}` : ""}`);
  }
}
const ok = results.filter((r: any) => r.ok) as any[];
const out = {
  about: "Do the agents pick Swanson's published bridges? Each case's question, as of its cutoff, run live several times; the baseline is the deterministic analyst (top-ranked bridges) on the same run's rows. Protocol written before the runs: docs/specs/2026-12-09-agents-swanson-protocol.md. Counts only, no pass or fail bar.",
  command: `node eval/agents-swanson.ts${METHOD === "v2d" ? " --v2d" : ""}${TAG ? ` --tag ${TAG.slice(1)}` : ""}`, method: METHOD, model: "claude-haiku-5-5", run_at: new Date().toISOString(),
  runs: results.length, answered: ok.length,
  runs_with_a_bridge: { agents: ok.filter((r) => r.agents_bridges.length).length, baseline: ok.filter((r) => r.baseline_bridges.length).length },
  bridge_leads: { agents: ok.reduce((s, r) => s + r.agents_bridges.length, 0), baseline: ok.reduce((s, r) => s + r.baseline_bridges.length, 0) },
  leads: { agents: ok.reduce((s, r) => s + r.agents_leads.length, 0), baseline: ok.reduce((s, r) => s + r.baseline_leads.length, 0) },
  runs_with_a_bridge_in_top_10: ok.filter((r) => r.bridge_ranks.some((b: any) => b.rank !== null && b.rank <= 10)).length,
  sentences: ok.reduce((s, r) => s + r.sentences, 0), verified: ok.reduce((s, r) => s + r.verified, 0),
  llm_cost_usd: Math.round(ok.reduce((s, r) => s + (r.llm_cost_usd ?? 0), 0) * 1e5) / 1e5,
  kept_by_min_evidence: ok.filter((r) => r.kept_by_min_evidence).length,
  results,
};
writeFileSync(`${ROOT}eval/results/agents-swanson${METHOD === "v2d" ? "-v2d" : ""}${TAG}.json`, JSON.stringify(out, null, 2) + "\n");
console.log(`\n${out.answered}/${out.runs} answered; runs with a published bridge among the leads: agents ${out.runs_with_a_bridge.agents}, baseline ${out.runs_with_a_bridge.baseline}; bridge leads ${out.bridge_leads.agents} vs ${out.bridge_leads.baseline}; LLM ${out.llm_cost_usd} USD`);
