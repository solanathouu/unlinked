// name: path-replay
// params: $a, $b, $c (Term ids), $year (integer, the graph as of 31 Dec $year)
// returns: one row a_name, b_name, c_name, df_a, df_c, n_ab, n_bc, n_ac, first_year_ab,
//   first_year_bc: the counts behind one path A - B - C as of $year. df_a / df_c = works mentioning
//   A / C up to $year; n_xy = works co-mentioning the pair up to $year (0 when never co-mentioned);
//   first_year_xy = first co-mention (null when none up to $year). Used by the brief verifier to
//   replay every path an LLM sentence cites. No row when a term id does not exist.
MATCH (a:Term {id: $a}), (b:Term {id: $b}), (c:Term {id: $c})
OPTIONAL MATCH (a)-[r1:CO_OCCURS]-(b)
OPTIONAL MATCH (b)-[r2:CO_OCCURS]-(c)
OPTIONAL MATCH (a)-[r3:CO_OCCURS]-(c)
RETURN a.name AS a_name, b.name AS b_name, c.name AS c_name,
       size([y IN a.years WHERE y <= $year]) AS df_a,
       size([y IN c.years WHERE y <= $year]) AS df_c,
       CASE WHEN r1 IS NULL THEN 0 ELSE size([y IN r1.years WHERE y <= $year]) END AS n_ab,
       CASE WHEN r2 IS NULL THEN 0 ELSE size([y IN r2.years WHERE y <= $year]) END AS n_bc,
       CASE WHEN r3 IS NULL THEN 0 ELSE size([y IN r3.years WHERE y <= $year]) END AS n_ac,
       CASE WHEN r1 IS NULL OR r1.first_year > $year THEN null ELSE r1.first_year END AS first_year_ab,
       CASE WHEN r2 IS NULL OR r2.first_year > $year THEN null ELSE r2.first_year END AS first_year_bc
