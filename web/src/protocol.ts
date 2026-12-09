// Messages between the page and the graph worker (web/src/graph.worker.ts).

export type Row = Record<string, unknown>;
export type Params = Record<string, unknown>;

export type Request =
  /**
   * Load one case snapshot. `base` is the absolute URL of its folder (ends with "/"),
   * `site` the absolute URL of the site root (where queries.json lives).
   */
  | { id: number; op: "load"; caseId: string; base: string; builtAt: string; site: string }
  /** Load rows built in the page (live mode) into a fresh in-memory store, kept apart from the case store. */
  | { id: number; op: "loadLive"; nodes: Row[]; rels: Row[]; builtAt: string }
  /** Switch which store the queries run on. */
  | { id: number; op: "use"; which: "case" | "live" }
  /** Start the WebAssembly engine ahead of the first question (no store is touched). */
  | { id: number; op: "init" }
  /** Run a named query (from queries.json) or raw Cypher, read-only. */
  | { id: number; op: "query"; name?: string; cypher?: string; params?: Params };

export type LoadResult = {
  caseId: string;
  /** Where the graph came from on this visit. */
  source: "opfs-cache" | "network";
  /** Where the live store is: an OPFS file or memory (no OPFS, locked by another tab). */
  storage: "opfs" | "memory";
  nodes: number;
  relationships: number;
  /** Worker time from the request to a queryable store, WebAssembly start included on first load. */
  ms: number;
  /** Set when OPFS is usable but holds no copy yet: the page writes one in the background. */
  persistKey?: string;
  relateVersion: string;
};

export type QueryResult = {
  name?: string;
  cypher: string;
  params: Params;
  columns: string[];
  rows: Row[];
  /** Round trip inside the worker (execute + JSON parse). */
  ms: number;
  /** Engine-reported elapsed time. */
  engineMs?: number;
  error?: string;
};

export type Response =
  | { id: number; ok: true; value: LoadResult | QueryResult }
  | { id: number; ok: false; error: string; trap: boolean };

export type Phase = { type: "phase"; text: string };
