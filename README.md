<p align="center">
  <a href="https://solanathouu.github.io/unlinked/"><img src="docs/img/ask-answer.jpg" width="100%" alt="The answer screen of the live site for the recorded 1985 example: the bridge word Blood Viscosity, the line that says no work of the sample names both fish oil and Raynaud's syndrome, the two sentences with the critic's verdicts, and the 3D graph of the fetched works with the bridge path lit"></a>
</p>

<h1 align="center">Unlinked</h1>

<p align="center"><b>Ask a question across the scientific literature.</b><br>
Five agents fetch the papers from OpenAlex, build a Relate graph in your browser, query it with named Cypher,<br>
and answer with leads (concepts that bridge two fields) whose every sentence is replayed in the graph.</p>

<p align="center">
  <a href="https://github.com/solanathouu/unlinked/actions/workflows/ci.yml"><img alt="CI: tests, typecheck, number check, Relate stores, MCP smoke test, benchmark verify" src="https://github.com/solanathouu/unlinked/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/solanathouu/unlinked/actions/workflows/pages.yml"><img alt="Live site deploy" src="https://github.com/solanathouu/unlinked/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://relatedb.ai"><img alt="Relate 1.6.0: WASM, Node, CLI, MCP" src="https://img.shields.io/badge/Relate-1.6.0%20%C2%B7%20WASM%20%C2%B7%20Node%20%C2%B7%20MCP-1B3350"></a>
  <img alt="TypeScript strict, checked in CI for the Node code and the site" src="https://img.shields.io/badge/TypeScript-strict-1B3350">
  <img alt="Node 22.18 or later" src="https://img.shields.io/badge/node-%3E%3D22.18-1B3350">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-7A8696"></a>
</p>

<p align="center">
  <b><a href="https://solanathouu.github.io/unlinked/">Live demo</a></b> (no install, no key) ·
  <a href="https://solanathouu.github.io/unlinked/video/unlinked.mp4">Video</a> ·
  <a href="#run-it">One command</a> ·
  <a href="#how-relate-is-used">How Relate is used</a> ·
  <a href="#evaluation">Evaluation</a> ·
  <a href="#for-reviewers-where-the-evidence-is">For reviewers</a>
</p>

## At a glance

**Words used.** A *lead* is a path A, B, C: two literatures that rarely meet (A, C) and a concept that links them (the *bridge*, B). *Named Cypher* is a query kept as a file in [`queries/`](queries/) and called by name. A *concordance* is a concept that 3 or 4 literatures all share. *Replayed* means a sentence's paths, counts, years and cited works were queried again in Relate and found. *v2c* is the bridge ranking frozen before the evaluation; *v2d* adds a filter on generic bridges (the most frequent 1% of the vocabulary), a post hoc amendment the agents adopted by a rule committed before their runs.

| Proof | What we measured |
|---|---|
| **Swanson, replayed as of 1985** | Fish oil and Raynaud's disease, the literature frozen at the end of 1985 (Swanson published the link in 1986, the trial followed in 1989). On that snapshot his bridge Blood Viscosity ranks 2nd of all candidates (v2c). In the recorded example on the site, the analyst's first lead is Blood Viscosity. |
| **Frozen 2015 benchmark** | 70,285 headache and pain papers frozen at the end of 2014: which never-linked pairs of concepts are first printed together in 2015 to 2019? ROC AUC 0.946, against 0.886 for preferential attachment; with 0.04% positives, PR AUC 0.0164 against 0.0073. |
| **Across 3 and 4 literatures** | Ten questions fixed before the runs, each run once, live: all 10 answered with a concordance across 3 or 4 literatures, 9 of 10 met the success rule (the bar set beforehand: 6), 39 of 40 concordance sentences replayed in the graph, none judged contradicted. The failure: our critic struck a sentence over a word ("running through" read as the concept Running). |
| **Where it fails** | Three held-out Swanson cases: median recall at 10 of 0.182, above raw counts (0.091), below the 0.25 bar we set before the test. Said here, in the [report](eval/results/REPORT.md) and in [docs/evaluation.md](docs/evaluation.md). |

Every decimal figure in this README appears in a committed result or measurement file, and CI fails if one does not ([`scripts/check-numbers.ts`](scripts/check-numbers.ts) lists the files; integer counts are checked by hand).

A real answer, from the recorded 1985 example (both sentences replayed in the graph):

