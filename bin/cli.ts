// Unlinked command line, the entry of `npx github:solanathouu/unlinked` (through bin/unlinked.js).
//   swanson [case ...]                  replay Swanson's closed discoveries from the stores
//   query <case> <name> key=value ...   run a named query from queries/ and print its Cypher
//   search <case> "text" [year=Y]       hybrid search: full-text + graph proximity, fused by rank
//   store [case ...]                    (re)build data/<case>.rl from the committed snapshot
//   mcp [case]                          build the store and print the Relate MCP commands
// No API key and no network: every command reads the committed snapshots in data/snapshots/.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CASES, getCase } from "../pipeline/cases.ts";
import type { CaseDef } from "../pipeline/cases.ts";
import { Database, writeStore } from "../pipeline/graph.ts";
import { QUERIES_DIR, loadQuery, runQuery } from "../pipeline/discovery.ts";
import { graphFromStore, replayCase } from "../pipeline/replay.ts";
import { countUpTo, wilson } from "../pipeline/stats.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const rel = (p: string) => p.replace(ROOT, "");
const err = (s: string) => process.stderr.write(s + "\n");

/** Build the compact store data/<case>.rl from the committed snapshot (same as `node pipeline/cli.ts store`). */
function buildStore(caseId: string): string {
  const dir = `${ROOT}data/snapshots/${caseId}`;
  if (!existsSync(`${dir}/nodes.jsonl`)) throw new Error(`no snapshot for ${caseId}`);
  const lines = (f: string) => readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const nodes = lines("nodes.jsonl"), rels = lines("rels.jsonl");
  const path = `${ROOT}data/${caseId}.rl`;
  const { db, conn } = writeStore(path, {
    terms: nodes.filter((n) => n.label === "Term"),
    works: nodes.filter((n) => n.label === "Work"),
    mentions: rels.filter((r) => r.type === "MENTIONS"),
    edges: rels.filter((r) => r.type === "CO_OCCURS"),
  });
  conn.close();
  db.close();
  return path;
}

