// Node dependencies for core/agents.ts, shared by scripts/record-trace.ts and scripts/stress-agents.ts:
// ANTHROPIC_API_KEY and OPENALEX_API_KEY from .env (never printed), an in-memory Relate store built
// with the pipeline's writer, the named queries from queries/.
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import type { AgentDeps } from "../core/agents.ts";
import { writeStore } from "../pipeline/graph.ts";
import { loadQuery, runQuery } from "../pipeline/discovery.ts";
import { ROOT } from "../pipeline/store.ts";

export function nodeAgentDeps(): AgentDeps & { rows: () => { nodes: Record<string, unknown>[]; rels: Record<string, unknown>[] } } {
  try { process.loadEnvFile(`${ROOT}.env`); } catch { /* no .env */ }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY missing in .env");
  const oaKeys = [process.env.OPENALEX_API_KEY, process.env.OPENALEX_API_KEY_2].filter((k): k is string => !!k);
  let oaKey = 0;
  let rateWaits = 0;
  let conn: any = null;
  let rows = { nodes: [] as Record<string, unknown>[], rels: [] as Record<string, unknown>[] };
  return {
    llm: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }),
    fetchJson: async (url) => {
      // On a 429 (daily budget spent), switch to the next OpenAlex key of .env and retry the same request.
      for (;;) {
        const u = new URL(url);
        const used = oaKey; // requests run in parallel: another one may already have switched keys
        if (u.searchParams.has("api_key") && oaKeys[used]) u.searchParams.set("api_key", oaKeys[used]);
        const res = await fetch(u, { headers: { "User-Agent": "unlinked-recorder" } });
        if (res.status === 429) {
          const body = await res.json().catch(() => ({})) as { reason?: string; retryAfter?: number };
          if (body.reason === "daily_budget" && u.searchParams.has("api_key") && (used < oaKey || oaKey + 1 < oaKeys.length)) { if (used === oaKey) oaKey++; continue; }
          // a burst limit, not the daily budget: wait and retry the same request
          if (body.reason !== "daily_budget" && (rateWaits += 1) <= 20) { await new Promise((r) => setTimeout(r, 1000 * Math.min(5, Math.max(1, body.retryAfter ?? 1)))); continue; }
          throw new Error(`OpenAlex HTTP 429 (${body.reason ?? "rate limit"})`);
        }
        if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
        return res.json();
      }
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
    // the .env key only avoids the keyless rate limit; the sample stays at what a keyless visitor gets
    openAlexKey: process.env.OPENALEX_API_KEY || undefined,
    cap: 1000,
    rows: () => rows,
  };
}
