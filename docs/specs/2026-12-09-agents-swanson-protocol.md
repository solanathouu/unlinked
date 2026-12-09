# Protocol: do the agents pick Swanson's bridges? (2026-12-09)

Written and committed before the first run. The results go to `eval/results/agents-swanson.json`, produced by `node eval/agents-swanson.ts`.

## Question

The five agents answer a question in natural language. On the four Swanson cases, where the published bridges are known, does the analyst's choice (Claude Haiku picking leads among the ranked bridges) keep Swanson's bridges, compared with the deterministic analyst that keeps the top-ranked bridges of the same run (the keyless path)?

## Setup

- Cases and published bridges: `pipeline/cases.ts` (`bridges`, primary only; `secondary_bridges` reported apart). Matching: `bridgeLabel` of `pipeline/replay.ts` (MeSH name, or title phrase form).
- One question per case, as of the case cutoff, naming only the two literatures:
  - raynaud-fish-oil: "As of 1985, could fish oil help people with Raynaud's syndrome?"
  - migraine-magnesium: "As of 1987, could magnesium help people with migraine?"
  - somatomedin-arginine: "As of 1989, could dietary arginine raise somatomedin C levels?"
  - alzheimer-estrogen: "As of 1995, could estrogen protect against Alzheimer's disease?"
- Three live runs per question (12 runs), `core/agents.ts` through `scripts/node-agent-deps.ts`, `claude-haiku-5-5`, OpenAlex with the keys of `.env`. No retry: a failed run is reported as failed.
- Deterministic baseline, on the same run's rows: the `closed-discovery` rows of each pair with the agents' own filter (bridges that are an end, or restate an end, set aside), then the deterministic analyst's rule of `core/agents.ts` (top 3 for one pair; otherwise 2 per pair, alternating, at most 4).

## Measures

Per run: the literatures the planner named; whether its concepts are the case's A and C; the leads; the published bridges among the agents' leads; the published bridges among the baseline's leads; the rank of each published bridge in the run's filtered rows (the ceiling: a bridge absent from the sample cannot be picked).

Primary figure: runs (of 12) where at least one lead is a published bridge, agents against baseline, paired on the same runs. Secondary: total published-bridge leads, agents against baseline.

## Reading rule, fixed now

- No pass or fail bar: the sample is too small (4 cases, 3 runs each). The figures are reported as counts, with every run listed.
- If the agents keep fewer published bridges than the baseline, that is reported as a cost of the LLM choice, in the README and the Devpost text.
- The 1985 question is the one used to record the demo run; it is included, not held out, and said so.