function compactPath(caseId: string): string {
  const path = `${ROOT}data/${caseId}.rl`;
  if (!existsSync(path)) {
    const t = Date.now();
    buildStore(caseId);
    err(`built ${rel(path)} from data/snapshots/${caseId}/ in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  return path;
}

/** The full store data/raw/<case>-full.rl when `npm run build:data` made one, else the compact store. */
function openStore(caseId: string) {
  const full = `${ROOT}data/raw/${caseId}-full.rl`;
  const path = existsSync(full) ? full : compactPath(caseId);
  const db = Database.open(path, { readOnly: true });
  return { db, conn: db.connect(), kind: path === full ? "full" : "compact", path: rel(path) };
}

/** Cases with a committed snapshot (a case can be defined in pipeline/cases.ts before it is built). */
const BUILT = CASES.filter((c) => existsSync(`${ROOT}data/snapshots/${c.id}/nodes.jsonl`));

function manifest(caseId: string): any {
  return JSON.parse(readFileSync(`${ROOT}data/snapshots/${caseId}/manifest.json`, "utf8"));
}

function parseParams(kv: string[]): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const p of kv) {
    const i = p.indexOf("=");
    if (i < 0) throw new Error(`bad parameter ${p}, expected key=value`);
    const v = p.slice(i + 1);
    params[p.slice(0, i)] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v === "true" || v === "false" ? v === "true" : v;
  }
  return params;
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const ci = ([lo, hi]: [number, number]) => `[${pct(lo)}, ${pct(hi)}]`;

function swanson(c: CaseDef) {
  const { db, conn, kind, path } = openStore(c.id);
  const g = graphFromStore(conn);
  const r = replayCase(c, conn, g);
  const v = r.variants[r.frozen.name as "v2" | "v2c"];
  const year = c.cutoff_year;
  const dfA = countUpTo(g.terms.get(c.a.id)!.years, year);
  const dfC = countUpTo(g.terms.get(c.c.id)!.years, year);
  const m = manifest(c.id);
  console.log(`\n== ${c.title} (${c.role} case): the literature up to 31 Dec ${year}, store ${path} (${kind})`);
  console.log(`A = ${c.a.name} (${dfA} works), C = ${c.c.name} (${dfC} works). Closed discovery, method ${r.frozen.name}: ${v.closed.candidates} candidate bridges B (mechanism-like MeSH terms in >= 2 works with A and >= 2 with C).`);
  console.log(`Top 10 bridges B. P(B|A) = n_ab / works of A, P(B|C) = n_bc / works of C, with 95% Wilson intervals:`);
  for (const t of v.closed.top10) {
    const tag = t.bridge ? `  <- Swanson: ${t.bridge}` : t.secondary ? `  <- later work: ${t.secondary}` : "";
    console.log(
      `  ${String(t.rank).padStart(2)}. ${t.name.slice(0, 34).padEnd(34)} n_ab ${String(t.n_ab).padStart(3)} ${ci(wilson(t.n_ab, dfA))}`
      + `  n_bc ${String(t.n_bc).padStart(3)} ${ci(wilson(t.n_bc, dfC))}${tag}`,
    );
  }
  console.log(`Swanson's published bridges (${r.swanson_bridge_concepts}): ${v.closed.concept_ranks.map((x) => `${x.concept} ${x.rank ? `#${x.rank}` : "not ranked"}`).join("; ")}`);
  const b = v.closed.baselines;
  console.log(`recall@10 ${v.closed.recall_at_10.toFixed(3)}, recall@20 ${v.closed.recall_at_20.toFixed(3)}, MRR ${v.closed.mrr.toFixed(3)}; baselines on the same candidates: count recall@10 ${b.count.recall_at_10.toFixed(3)}, plain recall@10 ${b.plain.recall_at_10.toFixed(3)}`);
  for (const t of v.open.targets.slice(0, 1)) {
    const why = !t.in_store ? "not in the store" : t.linked_to_a_before_cutoff ? `already linked to A by ${year} (${t.works_with_a_by_cutoff} works, first in ${t.first_year_with_a})` : t.excluded_by_semantic_restriction ? "excluded by the semantic restriction" : t.rank === null ? `not a candidate (${t.open_corpus_works_by_cutoff} works in the open corpus by ${year})` : `rank ${t.rank} of ${v.open.candidates}`;
    console.log(`Open discovery from A alone, where does ${t.name} land: ${why}.`);
  }
  const cc = r.cypher_check;
  console.log(`Named Cypher queries vs TypeScript: closed ${cc.closed.equal ? "equal" : "DIFFERENT"} (${cc.closed.compared} rows), open ${cc.open.equal ? "equal" : "DIFFERENT"} (${cc.open.compared} rows).`);
  if (m.reveal_label) console.log(`What happened next: ${m.reveal_label}`);
  console.log(`Show the Cypher: npx github:solanathouu/unlinked query ${c.id} closed-discovery a=${c.a.id} c=${c.c.id} year=${year}`);
  conn.close();
  db.close();
}

function searchCypher(): string {
  const shared = `${QUERIES_DIR}hybrid-search.cypher`;
  return readFileSync(existsSync(shared) ? shared : `${ROOT}mcp/hybrid-search.cypher`, "utf8");
}

function usage(code: number): never {
  const cases = BUILT.map((c) => c.id).join(", ");
  const queries = readdirSync(QUERIES_DIR).filter((f) => f.endsWith(".cypher")).map((f) => f.replace(".cypher", "")).join(", ");
  err(`usage: unlinked <command>
  swanson [case ...]                  replay Swanson's discoveries (closed bridges, Wilson intervals, ranks)
  query <case> <query> key=value ...  run a named query and print its Cypher
  search <case> "text" [year=Y]       hybrid search (full-text + graph proximity to the case's A term)
  store [case ...]                    build the Relate stores data/<case>.rl from the snapshots
  mcp [case]                          build the store and print the read-only Relate MCP commands
cases: ${cases}
queries: ${queries}`);
  process.exit(code);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "swanson") {
  for (const c of args.length ? args.map(getCase) : BUILT) swanson(c);
} else if (cmd === "store") {
  for (const id of args.length ? args : BUILT.map((c) => c.id)) {
    const t = Date.now();
    const path = buildStore(getCase(id).id);
    console.log(`${rel(path)} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  }
} else if (cmd === "query") {
  const [caseId, name, ...kv] = args;
  if (!caseId || !name) usage(2);
  const params = parseParams(kv);
  const { db, conn, path } = openStore(getCase(caseId).id);
  const rows = runQuery(conn, name, params);
  for (const r of rows) console.log(JSON.stringify(r));
  err(`\n${rows.length} rows from ${path}. The Cypher (queries/${name}.cypher), params ${JSON.stringify(params)}:\n`);
  err(loadQuery(name).trimEnd());
  conn.close();
  db.close();
} else if (cmd === "search") {
  const [caseId, q, ...kv] = args;
  if (!caseId || !q) usage(2);
  const c = getCase(caseId);
  const params = { q, a: c.a.id, year: c.cutoff_year, ...parseParams(kv) };
  const { db, conn, path } = openStore(c.id);
  const cypher = searchCypher();
  const rows = conn.query(cypher, params).rows;
  console.log(`hybrid search "${q}" in ${path}, anchor ${params.a}, as of ${params.year} (rank fusion of full-text and co-occurrence with the anchor):`);
  for (const [i, r] of rows.entries()) {
    console.log(`  ${String(i + 1).padStart(2)}. ${r.name.slice(0, 36).padEnd(36)} ${r.id.padEnd(24)} text #${String(r.text_rank ?? "-").padEnd(3)} graph #${String(r.graph_rank ?? "-").padEnd(3)} works with anchor ${String(r.n_with_a).padStart(4)}, works ${r.df}`);
  }
  err(`\nThe Cypher (hybrid-search), params ${JSON.stringify(params)}:\n`);
  err(cypher.trimEnd());
  conn.close();
  db.close();
} else if (cmd === "mcp") {
  const c = getCase(args[0] ?? "raynaud-fish-oil");
  const path = compactPath(c.id);
  let relate = "relate";
  try {
    relate = execFileSync("which", ["relate"], { encoding: "utf8" }).trim() || "relate";
  } catch {
    err("The Relate CLI (1.6.0) is not on PATH: install it from https://relatedb.ai, then run the lines below.");
  }
  console.log(`Store: ${path} (${c.title}, read-only).`);
  console.log(`\nRead-only MCP server over stdio (tools read_cypher and get_schema; write_cypher is absent):\n`);
  console.log(`  ${relate} serve --mcp stdio --database "${path}" --read-only`);
  console.log(`\nAdd it to Claude Code:\n`);
  console.log(`  claude mcp add unlinked -- ${relate} serve --mcp stdio --database "${path}" --read-only`);
  console.log(`\nThen ask: "Which bridges link ${c.a.name} and ${c.c.name} as of ${c.cutoff_year}? Use the named queries."`);
  console.log(`The named queries are in ${QUERIES_DIR}; the same Cypher runs in the browser app and in \`unlinked query\`.`);
} else {
  usage(cmd ? 2 : 0);
}
