# How Relate is used, in detail

<!-- Moved from the README on 2026-12-10 to keep it short; same text, links rebased. -->

## How Relate is used

**Graph model** (one store per case or per question, [data contract](../docs/specs/2026-12-08-data-contract.md)):

```
(:Work {id, title, year, doi, sentence, sentence_terms, embedding})-[:MENTIONS]->(:Term {id, name, kind, years, idf, hub, mech})
(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)      // years: one entry per co-mentioning paper
```

Indexes: full-text `term_name` and `work_text` (title, sentence), cosine vector index `work_embedding` (384 dimensions, all-MiniLM-L6-v2 computed offline, CLI and MCP only).

**One set of named queries, three runtimes, five agents.** Each query lives once in [`queries/`](../queries/) (`closed-discovery`, `closed-discovery-v2d`, `concordance`, `concordance-replay`, `open-discovery`, `edge-evidence`, `path-replay`, `terms-in-text`, `term-search`, `similar-works`, `hybrid-evidence`). The exact text runs in the browser worker (`@relate/relate-wasm`, rows loaded by `UNWIND` batches of 1000), in the CLI (`node bin/unlinked.js query <case> <name> k=v` prints rows and Cypher), over MCP, and as the agents' only tools: the page lists each one run, under **Show more**, with its parameters, row count and time.

**A store per question, in the tab.** [`core/multi-snapshot.ts`](../core/multi-snapshot.ts) turns 2 to 4 fetched literatures into one store and ranks bridges for every pair with the pipeline's own rules (method v2c) to choose the edges and evidence works the store keeps; the agents then rank in Relate with `closed-discovery-v2d` (v2c plus the generic-bridge filter). With two literatures it ranks exactly like the evaluated live mode ([`core/live-snapshot.ts`](../core/live-snapshot.ts)); `core/multi-snapshot.test.ts` checks that on the cached fish oil and Raynaud literatures (it needs the local OpenAlex cache `data/raw/`, which is not committed: in CI and in a fresh clone the test is skipped).

**The time machine is a filter, not a copy per year** ([`closed-discovery.cypher`](../queries/closed-discovery.cypher)):

```cypher
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
```

**Link metrics in Cypher, since Relate has no GDS** ([`features.cypher`](../eval/queries/features.cypher)): common neighbours, Adamic-Adar and preferential attachment as of a year.

```cypher
WITH a, c, count(b) AS cn, sum(CASE WHEN b IS NULL THEN 0.0 ELSE 1.0 / log(degB) END) AS aa
RETURN cn, aa,
  COUNT { (a)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } *
  COUNT { (c)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } AS pa
```

`npm run eval` loads the benchmark graph (440,497 `CO_OCCURS` edges) into Relate in 7.8 s and recomputes these features for 200 test pairs in 8.8 s: 0 mismatches with TypeScript, largest difference 4.97e-14.

**Hybrid search in one statement** ([`hybrid-evidence.cypher`](../queries/hybrid-evidence.cypher)): a vector arm (its 400 nearest works, then filtered by the graph: published by `$year`, mentioning a case term) and a full-text arm with the same filter, fused by reciprocal rank (k = 60):

```cypher
CALL () {
  WITH $vector AS v WHERE v IS NOT NULL
  MATCH (w:Work) SEARCH w IN (VECTOR INDEX work_embedding FOR v LIMIT 400) SCORE AS s
  ...
  UNION ALL
  CALL db.index.fulltext.queryNodes('work_text', $q) YIELD node, score
  ...
}
WITH w, sum(1.0 / (60 + rank)) AS rrf, ...
```

**Read-only MCP.** `npm run mcp:smoke` (JSON-RPC over stdio, run in CI on the pinned Relate CLI) checks that the only tools are `read_cypher` and `get_schema`, that the exact text of `closed-discovery.cypher` and `similar-works.cypher` returns the same rows as the Node client, and that `write_cypher` and a `SET` through `read_cypher` are refused. Measured: 0.25 s.

**Cypher and TypeScript must agree.** Every snapshot build ranks twice, in TypeScript and in Cypher on the Relate store, and compares the closed top 30, the open top 50, their paths and the edge evidence: equal on every case (`replay.json`, `cypher_check`).

### Notes for the Relate team (learned on 1.6.0)

- Vector scores are cosine mapped to [0, 1], `(1 + cos) / 2`: unrelated texts score about 0.5, not 0.
- `SEARCH ... IN (VECTOR INDEX ...)` works, with a stored property as query vector; the same form is not supported for full-text, where `db.index.fulltext.queryNodes` works (multi-property included).
- Properties cannot hold maps: term offsets are stored as `"start:end:termId"` strings.
- Parameters have a size budget (one `UNWIND` of 2,954 vectors of 384 floats was refused; batches of 1000 pass), and statements stay under 4 MB the same way.
- `relate serve --mcp --read-only` exposes no write tool and refuses `SET` ("Only MATCH queries are allowed for read-query"), while read queries starting with `CALL` pass.
- In the browser, a second tab cannot open the same OPFS store; the worker falls back to memory. `free()` releases the OPFS handles before reopening.
