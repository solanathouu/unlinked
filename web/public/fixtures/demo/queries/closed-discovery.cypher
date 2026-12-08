// name: closed-discovery
// params: $a (Term id), $c (Term id), $year (int)
// returns: one row per bridge B linked to both A and C up to $year:
//   b_id, b_name, n_ab, n_bc
// Web fixture copy: the repository's queries/closed-discovery.cypher takes precedence.
MATCH (a:Term {id: $a})-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c:Term {id: $c})
WHERE r1.first_year <= $year AND r2.first_year <= $year
WITH b,
     size([y IN r1.years WHERE y <= $year]) AS n_ab,
     size([y IN r2.years WHERE y <= $year]) AS n_bc
RETURN b.id AS b_id, b.name AS b_name, n_ab, n_bc
ORDER BY CASE WHEN n_ab < n_bc THEN n_ab ELSE n_bc END DESC, b_name
