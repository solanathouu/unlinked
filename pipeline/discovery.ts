// Closed and open discovery as of a year. Two implementations of the same ranking:
//   - TypeScript over GraphData (fast, gives the full list, used to build rankings.json),
//   - the named Cypher queries in queries/ run inside Relate (what the browser, CLI and MCP run).
// `compareRankings` checks that both agree. The score is a transparent heuristic
// ("weakest link x IDF"); a calibrated model can replace `closedDiscovery` / `openDiscovery`
// as long as it keeps the same output shape.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { GraphData, EdgeRec } from "./graph.ts";
import { countUpTo } from "./stats.ts";

export const QUERIES_DIR = fileURLToPath(new URL("../queries/", import.meta.url));

export function loadQuery(name: string): string {
  return readFileSync(`${QUERIES_DIR}${name}.cypher`, "utf8");
}

export function runQuery(conn: any, name: string, params: Record<string, unknown>): any[] {
  return conn.query(loadQuery(name), params).rows;
}

/** Same rounding as Cypher `round(x, 12)` for the values we produce (positive, < 1e3). */
export function round12(x: number): number {
  return Math.round(x * 1e12) / 1e12;
}

// Thresholds are written as literals in the .cypher files (the browser passes only $a, $c,
// $year); keep these in sync with queries/*.cypher.
export const CLOSED_MIN_SUPPORT = 2;
export const CLOSED_LIMIT = 30;
export const OPEN_MIN_AB = 2;
export const OPEN_MIN_BC = 2;
export const OPEN_MIN_DF_C = 3;
export const OPEN_LIMIT = 50;

export type ClosedRow = { b: string; name: string; score: number; n_ab: number; n_bc: number; p_ab: number; p_bc: number };

/**
 * The method frozen on the development case (protocol v2, "Freezing the method"); the named
 * queries implement exactly this variant. `semantic` = variant c (B and C must be `mech`).
 */
export const FROZEN = { semantic: true };

export type Scoring = "wl-idf" | "count" | "plain";
export type ClosedOpts = { minSupport?: number; scoring?: Scoring; semantic?: boolean };

/** Defaults = the frozen method; other options are variants and baselines for replay.json. */
export function closedDiscovery(g: GraphData, a: string, c: string, year: number, opts: ClosedOpts = {}): ClosedRow[] {
  const minSupport = opts.minSupport ?? CLOSED_MIN_SUPPORT;
  const scoring = opts.scoring ?? "wl-idf";
  const semantic = opts.semantic ?? FROZEN.semantic;
  const ta = g.terms.get(a), tc = g.terms.get(c);
  if (!ta || !tc) return [];
  const dfA = countUpTo(ta.years, year), dfC = countUpTo(tc.years, year);
  const nbA = g.adj.get(a) ?? new Map<string, EdgeRec>();
  const nbC = g.adj.get(c) ?? new Map<string, EdgeRec>();
  const rows: ClosedRow[] = [];
  for (const [b, e1] of nbA) {
    const e2 = nbC.get(b);
    if (!e2 || b === c) continue;
    const tb = g.terms.get(b)!;
    if (e1.first_year > year || e2.first_year > year || tb.hub || (semantic && !tb.mech)) continue;
    const nAB = countUpTo(e1.years, year), nBC = countUpTo(e2.years, year);
    if (nAB < minSupport || nBC < minSupport) continue;
    const pAB = nAB / dfA, pBC = nBC / dfC;
    const wl = pAB < pBC ? pAB : pBC;
    const score = scoring === "count" ? nAB + nBC : scoring === "plain" ? round12(wl) : round12(wl * tb.idf);
    rows.push({ b, name: tb.name, score, n_ab: nAB, n_bc: nBC, p_ab: pAB, p_bc: pBC });
  }
  rows.sort((x, y) => y.score - x.score || (x.b < y.b ? -1 : 1));
  return rows;
}

export type OpenPath = { b: string; name: string; n_ab: number; n_bc: number; df_a: number; df_b: number; link: number };
export type OpenRow = { c: string; name: string; score: number; n_paths: number; paths: OpenPath[] };

/** Full open-discovery list (no limit). Paths sorted by weakest link, strongest first. */
export function openDiscovery(g: GraphData, a: string, year: number, opts: { semantic?: boolean } = {}): OpenRow[] {
  const semantic = opts.semantic ?? FROZEN.semantic;
  const ta = g.terms.get(a);
  if (!ta) return [];
  const nbA = g.adj.get(a) ?? new Map<string, EdgeRec>();
  const linked = new Set<string>();
  for (const [x, e] of nbA) if (e.first_year <= year) linked.add(x);
  const dfA = countUpTo(ta.open_years, year);
  const acc = new Map<string, OpenPath[]>();
  for (const [b, e1] of nbA) {
    const tb = g.terms.get(b)!;
    if (e1.first_year > year || tb.hub) continue;
    const nAB = countUpTo(e1.open_years, year);
    if (nAB < OPEN_MIN_AB) continue;
    const dfB = countUpTo(tb.open_years, year);
    for (const [c, e2] of g.adj.get(b)!) {
      if (c === a || e2.first_year > year || linked.has(c)) continue;
      const tc = g.terms.get(c)!;
      if (tc.hub || (semantic && !tc.mech) || countUpTo(tc.open_years, year) < OPEN_MIN_DF_C) continue;
      const nBC = countUpTo(e2.open_years, year);
      if (nBC < OPEN_MIN_BC) continue;
      const pAB = nAB / dfA, pBC = nBC / dfB;
      const path: OpenPath = { b, name: tb.name, n_ab: nAB, n_bc: nBC, df_a: dfA, df_b: dfB, link: pAB < pBC ? pAB : pBC };
      const list = acc.get(c);
      if (list) list.push(path); else acc.set(c, [path]);
    }
  }
  const rows: OpenRow[] = [];
  for (const [c, paths] of acc) {
    paths.sort((x, y) => y.link - x.link || (x.b < y.b ? -1 : 1));
    let s = 0;
    for (const p of paths) s += p.link;
    const tc = g.terms.get(c)!;
    rows.push({ c, name: tc.name, score: round12(s * tc.idf), n_paths: paths.length, paths });
  }
  rows.sort((x, y) => y.score - x.score || (x.c < y.c ? -1 : 1));
  return rows;
}

/** 1-based rank of `id` in a ranked list, or null if absent. */
export function rankOf<T>(rows: T[], key: keyof T, id: string): number | null {
  const i = rows.findIndex((r) => r[key] === id);
  return i < 0 ? null : i + 1;
}

/** Compare a TS ranking with the Cypher one on ids, order and scores. */
export function compareRankings(ts: { id: string; score: number }[], cy: { id: string; score: number }[], eps = 1e-9) {
  const n = Math.min(ts.length, cy.length);
  const mismatches: string[] = [];
  if (ts.length !== cy.length) mismatches.push(`length ts=${ts.length} cypher=${cy.length}`);
  for (let i = 0; i < n; i++) {
    if (ts[i].id !== cy[i].id || Math.abs(ts[i].score - cy[i].score) > eps) {
      mismatches.push(`#${i + 1}: ts ${ts[i].id} ${ts[i].score} vs cypher ${cy[i].id} ${cy[i].score}`);
    }
  }
  return { equal: mismatches.length === 0, compared: n, mismatches };
}
