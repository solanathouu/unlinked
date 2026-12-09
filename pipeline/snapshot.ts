// Browser snapshot of a case (docs/specs/2026-12-08-data-contract.md): a reduced graph that
// still gives the same answers to the named queries for the ranked years, plus the evidence
// works of every edge shown in rankings.json, and rankings.json itself.
import { writeFileSync, statSync } from "node:fs";
import type { CaseDef } from "./cases.ts";
import { RANKING } from "./cases.ts";
import type { Corpus } from "./corpus.ts";
import type { EdgeRec, GraphData } from "./graph.ts";
import { writeStore } from "./graph.ts";
import { CLOSED_LIMIT, FROZEN, OPEN_LIMIT, closedDiscovery, compareRankings, openDiscovery, runQuery } from "./discovery.ts";
import { round, wilson } from "./stats.ts";
import { loadModel, scoreOpen, scorePair } from "./model-scores.ts";
import { addOpenCandidateEdges, closedEdges, edgeKey as key, snapshotRows } from "./snapshot-rows.ts";

/**
 * Writes the snapshot files to `dir` and the same reduced graph as a Relate store at
 * `storePath` (the committed store used by the CLI and MCP when the full store is absent).
 */
export function writeSnapshot(c: CaseDef, corpus: Corpus, g: GraphData, fullConn: any, dir: string, storePath: string, log: (s: string) => void) {
  const years: number[] = [];
  for (let y = c.cutoff_year - RANKING.yearsBack; y <= c.cutoff_year; y++) years.push(y);
  const A = c.a.id, C = c.c.id;
  const adjA = g.adj.get(A) ?? new Map<string, EdgeRec>();
  // 1-2. Edges of A and C-B edges (closed discovery is then exact on the snapshot).
  const baseEdges = closedEdges(g, A, C);
  const baseEvidence = new Set<string>();
  if (adjA.has(C)) baseEvidence.add(key(A, C));
  const openByYear: ReturnType<typeof openDiscovery>[] = [];
  const byYear: Record<string, unknown> = {};
  const bundle = loadModel();
  for (const year of years) {
    const closed = closedDiscovery(g, A, C, year).slice(0, CLOSED_LIMIT);
    const open = openDiscovery(g, A, year).slice(0, OPEN_LIMIT);
    for (const r of closed) { baseEvidence.add(key(A, r.b)); baseEvidence.add(key(r.b, C)); }
    openByYear.push(open);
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

  // Evidence works, sentences and rows (size guard: sentences dropped before works).
  // 3. Every B-C' edge of the top `openKeep` open candidates of each ranked year (their scores
  // are then exact on the snapshot). Size guard: sentences are dropped first (snapshotRows); if
  // the rows still exceed the limit, openKeep is halved (50, 25, 12, 6, 0).
  let openKeep = OPEN_LIMIT;
  let rows: ReturnType<typeof snapshotRows>;
  let edges: Map<string, EdgeRec>;
  for (;;) {
    edges = new Map(baseEdges);
    const evidenceEdges = new Set(baseEvidence);
    for (const open of openByYear) for (const r of open.slice(0, openKeep)) {
      addOpenCandidateEdges(g, A, edges, r.c);
      for (const p of r.paths.slice(0, RANKING.pathsPerCandidate)) { evidenceEdges.add(key(A, p.b)); evidenceEdges.add(key(p.b, r.c)); }
    }
    rows = snapshotRows({
      g, works: corpus.works, edges, evidenceEdges, A, C, seeds: [c.a, c.c],
      extraBytes: JSON.stringify({ by_year: byYear }).length + 20000,
    });
    const bytes = JSON.stringify(rows.nodes).length + JSON.stringify(rows.rels).length + JSON.stringify({ by_year: byYear }).length + 20000;
    if (bytes <= 7.9e6 || openKeep === 0) break;
    openKeep = openKeep > 6 ? Math.floor(openKeep / 2) : 0;
  }
  const { nodes, rels, terms, mentions } = rows;
  const workList = rows.works;
  const edgeList = rows.edges;
  // The full store gets the same sentences, so edge-evidence answers alike on both.
  fullConn.begin();
  fullConn.query("UNWIND $rows AS r MATCH (w:Work {id: r.id}) SET w.sentence = r.sentence, w.sentence_terms = r.sentence_terms", { rows: rows.sentences });
  fullConn.commit();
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
  if (openKeep < OPEN_LIMIT) manifest.notes.push(`Size guard: the snapshot holds the full edges of the top ${openKeep} open candidates per ranked year only (rankings.json lists ${OPEN_LIMIT}); open-discovery on the snapshot is exact for that top ${openKeep}.`);
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

  // Check: the snapshot, loaded into a Relate store, answers the named queries like the full
  // store for every ranked year.
  const { db, conn } = writeStore(storePath, {
    terms, works: workList, mentions, edges: edgeList,
  });
  const toRows = (rows: any[], k: string) => rows.map((r) => ({ id: r[k], score: r.score }));
  const check = { closed: true, open: true, open_exact_top: openKeep, years };
  for (const y of years) {
    const closedFull = runQuery(fullConn, "closed-discovery", { a: A, c: C, year: y });
    const closedSnap = runQuery(conn, "closed-discovery", { a: A, c: C, year: y });
    const openFull = runQuery(fullConn, "open-discovery", { a: A, year: y });
    const openSnap = runQuery(conn, "open-discovery", { a: A, year: y });
    check.closed &&= compareRankings(toRows(closedFull, "b"), toRows(closedSnap, "b")).equal;
    check.open &&= compareRankings(toRows(openFull.slice(0, openKeep), "c"), toRows(openSnap.slice(0, openKeep), "c")).equal;
  }
  conn.close();
  db.close();
  const size = ["nodes.jsonl", "rels.jsonl", "rankings.json", "manifest.json"].reduce((s, f) => s + statSync(`${dir}/${f}`).size, 0);
  const st = rows.stats;
  log(`  evidence sentences: ${st.with_sentence} of ${st.works} works (${st.with_abstract} have an abstract; ${st.both_terms} name both terms of an edge; ${st.dropped_for_size} dropped for size)`);
  log(`  snapshot: ${workList.length} works, ${terms.length} terms, ${mentions.length} mentions, ${edgeList.length} co-occurrences, ${(size / 1e6).toFixed(2)} MB; same answers as the full store for ${years[0]}-${c.cutoff_year}: closed ${check.closed}, open ${check.open} (top ${openKeep})`);
  return { check, sizeBytes: size, sentences: st };
}
