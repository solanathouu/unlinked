// The Swanson replay of one case, computed from a Relate store: closed discovery top 10 with
// Swanson's bridges marked, open-discovery rank of C and its aliases, and a check that the
// named Cypher queries give the same results as the TypeScript ranking.
import type { CaseDef, BridgeConcept } from "./cases.ts";
import type { GraphData, TermRec, EdgeRec } from "./graph.ts";
import { countUpTo } from "./stats.ts";
import { closedDiscovery, compareRankings, openDiscovery, rankOf, runQuery, OPEN_LIMIT, CLOSED_LIMIT } from "./discovery.ts";

/** Rebuild GraphData from a store (terms and CO_OCCURS edges only). */
export function graphFromStore(conn: any): GraphData {
  const terms = new Map<string, TermRec>();
  for (const r of conn.query(
    "MATCH (t:Term) RETURN t.id AS id, t.name AS name, t.kind AS kind, t.df AS df, t.first_year AS first_year, t.years AS years, t.open_years AS open_years, t.bg_df AS bg_df, t.idf AS idf, t.hub AS hub",
  ).rows) terms.set(r.id, r);
  const edges: EdgeRec[] = conn.query(
    "MATCH (a:Term)-[r:CO_OCCURS]->(b:Term) RETURN a.id AS from, b.id AS to, r.n AS n, r.first_year AS first_year, r.years AS years, r.open_years AS open_years",
  ).rows;
  const adj = new Map<string, Map<string, EdgeRec>>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, new Map());
    if (!adj.has(e.to)) adj.set(e.to, new Map());
    adj.get(e.from)!.set(e.to, e);
    adj.get(e.to)!.set(e.from, e);
  }
  return { terms, edges, adj, bgN: NaN };
}

export function bridgeLabel(name: string, concepts: BridgeConcept[]): string | null {
  const n = name.toLowerCase();
  return concepts.find((c) => c.mesh.includes(n))?.label ?? null;
}

export type Replay = ReturnType<typeof replayCase>;

export function replayCase(c: CaseDef, conn: any, g: GraphData) {
  const year = c.cutoff_year;
  const closed = closedDiscovery(g, c.a.id, c.c.id, year);
  const closedCy = runQuery(conn, "closed-discovery", { a: c.a.id, c: c.c.id, year });
  const open = openDiscovery(g, c.a.id, year);
  const openCy = runQuery(conn, "open-discovery", { a: c.a.id, year });

  const top10 = closed.slice(0, 10).map((r, i) => ({
    rank: i + 1, b: r.b, name: r.name, score: r.score, n_ab: r.n_ab, n_bc: r.n_bc,
    bridge: bridgeLabel(r.name, c.bridges), secondary: bridgeLabel(r.name, c.secondary_bridges),
  }));
  const bridgesInTop10 = new Set(top10.map((r) => r.bridge).filter(Boolean)).size;
  const withSecondary = new Set(top10.map((r) => r.bridge ?? r.secondary).filter(Boolean)).size;
  const bridgeRanks = [...c.bridges, ...c.secondary_bridges].map((bc) => {
    const hits = closed.map((r, i) => ({ r, i })).filter(({ r }) => bc.mesh.includes(r.name.toLowerCase()));
    return { concept: bc.label, best_rank: hits.length ? hits[0].i + 1 : null, terms: hits.slice(0, 4).map(({ r, i }) => `${r.name} #${i + 1}`) };
  });

  const byName = new Map([...g.terms.values()].map((t) => [t.name.toLowerCase(), t.id]));
  const openTarget = [{ name: c.c.name, id: c.c.id }, ...c.c.aliases.map((n) => ({ name: n, id: byName.get(n.toLowerCase()) ?? null }))]
    .map(({ name, id }) => {
      const edge = id ? g.adj.get(c.a.id)?.get(id) : undefined;
      const linked = edge ? edge.first_year <= year : false;
      return {
        name, id,
        works_with_a_by_cutoff: edge ? countUpTo(edge.years, year) : 0,
        open_corpus_works_by_cutoff: id && g.terms.has(id) ? countUpTo(g.terms.get(id)!.open_years, year) : 0,
        first_year_with_a: edge ? edge.first_year : null,
        rank: id ? rankOf(open, "c", id) : null,
        in_store: !!id && g.terms.has(id),
        linked_to_a_before_cutoff: linked,
      };
    });

  const closedCheck = compareRankings(
    closed.slice(0, CLOSED_LIMIT).map((r) => ({ id: r.b, score: r.score })),
    closedCy.map((r: any) => ({ id: r.b, score: r.score })),
  );
  const openCheck = compareRankings(
    open.slice(0, OPEN_LIMIT).map((r) => ({ id: r.c, score: r.score })),
    openCy.map((r: any) => ({ id: r.c, score: r.score })),
  );
  // Path detail of the top open candidate must match too.
  const pathCheck = open.length > 0 && openCy.length > 0
    ? compareRankings(open[0].paths.map((p) => ({ id: p.b, score: p.link })), openCy[0].paths.map((p: any) => ({ id: p.b, score: p.link })))
    : { equal: open.length === openCy.length, compared: 0, mismatches: [] };
  // Edge evidence: works behind the top closed A-B edge, via Cypher vs direct count.
  let evidenceCheck = null as null | { edge: string; works: number; n_ab: number; equal: boolean };
  if (closed.length > 0) {
    const ev = runQuery(conn, "edge-evidence", { from: c.a.id, to: closed[0].b, year });
    const expected = Math.min(12, closed[0].n_ab);
    evidenceCheck = { edge: `${c.a.id} - ${closed[0].b}`, works: ev.length, n_ab: closed[0].n_ab, equal: ev.length === expected };
  }

  // Sensitivity diagnostics (not the headline ranking): bridge concepts in the closed top 10
  // when one rule of the ranking changes.
  const concepts = (rows: { name: string }[]) =>
    new Set(rows.slice(0, 10).map((r) => bridgeLabel(r.name, c.bridges)).filter(Boolean)).size;
  const sensitivity = [
    { variant: "headline: min support 2, idf", bridge_concepts_in_top10: bridgesInTop10 },
    { variant: "min support 1 on each side, idf", bridge_concepts_in_top10: concepts(closedDiscovery(g, c.a.id, c.c.id, year, { minSupport: 1 })) },
    { variant: "min support 2, no idf", bridge_concepts_in_top10: concepts(closedDiscovery(g, c.a.id, c.c.id, year, { useIdf: false })) },
  ];

  return {
    case: c.id,
    command: `npm run swanson -- ${c.id}`,
    cutoff_year: year,
    a: { id: c.a.id, name: c.a.name },
    c: { id: c.c.id, name: c.c.name },
    closed: {
      candidates: closed.length,
      top10,
      swanson_bridge_concepts: c.bridges.length,
      bridge_concepts_in_top10: bridgesInTop10,
      bridge_or_secondary_concepts_in_top10: withSecondary,
      gate_g1_passed: bridgesInTop10 >= 3,
      bridge_ranks: bridgeRanks,
      sensitivity,
    },
    open: {
      candidates: open.length,
      top10: open.slice(0, 10).map((r, i) => ({ rank: i + 1, c: r.c, name: r.name, score: r.score, n_paths: r.n_paths })),
      targets: openTarget,
    },
    cypher_check: {
      closed: { equal: closedCheck.equal, compared: closedCheck.compared, mismatches: closedCheck.mismatches.slice(0, 3) },
      open: { equal: openCheck.equal, compared: openCheck.compared, mismatches: openCheck.mismatches.slice(0, 3) },
      open_top_paths: { equal: pathCheck.equal, compared: pathCheck.compared },
      edge_evidence: evidenceCheck,
    },
  };
}

