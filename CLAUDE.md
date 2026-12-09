# Unlinked

**Goal: WIN the hackathon.** The best possible project under every constraint: the official rubric (Relate usage and ease of running 30, functionality 25, usefulness 20, README 15, creativity 10), runnable by a judge with nothing installed, an honest measured evaluation, and the deadline. Every decision is checked against this goal.

**Nathan's rules (2026-12-08).**
1. No bullshit: no facade feature, no figure or text that impresses without being true. Whatever is shown works and can be proven.
2. The back counts as much as the front: graph quality, evaluation and confidence matter as much as the screen.
3. A real art direction and a flawless UI/UX, plus an outstanding landing page (served on GitHub Pages, leading to the demo). Through `/taste` with a blind judge, then loop alone: screenshot, self-critique, fix, re-screenshot, until the judge and Claude agree.
4. Images for the art direction and landing via kie.ai: key `KIE_API_KEY` in `~/.zshrc` (never printed), cap 5 USD for the whole project, cost reported per batch in each progress point. Before any image prompt, read `~/Code/perso/obsidian-vault/apprentissages/_canoniques/video-ia-retours-nathan-canonique.md`.

**Checkpoints.** Show Nathan the artifact itself (numbers, a screenshot or a local page, never just a file name), in French, short. Points 1 to 3 are information only: send the result, do not wait for an OK (he stops us if needed). Only point 4 blocks.
1. After G1 (Swanson replay): ranked bridges and paths as they will appear, plus what the eval will measure.
2. Before the app surface: the demo storyboard in 5-6 beats plus the `/taste` direction (blind-judged mockup screenshot).
3. After the app works end to end (G3): screen recording or screenshots of the full demo path.
4. Before submission (blocking): README, video and Devpost text. Nathan's OK = he submits.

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
| Area | State (2026-12-09, 02:30 Paris) |
|---|---|
| Pipeline | 4 Swanson cases (fish oil/Raynaud dev; magnesium/migraine, somatomedin/arginine, estrogen/Alzheimer held out). Frozen v2c: G1 v2 FAILS on 3 held-out (median recall@10 0.182 vs count 0.091, bar 0.25); post hoc v2d (generic filter) reported beside it. Live closed discovery for any A/C in core/live-snapshot.ts. Embeddings committed, vector + full-text hybrid |
| Eval | T=2015 benchmark AUC 0.946 vs 0.886 PA; T=2010 robustness; vascular transfer; era 1980 model; keyless `npm run eval -- verify` from eval/frozen/ (in CI) |
| Web | Pages live: landing (direction B) + app (cases, any pair, live OpenAlex mode, v2c/v2d toggle, verified brief, scoreboard). Blind judge 9.0 global / 8.8 wow |
| CLI / MCP | `npx -y github:solanathouu/unlinked swanson` (14.7 s cold here), read-only MCP smoke in CI on pinned Relate 1.6.0 |
| Docs | README (207 lines), docs/devpost.md, docs/video/unlinked.mp4 (1:54), check:numbers |
| Jury agent | 7.9/10, then 8/10 (81/100) |
| Spend | LLM about 0.2 USD (brief lane) ; kie.ai 0.25 USD ; OpenAlex within the 1 USD/day key |

## Next Immediate Action
Checkpoint 4 with Nathan: README, video and Devpost text; he submits on Devpost (Friday 11 Dec, before 03:00 Paris Saturday).
