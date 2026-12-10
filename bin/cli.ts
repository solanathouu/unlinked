// Unlinked command line, the entry of `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz` (through bin/unlinked.js).
//   swanson [case ...]                  replay Swanson's closed discoveries from the stores
//   query <case> <name> key=value ...   run a named query from queries/ and print its Cypher
//   search <case> "text" [year=Y]       hybrid search over works: vector + full-text, fused by rank
//   store [case ...]                    (re)build data/<case>.rl from the committed snapshot
//   mcp [case]                          build the store and print the Relate MCP commands
//   brief <case> [year] [--model sonnet] verified brief: every sentence replayed on the graph
// No API key and no network: every command reads the committed snapshots in data/snapshots/
// (brief calls Claude when ANTHROPIC_API_KEY is set, else prints the template brief).
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CASES, getCase } from "../pipeline/cases.ts";
import type { CaseDef } from "../pipeline/cases.ts";
import { openStore, storeFromSnapshot } from "../pipeline/store.ts";
import { MODEL, loadEmbedder } from "../pipeline/embedder.ts";
import { QUERIES_DIR, loadQuery, runQuery } from "../pipeline/discovery.ts";
import { graphFromStore, replayCase } from "../pipeline/replay.ts";
import { countUpTo, wilson } from "../pipeline/stats.ts";
import { briefCommand, parseBriefArgs } from "../pipeline/brief.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const rel = (p: string) => p.replace(ROOT, "");
const err = (s: string) => process.stderr.write(s + "\n");

