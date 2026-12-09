# Unlinked

**Hidden bridges between scientific literatures that never cite each other, found on a Relate graph you can rewind to any year. Frozen at 1985, it ranks the blood viscosity bridge Don Swanson used to link fish oil to Raynaud's disease, four years before the trial.**

**Live demo, no install, no key: https://solanathouu.github.io/unlinked/** · [open the app on 1985](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985) · [full evaluation report](eval/results/REPORT.md)

**Demo video (1:54, no sound, captions):** [docs/video/unlinked.mp4](docs/video/unlinked.mp4), real screen capture of the live site and the terminal ([how it was made](docs/video/README.md)).

[![The app as of 31 Dec 1985: Raynaud Disease (A) and Fish Oils (C), ranked bridges, the papers behind each edge, the model score with its interval, the time machine](docs/img/app-1985.jpg)](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985)

**Relate features used**

- Relate 1.6.0 in three runtimes on the same named Cypher files: WASM in a browser worker (OPFS cache), Node (`@relate/relate`), and `relate serve --mcp --read-only`.
- A time machine that is a Cypher filter on dated `years` lists: one store, every year, no copies.
- Link-prediction metrics written in Cypher with `COUNT {}` (no GDS), equal to the TypeScript ones on 200 pairs.
- Vector index + full-text index fused by reciprocal rank in one `CALL () { ... UNION ALL ... }` statement.
- Read-only MCP (`get_schema`, `read_cypher`) with a Claude Code skill, smoke-tested in CI on the pinned CLI.

## Try it in under a minute

1. **Browser**: open https://solanathouu.github.io/unlinked/ and press "Replay the fish oil discovery". The graph as of 31 Dec 1985 loads into Relate WASM; every count opens its Cypher; Play runs the years to 1989. The **Pair** button picks any two terms of the loaded graph, or fetches **any two topics live from OpenAlex** into a fresh Relate store in your tab.
2. **One command** (Node >= 22.18, no build step):
   ```bash
   npx -y github:solanathouu/unlinked swanson raynaud-fish-oil
   ```
   Measured 14.7 s with an empty npm cache, 79 MB installed ([docs/run-times.md](docs/run-times.md)). No key, offline on the committed snapshot.
