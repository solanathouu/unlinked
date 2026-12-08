// name: edge-evidence
// params: $from (Term id), $to (Term id), $year (int)
// returns: the works that mention both terms, published up to $year:
//   id, title, year, doi
// Web fixture copy: the repository's queries/edge-evidence.cypher takes precedence.
MATCH (x:Term {id: $from})<-[:MENTIONS]-(w:Work)-[:MENTIONS]->(y:Term {id: $to})
WHERE w.year <= $year
RETURN w.id AS id, w.title AS title, w.year AS year, w.doi AS doi
ORDER BY year, id
