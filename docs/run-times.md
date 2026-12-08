# Measured run times

Each line: what was run, where, when, the measured result. Re-measure with the command shown.

| Command | Measured | Context |
|---|---|---|
| `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` | 14.7 s wall clock, 79 MB npx install | macOS arm64, Node 26.0, npm 11.12, empty npm cache (`npm_config_cache` pointed at a new folder), 2026-12-08 |
| `npx -y github:solanathouu/unlinked swanson` (all 3 cases) | 14.6 s cold, 13.6 s warm (before vectors were added) | same machine, 2026-12-08 |
| `node pipeline/cli.ts store` (3 stores from snapshots, vectors included) | 1.3 to 1.9 s per case | same machine, 2026-12-08 |
| `npm run mcp:smoke` (read-only `relate serve --mcp`, 7 checks) | 0.25 s | same machine, 2026-12-08 |
| `npm run eval` (all settings) | about 9 min | same machine, 2026-12-08 |
| Pages app, private window: landing ready / app ready after CTA | 0.27 to 0.49 s / 3.1 to 4.1 s (Relate WASM load 1.1 to 1.9 s) | Playwright fresh context, deployed site, 2026-12-08 |