```text
Lead 1: Fish Oils - Blood Viscosity - Raynaud Disease                                    [replayed]
No work of the sample is indexed with both Fish Oils and Raynaud Disease, but Blood Viscosity may
bridge them as a hypothesis suggested by the literature, so fish oil could possibly help people
with Raynaud's syndrome. Its strongest support is 2 works for Fish Oils and Blood Viscosity, first
in 1984, such as "Beneficial effect of fish oil on blood viscosity in peripheral vascular disease",
plus 9 works for Blood Viscosity and Raynaud Disease, first in 1965.
```

Counts in an answer are counted in the sample the agents fetched for the question (1,000 works per literature without an OpenAlex key); the counts in [Evaluation](#evaluation) are on each case's full committed snapshot, which is why Blood Viscosity has 9 works with Raynaud here and 38 there. Both sentences are "not addressed" by the critic's meaning check: a lead is a hypothesis no single source states, so its own sources rarely address it; the check exists to catch a sentence its sources contradict.

## Why

In 1986 Don Swanson noticed that papers on Raynaud's disease reported high blood viscosity and platelet aggregation, while separate papers on fish oil reported that it lowers both. The two literatures never cited each other; a double-blind trial followed in 1989 (DiGiacomo, Kremer and Shah, Am J Med). That is the A, B, C model of literature-based discovery: A and C never meet, but share bridges B.

A search engine finds papers. It does not find the link nobody has written down, because that link lives in no single paper: it is a path across two literatures. A graph is the natural place for it, and Relate lets that graph be built in the reader's own browser, per question, in seconds.

**Who it is for**
- **R&D scouting:** which mechanism links my field to an application nobody has tried?
- **Grant writers:** is this combination really unexplored, and which papers support the link on each side?
- **Systematic reviewers:** which pairs of topics have evidence on both sides but few papers that study them together?

Each lead comes with its counts, its path and the papers behind each edge, so the reader can judge it.

## Run it

**In the browser, nothing to install:** open the [live demo](https://solanathouu.github.io/unlinked/) and click an example. Without a key it replays a recorded run: every Cypher query runs again in your tab and every sentence is replayed again in the graph (the meaning verdicts, which need an LLM, are the recorded ones). With your Anthropic key (**Your keys**), ask anything.

<p align="center"><img src="docs/img/demo.gif" width="100%" alt="Screen recording of the live site, played at one and a half times real speed: the 1985 example is clicked, the agents fetch the two literatures and the graph grows, the answer Blood Viscosity appears, Show more opens the sentences, the agents and the Cypher log, then the example across fish oil, Raynaud's disease and migraine answers Prostaglandins, a concept all three literatures meet"></p>
<p align="center"><sub>The live site, recorded in a fresh browser with no key, played at one and a half times real speed: two recorded examples replayed, Show more, and the answer across three literatures.</sub></p>

**One command** (Node 22.18 or later, no key), Swanson's case from the committed snapshot:

```bash
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil
```

**Over MCP, in Claude Code or any MCP client** (needs the [Relate CLI](https://relatedb.ai) 1.6.0 on your PATH): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil` prints the `claude mcp add` line for a read-only Relate server; a Claude Code skill ships in [`.claude/skills/unlinked`](.claude/skills/unlinked/SKILL.md) ([docs/mcp.md](docs/mcp.md)).

### Keys: what needs what

| You want | Key needed | What happens |
|---|---|---|
| The four example questions (one across 3 literatures) | none | Recorded runs, replayed: no call to OpenAlex or Anthropic; queries and verification run again in your tab. |
| Two topics joined by "and" | none | Live from OpenAlex, no LLM: the top-ranked bridges, template sentences, replayed. Subject to OpenAlex's allowance without a key. |
| Any other question | your Anthropic key | The planner, the analyst's choice, the writer and the critic's meaning check call `claude-haiku-5-5` from your tab. |
| More than a few live questions a day, a bigger sample | your OpenAlex key (optional, free at openalex.org) | Without it OpenAlex allows a few live runs a day per connection (a jury sharing one network shares that allowance) and the sample is 1,000 works per literature; with it, 4,000. |

**What to look at in 60 seconds:** click the 1985 example (or [open it directly](https://solanathouu.github.io/unlinked/?ask=As%20of%201985%2C%20could%20fish%20oil%20help%20people%20with%20Raynaud%27s%20syndrome%3F)); watch the agents work one after the other (Link, the mascot, follows the one at work) while the graph of the fetched works grows; the answer is one word, the bridge, with the line that says what the graph shows and the critic's two readings under each sentence; the arrows switch bridges and the graph turns to each; **Show more** opens every sentence as the critic read it, the five agents, what the queries ranked first, and every Cypher query run on the graph with its parameters, rows and time. **How we know it works** (top right) is the proof page: Swanson as of 1985 and the frozen benchmark. **Stop this run** ends a run and returns to the question. The question is kept in the address (`?ask=`): a link to an example replays it, a link to a live question fills the field and waits for **Ask**.

Both keys go in the **Your keys** panel. They stay in your browser (`localStorage`) and are sent only to `api.anthropic.com` and `api.openalex.org`, from your tab, never to this site. **Forget my keys** erases them. Step by step, with timings: [docs/run.md](docs/run.md).

## What happens when you ask

```mermaid
flowchart TB
  Q([Your question]) --> P[Planner: picks 2 to 4 literatures and a cutoff year]
  P --> R[Researcher: fetches the works from OpenAlex, from your tab]
  R --> G[(Relate store, WASM, in a worker)]
  G -->|named Cypher: closed-discovery-v2d, edge-evidence| A[Analyst: ranks bridges and concordances, picks]
  A --> W[Writer: two sentences per lead, citing paths and works]
  W --> C[Critic: replays every sentence]
  C -->|path-replay, edge-evidence, terms-in-text| G
  C --> ANS([Answer: leads with paths, sources and verdicts])
```

Every step on screen is a real tool call, emitted as it happens ([`core/agents.ts`](core/agents.ts), event contract [`core/agent-events.ts`](core/agent-events.ts)):

| Agent | Does | Tool |
|---|---|---|
| Planner | names the literatures the question is about (subject and target), never a mechanism that would give the answer away; reads "as of 1985" as a graph frozen at that year; declines what the literature cannot answer | `claude-haiku-5-5`, structured JSON |
| Researcher | fetches each literature (a seeded sample) and builds one Relate store | OpenAlex from the tab, Relate WASM |
| Analyst | ranks the bridges of every pair with `closed-discovery-v2d`, picks those that answer the question, reads their evidence with `edge-evidence` | named Cypher; `claude-haiku-5-5` can only select bridges a query returned |
| Writer | two sentences per lead: what the graph shows, then the evidence | `claude-haiku-5-5`, JSON citing paths and works |
| Critic | replays every sentence in the graph (paths, counts, years, cited works, concepts), a failing sentence is struck with its reasons; reads each sentence that cites works against those sources (supported, contradicted, not addressed) | [`core/brief.ts`](core/brief.ts) with `path-replay`, `edge-evidence`, `terms-in-text`; [`core/meaning.ts`](core/meaning.ts), `claude-haiku-5-5` |

The 3D view draws one dot per fetched work, grouped by literature, lights each path as the analyst finds it, and turns to a bridge when you pick it (in the list, with the arrow keys, or on its label in the graph). Without WebGL, or with reduced motion, the same data is drawn in 2D ([`web/src/graph3d/flat.ts`](web/src/graph3d/flat.ts)). The page is [`web/src/word/`](web/src/word/).

**Recorded runs are replays, not videos.** On the site the store is rebuilt from the recorded rows, each recorded query runs again in your tab and the critic replays every sentence in the graph again (its meaning verdicts, which need an LLM, are the recorded ones); [`core/agents.test.ts`](core/agents.test.ts) checks in CI that the replay equals the recording.

**What we measured on the agents** (protocols and every run: [docs/agents.md](docs/agents.md)):
- On Swanson's four cases, as of each cutoff, 3 live runs each (12 runs), with the code as shipped (measured 2026-12-11, [results](eval/results/agents-swanson-v2d-wording.json)): a published bridge is among the leads in 8 of 12 runs with the LLM analyst (the bar fixed beforehand: 7) and in 6 of 12 when the leads are simply the top-ranked bridges; 71 of 72 sentences replayed. They win on different cases: for fish oil the ranking puts Blood Viscosity first in all 3 runs and the analyst keeps it in 2; for magnesium the analyst keeps Seizures (Swanson's epilepsy, ranked 4th) in all 3, while the ranking's top 3 have no published bridge. Earlier figures do not compare run for run: the OpenAlex data moved during 2026-12-10 (the same measure gave 8 and 9 of 12 that morning, 7 and 6 that evening on the code shipped then). An instruction telling the analyst which kinds of bridge to skip gave 4 of 12 and was withdrawn, by the rule written before the runs ([amendment](docs/specs/2026-12-10-agents-fixes-amendment.md)). A second amendment, also committed before its runs ([amendment 2](docs/specs/2026-12-11-agents-fixes-amendment-2.md)), changed wording and the meaning check only: the planner says the graph counts co-mentions, not citations, and promises no answer; the writer varies its sentence frames, says "earliest in this sample" and names no concept outside its pack; the meaning check reads only sentences that cite works and is told that an off-topic source does not support a sentence. The page shows what the ranking put first next to the analyst's picks (under **Show more**).
- 12 stress questions (medicine, engineering, environment, computing, a bare topic, French, not science, two unrelated fields), shipped code (measured 2026-12-11, [results](eval/results/agents-stress-v2d-wording.json)): 9 answered, 1 declined ("What is the meaning of life?"), 2 stopped because the planner named a single literature ("What could make lithium-ion batteries safer?" and the bare topic "fish oil"), 53 of 54 sentences replayed (the struck one, for the French question on cement, cites a work the replay does not find as evidence of its path). These are the questions we debugged on, not held out.
- A pair needs a bridge with at least 3 works on each side, or the run says the fields share too little; it declined none of these questions, so pairs that share only a word (blockchain and quantum gravity) still get leads.
- Across 3 and 4 literatures ([protocol](docs/specs/2026-12-10-multi-literature-protocol.md), committed before the runs; [results](eval/results/multi-literature.json), `node scripts/multi-literature.ts`): ten questions run once each, 9 of 10 succeed under the rule fixed beforehand (at least 6), 99 of 101 sentences replayed, 39 of 40 concordance sentences. A concordance is ranked by the named query `concordance` (each literature must share the concept, not only the strongest two) and every concordance sentence is replayed by `concordance-replay`.
- The critic's meaning check ([protocol](docs/specs/2026-12-10-meaning-check-protocol.md), [results](eval/results/meaning-check.json)): on the 12 stress questions (the morning run of 2026-12-10, when it still read every sentence), 28 of 54 sentences supported, 26 not addressed, 0 contradicted. Two independent passes agree on 0.796 of the verdicts, under the 0.80 we required before letting a verdict strike a sentence, so the verdicts are shown and strike nothing.
- The four examples on the site were recorded once each with v2d and the meaning check (2026-12-10) and kept as they came; [`core/agents.test.ts`](core/agents.test.ts) replays all four in CI.

## How Relate is used

| Relate feature | Where | Checked by |
|---|---|---|
| **WASM in a browser worker**: a fresh store per question, built in the tab from 2 to 4 literatures. The pipeline turns all fetched works into a term graph and loads into Relate every edge the bridge ranking needs (lossless for it, [`pipeline/snapshot-rows.ts`](pipeline/snapshot-rows.ts)) and the evidence works behind the top bridges (1985 example: 1,178 works fetched, 98 evidence works, 344 concepts, 458 co-occurrence edges in the store); the agents then rank and replay in Relate, with named Cypher only | [`web/src/graph.worker.ts`](web/src/graph.worker.ts), [`core/multi-snapshot.ts`](core/multi-snapshot.ts) | the live demo lists every query with its row count and time under **Show more**; CI replays the same rows and named queries on the Node binding (`core/agents.test.ts`) |
| **Node** (`@relate/relate`): the stores of the Swanson cases and the benchmark | [`pipeline/store.ts`](pipeline/store.ts), [`eval/relate-check.ts`](eval/relate-check.ts) | CI: `pipeline/cli.ts store`, `bin/unlinked.js swanson` |
| **CLI and read-only MCP**: `relate serve --mcp --read-only`, exposing `get_schema` and `read_cypher` only | [`mcp/smoke.ts`](mcp/smoke.ts), [`.mcp.json`](.mcp.json) (after `node bin/unlinked.js store`, about 1 s per case), [docs/mcp.md](docs/mcp.md) | CI: `npm run mcp:smoke` on the CLI pinned to 1.6.0 with its checksum |
| **Named Cypher, one file per query**, the same text in the three runtimes and the agents' only tools: no agent writes Cypher | [`queries/`](queries/), loaded by `deps.queryText(name)` in [`core/agents.ts`](core/agents.ts) | each query shown under **Show more** with its parameters, row count and time |
| **Concordances**: one concept shared by 3 or 4 literatures, ranked and replayed in Cypher | [`concordance.cypher`](queries/concordance.cypher), [`concordance-replay.cypher`](queries/concordance-replay.cypher), [`core/multi-snapshot.ts`](core/multi-snapshot.ts) | `core/concordance.test.ts` (query and TypeScript agree), [`eval/results/multi-literature.json`](eval/results/multi-literature.json) |
| **Time machine as a Cypher filter** on dated `years` lists: one store, every year, no copies | [`closed-discovery.cypher`](queries/closed-discovery.cypher) | Swanson replays as of each cutoff |
| **Link-prediction metrics in Cypher** with `COUNT {}` (Relate has no GDS) | [`eval/queries/features.cypher`](eval/queries/features.cypher) | `npm run eval`: equal to TypeScript on 200 test pairs |
| **Vector + full-text hybrid** fused by reciprocal rank in one `CALL () { ... UNION ALL ... }` statement | [`hybrid-evidence.cypher`](queries/hybrid-evidence.cypher) | run by the CLI (`query <case> hybrid-evidence`); the `/app/` page runs its full-text arm only (no embedding model in the browser) |
| **Cypher and TypeScript agree**: every snapshot is ranked twice and compared | [`pipeline/replay.ts`](pipeline/replay.ts) | `cypher_check` in each `data/snapshots/*/replay.json` |

**Graph model** (one store per case or per question, [data contract](docs/specs/2026-12-08-data-contract.md)):

```
(:Work {id, title, year, doi, lits, open, sentence, sentence_terms, embedding})-[:MENTIONS]->(:Term)
(:Term {id, name, kind, df, first_year, years, open_years, bg_df, idf, hub, mech, generic})
(:Term)-[:CO_OCCURS {n, first_year, years, open_years}]-(:Term)   // years: one entry per co-mentioning paper
```

Indexes: full-text `term_name` and `work_text` (title, sentence), cosine vector index `work_embedding` (384 dimensions, all-MiniLM-L6-v2 computed offline, CLI and MCP only).

**The time machine is a filter, not a copy per year:**

```cypher
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, df_a, df_c, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
```

```mermaid
flowchart LR
  Q[queries/*.cypher<br>one file per query] --> WASM[Browser worker<br>@relate/relate-wasm] --> AG[Five agents on the page]
  Q --> NODE[Node<br>@relate/relate] --> CLI[CLI via npx]
  Q --> MCP[relate serve --mcp --read-only] --> CC[Claude Code, any MCP client]
```

All queries, their outputs and the measured times: [docs/relate.md](docs/relate.md).

**Notes for the Relate team**, learned on 1.6.0 (vector score scaling, the parameter size budget, `SEARCH` with full-text, read-only MCP and `CALL`, OPFS in a second tab): [docs/relate.md](docs/relate.md#notes-for-the-relate-team-learned-on-160).

## Evaluation

All figures: [`eval/results/scoreboard.json`](eval/results/scoreboard.json), [`data/swanson-v2-summary.json`](data/swanson-v2-summary.json), and [`eval/results/REPORT.md`](eval/results/REPORT.md) for every table, interval and failure. 95% bootstrap intervals, 1000 resamples, seed 20261208. Every protocol was committed before its results ([`docs/specs/`](docs/specs/)).

**Temporal benchmark** (design of AGATHA and Science4Cast): the MeSH co-occurrence graph of 70,285 headache and pain papers frozen at the end of 2014; which never-linked pairs get co-mentioned in 2015 to 2019? 4,980 do, out of 11,492,207 candidates (0.04%). Logistic regression on path features, Platt calibration, every baseline on the same pairs. Reproduce: `npm run eval`, or keyless from the frozen test inputs: `npm run eval -- verify` (in CI).

| Test, cutoff 2015 | ROC AUC | Hard set ROC AUC | Hit@10 (open discovery) |
|---|---|---|---|
| **Unlinked** | **0.946** [0.944, 0.949] | 0.737 [0.727, 0.746] | **0.387** [0.330, 0.447] |
| Preferential attachment | 0.886 [0.881, 0.890] | 0.538 [0.527, 0.549] | 0.247 [0.200, 0.293] |
| Adamic-Adar | 0.927 [0.924, 0.931] | 0.636 [0.625, 0.645] | 0.313 [0.260, 0.370] |
| Vector similarity (TF-IDF cosine) | 0.909 [0.905, 0.913] | **0.794** [0.786, 0.803] | 0.313 [0.260, 0.370] |

**Swanson replays**, closed discovery, frozen method v2c (reproduce: `npm run swanson`, then `node pipeline/cli.ts summary`):

| Case (cutoff) | Role | Bridges | Recall@10 | Count | Plain (no IDF) | Random |
|---|---|---|---|---|---|---|
| Fish oil / Raynaud (1985) | development | 3 | 0.667 | 0.333 | 0.667 | 0.208 |
| Magnesium / migraine (1987) | held-out | 11 | 0.182 | 0.091 | 0.182 | 0.025 |
| Arginine / somatomedin C (1989) | held-out | 2 | 0.5 | 0.5 | 0.5 | 0.012 |
| Estrogen / Alzheimer (1995) | held-out | 1 | 0 | 0 | 0 | 0.019 |

Random is the expected recall of a random order of the same candidates ([`pipeline/replay.ts`](pipeline/replay.ts)). Two further cases were dropped because their bridge lists could not be verified. As of 1985, Blood Viscosity has 38 papers with Raynaud and 2 with fish oil; the model score of the pair rose before the discovery, 0.052 in 1981 and 0.129 in 1985 (90% interval 0.098 to 0.170), read as a score, not a probability. [`/app/`](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985) plays the years to 1989; [`/story/`](https://solanathouu.github.io/unlinked/story/) prints the two literatures year by year.

**Failures, said plainly** (all of them, with numbers: [docs/evaluation.md](docs/evaluation.md)):
- **The held-out test fails its bar.** Declared before the runs: median held-out recall at 10 above the count baseline and at least 0.25. Over three held-out cases it is 0.182 (count 0.091, random 0.019).
- **IDF adds nothing on the Swanson cases**, and **open discovery does not reach fish oil** from Raynaud alone (0 papers in the open corpus by 1985), which is why the agents ask for the literatures.
- On the benchmark's **hard set, plain vector similarity beats us** (ROC AUC 0.794 vs 0.737), and probabilities do not transfer across corpora.

## Built to be checked

- **No decimal figure without a file.** `npm run check:numbers` fails CI if a decimal figure in the README, the Devpost text or the main docs is not found in a committed result or measurement file, or if a dash slipped in.
- **Protocols before results.** Each test has a protocol in [`docs/specs/`](docs/specs/), committed before its run; the git history shows the order.
- **CI on every push** ([ci.yml](.github/workflows/ci.yml), Node 24): strict typecheck of the Node code and of the site (`web/`), the `node:test` suites of `core/`, `pipeline/` and `eval/`, the number check, the Relate stores built from the snapshots, the Swanson replay, the Relate CLI downloaded at 1.6.0 and checked against its published SHA256, the MCP smoke test, and every benchmark metric recomputed from the frozen inputs.
- **No build step for Node.** The CLI and the pipeline are TypeScript run by Node's type stripping (`erasableSyntaxOnly`), so the code you read is the code that runs.
- **Replays, not recordings.** A recorded agent run stores the rows and the decisions, never the result screen: the site and CI execute it again.
- **Keys stay with the user.** The site has no backend; keys live in `localStorage` and go only to Anthropic and OpenAlex.

## Repository layout

```
bin/        CLI entry for npx (native type stripping, no build step)
core/       agents, event contract, multi-literature store builder, verifier, meaning check, features, model, calibration
pipeline/   OpenAlex client, terms, graph, Relate store, snapshots, Swanson replay
queries/    named Cypher shared by the web app, the agents, the CLI and MCP
eval/       temporal benchmark, agents measurements, frozen inputs, results (eval/results/)
mcp/        read-only MCP smoke test
web/        Vite + TypeScript site on Relate WASM: the tool page (home, src/word/), proof/, app/, story/; GitHub Pages
data/       committed snapshots, recorded agent runs (data/traces), MeSH trees, Swanson summary
docs/       agents, evaluation, Relate and run details, MCP guide, run times, protocols (specs/), design, video sources
scripts/    record-trace.ts, stress-agents.ts, check-numbers.ts
```

## For reviewers: where the evidence is

| Criterion | Where to look |
|---|---|
| Relate and connected context | [How Relate is used](#how-relate-is-used), [`queries/`](queries/), [`web/src/graph.worker.ts`](web/src/graph.worker.ts), [`mcp/smoke.ts`](mcp/smoke.ts), [docs/relate.md](docs/relate.md) |
| Ease of running | the [live demo](https://solanathouu.github.io/unlinked/) with no key, the [one-line `npx`](#run-it), [docs/run.md](docs/run.md) with measured times ([docs/run-times.md](docs/run-times.md)) |
| Functionality | [`core/agents.ts`](core/agents.ts), [`core/brief.ts`](core/brief.ts), [`core/agents.test.ts`](core/agents.test.ts), the [CI runs](https://github.com/solanathouu/unlinked/actions/workflows/ci.yml) |
| Usefulness | [Why](#why), the Swanson replays and the benchmark in [Evaluation](#evaluation), [docs/agents.md](docs/agents.md) |
| Documentation | this README, [`docs/`](docs/), [CONTRIBUTING.md](CONTRIBUTING.md), the protocols in [`docs/specs/`](docs/specs/) |
| Honesty of the claims | [Failures](#evaluation), [Limitations](#limitations), [`scripts/check-numbers.ts`](scripts/check-numbers.ts) |

## Reproduce

```bash
git clone --depth 1 https://github.com/solanathouu/unlinked && cd unlinked && npm ci --onnxruntime-node-install=skip
npm test && npm run check:numbers
npm run swanson && npm run mcp:smoke
npm run eval -- verify
npm run dev
```

What each step needs (the Relate CLI for `mcp:smoke`, keys for recording runs) and why the flags: [docs/run.md](docs/run.md).

## Limitations

- Four Swanson cases, one used for development; held-out closed discovery fails its bar.
- The agents' answers to free questions are not measured against ground truth; the critic checks that each sentence matches the graph, not that the lead is right. Outside medicine (OpenAlex keywords), nothing is measured.
- Without an OpenAlex key, a visitor gets a few live questions a day per connection, on a sample of 1,000 works per literature.
- Terms are MeSH descriptors, OpenAlex keywords and title phrases, not full text; a new co-mention can be an indexing change.
- On a keyword graph (questions outside medicine), the critic's concept check covers MeSH terms only; paths, counts, years and cited works are still replayed.
- The planner can pick literatures a human would not; the answer shows which ones it used. The analyst's choice is an LLM judgment and can skip a top-ranked bridge. Pairs that share only a word (blockchain and quantum gravity, latest run: "quantum computing", "ghosts", "derivatives") still get leads.

## Prior work and third-party tools

Prior work: none. The repository was started on 2026-12-08, inside the contest period (first commit `690d8ba`); no earlier code of ours is reused. Third-party tools: [Relate by Neo4j](https://relatedb.ai) 1.6.0 (`@relate/relate`, `@relate/relate-wasm`, the Relate CLI), [three.js](https://threejs.org) 0.187 (3D graph), [Vite](https://vite.dev) and TypeScript (build), `@anthropic-ai/sdk` (Claude calls), `@huggingface/transformers` with all-MiniLM-L6-v2 (paper embeddings, offline), the [OpenAlex](https://openalex.org) API (CC0 data) and NLM MeSH, the Switzer typeface (Indian Type Foundry, Fontshare, ITF Free Font License).

## AI tools used

Built with Claude Code (`claude-opus-5-5`) orchestrating sub-agents per lane. In the product, the planner, the analyst's choice, the writer and the critic's meaning check call `claude-haiku-5-5` with the visitor's own key; the critic's replay in the graph uses no LLM; the recorded runs were made with the same model. Paper embeddings: all-MiniLM-L6-v2, computed offline. Images (the paper and plate textures of `/story/`, and the agent portraits of an earlier version): GPT Image (`gpt-image-2-5`) on kie.ai. Demo video: the voice-over (text to speech) and the music (Eleven Music) were generated with ElevenLabs; the footage is the live site and renders of its own three.js scene. Full disclosure: [docs/devpost.md](docs/devpost.md).

## Credits and license

Swanson DR, Perspect Biol Med 1986;30(1):7-18, 1988 and 1990; Smalheiser and Swanson, Neurology 1996; DiGiacomo, Kremer and Shah, Am J Med 1989. [OpenAlex](https://openalex.org) (CC0) and NLM MeSH. AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast (Krenn et al., arXiv 2210.00881). [Relate by Neo4j](https://relatedb.ai) 1.6.0. MIT license ([LICENSE](LICENSE)). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
