// name: hybrid-search
// params: $q (full-text query string, e.g. "blood viscosity"), $a (Term id of the anchor, e.g.
//   "mesh:D011928"), $year (integer, the graph as of 31 Dec $year)
// returns: id, name, kind, rrf, text_rank, graph_rank, n_with_a, df: the 20 best terms.
// Hybrid search with no embedding model: two ranked lists fused by reciprocal rank (k = 60).
//   text arm:  BM25 score of the full-text index term_name (top 50 matches);
//   graph arm: the same matches ranked by how many works mention them together with $a up to
//              $year (CO_OCCURS years), so terms close to the anchor literature come first.
// A match never linked to $a by $year has no graph rank (n_with_a = 0).
CALL () {
  CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score
  WITH node, score ORDER BY score DESC, node.id ASC LIMIT 50
  WITH collect(node) AS ns
  UNWIND range(0, size(ns) - 1) AS i
  RETURN ns[i] AS t, 'text' AS arm, i + 1 AS rank
  UNION ALL
  CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score
  WITH node, score ORDER BY score DESC, node.id ASC LIMIT 50
  MATCH (a:Term {id: $a})-[r:CO_OCCURS]-(node)
  WHERE r.first_year <= $year
  WITH node, size([y IN r.years WHERE y <= $year]) AS n
  ORDER BY n DESC, node.id ASC
  WITH collect(node) AS ns
  UNWIND range(0, size(ns) - 1) AS i
  RETURN ns[i] AS t, 'graph' AS arm, i + 1 AS rank
}
WITH t, sum(1.0 / (60 + rank)) AS rrf,
     min(CASE WHEN arm = 'text' THEN rank END) AS text_rank,
     min(CASE WHEN arm = 'graph' THEN rank END) AS graph_rank
OPTIONAL MATCH (a:Term {id: $a})-[r:CO_OCCURS]-(t)
WHERE r.first_year <= $year
RETURN t.id AS id, t.name AS name, t.kind AS kind, round(rrf, 6) AS rrf, text_rank, graph_rank,
       CASE WHEN r IS NULL THEN 0 ELSE size([y IN r.years WHERE y <= $year]) END AS n_with_a,
       size([y IN t.years WHERE y <= $year]) AS df
ORDER BY rrf DESC, id ASC
LIMIT 20
