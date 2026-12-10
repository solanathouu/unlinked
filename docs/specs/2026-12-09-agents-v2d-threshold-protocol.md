# Protocol: generic-bridge filter (v2d) in the agents, and a minimum-evidence rule for weak pairs (2026-12-09)

Written and committed before any of the runs it governs. It follows a context-free jury of the 2026-12-09 audit (a fresh agent scoring the repository with the official rubric), which asked for (1) a floor against generic bridges (Blood Pressure, Temperature, Oxidative Stress) and (2) a rule that declines weak pairs (blockchain and quantum gravity answered with "information" and "landscape").

## What is already known, and what is new

- The generic-bridge filter is variant v2d of `docs/specs/2026-12-08-swanson-protocol.md` (a term in the top 1% of the background vocabulary by document frequency is never a bridge), declared before it was computed and measured on the four Swanson case snapshots (`data/swanson-v2-summary.json`, `other_variant.v2d`). Those numbers have been seen. v2d stays post hoc with respect to v2c and v2c stays the headline of the Swanson replays; nothing here changes gate G1 v2.
- New: the agents have never run with v2d. Their stores are built from a sample of 1,000 works per literature, not from the case snapshots, so their results with v2d are not known. That is what Part A measures.
- The minimum-evidence rule of Part B is new; no run has been looked at for it.

## Part A: v2d in the agents

**Change under test.** `core/agents.ts` builds the store with the generic flag and the analyst runs `closed-discovery-v2d` instead of `closed-discovery`. Everything else is unchanged (same planner, same writer, same critic, same model `claude-haiku-5-5`, same sample of 1,000 works per literature, seed 42).

**Runs.**
1. The agents-Swanson protocol (`docs/specs/2026-12-09-agents-swanson-protocol.md`) unchanged except for v2d: same four questions, three runs each (12 runs), same measures, same deterministic baseline applied to the same run's (now v2d) rows. Output: `eval/results/agents-swanson-v2d.json`.
2. The 12 stress questions of `scripts/stress-agents.ts` with v2d. Output: `eval/results/agents-stress-v2d.json`.

**Adoption rule, fixed now.** The v2c figures are 7 of 12 runs with a published bridge among the agents' leads and 9 of 12 for the baseline (`eval/results/agents-swanson.json`). v2d becomes the agents' default if, on its 12 runs, the agents reach at least 7 and the baseline at least 9. Otherwise the agents stay on v2c and the v2d figures are reported as they come. Either way both are reported in README and the Devpost text. The recorded runs on the site (`data/traces/`) are not re-recorded: they keep the method they were recorded with, and the page says which.

## Part B: minimum evidence for a pair

**Rule.** After the analyst's existing filters (a bridge that is an end, or restates an end, is set aside), a pair of literatures is kept only if at least one of its bridges has n_ab >= 3 and n_bc >= 3 (works co-mentioning the bridge with each literature, up to the cutoff). Pairs that fail are dropped; within a kept pair, every bridge stays eligible. If no pair is kept, the run stops and says that no bridge has at least 3 works on each side in the sample, so the fields share too little there to answer. The value 3 is fixed here (one more than the existing minimum of 2 on each side); no other value is tried or reported.

**Measure.** The rule is a deterministic function of each pair's ranked rows, so it is evaluated on the rows of the Part A runs (Swanson and stress), recorded in their output files, without new LLM calls: for each run, whether the rule would keep it, and if not, why.

**Adoption rule, fixed now.** The rule is adopted if it declines none of the Swanson runs that the adopted method answered (the four cases are pairs whose link was later published: declining one would refuse a real discovery). Every stress question it declines is listed in the results and in README, whether that looks right or not.

## Cost guard

Claude: about 0.003 USD per run, 24 runs, under 0.10 USD. OpenAlex: the keys of `.env`, about 20 calls per run. A failed run is reported as failed, not retried.

## Run log

- 2026-12-09, about 17:00 Paris: first attempt stopped by OpenAlex, both keys of `.env` at their daily budget (`OpenAlex HTTP 429 (daily_budget)`): 1 of 12 Swanson runs and 0 of 12 stress questions completed. The failure is the data source's quota, not the method, so the attempt is void as a whole (its partial output was not kept) and the whole protocol runs again, unchanged, after the budgets reset (midnight UTC). Nothing in this protocol was changed after that attempt.
- 2026-12-10, 06:26 to 08:54 Paris (the machine slept past the planned 01:10 start): the stress part ran complete (`eval/results/agents-stress-v2d.json`, kept). The Swanson part lost the network for 10 of its 12 runs (`fetch failed`, `ENOTFOUND api.anthropic.com`), so that attempt is void as a whole (output not kept, including its 2 completed runs) and the Swanson part runs again, unchanged.
- 2026-12-10, about 09:10 Paris: the Swanson part ran complete, 12 of 12 (`eval/results/agents-swanson-v2d.json`).

## Results (2026-12-10)

- Part A: a published bridge among the leads in 8 of 12 runs for the agents (v2c: 7) and 9 of 12 for the baseline (v2c: 9). The rule (at least 7 and at least 9) is met: v2d is the agents' default (`core/agents.ts`, `method`). Stress questions with v2d: 9 answered, 2 declined, 1 stopped by the planner (one literature), 53 of 54 sentences replayed.
- Part B: kept 12 of 12 Swanson runs, so the rule is adopted (`MIN_EVIDENCE` in `core/agents.ts`). It declines none of the 9 answered stress questions; the weakest, blockchain and quantum gravity, has a best bridge with 4 works on its weaker side, above the threshold.
