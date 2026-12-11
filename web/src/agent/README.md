# web/src/agent: the agents in the browser

Three files, all loaded lazily so the Anthropic SDK stays out of the first bundle.

- `orchestrator.ts`: the five agents of `core/agents.ts` run in the tab. `runQuestion({ question, apiKey, bus, signal })` runs a live question with the visitor's own Anthropic key, fetches OpenAlex from the tab (with the optional OpenAlex key) and queries the Relate WASM store of the graph worker. `replayRecorded(slug, bus)` and `replayTrace(trace, bus)` replay a run recorded by `scripts/record-trace.ts` with no key: the store is rebuilt from the recorded rows, every query runs again and every sentence is verified again (`replayAgents`). Imported by `web/src/word/engine.ts`, the main page.
- `events.ts`: re-exports the event contract of `core/agent-events.ts` (shared with the Node recorder), used by the page, the 3D graph and the 2D fallback.
- `brief.ts`: `runBrief`, the verified brief of a Swanson case (LLM sentences replayed on the store, or the deterministic brief without a key). Used only by the case page `/app/` (`web/src/app.ts`).

Keys: the Anthropic key is kept in `localStorage` under `unlinked.anthropic_key`, the OpenAlex key under `unlinked.openalex_key`. Each is passed in per call and sent only to `api.anthropic.com` or `api.openalex.org` (the SDK runs with `dangerouslyAllowBrowser: true`). Never put a key in the bundle or in a `.env` file read by Vite.
