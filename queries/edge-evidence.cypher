// name: edge-evidence
// params: $from (Term id), $to (Term id), $year (integer)
// returns: id, title, year, doi, sentence, sentence_terms: the works that mention both terms up
//   to $year, oldest first, at most 12 (in a browser snapshot only the shipped evidence works
//   exist). sentence = the abstract sentence naming both terms of a shown edge (else one), or
//   null; sentence_terms = ["start:end:termId", ...] offsets in the sentence, end exclusive.
MATCH (x:Term {id: $from})<-[:MENTIONS]-(w:Work)-[:MENTIONS]->(y:Term {id: $to})
WHERE w.year <= $year
RETURN w.id AS id, w.title AS title, w.year AS year, w.doi AS doi,
       w.sentence AS sentence, w.sentence_terms AS sentence_terms
ORDER BY year ASC, id ASC
LIMIT 12
