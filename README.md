# Unlinked

**Find the bridge between two scientific literatures that never cite each other, on a Relate graph, and prove it on history: frozen at 1985, it ranks the mechanism Don Swanson used to link fish oil to Raynaud's disease, years before the trial.**

Live demo, nothing to install: **https://solanathouu.github.io/unlinked/** (the app itself: [/unlinked/app/](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985))

[![Unlinked landing page: two literatures printed as dots, one paper per dot](docs/img/landing.jpg)](https://solanathouu.github.io/unlinked/)

[![The app as of 31 Dec 1985: Raynaud Disease (A) and Fish Oils (C), ranked bridges, papers behind each edge, model score with its interval, time machine](docs/img/app-1985.jpg)](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985)

The app above runs **Relate 1.6.0 compiled to WebAssembly in a worker of your tab**: every count on screen is a named Cypher query you can open and re-run, and the slider at the bottom is the time machine.

## Try it in under a minute

| Way | What you do | What you get |
|---|---|---|
| **1. Browser** | Open https://solanathouu.github.io/unlinked/ and press "Replay the fish oil discovery" | The graph as of 31 Dec 1985 in Relate WASM, bridges, the papers and sentences behind every edge, the Cypher behind every count, Play the years to 1989. No key, no install. |
| **2. One command** | `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` | The same replay in your terminal from the committed snapshot, with the Cypher vs TypeScript check. Measured: 14.7 s wall clock with an empty npm cache, 79 MB npx install ([docs/run-times.md](docs/run-times.md)). No key, no network beyond npm. |
| **3. MCP in Claude Code** | see below | Your assistant queries the same graph through `relate serve --mcp --read-only`, with the same named queries. |

Needs Node >= 22.18 for ways 2 and 3 (`.ts` runs natively, no build step; measured on Node 26.0). Way 3 also needs the Relate CLI 1.6.0 on your PATH (https://relatedb.ai).

```bash
npx -y github:solanathouu/unlinked mcp raynaud-fish-oil
```

This builds the store `raynaud-fish-oil.rl` from the snapshot (about a second, no key) and prints the exact `claude mcp add unlinked -- relate serve --mcp stdio --database "<absolute path>" --read-only` line for your machine. Paste it, start `claude`, and ask:

> Which bridges link Raynaud disease and fish oil as of 1985? Use the named queries.

From a clone it is shorter: `node bin/unlinked.js store`, then start `claude` in the repository and approve the server `unlinked` that `.mcp.json` already declares. Details and a Claude Desktop config: [docs/mcp.md](docs/mcp.md). The project skill [.claude/skills/unlinked/SKILL.md](.claude/skills/unlinked/SKILL.md) gives the agent the schema, the queries and the honesty rules.

Other commands, all offline on the committed snapshots:

```bash
npx -y github:solanathouu/unlinked swanson                     # all 3 cases
npx -y github:solanathouu/unlinked query raynaud-fish-oil closed-discovery a=mesh:D011928 c=mesh:D005395 year=1985
npx -y github:solanathouu/unlinked search raynaud-fish-oil "fish oil blood viscosity"
npx -y github:solanathouu/unlinked brief raynaud-fish-oil 1985  # template brief; Claude when ANTHROPIC_API_KEY is set
```

## What it does

In 1986 the information scientist Don Swanson noticed that two medical literatures never cited each other. Papers on Raynaud's disease said the patients had high blood viscosity, platelet aggregation and vascular reactivity; separate papers on dietary fish oil said it lowers blood viscosity and platelet aggregation. Nobody had put the two together: the link was "undiscovered public knowledge" (Swanson, Perspect Biol Med 1986). Three years later, in 1989, DiGiacomo, Kremer and Shah published a double-blind trial of fish oil in Raynaud's phenomenon (Am J Med). This is the A, B, C model of literature-based discovery: A and C are never linked, but both are linked to the same B terms.

Unlinked does this on a graph you can audit. It builds, from OpenAlex, a Relate graph of papers and the medical concepts they mention (MeSH descriptors and title phrases), with every co-mention dated. Then, for any year:

- **closed discovery**: given A and C, rank the bridge terms B, with the counts, 95% Wilson intervals and the actual papers and abstract sentences behind each edge;
- **open discovery**: given A only, rank the terms C never linked to A, through their B paths;
- **a model score** for the pair, a calibrated probability that A and C get printed together within 5 years, with a 90% interval, or an abstention when the evidence is too thin;
- **a verified brief** (optional, with your own Anthropic key): Claude writes a few sentences, every sentence cites a path, and every path, number, year and concept is replayed in Cypher; a sentence that fails is shown struck, never as a fact.

### What it showed on Swanson's case, and what it did not

Every figure below comes from a committed file; the file is named next to it.

- **Closed discovery works on the development case.** With the literature frozen at 31 Dec 1985, Blood Viscosity is the number 2 bridge between Raynaud Disease and Fish Oils (38 papers with Raynaud, 2 with fish oil up to 1985) and Platelet Aggregation number 10. Recall at 10 of Swanson's three bridges: 0.667, against 0.333 for the count baseline (`data/swanson-v2-summary.json`). The third bridge, vascular reactivity, is not ranked.
- **The model score rose before the discovery.** The era model gives the Raynaud and fish oil pair 0.052 in 1981 and 0.129 in 1985, 90% interval 0.098 to 0.170 (`data/snapshots/raynaud-fish-oil/rankings.json`, `pair_by_year`). Caveat, said plainly: that model was trained on another literature (vascular, 1966 to 1985), its calibration was measured on that literature's 1975 to 1980 era test (mean predicted over observed 1.18), not on this case, and our transfer test shows probabilities do not carry over between corpora (below). Read 0.129 as a model score, not as a measured probability.
- **What happened next**: in 1986 Swanson's own paper is the first work in the graph that names both; in 1989 the DiGiacomo trial follows. Press Play in the app to watch the years go by.

Failures, said plainly:

- **Open discovery does not reach fish oil.** Starting from Raynaud alone, fish oil is not even a candidate as of 1985: the open corpus (papers reached through A and its B terms, never through the C literature, so the answer cannot leak) holds 0 fish oil papers by then (`replay.json`, `replay-v2.variants.v2c.open.targets`). By the fallback written before the run, the demo is closed discovery plus the time machine, which is Swanson's own framing. The evidence for open discovery is the temporal benchmark below, not this case.
- **Gate G1 v1 failed.** The first pre-registered method (MeSH only, B literatures sampled at 400 papers) put only 2 of Swanson's 3 bridges in the top 10 (Blood Viscosity number 3, Blood Platelets number 10) against a target of 3. It is frozen as `replay-v1` and never overwritten. Method v2 (title phrases, complete B literatures, a mechanism-only restriction) was declared in a protocol before any v2 result, chosen on this development case, then frozen; it still finds 2 of 3.
- **The held-out margin is thin.** On the two held-out Swanson cases (magnesium and migraine, 1987; arginine and somatomedin C, 1989), median recall at 10 is 0.341 against 0.295 for the count baseline: gate G1 v2 passes, carried by migraine alone (0.182 vs 0.091, with Serotonin number 2 and Seizures number 5 among 11 published bridges); somatomedin is a tie. The unfrozen v2 would have done better on migraine (0.273). In both held-out cases C was already linked to A before the cutoff (1973, and from 1977), so they cannot test open discovery. A fourth case (estrogen and Alzheimer) is defined but not run (OpenAlex cost cap); two were dropped because their bridge lists could not be verified.
- **On the hard benchmark set, plain vector similarity beats us**: ROC AUC 0.794 for TF-IDF cosine against 0.737 for Unlinked when popularity is matched.
- **Probabilities do not transfer across corpora**: the headache model is 11.7 times too confident on a vascular literature, even though its ranking transfers.
- **The prior-shift correction fails in the 1980 era** (ratio 1.18 without, 0.13 with), so it is off by default everywhere.

## How Relate is used

Relate is the engine of every number Unlinked shows, in the browser, in the CLI and over MCP. There is no other database and no server.

### The graph model

```
(:Work {id, title, year, doi, sentence, sentence_terms, embedding})
(:Term {id, name, kind: mesh|title, df, years, first_year, idf, hub, mech})
(:Work)-[:MENTIONS]->(:Term)
(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)     // one per pair, matched undirected
```

`CO_OCCURS.years` holds one entry per co-mentioning paper, so the strength of any edge at any year is a list filter. Indexes: full-text `term_name` on `Term.name` and `work_text` on `Work.title, Work.sentence`; vector `work_embedding` (cosine, 384 dimensions) on `Work.embedding`. Contract: [docs/specs/2026-12-08-data-contract.md](docs/specs/2026-12-08-data-contract.md).

| Case | Cutoff | Works | Terms | MENTIONS | CO_OCCURS |
|---|---|---|---|---|---|
| raynaud-fish-oil (development) | 1985 | 2,954 | 2,182 | 10,338 | 8,302 |
| migraine-magnesium (held-out) | 1987 | 3,182 | 3,436 | 9,351 | 10,407 |
| somatomedin-arginine (held-out) | 1989 | 3,884 | 3,457 | 13,772 | 15,927 |

(counts from `data/snapshots/<case>/manifest.json`)

### One set of named queries, three runtimes

Every query lives once in [`queries/*.cypher`](queries/), with a header that names its parameters and its output. The exact same text runs in:

1. **the browser**: `@relate/relate-wasm` 1.6.0 in a dedicated Web Worker ([web/src/graph.worker.ts](web/src/graph.worker.ts)). The snapshot (JSONL) is loaded with `UNWIND $rows` batches of 1000; a background worker writes an OPFS copy so the next visit reopens the store instead of downloading it. Measured on the deployed site in a fresh browser context: landing ready in 0.27 to 0.49 s, app ready 3.1 to 4.1 s after the call to action, of which the Relate WASM load is 1.1 to 1.9 s ([docs/run-times.md](docs/run-times.md)). The "Code" tab and the query header show the Cypher behind each panel.
2. **the Node CLI**: `@relate/relate` 1.6.0 on a `.rl` file rebuilt from the committed snapshot in 1.3 to 1.9 s per case (`node bin/unlinked.js query <case> <name> k=v` prints the rows on stdout and the Cypher on stderr).
3. **MCP**: the Relate CLI's own server, `relate serve --mcp stdio --database data/<case>.rl --read-only`, which exposes only `get_schema` and `read_cypher`. The agent is told to pass the file's exact text as the statement, so its answers can be checked against the app.

| Query | Params | Used for |
|---|---|---|
| `closed-discovery` | `a, c, year` | top 30 bridges B between A and C |
| `open-discovery` | `a, year` | top 50 C never linked to A, with their paths |
| `edge-evidence` | `from, to, year` | papers and sentences behind one edge |
| `path-replay` | `a, b, c, year` | the counts behind one A, B, C path (brief verifier) |
| `terms-in-text` | `text` | mechanism concepts named in a sentence (brief verifier) |
| `term-search` | `q` | full-text on term names |
| `similar-works` | `id, year` | vector neighbours of a paper (no model needed) |
| `hybrid-evidence` | `vector, q, terms, year` | vector + full-text fused by reciprocal rank |

### The time machine is a Cypher filter, not a copy per year

There is one store per case. "The graph as of 31 Dec Y" keeps the edges first seen by Y and recounts their `years` list; nothing is mutated or duplicated per year. From [`queries/closed-discovery.cypher`](queries/closed-discovery.cypher):

```cypher
MATCH (a:Term {id: $a}), (c:Term {id: $c})
WITH a, c, size([y IN a.years WHERE y <= $year]) AS df_a, size([y IN c.years WHERE y <= $year]) AS df_c
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
WHERE n_ab >= 2 AND n_bc >= 2
```

Moving the slider in the app re-runs this with a new `$year` in the worker.

### Link metrics written in Cypher (there is no GDS)

Relate has no graph data science library, so the classic link-prediction features are Cypher. [`eval/queries/features.cypher`](eval/queries/features.cypher) computes common neighbours, Adamic-Adar and preferential attachment as of a year with `COUNT {}` subqueries:

```cypher
OPTIONAL MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year
WITH a, c, b,
  CASE WHEN b IS NULL THEN 0 ELSE COUNT { (b)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } END AS degB
WITH a, c, count(b) AS cn, sum(CASE WHEN b IS NULL THEN 0.0 ELSE 1.0 / log(degB) END) AS aa
RETURN cn, aa,
  COUNT { (a)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } *
  COUNT { (c)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } AS pa
```

The benchmark computes its features in TypeScript, then `npm run eval` loads the co-occurrence graph (4,875 terms, 440,497 `CO_OCCURS` edges with their `years` lists) into a Relate 1.6.0 store in 7.5 s and recomputes the features in Cypher for 200 test pairs in 8.7 s: **0 mismatches**, largest Adamic-Adar difference 4.97e-14 (`eval/results/REPORT.md`, "It really runs on Relate").

### Vector + full-text hybrid search, fused in one query

Each snapshot ships all-MiniLM-L6-v2 embeddings of every paper (int8 with one scale per vector, computed offline); the store builder loads them as `vector(..., 384, FLOAT32)` with a cosine vector index. [`queries/hybrid-evidence.cypher`](queries/hybrid-evidence.cypher) runs both arms inside one `CALL () { ... UNION ALL ... }`, each graph-filtered first (published by `$year`, mentioning one of the case terms), then fuses them by reciprocal rank (k = 60):

```cypher
CALL () {
  WITH $vector AS v WHERE v IS NOT NULL
  MATCH (w:Work)
  SEARCH w IN (VECTOR INDEX work_embedding FOR v LIMIT 400) SCORE AS s
  WITH w, s WHERE w.year <= $year AND EXISTS { (w)-[:MENTIONS]->(t:Term) WHERE t.id IN $terms }
  ...
  UNION ALL
  CALL db.index.fulltext.queryNodes('work_text', $q) YIELD node, score
  ...
}
WITH w, sum(1.0 / (60 + rank)) AS rrf, ...
```

`similar-works` takes its query vector from the stored `q.embedding`, so it runs over MCP with no model at all. The CLI `search` embeds your question with the same model when it is installed (a devDependency) and falls back to the full-text arm under `npx`. The browser ships no vectors (weight), only the full-text indexes.

### Read-only MCP

`npm run mcp:smoke` ([mcp/smoke.ts](mcp/smoke.ts), no client library, JSON-RPC over stdio) starts the server and checks that the tools are `read_cypher` and `get_schema` only, that `get_schema` reports Term, Work, CO_OCCURS and MENTIONS, that `read_cypher` on the exact text of `closed-discovery.cypher` and `similar-works.cypher` returns the same rows as the Node client on the same store, and that both `write_cypher` and a `SET` sent through `read_cypher` are refused. Measured: 0.25 s.

### Cypher and TypeScript must agree

The ranking is computed twice, once in TypeScript on the in-memory graph and once in Cypher on the Relate store, and every build compares them (`replay.json`, `replay-v2.cypher_check`):

| Case | Closed top 30 | Open top 50 | Open paths compared | Edge evidence |
|---|---|---|---|---|
| raynaud-fish-oil | equal | equal | 239, equal | equal |
| migraine-magnesium | equal | equal | 129, equal | equal |
| somatomedin-arginine | equal | equal | 133, equal | equal |

Plus the 200-pair feature check above, and the brief verifier, which replays every sentence an LLM writes with `path-replay`, `edge-evidence` and `terms-in-text`.

### Notes for the Relate team (what we learned on 1.6.0)

- Vector scores come back as cosine mapped to [0, 1], `(1 + cos) / 2`: unrelated texts score about 0.5, not 0. Worth a line in the docs; our query headers say it.
- `SEARCH w IN (VECTOR INDEX ...)` works, and the query vector can be a stored property (`FOR q.embedding`). For full-text the `SEARCH ... IN (INDEX ...)` form is not supported in 1.6.0: `CALL db.index.fulltext.queryNodes` works, including multi-property indexes.
- Properties cannot hold maps, so term offsets in a sentence are stored as a list of `"start:end:termId"` strings.
- Parameter size has a budget: one `UNWIND` of 2,954 vectors of 384 floats was refused; batches of 1000 pass. Statements are kept far below the 4 MB limit the same way.
- `CALL () { ... UNION ALL ... }` scoped subqueries made reciprocal rank fusion a single statement, identical in Node, WASM and MCP.
- `relate serve --mcp --read-only` is exactly what an MCP demo needs: no write tool at all, and `read_cypher` refuses a `SET` ("Only MATCH queries are allowed for read-query") while still accepting read queries that start with `CALL`.
- In the browser, OPFS gives a persistent store per tab; a second tab gets a lock error, so the worker falls back to an in-memory store. Calling `free()` before reopening a case releases the OPFS handles.
- With no GDS, `COUNT {}` subqueries were enough for neighbourhood link metrics on 440,497 edges.

## Evaluation

Every number in this section is read from [`eval/results/scoreboard.json`](eval/results/scoreboard.json) (built from the result files by `npm run eval -- report`) or [`data/swanson-v2-summary.json`](data/swanson-v2-summary.json). Intervals are 95% bootstrap intervals, 1000 resamples, seed 20261208. The full report, with every table and every failure, is [`eval/results/REPORT.md`](eval/results/REPORT.md).

### Protocol before results

The rules were committed before the results they govern, and each amendment says when it was written. Check with `git log`:

| Protocol commit | What it fixed in advance | First results commit |
|---|---|---|
| `e1b3f27` | eval protocol: corpus, labels, baselines, metrics, abstention rule | `3f0d0a0` |
| `4405fbe` | amendment A1 (logit-scale intervals; post hoc variant labelled as such) | `3f0d0a0` |
| `d63c952` | Swanson replay protocol v2 and its freezing rule, after v1 failed | `c7759a8` |
| `e7bfe3f` | held-out Swanson cases and their bridge lists | `03ff65f` |
| `28cff55` | amendments A2 (prior shift), A3 (transfer), A4 (cutoff 2010) | `b679b7f` |
| `4bbe6d7` | amendment A5 (era-matched model for the Swanson cases) | `16550f6` |
| `89eb878` | amendment v3 and its cost guard (v3 not run: over the cap) | none |

Protocols: [eval](docs/specs/2026-12-08-eval-protocol.md), [Swanson replay](docs/specs/2026-12-08-swanson-protocol.md).

### Temporal benchmark: can a frozen graph predict the next links?

The design of AGATHA and Science4Cast: build the MeSH co-occurrence graph strictly before a cutoff, label the pairs that get co-mentioned (by at least 2 papers) in the next five years. Main setting: 70,285 headache, pain and peripheral nerve papers from OpenAlex, graph to 2014, links 2015 to 2019: 4,980 positives out of 11,492,207 never-linked candidate pairs (0.04%). Model: logistic regression on path and neighbourhood features, Platt-calibrated on a validation split. Baselines are scored on exactly the same pairs.

| Scorer (test, cutoff 2015) | ROC AUC | PR AUC | Hard set ROC AUC | Open discovery MRR | Hit@10 |
|---|---|---|---|---|---|
| **Unlinked** | **0.946** [0.944, 0.949] | **0.0164** [0.0150, 0.0190] | 0.737 [0.727, 0.746] | **0.186** [0.155, 0.220] | **0.387** [0.330, 0.447] |
| Preferential attachment | 0.886 [0.881, 0.890] | 0.0073 [0.0066, 0.0083] | 0.538 [0.527, 0.549] | 0.108 [0.083, 0.136] | 0.247 [0.200, 0.293] |
| Common neighbours | 0.924 [0.920, 0.927] | 0.0104 [0.0095, 0.0119] | 0.627 [0.617, 0.637] | 0.147 [0.119, 0.175] | 0.303 [0.250, 0.360] |
| Adamic-Adar | 0.927 [0.924, 0.931] | 0.0109 [0.0100, 0.0125] | 0.636 [0.625, 0.645] | 0.157 [0.127, 0.187] | 0.313 [0.260, 0.370] |
| Vector similarity (TF-IDF cosine) | 0.909 [0.905, 0.913] | 0.0081 [0.0075, 0.0106] | **0.794** [0.786, 0.803] | 0.151 [0.123, 0.181] | 0.313 [0.260, 0.370] |
| Ablation: no path features | 0.888 [0.883, 0.893] | 0.0076 [0.0070, 0.0088] | 0.545 [0.533, 0.556] | 0.108 [0.083, 0.136] | 0.247 [0.200, 0.293] |

JSON: `settings.main_T2015.scorers.<scorer>.<metric>`. Reproduce: `npm run eval`.

- Unlinked minus preferential attachment, paired: ROC AUC 0.061 [0.057, 0.065] (`settings.main_T2015.diff_vs_pa.full.roc_auc`). Preferential attachment alone is already near the 0.9 reported in Science4Cast, which is why it is the baseline to beat.
- For 39% of source concepts, a real future link is in Unlinked's top 10; preferential attachment: 25% (claims `main_hit10`, `main_hit10_pa`).
- **Where we lose**: on the hard set (each positive paired with a degree-matched swap negative, so popularity carries no signal), vector similarity wins: Unlinked minus cosine is -0.057 [-0.065, -0.049]. A post hoc variant that adds the cosine as a feature scores 0.949 overall and 0.744 on the hard set, still below cosine; it was defined after the first test run, so it is reported, not shipped.

### The same test in three other settings

| Setting | Unlinked ROC AUC | Preferential attachment | Hard set: Unlinked vs cosine | Predicted / observed rate |
|---|---|---|---|---|
| Robustness: same corpus, graph to 2009, links 2010 to 2014 | 0.946 [0.944, 0.948] | 0.887 [0.883, 0.891] | 0.737 vs 0.789 | 3.39 |
| Transfer: headache model applied as is to a vascular and platelet literature | 0.937 [0.936, 0.939] | 0.894 [0.891, 0.896] | 0.694 vs 0.762 | 11.68 |
| Transfer: same model trained on that vascular literature | 0.940 [0.938, 0.942] | 0.894 [0.891, 0.896] | 0.718 vs 0.762 | 2.43 |
| Swanson era: vascular literature, graph 1966 to 1979, links 1980 to 1984 | 0.877 [0.872, 0.882] | 0.808 [0.802, 0.814] | 0.664 vs 0.725 | 1.18 |

JSON: `settings.robustness_T2010`, `settings.transfer_vascular`, `settings.era_1980`. Reproduce: `npm run eval -- robustness`, `npm run eval -- transfer`, `npm run eval -- era`.

Reading: the ranking holds across cutoffs, corpora and eras and beats every baseline on the natural sets; it loses to vector similarity on every hard set; the headache model ranks the vascular literature within 0.003 of a model trained there, but its probabilities are 11.7 times too high, so they are never shown on the Swanson cases. Those use the era model (`eval/results/model-1985.json`, trained on the graph before 1980), whose own test is the era row.

### Calibration and abstention

- Calibrated at the 2010 cutoff, the probabilities are 2.49 times too high on the 2015 test, because the base rate of new links fell from 1.01e-3 to 4.33e-4 between cutoffs. A prior-shift correction using only pre-2015 data brings the ratio to 0.97 (amendment A2). The same correction fails on the era test (1.18 without, 0.13 with), probably because its earliest point rests on 4 years of graph, so it is **off by default**.
- Per pair, a 90% interval comes from 50 bootstrap replicates with refit. The pre-registered abstention rule (absolute interval width) **failed**: it kept only 3,192 of 4,980 positives, dropping the best candidates. The amended rule (logit-scale width, threshold 2.49 chosen on validation) keeps 81.8% of the pairs and 4,895 positives at ROC AUC 0.941. That is the rule the app uses to say "not enough evidence".

### Swanson replays (closed discovery, frozen method v2c)

| Case | Role | Swanson bridges | Recall@10 | Count baseline | Bridges found in the top 10 |
|---|---|---|---|---|---|
| Fish oil / Raynaud, 1985 | development | 3 | 0.667 | 0.333 | Blood Viscosity #2, Platelet Aggregation #10 |
| Magnesium / migraine, 1987 | held-out | 11 | 0.182 | 0.091 | Serotonin #2, Seizures (epilepsy) #5 |
| Arginine / somatomedin C, 1989 | held-out | 2 | 0.5 | 0.5 | Growth Hormone #2 |

Gate G1 v2 (median held-out recall@10 above the count baseline and at least 0.25): 0.341 vs 0.295, passed on two cases. Reproduce: `npm run swanson`, then `node pipeline/cli.ts summary`.

### Verified brief (gate G4)

`node eval/brief.ts` asks Claude for a short brief on each case at its cutoff and replays every sentence on the Relate store (`eval/results/brief-g4.json`):

| Model | Runs | Sentences | Verified | Raw support rate |
|---|---|---|---|---|
| claude-haiku-5-5 | 9 | 53 | 49 | 92.5% |
| claude-sonnet-5-5 | 1 | 6 | 5 | 83.3% |
| template brief, no key | 15 case-years | 90 | 90 | 100% |

Struck sentences are shown struck with the reason, so 100% of the sentences displayed as facts are verified. Limit: the checks are mechanical (paths, works, numbers, years, concept names); they do not judge whether the wording is entailed by the evidence.

## Architecture

```mermaid
flowchart LR
  OA[OpenAlex API<br/>PubMed-indexed works, MeSH] -->|npm run build:data<br/>key + cost caps| P[pipeline/<br/>terms, graph, rankings,<br/>evidence sentences, embeddings]
  MT[NLM MeSH tree] --> P
  P --> S[(data/snapshots/case/<br/>JSONL + manifest + rankings<br/>committed)]
  S -->|UNWIND batches| W[Browser: Relate WASM<br/>in a Web Worker, OPFS cache]
  S -->|node bin/unlinked.js store| R[(data/case.rl<br/>Relate store)]
  Q[queries/*.cypher<br/>named queries] --> W
  Q --> C[CLI: npx github:solanathouu/unlinked]
  Q --> M[relate serve --mcp<br/>--read-only]
  R --> C
  R --> M
  M --> CC[Claude Code / any MCP client]
  E[eval/<br/>temporal benchmark] -->|npm run eval| ER[(eval/results/*.json<br/>REPORT.md, scoreboard.json)]
  ER --> W
  E -->|era model| P
  W -->|user's own key, optional| LLM[Claude API<br/>brief, replayed in Cypher]
```

```
bin/        CLI entry for npx (type stripping of the package's own .ts, no build step)
core/       pure TypeScript: features, logistic regression, calibration, bootstrap, metrics, brief verifier
pipeline/   OpenAlex client, terms, graph, Relate store, snapshots, Swanson replay (npm run build:data, npm run swanson)
queries/    named Cypher queries shared by the web app, the CLI and MCP
eval/       temporal benchmark, baselines, bootstrap, calibration (npm run eval); frozen results in eval/results/
mcp/        read-only MCP smoke test (npm run mcp:smoke)
web/        Vite + TypeScript app on Relate WASM, deployed to GitHub Pages on every push to main
data/       committed snapshots (one folder per case), MeSH tree cache, Swanson summary
docs/       specs, plan, MCP guide, run times, design, Devpost text
scripts/    check-numbers.ts: every figure in this README must come from a committed file
```

## Reproduce everything

```bash
git clone https://github.com/solanathouu/unlinked && cd unlinked
npm ci
npm test                 # unit tests, no network
npm run swanson          # Swanson replays from the committed snapshots, no key
npm run mcp:smoke        # read-only MCP checks (needs the relate CLI 1.6.0)
npm run eval             # all benchmark settings; about 9 min on the machine in docs/run-times.md
npm run dev              # the web app locally
npm run check:numbers    # every figure in README.md and docs/devpost.md is found in a committed file
```

- `npm ci` installs the dev dependencies too, including `@huggingface/transformers` for the CLI vector search (large: onnxruntime). `npx` skips them.
- `npm run eval` reads the OpenAlex corpora from a local cache; without it, it refetches them (needs `OPENALEX_API_KEY` in `.env`).
- `npm run build:data` rebuilds the snapshots from OpenAlex: it needs `OPENALEX_API_KEY` in `.env`, prints its cost estimate first and stops at the per-case and per-day caps (`--case-cap`, `--lane-cap`, plus a live key balance check before each batch).
- Without any key, everything except `build:data`, a cold `eval` and the LLM brief works from the committed files.

### Costs, as recorded

- OpenAlex, complete B literatures of the Swanson cases: 0.091 USD (fish oil), 0.085 USD (migraine), 0.326 USD (somatomedin, inflated by rate-limit retries counted as billed) (`replay.json`, `b_step_cost_usd`). The benchmark corpora were fetched once and cached: the committed results record 0 paid calls (353, 542 and 110 pages read from the cache).
- LLM, the final gate G4 measurement: 0.0305 USD for 10 briefs (`eval/results/REPORT.md`); earlier runs are in the git history of `eval/results/brief-g4.json`.
- Images for the art direction: 5 images at 0.050 USD each on kie.ai (`docs/design/kie-ledger.md`).

## Limitations

- Three Swanson cases, one of them the development case; the held-out evidence for closed discovery rests on two cases and a thin margin.
- Terms are MeSH descriptors (assigned by NLM indexers, and they change over time) and title phrases, not full text. A new co-mention can be an indexing change rather than a discovery.
- Snapshots keep at most 12 evidence papers per shown edge; counts always come from the full `years` lists.
- After a case's cutoff, only the papers naming both A and C were fetched, so counts after the cutoff are incomplete; the app says so.
- The model probabilities on the Swanson cases come from a model trained on another corpus; treat them as scores.
- The benchmark covers two clinical areas and the 1966 to 2019 window; the corpus frame uses present-day OpenAlex topics, while features and labels use only MeSH and years.
- The brief verifier is mechanical; it does not judge entailment.

## AI tools used

Built with Claude Code (Claude Opus, `claude-opus-5-5`) orchestrating sub-agents per lane (pipeline, eval, web, CLI and MCP, agent, docs). In the product, the optional verified brief calls Claude Haiku (`claude-haiku-5-5`, default) or Claude Sonnet (`claude-sonnet-5-5`) with the user's own key; paper embeddings are all-MiniLM-L6-v2, computed offline. The landing art direction images were generated with GPT Image (`gpt-image-2-5`) on kie.ai. Every figure in this README is checked against committed result files by `npm run check:numbers`.

## Credits and license

- Don R. Swanson, "Fish oil, Raynaud's syndrome, and undiscovered public knowledge", Perspect Biol Med 1986;30(1):7-18; "Migraine and magnesium: eleven neglected connections", 1988; "Somatomedin C and arginine", 1990.
- DiGiacomo, Kremer and Shah, fish-oil supplementation in Raynaud's phenomenon, Am J Med 1989.
- [OpenAlex](https://openalex.org) (CC0) for works and MeSH; NLM MeSH for the tree numbers.
- AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast (Krenn et al., arXiv 2210.00881) for the time-sliced benchmark design.
- [Relate by Neo4j](https://relatedb.ai) 1.6.0, `@relate/relate` and `@relate/relate-wasm`.

MIT license, see [LICENSE](LICENSE).
