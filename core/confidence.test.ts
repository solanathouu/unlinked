import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph, FEATURE_SETS } from "./features.ts";
import { pairInterval, scorePair, weightHistograms, type ModelBundle, type CalibratedModel } from "./confidence.ts";

const g = buildGraph(5, 100, [10, 8, 20, 6, 9], [
  { u: 0, v: 2, n: 3 },
  { u: 0, v: 3, n: 1 },
  { u: 1, v: 2, n: 2 },
  { u: 1, v: 3, n: 4 },
  { u: 1, v: 4, n: 1 },
  { u: 2, v: 4, n: 5 },
]);
const cols = FEATURE_SETS.full;
const mk = (s: number): CalibratedModel => ({
  cols,
  lr: { coef: cols.map(() => 0.3 * s), intercept: -2, scaler: { mean: cols.map(() => 0), std: cols.map(() => 1) }, iterations: 1, converged: true },
  platt: { a: 1, b: 0 },
});
const bundle: ModelBundle = {
  name: "test", version: "0", trained_on: "toy", calibration: "platt",
  main: mk(1), replicates: Array.from({ length: 50 }, (_, r) => mk(0.8 + (r % 5) * 0.1)), level: 0.9, abstain_scale: "absolute", abstain_width: 0.2,
};

test("pair interval is deterministic and ordered", () => {
  const h = weightHistograms(g);
  const a = pairInterval(g, 0, 1, bundle, h);
  const b = pairInterval(g, 0, 1, bundle, h);
  assert.deepEqual(a, b);
  assert.ok(a.lo <= a.p && a.p <= a.hi, "centred interval contains p");
  assert.ok(a.raw_lo <= a.raw_hi);
  assert.ok(a.p > 0 && a.p < 1);
  assert.equal(a.p, scorePair(g, 0, 1, bundle.main));
  assert.equal(a.abstain, a.hi - a.lo > 0.2);
});
