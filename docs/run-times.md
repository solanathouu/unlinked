# Measured run times

Each line: what was run, where, when, the measured result. Re-measure with the command shown.

| Command | Measured | Context |
|---|---|---|
| `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil` | 13.0 s with an empty npm cache, 1.8 s the next time; 176 MB npm cache | macOS arm64, Node 26.0, npm 11.12, `npm_config_cache` pointed at a new folder, 2026-12-09 |
| `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil` | 1.1 s after the command above (store built, `claude mcp add` line printed) | same machine, 2026-12-09 |
| `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` (git spec: npm clones the repository) | 58.5 to 64.6 s with an empty npm cache, 16.4 s warm | same machine, three cold runs, 2026-12-09 |
| `node pipeline/cli.ts store` (3 stores from snapshots, vectors included) | 1.3 to 1.9 s per case | same machine, 2026-12-08 |
| `npm run mcp:smoke` (read-only `relate serve --mcp`, 7 checks) | 0.25 s | same machine, 2026-12-08 |
| `npm run eval` (all settings) | about 9 min | same machine, 2026-12-08 |
| Pages app, private window: landing ready / app ready after CTA | 0.27 to 0.49 s / 3.1 to 4.1 s (Relate WASM load 1.1 to 1.9 s) | Playwright fresh context, deployed site, 2026-12-08 |
| Pages app, Live (Pair panel), no key: Swanson's pair re-fetched as of 1985, MeSH | 7.6 s; 18 OpenAlex calls, about 0.009 USD at OpenAlex rates, 1,081 nodes; Blood Viscosity #2, Platelet Aggregation #9 | Playwright fresh context, deployed site, 2026-12-08 (web lane) |
| Pages app, Live (Pair panel), no key: data center / waste heat as of 2026, OpenAlex keywords | 8.2 s; 22 OpenAlex calls, about 0.013 USD at OpenAlex rates, 2,431 nodes; generic keywords at the top, shown as is | same context, 2026-12-08 (web lane) |
| `npm run eval -- verify` (keyless, from the frozen inputs in `eval/frozen/`) | 482 s, every recomputed block equal to the committed results | same machine, 2026-12-09, other jobs running at the same time |
| Home page (agents demo), deployed: DOMContentLoaded / load | 0.52 s / 0.72 s | the owner's Chrome, Navigation Timing, deployed site, 2026-12-09 |
| Same replay with WebGL disabled and reduced motion (2D view) | answer after 18.5 s, no exception | headless Chrome, `--disable-webgl`, deployed site, 2026-12-09 |
| Home page, live question with the owner's Anthropic and OpenAlex keys: "Could curcumin help with Alzheimer's disease?" | answer on screen within 58 s of the click (screenshots at 8 s, 38 s and 58 s); 16,000 works fetched in 94 OpenAlex calls; 4 leads, 7 of 8 sentences kept (the struck one was a verifier false strike on "Caspase 3", fixed in `b760196`) | local dev server, same code as the site, 2026-12-09 |
| 3D graph frame rate during a replay | 120 rAF per second over 5 s, both examples of that day | headed Chrome on the MacBook (120 Hz display), 2026-12-09 |
| `node scripts/record-trace.ts <slug> "<question>"` (one live run in Node) | 23.4 s; 2,000 works, 22 OpenAlex calls, 0.00204 USD of Claude (2026-12-09, "Could intermittent fasting help people with epilepsy?"); earlier runs 32 to 35 s with 4,000 works, 34 OpenAlex calls | same machine, 2026-12-09 |
| Home page, example "As of 1985, could fish oil help people with Raynaud's syndrome?" replayed keyless (deployed `8cb7bbf`): first works on the graph / answer on screen | 2.9 s / 12.2 s after the click (a first run: answer at 15.6 s); 6 of 6 sentences replayed | the owner's Chrome, deployed site, 2026-12-09 |
| Home page, the same example, fresh browser profile: first works / answer on screen | 3.4 s / 16.0 s on a first visit, 2.8 s / 12.3 s on a repeat visit; 1,178 works, 29 queries in the recording of that day (re-recorded on 2026-12-10), 6 of 6 sentences replayed | headed Chrome over CDP, new profile, 1440x813 page, deployed site, 2026-12-09 |
| Home page, example "How can waste heat from data centers be reused?" replayed keyless | first works 3.5 s, answer 12.5 s; 2,000 works, 24 queries | same context, 2026-12-09 |
| Home page, 1985 example on a phone viewport (390x844, touch emulation) | first works 2.8 s, answer 12.3 s | same context, 2026-12-09 |
| Tool page (the bridge word, deployed `a9316fa`), 1985 example then the 3-literature example, replayed keyless, clicked from the home page | answer on screen 13.9 s and 18.3 s after each click | headless Chrome on the GPU over CDP, new profile, 1440x900, screencast on (the README GIF), deployed site, 2026-12-10 |
| 3D graph frame rate, fresh profile | 115 to 129 rAF per second while the graph grows, 121 idle (120 Hz display) | same context, 2026-12-09 |
