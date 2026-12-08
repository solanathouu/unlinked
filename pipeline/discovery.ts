// Closed and open discovery as of a year. Two implementations of the same ranking:
//   - TypeScript over GraphData (fast, gives the full list, used to build rankings.json),
//   - the named Cypher queries in queries/ run inside Relate (what the browser, CLI and MCP run).
// `compareRankings` checks that both agree. The score is a transparent heuristic
// ("weakest link x IDF"); a calibrated model can replace `closedDiscovery` / `openDiscovery`
// as long as it keeps the same output shape.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const QUERIES_DIR = fileURLToPath(new URL("../queries/", import.meta.url));

export function loadQuery(name: string): string {
  return readFileSync(`${QUERIES_DIR}${name}.cypher`, "utf8");
}

export function runQuery(conn: any, name: string, params: Record<string, unknown>): any[] {
  return conn.query(loadQuery(name), params).rows;
}

export * from "./rank.ts";
