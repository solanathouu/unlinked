// name: features
// params: $a (Term.id), $c (Term.id), $year (graph as of 31 Dec $year)
// returns: one row {cn, aa, pa}: common neighbours (number of A-B-C paths), Adamic-Adar and
//   preferential attachment of the pair, on the CO_OCCURS graph restricted to edges with first_year <= $year.
// Used by `npm run eval` to check the TypeScript features on Relate (eval/relate-check.ts).
MATCH (a:Term {id: $a}), (c:Term {id: $c})
OPTIONAL MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year
WITH a, c, b,
  CASE WHEN b IS NULL THEN 0 ELSE COUNT { (b)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } END AS degB
WITH a, c, count(b) AS cn, sum(CASE WHEN b IS NULL THEN 0.0 ELSE 1.0 / log(degB) END) AS aa
RETURN cn, aa,
  COUNT { (a)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } *
  COUNT { (c)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } AS pa