export function printReplay(r: Replay, out: (s: string) => void = console.log) {
  out(`\n== ${r.case}: A = ${r.a.name}, C = ${r.c.name}, literature up to ${r.cutoff_year}`);
  out(`Closed discovery (${r.closed.candidates} shared B terms), top 10:`);
  for (const t of r.closed.top10) {
    const tag = t.bridge ? `  <- Swanson: ${t.bridge}` : t.secondary ? `  <- secondary: ${t.secondary}` : "";
    out(`  ${String(t.rank).padStart(2)}. ${t.name.padEnd(40)} score ${t.score.toFixed(4)}  n_ab ${String(t.n_ab).padStart(3)}  n_bc ${String(t.n_bc).padStart(3)}${tag}`);
  }
  out(`  Swanson bridge concepts in top 10: ${r.closed.bridge_concepts_in_top10} of ${r.closed.swanson_bridge_concepts} (gate G1 needs >= 3: ${r.closed.gate_g1_passed ? "PASS" : "FAIL"}); with secondary: ${r.closed.bridge_or_secondary_concepts_in_top10}`);
  for (const b of r.closed.bridge_ranks) out(`    ${b.concept}: best rank ${b.best_rank ?? "absent"}${b.terms.length ? ` (${b.terms.join(", ")})` : ""}`);
  out(`  sensitivity (diagnostic only): ${r.closed.sensitivity.map((v) => `${v.variant}: ${v.bridge_concepts_in_top10}`).join("; ")}`);
  out(`Open discovery from ${r.a.name} (${r.open.candidates} candidate C terms never linked to A):`);
  for (const t of r.open.targets) {
    const why = !t.in_store ? "not in store" : t.linked_to_a_before_cutoff ? `already linked to A by ${r.cutoff_year} (${t.works_with_a_by_cutoff} works, first in ${t.first_year_with_a}), excluded` : t.rank === null ? `not a candidate (${t.open_corpus_works_by_cutoff} works in the open corpus by ${r.cutoff_year}; a candidate needs >= 3 and a B path with >= 2 works per edge)` : `rank ${t.rank} of ${r.open.candidates}`;
    out(`  ${t.name}: ${why}`);
  }
  out(`  open top 5: ${r.open.top10.slice(0, 5).map((t) => t.name).join("; ")}`);
  const cc = r.cypher_check;
  out(`Cypher vs TypeScript: closed ${cc.closed.equal ? "equal" : "DIFFERENT"} (${cc.closed.compared} rows), open ${cc.open.equal ? "equal" : "DIFFERENT"} (${cc.open.compared} rows), top paths ${cc.open_top_paths.equal ? "equal" : "DIFFERENT"}, edge evidence ${cc.edge_evidence?.equal ? "equal" : "DIFFERENT"} (${cc.edge_evidence?.works} works)`);
  for (const m of [...cc.closed.mismatches, ...cc.open.mismatches]) out(`  mismatch ${m}`);
}
