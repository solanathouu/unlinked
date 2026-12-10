// name: hybrid-evidence
// params: $vector (list of 384 floats, the all-MiniLM-L6-v2 embedding of the question, or null for
//   full-text only), $q (full-text query string), $terms (list of Term ids, e.g. [A, C] of the case),
//   $year (integer, the graph as of 31 Dec $year)
// returns: id, title, year, doi, rrf, vector_rank, vector_score, text_rank, mentions: the 20 best
//   works published up to $year that mention one of $terms.
// Hybrid retrieval fused by reciprocal rank (k = 60) over two arms, each graph-filtered
// (w.year <= $year and (w)-[:MENTIONS]->(t) with t.id IN $terms) then ranked, top 50 per arm; the vector
// arm filters the index's 400 nearest works, the text arm every full-text hit:
//   vector arm: cosine similarity on the vector index work_embedding (Relate reports cosine mapped
//               to [0, 1]: (1 + cos) / 2, so unrelated texts score about 0.5, not 0);
//   text arm:   BM25 score of the full-text index work_text (title and evidence sentence).
CALL () {
  WITH $vector AS v WHERE v IS NOT NULL
  MATCH (w:Work)
  SEARCH w IN (VECTOR INDEX work_embedding FOR v LIMIT 400) SCORE AS s
  WITH w, s WHERE w.year <= $year AND EXISTS { (w)-[:MENTIONS]->(t:Term) WHERE t.id IN $terms }
  WITH w, s ORDER BY s DESC, w.id ASC LIMIT 50
  WITH collect({w: w, s: s}) AS hits
  UNWIND range(0, size(hits) - 1) AS i
  RETURN hits[i].w AS w, 'vector' AS arm, i + 1 AS rank, hits[i].s AS score
  UNION ALL
  CALL db.index.fulltext.queryNodes('work_text', $q) YIELD node, score
  WITH node AS w, score AS s WHERE w.year <= $year AND EXISTS { (w)-[:MENTIONS]->(t:Term) WHERE t.id IN $terms }
  WITH w, s ORDER BY s DESC, w.id ASC LIMIT 50
  WITH collect({w: w, s: s}) AS hits
  UNWIND range(0, size(hits) - 1) AS i
  RETURN hits[i].w AS w, 'text' AS arm, i + 1 AS rank, hits[i].s AS score
}
WITH w, sum(1.0 / (60 + rank)) AS rrf,
     min(CASE WHEN arm = 'vector' THEN rank END) AS vector_rank,
     max(CASE WHEN arm = 'vector' THEN score END) AS vector_score,
     min(CASE WHEN arm = 'text' THEN rank END) AS text_rank
MATCH (w)-[:MENTIONS]->(t:Term) WHERE t.id IN $terms
WITH w, rrf, vector_rank, vector_score, text_rank, collect(DISTINCT t.name) AS mentions
RETURN w.id AS id, w.title AS title, w.year AS year, w.doi AS doi, round(rrf, 6) AS rrf,
       vector_rank, round(vector_score, 4) AS vector_score, text_rank, mentions
ORDER BY rrf DESC, id ASC
LIMIT 20
