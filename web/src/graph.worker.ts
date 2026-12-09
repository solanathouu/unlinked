// The graph engine, in the visitor's browser: Relate compiled to WebAssembly in a dedicated worker.
// A case snapshot is fetched once and loaded in memory; an OPFS copy (written by persist.worker.ts)
// reopens instantly on later visits. Every query the page shows runs here, read-only.
import { isWasmTrap } from "@relate/relate-wasm/trap.js";
import { counts, dropStaleStores, ensureIndexes, initWasm, isComplete, loadRows, loadSnapshot, RELATE_VERSION, RelateDb, storeKey } from "./load-snapshot.ts";
import type { LoadResult, Params, QueryResult, Request, Response } from "./protocol.ts";

const ctx = self as unknown as {
  postMessage(msg: unknown): void;
  onmessage: ((ev: MessageEvent<Request>) => void) | null;
};

let db: RelateDb | undefined; // the store queries run on
let caseDb: RelateDb | undefined;
let liveDb: RelateDb | undefined;
let trapped = false;
const ROW_CAP = 500;

// Named queries: queries.json maps name -> URL of the .cypher file (repository queries/ first,
// fixture copies only for names the repository does not have yet).
// Site root; a case load passes it explicitly, the live store (agents) relies on this default.
let site = new URL(import.meta.env.BASE_URL, self.location.href).href;
let queryIndex: Promise<Record<string, string>> | undefined;
const queryText = new Map<string, Promise<string>>();
function namedQuery(name: string): Promise<string> {
  queryIndex ??= fetch(new URL("queries.json", site)).then((r) => r.json() as Promise<Record<string, string>>);
  if (!queryText.has(name)) {
    queryText.set(name, queryIndex.then(async (index) => {
      const url = index[name];
      if (!url) throw new Error(`unknown named query "${name}"`);
      const res = await fetch(new URL(url, site));
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return res.text();
    }));
  }
  return queryText.get(name)!;
}

async function load(caseId: string, base: string, builtAt: string): Promise<LoadResult> {
  const t0 = performance.now();
  await initWasm();
  const key = storeKey(caseId, builtAt);
  if (caseDb) {
    caseDb.free(); // releases the OPFS handles of the previous case
    caseDb = undefined;
  }
  db = undefined;
  let source: LoadResult["source"] = "network";
  let storage: LoadResult["storage"] = "memory";
  let persistKey: string | undefined;
  let opfs: RelateDb | undefined;
  try {
    opfs = await RelateDb.open(`opfs://${key}`);
  } catch {
    opfs = undefined; // no OPFS (some private modes, old browsers) or locked by another tab
  }
  if (opfs && isComplete(opfs, builtAt)) {
    db = opfs;
    source = "opfs-cache";
    storage = "opfs";
    ensureIndexes(db);
  } else {
    if (opfs) {
      opfs.free(); // the persist worker takes the handles
      persistKey = key;
    }
    db = new RelateDb();
    await loadSnapshot(db, base, builtAt, (text) => ctx.postMessage({ type: "phase", text }));
  }
  caseDb = db;
  const c = counts(db);
  void dropStaleStores(key);
  return { caseId, source, storage, nodes: c.nodes, relationships: c.relationships, ms: Math.round(performance.now() - t0), persistKey, relateVersion: RELATE_VERSION };
}

async function loadLive(nodes: Record<string, unknown>[], rels: Record<string, unknown>[], builtAt: string): Promise<LoadResult> {
  const t0 = performance.now();
  await initWasm();
  liveDb?.free();
  liveDb = new RelateDb();
  loadRows(liveDb, nodes, rels, builtAt, (text) => ctx.postMessage({ type: "phase", text }));
  db = liveDb;
  const c = counts(liveDb);
  return { caseId: "live", source: "network", storage: "memory", nodes: c.nodes, relationships: c.relationships, ms: Math.round(performance.now() - t0), relateVersion: RELATE_VERSION };
}

async function query(name: string | undefined, cypher: string | undefined, params: Params = {}): Promise<QueryResult> {
  if (!db) throw new Error("no case loaded");
  const text = name ? await namedQuery(name) : String(cypher ?? "");
  const t = performance.now();
  const r = JSON.parse(db.execute(text, JSON.stringify(params), { readOnly: true }));
  const ms = Math.round((performance.now() - t) * 100) / 100;
  const base: QueryResult = { name, cypher: text, params, columns: r.columns ?? [], rows: [], ms };
  if (r.error) return { ...base, error: typeof r.error === "string" ? r.error : JSON.stringify(r.error) };
  return {
    ...base,
    rows: (r.rows ?? []).slice(0, ROW_CAP),
    engineMs: typeof r.elapsed_ms === "number" ? Math.round(r.elapsed_ms * 100) / 100 : undefined,
  };
}

ctx.onmessage = async (ev) => {
  const msg = ev.data;
  let reply: Response;
  try {
    if (trapped) throw new Error("The graph engine stopped after an internal error. Reload the page.");
    if (msg.op === "load") site = msg.site;
    const value = msg.op === "load" ? await load(msg.caseId, msg.base, msg.builtAt)
      : msg.op === "loadLive" ? await loadLive(msg.nodes, msg.rels, msg.builtAt)
      : msg.op === "init" ? (await initWasm(), { caseId: "none", source: "network", storage: "memory", nodes: 0, relationships: 0, ms: 0, relateVersion: RELATE_VERSION } as LoadResult)
      : msg.op === "use" ? ((db = msg.which === "live" ? liveDb : caseDb), { caseId: msg.which, source: "network", storage: "memory", nodes: 0, relationships: 0, ms: 0, relateVersion: RELATE_VERSION } as LoadResult)
      : await query(msg.name, msg.cypher, msg.params);
    reply = { id: msg.id, ok: true, value };
  } catch (e) {
    if (isWasmTrap(e)) trapped = true;
    reply = { id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e), trap: trapped };
  }
  ctx.postMessage(reply);
};
