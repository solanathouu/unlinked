// Compact Relate stores rebuilt from the committed snapshots (no key, no network, no model):
// data/<case>.rl from data/snapshots/<case>/{nodes,rels}.jsonl, plus, when the snapshot has them,
// the precomputed work embeddings (embeddings.json + embeddings.bin, int8 with one scale per vector)
// loaded as Work.embedding with a cosine vector index, and a full-text index on Work title and sentence.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Database, writeStore } from "./graph.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** embeddings.json: the vector of ids[i] is bin[i * dims .. (i + 1) * dims] * scales[i]. */
export type EmbeddingsMeta = {
  model: string;
  dims: number;
  quantization: string;
  text: string;
  ids: string[];
  scales: number[];
  built_at: string;
  command: string;
};

/** Symmetric int8 quantization of one vector: q = round(v / scale), scale = max|v| / 127. */
export function quantize(v: ArrayLike<number>): { q: Int8Array; scale: number } {
  let max = 0;
  for (let i = 0; i < v.length; i++) max = Math.max(max, Math.abs(v[i]));
  const scale = max === 0 ? 1 : max / 127;
  const q = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i] / scale);
  return { q, scale };
}

export function dequantize(q: Int8Array, scale: number): number[] {
  return Array.from(q, (x) => x * scale);
}

export function loadEmbeddings(caseId: string): { meta: EmbeddingsMeta; vectors: Map<string, number[]> } | null {
  const dir = `${ROOT}data/snapshots/${caseId}`;
  if (!existsSync(`${dir}/embeddings.json`)) return null;
  const meta: EmbeddingsMeta = JSON.parse(readFileSync(`${dir}/embeddings.json`, "utf8"));
  const buf = readFileSync(`${dir}/embeddings.bin`);
  const all = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  if (all.length !== meta.ids.length * meta.dims) throw new Error(`${dir}/embeddings.bin: ${all.length} bytes, expected ${meta.ids.length * meta.dims}`);
  const vectors = new Map<string, number[]>();
  meta.ids.forEach((id, i) => vectors.set(id, dequantize(all.subarray(i * meta.dims, (i + 1) * meta.dims), meta.scales[i])));
  return { meta, vectors };
}

/** Build the compact store data/<case>.rl from the committed snapshot. Returns its path. */
export function storeFromSnapshot(caseId: string): string {
  const dir = `${ROOT}data/snapshots/${caseId}`;
  if (!existsSync(`${dir}/nodes.jsonl`)) throw new Error(`no snapshot for ${caseId}: run npm run build:data`);
  const lines = (f: string) => readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const nodes = lines("nodes.jsonl"), rels = lines("rels.jsonl");
  const path = `${ROOT}data/${caseId}.rl`;
  const { db, conn } = writeStore(path, {
    terms: nodes.filter((n) => n.label === "Term"),
    works: nodes.filter((n) => n.label === "Work"),
    mentions: rels.filter((r) => r.type === "MENTIONS"),
    edges: rels.filter((r) => r.type === "CO_OCCURS"),
  });
  conn.query("CREATE FULLTEXT INDEX work_text FOR (w:Work) ON EACH [w.title, w.sentence]");
  const emb = loadEmbeddings(caseId);
  if (emb) {
    conn.query(`CREATE VECTOR INDEX work_embedding FOR (w:Work) ON (w.embedding) OPTIONS {indexConfig: {\`vector.dimensions\`: ${emb.meta.dims}, \`vector.similarity_function\`: 'cosine'}}`);
    const rows = [...emb.vectors].map(([id, v]) => ({ id, v }));
    for (let i = 0; i < rows.length; i += 1000) {
      conn.begin();
      conn.query(`UNWIND $rows AS r MATCH (w:Work {id: r.id}) SET w.embedding = vector(r.v, ${emb.meta.dims}, FLOAT32)`, { rows: rows.slice(i, i + 1000) });
      conn.commit();
    }
  }
  conn.close();
  db.close();
  return path;
}

/** The full store data/raw/<case>-full.rl when `npm run build:data` made one, else the compact store (built on first use). */
export function openStore(caseId: string, opts: { compact?: boolean } = {}): { conn: any; db: any; kind: "full" | "compact"; path: string } {
  const full = `${ROOT}data/raw/${caseId}-full.rl`;
  const compact = `${ROOT}data/${caseId}.rl`;
  const useFull = !opts.compact && existsSync(full);
  if (!useFull && !existsSync(compact)) storeFromSnapshot(caseId);
  const path = useFull ? full : compact;
  const db = Database.open(path, { readOnly: true });
  return { db, conn: db.connect(), kind: useFull ? "full" : "compact", path: path.replace(ROOT, "") };
}
