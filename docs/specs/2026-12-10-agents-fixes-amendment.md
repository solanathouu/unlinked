# Amendment (2026-12-10, evening): fixes to the agents, measured again

Written and committed before the runs it governs. It amends `docs/specs/2026-12-09-agents-v2d-threshold-protocol.md` (Part A runs) and changes no criterion.

## Why

A live test of 12 free questions (method v2d, 1,000 works per literature) crashed nothing but gave answers a reader would find weak: a bridge that restates the question ("Air Pollutants" for air pollution), generic bridges (a whole category, general genetics, a statistical notion, a method, a word shared by coincidence), "1 works", MeSH names written inverted ("Anemia, Sickle Cell"), a keyless question split into a non-topic ("Could curcumin help"), a template saying "appears in 1039 works" of a sample as if it were the literature, and examples in other languages.

## What changes (commit of this amendment's code)

1. `core/near-same.ts`: words are compared by stem (plural and endings such as -ion, -ant, -ive, -al dropped), so "Air Pollutants" restates "Air Pollution" and is set aside.
2. `core/agents.ts`, the LLM analyst's instruction: which bridges to skip is given by category (a research method or data source unless the question asks how to study something, a statistical or study-design notion, general genetics with no named gene or pathway, a category that fits almost any two fields, a generic measurement or setting, a word shared only by coincidence). No list of observed answers. The ranking and the threshold are unchanged.
3. Writer (`core/agents.ts`, `core/concordance.ts`, `core/brief.ts`): "1 work"; an inverted MeSH name may be written in natural order, singular or plural, and the critic accepts that form (and only that form) as the concept's name. Evidence works with English titles are listed first.
4. Without a key: only two short noun groups are read as topics (a question or a clause gets the guide message); the template sentence says "in this sample".

Unchanged: v2d ranking, `MIN_EVIDENCE` (3), `MEANING_STRIKES` (false), the model (Claude Haiku 5.5), the sample (1,000 works, seed 42), the recorded examples (their replays are identical, `npm test`).

## Runs (each once; a run stopped by the infrastructure is void and runs again, logged below)

1. The agents-Swanson measure, 4 cases x 3 runs, as in Part A: `node eval/agents-swanson.ts --v2d --tag fixes` -> `eval/results/agents-swanson-v2d-fixes.json`.
2. The 12 stress questions with v2d: `node scripts/stress-agents.ts --v2d --tag fixes` -> `eval/results/agents-stress-v2d-fixes.json`.
3. The 12 free questions of the live test, compared with their earlier answers (descriptive, no bar).

The new files are kept whatever they show; `agents-swanson-v2d.json` and `agents-stress-v2d.json` are marked superseded by them, and README and Devpost quote the new figures.

## Criterion (unchanged)

The bar of Part A: a published Swanson bridge among the agents' leads in at least 7 of 12 runs. If the fixed agents meet it, the fixes stay. If not, the analyst's instruction (change 2, the only one that can change which bridges are picked) goes back to its earlier text, and both results are reported. Changes 1, 3 and 4 stay either way: they set aside restatements, fix wording and the keyless parsing, and do not rank anything.

## Cost guard

Claude: about 0.005 USD a run, 36 runs, under 0.25 USD (cap 0.50 USD). OpenAlex: `OPENALEX_API_KEY`, then `OPENALEX_API_KEY_2`.

## Run log

- 2026-12-10, 19:47 to 19:52 Paris, at 0ec4cf5: run 1 (Swanson, 12 of 12 answered): a published bridge among the agents' leads in 4 of 12 runs, under the bar of 7. The rule applies: the analyst's instruction goes back to its earlier text (change 2 reverted); changes 1, 3 and 4 stay.
- Seen at the same time, and not caused by the fixes: the deterministic baseline, which none of the changes touch on these rows (checked: the restatement rule sets aside none of their top bridges, old or new), fell from 9 to 6 of 12. The OpenAlex data moved since the morning runs: for magnesium and migraine as of 1987 the literature counts are the same (19,009 and 4,821) but the ranking differs (Seizures from 2nd to 4th, Temperature no longer ranked), so the random sample or the background sample changed. Figures from the morning and from the evening are not comparable run for run.
- Run 2 (stress) was already running with change 2 and is kept as the record of that configuration.
- Added now, before they run, so that the code that ships has its own figures on today's data: the Swanson measure and the stress questions once more with change 2 reverted (`--tag shipped`), and the 12 free questions on that same code. Same rule of one run each.

- 2026-12-10, 20:03 to 20:12 Paris, at 6aac0f8: the Swanson measure and the stress questions with change 2 reverted, each once, complete. The 12 free questions ran at 6aac0f8 between 19:57 and 20:03.

## Results (2026-12-10)

| Measure | Morning (v2d, before) | Fixes with change 2 (not shipped) | Shipped (change 2 reverted) |
|---|---|---|---|
| Swanson: runs with a published bridge among the agents' leads | 8 of 12 | 4 of 12 | **7 of 12** (bar 7: met) |
| Swanson: same, deterministic baseline | 9 of 12 | 6 of 12 | 6 of 12 |
| Swanson: sentences replayed | 69 of 72 | 67 of 72 | 70 of 72 |
| Stress: answered, declined | 9, 2 | 9, 1 | 9, 1 |
| Stress: sentences replayed | 53 of 54 | 53 of 54 | 54 of 54 |

Files: `eval/results/agents-swanson-v2d-shipped.json`, `agents-stress-v2d-shipped.json` (shipped), `agents-swanson-v2d-fixes.json`, `agents-stress-v2d-fixes.json` (not shipped). The baseline, which no change touches, moved from 9 to 6 with the data (the magnesium and migraine case lost Seizures from its top 3), so the morning and evening columns differ by data as well as by code. In the stress set, "fish oil" alone is now stopped by the planner proposing one literature instead of declining in words; both stop the run.

The 12 free questions, before and after (descriptive): "1 works" is gone (question 5); the restatement Air Pollutants is no longer a lead (question 8); question 6 replays 6 of 6 sentences instead of 4 of 6; natural-order MeSH names appear and replay ("genetic promoter regions", "single nucleotide polymorphisms", question 10); the keyless template says "in this sample" and cites English titles. Generic bridges remain (Environment and Genetic Predisposition to Disease in question 8, Metabolism in question 3, Recurrence in question 6, Single Nucleotide Polymorphism in questions 7 and 10, acoustics in question 5): the instruction meant to skip them is the change the rule reverted.
