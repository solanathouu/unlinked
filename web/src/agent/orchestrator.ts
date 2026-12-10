// The agents in the browser. Live: core/agents.ts with the visitor's own Anthropic key (localStorage,
// never bundled), OpenAlex fetched from this tab, and the Relate WASM store of the graph worker.
// Replay (no key): a run recorded by scripts/record-trace.ts, played back on the same worker store,
// every query executed again and every sentence verified again (core/agents.ts replayAgents).
import Anthropic from "@anthropic-ai/sdk";
import { replayAgents, runAgents } from "../../../core/agents.ts";
import type { Bus, Trace } from "../../../core/agent-events.ts";
import { loadLiveRows, runQuery } from "../client.ts";

const BASE = import.meta.env.BASE_URL;
const SITE = new URL(BASE, location.href).href;
const OA_KEY = "unlinked.openalex_key";

async function json<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(new URL(url, SITE), { signal });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

let queryIndex: Promise<Record<string, string>> | null = null;
const texts = new Map<string, Promise<string>>();
function queryText(name: string): Promise<string> {
  if (!texts.has(name)) {
    texts.set(name, (async () => {
      queryIndex ??= json<Record<string, string>>("queries.json");
      const url = (await queryIndex)[name];
      if (!url) return "";
      const res = await fetch(new URL(url, SITE));
      return res.ok ? res.text() : "";
    })());
  }
  return texts.get(name)!;
}

const rows = async (name: string, params: Record<string, unknown>) => (await runQuery(name, params as any)).rows as Record<string, any>[];
const load = async (nodes: Record<string, unknown>[], rels: Record<string, unknown>[]) => { await loadLiveRows(nodes, rels, new Date().toISOString()); };

/** Runs the five agents live on a new question. Errors are emitted as an "error" event, then rethrown. */
export async function runQuestion(o: { question: string; apiKey: string | null; bus: Bus; signal?: AbortSignal; model?: string }): Promise<void> {
  try {
    await runAgents(o.question, {
      llm: o.apiKey ? new Anthropic({ apiKey: o.apiKey, dangerouslyAllowBrowser: true }) : null,
      model: o.model,
      fetchJson: async (url) => {
        let res: Response;
        try { res = await fetch(url, { signal: o.signal }); } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          throw new Error("OpenAlex could not be reached from this browser (network error).");
        }
        if (res.status === 429) throw new Error("OpenAlex limits live runs without an OpenAlex key to a few a day per connection, and this connection has used them (an Anthropic key does not change that). Add a free OpenAlex key under Your keys, or replay an example (no key needed).");
        if (!res.ok) throw new Error(`OpenAlex answered HTTP ${res.status}.`);
        return res.json();
      },
      runQuery: rows,
      loadRows: load,
      categories: () => json<Record<string, string>>("mesh-categories.json", o.signal),
      queryText,
      currentYear: new Date().getFullYear(),
      openAlexKey: localStorage.getItem(OA_KEY) || undefined,
      signal: o.signal,
    }, (e) => o.bus.emit(e));
  } catch (e) {
    if ((e as Error).name !== "AbortError") {
      const status = (e as { status?: number }).status;
      const msg = status === 401 ? "The Anthropic key was refused: check it under Your key, or replay an example without a key."
        : status === 429 ? "The Anthropic API is rate limiting this key: wait a minute and ask again."
        : status === 529 || status === 503 ? "The Anthropic API is overloaded right now: ask again in a moment."
        : e instanceof Error ? e.message : String(e);
      o.bus.emit({ type: "error", agent: null, message: msg });
    }
    throw e;
  }
}

/** The recorded runs shipped with the site: [{ slug, question }]. */
export function listTraces(): Promise<{ slug: string; question: string }[]> {
  return json("traces.json");
}

/** Replays a recorded run by slug (traces/<slug>/trace.json, nodes.jsonl, rels.jsonl). */
export async function replayRecorded(slug: string, bus: Bus, o: { speed?: number; signal?: AbortSignal } = {}): Promise<void> {
  const trace = await json<Trace>(`traces/${slug}/trace.json`, o.signal);
  return replayTrace(trace, bus, { ...o, rowsBase: `traces/${slug}/` });
}

/** Replays a trace; its store rows are read from `rowsBase` (nodes.jsonl, rels.jsonl). */
export async function replayTrace(trace: Trace, bus: Bus, o: { speed?: number; signal?: AbortSignal; rowsBase?: string } = {}): Promise<void> {
  const lines = async (f: string) => {
    const res = await fetch(new URL(`${o.rowsBase ?? ""}${f}`, SITE), { signal: o.signal });
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    return (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  };
  const [nodes, rels] = await Promise.all([lines("nodes.jsonl"), lines("rels.jsonl")]);
  try {
    await replayAgents(trace, { nodes, rels }, { runQuery: rows, loadRows: load, signal: o.signal }, (e) => bus.emit(e), { speed: o.speed });
  } catch (e) {
    if ((e as Error).name !== "AbortError") bus.emit({ type: "error", agent: null, message: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}
