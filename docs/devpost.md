# Devpost submission text

Paste each section into the matching Devpost field. Every decimal figure is checked by `npm run check:numbers` against committed result files (integer counts by hand).

## Project name

Unlinked

## Tagline

Ask a question and watch five agents find the hidden bridges between scientific fields that never cite each other, on a Relate graph built in your browser.

## Links

- Live demo (no install, no key for the examples): https://solanathouu.github.io/unlinked/
- Code: https://github.com/solanathouu/unlinked
- Demo video: https://solanathouu.github.io/unlinked/video/unlinked.mp4
- One command (Node 22.18 or later): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil` (13.0 s with an empty npm cache)

## Inspiration

In 1986 Don Swanson, an information scientist, read two medical literatures that never cited each other. One said Raynaud's disease patients have high blood viscosity and overactive platelets. The other said dietary fish oil lowers blood viscosity and platelet aggregation. He put them together without running an experiment, and in 1989 a double-blind trial (DiGiacomo, Kremer and Shah, Am J Med) followed. Swanson called it "undiscovered public knowledge": the answer was already published, in two places that did not talk to each other.

Most question-answering tools over papers retrieve similar text and summarize it. We wanted the opposite: agents that look for what sits between two fields, on a graph you can audit down to the query and the sentence, with a method tested against history and against the baselines that usually win this task.

## What it does

Unlinked finds hidden connections between scientific fields that never cite each other. You ask a question; five agents work one after the other, and the page shows the one at work, with Link, the mascot, beside its line:

- **Planner** names the literatures the question is about, 2 to 4, and never a mechanism that could connect them, which would give the answer away (Claude Haiku, structured JSON). "As of 1985" gets a graph frozen at that year.
- **Researcher** fetches each literature from OpenAlex, from your tab, and builds one Relate graph with the pipeline's own rules: concepts, dated co-occurrences, ranked bridges. A 3D graph grows as the works arrive, one dot per paper, grouped by literature.
- **Analyst** runs named Cypher queries on Relate for every pair of literatures (with 3 or 4 literatures, also the concordances: concepts all of them share), each logged with its parameters, row count and time, then picks the bridges that answer the question (it can only pick bridges a query returned). The paths light up in 3D.
- **Writer** writes two sentences per lead, each citing its path.
- **Critic** replays every sentence in the graph (paths, counts, years, cited papers, named concepts). A sentence that fails is shown struck, with its reasons, never as a fact.

The answer is one word, set large: the bridge the two literatures never said together. Under it, one line on what the graph shows (for example: no work in this sample names both fish oil and Raynaud's syndrome, up to 1985; Blood Viscosity meets both), the counts behind it, and the writer's sentences, each with the critic's two readings. Arrows switch to the other bridges, and the 3D graph beside the answer turns to each. "Show more" opens the detail: every sentence as the critic read it, with its paths and "Show the Cypher"; the five agents and what each did; what the queries ranked first next to the analyst's picks; every Cypher query run on the graph with its parameters, rows and time; the run's cost. The proof of the method has its own page, "How we know it works". Four example questions replay recorded runs with no key (fish oil and Raynaud as of 1985; fish oil, Raynaud's disease and migraine as of 1985, across three literatures; magnesium and migraine as of 1987; data centers today): every query is executed again and every sentence verified again in your tab. With your own Anthropic key (kept in your browser, erased by "Forget my keys"), any question runs live.

The proof is in medicine. Given fish oil and Raynaud's disease as printed by 1985, it ranks Swanson's bridges 2nd and 10th; on a frozen 2015 benchmark it beats the standard baselines; on three held-out cases it falls short of the bar we set:

- With the literature frozen at the end of 1985, Blood Viscosity is the number 2 bridge between Raynaud's disease and fish oil and Platelet Aggregation number 10: recall at 10 of Swanson's three bridges is 0.667, against 0.333 for a count baseline.
- Asked "As of 1985, could fish oil help people with Raynaud's syndrome?", the agents read only what was printed by the end of 1985, when no paper of the sample co-mentions the two; in the recorded example (one take, 2026-12-10) the analyst's first lead is Blood Viscosity, Swanson's bridge, then Epoprostenol and Prostaglandins, 6 of 6 sentences replayed. Over 3 live runs of the shipped code (2026-12-11) it keeps Blood Viscosity in 2, while the plain ranking puts it first in all 3.
- On a temporal benchmark (70,285 headache and pain papers frozen at the end of 2014, which never-linked pairs get co-mentioned in 2015 to 2019), ROC AUC 0.946 against 0.886 for preferential attachment.
- Across 3 and 4 literatures, ten questions fixed before the runs, each run once, live: all 10 answered with a concordance, 9 of 10 met the success rule (the bar set beforehand: 6), 39 of 40 concordance sentences replayed in the graph, none judged contradicted. The failure: our critic struck a sentence over a word ("running through" read as the concept Running).

What it did not do, said plainly: on three held-out Swanson cases median recall at 10 is 0.182 (count baseline 0.091), below the 0.25 bar we set before the test; starting from Raynaud alone, fish oil is out of reach (0 papers in the open corpus by 1985), which is why the agents ask for the literatures; on popularity-matched pairs, plain vector similarity beats us (0.794 vs 0.737). Outside medicine (the data centers example) the same method runs on OpenAlex keywords and is not measured.

Who it is for: R&D scouting (which mechanism links my field to an application nobody tried?), grant writers (is this combination really unexplored?), systematic reviewers (which pairs have evidence on both sides but few papers studying them together?).

## How we built it

- Relate by Neo4j 1.6.0 everywhere, one set of named Cypher files: in the browser (`@relate/relate-wasm` in a Web Worker), in a Node CLI (`@relate/relate`), in `relate serve --mcp --read-only` for Claude Code, and as the agents' only tools.
- A store per question, built in the tab: `core/multi-snapshot.ts` turns 2 to 4 fetched literatures into one Relate store and ranks Swanson-style bridges for every pair with the pipeline's own rules. With two literatures it ranks exactly like the evaluated live mode, checked by a test.
- The agents (`core/agents.ts`) are one environment-agnostic module: the browser runs them with the visitor's key; a Node recorder runs them to record the keyless demo runs. Every step emits an event the page draws (the agent at work, 3D graph, Cypher log, answer). Replay rebuilds the store from the recorded rows, re-runs each query and re-verifies each sentence; a CI test checks the replay equals the recording.
- The time machine of the Swanson replays is a Cypher filter, not a copy per year: each co-occurrence edge carries a `years` list, and "as of year Y" is `size([y IN r.years WHERE y <= $year])`.
- No GDS in Relate, so link-prediction features (common neighbours, Adamic-Adar, preferential attachment) are written in Cypher with `COUNT {}` and checked against TypeScript: 200 pairs, 0 mismatches.
- Hybrid search in one statement: a vector index over paper embeddings and a full-text index, fused by reciprocal rank inside `CALL () { ... UNION ALL ... }`.
- The 3D graph is three.js, one points buffer with multiply blending on a paper background, depth cues, an idle orbit, and a 2D fallback without WebGL or with reduced motion. The page gives one subject per screen: the question, then the agent at work over the growing graph, then the bridge word with its proof, and everything else behind "Show more".
- CI runs the tests (including the keyless replays), the typecheck, a script that finds every decimal figure of the README and this text in a committed file, the Swanson replay, the read-only MCP smoke test on the pinned Relate CLI, and `npm run eval -- verify`, which recomputes every benchmark metric from frozen inputs with no key.

## Challenges we ran into

- Our first method failed. Gate G1 v1 asked for Swanson's 3 bridges in the top 10 on the fish oil case; we got 2. We froze that result, wrote a v2 protocol before running it, and ran it unchanged on held-out cases. The held-out gate passed with two cases (0.341 against 0.295), then failed when the third came in (0.182). We kept the bar and report the failure.
- Stress-testing the agents on 12 hard questions (4 of them edge cases) broke them, and each break became a fix with a test (latest run, the shipped code, 2026-12-11: 9 answered, 1 declined, 2 stopped when the planner named a single literature for "What could make lithium-ion batteries safer?" and for the bare topic "fish oil", 53 of 54 sentences replayed, the struck one citing a work the replay does not find as evidence of its path): two literatures resolving to the same concept stopped a run; some bridges only restated one end ("thermal runaway propagation" for "thermal runaway"); "estrogen" was represented by its most frequent label, Breast Neoplasms; the critic read the "3" of "Caspase 3" as an invented number.
- An independent review caught our first planner giving the answer away: for fish oil and Raynaud it added "blood viscosity" as a literature, which is Swanson's bridge. The planner now names only the fields of the question; the bridges it finds are broader, and that is what the graph supports.
- We measured the agents against history, with a protocol committed first: on Swanson's four cases, 3 live runs each (12 runs), a published bridge is among the leads in 7 runs with the LLM analyst and in 9 with the plain top-ranked bridges (first version, v2c). The LLM's choice cost recall there (for fish oil and Raynaud it skipped Blood Viscosity, ranked 3rd, in 2 of 3 runs), so the keyless path keeps the ranking as is.
- After an independent jury pointed at generic bridges (Blood Pressure, Temperature), we tested our generic-bridge filter (v2d: no bridge from the most frequent 1% of the vocabulary; a post hoc amendment on the Swanson replays, where v2c stays the headline) in the agents, with an adoption rule committed before the runs: at least as many runs with a published bridge as before, for both analysts. That morning, with v2d, the LLM analyst found one in 8 of 12 runs (7 before), the top-ranked bridges in 9 of 12 (9 before), so the agents use it; for fish oil and Raynaud the analyst then kept Blood Viscosity in 2 of 3 runs. A second rule from the same protocol, at least 3 works on each side of some bridge, declines none of the Swanson runs and none of the stress questions: blockchain and quantum gravity still gets an answer, and we say so.
- A live test of 12 free questions gave answers a reader would find weak: a bridge that restates the question ("Air Pollutants" for air pollution), generic bridges, "1 works", inverted MeSH names, a keyless question split into a non-topic. We wrote an amendment before measuring again: restatements compared by word stem, natural-order MeSH names, "1 work", English evidence first, stricter keyless parsing, and an instruction telling the analyst which kinds of bridge to skip, under the same bar (a published bridge in at least 7 of 12 Swanson runs). With the instruction the agents had 4 of 12, so the rule withdrew it and kept the other fixes. The code shipped that evening had 7 of 12 (the plain ranking 6 of 12) and 54 of 54 stress sentences replayed. The OpenAlex data also moved during the day (the ranking alone went from 9 to 6 of 12 with no code change on its path), so morning and evening figures do not compare run for run, and generic bridges remain.
- The same live test, on four questions, showed wording a reader could misread: the planner said the literatures were "rarely linked in citations" and promised the run would reveal an answer, every lead had the same sentence frame, "first in 1964" meant the first year in a sample, and the writer named a concept absent from its pack. A second amendment, committed before its runs, changed wording and the meaning check only: the planner says the graph counts co-mentions, not citations, and promises nothing; the writer varies its frames, says "earliest in this sample" and names nothing outside its pack; the meaning check reads only sentences that cite works and rejects sources on another subject. Same bar. The shipped code now has 8 of 12 (the plain ranking 6 of 12), 71 of 72 Swanson sentences and 53 of 54 stress sentences replayed (2026-12-11). A first attempt that morning ran without a network connection; it was void as a whole and every run started again unchanged.
- A jury showed a lead whose own source points the other way, which our counts-and-paths critic marks replayed. We added a meaning check (each sentence read against its cited sources: supported, contradicted, not addressed), with a rule committed first: it may strike only if two independent passes agree on 80% of verdicts. They agreed on 0.796 over 54 sentences (28 supported, 26 not addressed, 0 contradicted), so it shows its verdicts and strikes nothing, and it did not catch that lead: it reads one sentence at a time (since amendment 2, only sentences that cite works).
- Honest wording: the first answers called every lead a hypothesis even when the graph showed the two literatures already studied together. The writer now states what the graph shows (already studied together in N works, or never in the sample) before the lead.
- Preferential attachment is a brutal baseline (ROC AUC 0.886 alone), and on the hard set vector similarity wins. We report both.
- Time leakage: OpenAlex keywords are assigned today by a classifier, so the dated Swanson replays use only MeSH descriptors and title words; keywords are allowed only for present-day questions.

## Accomplishments that we're proud of

- Agents you can audit: every step is a named Cypher query or an API call on screen, and every displayed fact is replayed in the graph.
- A keyless demo that is not a video: replays re-execute the queries and the verification in the visitor's tab.
- Protocols committed before results, every failure reported next to the wins, and a README where every figure is checked against a committed file by a script.
- ROC AUC 0.946 against 0.886 on the temporal benchmark, holding at an earlier cutoff (0.946) and on 1966 to 1984 literature (0.877 against 0.808).

## What we learned

- An agent is only as trustworthy as its tools: restricting the analyst to named Cypher and the critic to deterministic replay made the answers checkable.
- A graph database is a good home for a time machine: store dated lists on edges, filter at query time.
- The same Cypher in the browser, the CLI, MCP and the agents is the strongest kind of reproducibility.
- In link prediction the honest baselines are strong; a model that does not show them is not evaluated.

## What's next

- Measure the agents on more than Swanson's four cases: a question set with known later discoveries, graph agents against vector retrieval alone, scored on supported claims; and make the analyst reliably better than the plain ranking (8 against 6 of 12 on the shipped code, a gap within the data drift measured on 2026-12-10).
- More held-out Swanson cases.
- Use the vector similarity that beats us on the hard set as a feature, under a new pre-registered protocol.

## Built with

Relate by Neo4j 1.6.0 (`@relate/relate`, `@relate/relate-wasm`, Relate CLI MCP server), Cypher, TypeScript, Node.js, Vite, three.js, WebAssembly, Web Workers, OpenAlex API, NLM MeSH, all-MiniLM-L6-v2, Anthropic Claude API (`@anthropic-ai/sdk`), Model Context Protocol, GitHub Pages, GitHub Actions.

## AI tools used

- Development: built with Claude Code running Claude Opus (`claude-opus-5-5`), which orchestrated sub-agents per lane (pipeline, evaluation, web, agents, 3D, video, docs). The human author set the goals, rules and checkpoints, approved each spending and installation, chose the art direction, and reviewed the results.
- In the product: the planner, the analyst's choice, the writer and the critic's meaning check call Claude Haiku (`claude-haiku-5-5`) through the Anthropic API with the visitor's own key, kept in the browser's localStorage and never in the bundle. The recorded runs were made with the same model. The critic's replay in the graph uses no LLM; in a keyless replay, the meaning verdicts shown are the recorded ones.
- Embeddings: all-MiniLM-L6-v2, computed offline, CLI and MCP only.
- Demo video: voice-over (text to speech) and music (Eleven Music) generated with ElevenLabs; the footage is the live site and renders of its own three.js scene.
- Images: the paper and plate textures of the `/story/` page, and the agent portraits and scene of an earlier version, were generated with GPT Image (`gpt-image-2-5`) on kie.ai, ledger in `docs/design/kie-ledger.md`.
- The core (graph, ranking, confidence, verification) uses no LLM.
