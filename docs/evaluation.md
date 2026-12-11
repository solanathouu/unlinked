# Evaluation in detail

<!-- Moved from the README on 2026-12-10 to keep it short; same text, links rebased. -->

## What it showed on Swanson's cases

In 1986 Don Swanson noticed that papers on Raynaud's disease reported high blood viscosity and platelet aggregation, while separate papers on fish oil reported that it lowers both. Nobody had linked the two literatures (Swanson, Perspect Biol Med 1986); a double-blind trial followed in 1989 (DiGiacomo, Kremer and Shah, Am J Med). That is the A, B, C model of literature-based discovery: A and C never meet, but share bridges B.

- **Closed discovery works on the development case.** As of 31 Dec 1985, Blood Viscosity is the number 2 bridge between Raynaud Disease and Fish Oils (38 papers with Raynaud, 2 with fish oil) and Platelet Aggregation number 10: recall at 10 of Swanson's three bridges is 0.667, against 0.333 for the count baseline and 0.208 for a random ranking.
- **The agents, as of 1985.** Asked "As of 1985, could fish oil help people with Raynaud's syndrome?", the planner names only the two literatures, which no paper of the sample co-mentions by the end of 1985. In the example recorded on 2026-12-10 (v2d, one take) the analyst's leads are Blood Viscosity, Epoprostenol and Prostaglandins, 6 of 6 sentences replayed. In the earlier recording (v2c) it had skipped Blood Viscosity for Epoprostenol, Prostaglandins and Platelet Aggregation; over 3 live runs of the shipped code (2026-12-11) it keeps Blood Viscosity in 2, while the plain ranking puts it first in all 3 (on 2026-12-10: 1 of 3 in the evening with the code shipped then, 2 of 3 in the morning with v2d; with v2c, 1); the OpenAlex data moved between those runs ([agents](agents.md)).
- **The model score rose before the discovery**: 0.052 in 1981, 0.129 in 1985 (90% interval 0.098 to 0.170). That era model was trained on another literature and calibrated on its own 1975 to 1980 test (predicted over observed 1.18), and our transfer test shows probabilities do not carry across corpora: read it as a score. The app at [`/app/`](https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985) plays the years from 1985 to 1989; [`/story/`](https://solanathouu.github.io/unlinked/story/) prints the two literatures year by year.

Failures, said plainly:

- **The held-out test fails its bar** (gate G1 v2, our second pre-registered method). The bar, declared before the runs: median held-out recall at 10 above the count baseline and at least 0.25. Over three held-out cases it is 0.182 (count 0.091, random 0.019): above both baselines, below the bar. It had passed on the first two held-out cases (0.341 vs 0.295); the third, estrogen and Alzheimer, ranks its one published bridge 257th.
- **IDF adds nothing on the Swanson cases**: the plain baseline (no IDF weighting) equals Unlinked on all four.
- **Open discovery does not reach fish oil**: starting from Raynaud alone, fish oil has 0 papers in the open corpus by 1985 (the C literature is kept out so the answer cannot leak). This is why the agents ask for the literatures, and why the pitch says "given two topics".
- **The first pre-registered method (G1 v1) failed** on the development case (2 of 3 bridges in the top 10, target 3); it is frozen as `replay-v1`. Method v2 still finds 2 of 3.
- On the benchmark's **hard set, plain vector similarity beats us** (ROC AUC 0.794 vs 0.737); **probabilities do not transfer** across corpora (11.7 times too high); the **prior-shift correction fails** in the 1980 era (1.18 without, 0.13 with), so it is off by default.

## Evaluation

All figures: [`eval/results/scoreboard.json`](../eval/results/scoreboard.json), [`data/swanson-v2-summary.json`](../data/swanson-v2-summary.json), and [`eval/results/REPORT.md`](../eval/results/REPORT.md) for every table, interval and failure. 95% bootstrap intervals, 1000 resamples, seed 20261208.

**Temporal benchmark** (design of AGATHA and Science4Cast): 70,285 headache and pain papers from 1995 to 2019, their MeSH co-occurrence graph frozen at the end of 2014; which never-linked pairs get co-mentioned in 2015 to 2019? 4,980 do, out of 11,492,207 candidates (0.04%). Logistic regression on path features, Platt calibration, every baseline on the same pairs. Reproduce: `npm run eval`, or keyless from the frozen test inputs: `npm run eval -- verify` (in CI).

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

**Protocol before results.** Each rule was committed before the results it governs (`git log`): eval protocol `e1b3f27` before results `3f0d0a0`; Swanson v2 `d63c952` before `c7759a8`; held-out cases `e7bfe3f` before `03ff65f`; amendments A2 to A4 `28cff55` before `b679b7f`; A5 `4bbe6d7` before `16550f6`. Protocols: [eval](../docs/specs/2026-12-08-eval-protocol.md), [Swanson](../docs/specs/2026-12-08-swanson-protocol.md).

**Costs, as recorded.** OpenAlex, complete bridge literatures: 0.091 USD (fish oil), 0.085 (migraine), 0.326 (somatomedin, inflated by retries counted as billed), 0.0321 (estrogen) (`replay.json`, `b_step_cost_usd`). Claude, gate G4 measurement: 0.0305 USD for 10 briefs. Images: kie.ai, ledger in [`docs/design/kie-ledger.md`](../docs/design/kie-ledger.md).
