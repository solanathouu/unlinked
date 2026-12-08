// name: similar-works
// params: $id (Work id, e.g. "W2087035995"), $year (integer, the graph as of 31 Dec $year)
// returns: id, title, year, doi, score: the 10 works published up to $year whose stored embedding
//   (all-MiniLM-L6-v2 of title and evidence sentence) is closest to the embedding of work $id.
// Needs no model: the query vector is the stored Work.embedding of $id. Relate reports cosine
// mapped to [0, 1]: score = (1 + cos) / 2, so unrelated works score about 0.5, not 0.
MATCH (q:Work {id: $id})
MATCH (w:Work)
SEARCH w IN (VECTOR INDEX work_embedding FOR q.embedding LIMIT 200) SCORE AS score
WITH q, w, score WHERE w <> q AND w.year <= $year
RETURN w.id AS id, w.title AS title, w.year AS year, w.doi AS doi, round(score, 4) AS score
ORDER BY score DESC, id ASC
LIMIT 10
