# Devpost submission text

Paste each section into the matching Devpost field. Every figure is checked by `npm run check:numbers` against committed result files.

## Project name

Unlinked

## Tagline

Find the bridges between scientific literatures that never cite each other, on a Relate graph you can rewind: frozen at 1985, it ranks Swanson's fish oil bridges before the trial.

## Links

- Live demo (no install, no key): https://solanathouu.github.io/unlinked/
- Code: https://github.com/solanathouu/unlinked
- One command: `npx -y github:solanathouu/unlinked swanson`

## Inspiration

In 1986 Don Swanson, an information scientist, read two medical literatures that never cited each other. One said Raynaud's disease patients have high blood viscosity and overactive platelets. The other said dietary fish oil lowers blood viscosity and platelet aggregation. He put them together without running an experiment, and in 1989 a double-blind trial (DiGiacomo, Kremer and Shah, Am J Med) followed. Swanson called it "undiscovered public knowledge": the answer was already published, in two places that did not talk to each other.

Literature-based discovery has been studied for decades, but most tools are either a notebook on a private dataset or a vector search that returns "similar" papers. We wanted the opposite: a graph you can open in a browser, rewind to any year, and audit down to the sentence, with a score that is tested against history and against the baselines that usually win this task.

## What it does

- Builds, from OpenAlex, a Relate graph of papers and the medical concepts they mention (MeSH descriptors and title phrases), every co-mention dated.
- Closed discovery: given two topics A and C, ranks the bridge concepts B, with counts, 95% Wilson intervals, and the actual papers and abstract sentences behind each edge.
- Open discovery: given A alone, ranks the concepts never linked to A, through their paths.
- A time machine: a year slider that re-runs every query on "the graph as of 31 December of that year". Press Play and watch 1985 become 1989.
- A model score for the pair, a calibrated probability that the two get printed together within five years, with a 90% interval, or "not enough evidence".
- A verified brief (optional, with your own Anthropic key, stored only in your browser): Claude writes a few sentences, each cites a path, and every path, number, year and concept is replayed in Cypher; a sentence that fails is shown struck, never as a fact.
- The same graph for your AI assistant: a read-only Relate MCP server and a project skill for Claude Code.

What it showed on Swanson's own case, with the literature frozen at the end of 1985: Blood Viscosity is the number 2 bridge between Raynaud's disease and fish oil, Platelet Aggregation number 10; recall at 10 of Swanson's three bridges is 0.667 against 0.333 for a count baseline. The model score for the pair rose from 0.052 in 1981 to 0.129 in 1985 (90% interval 0.098 to 0.170), a score from a model trained on another literature, so we call it a score, not a probability.

What it did not do, said plainly: starting from Raynaud alone, open discovery does not reach fish oil (0 fish oil papers in the open corpus by 1985); our first pre-registered method failed its gate; the held-out margin is thin; on popularity-matched pairs plain vector similarity beats us.

## How we built it

- Relate by Neo4j 1.6.0 everywhere, three runtimes, one set of queries: the same named Cypher files run in the browser (`@relate/relate-wasm` in a Web Worker, with an OPFS cache so the second visit skips the download), in a Node CLI (`@relate/relate`), and in `relate serve --mcp --read-only` for Claude Code.
- The time machine is a Cypher filter, not a copy per year: each co-occurrence edge carries a `years` list, and "as of year Y" is `size([y IN r.years WHERE y <= $year])`.
- No GDS in Relate, so the link-prediction features (common neighbours, Adamic-Adar, preferential attachment) are written in Cypher with `COUNT {}` subqueries, and checked against the TypeScript implementation: 200 pairs, 0 mismatches, largest difference 4.97e-14.
- Hybrid search in one statement: a vector index over all-MiniLM-L6-v2 paper embeddings (computed offline, int8) and a full-text index, fused by reciprocal rank inside `CALL () { ... UNION ALL ... }`.
- Everything heavy is precomputed in Node and committed as small snapshots; the browser and the CLI need no key and no network.
- TypeScript only, no build step for Node (native type stripping); `npx github:solanathouu/unlinked` runs the repository directly, measured at 14.7 s with an empty npm cache.
- Evaluation: a temporal benchmark in the style of AGATHA and Science4Cast. Freeze the graph of 70,285 headache and pain papers at the end of 2014 and predict which never-linked concept pairs get linked in 2015 to 2019. Logistic regression on path features, Platt calibration, 1000-resample bootstrap intervals, and every baseline scored on the same pairs.

