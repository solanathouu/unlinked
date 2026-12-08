// Browser snapshot of a case (docs/specs/2026-12-08-data-contract.md): a reduced graph that
// still gives the same answers to the named queries for the ranked years, plus the evidence
// works of every edge shown in rankings.json, and rankings.json itself.
import { writeFileSync, statSync } from "node:fs";
import type { CaseDef } from "./cases.ts";
import { RANKING } from "./cases.ts";
import type { Corpus, CorpusWork } from "./corpus.ts";
import type { EdgeRec, GraphData, TermRec } from "./graph.ts";
import { writeStore } from "./graph.ts";
import { CLOSED_LIMIT, FROZEN, OPEN_LIMIT, closedDiscovery, compareRankings, openDiscovery, runQuery } from "./discovery.ts";
import { round, wilson } from "./stats.ts";
import { loadModel, scoreOpen, scorePair } from "./model-scores.ts";
import type { Matcher } from "./sentences.ts";
import { bestSentence, encodeSpans, termMatcher } from "./sentences.ts";

const key = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/**
 * Writes the snapshot files to `dir` and the same reduced graph as a Relate store at
 * `storePath` (the committed store used by the CLI and MCP when the full store is absent).
 */
export function writeSnapshot(c: CaseDef, corpus: Corpus, g: GraphData, fullConn: any, dir: string, storePath: string, log: (s: string) => void) {
  const years: number[] = [];
  for (let y = c.cutoff_year - RANKING.yearsBack; y <= c.cutoff_year; y++) years.push(y);
  const A = c.a.id, C = c.c.id;
  const adjA = g.adj.get(A) ?? new Map<string, EdgeRec>();
  const edges = new Map<string, EdgeRec>();
  const addEdge = (x: string, y: string) => {
    const e = g.adj.get(x)?.get(y);
    if (e) edges.set(key(x, y), e);
  };
  // 1. Every edge of A (B candidates, "already linked" check, the A-C reveal edge).
  // Lossless reduction: an A neighbor matters only if it can be a B (edge with >= 2 works) or a
  // C candidate / closed B under the semantic restriction (mech, or any term when it is off).
  const useful = (x: string) => adjA.get(x)!.n >= 2 || !FROZEN.semantic || g.terms.get(x)!.mech;
  const asB = (x: string) => adjA.get(x)!.n >= 2;
  for (const b of adjA.keys()) if (useful(b)) addEdge(A, b);
  // 2. Every C-B edge with B a neighbor of A (closed discovery is then exact on the snapshot).
  for (const b of adjA.keys()) if (useful(b)) addEdge(C, b);

  const evidenceEdges = new Set<string>();
  if (adjA.has(C)) evidenceEdges.add(key(A, C));
  const byYear: Record<string, unknown> = {};
  const bundle = loadModel();
  for (const year of years) {
    const closed = closedDiscovery(g, A, C, year).slice(0, CLOSED_LIMIT);
    const open = openDiscovery(g, A, year).slice(0, OPEN_LIMIT);
    for (const r of closed) { evidenceEdges.add(key(A, r.b)); evidenceEdges.add(key(r.b, C)); }
    for (const r of open) {
      // 3. Every B-C' edge of a ranked candidate C' (its score is then exact on the snapshot).
      for (const b of adjA.keys()) if (asB(b)) addEdge(b, r.c);
      for (const p of r.paths.slice(0, RANKING.pathsPerCandidate)) { evidenceEdges.add(key(A, p.b)); evidenceEdges.add(key(p.b, r.c)); }
    }
    const scores = scoreOpen(corpus, A, year, open.map((r) => r.c), bundle);
    byYear[String(year)] = {
      closed: closed.map((r, i) => ({ b: r.b, name: r.name, score: r.score, rank: i + 1, n_ab: r.n_ab, n_bc: r.n_bc })),
      open: open.map((r, i) => ({
        c: r.c, name: r.name, ...scores.get(r.c)!, rank: i + 1, score: r.score, n_paths: r.n_paths,
        paths: r.paths.slice(0, RANKING.pathsPerCandidate).map((p) => ({
          b: p.b, name: p.name, n_ab: p.n_ab, n_bc: p.n_bc,
          wilson_ab: wilson(p.n_ab, p.df_a).map((v) => round(v)), wilson_bc: wilson(p.n_bc, p.df_b).map((v) => round(v)),
          fragile: p.n_ab < 2 || p.n_bc < 2,
        })),
      })),
    };
  }

  // Evidence works: earliest and most recent works behind each shown edge (cap per edge).
  const behind = new Map<string, CorpusWork[]>();
  for (const k of evidenceEdges) behind.set(k, []);
  for (const w of corpus.works) {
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
    if (!matchers.has(id)) matchers.set(id, termMatcher({ id, name: g.terms.get(id)?.name ?? id }, [c.a, c.c]));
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

  const termRow = (t: TermRec) => ({ label: "Term", id: t.id, name: t.name, kind: t.kind, df: t.df, first_year: t.first_year, years: t.years, open_years: t.open_years, bg_df: t.bg_df, idf: round(t.idf, 12), hub: t.hub, mech: t.mech });
  const workRow = (w: CorpusWork, withSentence: boolean) => {
    const sn = withSentence ? sentences.get(w.id) : undefined;
    return { label: "Work", id: w.id, title: w.title, year: w.year, doi: w.doi, lits: w.lits, open: w.lits.some((l) => l !== "c"), sentence: sn?.sentence ?? null, sentence_terms: sn?.sentence_terms ?? null };
  };
  // Size guard (< 8 MB per snapshot): sentences are dropped before works, lowest-priority
  // edges first (edges of the closed ranking and of the cutoff year come first).
  const keepSentence = new Set<string>();
  const baseBytes = (rows: unknown[]) => rows.reduce((s: number, r) => s + JSON.stringify(r).length + 1, 0);
  const relsPreview = [
    ...mentions.map((m) => ({ type: "MENTIONS", from: m.from, to: m.to })),
    ...edgeList.map((e) => ({ type: "CO_OCCURS", from: e.from, to: e.to, n: e.n, first_year: e.first_year, years: e.years, open_years: e.open_years })),
  ];
  let bytes = baseBytes(terms.map(termRow)) + baseBytes(workList.map((w) => workRow(w, false))) + baseBytes(relsPreview)
    + JSON.stringify({ by_year: byYear }).length + 20000;
  const LIMIT = 7.9e6;
  let droppedForSize = 0;
  for (const w of [...workList].sort((x, y) => workPriority.get(x.id)! - workPriority.get(y.id)! || x.id.localeCompare(y.id))) {
    const sn = sentences.get(w.id);
    if (!sn) continue;
    const extra = JSON.stringify(sn.sentence).length + JSON.stringify(sn.sentence_terms).length - 8;
    if (bytes + extra > LIMIT) { droppedForSize++; continue; }
    bytes += extra;
    keepSentence.add(w.id);
  }
  const nodes = [
    ...terms.map(termRow),
    ...workList.map((w) => workRow(w, keepSentence.has(w.id))),
  ];
  // The full store gets the same sentences, so edge-evidence answers alike on both.
  fullConn.begin();
  fullConn.query("UNWIND $rows AS r MATCH (w:Work {id: r.id}) SET w.sentence = r.sentence, w.sentence_terms = r.sentence_terms",
    { rows: [...keepSentence].map((id) => ({ id, sentence: sentences.get(id)!.sentence, sentence_terms: sentences.get(id)!.sentence_terms })) });
  fullConn.commit();
  const rels = [
    ...mentions.map((m) => ({ type: "MENTIONS", from: m.from, to: m.to })),
    ...edgeList.map((e) => ({ type: "CO_OCCURS", from: e.from, to: e.to, n: e.n, first_year: e.first_year, years: e.years, open_years: e.open_years })),
  ];
  writeFileSync(`${dir}/nodes.jsonl`, nodes.map((n) => JSON.stringify(n)).join("\n") + "\n");
  writeFileSync(`${dir}/rels.jsonl`, rels.map((r) => JSON.stringify(r)).join("\n") + "\n");
  // The case's own (A, C) pair, from 4 years before the cutoff to the year before the reveal.
  const pairByYear: Record<string, unknown> = {};
  for (let y = c.cutoff_year - RANKING.yearsBack; y < c.reveal_year; y++) {
    pairByYear[String(y)] = { a: A, c: C, ...scorePair(corpus, A, C, y, bundle), after_cutoff: y > c.cutoff_year };
  }
  const rankings = {
    model: {
      name: bundle.name, version: bundle.version, trained_on: bundle.trained_on, calibration: bundle.calibration,
      interval: `${bundle.level * 100}% bootstrap with refit (${bundle.replicates.length} replicates)`,
      prior_shift: false,
      source: "eval/results/model-1985.json via core/score-pairs.ts",
      ranking: `weakest-link-idf ${FROZEN.semantic ? "v2c" : "v2"} (rank order); p, lo, hi come from the model`,
      calibration_note: "Calibration was measured on the 1975 -> 1980 era test of the training corpus (mean predicted / observed 1.18), not on this case corpus.",
    },
    pair_by_year: pairByYear,
    by_year: byYear,
  };
  writeFileSync(`${dir}/rankings.json`, JSON.stringify(rankings) + "\n");
  const yearsOfWorks = workList.map((w) => w.year);
  const manifest = {
    id: c.id, title: c.title, subtitle: c.subtitle,
    a: { id: A, name: c.a.name }, c: { id: C, name: c.c.name },
    cutoff_year: c.cutoff_year, reveal_year: c.reveal_year, reveal_label: c.reveal_label,
    year_range: [Math.min(...yearsOfWorks), c.reveal_year],
    counts: { works: workList.length, terms: terms.length, mentions: mentions.length, co_occurs: edgeList.length },
    built_at: new Date().toISOString(),
    command: `npm run build:data -- ${c.id}`,
    source: "OpenAlex",
    notes: [
      "Ranking order: transparent heuristic (closed: idf(B) * min(P(B|A), P(B|C)); open: idf(C) * sum over B of min(P(B|A), P(C|B))).",
      "p, lo, hi: probability that A and C are co-mentioned by at least 2 works within 5 years, from the eval lane's logistic model (eval/results/model-1985.json). That model was trained on a different corpus (vascular literature 1966..1985) and is applied here to this case corpus. Its calibration was measured on the 1975 -> 1980 era test of its own corpus (mean predicted / observed 1.18), not on this case. Interval = 90%, bootstrap with refit. Prior shift off. abstain + reason: ok, wide_interval, not_eligible (fewer than 5 earlier works), already_linked, or title term, not scored.",
      "Open candidates are scored on the open corpus (no C literature), MeSH terms only; the case's own (A, C) pair (pair_by_year) on every work of the case corpus, MeSH terms only. After the cutoff only the reveal works were added, so pair_by_year after the cutoff sees an incomplete literature.",
      `Ranked years: ${years[0]} to ${c.cutoff_year}. Literatures are fetched up to ${c.cutoff_year}; after it, only works matching both A and C (the reveal) are added, so counts after ${c.cutoff_year} are not complete.`,
      `Method ${FROZEN.semantic ? "v2c" : "v2"} (docs/specs/2026-12-08-swanson-protocol.md): terms are MeSH descriptors (check tags and generic descriptors removed) plus title phrases (1 to 3 words, merged into MeSH when names match, unmerged ones kept if >= 5 works); A and C also match by title pattern. Complete B literatures for the top 20 B terms of A (<= 4000 works each).${FROZEN.semantic ? " Semantic restriction: B and C must be MeSH terms in tree categories D, G, F01, F02 or C23 (Term.mech)." : ""}`,
      "Open discovery counts only the open corpus (open_years: works retrieved through A, B or the reveal); the C literature is used by closed discovery only, so the known answer cannot leak into the open ranking.",
      `IDF and hubs come from a seeded sample of PubMed-indexed works (${corpus.background.n} with MeSH up to ${c.cutoff_year}); a hub is a term in more than ${RANKING.hubShare * 100}% of them.`,
      "wilson_ab and wilson_bc are 95% Wilson intervals of P(B|A) = n_ab / df_A and P(C|B) = n_bc / df_B (open corpus).",
      `Evidence: at most ${RANKING.evidencePerEdge} works per shown edge (earliest and most recent), with title, year, DOI and, when the work has an abstract, one sentence (Work.sentence) naming both terms of a shown edge (else one), with term offsets in Work.sentence_terms as "start:end:termId" (end exclusive). Full abstracts are not shipped.`,
      "Extra properties beyond the contract: Term.first_year, years, open_years, bg_df, idf, hub, mech; CO_OCCURS.open_years; Work.lits, open, sentence, sentence_terms.",
    ],
  };
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

  // Check: the snapshot, loaded into a Relate store, answers the named queries like the full
  // store for every ranked year.
  const { db, conn } = writeStore(storePath, {
    terms, works: workList.map((w) => ({ ...w, ...(keepSentence.has(w.id) ? sentences.get(w.id) : {}) })), mentions, edges: edgeList,
  });
  const toRows = (rows: any[], k: string) => rows.map((r) => ({ id: r[k], score: r.score }));
  const check = { closed: true, open: true, years };
  for (const y of years) {
    const closedFull = runQuery(fullConn, "closed-discovery", { a: A, c: C, year: y });
    const closedSnap = runQuery(conn, "closed-discovery", { a: A, c: C, year: y });
    const openFull = runQuery(fullConn, "open-discovery", { a: A, year: y });
    const openSnap = runQuery(conn, "open-discovery", { a: A, year: y });
    check.closed &&= compareRankings(toRows(closedFull, "b"), toRows(closedSnap, "b")).equal;
    check.open &&= compareRankings(toRows(openFull, "c"), toRows(openSnap, "c")).equal;
  }
  conn.close();
  db.close();
  const size = ["nodes.jsonl", "rels.jsonl", "rankings.json", "manifest.json"].reduce((s, f) => s + statSync(`${dir}/${f}`).size, 0);
  const withAbstract = workList.filter((w) => w.abstract).length;
  const both = [...keepSentence].filter((id) => sentences.get(id)!.both).length;
  log(`  evidence sentences: ${keepSentence.size} of ${workList.length} works (${withAbstract} have an abstract; ${both} name both terms of an edge; ${droppedForSize} dropped for size)`);
  log(`  snapshot: ${workList.length} works, ${terms.length} terms, ${mentions.length} mentions, ${edgeList.length} co-occurrences, ${(size / 1e6).toFixed(2)} MB; same answers as the full store for ${years[0]}-${c.cutoff_year}: closed ${check.closed}, open ${check.open}`);
  return { check, sizeBytes: size, sentences: { works: workList.length, with_abstract: withAbstract, with_sentence: keepSentence.size, both_terms: both, dropped_for_size: droppedForSize } };
}
