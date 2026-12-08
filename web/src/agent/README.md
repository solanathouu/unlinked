# web/src/agent: the verified brief in the browser

One function, `runBrief`, owned by the agent lane. The web lane wires it to the UI; nothing else in `web/` imports it yet.

```ts
const { runBrief } = await import("./agent/brief.ts"); // lazy: the Anthropic SDK adds about 100 KB gzip

const result = await runBrief({
  apiKey: localStorage.getItem("anthropic_key"), // the user's own key; null or "" gives the template brief
  model: "haiku",                                // or "sonnet" (Claude Sonnet 5.5)
  caseInfo: manifest,                            // data/snapshots/<case>/manifest.json (id, title, a, c)
  year,                                          // the time-machine year
  runQuery: async (name, params) => {            // a named query through the graph worker
    const r = await worker.query({ name, params }); // QueryResult from protocol.ts
    if (r.error) throw new Error(r.error);
    return r.rows;
  },
  // pack: optional, reuse one already gathered for this case and year
});
```

`result`:
- `source`: `"llm"` or `"deterministic"` (no key, refused key, rate limit, API error, refusal or cut answer).
- `brief.sentences[]`: `{ text, path_ids, work_ids, status: "verified" | "struck", reasons: string[] }`. Show `struck` sentences struck through with their reasons, never as facts. `brief.support_rate` = verified / sentences; `brief.queries` = named-query replays.
- `pack.paths[]`: `{ id: "P1", b: {id, name}, n_ab, n_bc, first_year_ab, first_year_bc, share_ab_pct, share_bc_pct, wilson_ab_pct, wilson_bc_pct, works_ab[], works_bc[] }`, plus `pack.a`, `pack.c`, `pack.df_a`, `pack.df_c`, `pack.n_ac`. Each `path_ids` entry of a sentence points here, so a citation can open its path in the graph and each `work_ids` entry its evidence work (`{ id, year, title, sentence }`).
- `model`, `usage` (`input_tokens`, `output_tokens`, `cost_usd`) when an API call was made; `notice`: a one-line reason to show when the template brief replaces the LLM one.

Named queries it runs (all in `queries/`, served in `queries.json`): `closed-discovery`, `path-replay`, `edge-evidence`, `terms-in-text`. Closed discovery only: the case needs `manifest.c`.

The key: kept by the UI in `localStorage`, passed in per call, sent only to `api.anthropic.com` (the SDK runs with `dangerouslyAllowBrowser: true`). Never put a key in the bundle or in `.env` files read by Vite.

Measured (eval/results/brief-g4.json, `node eval/brief.ts`): Claude Haiku 5.5 costs 0.0012 to 0.0018 USD and 6 to 11 s per brief in the last run; the template brief is instant and verified 100%.
