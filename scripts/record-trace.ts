// Records a real agent run for keyless replay on the site: node scripts/record-trace.ts <slug> "<question>"
// Runs core/agents.ts in Node (scripts/node-agent-deps.ts: keys from .env, never printed; an in-memory
// Relate store; the 1,000-work sample per literature a keyless visitor gets). Writes
// data/traces/<slug>/trace.json (every event, with its time) and nodes.jsonl / rels.jsonl (the store rows
// the replay loads). Prints the LLM cost.
import { mkdirSync, writeFileSync } from "node:fs";
import { runAgents } from "../core/agents.ts";
import type { AgentEvent, Trace } from "../core/agent-events.ts";
import { nodeAgentDeps } from "./node-agent-deps.ts";
import { ROOT } from "../pipeline/store.ts";

const [slug, question] = process.argv.slice(2);
if (!slug || !question) { console.error('usage: node scripts/record-trace.ts <slug> "<question>"'); process.exit(2); }

const deps = nodeAgentDeps();
const events: AgentEvent[] = [];
const times: number[] = [];
const t0 = Date.now();

await runAgents(question, deps, (e) => {
  events.push(e);
  times.push(Date.now() - t0);
  if (e.type === "agent:status" || e.type === "agent:done") console.log(`${(Date.now() - t0) / 1000}s ${e.agent}: ${e.text}`);
  if (e.type === "plan") console.log("plan:", e.literatures.map((l) => `${l.label} [${l.topic}]`).join(" | "), e.termSource);
  if (e.type === "claim:struck") console.log("struck:", e.text, e.reasons.join("; "));
});

const rows = deps.rows();
const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
const trace: Trace = { version: 1, question, recorded_at: new Date().toISOString(), model: (events[0] as any)?.model ?? null, times, events };
const dir = `${ROOT}data/traces/${slug}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/trace.json`, JSON.stringify(trace));
writeFileSync(`${dir}/nodes.jsonl`, rows.nodes.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(`${dir}/rels.jsonl`, rows.rels.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`\n${events.length} events in ${(Date.now() - t0) / 1000}s; LLM cost ${answer?.costUsd ?? "?"} USD; ${answer?.sentences.filter((s) => s.status === "verified").length}/${answer?.sentences.length} sentences verified`);
for (const s of answer?.sentences ?? []) console.log(`${s.status === "verified" ? "OK " : "XX "} [${s.pathIds.join(",")}] ${s.text}`);
