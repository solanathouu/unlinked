// name: concordance-replay
// params: $b (Term id), $lits (list of Term ids), $year (integer, the graph as of 31 Dec $year)
// returns: one row per Term of $lits: lit, lit_name, b_name, df, n, first_year: the counts behind
//   one spoke of a concordance (docs/specs/2026-12-10-multi-literature-protocol.md). df = works
//   mentioning the literature's term up to $year; n = works co-mentioning it with B up to $year
//   (0 when never); first_year = the first of them (null when none up to $year). Used by the
//   critic to replay every concordance a sentence cites. No row for a term id that does not exist.
UNWIND $lits AS lid
MATCH (l:Term {id: lid}), (b:Term {id: $b})
OPTIONAL MATCH (l)-[r:CO_OCCURS]-(b)
RETURN l.id AS lit, l.name AS lit_name, b.name AS b_name,
       size([y IN l.years WHERE y <= $year]) AS df,
       CASE WHEN r IS NULL THEN 0 ELSE size([y IN r.years WHERE y <= $year]) END AS n,
       CASE WHEN r IS NULL OR r.first_year > $year THEN null ELSE r.first_year END AS first_year
