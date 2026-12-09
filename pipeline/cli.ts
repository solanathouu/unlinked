// Unlinked CLI.
//   node pipeline/cli.ts swanson [case-id ...]           replay Swanson's discoveries from the stores
//   node pipeline/cli.ts query <case-id> <query> k=v ...  run a named query from queries/
//   node pipeline/cli.ts store <case-id>                  (re)build data/<case>.rl from the snapshot
//   node pipeline/cli.ts live "<topic A>" "<topic C>" <year> [--keywords] [--no-key] [--cap N]  live closed discovery
//   node pipeline/cli.ts summary                          gate G1 (v2) over held-out cases
//   node pipeline/cli.ts brief <case-id> [year] [--model haiku|sonnet]  verified brief (LLM with ANTHROPIC_API_KEY, else template)
// Uses the full store data/raw/<case>-full.rl when it exists (after `npm run build:data`),
// otherwise the compact store data/<case>.rl, built on first use from the committed snapshot
// data/snapshots/<case>/ (no API key, no network; same answers to the named queries).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CASES, DROPPED_CASES, getCase } from "./cases.ts";
import { openStore, storeFromSnapshot } from "./store.ts";
import { QUERIES_DIR, runQuery } from "./discovery.ts";
import { graphFromStore, printReplay, replayCase } from "./replay.ts";
import { briefCommand, parseBriefArgs } from "./brief.ts";
import { liveCommand } from "./live-cli.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
// Cases whose snapshot is committed; a case defined but not built yet is skipped by default.
const BUILT = CASES.filter((c) => existsSync(`${ROOT}data/snapshots/${c.id}/nodes.jsonl`));

