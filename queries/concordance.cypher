// name: concordance
// params: $lits (list of 3 or 4 Term ids: the literatures of a question), $year (integer, the graph
//   as of 31 Dec $year), $min_lits (integer, at least 3: how many literatures B must meet)
// returns: b, name, k, score, lits, n, first_year, df: the top 30 concordances, concepts B
//   co-mentioned with at least $min_lits of the literatures, each in >= 2 works up to $year
//   (docs/specs/2026-12-10-multi-literature-protocol.md). lits / n / first_year / df are aligned
//   lists, one entry per literature met: its Term id, works co-mentioning it with B, the first of
//   them, works mentioning it. Rules of closed-discovery-v2d (not a hub, mechanism-like, not generic).
// Score: idf(B) * min over the literatures met of P(B|L) = n / df (with two literatures this is the
//   closed-discovery score). Order: literatures met (k), then score.
UNWIND $lits AS lid
MATCH (l:Term {id: lid})
WITH l, size([y IN l.years WHERE y <= $year]) AS df
MATCH (l)-[r:CO_OCCURS]-(b:Term)
WHERE r.first_year <= $year AND NOT b.hub AND b.mech AND NOT b.generic AND NOT b.id IN $lits
WITH b, l, df, size([y IN r.years WHERE y <= $year]) AS n, r.first_year AS fy
WHERE n >= 2
WITH b, collect(l.id) AS lits, collect(n) AS ns, collect(fy) AS fys, collect(df) AS dfs, min(toFloat(n) / df) AS pmin
WHERE size(lits) >= $min_lits
RETURN b.id AS b, b.name AS name, size(lits) AS k, round(pmin * b.idf, 12) AS score,
       lits, ns AS n, fys AS first_year, dfs AS df
ORDER BY k DESC, score DESC, b ASC
LIMIT 30
