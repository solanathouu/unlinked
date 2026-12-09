# Demo storyboard (draft, awaiting Nathan's OK)

> **Status (2026-12-09): superseded** by the 6-beat demo of `docs/specs/2026-12-09-graphrag-pivot.md`. Kept for history; the `/story/` page still follows it.

What a judge sees, in order, on the GitHub Pages URL and in the video (<= 2 min).

1. **The hook (0:00-0:20).** A one-line claim on a calm page: "In 1986 Don Swanson found that fish oil could treat Raynaud's disease without running an experiment: the two literatures never cited each other." Below it, one button: "Replay it from 1985".
2. **The graph builds itself (0:20-0:40).** The year slider sits on 1985. The status line reads "Relate WASM, N nodes, M relationships, loaded in X ms". A graph grows from "Raynaud disease" (A) to its neighbor terms, then to terms that never appear with it.
3. **The hidden bridges (0:40-1:05).** A ranked list on the right: each candidate C with a probability and its interval ("0.31, 90% interval 0.18 to 0.44") or "not enough evidence". Fish oil is in it at its real rank, shown as is. Clicking it highlights the paths Raynaud -> blood viscosity / platelet aggregation -> fish oil; each edge shows its number of papers and opens the actual 1980s titles behind it. A "Show the Cypher" toggle on any number reveals the named query, re-runnable in the page.
4. **Time machine (1:05-1:20).** Drag the slider to 1989: the first clinical trial appears and the predicted link turns green. Same move on magnesium / migraine.
5. **Proof it is not a cherry-pick (1:20-1:40).** The scoreboard: temporal benchmark (graph frozen at 2015, links that appeared 2015-2019), our model vs preferential attachment, common neighbors and vector similarity, with 95% intervals, AUC per degree bin, and the calibration diagram. Where we lose is written next to the number.
6. **Take it home (1:40-2:00).** Terminal: `npx github:solanathouu/unlinked swanson` and `relate serve --mcp stdio --database data/swanson-raynaud.rl --read-only` answering the same named query in Claude Code. Optional: a brief written by Claude where every sentence cites a path that Unlinked replays and checks.
