// The page side of the graph worker: one Relate WASM instance per tab, a typed promise API.
// `runQuery(name, params)` is the entry point other modules (the agent layer in web/src/agent/) use:
// it runs the named query text from queries/*.cypher, read-only, in the same store the page shows.
import type { LoadResult, Params, QueryResult, Request, Response } from "./protocol.ts";

export type { LoadResult, Params, QueryResult };

let worker: Worker | undefined;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
const phaseListeners = new Set<(text: string) => void>();

function start(): Worker {
  const w = new Worker(new URL("./graph.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (ev: MessageEvent<Response | { type: "phase"; text: string }>) => {
    const msg = ev.data;
    if ("type" in msg) {
      for (const f of phaseListeners) f(msg.text);
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.value);
    else {
      if (msg.trap) worker = undefined; // the instance is dead; the next call starts a fresh worker
      p.reject(new Error(msg.error));
    }
  };
  w.onerror = (ev) => {
    for (const [, p] of pending) p.reject(new Error(ev.message || "The graph worker failed to start."));
    pending.clear();
  };
  return w;
}

type Body<T> = T extends unknown ? Omit<T, "id"> : never;
function call<T>(req: Body<Request>): Promise<T> {
  worker ??= start();
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker!.postMessage({ ...req, id });
  });
}

/** Starts the worker and its WebAssembly engine early, so the first question does not wait for them. */
export function warmUp(): Promise<LoadResult> {
  return call<LoadResult>({ op: "init" });
}

export const onPhase = (f: (text: string) => void) => phaseListeners.add(f);

/** Loads a case snapshot into the worker's store (OPFS cache when available). */
export function loadCase(caseId: string, base: string, builtAt: string, site: string): Promise<LoadResult> {
  return call<LoadResult>({ op: "load", caseId, base, builtAt, site });
}

/** Loads live-mode rows into a fresh in-memory store in the worker and makes it the active one. */
export function loadLiveRows(nodes: Record<string, unknown>[], rels: Record<string, unknown>[], builtAt: string): Promise<LoadResult> {
  return call<LoadResult>({ op: "loadLive", nodes, rels, builtAt });
}

/** Makes the case store (or the live store) the one queries run on. */
export function useStore(which: "case" | "live"): Promise<LoadResult> {
  return call<LoadResult>({ op: "use", which });
}

/** Runs a named query (queries/<name>.cypher) read-only on the loaded case. */
export function runQuery(name: string, params: Params = {}): Promise<QueryResult> {
  return call<QueryResult>({ op: "query", name, params });
}

/** Runs raw Cypher read-only on the loaded case (used for the few small inline statements the page shows). */
export function runCypher(cypher: string, params: Params = {}): Promise<QueryResult> {
  return call<QueryResult>({ op: "query", cypher, params });
}

/** Starts the background OPFS copy so the next visit opens instantly. */
export function persist(key: string, base: string, builtAt: string) {
  const w = new Worker(new URL("./persist.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = () => w.terminate();
  w.postMessage({ key, base, builtAt });
}
