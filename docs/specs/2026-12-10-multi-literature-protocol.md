# Protocol: answers across 3 and 4 literatures (concordances) (2026-12-10)

Written and committed before any of the runs it governs. Until now every lead of an answer joins two literatures (a pair A, C and a bridge B). The planner could already ask for 3 or 4 literatures and the store already held them (`core/multi-snapshot.ts`), but the analyst only looked at pairs. This protocol adds the case where one concept meets three or four literatures at once, says how it is ranked and checked, and fixes the test before it runs.

## Definitions

- **Literature set.** The 3 or 4 literatures the planner keeps for a question, each standing in the graph for one controlled term (MeSH descriptor or OpenAlex keyword), as today.
- **Spoke.** The edge between one literature's term L and a concept B: `n` = works co-mentioning L and B up to the cutoff year, `first_year` = the first of them, `df` = works mentioning L up to the cutoff.
- **Concordance.** A concept B with a spoke of at least 2 works to each of at least 3 literatures of the set (3 of 3, or 3 or 4 of 4). It is shown as a star: B at the centre, one spoke per literature it meets.
- **Pairwise bridge.** As today: B between two literatures, ranked by `closed-discovery-v2d` for every pair.

## Ranking (named query `queries/concordance.cypher`, same rules as v2d)

- B is not a hub, is mechanism-like (`b.mech`), is not generic (`b.generic`, top 1% of the background vocabulary), and is not one of the set's terms.
- Each counted spoke has `first_year <= cutoff` and `n >= 2`.
- Score: `idf(B) * min over its spokes of P(B|L)`, with `P(B|L) = n / df`. With two literatures this is exactly the v2c/v2d closed score; with more it asks every literature to share B, not only the strongest two.
- Order: number of literatures met (k) first, then score, then id. Top 30.
- The same computation runs in TypeScript when the store is built (`concordances` in `core/multi-snapshot.ts`), so the evidence works of every spoke of a ranked concordance are kept in the store; a test checks the query and the function agree on a built store.

## Evidence threshold

A concordance is offered to the analyst only if every one of its spokes has `n >= 3` (`MIN_EVIDENCE`, the value of the 2026-12-09 protocol, Part B, applied here per spoke, not per set). Concordances that also restate a literature's term (`nearSame`) are set aside, as pairwise bridges are. Pairwise bridges keep their own rule unchanged.

## What changes in each agent

