# Unlinked

**Ask a question across the scientific literature.** Five agents fetch the papers from OpenAlex, build a Relate graph in your browser, query it with named Cypher, and answer with leads (concepts that bridge two fields) whose every sentence is replayed in the graph.

**Live demo, no install, no key: https://solanathouu.github.io/unlinked/** · [demo video](https://solanathouu.github.io/unlinked/video/unlinked.mp4) · [full evaluation report](eval/results/REPORT.md)

[![The home page after an example question: the five agents in the left column, the 3D graph of the fetched works with the bridges the analyst found, the Cypher log, and the answer with its leads](docs/img/ask-answer.jpg)](https://solanathouu.github.io/unlinked/)

| What we measured | Result |
|---|---|
| Swanson's fish oil and Raynaud discovery, the literature frozen at the end of 1985 | his bridges ranked 2nd (Blood Viscosity) and 10th (Platelet Aggregation) |
| Frozen 2015 benchmark, 70,285 headache and pain papers: which never-linked pairs of concepts are first printed together in 2015 to 2019 | ROC AUC 0.946, against 0.886 for preferential attachment |
| Three held-out Swanson cases | median recall at 10 of 0.182: above raw counts (0.091), below the 0.25 bar we set before the test |

**Relate features used**

- Relate 1.6.0 in three runtimes on the same named Cypher files: WASM in a browser worker, Node (`@relate/relate`), and `relate serve --mcp --read-only`.
- A fresh store per question, built in the tab from 2 to 4 literatures, that five agents query with the named Cypher files (no free-form Cypher).
- A time machine that is a Cypher filter on dated `years` lists: one store, every year, no copies.
- Link-prediction metrics written in Cypher with `COUNT {}` (no GDS), equal to the TypeScript ones on 200 pairs.
- Vector index + full-text index fused by reciprocal rank in one `CALL () { ... UNION ALL ... }` statement.
- Read-only MCP (`get_schema`, `read_cypher`) with a Claude Code skill, smoke-tested in CI on the pinned CLI.

## Try it

- **In the browser:** open the demo and click an example. Without a key it replays a recorded run: every Cypher query runs again in your tab and every sentence is checked again. With your Anthropic key (**Your key**), ask anything.
- **One command** (Node >= 22.18, no key):
  ```bash
  npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil
  ```
- **MCP in Claude Code:** `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil` prints the `claude mcp add` line for a read-only Relate server ([docs/mcp.md](docs/mcp.md)).

Everything below says what was measured, how, and where it failed.

### Keys: what needs what

| You want | Key needed | What happens |
|---|---|---|
| The three example questions | none | Recorded runs, replayed: no call to OpenAlex or Anthropic; queries and verification run again in your tab. |
| Two topics joined by "and" | none | Live from OpenAlex, no LLM: the top-ranked bridges, template sentences, replayed. Subject to OpenAlex's allowance without a key. |
| Any other question | your Anthropic key | The planner, the analyst's choice and the writer call `claude-haiku-5-5` from your tab. |
| More than a few live questions a day, a bigger sample | your OpenAlex key (optional, free at openalex.org) | Without it OpenAlex allows a few live runs a day per connection (a jury sharing one network shares that allowance) and the sample is 1,000 works per literature; with it, 4,000. |

Both keys go in the **Your key** panel. They stay in your browser (`localStorage`) and are sent only to `api.anthropic.com` and `api.openalex.org`, from your tab, never to this site. **Forget my keys** erases them.

Step by step, with timings and the MCP setup: [docs/run.md](docs/run.md).

## What happens when you ask

Every step on screen is a real tool call, emitted as it happens ([`core/agents.ts`](core/agents.ts), event contract [`core/agent-events.ts`](core/agent-events.ts)):

| Agent | Does | Tool |
|---|---|---|
| Planner | names the literatures the question is about (subject and target), never a mechanism that would give the answer away; reads "as of <year>" as a dated graph; declines what the literature cannot answer | `claude-haiku-5-5`, structured JSON |
| Researcher | fetches each literature (a seeded sample) and builds one Relate store | OpenAlex from the tab, Relate WASM |
| Analyst | ranks the bridges of every pair with `closed-discovery-v2d`, picks those that answer the question, reads their evidence with `edge-evidence` | named Cypher; `claude-haiku-5-5` can only select bridges a query returned |
| Writer | two sentences per lead: what the graph shows, then the evidence | `claude-haiku-5-5`, JSON citing paths and works |
| Critic | replays every sentence in the graph (paths, counts, years, cited works, concepts), a failing sentence is struck with its reasons; reads each sentence against its own sources (supported, contradicted, not addressed) | [`core/brief.ts`](core/brief.ts) with `path-replay`, `edge-evidence`, `terms-in-text`; [`core/meaning.ts`](core/meaning.ts), `claude-haiku-5-5` |

The 3D view draws one dot per fetched work in the ink of its literature, lights each path as the analyst finds it, and flies to a lead on click. Without WebGL, or with reduced motion, the same data is drawn in 2D.

**Recorded runs are replays, not videos.** On the site the store is rebuilt from the recorded rows, each recorded query runs again in your tab and the critic re-checks every sentence; `core/agents.test.ts` checks in CI that the replay equals the recording.

**What we measured on the agents** (details, protocols and every run: [docs/agents.md](docs/agents.md)):
- On Swanson's four cases, as of each cutoff, 12 live runs: a published bridge is among the leads in 8 of 12 runs with the LLM analyst and in 9 of 12 with the top-ranked bridges, after the generic-bridge filter (v2d) was adopted by a rule committed before the runs (7 of 12 before it).
- 12 stress questions (medicine, engineering, environment, computing, a bare topic, French, not science, two unrelated fields): 9 answered, 2 declined, 1 stopped, 53 of 54 sentences replayed. These are the questions we debugged on, not held out.
- A pair needs a bridge with at least 3 works on each side, or the run says the fields share too little; it declined none of these questions, so pairs that share only a word (blockchain and quantum gravity) still get leads.
- The three examples on the site were recorded once each with v2d and the meaning check (2026-12-10), kept as they came: as of 1985 the analyst's first lead is Blood Viscosity, Swanson's bridge.

**The critic also reads meaning** ([protocol](docs/specs/2026-12-10-meaning-check-protocol.md), [`eval/results/meaning-check.json`](eval/results/meaning-check.json), `node eval/meaning-check.ts`): with a key, `claude-haiku-5-5` judges each sentence against its own cited sources: supported, contradicted or not addressed, with a reason. On the 12 stress questions: 28 of 54 sentences supported, 26 not addressed, 0 contradicted; two independent passes agree on 0.796 of the verdicts, under the 0.80 we required before letting a verdict strike a sentence, so the verdicts are shown and strike nothing. Recorded runs keep them, so the examples show them without a key.

**Who it is for.**
- **R&D scouting:** which mechanism links my field to an application nobody has tried?
- **Grant writers:** is this combination really unexplored, and which papers support the link on each side?
- **Systematic reviewers:** which pairs of topics have evidence on both sides but few papers that study them together?

Each lead comes with its counts and the papers behind each edge, so the reader can judge it.

## What it showed on Swanson's cases

In 1986 Don Swanson noticed that papers on Raynaud's disease reported high blood viscosity and platelet aggregation, while separate papers on fish oil reported that it lowers both; a double-blind trial followed in 1989 (DiGiacomo, Kremer and Shah, Am J Med). That is the A, B, C model of literature-based discovery: A and C never meet, but share bridges B.

- **Closed discovery works on the development case.** As of 31 Dec 1985, Blood Viscosity is the number 2 bridge between Raynaud Disease and Fish Oils (38 papers with Raynaud, 2 with fish oil) and Platelet Aggregation number 10: recall at 10 of Swanson's three bridges is 0.667, against 0.333 for the count baseline and 0.208 for a random ranking.
- **The model score rose before the discovery**: 0.052 in 1981, 0.129 in 1985 (90% interval 0.098 to 0.170), read as a score, not a probability. [`/app/`](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985) plays the years to 1989; [`/story/`](https://solanathouu.github.io/unlinked/story/) prints the two literatures year by year.

Failures, said plainly (all of them, with numbers: [docs/evaluation.md](docs/evaluation.md)):
- **The held-out test fails its bar.** Declared before the runs: median held-out recall at 10 above the count baseline and at least 0.25. Over three held-out cases it is 0.182 (count 0.091, random 0.019).
- **IDF adds nothing on the Swanson cases**, and **open discovery does not reach fish oil** from Raynaud alone (0 papers in the open corpus by 1985), which is why the agents ask for the literatures.
- On the benchmark's **hard set, plain vector similarity beats us** (ROC AUC 0.794 vs 0.737), and probabilities do not transfer across corpora.

## How Relate is used

**Graph model** (one store per case or per question, [data contract](docs/specs/2026-12-08-data-contract.md)):

```
(:Work {id, title, year, doi, sentence, sentence_terms, embedding})-[:MENTIONS]->(:Term {id, name, kind, years, idf, hub, mech})
(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)      // years: one entry per co-mentioning paper
```

Indexes: full-text `term_name` and `work_text` (title, sentence), cosine vector index `work_embedding` (384 dimensions, all-MiniLM-L6-v2 computed offline, CLI and MCP only).

**One set of named queries, three runtimes, five agents.** Each query lives once in [`queries/`](queries/) (`closed-discovery`, `open-discovery`, `edge-evidence`, `path-replay`, `terms-in-text`, `term-search`, `similar-works`, `hybrid-evidence`). The exact text runs in the browser worker (`@relate/relate-wasm`, rows loaded by `UNWIND` batches of 1000), in the CLI (`node bin/unlinked.js query <case> <name> k=v` prints rows and Cypher), over MCP, and as the agents' only tools: the page shows each one with its parameters, row count and time.

**A store per question, in the tab.** [`core/multi-snapshot.ts`](core/multi-snapshot.ts) turns 2 to 4 fetched literatures into one store and ranks bridges for every pair with the pipeline's own rules.

**The time machine is a filter, not a copy per year** ([`closed-discovery.cypher`](queries/closed-discovery.cypher)):

```cypher
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
```

**Also:** link-prediction metrics written in Cypher with `COUNT {}` (no GDS), a vector and full-text hybrid in one `CALL () { ... UNION ALL ... }` statement, a read-only MCP smoke test in CI, and every snapshot ranked twice, in TypeScript and in Cypher, with equal results. The queries and their outputs: [docs/relate.md](docs/relate.md).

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

PR AUC, calibration, robustness, transfer, abstention and the protocol commits: [docs/evaluation.md](docs/evaluation.md).

**Swanson replays**, closed discovery, frozen method v2c (`data/swanson-v2-summary.json`; reproduce: `npm run swanson`, then `node pipeline/cli.ts summary`):

| Case (cutoff) | Role | Bridges | Recall@10 | Count | Plain (no IDF) | Random |
|---|---|---|---|---|---|---|
| Fish oil / Raynaud (1985) | development | 3 | 0.667 | 0.333 | 0.667 | 0.208 |
| Magnesium / migraine (1987) | held-out | 11 | 0.182 | 0.091 | 0.182 | 0.025 |
| Arginine / somatomedin C (1989) | held-out | 2 | 0.5 | 0.5 | 0.5 | 0.012 |
| Estrogen / Alzheimer (1995) | held-out | 1 | 0 | 0 | 0 | 0.019 |

Random is the expected recall of a random order of the same candidates (`pipeline/replay.ts`). Two further cases were dropped because their bridge lists could not be verified.

## Architecture

```mermaid
flowchart LR
  Q0[Your question] --> PL[Planner: Claude Haiku] --> RS[Researcher]
  OA[OpenAlex] -->|from your tab| RS --> MS[core/multi-snapshot.ts] --> W[(Relate WASM store in a worker)]
  Q[queries/*.cypher] --> W
  W --> AN[Analyst: named queries, Claude Haiku picks] --> WR[Writer: Claude Haiku] --> CR[Critic: verifier, Cypher replay] --> ANS[Answer, struck sentences kept]
  T[(data/traces, recorded runs)] -->|keyless replay, queries re-run| W
  OA -->|npm run build:data| S[(data/snapshots, Swanson cases)] --> R[(Relate .rl store)]
  Q --> C[CLI via npx] & M[relate serve --mcp --read-only]
  R --> C & M --> CC[Claude Code, any MCP client]
  E[eval: temporal benchmark] --> ER[(eval/results)]
```

```
bin/        CLI entry for npx (native type stripping, no build step)
core/       agents, event contract, multi-literature store builder, verifier, features, model, calibration
pipeline/   OpenAlex client, terms, graph, Relate store, snapshots, Swanson replay
queries/    named Cypher shared by the web app, the agents, the CLI and MCP
eval/       temporal benchmark, frozen inputs, results (eval/results/)
mcp/        read-only MCP smoke test
web/        Vite + TypeScript site on Relate WASM: agents demo (home), app, story; GitHub Pages
data/       committed snapshots, recorded agent runs (data/traces), MeSH trees, Swanson summary
docs/       protocols (specs/), agents, evaluation, Relate and run details, MCP guide, run times, design, Devpost text
scripts/    record-trace.ts, stress-agents.ts, check-numbers.ts
```

## Reproduce

```bash
git clone --depth 1 https://github.com/solanathouu/unlinked && cd unlinked && npm ci --onnxruntime-node-install=skip
npm test && npm run check:numbers
npm run swanson && npm run mcp:smoke
npm run eval -- verify
npm run dev
```

What each step needs (the Relate CLI for `mcp:smoke`, keys for recording runs) and why the flags: [docs/run.md](docs/run.md). CI ([ci.yml](.github/workflows/ci.yml)) runs the tests, the typecheck, the number check, the stores, the replay, the MCP smoke test and `eval -- verify` on every push.

## Limitations

- Four Swanson cases, one used for development; held-out closed discovery fails its bar.
- The agents' answers to free questions are not measured against ground truth; the critic checks that each sentence matches the graph, not that the lead is right. Outside medicine (OpenAlex keywords), nothing is measured.
- Without an OpenAlex key, a visitor gets a few live questions a day per connection, on a sample of 1,000 works per literature.
- Terms are MeSH descriptors, OpenAlex keywords and title phrases, not full text; a new co-mention can be an indexing change.
- On a keyword graph (questions outside medicine), the critic's concept check covers MeSH terms only; paths, counts, years and cited works are still replayed.
- The planner can pick literatures a human would not; the answer shows which ones it used. The analyst's choice is an LLM judgment and can skip a top-ranked bridge. Pairs that share only a word (blockchain and quantum gravity: "chains", "ghosts") still get leads.

## AI tools used

Built with Claude Code (`claude-opus-5-5`) orchestrating sub-agents per lane. In the product, the planner, the analyst's choice and the writer call `claude-haiku-5-5` with the visitor's own key; the recorded runs were made with the same model. Paper embeddings: all-MiniLM-L6-v2, computed offline. Images (agent portraits, scene): GPT Image (`gpt-image-2-5`) on kie.ai. Full disclosure: [docs/devpost.md](docs/devpost.md).

## Credits and license

Swanson DR, Perspect Biol Med 1986;30(1):7-18, 1988 and 1990; Smalheiser and Swanson, Neurology 1996; DiGiacomo, Kremer and Shah, Am J Med 1989. [OpenAlex](https://openalex.org) (CC0) and NLM MeSH. AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast (Krenn et al., arXiv 2210.00881). [Relate by Neo4j](https://relatedb.ai) 1.6.0. MIT license ([LICENSE](LICENSE)).
