// The Swanson replay of one case (protocol v2, docs/specs/2026-12-08-swanson-protocol.md),
// computed from a Relate store: closed discovery against the published bridges (recall@10,
// recall@20, MRR) for the variants v2 and v2c and the count / plain baselines, the open rank
// of C, and a check that the named Cypher queries give the same results as the TypeScript
// ranking of the frozen method.
import type { CaseDef, BridgeConcept } from "./cases.ts";
import type { GraphData, TermRec, EdgeRec } from "./graph.ts";
import { countUpTo } from "./stats.ts";
import type { ClosedRow, OpenRow, Scoring } from "./discovery.ts";
import { closedDiscovery, compareRankings, openDiscovery, rankOf, runQuery, FROZEN, OPEN_LIMIT, CLOSED_LIMIT } from "./discovery.ts";
import { tokenize } from "./terms.ts";

/** Rebuild GraphData from a store (terms and CO_OCCURS edges only). */
export function graphFromStore(conn: any): GraphData {
  const terms = new Map<string, TermRec>();
  for (const r of conn.query(
    "MATCH (t:Term) RETURN t.id AS id, t.name AS name, t.kind AS kind, t.df AS df, t.first_year AS first_year, t.years AS years, t.open_years AS open_years, t.bg_df AS bg_df, t.idf AS idf, t.hub AS hub, t.mech AS mech, t.generic AS generic",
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

/** Protocol: title forms of a concept = its label alternatives, normalized like titles. */
export function titleForms(concept: BridgeConcept): string[] {
  return concept.label.split("/").map((s) => tokenize(s.trim()).join(" ")).filter(Boolean);
}

export function bridgeLabel(term: { id: string; name: string }, concepts: BridgeConcept[]): string | null {
  const n = term.name.toLowerCase();
  const isTitle = term.id.startsWith("title:");
  return concepts.find((c) => c.mesh.includes(n) || (isTitle && titleForms(c).includes(n)))?.label ?? null;
}

export function closedMetrics(rows: ClosedRow[], concepts: BridgeConcept[]) {
  const ranks = concepts.map((bc) => {
    const i = rows.findIndex((r) => bridgeLabel({ id: r.b, name: r.name }, [bc]) !== null);
    return { concept: bc.label, rank: i < 0 ? null : i + 1, term: i < 0 ? null : rows[i].name };
  });
  const recall = (k: number) => ranks.filter((r) => r.rank !== null && r.rank <= k).length / concepts.length;
  const mrr = ranks.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / concepts.length;
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
  // Random baseline: expected recall@10 of a uniformly random order of the same candidates. A
  // concept with k matching candidates among N is in the top 10 with 1 - C(N-k, 10) / C(N, 10).
  const N = rows.length;
  const pMiss = (k: number) => { let q = 1; for (let i = 0; i < Math.min(10, N); i++) q *= Math.max(0, N - k - i) / (N - i); return q; };
  const random10 = concepts.reduce((s, bc) => {
    const k = rows.filter((r) => bridgeLabel({ id: r.b, name: r.name }, [bc]) !== null).length;
    return s + (k === 0 || N === 0 ? 0 : 1 - pMiss(k));
  }, 0) / concepts.length;
  return { recall_at_10: r6(recall(10)), recall_at_20: r6(recall(20)), mrr: r6(mrr), random_recall_at_10: r6(random10), concept_ranks: ranks };
}

function openTargets(c: CaseDef, g: GraphData, open: OpenRow[], year: number, semantic: boolean) {
  const byName = new Map([...g.terms.values()].map((t) => [t.name.toLowerCase(), t.id]));
  return [{ name: c.c.name, id: c.c.id as string | null }, ...c.c.aliases.map((n) => ({ name: n, id: byName.get(n.toLowerCase()) ?? null }))]
    .map(({ name, id }) => {
      const edge = id ? g.adj.get(c.a.id)?.get(id) : undefined;
      return {
        name, id,
        rank: id ? rankOf(open, "c", id) : null,
        in_store: !!id && g.terms.has(id),
        linked_to_a_before_cutoff: edge ? edge.first_year <= year : false,
        works_with_a_by_cutoff: edge ? countUpTo(edge.years, year) : 0,
        first_year_with_a: edge ? edge.first_year : null,
        open_corpus_works_by_cutoff: id && g.terms.has(id) ? countUpTo(g.terms.get(id)!.open_years, year) : 0,
        excluded_by_semantic_restriction: semantic && !!id && g.terms.has(id) && !g.terms.get(id)!.mech,
      };
    });
}

function variant(c: CaseDef, g: GraphData, year: number, semantic: boolean, generic = false) {
  const all = c.bridges;
  const closedBy = (scoring: Scoring) => closedDiscovery(g, c.a.id, c.c.id, year, { scoring, semantic, generic });
  const method = closedBy("wl-idf");
  const open = openDiscovery(g, c.a.id, year, { semantic, generic });
  const top10 = (rows: ClosedRow[]) => rows.slice(0, 10).map((r, i) => ({
    rank: i + 1, b: r.b, name: r.name, score: r.score, n_ab: r.n_ab, n_bc: r.n_bc,
    bridge: bridgeLabel({ id: r.b, name: r.name }, all), secondary: bridgeLabel({ id: r.b, name: r.name }, c.secondary_bridges),
  }));
  const baselines = Object.fromEntries((["count", "plain"] as Scoring[]).map((s) => {
    const rows = closedBy(s);
    return [s, { ...closedMetrics(rows, all), top10: rows.slice(0, 10).map((r) => r.name) }];
  }));
  return {
    semantic,
    generic_filter: generic,
    closed: {
      candidates: method.length,
      top10: top10(method),
      ...closedMetrics(method, all),
      bridge_concepts_in_top10: new Set(top10(method).map((r) => r.bridge).filter(Boolean)).size,
      secondary: c.secondary_bridges.length ? closedMetrics(method, c.secondary_bridges) : null,
      baselines,
    },
    open: {
      candidates: open.length,
      top10: open.slice(0, 10).map((r, i) => ({ rank: i + 1, c: r.c, name: r.name, score: r.score, n_paths: r.n_paths })),
      targets: openTargets(c, g, open, year, semantic),
    },
  };
}

export type Replay = ReturnType<typeof replayCase>;

export function replayCase(c: CaseDef, conn: any, g: GraphData) {
  const year = c.cutoff_year;
  const v2 = variant(c, g, year, false);
  const v2c = variant(c, g, year, true);
  // v2d (protocol amendment, post hoc wrt v2c): v2c + generic terms never bridges.
  const v2d = variant(c, g, year, true, true);

  // Cypher vs TypeScript on the frozen method.
  const closed = closedDiscovery(g, c.a.id, c.c.id, year);
  const open = openDiscovery(g, c.a.id, year);
  const closedCy = runQuery(conn, "closed-discovery", { a: c.a.id, c: c.c.id, year });
  const openCy = runQuery(conn, "open-discovery", { a: c.a.id, year });
  const closedD = closedDiscovery(g, c.a.id, c.c.id, year, { generic: true });
  const closedDCy = runQuery(conn, "closed-discovery-v2d", { a: c.a.id, c: c.c.id, year });
  const closedDCheck = compareRankings(closedD.slice(0, CLOSED_LIMIT).map((r) => ({ id: r.b, score: r.score })), closedDCy.map((r: any) => ({ id: r.b, score: r.score })));
  const closedCheck = compareRankings(closed.slice(0, CLOSED_LIMIT).map((r) => ({ id: r.b, score: r.score })), closedCy.map((r: any) => ({ id: r.b, score: r.score })));
  const openCheck = compareRankings(open.slice(0, OPEN_LIMIT).map((r) => ({ id: r.c, score: r.score })), openCy.map((r: any) => ({ id: r.c, score: r.score })));
  const pathCheck = open.length > 0 && openCy.length > 0
    ? compareRankings(open[0].paths.map((p) => ({ id: p.b, score: p.link })), openCy[0].paths.map((p: any) => ({ id: p.b, score: p.link })))
    : { equal: open.length === openCy.length, compared: 0, mismatches: [] };
  let evidenceCheck = null as null | { edge: string; works: number; n_ab: number; equal: boolean };
  if (closed.length > 0) {
    const ev = runQuery(conn, "edge-evidence", { from: c.a.id, to: closed[0].b, year });
    const expected = Math.min(12, closed[0].n_ab);
    evidenceCheck = { edge: `${c.a.id} - ${closed[0].b}`, works: ev.length, n_ab: closed[0].n_ab, equal: ev.length === expected };
  }

  return {
    method: "v2",
    protocol: "docs/specs/2026-12-08-swanson-protocol.md",
    role: c.role,
    frozen: { ...FROZEN, name: FROZEN.semantic ? "v2c" : "v2" },
    case: c.id,
    command: `npm run swanson -- ${c.id}`,
    cutoff_year: year,
    a: { id: c.a.id, name: c.a.name },
    c: { id: c.c.id, name: c.c.name },
    swanson_bridge_concepts: c.bridges.length,
    variants: { v2, v2c, v2d },
    cypher_check: {
      method: FROZEN.semantic ? "v2c" : "v2",
      closed_v2d: { equal: closedDCheck.equal, compared: closedDCheck.compared },
      closed: { equal: closedCheck.equal, compared: closedCheck.compared, mismatches: closedCheck.mismatches.slice(0, 3) },
      open: { equal: openCheck.equal, compared: openCheck.compared, mismatches: openCheck.mismatches.slice(0, 3) },
      open_top_paths: { equal: pathCheck.equal, compared: pathCheck.compared },
      edge_evidence: evidenceCheck,
    },
  };
}

export function printReplay(r: Replay, out: (s: string) => void = console.log) {
  out(`\n== ${r.case} (${r.role}): A = ${r.a.name}, C = ${r.c.name}, literature up to ${r.cutoff_year}; frozen method ${r.frozen.name}`);
  for (const [name, v] of Object.entries(r.variants)) {
    out(`[${name}] closed discovery (${v.closed.candidates} shared B terms), top 10:`);
    for (const t of v.closed.top10) {
      const tag = t.bridge ? `  <- Swanson: ${t.bridge}` : t.secondary ? `  <- secondary: ${t.secondary}` : "";
      out(`  ${String(t.rank).padStart(2)}. ${t.name.padEnd(40)} score ${t.score.toFixed(4)}  n_ab ${String(t.n_ab).padStart(4)}  n_bc ${String(t.n_bc).padStart(4)}${tag}`);
    }
    out(`  bridges (${r.swanson_bridge_concepts}): recall@10 ${v.closed.recall_at_10.toFixed(3)}, recall@20 ${v.closed.recall_at_20.toFixed(3)}, MRR ${v.closed.mrr.toFixed(3)}; baselines count ${v.closed.baselines.count.recall_at_10.toFixed(3)} / ${v.closed.baselines.count.recall_at_20.toFixed(3)} / ${v.closed.baselines.count.mrr.toFixed(3)}, plain ${v.closed.baselines.plain.recall_at_10.toFixed(3)} / ${v.closed.baselines.plain.recall_at_20.toFixed(3)} / ${v.closed.baselines.plain.mrr.toFixed(3)}`);
    out(`  concept ranks: ${v.closed.concept_ranks.map((x) => `${x.concept} ${x.rank ?? "absent"}`).join("; ")}`);
    if (v.closed.secondary) out(`  secondary: ${v.closed.secondary.concept_ranks.map((x) => `${x.concept} ${x.rank ?? "absent"}`).join("; ")}`);
    for (const t of v.open.targets) {
      const why = !t.in_store ? "not in store" : t.linked_to_a_before_cutoff ? `already linked to A by ${r.cutoff_year} (${t.works_with_a_by_cutoff} works, first in ${t.first_year_with_a}), excluded` : t.excluded_by_semantic_restriction ? "excluded by the semantic restriction (not a mechanism-like MeSH term)" : t.rank === null ? `not a candidate (${t.open_corpus_works_by_cutoff} works in the open corpus by ${r.cutoff_year})` : `rank ${t.rank} of ${v.open.candidates}`;
      out(`  open, ${t.name}: ${why}`);
    }
    out(`  open top 5: ${v.open.top10.slice(0, 5).map((t) => t.name).join("; ")}`);
  }
  const cc = r.cypher_check;
  out(`Cypher vs TypeScript (${cc.method}): closed ${cc.closed.equal ? "equal" : "DIFFERENT"} (${cc.closed.compared} rows), closed v2d ${cc.closed_v2d.equal ? "equal" : "DIFFERENT"} (${cc.closed_v2d.compared} rows), open ${cc.open.equal ? "equal" : "DIFFERENT"} (${cc.open.compared} rows), top paths ${cc.open_top_paths.equal ? "equal" : "DIFFERENT"}, edge evidence ${cc.edge_evidence?.equal ? "equal" : "DIFFERENT"} (${cc.edge_evidence?.works} works)`);
  for (const m of [...cc.closed.mismatches, ...cc.open.mismatches]) out(`  mismatch ${m}`);
}
