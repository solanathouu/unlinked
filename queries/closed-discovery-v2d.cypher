// name: closed-discovery-v2d
// Variant v2d (protocol amendment, post hoc wrt v2c; v2c stays the headline): as closed-discovery,
// plus generic terms (b.generic: top 1% of the background vocabulary by df) are never bridges.
// params: $a (Term id), $c (Term id), $year (integer, the graph as of 31 Dec $year)
// returns: b, name, score, n_ab, n_bc, p_ab, p_bc: the top 30 bridge terms B between A and C.
// Swanson's closed discovery: B must co-occur with A and with C, each in >= 2 works up to $year.
// Score (transparent heuristic): score(B) = idf(B) * min(P(B|A), P(B|C)), with
//   P(B|A) = n_ab / df_a and P(B|C) = n_bc / df_c counted on every work (years),
//   idf from a background PubMed sample; hub terms excluded; B must be a mechanism-like MeSH
//   term (b.mech: tree D, G, F01, F02 or C23; method v2c, docs/specs/2026-12-08-swanson-protocol.md).
MATCH (a:Term {id: $a}), (c:Term {id: $c})
WITH a, c, size([y IN a.years WHERE y <= $year]) AS df_a, size([y IN c.years WHERE y <= $year]) AS df_c
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech AND NOT b.generic
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
WHERE n_ab >= 2 AND n_bc >= 2
WITH b, n_ab, n_bc, toFloat(n_ab) / df_a AS p_ab, toFloat(n_bc) / df_c AS p_bc
RETURN b.id AS b, b.name AS name,
       round(CASE WHEN p_ab < p_bc THEN p_ab ELSE p_bc END * b.idf, 12) AS score,
       n_ab, n_bc, p_ab, p_bc
ORDER BY score DESC, b ASC
LIMIT 30
