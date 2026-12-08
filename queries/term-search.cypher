// name: term-search
// params: $q (full-text query string, e.g. "raynaud")
// returns: id, name, kind, df, score: the 20 best matching terms (full-text index term_name).
CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score
RETURN node.id AS id, node.name AS name, node.kind AS kind, node.df AS df, score
ORDER BY score DESC, id ASC
LIMIT 20