- **Planner.** One sentence added: when the question names 3 or 4 fields, plan exactly those, in the order named. The rule against planning a mechanism or intermediate concept is unchanged.
- **Analyst.** With 3 or 4 literatures it runs `concordance` once, after the pairwise queries. The LLM analyst sees the concordances that pass the threshold above the pairwise tables and selects 1 or 2 of them when any pass, plus pairwise leads, 5 leads in all at most. The deterministic analyst (no key, or a failed call) takes the top 2 concordances, then pairwise bridges as today. With 2 literatures nothing changes.
- **Writer.** One extra pack for the concordances (`core/concordance.ts`): for each, B, every spoke's count and first year, and up to 3 evidence works per spoke. Two sentences per concordance: the concept the literatures share, with each literature's count; then its strongest support (counts with first years, or a cited work's title or sentence).
- **Critic.** Every concordance sentence is replayed by `queries/concordance-replay.cypher` and `edge-evidence`, with the checks of the pairwise verifier carried over: it cites a concordance of the pack; every spoke of each cited concordance exists and its `n`, `first_year` and `df` equal the pack; every cited work is evidence of a spoke of a cited concordance, up to the cutoff, with the pack's title and year; every number written is one of the cited concordances or works; no year after the cutoff; every mechanism-like concept named is B, a literature's term or named in a cited work; the centre of an uncited concordance is not named next to a cited one's counts. A sentence that fails any check is struck. The meaning check (`docs/specs/2026-12-10-meaning-check-protocol.md`) reads concordance sentences like the others, with every spoke's count as its graph facts.
- **Trace.** A concordance lead is a `path:highlight` whose path has `kind: "concordance"` and `spokes` (one per literature met); its first two spokes fill the pairwise fields, so a page that only draws pairs still draws a real part of it. The writer's concordance draft is a new event `draft:concordance`; replay re-verifies it like the pairwise drafts.

What a concordance is not: co-mention of B with several literatures is not evidence that B causes anything in any of them, and the answer says so as it does for pairs.

## Test set (fixed now, run once each)

Ten questions, written before any run. Same settings as the recorded examples: Claude Haiku 5.5, a random sample of 1,000 works per literature (seed 42), method v2d, the keys of `.env`.

| # | Question | Fields named | Kind |
|---|---|---|---|
| 1 | As of 1985, what concepts connect fish oil, Raynaud's disease and migraine? | 3 | medicine, past year |
| 2 | As of 1988, what links magnesium, migraine and epilepsy? | 3 | medicine, past year |
| 3 | As of 1990, what connects estrogen, Alzheimer's disease and osteoporosis? | 3 | medicine, past year |
| 4 | As of 1995, what links aspirin, colorectal cancer, Alzheimer's disease and stroke? | 4 | medicine, past year |
| 5 | What connects the gut microbiome, depression and obesity? | 3 | medicine, today |
| 6 | What links air pollution, Alzheimer's disease, diabetes and depression? | 4 | medicine, today |
| 7 | What connects lithium-ion batteries, solar panels and data centers? | 3 | outside medicine, today |
| 8 | What links urban heat islands, green roofs, air pollution and energy consumption? | 4 | outside medicine, today |
| 9 | What connects machine learning, protein folding and drug discovery? | 3 | outside medicine, today |
| 10 | What do coral reefs, ocean acidification, fisheries and tourism have in common? | 4 | outside medicine, today |

Each question runs once (`node scripts/multi-literature.ts`). A run stopped by the infrastructure (OpenAlex quota or a network error, not a refusal or an empty result) is void and runs again, unchanged, and the log below says so. Nothing in the method is changed between runs; if a change is needed, all ten run again and both attempts are reported.

## Measures (per question, in `eval/results/multi-literature.json`)

Literatures planned against fields named; concordances ranked and concordances passing the threshold; concordance leads and pairwise leads in the answer; sentences verified and struck by replay, concordance sentences apart; meaning verdicts; seconds; LLM cost; OpenAlex calls.

## Success and failure (fixed now)

A question **succeeds** if (1) the planner keeps every field the question names, (2) the answer has at least one concordance lead across 3 or more literatures, (3) every concordance sentence is verified by replay, and (4) no concordance sentence is judged contradicted by the meaning check.

Failures are kept and reported with their cause: the planner drops or adds a field; no concordance passes the threshold (the run still answers with pairwise bridges, and the page says no concept met three literatures with at least 3 works each); a concordance sentence is struck; one is judged contradicted; the run errors.

**Rule.** If at least 6 of the 10 questions succeed, concordances are a working feature: one example is shown to the owner at checkpoint S1 and, with his approval, recorded once for the site (the recording is a new run, kept whatever it gives). Under 6, the results are reported as they are, the site keeps its two-literature examples, and the README does not present concordances as a feature.

## Cost guard

Claude: the pairwise runs cost about 0.003 to 0.01 USD; with 3 or 4 literatures, up to about 0.02 USD a run, so under 0.30 USD for the ten (cap for this work: 2 USD). OpenAlex: about 30 calls a run with the keys of `.env`.

## Run log

- 2026-12-10, before the test: one development run on a question outside the test set ("What connects coffee, sleep and anxiety?") to check the code end to end (552dc51): it answered with 2 concordances across the 3 literatures and 3 pairwise leads, 10 of 10 sentences replayed, 59 s, 0.0078 USD. Nothing was changed after it.
- 2026-12-10: the ten questions, run once each with `node scripts/multi-literature.ts` at 552dc51, complete in one pass (no void run, nothing run again).
- 2026-12-10, after the owner's approval at S1 (he chose question 1): the site example recorded once, `node scripts/record-trace.ts fish-oil-raynaud-migraine-1985 "<question 1>"`, kept as it came: 2 concordances (Prostaglandins, Platelet Aggregation, each across the 3 literatures) and 3 pairwise leads (Blood Viscosity, Epoprostenol, Fatty Acids, Nonesterified), 10 of 10 sentences replayed, 42.7 s, 0.0057 USD.

## Results (2026-12-10, `eval/results/multi-literature.json`)

- **9 of 10 questions succeed**, above the rule's 6: concordances are a working feature. Every question was answered; the planner kept every field named in all 10 (3 or 4 literatures); every answer had concordances across 3 or more literatures (3 to 18 passed the threshold per question).
- Sentences: 99 of 101 replayed; concordance sentences 39 of 40. Meaning check: no sentence judged contradicted.
- The failure, question 4 (aspirin, colorectal cancer, Alzheimer's disease, stroke, as of 1995): one concordance sentence struck because it says "running through", and the verifier read "running" as the MeSH concept Running (the everyday-word false strike already known for "affects"). It is counted as a failure, as the rule says; the verifier is not changed after the fact. The other strike (question 3) is a pairwise sentence naming Hormones, which its cited title says only as "hormonal".
- Concordances met all four literatures in 3 of the 4 four-literature questions (6, 8, 10); in question 4 both met 3 of 4.
- Time 42 to 65 s a question; Claude 0.065 USD for the ten; 24 to 34 OpenAlex calls a question.
- Seen, not scored: some centres are broad (Aging, Climate, Recurrence, Alzheimer's disease for machine learning, protein folding and drug discovery); the ranking keeps them because they pass the v2d rules, and the writer calls them related concepts, not mechanisms.
