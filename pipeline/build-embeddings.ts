// Precompute the work embeddings of each case snapshot (npm run build:embeddings [-- case ...]).
// Writes data/snapshots/<case>/embeddings.bin (int8, one 384-byte row per work) and embeddings.json
// (model, ids, one scale per row). Needs the devDependency @huggingface/transformers and downloads
// all-MiniLM-L6-v2 (quantized, about 23 MB) into .cache/ on first use. Stores never need the model.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { CASES } from "./cases.ts";
import { DIMS, MODEL, loadEmbedder, workText } from "./embedder.ts";
import type { EmbeddingsMeta } from "./store.ts";
import { ROOT, quantize } from "./store.ts";

const ids = process.argv.slice(2);
const cases = (ids.length ? ids : CASES.map((c) => c.id)).filter((id) => existsSync(`${ROOT}data/snapshots/${id}/nodes.jsonl`));
const t0 = Date.now();
const loaded = await loadEmbedder();
if (!("embed" in loaded)) throw new Error(`embedder unavailable (${loaded.unavailable}): ${loaded.error}`);
console.log(`model ${MODEL} loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const id of cases) {
  const dir = `${ROOT}data/snapshots/${id}`;
  const works = readFileSync(`${dir}/nodes.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((n) => n.label === "Work");
  const t = Date.now();
  const bin = new Int8Array(works.length * DIMS);
  const scales: number[] = [];
  for (let i = 0; i < works.length; i += 64) {
    const batch = works.slice(i, i + 64);
    const vecs = await loaded.embed(batch.map(workText));
    vecs.forEach((v, j) => {
      const { q, scale } = quantize(v);
      bin.set(q, (i + j) * DIMS);
      scales.push(scale);
    });
  }
  const meta: EmbeddingsMeta = {
    model: `${MODEL} (q8 ONNX, mean pooling, L2-normalized)`,
    dims: DIMS,
    quantization: "int8 symmetric, one scale per vector: v = q * scale, scale = max|v| / 127",
    text: "title + ' ' + sentence (when present)",
    ids: works.map((w) => w.id),
    scales: scales.map((s) => Math.round(s * 1e9) / 1e9),
    built_at: new Date().toISOString(),
    command: `npm run build:embeddings -- ${id}`,
  };
  writeFileSync(`${dir}/embeddings.bin`, bin);
  writeFileSync(`${dir}/embeddings.json`, JSON.stringify(meta) + "\n");
  const mb = (statSync(`${dir}/embeddings.bin`).size + statSync(`${dir}/embeddings.json`).size) / 1e6;
  console.log(`${id}: ${works.length} works embedded in ${((Date.now() - t) / 1000).toFixed(1)} s, ${mb.toFixed(2)} MB`);
}