function parseValue(v: string): unknown {
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d*\.\d+$/.test(v)) return Number(v);
  if (v === "true" || v === "false") return v === "true";
  return v;
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "swanson") {
  const cases = args.length ? args.map(getCase) : BUILT;
  for (const c of cases) {
    const { db, conn, kind, path } = openStore(c.id);
    console.log(`\nstore: ${path} (${kind})`);
    if (kind === "compact") {
      console.log("  compact store: closed and open top lists are exact; open ranks of terms outside the top 50 (except C) are lower bounds. Full numbers: data/snapshots/<case>/replay.json");
    }
    const r = replayCase(c, conn, graphFromStore(conn));
    printReplay(r);
    conn.close();
    db.close();
  }
} else if (cmd === "live") {
  await liveCommand(args);
} else if (cmd === "store") {
  for (const id of args.length ? args : BUILT.map((c) => c.id)) console.log(storeFromSnapshot(getCase(id).id).replace(ROOT, ""));
} else if (cmd === "summary") {
  // Gate G1 (v2) on held-out cases (protocol: docs/specs/2026-12-08-swanson-protocol.md).
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const rows: any[] = [];
  for (const c of CASES) {
    const p = `${ROOT}data/snapshots/${c.id}/replay.json`;
    if (!existsSync(p)) { rows.push({ case: c.id, role: c.role, status: "not built" }); continue; }
    const r = JSON.parse(readFileSync(p, "utf8"))["replay-v2"];
    if (!r) { rows.push({ case: c.id, role: c.role, status: "no v2 result" }); continue; }
    const v = r.variants[r.frozen.name];
    const target = v.open.targets[0];
    rows.push({
      case: c.id, role: c.role, bridges: r.swanson_bridge_concepts, frozen: r.frozen.name,
      recall_at_10: v.closed.recall_at_10, recall_at_20: v.closed.recall_at_20, mrr: v.closed.mrr,
      count_recall_at_10: v.closed.baselines.count.recall_at_10, plain_recall_at_10: v.closed.baselines.plain.recall_at_10,
      random_recall_at_10: v.closed.random_recall_at_10 ?? null,
      other_variant: Object.fromEntries(Object.entries(r.variants).filter(([k]) => k !== r.frozen.name).map(([k, x]: [string, any]) => [k, { recall_at_10: x.closed.recall_at_10, recall_at_20: x.closed.recall_at_20, mrr: x.closed.mrr, count_recall_at_10: x.closed.baselines.count.recall_at_10, plain_recall_at_10: x.closed.baselines.plain.recall_at_10, random_recall_at_10: x.closed.random_recall_at_10, top5: x.closed.top10.slice(0, 5).map((t: any) => t.name) }])),
      open_c: target.excluded_by_semantic_restriction ? "excluded by the semantic restriction" : target.linked_to_a_before_cutoff ? `already linked (${target.works_with_a_by_cutoff} works)` : target.rank === null ? `not a candidate (${target.open_corpus_works_by_cutoff} works)` : `rank ${target.rank} of ${v.open.candidates}`,
    });
  }
  const held = rows.filter((r) => r.role === "held-out" && r.recall_at_10 !== undefined);
  const m = median(held.map((r) => r.recall_at_10));
  const b = median(held.map((r) => r.count_recall_at_10));
  const gate = {
    criterion: "median recall@10 of the frozen method on held-out cases > median recall@10 of the count baseline, and >= 0.25",
    held_out_cases: held.length, median_recall_at_10: m, median_count_recall_at_10: b,
    median_plain_recall_at_10: median(held.map((r) => r.plain_recall_at_10)), median_random_recall_at_10: median(held.map((r) => r.random_recall_at_10 ?? 0)),
    passed: m !== null && b !== null && m > b && m >= 0.25,
  };
  for (const r of rows) console.log(JSON.stringify(r));
  console.log(JSON.stringify(gate));
  // Earlier gate results (fewer held-out cases) are kept as history, never overwritten.
  const summaryPath = `${ROOT}data/swanson-v2-summary.json`;
  const prev = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, "utf8")) : null;
  const history: any[] = prev?.history ?? [];
  if (prev?.gate_g1_v2 && prev.gate_g1_v2.held_out_cases !== gate.held_out_cases) {
    history.push({ ...prev.gate_g1_v2, cases: prev.cases.filter((r: any) => r.role === "held-out" && r.recall_at_10 !== undefined).map((r: any) => r.case) });
  }
  writeFileSync(`${ROOT}data/swanson-v2-summary.json`, JSON.stringify({ protocol: "docs/specs/2026-12-08-swanson-protocol.md", command: "node pipeline/cli.ts summary", dropped_cases: DROPPED_CASES, cases: rows, gate_g1_v2: gate, history }, null, 2) + "\n");
} else if (cmd === "query") {
  const [caseId, name, ...kv] = args;
  if (!caseId || !name) {
    const names = readdirSync(QUERIES_DIR).filter((f) => f.endsWith(".cypher")).map((f) => f.replace(".cypher", ""));
    console.error(`usage: node pipeline/cli.ts query <case-id> <query> key=value ...\nqueries: ${names.join(", ")}\ncases: ${CASES.map((c) => c.id).join(", ")}`);
    process.exit(2);
  }
  const params: Record<string, unknown> = {};
  for (const p of kv) {
    const i = p.indexOf("=");
    if (i < 0) throw new Error(`bad parameter ${p}, expected key=value`);
    params[p.slice(0, i)] = parseValue(p.slice(i + 1));
  }
  const { db, conn, path } = openStore(caseId);
  const rows = runQuery(conn, name, params);
  console.error(`${name} on ${path}: ${rows.length} rows`);
  for (const r of rows) console.log(JSON.stringify(r));
  conn.close();
  db.close();
} else if (cmd === "brief") {
  const { caseId, year, model } = parseBriefArgs(args);
  const { db, conn } = openStore(getCase(caseId).id);
  await briefCommand(conn, getCase(caseId), year, model);
  conn.close();
  db.close();
} else {
  console.error("usage: node pipeline/cli.ts swanson [case-id ...] | query <case-id> <query> key=value ... | store [case-id ...] | summary | brief <case-id> [year] [--model haiku|sonnet]");
  process.exit(2);
}
