import { test } from "node:test";
import assert from "node:assert/strict";
import { dequantize, quantize } from "./store.ts";

test("int8 quantization keeps cosine similarity", () => {
  const v = Array.from({ length: 384 }, (_, i) => Math.sin(i * 0.37) * (i % 7 === 0 ? 3 : 1));
  const { q, scale } = quantize(v);
  const w = dequantize(q, scale);
  const dot = v.reduce((s, x, i) => s + x * w[i], 0);
  const cos = dot / Math.hypot(...v) / Math.hypot(...w);
  assert.ok(cos > 0.999, `cosine ${cos}`);
  assert.equal(Math.max(...Array.from(q, Math.abs)), 127);
});

test("zero vector quantizes to zeros", () => {
  const { q, scale } = quantize([0, 0, 0]);
  assert.deepEqual(Array.from(q), [0, 0, 0]);
  assert.equal(scale, 1);
});
