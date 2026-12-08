---
name: unlinked
description: Query the Unlinked literature graph (Swanson's literature-based discovery on a Relate store built from OpenAlex) through the read-only Relate MCP server. Use when asked which concepts bridge two medical literatures, what was known as of a given year, or to show the works behind a link.
---

# Unlinked graph over MCP

The MCP server `unlinked` (`.mcp.json`) is `relate serve --mcp stdio --database data/<case>.rl --read-only`.
Tools: `read_cypher` (statement, parameters, timeout_seconds) and `get_schema`. There is no write tool, and
`read_cypher` rejects writes. If the store is missing, build it first: `node bin/unlinked.js store` (about 1 s
per case, no key, no network).

## Schema

- `(:Term {id, name, kind, df, years, first_year, idf, hub, mech})`: a MeSH descriptor (`mesh:D011928`) or a
  title phrase (`title:blood flow`). `years` has one entry per work mentioning the term. `hub` terms are too
  common to be bridges; `mech` marks mechanism-like MeSH terms (the only ones ranked as bridges).
- `(:Work {id, title, year, doi, sentence, embedding})`, `(:Work)-[:MENTIONS]->(:Term)`. `embedding`: 384 floats
  (all-MiniLM-L6-v2 of title + sentence), vector index `work_embedding`; full-text index `work_text`.
- `(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)`: stored once per pair, match it undirected.
  `years` has one entry per work mentioning both terms.

## Cases (one store each)

| case | A | C | cutoff |
|---|---|---|---|
| raynaud-fish-oil | mesh:D011928 Raynaud Disease | mesh:D005395 Fish Oils | 1985 |
| migraine-magnesium | mesh:D008881 Migraine Disorders | mesh:D008274 Magnesium | 1987 |
| somatomedin-arginine | mesh:D007334 Insulin-Like Growth Factor I | mesh:D001120 Arginine | 1989 |

## Named queries

Read the file and pass its exact text as `statement`, with `parameters`. Do not paraphrase the Cypher: the
same text runs in the browser app and in `node bin/unlinked.js query`, so answers can be checked.

- `queries/term-search.cypher` `{q}`: find term ids by name (full-text). Start here when given a name.
- `queries/closed-discovery.cypher` `{a, c, year}`: top 30 bridges B between A and C, with `n_ab`, `n_bc`.
- `queries/open-discovery.cypher` `{a, year}`: top 50 terms C never linked to A by `year`, with their paths.
- `queries/edge-evidence.cypher` `{from, to, year}`: up to 12 works (title, year, DOI) behind a pair.
- `queries/similar-works.cypher` `{id, year}`: the 10 works up to `year` whose stored embedding is closest to
  work `id` (vector index, no model needed). Scores are cosine mapped to [0, 1]: unrelated is about 0.5.
- `queries/hybrid-evidence.cypher` `{vector, q, terms, year}`: works up to `year` mentioning one of `terms`, vector
  + full-text fused by rank. Over MCP you have no embedding model: pass `vector: null` (full-text only).

## Time machine

"As of year Y" means the graph on 31 Dec Y: keep edges with `r.first_year <= $year` and count
`size([y IN r.years WHERE y <= $year])`, never `r.n` (every year in the store, including after the cutoff). Use the case cutoff unless asked.

## Honesty rules

- Every claim cites its numbers and years: "Blood Viscosity: 38 works with Raynaud Disease and 2 with Fish
  Oils up to 1985". Say which query produced them.
- Never say two terms were linked before the cutoff unless `CO_OCCURS.first_year <= cutoff`. A bridge is a
  hypothesis supported by co-occurrence counts, not a proven mechanism.
- Empty evidence in a compact store is not absence of a link: the snapshot ships at most 12 works per shown
  edge. Use the `CO_OCCURS` counts for strength, `edge-evidence` for examples.
- The corpus is PubMed-indexed works from OpenAlex; terms come from MeSH descriptors and titles, not abstracts.
  Say "not in this graph" rather than "does not exist".
