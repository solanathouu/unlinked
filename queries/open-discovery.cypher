// name: open-discovery
// params: $a (Term id, e.g. "mesh:D011928"), $year (integer, the graph as of 31 Dec $year)
// returns: c, name, score, n_paths, paths (list of {b, name, n_ab, n_bc, df_a, df_b, link}),
//   the top 50 terms C that never co-occur with A up to $year, reached through B terms.
// Score (transparent heuristic, replaceable by the calibrated model):
//   score(C) = idf(C) * sum over B of min(P(B|A), P(C|B)), with
//   P(B|A) = n_ab / df_a and P(C|B) = n_bc / df_b counted on the open corpus (open_years:
//   works not retrieved only through the C literature), idf from a background PubMed sample.
// Rules: B and C are not hubs; C is a mechanism-like MeSH term (c.mech: tree D, G, F01, F02
//   or C23; method v2c, docs/specs/2026-12-08-swanson-protocol.md); n_ab >= 2; n_bc >= 2;
//   C mentioned in >= 3 works up to $year.
MATCH (a:Term {id: $a})
OPTIONAL MATCH (a)-[r0:CO_OCCURS]-(x:Term)
WHERE r0.first_year <= $year
WITH a, collect(x.id) AS linked
WITH a, linked, size([y IN a.open_years WHERE y <= $year]) AS df_a
MATCH (a)-[r1:CO_OCCURS]-(b:Term)
WHERE r1.first_year <= $year AND NOT b.hub
WITH a, linked, df_a, b, size([y IN r1.open_years WHERE y <= $year]) AS n_ab
WHERE n_ab >= 2
WITH a, linked, df_a, b, n_ab, size([y IN b.open_years WHERE y <= $year]) AS df_b
MATCH (b)-[r2:CO_OCCURS]-(c:Term)
WHERE c <> a AND r2.first_year <= $year AND NOT c.hub AND c.mech AND NOT c.id IN linked
  AND size([y IN c.open_years WHERE y <= $year]) >= 3
WITH df_a, b, n_ab, df_b, c, size([y IN r2.open_years WHERE y <= $year]) AS n_bc
WHERE n_bc >= 2
WITH df_a, b, n_ab, df_b, c, n_bc, toFloat(n_ab) / df_a AS p_ab, toFloat(n_bc) / df_b AS p_bc
WITH c, b, n_ab, n_bc, df_a, df_b, CASE WHEN p_ab < p_bc THEN p_ab ELSE p_bc END AS link
ORDER BY link DESC, b.id ASC
WITH c, sum(link) AS s, count(b) AS n_paths,
     collect({b: b.id, name: b.name, n_ab: n_ab, n_bc: n_bc, df_a: df_a, df_b: df_b, link: link}) AS paths
RETURN c.id AS c, c.name AS name, round(s * c.idf, 12) AS score, n_paths, paths
ORDER BY score DESC, c ASC
LIMIT 50
