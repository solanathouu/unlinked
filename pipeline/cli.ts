// Unlinked CLI.
//   node pipeline/cli.ts swanson [case-id ...]           replay Swanson's discoveries from the stores
//   node pipeline/cli.ts query <case-id> <query> k=v ...  run a named query from queries/
// Uses the full store data/raw/<case>-full.rl when it exists (after `npm run build:data`),
// otherwise the committed compact store data/<case>.rl (no API key, no network).
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CASES, getCase } from "./cases.ts";
import { Database } from "./graph.ts";
import { QUERIES_DIR, runQuery } from "./discovery.ts";
import { graphFromStore, printReplay, replayCase } from "./replay.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

function openStore(caseId: string): { conn: any; db: any; kind: "full" | "compact"; path: string } {
  const full = `${ROOT}data/raw/${caseId}-full.rl`;
  const compact = `${ROOT}data/${caseId}.rl`;
  const path = existsSync(full) ? full : compact;
  if (!existsSync(path)) throw new Error(`no store for ${caseId}: run npm run build:data`);
  const db = Database.open(path, { readOnly: true });
  return { db, conn: db.connect(), kind: path === full ? "full" : "compact", path: path.replace(ROOT, "") };
}

function parseValue(v: string): unknown {
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d*\.\d+$/.test(v)) return Number(v);
  if (v === "true" || v === "false") return v === "true";
  return v;
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "swanson") {
  const cases = args.length ? args.map(getCase) : CASES;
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
} else {
  console.error("usage: node pipeline/cli.ts swanson [case-id ...] | query <case-id> <query> key=value ...");
  process.exit(2);
}
