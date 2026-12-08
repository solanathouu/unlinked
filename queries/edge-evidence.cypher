// name: edge-evidence
// params: $from (Term id), $to (Term id), $year (integer)
// returns: id, title, year, doi: the works that mention both terms up to $year,
//   oldest first, at most 12 (in a browser snapshot only the shipped evidence works exist).
MATCH (x:Term {id: $from})<-[:MENTIONS]-(w:Work)-[:MENTIONS]->(y:Term {id: $to})
WHERE w.year <= $year
RETURN w.id AS id, w.title AS title, w.year AS year, w.doi AS doi
ORDER BY year ASC, id ASC
LIMIT 12
