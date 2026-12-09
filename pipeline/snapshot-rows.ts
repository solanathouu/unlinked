// Snapshot rows (docs/specs/2026-12-08-data-contract.md) from a term graph: edge selection,
// evidence works (capped per edge), evidence sentences, and the size guard. Browser-safe:
// shared by snapshot.ts (precomputed cases) and core/live-snapshot.ts (live mode).
import type { CorpusWork } from "./extract.ts";
import type { EdgeRec, GraphData, TermRec } from "./graph-data.ts";
import { FROZEN } from "./rank.ts";
import { RANKING } from "./cases.ts";
import { round } from "./stats.ts";
import type { Seed } from "./terms.ts";
import type { Matcher } from "./sentences.ts";
import { bestSentence, encodeSpans, termMatcher } from "./sentences.ts";

export const edgeKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/**
 * Edges a closed ranking needs, losslessly: every useful edge of A (a possible B, with >= 2
 * works, or a mech term under the semantic restriction) and every C-B edge with B such a
 * neighbor of A. The closed-discovery query then answers on the snapshot as on the full graph.
 */
export function closedEdges(g: GraphData, A: string, C: string): Map<string, EdgeRec> {
  const adjA = g.adj.get(A) ?? new Map<string, EdgeRec>();
  const edges = new Map<string, EdgeRec>();
  const useful = (x: string) => adjA.get(x)!.n >= 2 || !FROZEN.semantic || g.terms.get(x)!.mech;
  for (const b of adjA.keys()) {
    if (!useful(b)) continue;
    edges.set(edgeKey(A, b), adjA.get(b)!);
    const e = g.adj.get(C)?.get(b);
    if (e) edges.set(edgeKey(C, b), e);
  }
  return edges;
}

/** Every B-C' edge of a ranked open candidate C' (its open score is then exact on the snapshot). */
export function addOpenCandidateEdges(g: GraphData, A: string, edges: Map<string, EdgeRec>, candidate: string) {
  const adjA = g.adj.get(A) ?? new Map<string, EdgeRec>();
  for (const [b, eAB] of adjA) {
    if (eAB.n < 2) continue;
    const e = g.adj.get(b)?.get(candidate);
    if (e) edges.set(edgeKey(b, candidate), e);
  }
}

export type SnapshotRows = {
  nodes: Record<string, unknown>[];
  rels: Record<string, unknown>[];
  terms: TermRec[];
  works: (CorpusWork & { sentence?: string; sentence_terms?: string[] })[];
  mentions: { from: string; to: string }[];
  edges: EdgeRec[];
  /** Works whose sentence was kept (for writing the same sentences to a full store). */
  sentences: { id: string; sentence: string; sentence_terms: string[] }[];
  stats: { works: number; with_abstract: number; with_sentence: number; both_terms: number; dropped_for_size: number };
};

/**
 * Rows for a snapshot: the selected edges and their terms, plus the earliest and most recent
 * works (RANKING.evidencePerEdge) behind each evidence edge with their MENTIONS of the edge
 * endpoints, and one evidence sentence per work when it has an abstract. Sentences are dropped
 * before works, lowest-priority edges first (the order of `evidenceEdges`), to keep the rows
 * under `sizeLimit` bytes (`extraBytes` = size of the other snapshot files).
 */
