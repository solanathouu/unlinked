// Calibrated probabilities for rankings.json from the eval lane's era model
// (eval/results/model-1985.json, core/score-pairs.ts). The model was trained on a different
// corpus (vascular literature 1966..1985) on MeSH-only graphs, so it scores MeSH terms only and
// sees MeSH terms only; title-term candidates get p = null with reason "title term, not scored".
// "As of 31 Dec Y" = works with year < Y + 1 (scorePairsAsOf's cutoff is exclusive).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scorePairsAsOf } from "../core/score-pairs.ts";
import type { ModelBundle } from "../core/confidence.ts";
import type { CorpusWork } from "./corpus.ts";
import { isOpen } from "./corpus.ts";

export const MODEL_PATH = fileURLToPath(new URL("../eval/results/model-1985.json", import.meta.url));

export function loadModel(): ModelBundle {
  return JSON.parse(readFileSync(MODEL_PATH, "utf8"));
}

export type ModelScore = { p: number | null; lo: number | null; hi: number | null; abstain: boolean; reason: string };

const meshOnly = (works: CorpusWork[]) =>
  works.map((w) => ({ year: w.year, terms: w.terms.filter((t) => t.startsWith("mesh:")) }));

const r6 = (x: number | null) => (x === null ? null : Math.round(x * 1e6) / 1e6);

function score(works: { year: number; terms: string[] }[], year: number, a: string, cs: string[], bundle: ModelBundle): Map<string, ModelScore> {
  const out = new Map<string, ModelScore>();
  const mesh = cs.filter((c) => c.startsWith("mesh:"));
  for (const c of cs) if (!c.startsWith("mesh:")) out.set(c, { p: null, lo: null, hi: null, abstain: true, reason: "title term, not scored" });
  if (!a.startsWith("mesh:")) {
    for (const c of mesh) out.set(c, { p: null, lo: null, hi: null, abstain: true, reason: "title term, not scored" });
    return out;
  }
  const rows = scorePairsAsOf(works, year + 1, mesh.map((c) => [a, c] as const), bundle, { priorShift: false });
  for (const r of rows) out.set(r.c, { p: r6(r.p), lo: r6(r.lo), hi: r6(r.hi), abstain: r.abstain, reason: r.reason });
  return out;
}

/** Open candidates as of `year`, scored on the open corpus (no C literature), MeSH terms only. */
export function scoreOpen(corpus: { works: CorpusWork[] }, a: string, year: number, cs: string[], bundle: ModelBundle) {
  return score(meshOnly(corpus.works.filter(isOpen)), year, a, cs, bundle);
}

/** The case's own (A, C) pair as of `year`, scored on every work of the case corpus. */
export function scorePair(corpus: { works: CorpusWork[] }, a: string, c: string, year: number, bundle: ModelBundle): ModelScore {
  return score(meshOnly(corpus.works), year, a, [c], bundle).get(c)!;
}
