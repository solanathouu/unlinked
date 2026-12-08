// Sentence embeddings with all-MiniLM-L6-v2 (quantized ONNX, 384 dims, mean pooling, L2-normalized),
// through @huggingface/transformers, a devDependency: present in a clone after `npm install`, absent
// under `npx github:...`. The model is downloaded once into .cache/ (gitignored), never elsewhere.
import { existsSync } from "node:fs";
import { ROOT } from "./store.ts";

export const MODEL = "Xenova/all-MiniLM-L6-v2";
export const DIMS = 384;
export const CACHE_DIR = `${ROOT}.cache/`;

export type Embed = (texts: string[]) => Promise<Float32Array[]>;

/** The text embedded for a work: its title, then its evidence sentence when present. */
export function workText(w: { title: string | null; sentence?: string | null }): string {
  return [w.title ?? "", w.sentence ?? ""].filter(Boolean).join(" ");
}

/** True when the quantized model is already in .cache/ (no download needed). */
export function modelCached(): boolean {
  return existsSync(`${CACHE_DIR}${MODEL}/onnx/model_quantized.onnx`);
}

/**
 * Load the embedder, or return why it is unavailable: "package" when @huggingface/transformers is
 * not installed, "model" when the model cannot be downloaded (offline).
 */
export async function loadEmbedder(onDownload?: () => void): Promise<{ embed: Embed } | { unavailable: "package" | "model"; error: string }> {
  let tf: any;
  try {
    const pkg = "@huggingface/transformers"; // a variable: typecheck passes without the devDependency
    tf = await import(pkg);
  } catch (e: any) {
    return { unavailable: "package", error: e.message };
  }
  if (!modelCached()) onDownload?.();
  tf.env.cacheDir = CACHE_DIR;
  tf.env.localModelPath = CACHE_DIR;
  tf.env.allowLocalModels = true;
  let extractor: any;
  try {
    extractor = await tf.pipeline("feature-extraction", MODEL, { dtype: "q8" });
  } catch (e: any) {
    return { unavailable: "model", error: e.message };
  }
  const embed: Embed = async (texts) => {
    const out = await extractor(texts, { pooling: "mean", normalize: true });
    const data: Float32Array = out.data;
    return texts.map((_, i) => data.slice(i * DIMS, (i + 1) * DIMS));
  };
  return { embed };
}
