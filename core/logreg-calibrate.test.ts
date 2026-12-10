import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRng } from "./rng.ts";
import { fitLogReg, logit } from "./logreg.ts";
import { fitPlatt, applyPlatt, fitIsotonic, applyIsotonic, reliability } from "./calibrate.ts";
import { rocAuc, averagePrecision, firstPositiveRank } from "./metrics.ts";
import { percentileCI, resampleCounts } from "./bootstrap.ts";

test("rng is deterministic and roughly uniform", () => {
  const a = makeRng(7), b = makeRng(7);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const r = makeRng(1);
  let s = 0;
  for (let i = 0; i < 100000; i++) s += r.next();
  assert.ok(Math.abs(s / 100000 - 0.5) < 0.01);
  let ps = 0;
  for (let i = 0; i < 20000; i++) ps += r.poisson(3.5);
  assert.ok(Math.abs(ps / 20000 - 3.5) < 0.05);
});

test("logistic regression recovers known coefficients", () => {
  const rng = makeRng(3);
  const n = 20000, d = 2;
  const X = new Float64Array(n * d);
  const y = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x0 = rng.next() * 4 - 2, x1 = rng.next() * 4 - 2;
    X[i * 2] = x0;
    X[i * 2 + 1] = x1;
    const p = 1 / (1 + Math.exp(-(1.5 * x0 - 0.7 * x1 + 0.3)));
    y[i] = rng.next() < p ? 1 : 0;
  }
  const m = fitLogReg(X, y, n, d, { lambda: 0, scaler: null });
  assert.ok(m.converged);
  assert.ok(Math.abs(m.coef[0] - 1.5) < 0.1, String(m.coef));
  assert.ok(Math.abs(m.coef[1] + 0.7) < 0.1, String(m.coef));
  assert.ok(Math.abs(m.intercept - 0.3) < 0.1);
  // standardised fit gives the same predictions
  const m2 = fitLogReg(X, y, n, d, { lambda: 0 });
  assert.ok(Math.abs(logit(m, [1, 1]) - logit(m2, [1, 1])) < 1e-6);
});

test("weights equal duplication", () => {
  const X = Float64Array.from([0, 1, 2, 3, 1.5]);
  const y = [0, 0, 1, 1, 0];
  const w = [1, 2, 1, 1, 1];
  const Xd = Float64Array.from([0, 1, 1, 2, 3, 1.5]);
  const yd = [0, 0, 0, 1, 1, 0];
  const a = fitLogReg(X, y, 5, 1, { lambda: 0.01, weights: w, scaler: null });
  const b = fitLogReg(Xd, yd, 6, 1, { lambda: 0.01, scaler: null });
  assert.ok(Math.abs(a.coef[0] - b.coef[0]) < 1e-8);
});

test("Platt recovers a sigmoid, isotonic is monotone", () => {
  const rng = makeRng(5);
  const s: number[] = [], y: number[] = [];
  for (let i = 0; i < 20000; i++) {
    const x = rng.next() * 6 - 3;
    s.push(x);
    y.push(rng.next() < 1 / (1 + Math.exp(-(2 * x - 1))) ? 1 : 0);
  }
  const c = fitPlatt(s, y);
  assert.ok(Math.abs(c.a - 2) < 0.15 && Math.abs(c.b + 1) < 0.15, JSON.stringify(c));
  const iso = fitIsotonic(s, y);
  for (let k = 1; k < iso.p.length; k++) assert.ok(iso.p[k] > iso.p[k - 1]);
  assert.ok(applyIsotonic(iso, -10) <= applyIsotonic(iso, 10));
  const p = s.map((x) => applyPlatt(c, x));
  const { ece, bins } = reliability(p, y);
  assert.ok(ece < 0.02, String(ece));
  assert.equal(bins.length, 15);
  assert.ok(Math.abs(bins.reduce((a, b) => a + b.weight, 0) - 1) < 1e-9);
});

test("ECE of a constant wrong predictor", () => {
  const p = [0.9, 0.9, 0.9, 0.9];
  const y = [0, 0, 1, 1];
  assert.ok(Math.abs(reliability(p, y).ece - 0.4) < 1e-12);
});

test("ROC AUC with ties and weights", () => {
  assert.equal(rocAuc([1, 2, 3, 4], [0, 0, 1, 1]), 1);
  assert.equal(rocAuc([1, 1, 1, 1], [0, 1, 0, 1]), 0.5);
  // pos scores 2,3 ; neg scores 1,2 -> pairs: (2>1)=1,(2=2)=.5,(3>1)=1,(3>2)=1 -> 3.5/4
  assert.equal(rocAuc([2, 3, 1, 2], [1, 1, 0, 0]), 0.875);
  // weight 2 on a negative = duplicating it
  assert.equal(rocAuc([2, 3, 1, 2], [1, 1, 0, 0], [1, 1, 2, 1]), rocAuc([2, 3, 1, 2, 1], [1, 1, 0, 0, 0]));
});

test("average precision", () => {
  // ranking: pos, neg, pos -> AP = (1/2)(1/1) + (1/2)(2/3)
  assert.ok(Math.abs(averagePrecision([3, 2, 1], [1, 0, 1]) - (0.5 + 1 / 3)) < 1e-12);
  assert.equal(averagePrecision([3, 2, 1], [1, 1, 0]), 1);
});

test("first positive rank with ties", () => {
  assert.equal(firstPositiveRank([5, 4, 3], [0, 1, 0]), 2);
  // best positive tied with 2 negatives, 1 item above: expected rank 1 + 1 + 2/2 = 3
  assert.equal(firstPositiveRank([9, 5, 5, 5], [0, 1, 0, 0]), 3);
});

test("bootstrap CI covers the mean", () => {
  const rng = makeRng(11);
  const x = Array.from({ length: 200 }, () => rng.next());
  const means: number[] = [];
  const c = new Float64Array(200);
  for (let b = 0; b < 500; b++) {
    resampleCounts(200, rng, c);
    let s = 0;
    for (let i = 0; i < 200; i++) s += c[i] * x[i];
    means.push(s / 200);
  }
  const [lo, hi] = percentileCI(means);
  const m = x.reduce((a, b) => a + b, 0) / 200;
  assert.ok(lo < m && m < hi && hi - lo < 0.2);
});

test("eceSorted agrees with reliability without ties", async () => {
  const { eceSorted, reliability } = await import("./calibrate.ts");
  const { sortAsc } = await import("./metrics.ts");
  const rng = makeRng(9);
  const p = Array.from({ length: 3000 }, () => rng.next());
  const y = p.map((x) => (rng.next() < x * 0.8 ? 1 : 0));
  const w = p.map(() => 1);
  const a = eceSorted(sortAsc(p), p, y, w);
  const b = reliability(p, y).ece;
  assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
});