## Challenges we ran into

- Our first method failed. Gate G1 v1 asked for Swanson's 3 bridges in the top 10 on the fish oil case; we got 2. We froze that result, wrote a v2 protocol before running it (title phrases, complete bridge literatures instead of samples, a mechanism-only restriction), chose it on the development case and ran it unchanged on held-out cases. It still finds 2 of 3, and the held-out gate passes on a thin margin (median recall at 10 of 0.341 against 0.295).
- Preferential attachment is a brutal baseline: it reaches ROC AUC 0.886 alone. We beat it (0.946), but on the hard set where popularity is matched, TF-IDF vector similarity wins (0.794 vs 0.737). We report it instead of hiding it.
- Probabilities drift. Calibrated at 2010, they were 2.49 times too high at 2015 because the base rate of new links fell. A prior-shift correction fixed it (0.97), then failed on the 1980 era test (1.18 without, 0.13 with), so it is off by default. A model moved to another literature ranks well but is 11.7 times too confident.
- Time leakage: OpenAlex keywords and topics are assigned today by a classifier, so we used only dated MeSH descriptors and title words, and kept the C literature out of the open-discovery corpus so the known answer could not leak.
- Relate 1.6.0 details we had to learn: vector scores are cosine mapped to [0, 1] (unrelated is about 0.5), properties cannot hold maps, parameters and statements have size budgets, so loads go in batches of 1000.

## Accomplishments that we're proud of

- A literature-based discovery demo that runs entirely in a browser tab on Relate WASM, where every count opens its Cypher.
- Protocols committed before results, with their commit hashes in the README, and every failure reported next to the wins.
- ROC AUC 0.946 against 0.886 for preferential attachment on the temporal benchmark, holding at an earlier cutoff (0.946), on another literature (0.937 as is), and on 1966 to 1984 literature (0.877 against 0.808).
- A verified brief: Claude Haiku's raw support rate is 92.5% (49 of 53 sentences), and the rest are shown struck, so 100% of the sentences displayed as facts are replayed in the graph.
- A README where every figure is checked against a committed result file by a script.

## What we learned

- A graph database is a good home for a time machine: store dated lists on edges, filter at query time, never copy the graph per year.
- The same Cypher in the browser, the CLI and MCP is the strongest kind of reproducibility: a judge, an agent and the app all get the same rows.
- In link prediction, the honest baselines (popularity, plain similarity) are strong; a model that does not show them is not evaluated.
- Calibration is a property of a corpus and a moment, not of a model.

## What's next

- Run the fourth held-out Swanson case (estrogen and Alzheimer), defined but not run within our OpenAlex cost cap.
- A live mode: pick any two topics, fetch them from OpenAlex with the user's key, and build the graph in the browser.
- Use the vector similarity that beats us on the hard set as a feature, under a new pre-registered protocol.
- Abstract terms, not only MeSH and titles, for older literatures.

## Built with

Relate by Neo4j 1.6.0 (`@relate/relate`, `@relate/relate-wasm`, Relate CLI MCP server), Cypher, TypeScript, Node.js, Vite, WebAssembly, OPFS, Web Workers, OpenAlex API, NLM MeSH, all-MiniLM-L6-v2 via `@huggingface/transformers`, Anthropic Claude API (`@anthropic-ai/sdk`), Model Context Protocol, GitHub Pages, GitHub Actions.

## AI tools used

- Development: the project was built with Claude Code running Claude Opus (`claude-opus-5-5`), which orchestrated sub-agents per lane (data pipeline, evaluation, web app, CLI and MCP, agent layer, docs). The human author set the goals, rules and gates, approved each spending and installation, and reviewed the results.
- In the product: the optional verified brief calls Claude Haiku (`claude-haiku-5-5`, default) or Claude Sonnet (`claude-sonnet-5-5`) through the Anthropic API with the user's own key, stored in the browser's localStorage and never in the bundle. Without a key, a template brief is generated and verified the same way.
- Embeddings: all-MiniLM-L6-v2, computed offline in Node and committed with the snapshots; no model runs in the browser.
- Images: the art direction images of the landing page were generated with GPT Image (`gpt-image-2-5`) on kie.ai (5 images at 0.050 USD each, ledger in `docs/design/kie-ledger.md`).
- The core (graph, ranking, confidence, evidence) uses no LLM and works with no key.
