import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph, pairFeatures, F, edgeWeight, transform, FEATURE_SETS } from "./features.ts";

// Toy graph: terms 0..4. u=0, v=1 never co-occur. Common neighbours 2 and 3.
const edges = [
  { u: 0, v: 2, n: 3 },
  { u: 0, v: 3, n: 1 },
  { u: 1, v: 2, n: 2 },
  { u: 1, v: 3, n: 4 },
  { u: 1, v: 4, n: 1 },
  { u: 2, v: 4, n: 5 },
];
const df = [10, 8, 20, 6, 9];
const g = buildGraph(5, 100, df, edges);

test("degrees and edge lookup", () => {
  assert.deepEqual(Array.from(g.deg), [2, 3, 3, 2, 2]);
  assert.equal(edgeWeight(g, 1, 3), 4);
  assert.equal(edgeWeight(g, 3, 1), 4);
  assert.equal(edgeWeight(g, 0, 1), 0);
});

test("pair features match hand computation", () => {
  const f = pairFeatures(g, 0, 1);
  assert.equal(f[F.cn], 2);
  assert.equal(f[F.jaccard], 2 / 3); // union {2,3,4}
  assert.ok(Math.abs(f[F.aa] - (1 / Math.log(3) + 1 / Math.log(2))) < 1e-12);
  assert.ok(Math.abs(f[F.ra] - (1 / 3 + 1 / 2)) < 1e-12);
  assert.equal(f[F.pa], 6);
  const idf2 = Math.log(100 / 20);
  const idf3 = Math.log(100 / 6);
  const m2 = Math.min(3 / 10, 2 / 8) * idf2;
  const m3 = Math.min(1 / 10, 4 / 8) * idf3;
  assert.ok(Math.abs(f[F.wl_max] - Math.max(m2, m3)) < 1e-12);
  assert.ok(Math.abs(f[F.wl_sum] - (m2 + m3)) < 1e-12);
  assert.ok(Math.abs(f[F.wl_sum_noidf] - (0.25 + 0.1)) < 1e-12);
  assert.equal(f[F.support], 2 + 1);
  assert.equal(f[F.deg_min], 2);
  assert.equal(f[F.deg_max], 3);
  // cosine of TF-IDF neighbour profiles
  const idf = (b: number) => Math.log(100 / df[b]);
  const x0 = [[2, 3 * idf(2)], [3, 1 * idf(3)]];
  const x1 = [[2, 2 * idf(2)], [3, 4 * idf(3)], [4, 1 * idf(4)]];
  const dot = x0[0][1] * x1[0][1] + x0[1][1] * x1[1][1];
  const n0 = Math.hypot(...x0.map((e) => e[1]));
  const n1 = Math.hypot(...x1.map((e) => e[1]));
  assert.ok(Math.abs(f[F.cosine] - dot / (n0 * n1)) < 1e-12);
});

test("features are symmetric", () => {
  assert.deepEqual(Array.from(pairFeatures(g, 0, 1)), Array.from(pairFeatures(g, 1, 0)));
});

test("transform applies log1p except jaccard", () => {
  const f = pairFeatures(g, 0, 1);
  const t = transform(f, FEATURE_SETS.full);
  assert.equal(t[0], Math.log1p(2));
  assert.equal(t[1], 2 / 3);
});
