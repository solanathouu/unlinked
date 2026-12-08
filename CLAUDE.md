# Unlinked

**Goal: WIN the hackathon.** The best possible project under every constraint: the official rubric (Relate usage and ease of running 30, functionality 25, usefulness 20, README 15, creativity 10), runnable by a judge with nothing installed, an honest measured evaluation, and the deadline. Every decision is checked against this goal.

**Alignment checkpoints (Nathan's rule).** At each one, show Nathan the artifact itself (numbers, a screenshot or a local page, never just a file name), in French, short, and wait for his OK before starting the work that depends on it. Keep advancing the independent lanes meanwhile; at night, queue the checkpoint for the morning instead of stalling.
1. After G1 (Swanson replay): ranked bridges and paths as they will appear, plus what the eval will measure. OK unlocks the benchmark scale-up.
2. Before building the app surface: the demo storyboard in 5-6 beats as a spectator sees it, plus the `/taste` direction (blind-judged mockup screenshot). OK unlocks the web build.
3. After the app works end to end (G3): screen recording or screenshots of the full demo path. OK unlocks agent layer polish and the video.
4. Before submission: README, video and Devpost text. OK = Nathan submits.

Hackathon "Relate by Neo4j" (Devpost). Deadline: Friday 11 Dec 2026, 6 PM PST = Saturday 12 Dec, 03:00 Paris. Target: Nathan submits Friday 22:00 Paris.

Unlinked finds hidden connections between scientific literatures that never cite each other (Swanson's literature-based discovery, ABC model), on a Relate graph built from OpenAlex, with calibrated confidence and a time machine that proves it would have predicted real discoveries.

**The plan is the source of truth: `docs/plans/2026-12-08-unlinked.md`** (in French). Read it before any work. Gates G1 to G5 and the cut order are there.

## Rules
- Relate pinned to exactly 1.6.0 (`@relate/relate`, `@relate/relate-wasm`, CLI). No upgrade.
- Secrets live only in `.env` (gitignored): `OPENALEX_API_KEY`, `ANTHROPIC_API_KEY`. Never print them, never commit them, never put them in the web bundle. In the browser, users paste their own keys (localStorage).
- The core (graph, ranking, confidence, evidence) must work with no key at all, from committed snapshots.
- Never invent a number. Every figure in the README, UI or video comes from a committed result file with the command that reproduces it. Failures are reported.
- Code, comments, README, UI: English (judges are Neo4j, US). Messages to Nathan: French.
- No em dash or en dash in anything published (README, UI copy, Devpost text, video captions).
- Do not install anything beyond the plan's "Installations" table without asking Nathan.
- Verify before committing: run checks alone (`npm test >/dev/null && git commit ...`), never piped through `tail`.
- Visual direction goes through the `/taste` skill with a blind judge.
- Never `git push --force` on `main`.

## Structure
- `pipeline/`: OpenAlex fetch, term normalization, graph build, snapshot export (`npm run build:data`)
- `eval/`: temporal benchmark, baselines, bootstrap, calibration (`npm run eval`); frozen results in `eval/results/`
- `web/`: Vite + TS browser app on Relate WASM (`npm run dev`, deployed to GitHub Pages)
- `queries/`: named Cypher queries shared by the web app, the CLI and MCP
- `data/`: committed snapshots and `.rl` stores
- `docs/`: specs, plans, eval report

## Contexte produit (vault)
Note vault à créer en fin de chantier (`/obsi`), sous `projets/_actifs/`.

## Current Project State
| Area | State |
|---|---|
| Code | Empty repo, plan committed |
| Config | `.env` with both keys, tested 2026-12-08 |
| Tests | None yet |

## Next Immediate Action
Execute the plan from gate G1: build the pipeline and replay Swanson (fish oil / Raynaud) in the CLI.
