# Running Unlinked, in detail

<!-- Moved from the README on 2026-12-10 to keep it short; same text, links rebased. -->

## Keys: what needs what

| You want | Key needed | What happens |
|---|---|---|
| The four example questions (one across 3 literatures) | none | Recorded runs, replayed: no call to OpenAlex or Anthropic; queries and verification run again in your tab. |
| Two topics joined by "and" | none | Live from OpenAlex, no LLM: the top-ranked bridges, template sentences, replayed. Subject to OpenAlex's allowance without a key. |
| Any other question | your Anthropic key | The planner, the analyst's choice, the writer and the critic's meaning check call `claude-haiku-5-5` from your tab. |
| More than a few live questions a day, a bigger sample | your OpenAlex key (optional, free at openalex.org) | Without it OpenAlex allows a few live runs a day per connection (a jury sharing one network shares that allowance) and the sample is 1,000 works per literature; with it, 4,000. |

Both keys go in the **Your keys** panel. They stay in your browser (`localStorage`) and are sent only to `api.anthropic.com` and `api.openalex.org`, from your tab, never to this site. **Forget my keys** erases them.

## Try it, step by step

1. **Open https://solanathouu.github.io/unlinked/ and click "As of 1985, could fish oil help people with Raynaud's syndrome?"** The agents read the two literatures only as they stood at the end of 1985, when no paper had yet linked them. Without a key this replays a recorded run; every Cypher query is executed again on the replayed store and every sentence is replayed again, so the numbers on screen come from the graph in your tab. While the agents work, the page shows the one at work with Link, the mascot, and the graph of the fetched works growing; the answer is the bridge word (Blood Viscosity), the line that says what the graph shows, and each sentence with the critic's two readings. The arrows switch bridges. **Show more** opens every sentence as the critic read it, the five agents, what `closed-discovery-v2d` ranked first next to the bridges the analyst picked, and every Cypher query with its parameters, rows and time. Measured on the deployed site in a fresh browser profile: the answer 13.9 s after the click (2026-12-10); on the previous page, first works on the graph 3.4 s after the click and the answer at 16.0 s on a first visit, 12.3 s on a repeat visit ([docs/run-times.md](../docs/run-times.md)). Three more examples replay the same way: fish oil, Raynaud's disease and migraine as of 1985 (three literatures, answered by a concordance), magnesium and migraine as of 1987 (Swanson's second case, held out) and data centers today (outside medicine, not measured). The proof of the method is on its own page, **How we know it works**.
2. **Ask your own question**: press **Your keys**, paste an Anthropic API key, type any question and press Ask. The agents run live from your tab. Without a key, type two topics joined by "and" (for example "as of 1985, fish oil and Raynaud"): no planner, the analyst keeps the top-ranked bridges and the sentences come from a template, still replayed. Without an OpenAlex key this depends on OpenAlex's keyless allowance, shared by everyone on your network: if it answers 429, paste a free OpenAlex key in the same panel or replay an example.
3. **One command** (Node >= 22.18, no build step, no key): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil` replays Swanson's case on the committed snapshot (13.0 s measured with an empty npm cache, 1.8 s the next time). The archive URL makes npm download one tarball; the shorter `github:solanathouu/unlinked` also works but makes npm clone the repository with git, about 60 s.
4. **MCP in Claude Code** (needs the [Relate CLI 1.6.0](https://github.com/relatedb/relate/releases/tag/v1.6.0): one binary, for example on an Apple silicon Mac `curl -fsSL -o relate https://github.com/relatedb/relate/releases/download/v1.6.0/relate-darwin-arm64 && chmod +x relate`, then put it on your PATH; the release also has `relate-darwin-amd64`, `relate-linux-amd64`, `relate-linux-arm64`, `relate-windows-amd64.exe` and `SHA256SUMS`): `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil` builds the store, copies it into the current folder (`unlinked-raynaud-fish-oil.rl`, out of npm's cache) and prints the exact `claude mcp add unlinked -- relate serve --mcp stdio --database "<path>" --read-only` line. Guide: [docs/mcp.md](../docs/mcp.md); skill: [.claude/skills/unlinked/SKILL.md](../.claude/skills/unlinked/SKILL.md).

## Reproduce

```bash
git clone --depth 1 https://github.com/solanathouu/unlinked && cd unlinked && npm ci --onnxruntime-node-install=skip
npm test && npm run check:numbers
npm run swanson && npm run mcp:smoke
npm run eval -- verify
npm run dev
```

`npm run eval -- verify` takes about 8 minutes (482 s measured, [run-times](run-times.md)). `--depth 1` skips the history (earlier cuts of the demo video): about half the download. `--onnxruntime-node-install=skip` (as in CI) stops onnxruntime-node, used only by `npm run build:embeddings`, from downloading CUDA binaries on Linux, whose URL answered 301 on 2026-12-09; nothing above needs them. `npm run mcp:smoke` needs the Relate CLI (step 4 of Try it). `npm test` includes the keyless replay of the four recorded runs. `npm run eval` reruns everything from the local OpenAlex cache (about 9 min); the cache (`data/raw/`) is not committed, so in a fresh clone it first refetches the benchmark corpora from OpenAlex (`OPENALEX_API_KEY` in `.env`), while `npm run eval -- verify` needs neither; `npm run build:data` refetches from OpenAlex with `OPENALEX_API_KEY` in `.env`. With `ANTHROPIC_API_KEY` in `.env`, `node scripts/record-trace.ts <slug> "<question>"` records a new run and `node scripts/stress-agents.ts` runs the stress questions. CI ([ci.yml](../.github/workflows/ci.yml)) runs the tests, the typecheck, this number check, the stores, the replay, the MCP smoke test and `eval -- verify` on every push.

