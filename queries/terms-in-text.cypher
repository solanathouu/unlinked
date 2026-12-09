// name: terms-in-text
// params: $text (string, e.g. one sentence of an LLM brief)
// returns: id, name: the mechanism-like MeSH terms (Term.mech, not hubs, name of 4+ characters)
//   whose name, or its singular when it ends in "s", appears in $text (case-insensitive substring;
//   the caller applies word boundaries). Used by the brief verifier: a concept named in a sentence
//   must belong to the paths or works the sentence cites.
//   MeSH only: on a keyword graph (questions outside medicine) it returns no rows, by design for now.
MATCH (t:Term)
WHERE t.kind = 'mesh' AND t.mech = true AND NOT t.hub AND size(t.name) >= 4
  AND toLower($text) CONTAINS toLower(CASE WHEN t.name ENDS WITH 's' AND size(t.name) > 4 THEN left(t.name, size(t.name) - 1) ELSE t.name END)
RETURN t.id AS id, t.name AS name
ORDER BY size(t.name) DESC, id ASC
