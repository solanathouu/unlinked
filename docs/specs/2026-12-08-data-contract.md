# Data contract (pipeline -> web, CLI, MCP)

Owner: orchestrator. Lanes must not change this file; ask the orchestrator.

## Runtime
- Node >= 22.18 runs `.ts` files natively (type stripping). No tsx, no ts-node, no build step for Node code. Use `import` with explicit `.ts` extensions, `erasableSyntaxOnly`-compatible TS (no enums, no namespaces, no parameter properties).
- Tests: `node --test` (built-in runner), files `**/*.test.ts`.
- Relate: `@relate/relate` 1.6.0 (Node, sync `conn.query(cypher, params)`), `@relate/relate-wasm` 1.6.0 (browser). Full-text works as `CREATE FULLTEXT INDEX term_name FOR (t:Term) ON EACH [t.name]` then `CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score`. The `SEARCH ... IN (INDEX ...)` clause form is not supported for full-text in 1.6.0.

## Graph model (identical in every store)
- `(:Work {id, title, year, doi})` id = OpenAlex short id (`W123`).
- `(:Term {id, name, kind})` kind in `mesh | title`. id = `mesh:D012034` or `title:<normalized lemma>`.
- `(:Work)-[:MENTIONS]->(:Term)`
- `(:Term)-[:CO_OCCURS {n, first_year, years}]->(:Term)` one undirected pair stored once with `from.id < to.id`. `years` = sorted list with one entry per co-mentioning work (duplicates allowed), so the count at year Y is `size([y IN r.years WHERE y <= $year])`.
- Time machine: "the graph as of 31 Dec Y" = filter `first_year <= $year` and recount `years`. Never mutate the store per year.

## Snapshot (one folder per case: `data/snapshots/<case-id>/`)
Loadable in the browser with `UNWIND $rows` batches (statement < 4 MB). Target < 8 MB per case uncompressed.
- `manifest.json`:
  `{ id, title, subtitle, a: {id, name}, c: {id, name} | null, cutoff_year, reveal_year | null, reveal_label | null, year_range: [min, max], counts: {works, terms, mentions, co_occurs}, built_at, command, source: "OpenAlex", notes: [] }`
- `nodes.jsonl`: one JSON per line, `{"label":"Term","id","name","kind","df"}` (df = works mentioning it inside the snapshot) or `{"label":"Work","id","title","year","doi"}`.
- `rels.jsonl`: `{"type":"MENTIONS","from":workId,"to":termId}` or `{"type":"CO_OCCURS","from":termId,"to":termId,"n","first_year","years":[...]}`.
- `rankings.json`: precomputed by Node, read as-is by the browser:
  ```
  { model: {name, version, trained_on, calibration}, by_year: { "<year>": {
      closed: [ {b: termId, name, score, rank, n_ab, n_bc} ],          // only when manifest.c is set
      open:   [ {c: termId, name, p, lo, hi, abstain, rank,
                 paths: [ {b: termId, name, n_ab, n_bc, wilson_ab: [lo,hi], wilson_bc: [lo,hi], fragile} ] } ]
  } } }
  ```
  `p` = calibrated probability that A-C co-occur within 5 years; `[lo, hi]` = 90% bootstrap interval; `abstain` = true when support is too weak (the UI shows "not enough evidence").
- Evidence: every CO_OCCURS edge shown in a path must have its supporting `Work` nodes (with title and year) and `MENTIONS` in the snapshot, capped at 12 works per edge (keep the earliest and the most recent). Abstracts are not shipped (most pre-1990 works lack one); evidence = title + year + DOI link.

## Named queries (`queries/*.cypher`)
One query per file, header comment with name, params and what it returns. The same text runs in the browser (WASM), the CLI and the MCP. Minimum set: `open-discovery.cypher` (A -> B -> C as of $year, C not linked to A), `closed-discovery.cypher` (B between $a and $c as of $year), `edge-evidence.cypher` (works behind a pair as of $year), `term-search.cypher` (full-text on Term.name).

## Approved extras (2026-12-08, after G1 v1)
- `Term`: `years` (works per year), `open_years`, `bg_df`, `idf`, `hub` (bool, degree cap hit), `first_year`.
- `CO_OCCURS`: `open_years` (years counted in the open-discovery corpus, which excludes the C literature to avoid leaking the answer).
- `Work`: `lits` (which literatures it was fetched for), `open` (bool, part of the open corpus).
- `rankings.json` open rows: `score`, `n_paths`. Wilson intervals are 95%.
- Size caps: < 8 MB per snapshot, < 40 MB of committed data in total.
- G1 v2 (2026-12-08): `Term.kind` may be `title` (id `title:<normalized phrase>`); `Term.mech` (bool) marks mechanism-like terms (MeSH tree categories, see docs/specs/2026-12-08-swanson-protocol.md); named queries filter B and C on `mech`.
- `.rl` stores are not committed: `node pipeline/cli.ts store` rebuilds them from the snapshots, no key needed.
- Evidence sentences (2026-12-08): `Work.sentence` (best abstract sentence naming both terms of a shown edge, else one) and `Work.sentence_terms` (list of strings `"start:end:termId"`, end exclusive; Relate properties cannot hold maps). `edge-evidence.cypher` returns both.
- `rankings.json.pair_by_year` (2026-12-08): the case's own (A, C) pair scored per year (cutoff minus 4 to reveal minus 1) with `p, lo, hi, abstain, reason` (`ok | wide_interval | not_eligible | already_linked`). "As of year Y" = works up to 31 Dec Y. Scores come from `eval/results/model-1985.json`, trained on another corpus: the UI labels them as model scores whose calibration was measured on the 1975 -> 1980 era test, not on the case corpus.
