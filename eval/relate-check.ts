// Load the benchmark co-occurrence graph into a Relate store (data contract model) and check that
// eval/queries/features.cypher returns the same cn, aa, pa as the TypeScript features.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { F, pairFeatures } from "../core/features.ts";
import type { Corpus, Slice } from "./corpus.ts";

const require = createRequire(import.meta.url);
const { Database } = require("@relate/relate");

export interface RelateCheck {
  store: string;
  relate_version: string;
  terms: number;
  co_occurs: number;
  year: number;
  pairs_checked: number;
  mismatches: number;
  max_abs_err_aa: number;
  load_seconds: number;
  query_seconds: number;
  examples: Array<{ a: string; c: string; ts: { cn: number; aa: number; pa: number }; relate: { cn: number; aa: number; pa: number } }>;
}

export function relateCheck(c: Corpus, sl: Slice, pairs: Array<[number, number]>, storePath: string, log: (s: string) => void): RelateCheck {
  const t0 = Date.now();
  rmSync(storePath, { recursive: true, force: true });
  mkdirSync(dirname(storePath), { recursive: true });
  const db = Database.open(storePath);
  const conn = db.connect();
  conn.query("CREATE CONSTRAINT term_id IF NOT EXISTS FOR (t:Term) REQUIRE t.id IS UNIQUE");
  const terms = Array.from(sl.eligibleList, (t) => ({ id: c.termIds[t], name: c.termNames[t], kind: "mesh", df: sl.g.df[t] }));
  const batch = (cypher: string, rows: unknown[], size: number) => {
    for (let i = 0; i < rows.length; i += size) {
      conn.begin();
      conn.query(cypher, { rows: rows.slice(i, i + size) });
      conn.commit();
    }
  };
  batch("UNWIND $rows AS r CREATE (:Term {id: r.id, name: r.name, kind: r.kind, df: r.df})", terms, 5000);
  const rels: Array<{ f: string; t: string; n: number; fy: number; ys: number[] }> = [];
  for (let p = 0; p < c.pairKey.length; p++) {
    const key = c.pairKey[p];
    const u = Math.floor(key / c.V);
    const v = key - u * c.V;
    if (!sl.eligible[u] || !sl.eligible[v]) continue;
    const ys = Array.from(c.pairYears.subarray(c.pairOff[p], c.pairOff[p + 1]));
    const [a, b] = c.termIds[u] < c.termIds[v] ? [c.termIds[u], c.termIds[v]] : [c.termIds[v], c.termIds[u]];
    rels.push({ f: a, t: b, n: ys.length, fy: ys[0], ys });
  }
  batch(
    "UNWIND $rows AS r MATCH (s:Term {id: r.f}), (t:Term {id: r.t}) CREATE (s)-[:CO_OCCURS {n: r.n, first_year: r.fy, years: r.ys}]->(t)",
    rels,
    5000,
  );
  db.checkpoint();
  const t1 = Date.now();
  log(`relate store: ${terms.length} terms, ${rels.length} CO_OCCURS, loaded in ${((t1 - t0) / 1000).toFixed(1)} s`);
  const cypher = readFileSync(new URL("./queries/features.cypher", import.meta.url), "utf8");
  const year = sl.T - 1;
  let mismatches = 0;
  let maxErr = 0;
  const examples: RelateCheck["examples"] = [];
  const f = new Float64Array(16);
  for (const [u, v] of pairs) {
    pairFeatures(sl.g, u, v, f);
    const ts = { cn: f[F.cn], aa: f[F.aa], pa: f[F.pa] };
    const row = conn.query(cypher, { a: c.termIds[u], c: c.termIds[v], year }).rows[0] as Record<string, number | bigint>;
    const rl = { cn: Number(row.cn), aa: Number(row.aa), pa: Number(row.pa) };
    const err = Math.abs(rl.aa - ts.aa);
    maxErr = Math.max(maxErr, err);
    const ok = rl.cn === ts.cn && rl.pa === ts.pa && err <= 1e-9 * Math.max(1, ts.aa);
    if (!ok) mismatches++;
    if (examples.length < 3 || (!ok && examples.length < 10)) examples.push({ a: c.termIds[u], c: c.termIds[v], ts, relate: rl });
  }
  const t2 = Date.now();
  db.close?.();
  return {
    store: storePath,
    relate_version: require("@relate/relate/package.json").version,
    terms: terms.length,
    co_occurs: rels.length,
    year,
    pairs_checked: pairs.length,
    mismatches,
    max_abs_err_aa: maxErr,
    load_seconds: (t1 - t0) / 1000,
    query_seconds: (t2 - t1) / 1000,
    examples,
  };
}
