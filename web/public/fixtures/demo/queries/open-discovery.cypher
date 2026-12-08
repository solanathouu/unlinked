// name: open-discovery
// params: $a (Term id of the starting topic), $year (int, the graph as of 31 Dec $year)
// returns: one row per path A -> B -> C where C never co-occurs with A up to $year:
//   b_id, b_name, c_id, c_name, n_ab, n_bc (works supporting each edge up to $year)
// Web fixture copy: the repository's queries/open-discovery.cypher takes precedence.
MATCH (a:Term {id: $a})-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c:Term)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND c.id <> a.id
  AND NOT EXISTS { MATCH (a)-[r3:CO_OCCURS]-(c) WHERE r3.first_year <= $year }
WITH b, c,
     size([y IN r1.years WHERE y <= $year]) AS n_ab,
     size([y IN r2.years WHERE y <= $year]) AS n_bc
RETURN b.id AS b_id, b.name AS b_name, c.id AS c_id, c.name AS c_name, n_ab, n_bc
ORDER BY n_ab * n_bc DESC, c_name, b_name
LIMIT 200
