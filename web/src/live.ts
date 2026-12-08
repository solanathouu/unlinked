// Live mode, page side: execute the fetch plan of core/live-snapshot.ts against OpenAlex from this tab,
// then build the snapshot rows with the pipeline's own code (buildLiveSnapshot). Loaded lazily, with the
// MeSH categories file, only when the user runs a live pair.
import { buildLiveSnapshot, livePlan, LIVE, toUrl, type LiveSnapshot, type TermSource } from "../../core/live-snapshot.ts";
import type { OAWork } from "../../pipeline/oa.ts";

export type LiveProgress = { calls: number; planned: number; works: { a: number; c: number; background: number }; totals: { a?: number; c?: number }; costUsd: number; phase: string };
export type LiveResult = { snap: LiveSnapshot; calls: number; costUsd: number; ms: number; termSource: TermSource; cap: number; keyed: boolean };

/** OpenAlex prices per call with a key (the plan's own figures): search $0.001, list $0.0001. */
const PRICE = { search: 0.001, list: 0.0001 };

export class LiveError extends Error {}

export async function runLive(opts: {
  topicA: string; topicC: string; year: number; termSource: TermSource; apiKey?: string;
  site: string; onProgress: (p: LiveProgress) => void; signal?: AbortSignal;
}): Promise<LiveResult> {
  const t0 = performance.now();
  const currentYear = new Date().getFullYear();
  const cap = opts.apiKey ? 4000 : LIVE.cap; // a user key lifts the default sample of 1,000 works per literature
  const plan = livePlan({ topicA: opts.topicA, topicC: opts.topicC, year: opts.year, currentYear, cap, termSource: opts.termSource, withAbstracts: true });
  const prog: LiveProgress = { calls: 0, planned: plan.requests.length, works: { a: 0, c: 0, background: 0 }, totals: {}, costUsd: 0, phase: "Fetching from OpenAlex" };
  const got: Record<"a" | "c" | "background", OAWork[]> = { a: [], c: [], background: [] };
  // One failure stops the other literatures' fetches, and no progress is reported after it.
  const inner = new AbortController();
  opts.signal?.addEventListener("abort", () => inner.abort());
  let failed = false;
  const report = (p: LiveProgress) => { if (!failed) opts.onProgress(p); };
  const total: Record<string, number> = {};

  const get = async (params: Record<string, string>, role: string) => {
    const url = toUrl(params, opts.apiKey);
    let res: Response;
    try { res = await fetch(url, { signal: inner.signal }); } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      throw new LiveError("OpenAlex could not be reached from this browser (network error).");
    }
    prog.calls++;
    prog.costUsd += role === "background" ? PRICE.list : PRICE.search;
    if (res.status === 429) throw new LiveError("OpenAlex rate limit reached for this connection (the free daily allowance is small without a key). Add your own OpenAlex key below, or try again later.");
    if (res.status === 401 || res.status === 403) throw new LiveError("OpenAlex refused the request: check the OpenAlex key, or remove it to use the keyless sample.");
    if (!res.ok) throw new LiveError(`OpenAlex answered HTTP ${res.status}.`);
    return res.json() as Promise<{ meta: { count: number }; results: OAWork[] }>;
  };

  // The three literatures are fetched side by side; within one, pages go in order and stop at a short page.
  const byRole = (role: "a" | "c" | "background") => plan.requests.filter((r) => r.role === role);
  try {
  await Promise.all((["a", "c", "background"] as const).map(async (role) => {
    for (const r of byRole(role)) {
      const body = await get(r.params, role);
      if (r.kind === "count") {
        total[role] = body.meta.count;
        if (role !== "background") prog.totals[role] = body.meta.count;
        if (role !== "background" && body.meta.count < 5) throw new LiveError(`Too few works for "${role === "a" ? opts.topicA : opts.topicC}" up to ${opts.year}: ${body.meta.count} in OpenAlex${opts.termSource === "mesh" ? " among PubMed-indexed works" : ""}.`);
        report({ ...prog });
        continue;
      }
      got[role].push(...body.results);
      prog.works[role] = got[role].length;
      report({ ...prog });
      if (body.results.length < LIVE.perPage) break;
    }
  }));
  } catch (e) {
    failed = true;
    inner.abort();
    throw e;
  }

  opts.onProgress({ ...prog, phase: "Building the graph with the pipeline's rules" });
  const categories = opts.termSource === "mesh"
    ? await (await fetch(new URL("mesh-categories.json", opts.site), { signal: opts.signal })).json() as Record<string, string>
    : {};
  let snap: LiveSnapshot;
  try {
    snap = buildLiveSnapshot({
      year: opts.year, termSource: opts.termSource, categories, background: got.background, plan,
      a: { topic: opts.topicA, works: got.a, total: total.a ?? got.a.length },
      c: { topic: opts.topicC, works: got.c, total: total.c ?? got.c.length },
    });
  } catch (e) {
    throw new LiveError(e instanceof Error ? e.message : String(e));
  }
  return { snap, calls: prog.calls, costUsd: prog.costUsd, ms: Math.round(performance.now() - t0), termSource: opts.termSource, cap, keyed: !!opts.apiKey };
}