/** The compact store data/<case>.rl, (re)built from the committed snapshot when missing or older than it. */
function compactPath(caseId: string): string {
  const path = `${ROOT}data/${caseId}.rl`;
  const snap = `${ROOT}data/snapshots/${caseId}/`;
  const newest = Math.max(...["nodes.jsonl", "rels.jsonl", "embeddings.bin"].filter((f) => existsSync(snap + f)).map((f) => statSync(snap + f).mtimeMs));
  if (!existsSync(path) || statSync(path).mtimeMs < newest) {
    const t = Date.now();
    storeFromSnapshot(caseId);
    err(`built ${rel(path)} from data/snapshots/${caseId}/ in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  return path;
}

/** Every command reads the compact store, the same file the MCP server serves. */
function open(caseId: string) {
  compactPath(caseId);
  return openStore(caseId, { compact: true });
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
  const { db, conn, kind, path } = open(c.id);
  const g = graphFromStore(conn);
  const r = replayCase(c, conn, g);
  const v = r.variants[r.frozen.name as "v2" | "v2c"];
  const year = c.cutoff_year;
  const dfA = countUpTo(g.terms.get(c.a.id)!.years, year);
  const dfC = countUpTo(g.terms.get(c.c.id)!.years, year);
  const m = manifest(c.id);
  console.log(`\n== ${c.title} (${c.role} case): the literature up to 31 Dec ${year}, store ${path} (${kind})`);
  console.log(`A = ${c.a.name} (${dfA} works), C = ${c.c.name} (${dfC} works). Closed discovery, method ${r.frozen.name}: ${v.closed.candidates} candidate bridges B (mechanism-like MeSH terms in >= 2 works with A and >= 2 with C).`);
  console.log(`(This is the case's full snapshot, every work of A and C up to the cutoff; the agents on the site read a random sample of at most 1,000 works per literature, so their counts are smaller.)`);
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
  console.log(`Show the Cypher: npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz query ${c.id} closed-discovery a=${c.a.id} c=${c.c.id} year=${year}`);
  conn.close();
  db.close();
}

function usage(code: number): never {
  const cases = BUILT.map((c) => c.id).join(", ");
  const queries = readdirSync(QUERIES_DIR).filter((f) => f.endsWith(".cypher")).map((f) => f.replace(".cypher", "")).join(", ");
  err(`usage: unlinked <command>
  swanson [case ...]                  replay Swanson's discoveries (closed bridges, Wilson intervals, ranks)
  query <case> <query> key=value ...  run a named query and print its Cypher
  search <case> "text" [year=Y]       hybrid search over works (vector + full-text, as of the year)
  store [case ...]                    build the Relate stores data/<case>.rl from the snapshots
  mcp [case]                          build the store and print the read-only Relate MCP commands
  brief <case> [year] [--model sonnet] brief of the top bridges, each sentence replayed on the graph
                                      (Claude Haiku 5.5 with ANTHROPIC_API_KEY, else a template brief)
cases: ${cases}
queries: ${queries}`);
  process.exit(code);
}

// a user error (unknown case, bad argument) prints one line, not a stack trace; DEBUG=1 keeps the trace
if (!process.env.DEBUG) process.on("uncaughtException", (e) => { err(`unlinked: ${e.message}`); process.exit(1); });
const [cmd, ...args] = process.argv.slice(2);
if (cmd === "swanson") {
  for (const c of args.length ? args.map(getCase) : BUILT) swanson(c);
} else if (cmd === "store") {
  for (const id of args.length ? args : BUILT.map((c) => c.id)) {
    const t = Date.now();
    const path = storeFromSnapshot(getCase(id).id);
    console.log(`${rel(path)} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  }
} else if (cmd === "query") {
  const [caseId, name, ...kv] = args;
  if (!caseId || !name) usage(2);
  if (!existsSync(`${QUERIES_DIR}${name}.cypher`)) { err(`unknown query "${name}"`); usage(2); }
  const params = parseParams(kv);
  const { db, conn, path } = open(getCase(caseId).id);
  let rows: Record<string, unknown>[];
  try { rows = runQuery(conn, name, params); } catch (e) {
    // a missing or misspelled parameter: say which ones the query takes instead of a stack trace
    err(`${e instanceof Error ? e.message : String(e)}\n${loadQuery(name).split("\n").filter((l) => l.startsWith("//")).join("\n")}`);
    process.exit(2);
  }
  for (const r of rows) console.log(JSON.stringify(r));
  err(`\n${rows.length} rows from ${path}. The Cypher (queries/${name}.cypher), params ${JSON.stringify(params)}:\n`);
  err(loadQuery(name).trimEnd());
  conn.close();
  db.close();
} else if (cmd === "search") {
  const [caseId, text, ...kv] = args;
  if (!caseId || !text) usage(2);
  const c = getCase(caseId);
  let vector: number[] | null = null;
  const t0 = Date.now();
  const loaded = await loadEmbedder(() => err(`First use: downloading ${MODEL} (quantized, about 23 MB) into .cache/ ...`));
  if ("embed" in loaded) {
    vector = Array.from((await loaded.embed([text]))[0]);
    err(`embedded the question in ${Date.now() - t0} ms`);
  } else if (loaded.unavailable === "package") {
    err("Vector arm off, full-text only: @huggingface/transformers is a devDependency, which npx does not install.\nFor vector + full-text: git clone https://github.com/solanathouu/unlinked && cd unlinked && npm install");
  } else {
    err(`Vector arm off, full-text only: could not load ${MODEL} (offline?): ${loaded.error.split("\n")[0]}`);
  }
  const params = { vector, q: text.replace(/[^\p{L}\p{N}]+/gu, " ").trim(), terms: [c.a.id, c.c.id], year: c.cutoff_year, ...parseParams(kv) };
  let { db, conn, path } = open(c.id);
  let rows: any[] = [];
  let t1 = performance.now();
  try {
    rows = runQuery(conn, "hybrid-evidence", params);
  } catch (e: any) {
    if (!/IndexDoesNotExist/.test(e.message)) throw e;
    conn.close();
    db.close();
    err(`${path} predates the work indexes: rebuilding it from the snapshot`);
    storeFromSnapshot(c.id);
    ({ db, conn, path } = open(c.id));
    t1 = performance.now();
    rows = runQuery(conn, "hybrid-evidence", params);
  }
  const ms = performance.now() - t1;
  console.log(`hybrid search "${text}" in ${path}: works up to ${params.year} mentioning ${c.a.name} or ${c.c.name}, ${vector ? "vector + full-text" : "full-text only"}, reciprocal rank fusion (${ms.toFixed(0)} ms):`);
  for (const [i, r] of rows.entries()) {
    const ranks = `vector #${String(r.vector_rank ?? "-").padEnd(3)} text #${String(r.text_rank ?? "-").padEnd(3)}`;
    console.log(`  ${String(i + 1).padStart(2)}. ${r.year} ${String(r.title).slice(0, 70).padEnd(70)} ${ranks} ${r.id}`);
  }
  err(`\nThe Cypher (queries/hybrid-evidence.cypher), params ${JSON.stringify({ ...params, vector: vector ? `[${vector.length} floats]` : null })}:\n`);
  err(loadQuery("hybrid-evidence").trimEnd());
  conn.close();
  db.close();
} else if (cmd === "mcp") {
  const c = getCase(args[0] ?? "raynaud-fish-oil");
  let path = compactPath(c.id);
  // Under npx the package lives in npm's cache, which npm may clear: copy the store next to the user instead.
  if (ROOT.includes("/node_modules/")) {
    const here = resolve(process.cwd(), `unlinked-${c.id}.rl`);
    if (!existsSync(here) || statSync(here).mtimeMs < statSync(path).mtimeMs) copyFileSync(path, here);
    err(`copied the store out of the npx cache to ${here}`);
    path = here;
  }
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
} else if (cmd === "brief") {
  let parsed;
  try { parsed = parseBriefArgs(args); } catch { usage(2); }
  const c = getCase(parsed.caseId);
  const { db, conn } = open(c.id);
  await briefCommand(conn, c, parsed.year, parsed.model);
  conn.close();
  db.close();
} else {
  usage(cmd && cmd !== "--help" && cmd !== "-h" && cmd !== "help" ? 2 : 0);
}
