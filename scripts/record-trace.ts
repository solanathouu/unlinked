// Records a real agent run for keyless replay on the site: node scripts/record-trace.ts <slug> "<question>"
// Runs core/agents.ts in Node with ANTHROPIC_API_KEY from .env (never printed) and OpenAlex (OPENALEX_API_KEY
// from .env when present, only to avoid the keyless rate limit; the sample stays at the 1,000 works per
// literature a keyless visitor gets) and an in-memory Relate store
// built with the pipeline's writer. Writes data/traces/<slug>/trace.json (every event, with its time)
// and nodes.jsonl / rels.jsonl (the store rows the replay loads). Prints the LLM cost.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { runAgents } from "../core/agents.ts";
import type { AgentEvent, Trace } from "../core/agent-events.ts";
import { writeStore } from "../pipeline/graph.ts";
import { loadQuery, runQuery } from "../pipeline/discovery.ts";
import { ROOT } from "../pipeline/store.ts";

const [slug, question] = process.argv.slice(2);
if (!slug || !question) { console.error('usage: node scripts/record-trace.ts <slug> "<question>"'); process.exit(2); }
try { process.loadEnvFile(`${ROOT}.env`); } catch { /* no .env */ }
if (!process.env.ANTHROPIC_API_KEY) { console.error("ANTHROPIC_API_KEY missing in .env"); process.exit(2); }

let conn: any = null;
let rows: { nodes: Record<string, unknown>[]; rels: Record<string, unknown>[] } = { nodes: [], rels: [] };
const events: AgentEvent[] = [];
const times: number[] = [];
const t0 = Date.now();

await runAgents(question, {
  llm: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }),
  fetchJson: async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": "unlinked-recorder" } });
    if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
    return res.json();
  },
  runQuery: async (name, params) => runQuery(conn, name, params),
  loadRows: async (nodes, rels) => {
    rows = { nodes, rels };
    ({ conn } = writeStore(":memory:", {
      terms: nodes.filter((n) => n.label === "Term") as any,
      works: nodes.filter((n) => n.label === "Work") as any,
      mentions: rels.filter((r) => r.type === "MENTIONS") as any,
      edges: rels.filter((r) => r.type === "CO_OCCURS") as any,
    }));
    conn.query("CREATE FULLTEXT INDEX work_text FOR (w:Work) ON EACH [w.title, w.sentence]");
  },
  categories: async () => JSON.parse(readFileSync(`${ROOT}data/mesh-categories.json`, "utf8")),
  queryText: async (name) => loadQuery(name),
  currentYear: new Date().getFullYear(),
  openAlexKey: process.env.OPENALEX_API_KEY || undefined,
  cap: 1000,
}, (e) => {
  events.push(e);
  times.push(Date.now() - t0);
  if (e.type === "agent:status" || e.type === "agent:done") console.log(`${(Date.now() - t0) / 1000}s ${e.agent}: ${e.text}`);
  if (e.type === "plan") console.log("plan:", e.literatures.map((l) => `${l.label} [${l.topic}]`).join(" | "), e.termSource);
  if (e.type === "claim:struck") console.log("struck:", e.text, e.reasons.join("; "));
});

const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
const trace: Trace = { version: 1, question, recorded_at: new Date().toISOString(), model: (events[0] as any)?.model ?? null, times, events };
const dir = `${ROOT}data/traces/${slug}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/trace.json`, JSON.stringify(trace));
writeFileSync(`${dir}/nodes.jsonl`, rows.nodes.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(`${dir}/rels.jsonl`, rows.rels.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`\n${events.length} events in ${(Date.now() - t0) / 1000}s; LLM cost ${answer?.costUsd ?? "?"} USD; ${answer?.sentences.filter((s) => s.status === "verified").length}/${answer?.sentences.length} sentences verified`);
for (const s of answer?.sentences ?? []) console.log(`${s.status === "verified" ? "OK " : "XX "} [${s.pathIds.join(",")}] ${s.text}`);
