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

### Try it, in detail

1. **Open https://solanathouu.github.io/unlinked/ and click "As of 1985, could fish oil help people with Raynaud's syndrome?"** The agents read the two literatures only as they stood at the end of 1985, when no paper had yet linked them. Without a key this replays a recorded run; every Cypher query is executed again on the replayed store and every sentence is replayed again, so the numbers on screen come from the graph in your tab. Measured on the deployed site in a fresh browser profile: first works on the graph 3.4 s after the click, the answer at 16.0 s on a first visit, 12.3 s on a repeat visit ([docs/run-times.md](docs/run-times.md)). Two more examples replay the same way: magnesium and migraine as of 1987 (Swanson's second case, held out) and data centers today (outside medicine, not measured). Under each answer, the page lists what `closed-discovery` ranked first next to the bridges the analyst picked.
2. **Ask your own question**: press **Your key**, paste an Anthropic API key, type any question and press Ask. The agents run live from your tab. Without a key, type two topics joined by "and" (for example "as of 1985, fish oil and Raynaud"): no planner, the analyst keeps the top-ranked bridges and the sentences come from a template, still replayed. Without an OpenAlex key this depends on OpenAlex's keyless allowance, shared by everyone on your network: if it answers 429, paste a free OpenAlex key in the same panel or replay an example.
3. **One command** (Node >= 22.18, no build step, no key): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil` replays Swanson's case on the committed snapshot (13.0 s measured with an empty npm cache, 1.8 s the next time). The archive URL makes npm download one tarball; the shorter `github:solanathouu/unlinked` also works but makes npm clone the repository with git, about 60 s.
4. **MCP in Claude Code** (needs the [Relate CLI 1.6.0](https://github.com/relatedb/relate/releases/tag/v1.6.0): one binary, for example on an Apple silicon Mac `curl -fsSL -o relate https://github.com/relatedb/relate/releases/download/v1.6.0/relate-darwin-arm64 && chmod +x relate`, then put it on your PATH; the release also has `relate-darwin-amd64`, `relate-linux-amd64`, `relate-linux-arm64`, `relate-windows-amd64.exe` and `SHA256SUMS`): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil` builds the store, copies it into the current folder (`unlinked-raynaud-fish-oil.rl`, out of npm's cache) and prints the exact `claude mcp add unlinked -- relate serve --mcp stdio --database "<path>" --read-only` line. Guide: [docs/mcp.md](docs/mcp.md); skill: [.claude/skills/unlinked/SKILL.md](.claude/skills/unlinked/SKILL.md).

## What happens when you ask

Every step on screen is a real tool call, emitted as it happens ([`core/agents.ts`](core/agents.ts), event contract [`core/agent-events.ts`](core/agent-events.ts)):

| Agent | Does | Tool |
|---|---|---|
| Planner | names the literatures the question is about, usually two (subject and target), never a mechanism that could connect them: that would give the answer away; reads "as of <year>" as a dated MeSH graph; declines questions the literature cannot answer | `claude-haiku-5-5`, structured JSON |
| Researcher | fetches each literature (a seeded random sample), builds one Relate store with the pipeline's own term, co-occurrence and ranking rules | OpenAlex from the tab, [`core/multi-snapshot.ts`](core/multi-snapshot.ts), Relate WASM |
| Analyst | runs `closed-discovery` on every pair of literatures, sets aside bridges that only restate an end, picks the bridges that answer the question, then `edge-evidence` for each | named Cypher on Relate; `claude-haiku-5-5` with tools, which can only select bridges a query returned |
| Writer | two sentences per lead: what the graph shows about the two literatures (already studied together in N works, or never in the sample), then the evidence | `claude-haiku-5-5`, structured JSON citing path ids |
| Critic | replays every sentence: paths, counts, years, cited works, named concepts | the verifier [`core/brief.ts`](core/brief.ts) with `path-replay`, `edge-evidence`, `terms-in-text`; a failing sentence is shown struck, with its reasons |

The 3D view draws one dot per fetched work in the ink of its literature, lights each path as the analyst finds it, and flies to a lead on click. Without WebGL, or with reduced motion, the same data is drawn in 2D.

