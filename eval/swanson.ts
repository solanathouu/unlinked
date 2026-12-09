// Swanson closed-discovery results (owned by the pipeline lane) plus a computed random baseline.
import { existsSync, readFileSync } from "node:fs";

export const SWANSON_SUMMARY = "data/swanson-v2-summary.json";

/** Summary plus, per built case, the number of closed-discovery candidates of its frozen variant. */
export function loadSwanson(): { summary: unknown; candidates: Record<string, number> } | undefined {
  if (!existsSync(SWANSON_SUMMARY)) return undefined;
  const summary = JSON.parse(readFileSync(SWANSON_SUMMARY, "utf8"));
  const candidates: Record<string, number> = {};
  for (const c of summary.cases) {
    const p = `data/snapshots/${c.case}/replay.json`;
    if (c.recall_at_10 === undefined || !existsSync(p)) continue;
    const r = JSON.parse(readFileSync(p, "utf8"))["replay-v2"];
    candidates[c.case] = r.variants[r.frozen.name].closed.candidates;
  }
  return { summary, candidates };
}