3. **MCP in Claude Code** (needs the [Relate CLI 1.6.0](https://github.com/relatedb/relate/releases/tag/v1.6.0) on your PATH):
   ```bash
   npx -y github:solanathouu/unlinked mcp raynaud-fish-oil
   ```
   It builds the store in about a second and prints the exact `claude mcp add unlinked -- relate serve --mcp stdio --database "<path>" --read-only` line; paste it, start `claude`, ask "Which bridges link Raynaud disease and fish oil as of 1985? Use the named queries." From a clone, `node bin/unlinked.js store` and the committed `.mcp.json` do the same. Guide: [docs/mcp.md](docs/mcp.md); skill: [.claude/skills/unlinked/SKILL.md](.claude/skills/unlinked/SKILL.md).

## Who it is for

In 1986 Don Swanson noticed that papers on Raynaud's disease reported high blood viscosity and platelet aggregation, while separate papers on fish oil reported that it lowers both. Nobody had linked the two literatures (Swanson, Perspect Biol Med 1986); a double-blind trial followed in 1989 (DiGiacomo, Kremer and Shah, Am J Med). That is the A, B, C model of literature-based discovery: A and C never meet, but share bridges B.

- **R&D scouting**: which mechanism links my product's field to a disease or an application nobody has tried?
- **Grant writers**: is this combination really unexplored, and which papers support the link on each side?
- **Systematic reviewers**: which pairs of topics have evidence on both sides but no paper that studies them together?

For each pair and year, Unlinked ranks the bridge terms with counts and 95% Wilson intervals, shows the papers and abstract sentences behind each edge, gives a model score with a 90% interval or abstains, and can write a brief whose every sentence is replayed in Cypher (your own Anthropic key, stored in your browser only; struck sentences stay visible, struck).

**A present-day example, results as is.** In the live panel, "Data center and waste heat, today" fetches both literatures from OpenAlex (OpenAlex keywords, a random sample of up to 1,000 works per topic without a key, stated on screen) and ranks the bridges in 8.2 s. The top of the list is generic or near-synonym keywords (in our smoke run: energy efficiency, cooling, heat, waste heat): the hub filter does not catch them against a random background sample, and we show them rather than hide them. The same live mode re-fetches Swanson's pair as of 1985 in 7.6 s and finds Blood Viscosity number 2 and Platelet Aggregation number 9 on a sample.

## What it showed on Swanson's cases

- **Closed discovery works on the development case.** As of 31 Dec 1985, Blood Viscosity is the number 2 bridge between Raynaud Disease and Fish Oils (38 papers with Raynaud, 2 with fish oil) and Platelet Aggregation number 10: recall at 10 of Swanson's three bridges is 0.667, against 0.333 for the count baseline and 0.208 for a random ranking.
- **The model score rose before the discovery**: 0.052 in 1981, 0.129 in 1985 (90% interval 0.098 to 0.170). That era model was trained on another literature and calibrated on its own 1975 to 1980 test (predicted over observed 1.18), and our transfer test shows probabilities do not carry across corpora: read it as a score. In 1986 Swanson's paper is the first work in the graph naming both; the 1989 trial follows.

Failures, said plainly:

- **Gate G1 v2 fails on the held-out cases.** Its bar, declared before the runs: median held-out recall at 10 above the count baseline and at least 0.25. Over three held-out cases it is 0.182 (count 0.091, random 0.019): above both baselines, below the bar. It had passed on the first two held-out cases (0.341 vs 0.295); the third, estrogen and Alzheimer, ranks its one published bridge 257th.
- **IDF adds nothing on the Swanson cases**: the plain baseline (no IDF weighting) equals Unlinked on all four.
- **Open discovery does not reach fish oil**: starting from Raynaud alone, fish oil has 0 papers in the open corpus by 1985 (the C literature is kept out so the answer cannot leak). In the held-out cases C was already linked to A before the cutoff, so they cannot test open discovery; the temporal benchmark is that test.
- **The first pre-registered method (G1 v1) failed** on the development case (2 of 3 bridges in the top 10, target 3); it is frozen as `replay-v1`. Method v2 still finds 2 of 3.
- On the benchmark's **hard set, plain vector similarity beats us** (ROC AUC 0.794 vs 0.737); **probabilities do not transfer** across corpora (11.7 times too high); the **prior-shift correction fails** in the 1980 era (1.18 without, 0.13 with), so it is off by default.

## How Relate is used

**Graph model** (one store per case, [data contract](docs/specs/2026-12-08-data-contract.md)):

```
(:Work {id, title, year, doi, sentence, sentence_terms, embedding})-[:MENTIONS]->(:Term {id, name, kind, years, idf, hub, mech})
(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)      // years: one entry per co-mentioning paper
```

Indexes: full-text `term_name` and `work_text` (title, sentence), cosine vector index `work_embedding` (384 dimensions, all-MiniLM-L6-v2 computed offline). The Raynaud case is 2,954 works, 2,182 terms, 10,338 `MENTIONS` and 8,302 `CO_OCCURS` (its `manifest.json`).

**One set of named queries, three runtimes.** Each query lives once in [`queries/`](queries/) (`closed-discovery`, `open-discovery`, `edge-evidence`, `path-replay`, `terms-in-text`, `term-search`, `similar-works`, `hybrid-evidence`) and the exact text runs in the browser worker (`@relate/relate-wasm`, snapshot loaded by `UNWIND` batches of 1000, OPFS copy for the next visit), in the CLI (`node bin/unlinked.js query <case> <name> k=v` prints rows and Cypher), and over MCP. Measured on Pages in a fresh browser: app ready 3.1 to 4.1 s after the call to action, Relate WASM load 1.1 to 1.9 s. Live mode builds a new snapshot in the tab with `core/live-snapshot.ts` (the pipeline's own term and ranking code) and runs the same queries on it.

**The time machine is a filter, not a copy per year** ([`closed-discovery.cypher`](queries/closed-discovery.cypher)):

```cypher
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
```

**Link metrics in Cypher, since Relate has no GDS** ([`features.cypher`](eval/queries/features.cypher)): common neighbours, Adamic-Adar and preferential attachment as of a year.

```cypher
WITH a, c, count(b) AS cn, sum(CASE WHEN b IS NULL THEN 0.0 ELSE 1.0 / log(degB) END) AS aa
RETURN cn, aa,
  COUNT { (a)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } *
  COUNT { (c)-[r:CO_OCCURS]-() WHERE r.first_year <= $year } AS pa
```

`npm run eval` loads the benchmark graph (440,497 `CO_OCCURS` edges) into Relate in 7.8 s and recomputes these features for 200 test pairs in 8.8 s: 0 mismatches with TypeScript, largest difference 4.97e-14.

**Hybrid search in one statement** ([`hybrid-evidence.cypher`](queries/hybrid-evidence.cypher)): a vector arm and a full-text arm, each graph-filtered first (published by `$year`, mentioning a case term), fused by reciprocal rank (k = 60):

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

`similar-works` takes its query vector from the stored embedding, so it runs over MCP with no model. The browser ships no vectors (weight), only the full-text indexes.

**Read-only MCP.** `npm run mcp:smoke` (JSON-RPC over stdio, run in CI on the pinned Relate CLI) checks that the only tools are `read_cypher` and `get_schema`, that the exact text of `closed-discovery.cypher` and `similar-works.cypher` returns the same rows as the Node client, and that `write_cypher` and a `SET` through `read_cypher` are refused. Measured: 0.25 s.

**Cypher and TypeScript must agree.** Every snapshot build ranks twice, in TypeScript and in Cypher on the Relate store, and compares the closed top 30, the open top 50, their paths and the edge evidence: equal on every case (`replay.json`, `cypher_check`). The brief verifier replays each LLM sentence with `path-replay`, `edge-evidence` and `terms-in-text`.

### Notes for the Relate team (learned on 1.6.0)

- Vector scores are cosine mapped to [0, 1], `(1 + cos) / 2`: unrelated texts score about 0.5, not 0.
- `SEARCH ... IN (VECTOR INDEX ...)` works, with a stored property as query vector; the same form is not supported for full-text, where `db.index.fulltext.queryNodes` works (multi-property included).
- Properties cannot hold maps: term offsets are stored as `"start:end:termId"` strings.
- Parameters have a size budget (one `UNWIND` of 2,954 vectors of 384 floats was refused; batches of 1000 pass), and statements stay under 4 MB the same way.
- `relate serve --mcp --read-only` exposes no write tool and refuses `SET` ("Only MATCH queries are allowed for read-query"), while read queries starting with `CALL` pass.
- In the browser, a second tab cannot open the same OPFS store; the worker falls back to memory. `free()` releases the OPFS handles before reopening.

## Evaluation

All figures: [`eval/results/scoreboard.json`](eval/results/scoreboard.json), [`data/swanson-v2-summary.json`](data/swanson-v2-summary.json), and [`eval/results/REPORT.md`](eval/results/REPORT.md) for every table, interval and failure. 95% bootstrap intervals, 1000 resamples, seed 20261208.

**Temporal benchmark** (design of AGATHA and Science4Cast): the MeSH co-occurrence graph of 70,285 headache and pain papers frozen at the end of 2014; which never-linked pairs get co-mentioned in 2015 to 2019? 4,980 do, out of 11,492,207 candidates (0.04%). Logistic regression on path features, Platt calibration, every baseline on the same pairs. Reproduce: `npm run eval`, or keyless from the frozen test inputs: `npm run eval -- verify` (in CI).

| Test, cutoff 2015 | ROC AUC | Hard set ROC AUC | Hit@10 (open discovery) |
|---|---|---|---|
| **Unlinked** | **0.946** [0.944, 0.949] | 0.737 [0.727, 0.746] | **0.387** [0.330, 0.447] |
| Preferential attachment | 0.886 [0.881, 0.890] | 0.538 [0.527, 0.549] | 0.247 [0.200, 0.293] |
| Adamic-Adar | 0.927 [0.924, 0.931] | 0.636 [0.625, 0.645] | 0.313 [0.260, 0.370] |
| Vector similarity (TF-IDF cosine) | 0.909 [0.905, 0.913] | **0.794** [0.786, 0.803] | 0.313 [0.260, 0.370] |

Unlinked minus preferential attachment: 0.061 [0.057, 0.065] ROC AUC. The ranking holds at an earlier cutoff (0.946 vs 0.887), on a vascular literature with the headache model as is (0.937 vs 0.940 for a model trained there) and on Swanson-era literature, 1966 to 1984 (0.877 vs 0.808); it loses to vector similarity on every hard set. Calibrated at 2010, probabilities are 2.49 times too high at 2015 (0.97 after a prior shift that then fails in the era test). The pre-registered abstention rule failed (it dropped the best candidates); the amended logit-width rule keeps 81.8% of pairs at ROC AUC 0.941.

**Swanson replays**, closed discovery, frozen method v2c (`data/swanson-v2-summary.json`; reproduce: `npm run swanson`, then `node pipeline/cli.ts summary`):

| Case (cutoff) | Role | Bridges | Recall@10 | Count | Plain (no IDF) | Random |
|---|---|---|---|---|---|---|
| Fish oil / Raynaud (1985) | development | 3 | 0.667 | 0.333 | 0.667 | 0.208 |
| Magnesium / migraine (1987) | held-out | 11 | 0.182 | 0.091 | 0.182 | 0.025 |
| Arginine / somatomedin C (1989) | held-out | 2 | 0.5 | 0.5 | 0.5 | 0.012 |
| Estrogen / Alzheimer (1995) | held-out | 1 | 0 | 0 | 0 | 0.019 |

Random is the expected recall of a random order of the same candidates (`pipeline/replay.ts`, counting every candidate that matches a bridge); the app, `REPORT.md` and `scoreboard.json` read this same value. Two further cases were dropped because their bridge lists could not be verified.

**Verified brief** (`eval/results/brief-g4.json`, `node eval/brief.ts`): claude-haiku-5-5 had 49 of 53 sentences verified (raw support 92.5%), claude-sonnet-5-5 5 of 6 (83.3%); struck sentences are shown struck, so every sentence displayed as a fact is replayed. The template brief, built from the paths, is verified by construction. Limit: the checks are mechanical, not entailment.

**Protocol before results.** Each rule was committed before the results it governs (`git log`): eval protocol `e1b3f27` before results `3f0d0a0`; Swanson v2 `d63c952` before `c7759a8`; held-out cases `e7bfe3f` before `03ff65f`; amendments A2 to A4 `28cff55` before `b679b7f`; A5 `4bbe6d7` before `16550f6`; v3 and its cost guard `89eb878` (not run, over the cap). Protocols: [eval](docs/specs/2026-12-08-eval-protocol.md), [Swanson](docs/specs/2026-12-08-swanson-protocol.md).

## Architecture

```mermaid
flowchart LR
  OA[OpenAlex] -->|npm run build:data, cost caps| P[pipeline: terms, graph, rankings, sentences, embeddings]
  P --> S[(data/snapshots, committed)]
  S -->|UNWIND batches| W[Browser: Relate WASM worker, OPFS]
  OA -->|live mode, in the tab| L[core/live-snapshot.ts] --> W
  S -->|node bin/unlinked.js store| R[(Relate .rl store)]
  Q[queries/*.cypher] --> W
  Q --> C[CLI via npx]
  Q --> M[relate serve --mcp --read-only]
  R --> C
  R --> M --> CC[Claude Code, any MCP client]
  E[eval: temporal benchmark] --> ER[(eval/results)] --> W
  W -->|user's own key, optional| LLM[Claude API brief, replayed in Cypher]
```

```
bin/        CLI entry for npx (native type stripping, no build step)
core/       features, model, calibration, bootstrap, brief verifier, live snapshot builder
pipeline/   OpenAlex client, terms, graph, Relate store, snapshots, Swanson replay
queries/    named Cypher shared by the web app, the CLI and MCP
eval/       temporal benchmark, frozen inputs, results (eval/results/)
mcp/        read-only MCP smoke test
web/        Vite + TypeScript app on Relate WASM, deployed to GitHub Pages
data/       committed snapshots, MeSH trees, Swanson summary
docs/       specs, plan, MCP guide, run times, design, Devpost text
scripts/    check-numbers.ts: every figure in this README comes from a committed file
```

## Reproduce

```bash
git clone https://github.com/solanathouu/unlinked && cd unlinked && npm ci
npm test && npm run check:numbers
npm run swanson && npm run mcp:smoke
npm run eval -- verify
```

`npm ci` also installs the dev dependencies (the CLI's vector search pulls a large ONNX runtime; `npx` skips them). `npm run eval` reruns everything from the OpenAlex cache (about 9 min) and `npm run build:data` refetches from OpenAlex with `OPENALEX_API_KEY` in `.env`, printing its cost estimate and stopping at its caps. `npm run eval -- verify` recomputes every benchmark metric, interval and claim from the frozen test inputs in `eval/frozen/` with no key (482 s here). Everything else needs no key. CI ([ci.yml](.github/workflows/ci.yml)) runs the tests, the typecheck, this number check, the stores, the replay, the MCP smoke test and `eval -- verify` on every push.

**Costs, as recorded.** OpenAlex, complete bridge literatures: 0.091 USD (fish oil), 0.085 (migraine), 0.326 (somatomedin, inflated by retries counted as billed), 0.0321 (estrogen) (`replay.json`, `b_step_cost_usd`); the benchmark corpora are read from a cache (0 paid calls recorded in the results). Claude, final gate G4 measurement: 0.0305 USD for 10 briefs. Art direction images: 5 at 0.050 USD on kie.ai (`docs/design/kie-ledger.md`).

## Limitations

- Four Swanson cases, one used for development; held-out closed discovery fails its bar.
- Terms are MeSH descriptors and title phrases (keywords in live mode, present day only), not full text; a new co-mention can be an indexing change.
- Snapshots keep at most 12 evidence papers per shown edge; counts always come from the full `years` lists. After a cutoff only papers naming both A and C were fetched.
- Live mode works on a sample without a key, and its rankings are not evaluated.
- Model probabilities on the Swanson cases come from a model trained on another corpus.

## AI tools used

Built with Claude Code (Claude Opus, `claude-opus-5-5`) orchestrating sub-agents per lane. In the product, the optional brief calls `claude-haiku-5-5` (default) or `claude-sonnet-5-5` with the user's own key; paper embeddings are all-MiniLM-L6-v2, computed offline. Landing images: GPT Image (`gpt-image-2-5`) on kie.ai. Full disclosure: [docs/devpost.md](docs/devpost.md).

## Credits and license

Swanson DR, Perspect Biol Med 1986;30(1):7-18, 1988 and 1990; Smalheiser and Swanson, Neurology 1996; DiGiacomo, Kremer and Shah, Am J Med 1989. [OpenAlex](https://openalex.org) (CC0) and NLM MeSH. AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast (Krenn et al., arXiv 2210.00881). [Relate by Neo4j](https://relatedb.ai) 1.6.0. MIT license ([LICENSE](LICENSE)).