**Recorded runs are replays, not videos.** `node scripts/record-trace.ts <slug> "<question>"` runs the agents in Node and saves every event and the store rows to `data/traces/<slug>/`. On the site the store is rebuilt from those rows, each recorded query is run again (its rows on screen come from that replay) and the critic re-verifies the recorded sentences. `core/agents.test.ts` checks, in CI, that replayed rows and verdicts equal the recorded ones.

**Stress test, 12 questions** ([`eval/results/agents-stress.json`](eval/results/agents-stress.json), `node scripts/stress-agents.ts`): 8 regular questions in medicine, engineering, environment and computing, and 4 edge cases (a bare topic, a question in French, a question that is not scientific, two unrelated fields). Final run, after an independent review found that our first planner added mechanism literatures (for fish oil and Raynaud, "blood viscosity", which is Swanson's bridge) and so gave the answer away: 10 answered, 2 declined (the bare topic "fish oil", and "What is the meaning of life?"), 60 of 60 sentences replayed, 0.02156 USD of Claude. With only the fields the question names, the bridges are more often broad processes (Oxidative Stress, Signal Transduction, Inflammation) than specific mechanisms: that is what the graph supports without help. The earlier runs found five bugs, each fixed with a test: two literatures resolving to the same concept stopped a run, bridges that only restated an end, a literature represented by its most frequent label instead of its own words ("estrogen" as Breast Neoplasms), digits in a concept name read as a number ("Caspase 3"), and four leads for a writer limited to six sentences. So these 12 questions are not held out: they are the questions we debugged on. Answers are checked against the graph, not against ground truth.

**Do the agents pick Swanson's bridges?** ([`eval/results/agents-swanson.json`](eval/results/agents-swanson.json), `node eval/agents-swanson.ts`, protocol [committed before the runs](docs/specs/2026-12-09-agents-swanson-protocol.md)). One question per Swanson case, as of its cutoff, run live 3 times (12 runs, 0.02928 USD of Claude), against the deterministic analyst (the top-ranked bridges) on the same run's rows. A published bridge is among the leads in 7 of 12 runs with the LLM analyst, in 9 of 12 with the top-ranked bridges: on these cases the LLM's choice costs recall. Fish oil and Raynaud: Blood Viscosity is ranked 3rd in every run; the analyst kept it in 1 of 3 runs and preferred prostaglandins in the other two (a later-reported mechanism, not one of Swanson's). Magnesium and migraine, arginine and somatomedin C: both analysts keep the same bridge (Seizures, Swanson's epilepsy; Growth Hormone). Estrogen and Alzheimer: no published bridge in any run's top 10, for either. 70 of 72 sentences replayed, 2 struck and shown struck. With 4 cases there is no pass or fail bar; the keyless path (top-ranked bridges) is the stronger analyst here.

**Generic-bridge filter in the agents (v2d), adopted by a rule fixed before the runs** ([protocol](docs/specs/2026-12-09-agents-v2d-threshold-protocol.md); [`eval/results/agents-swanson-v2d.json`](eval/results/agents-swanson-v2d.json), `node eval/agents-swanson.ts --v2d`; [`eval/results/agents-stress-v2d.json`](eval/results/agents-stress-v2d.json), `node scripts/stress-agents.ts --v2d`). Variant v2d never takes a term in the top 1% of the background vocabulary as a bridge. It was declared before it was computed and, on the four case snapshots, matches or beats v2c (held-out magnesium and migraine, recall at 10: 0.273 against 0.182); it is still post hoc there, so v2c stays the headline of the Swanson replays and gate G1 v2 is unchanged. The agents had never run with it. The same 12 Swanson runs with v2d: a published bridge is among the leads in 8 of 12 runs with the LLM analyst (7 with v2c) and in 9 of 12 with the top-ranked bridges (9 with v2c). The rule fixed beforehand (at least 7 and at least 9) is met, so the agents now use v2d. Fish oil and Raynaud: the analyst keeps Blood Viscosity in 2 of 3 runs; the top-ranked bridges still start with Temperature, which is not in the top 1% of a 1,000-work background sample. 69 of 72 sentences replayed, 0.03107 USD of Claude. The 12 stress questions with v2d: 9 answered, 2 declined, 1 stopped (the planner named a single literature for "What could make lithium-ion batteries safer?"), 53 of 54 sentences replayed, 0.02045 USD. The three examples on the site were recorded with v2c and are not re-recorded.

**Minimum evidence for a pair, same protocol.** A pair of literatures is kept only if one of its bridges has at least 3 works on each side; otherwise the run says the fields share too little to answer. Fixed before the runs: adopted if it declines none of the Swanson runs. It declines none of them, so it is on; it declines none of the 12 stress questions either. "Is there a link between blockchain and quantum gravity?" is still answered (its best bridge has 4 works on its weaker side): the rule only stops pairs whose every bridge rests on 2 works, not pairs linked by a shared word.

**Who it is for.**
- **R&D scouting:** which mechanism links my field to an application nobody has tried?
- **Grant writers:** is this combination really unexplored, and which papers support the link on each side?
- **Systematic reviewers:** which pairs of topics have evidence on both sides but few papers that study them together?

Each lead comes with its counts and the papers behind each edge, so the reader can judge it.

**Medicine first.** The fish oil example is the domain we measured, asked as of 1985 so that the two literatures had never met. The data centers example is the same method outside medicine, on OpenAlex keywords instead of MeSH, and is not measured.

## What it showed on Swanson's cases

In 1986 Don Swanson noticed that papers on Raynaud's disease reported high blood viscosity and platelet aggregation, while separate papers on fish oil reported that it lowers both. Nobody had linked the two literatures (Swanson, Perspect Biol Med 1986); a double-blind trial followed in 1989 (DiGiacomo, Kremer and Shah, Am J Med). That is the A, B, C model of literature-based discovery: A and C never meet, but share bridges B.

- **Closed discovery works on the development case.** As of 31 Dec 1985, Blood Viscosity is the number 2 bridge between Raynaud Disease and Fish Oils (38 papers with Raynaud, 2 with fish oil) and Platelet Aggregation number 10: recall at 10 of Swanson's three bridges is 0.667, against 0.333 for the count baseline and 0.208 for a random ranking.
- **The agents, as of 1985.** Asked "As of 1985, could fish oil help people with Raynaud's syndrome?", the planner names only the two literatures, which no paper of the sample co-mentions by the end of 1985; the analyst proposes Epoprostenol, Prostaglandins and Platelet Aggregation (one of Swanson's three bridges), 6 of 6 sentences replayed (the recorded run on the site, recorded with v2c). Blood Viscosity, Swanson's main bridge, is ranked 3rd by `closed-discovery` in that run, visible in the Cypher log, but the analyst did not pick it. Live runs now use v2d, where the analyst kept it in 2 of 3 runs (below).
- **The model score rose before the discovery**: 0.052 in 1981, 0.129 in 1985 (90% interval 0.098 to 0.170). That era model was trained on another literature and calibrated on its own 1975 to 1980 test (predicted over observed 1.18), and our transfer test shows probabilities do not carry across corpora: read it as a score. The app at [`/app/`](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985) plays the years from 1985 to 1989; [`/story/`](https://solanathouu.github.io/unlinked/story/) prints the two literatures year by year.

Failures, said plainly:

- **The held-out test fails its bar** (gate G1 v2, our second pre-registered method). The bar, declared before the runs: median held-out recall at 10 above the count baseline and at least 0.25. Over three held-out cases it is 0.182 (count 0.091, random 0.019): above both baselines, below the bar. It had passed on the first two held-out cases (0.341 vs 0.295); the third, estrogen and Alzheimer, ranks its one published bridge 257th.
- **IDF adds nothing on the Swanson cases**: the plain baseline (no IDF weighting) equals Unlinked on all four.
- **Open discovery does not reach fish oil**: starting from Raynaud alone, fish oil has 0 papers in the open corpus by 1985 (the C literature is kept out so the answer cannot leak). This is why the agents ask for the literatures, and why the pitch says "given two topics".
- **The first pre-registered method (G1 v1) failed** on the development case (2 of 3 bridges in the top 10, target 3); it is frozen as `replay-v1`. Method v2 still finds 2 of 3.
- On the benchmark's **hard set, plain vector similarity beats us** (ROC AUC 0.794 vs 0.737); **probabilities do not transfer** across corpora (11.7 times too high); the **prior-shift correction fails** in the 1980 era (1.18 without, 0.13 with), so it is off by default.

## How Relate is used

**Graph model** (one store per case or per question, [data contract](docs/specs/2026-12-08-data-contract.md)):

```
(:Work {id, title, year, doi, sentence, sentence_terms, embedding})-[:MENTIONS]->(:Term {id, name, kind, years, idf, hub, mech})
(:Term)-[:CO_OCCURS {n, first_year, years}]-(:Term)      // years: one entry per co-mentioning paper
```

Indexes: full-text `term_name` and `work_text` (title, sentence), cosine vector index `work_embedding` (384 dimensions, all-MiniLM-L6-v2 computed offline, CLI and MCP only).

**One set of named queries, three runtimes, five agents.** Each query lives once in [`queries/`](queries/) (`closed-discovery`, `open-discovery`, `edge-evidence`, `path-replay`, `terms-in-text`, `term-search`, `similar-works`, `hybrid-evidence`). The exact text runs in the browser worker (`@relate/relate-wasm`, rows loaded by `UNWIND` batches of 1000), in the CLI (`node bin/unlinked.js query <case> <name> k=v` prints rows and Cypher), over MCP, and as the agents' only tools: the page shows each one with its parameters, row count and time.

**A store per question, in the tab.** [`core/multi-snapshot.ts`](core/multi-snapshot.ts) turns 2 to 4 fetched literatures into one store and ranks bridges for every pair with the pipeline's own rules (method v2c). With two literatures it ranks exactly like the evaluated live mode ([`core/live-snapshot.ts`](core/live-snapshot.ts)); `core/multi-snapshot.test.ts` checks that on the cached fish oil and Raynaud literatures (it needs the local OpenAlex cache `data/raw/`, which is not committed: in CI and in a fresh clone the test is skipped).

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

**Read-only MCP.** `npm run mcp:smoke` (JSON-RPC over stdio, run in CI on the pinned Relate CLI) checks that the only tools are `read_cypher` and `get_schema`, that the exact text of `closed-discovery.cypher` and `similar-works.cypher` returns the same rows as the Node client, and that `write_cypher` and a `SET` through `read_cypher` are refused. Measured: 0.25 s.

**Cypher and TypeScript must agree.** Every snapshot build ranks twice, in TypeScript and in Cypher on the Relate store, and compares the closed top 30, the open top 50, their paths and the edge evidence: equal on every case (`replay.json`, `cypher_check`).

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

Unlinked minus preferential attachment: 0.061 [0.057, 0.065] ROC AUC. ROC AUC ignores how rare positives are; at the natural prevalence (4.33e-4), PR AUC is 0.0164 [0.0150, 0.0190], 38 times a random ranking (preferential attachment: 17 times). The ranking holds at an earlier cutoff (0.946 vs 0.887), on a vascular literature with the headache model as is (0.937 vs 0.940 for a model trained there) and on Swanson-era literature, 1966 to 1984 (0.877 vs 0.808); it loses to vector similarity on every hard set. Calibrated at 2010, probabilities are 2.49 times too high at 2015 (0.97 after a prior shift that then fails in the era test). The pre-registered abstention rule failed (it dropped the best candidates); the amended logit-width rule keeps 81.8% of pairs at ROC AUC 0.941.

**Swanson replays**, closed discovery, frozen method v2c (`data/swanson-v2-summary.json`; reproduce: `npm run swanson`, then `node pipeline/cli.ts summary`):

| Case (cutoff) | Role | Bridges | Recall@10 | Count | Plain (no IDF) | Random |
|---|---|---|---|---|---|---|
| Fish oil / Raynaud (1985) | development | 3 | 0.667 | 0.333 | 0.667 | 0.208 |
| Magnesium / migraine (1987) | held-out | 11 | 0.182 | 0.091 | 0.182 | 0.025 |
| Arginine / somatomedin C (1989) | held-out | 2 | 0.5 | 0.5 | 0.5 | 0.012 |
| Estrogen / Alzheimer (1995) | held-out | 1 | 0 | 0 | 0 | 0.019 |

Random is the expected recall of a random order of the same candidates (`pipeline/replay.ts`). Two further cases were dropped because their bridge lists could not be verified.

**Verified sentences** (`eval/results/brief-g4.json`, `node eval/brief.ts`, measured before the agents existed, verifier v5): claude-haiku-5-5 had 49 of 53 sentences verified (raw support 92.5%), claude-sonnet-5-5 5 of 6 (83.3%); struck sentences are shown struck, so every sentence displayed as a fact is replayed. Since then the verifier ignores digits inside a concept name ("Caspase 3", a false strike seen in a live run). Limit: the checks are mechanical, not entailment.

**Protocol before results.** Each rule was committed before the results it governs (`git log`): eval protocol `e1b3f27` before results `3f0d0a0`; Swanson v2 `d63c952` before `c7759a8`; held-out cases `e7bfe3f` before `03ff65f`; amendments A2 to A4 `28cff55` before `b679b7f`; A5 `4bbe6d7` before `16550f6`. Protocols: [eval](docs/specs/2026-12-08-eval-protocol.md), [Swanson](docs/specs/2026-12-08-swanson-protocol.md).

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
docs/       specs, plans, MCP guide, run times, design, video, Devpost text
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

`--depth 1` skips the history (earlier cuts of the demo video): about half the download. `--onnxruntime-node-install=skip` (as in CI) stops onnxruntime-node, used only by `npm run build:embeddings`, from downloading CUDA binaries on Linux, whose URL answered 301 on 2026-12-09; nothing above needs them. `npm run mcp:smoke` needs the Relate CLI (step 4 of Try it). `npm test` includes the keyless replay of the three recorded runs. `npm run eval` reruns everything from the local OpenAlex cache (about 9 min); the cache (`data/raw/`) is not committed, so in a fresh clone it first refetches the benchmark corpora from OpenAlex (`OPENALEX_API_KEY` in `.env`), while `npm run eval -- verify` needs neither; `npm run build:data` refetches from OpenAlex with `OPENALEX_API_KEY` in `.env`. With `ANTHROPIC_API_KEY` in `.env`, `node scripts/record-trace.ts <slug> "<question>"` records a new run and `node scripts/stress-agents.ts` runs the stress questions. CI ([ci.yml](.github/workflows/ci.yml)) runs the tests, the typecheck, this number check, the stores, the replay, the MCP smoke test and `eval -- verify` on every push.

**Costs, as recorded.** OpenAlex, complete bridge literatures: 0.091 USD (fish oil), 0.085 (migraine), 0.326 (somatomedin, inflated by retries counted as billed), 0.0321 (estrogen) (`replay.json`, `b_step_cost_usd`). Claude, gate G4 measurement: 0.0305 USD for 10 briefs. Images: kie.ai, ledger in [`docs/design/kie-ledger.md`](docs/design/kie-ledger.md).

## Limitations

- Four Swanson cases, one used for development; held-out closed discovery fails its bar.
- The agents' answers to free questions are not measured against ground truth; the critic checks that each sentence matches the graph, not that the lead is right. Outside medicine (OpenAlex keywords), nothing is measured.
- Without an OpenAlex key, a visitor gets a few live questions a day per connection, on a sample of 1,000 works per literature.
- Terms are MeSH descriptors, OpenAlex keywords and title phrases, not full text; a new co-mention can be an indexing change.
- On a keyword graph (questions outside medicine, like the data centers example), the critic's check that every concept named in a sentence belongs to its cited paths covers MeSH concepts only, so it finds nothing to check there (its `terms-in-text` queries return 0 rows in the Cypher log); paths, counts, years and cited works are still replayed.
- The planner can pick literatures a human would not; the answer shows which ones it used, with their counts. The analyst's choice is an LLM judgment over the ranked bridges and can skip a top-ranked one (Blood Viscosity in the 1985 recorded run). Pairs that share only a word (blockchain and quantum gravity: "chains", "ghosts") still get leads; the minimum-evidence rule does not stop them.

## AI tools used

Built with Claude Code (`claude-opus-5-5`) orchestrating sub-agents per lane. In the product, the planner, the analyst's choice and the writer call `claude-haiku-5-5` with the visitor's own key; the recorded runs were made with the same model. Paper embeddings: all-MiniLM-L6-v2, computed offline. Images (agent portraits, scene): GPT Image (`gpt-image-2-5`) on kie.ai. Full disclosure: [docs/devpost.md](docs/devpost.md).

## Credits and license

Swanson DR, Perspect Biol Med 1986;30(1):7-18, 1988 and 1990; Smalheiser and Swanson, Neurology 1996; DiGiacomo, Kremer and Shah, Am J Med 1989. [OpenAlex](https://openalex.org) (CC0) and NLM MeSH. AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast (Krenn et al., arXiv 2210.00881). [Relate by Neo4j](https://relatedb.ai) 1.6.0. MIT license ([LICENSE](LICENSE)).
