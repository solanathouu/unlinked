import { test } from "node:test";
import assert from "node:assert/strict";
import { FEATURE_SETS } from "./features.ts";
import { scorePairsAsOf } from "./score-pairs.ts";
import type { ModelBundle, CalibratedModel } from "./confidence.ts";

const cols = FEATURE_SETS.full;
const mk = (s: number): CalibratedModel => ({
  cols,
  lr: { coef: cols.map(() => 0.3 * s), intercept: -2, scaler: { mean: cols.map(() => 0), std: cols.map(() => 1) }, iterations: 1, converged: true },
  platt: { a: 1, b: 0 },
});
const bundle: ModelBundle = {
  name: "t", version: "0", trained_on: "toy", calibration: "platt", main: mk(1),
  replicates: Array.from({ length: 20 }, (_, r) => mk(0.8 + (r % 5) * 0.1)),
  level: 0.9, abstain_scale: "logit", abstain_width: 100,
  train_prevalence: 0.01, forecast_points: [{ t: 1970, prevalence: 0.02 }, { t: 1975, prevalence: 0.01 }],
};
const works = [
  ...Array.from({ length: 6 }, () => ({ year: 1978, terms: ["A", "B"] })),
  ...Array.from({ length: 6 }, () => ({ year: 1979, terms: ["C", "B"] })),
  ...Array.from({ length: 2 }, () => ({ year: 1979, terms: ["D"] })),
  { year: 1986, terms: ["A", "C"] },
];

test("scorePairsAsOf: eligibility, linked pairs, prior shift", () => {
  const r = scorePairsAsOf(works, 1985, [["A", "C"], ["A", "B"], ["A", "D"]], bundle, { priorShift: true });
  assert.equal(r[0].reason, "ok");
  assert.ok(r[0].p! > 0 && r[0].lo! <= r[0].p! && r[0].p! <= r[0].hi!);
  assert.equal(r[0].prior_shift!.from, 0.01);
  assert.ok(Math.abs(r[0].prior_shift!.to - 0.0025) < 1e-12);
  assert.equal(r[1].reason, "already_linked");
  assert.equal(r[2].reason, "not_eligible");
  const noShift = scorePairsAsOf(works, 1985, [["A", "C"]], bundle);
  assert.equal(noShift[0].prior_shift, null);
  assert.ok(noShift[0].p! > r[0].p!);
});
