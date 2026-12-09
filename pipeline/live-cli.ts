// node pipeline/cli.ts live "<topic A>" "<topic C>" <year> [--keywords] [--no-key] [--cap N]
// End-to-end smoke of the live closed-discovery path: the fetch plan of core/live-snapshot.ts
// is executed for real (OpenAlex, key optional, responses cached in data/raw), the snapshot rows
// are built, loaded into an in-memory Relate store, and the named closed-discovery query runs
// on it; its result is compared with the TypeScript ranking.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildLiveSnapshot, livePlan, LIVE } from "../core/live-snapshot.ts";
import type { OAWork } from "./oa.ts";
import { OpenAlexClient } from "./openalex.ts";
import { writeStore } from "./graph.ts";
import { compareRankings, runQuery } from "./discovery.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

export async function liveCommand(argv: string[]) {
  const args = [...argv];
  const flag = (f: string) => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
  const opt = (f: string) => { const i = args.indexOf(f); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const keywords = flag("--keywords");
  const noKey = flag("--no-key");
  const generic = flag("--generic");
  const cap = Number(opt("--cap") ?? LIVE.cap);
  const [topicA, topicC, yearArg] = args;
  if (!topicA || !topicC || !yearArg) {
    console.error('usage: node pipeline/cli.ts live "<topic A>" "<topic C>" <year> [--keywords] [--generic] [--no-key] [--cap N]');
    process.exit(2);
  }
  const year = Number(yearArg);
  if (!noKey) { try { process.loadEnvFile(`${ROOT}.env`); } catch { /* keyless */ } }
  const apiKey = noKey ? undefined : process.env.OPENALEX_API_KEY;
  const client = new OpenAlexClient({ cacheDir: `${ROOT}data/raw`, apiKey, keyless: true, log: (s) => console.error(s) });
  const plan = livePlan({ topicA, topicC, year, currentYear: new Date().getFullYear(), cap, termSource: keywords ? "keywords" : "mesh" });
  console.log(`plan: ${plan.requests.length} requests max, <= $${plan.maxCostUsd.toFixed(4)} with a key; term source ${plan.termSource}; key ${apiKey ? "yes" : "no"}`);

  const got: Record<"a" | "c" | "background", OAWork[]> = { a: [], c: [], background: [] };
  const total: Record<string, number> = {};
  const done = new Set<string>();
  for (const r of plan.requests) {
    if (done.has(r.role)) continue;
    const body = await client.page(r.params);
    if (r.kind === "count") { total[r.role] = body.meta.count; continue; }
    got[r.role].push(...body.results);
    if (body.results.length < LIVE.perPage) done.add(r.role);
  }
  const categories = JSON.parse(readFileSync(`${ROOT}data/mesh-categories.json`, "utf8"));
  const snap = buildLiveSnapshot({
    year, termSource: plan.termSource, categories, background: got.background, plan, genericFilter: generic,
    a: { topic: topicA, works: got.a, total: total.a },
    c: { topic: topicC, works: got.c, total: total.c },
  });
  const m = snap.manifest as any;
  console.log(`A "${topicA}" -> ${snap.a.id} ${snap.a.name}; C "${topicC}" -> ${snap.c.id} ${snap.c.name}`);
  console.log(`sampled: A ${m.sampled.a.fetched} of ${m.sampled.a.total}, C ${m.sampled.c.fetched} of ${m.sampled.c.total}, background ${m.sampled.background.fetched} (${m.sampled.background.with_terms} with terms); ${m.sampled.a.sort}`);
  console.log(`snapshot rows: ${snap.nodes.length} nodes, ${snap.rels.length} rels (${(JSON.stringify(snap.nodes).length / 1e6 + JSON.stringify(snap.rels).length / 1e6).toFixed(2)} MB); evidence sentences ${m.evidence.with_sentence}`);
  console.log(`closed discovery as of ${year}, top 10 (${snap.closed.length} shared B terms):`);
  for (const [i, r] of snap.closed.slice(0, 10).entries()) {
    console.log(`  ${String(i + 1).padStart(2)}. ${r.name.padEnd(40)} score ${r.score.toFixed(4)}  n_ab ${String(r.n_ab).padStart(4)}  n_bc ${String(r.n_bc).padStart(4)}`);
  }

  // The same rows in Relate: the named query must give the same ranking.
  const nodes = snap.nodes as any[], rels = snap.rels as any[];
  const { db, conn } = writeStore(":memory:", {
    terms: nodes.filter((n) => n.label === "Term"), works: nodes.filter((n) => n.label === "Work"),
    mentions: rels.filter((r) => r.type === "MENTIONS"), edges: rels.filter((r) => r.type === "CO_OCCURS"),
  });
  const cy = runQuery(conn, generic ? "closed-discovery-v2d" : "closed-discovery", { a: snap.a.id, c: snap.c.id, year });
  const cmp = compareRankings(snap.closed.slice(0, 30).map((r) => ({ id: r.b, score: r.score })), cy.map((r: any) => ({ id: r.b, score: r.score })));
  console.log(`Cypher (${generic ? "closed-discovery-v2d" : "closed-discovery"}.cypher on the live rows in Relate) vs TypeScript: ${cmp.equal ? "equal" : "DIFFERENT"} (${cmp.compared} rows)`);
  conn.close();
  db.close();
  console.log(`OpenAlex: ${client.stats.calls} calls, ${client.stats.cacheHits} cache hits, cost $${client.stats.costUsd.toFixed(4)}${apiKey ? "" : " (no key: cost not billed to a key)"}`);
}
