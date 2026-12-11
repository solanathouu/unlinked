# Amendment 2 (written 2026-12-10, late evening; runs 2026-12-11 morning): wording and the meaning check

Written and committed before the runs it governs. It follows `docs/specs/2026-12-10-agents-fixes-amendment.md` (whose shipped figures are the baseline here: Swanson 7 of 12, stress 9 answered and 54 of 54 sentences replayed) and changes no criterion. Not retried: the analyst instruction by category, which fell to 4 of 12 in amendment 1.

## Why

The owner's live test on the site (four questions, 10 December evening) showed: the planner's rationale saying the literatures are "rarely linked in citations" and that the run will "reveal whether graphene could improve desalination", while Unlinked counts co-mentions and finds leads; the same sentence frame ("may be the bridge that explains or extends that link") on every lead; "first in 1964" for what is the first year in a sample; the writer naming Prostaglandins, a concept absent from its pack (struck by the critic, rightly); the meaning check calling a graph count "not in the graph data" next to a screen that shows it; and an off-topic study risking a "supports" verdict.

## What changes (code committed with this amendment)

1. Planner (`core/agents.ts`, `PLAN_SYSTEM`): it is told that Unlinked counts co-mentions, not citations, and finds leads, not proof; its rationale says which literatures are compared and promises no answer. This is the only change that can alter which bridges are found (through the literatures planned).
2. Writer (`core/agents.ts`, `core/concordance.ts`): vary the sentence frame from one lead to the next; write first years as "earliest in this sample" or "since <year> in this sample"; never name a concept absent from the pack, even a relevant one (the verifier's rule is unchanged and strikes such a sentence). Template sentences (no key) say "in this sample".
3. Critic (`core/agents.ts`, `core/meaning.ts`): the meaning check reads only sentences that cite works; a sentence that cites none states graph counts and a hypothesis, which the replay checks entirely, and keeps no meaning verdict. The meaning check is told that a work on another subject that shares a word or a molecule does not support a sentence. `MEANING_STRIKES` stays false.

Not changed, and why: the concept check of the critic (`queries/terms-in-text.cypher`) stays MeSH-only. Extending it to OpenAlex keywords was measured on the recorded keyword runs before writing this amendment: it would strike 11 of 46 sentences that are fine today, on everyday keywords such as "literature", "bridges", "style" or "commons". The ranking, `MIN_EVIDENCE`, the model and the sample are unchanged; recorded examples replay identically (`npm test`).

## Runs (2026-12-11 morning, once the OpenAlex keys' daily budgets are reset; each run once, a run stopped by the infrastructure is void and runs again, logged below)

1. Swanson, 4 cases x 3 runs: `node eval/agents-swanson.ts --v2d --tag wording` -> `eval/results/agents-swanson-v2d-wording.json`.
2. Stress, 12 questions: `node scripts/stress-agents.ts --v2d --tag wording` -> `eval/results/agents-stress-v2d-wording.json`.
3. The four live questions of the owner's test (curcumin and Alzheimer's disease; air pollution, autism, dementia and asthma; aspirin and colorectal cancer as of 1990; graphene and water desalination), compared with their answers of amendment 1 (descriptive).

## Criterion (unchanged)

A published Swanson bridge among the agents' leads in at least 7 of 12 runs. If met, the changes stay and the new files replace the `-shipped` ones in README and Devpost. If not, change 1 (the planner's text, the only change that can alter which bridges are found) goes back to its earlier text, the `-shipped` figures stay the published ones, and both results are reported. Changes 2 and 3 stay either way.

## Cost guard

Claude about 0.07 USD for runs 1 and 2 and about 0.02 USD for run 3. OpenAlex: `OPENALEX_API_KEY`, then `OPENALEX_API_KEY_2`, only after their reset.

## Run log

- 2026-12-10, about 20:25 Paris: the code of this amendment (f5eeab0, committed locally before any run) reached `main` and the live site before its runs, pushed by accident with another session's commit (5b0eabd) from the shared working folder. Nothing in the code or in the criterion was changed after that; the runs below measure the same commit.
- 2026-12-11, 07:35 to 08:27 Paris: first attempt void as a whole. The machine woke without a network connection (`ENOTFOUND api.anthropic.com`, GitHub unreachable): 0 of 12 Swanson runs, 0 of 12 stress questions and 0 of 4 live questions completed. Its empty outputs were not kept, and every run starts again, unchanged, at 08:45.
- 2026-12-11, 08:45 to 08:58 Paris: runs 1, 2 and 3, each once, complete, at the code of f5eeab0 (unchanged since).

## Results (2026-12-11)

| Measure | Amendment 1, shipped (10 Dec evening) | Amendment 2 (11 Dec morning) |
|---|---|---|
| Swanson: runs with a published bridge among the agents' leads | 7 of 12 | **8 of 12** (bar 7: met) |
| Swanson: same, deterministic baseline | 6 of 12 | 6 of 12 |
| Swanson: sentences replayed | 70 of 72 | 71 of 72 |
| Stress: answered, declined, stopped by the planner | 9, 1, 2 | 9, 1, 2 |
| Stress: sentences replayed | 54 of 54 | 53 of 54 |

The bar is met: all three changes stay, and `eval/results/agents-swanson-v2d-wording.json` and `agents-stress-v2d-wording.json` replace the `-shipped` files (marked superseded). The struck stress sentence (cement) cites a work that the replay does not find as evidence of its path. The two stopped stress questions are the same as in amendment 1 ("What could make lithium-ion batteries safer?" and "fish oil" alone: the planner proposes one literature).

The four live questions, against their answers under amendment 1 (descriptive): every sentence replays in all four (6 of 6, 10 of 10, 6 of 6, 6 of 6); the writer no longer names Prostaglandins for aspirin and colorectal cancer as of 1990; first years read "earliest in this sample"; the sentence frames vary from one lead to the next; the planner's rationale says which literatures are compared and promises no answer. Sentences that cite no work keep no meaning verdict (4 of 10 for the four-literature question, 3 of 6 for aspirin). The four-literature question took 103 s (53.8 s under amendment 1). Generic bridges remain (Genetic Predisposition to Disease for air pollution, autism, dementia and asthma; Recurrence for aspirin): the instruction meant to skip them stays out (amendment 1). Claude for the three runs: 0.038 + 0.026 + 0.015 USD.
