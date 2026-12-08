// name: term-search
// params: $q (string, full-text query on Term.name)
// returns: id, name, kind, df, score (best first)
// Web fixture copy: the repository's queries/term-search.cypher takes precedence.
CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score
RETURN node.id AS id, node.name AS name, node.kind AS kind, node.df AS df, score
ORDER BY score DESC
LIMIT 20
