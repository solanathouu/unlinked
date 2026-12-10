# Contributing to Unlinked

Thanks for looking. Unlinked is small on purpose: TypeScript run directly by Node (no build step outside the site), one Relate version, agents that query only through named Cypher. The rules below keep every claim checkable.

## Set up

```bash
git clone https://github.com/solanathouu/unlinked && cd unlinked
npm ci --onnxruntime-node-install=skip
npm run dev        # the site on Relate WASM, http://localhost:5173/unlinked/
```

Node 22.18 or later. The site, the tests and the examples need no key. To record a new agent run or call OpenAlex from Node, put `ANTHROPIC_API_KEY` and, optionally, `OPENALEX_API_KEY` in a `.env` file at the root (gitignored; never commit or print a key).

## Before every commit

Run each check on its own and read its output:

```bash
npm test
npm run typecheck
npm run check:numbers
```

CI runs the same three, then builds the Relate stores from the snapshots, replays Swanson's cases, runs the MCP smoke test on the Relate CLI pinned to 1.6.0, and recomputes the benchmark from the frozen inputs (`npm run eval -- verify`).

## Rules

- **Relate stays at exactly 1.6.0** (`@relate/relate`, `@relate/relate-wasm`, CLI). An upgrade is its own change, with the stores rebuilt and the notes in `docs/relate.md` re-checked.
- **Agents query the graph through named Cypher only.** A new query is a new file in `queries/`, loaded by name (`deps.queryText(name)`) in the browser worker, the CLI and MCP; no Cypher string is ever built from model output.
- **No decimal figure without a file.** A decimal figure in `README.md`, `docs/devpost.md` or the main docs must appear in a committed result file listed in `scripts/check-numbers.ts`. When the check fails, fix the text, not the list (add a source only when you commit a new result file).
- **Protocol before result.** A new measurement starts with a protocol in `docs/specs/` (what is measured, the bar, the decision rule), committed before the run. Report failures with the same weight as successes.
- **Recorded runs are replays.** `node scripts/record-trace.ts <slug> "<question>"` writes `data/traces/<slug>/` (rows and decisions). `core/agents.test.ts` replays every trace and fails if the replay differs from the recording. Keep a recording as it came; do not re-record to get a better answer.
- **Published text is plain.** English, no em or en dash (the number check enforces it).

## Where things live

`core/` agents, event contract, store builder, verifier; `pipeline/` OpenAlex, terms, graph, snapshots, CLI; `queries/` named Cypher; `eval/` benchmark and measurements; `web/` the site; `data/` snapshots and recorded runs; `docs/` details and protocols. The README has the full map.
