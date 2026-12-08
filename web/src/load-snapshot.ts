// Shared by the graph worker (in-memory load) and the persist worker (OPFS copy for the next visit):
// downloads one case snapshot (nodes.jsonl, rels.jsonl) and loads it into a Relate store.
// Pattern adapted from github.com/johnymontana/context-graph-demo (MIT), apps/web/workers/load-snapshot.ts.
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

export { RelateDb };
export const RELATE_VERSION: string = __RELATE_WASM_VERSION__;
const MARKER = "_LoadComplete";
const STORE_PREFIX = "unl-";
const BATCH = 1000; // rows per UNWIND statement, far below the 4 MB statement limit

let initialized: Promise<unknown> | undefined;
export const initWasm = () => (initialized ??= init({ module_or_path: wasmUrl }));

export function execOn(db: RelateDb) {
  return (q: string, p: unknown = {}): { columns: string[]; rows: Record<string, unknown>[]; elapsed_ms?: number } => {
    const r = JSON.parse(db.execute(q, JSON.stringify(p)));
    if (r.error) throw new Error(typeof r.error === "string" ? r.error : JSON.stringify(r.error));
    return r;
  };
}

function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** OPFS store name: case id + hash of manifest.built_at and the engine version (max 64 chars). */
export function storeKey(caseId: string, builtAt: string): string {
  const safe = caseId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
  return `${STORE_PREFIX}${safe}-${fnv(`${builtAt}|${RELATE_VERSION}`)}`;
}

/** Deletes OPFS copies of the same case built at another time or by another engine version. */
export async function dropStaleStores(keep: string) {
  try {
    const base = await (await navigator.storage.getDirectory()).getDirectoryHandle("relate");
    const prefix = keep.slice(0, keep.lastIndexOf("-") + 1);
    const names: string[] = [];
    for await (const name of (base as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
    for (const name of names) {
      if (!name.startsWith(prefix) || name === keep) continue;
      await base.removeEntry(name, { recursive: true }).catch(() => {}); // held open by another tab: later
    }
  } catch {
    // No OPFS, or nothing stored yet.
  }
}

export function isComplete(db: RelateDb, builtAt: string): boolean {
  try {
    return Number(execOn(db)(`MATCH (m:${MARKER}) WHERE m.built_at = $b RETURN count(m) AS n`, { b: builtAt }).rows[0]?.n ?? 0) > 0;
  } catch {
    return false;
  }
}

/** The same indexes as the CLI and MCP stores (pipeline/store.ts), minus the vector index. */
export function ensureIndexes(db: RelateDb) {
  const exec = execOn(db);
  exec("CREATE INDEX term_id IF NOT EXISTS FOR (t:Term) ON (t.id)");
  exec("CREATE INDEX work_id IF NOT EXISTS FOR (w:Work) ON (w.id)");
  exec("CREATE FULLTEXT INDEX term_name IF NOT EXISTS FOR (t:Term) ON EACH [t.name]");
  exec("CREATE FULLTEXT INDEX work_text IF NOT EXISTS FOR (w:Work) ON EACH [w.title, w.sentence]");
}

export function counts(db: RelateDb): { nodes: number; relationships: number } {
  const exec = execOn(db);
  const nodes = Number(exec(`MATCH (n) WHERE NOT n:${MARKER} RETURN count(n) AS n`).rows[0]?.n ?? 0);
  const relationships = Number(exec("MATCH ()-[r]->() RETURN count(r) AS n").rows[0]?.n ?? 0);
  return { nodes, relationships };
}

type Line = Record<string, unknown>;
const snapshots = new Map<string, Promise<{ nodes: Line[]; rels: Line[] }>>();

async function fetchSnapshot(base: string) {
  const get = async (file: string) => {
    const res = await fetch(new URL(file, base));
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    return res.text();
  };
  const [n, r] = await Promise.all([get("nodes.jsonl"), get("rels.jsonl")]);
  const lines = (t: string) => t.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Line);
  return { nodes: lines(n), rels: lines(r) };
}

function batches<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += BATCH) out.push(rows.slice(i, i + BATCH));
  return out;
}

/** Loads a snapshot into an empty store inside one transaction, then indexes it. */
export async function loadSnapshot(db: RelateDb, base: string, builtAt: string, phase: (p: string) => void = () => {}) {
  phase("Downloading the graph snapshot");
  if (!snapshots.has(base)) snapshots.set(base, fetchSnapshot(base));
  const { nodes, rels } = await snapshots.get(base)!;
  loadRows(db, nodes, rels, builtAt, phase);
}

/** Loads snapshot rows (the JSONL lines as objects) into an empty store, then indexes it. */
export function loadRows(db: RelateDb, nodes: Line[], rels: Line[], builtAt: string, phase: (p: string) => void = () => {}) {
  const exec = execOn(db);
  phase(`Loading ${nodes.length.toLocaleString("en-US")} nodes into Relate`);
  const nid = new Map<string, number>();
  db.begin();
  try {
    for (const label of ["Term", "Work"]) {
      const rows = nodes.filter((n) => n.label === label).map(({ label: _l, ...props }) => props);
      for (const chunk of batches(rows)) {
        const created = exec(`UNWIND $rows AS row CREATE (n:${label}) SET n = row RETURN row.id AS id, id(n) AS nid`, { rows: chunk }).rows;
        for (const r of created) nid.set(String(r.id), Number(r.nid));
      }
    }
    phase(`Linking ${rels.length.toLocaleString("en-US")} relationships`);
    const node = (id: unknown) => {
      const v = nid.get(String(id));
      if (v === undefined) throw new Error(`snapshot: relationship points to unknown node ${String(id)}`);
      return v;
    };
    const mentions = rels.filter((r) => r.type === "MENTIONS").map((r) => ({ s: node(r.from), t: node(r.to) }));
    for (const chunk of batches(mentions)) {
      exec("UNWIND $rows AS row MATCH (a) WHERE id(a) = row.s MATCH (b) WHERE id(b) = row.t CREATE (a)-[:MENTIONS]->(b)", { rows: chunk });
    }
    // CO_OCCURS keeps every property the pipeline wrote (n, first_year, years, open_years, ...).
    const co = rels.filter((r) => r.type === "CO_OCCURS").map(({ type: _t, from, to, ...p }) => ({ s: node(from), t: node(to), p }));
    for (const chunk of batches(co)) {
      exec("UNWIND $rows AS row MATCH (a) WHERE id(a) = row.s MATCH (b) WHERE id(b) = row.t CREATE (a)-[r:CO_OCCURS]->(b) SET r = row.p", { rows: chunk });
    }
    exec(`CREATE (:${MARKER} {built_at: $b})`, { b: builtAt });
    db.commit();
  } catch (e) {
    try { db.rollback(); } catch { /* the error that matters is the first one */ }
    throw e;
  }
  phase("Indexing terms and works");
  ensureIndexes(db);
}