export function snapshotRows(args: {
  g: GraphData; works: CorpusWork[]; edges: Map<string, EdgeRec>; evidenceEdges: Set<string>;
  A: string; C: string; seeds: Seed[]; sizeLimit?: number; extraBytes?: number;
}): SnapshotRows {
  const { g, edges, evidenceEdges, A, C, seeds } = args;
  const behind = new Map<string, CorpusWork[]>();
  for (const k of evidenceEdges) behind.set(k, []);
  for (const w of args.works) {
    const ts = w.terms;
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) behind.get(`${ts[i]}|${ts[j]}`)?.push(w);
  }
  const works = new Map<string, CorpusWork>();
  const evidenceMentions = new Set<string>();
  const workEdges = new Map<string, [string, string][]>();
  const workPriority = new Map<string, number>();
  const half = RANKING.evidencePerEdge / 2;
  let edgeIndex = 0;
  for (const [k, list] of behind) {
    edgeIndex++;
    list.sort((x, y) => x.year - y.year || x.id.localeCompare(y.id));
    const pick = list.length <= RANKING.evidencePerEdge ? list : [...list.slice(0, half), ...list.slice(-half)];
    const [x, y] = k.split("|");
    for (const w of pick) {
      works.set(w.id, w);
      if (!workEdges.has(w.id)) { workEdges.set(w.id, []); workPriority.set(w.id, edgeIndex); }
      workEdges.get(w.id)!.push([x, y]);
      // Only the MENTIONS that support the shown edge (keeps the snapshot small).
      evidenceMentions.add(`${w.id}|${x}`);
      evidenceMentions.add(`${w.id}|${y}`);
    }
  }

  const termIds = new Set<string>([A, C]);
  for (const e of edges.values()) { termIds.add(e.from); termIds.add(e.to); }
  const terms = [...termIds].filter((t) => g.terms.has(t)).sort().map((t) => g.terms.get(t)!);
  const workList = [...works.values()].sort((x, y) => x.id.localeCompare(y.id));
  const mentions: { from: string; to: string }[] = [];
  for (const m of [...evidenceMentions].sort()) {
    const [from, to] = m.split("|");
    if (termIds.has(to)) mentions.push({ from, to });
  }
  const edgeList = [...edges.values()].sort((x, y) => (x.from + x.to).localeCompare(y.from + y.to));

  // Evidence sentences (abstract sentence naming both terms of a shown edge, else one term).
  const matchers = new Map<string, Matcher>();
  const matcher = (id: string) => {
    if (!matchers.has(id)) matchers.set(id, termMatcher({ id, name: g.terms.get(id)?.name ?? id }, seeds));
    return matchers.get(id)!;
  };
  const sentences = new Map<string, { sentence: string; sentence_terms: string[]; both: boolean }>();
  for (const w of workList) {
    const es = workEdges.get(w.id) ?? [];
    const local = new Map<string, Matcher>();
    for (const id of es.flat()) local.set(id, matcher(id));
    const best = bestSentence(w.abstract, es, local);
    if (!best) continue;
    const found = new Set(best.spans.map((sp) => sp.id));
    sentences.set(w.id, { sentence: best.sentence, sentence_terms: encodeSpans(best.spans), both: es.some(([x, y]) => found.has(x) && found.has(y)) });
  }

  const termRow = (t: TermRec) => ({ label: "Term", id: t.id, name: t.name, kind: t.kind, df: t.df, first_year: t.first_year, years: t.years, open_years: t.open_years, bg_df: t.bg_df, idf: round(t.idf, 12), hub: t.hub, mech: t.mech, generic: t.generic });
  const workRow = (w: CorpusWork, withSentence: boolean) => {
    const sn = withSentence ? sentences.get(w.id) : undefined;
    return { label: "Work", id: w.id, title: w.title, year: w.year, doi: w.doi, lits: w.lits, open: w.lits.some((l) => l !== "c"), sentence: sn?.sentence ?? null, sentence_terms: sn?.sentence_terms ?? null };
  };
  const rels = [
    ...mentions.map((m) => ({ type: "MENTIONS", from: m.from, to: m.to })),
    ...edgeList.map((e) => ({ type: "CO_OCCURS", from: e.from, to: e.to, n: e.n, first_year: e.first_year, years: e.years, open_years: e.open_years })),
  ];
  const keepSentence = new Set<string>();
  const baseBytes = (rows: unknown[]) => rows.reduce((s: number, r) => s + JSON.stringify(r).length + 1, 0);
  let bytes = baseBytes(terms.map(termRow)) + baseBytes(workList.map((w) => workRow(w, false))) + baseBytes(rels) + (args.extraBytes ?? 0);
  const limit = args.sizeLimit ?? 7.9e6;
  let droppedForSize = 0;
  for (const w of [...workList].sort((x, y) => workPriority.get(x.id)! - workPriority.get(y.id)! || x.id.localeCompare(y.id))) {
    const sn = sentences.get(w.id);
    if (!sn) continue;
    const extra = JSON.stringify(sn.sentence).length + JSON.stringify(sn.sentence_terms).length - 8;
    if (bytes + extra > limit) { droppedForSize++; continue; }
    bytes += extra;
    keepSentence.add(w.id);
  }
  const nodes = [...terms.map(termRow), ...workList.map((w) => workRow(w, keepSentence.has(w.id)))];
  const kept = [...keepSentence].map((id) => ({ id, sentence: sentences.get(id)!.sentence, sentence_terms: sentences.get(id)!.sentence_terms }));
  return {
    nodes, rels, terms, mentions, edges: edgeList,
    works: workList.map((w) => ({ ...w, ...(keepSentence.has(w.id) ? { sentence: sentences.get(w.id)!.sentence, sentence_terms: sentences.get(w.id)!.sentence_terms } : {}) })),
    sentences: kept,
    stats: {
      works: workList.length, with_abstract: workList.filter((w) => w.abstract).length, with_sentence: keepSentence.size,
      both_terms: kept.filter((k) => sentences.get(k.id)!.both).length, dropped_for_size: droppedForSize,
    },
  };
}
