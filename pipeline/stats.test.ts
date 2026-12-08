import { test } from "node:test";
import assert from "node:assert/strict";
import { countUpTo, idf, wilson, Z } from "./stats.ts";

const close = (a: number, b: number, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("wilson matches reference values (95%)", () => {
  // Reference: Wilson 1927 / Newcombe 1998 table, 81/263 -> [0.2553, 0.3662]
  const [lo, hi] = wilson(81, 263);
  close(lo, 0.2553, 1e-3);
  close(hi, 0.3662, 1e-3);
});

test("wilson handles the edges", () => {
  const [lo0, hi0] = wilson(0, 10);
  assert.equal(lo0, 0);
  close(hi0, 0.2775, 1e-3); // 3.84 / 13.84
  const [lo1, hi1] = wilson(10, 10);
  close(lo1, 0.7225, 1e-3);
  assert.equal(hi1, 1);
  assert.deepEqual(wilson(0, 0), [0, 1]);
});

test("wilson is narrower at 90% than at 95% and contains p", () => {
  const [a, b] = wilson(5, 40, Z[0.9]);
  const [c, d] = wilson(5, 40, Z[0.95]);
  assert.ok(a > c && b < d);
  assert.ok(a < 5 / 40 && 5 / 40 < b);
});

test("wilson rejects invalid counts", () => {
  assert.throws(() => wilson(3, 2), RangeError);
  assert.throws(() => wilson(-1, 2), RangeError);
  assert.throws(() => wilson(1.5, 2), RangeError);
});

test("idf and countUpTo", () => {
  close(idf(99, 9), Math.log(10));
  assert.equal(idf(10, 10), 0);
  assert.equal(countUpTo([1980, 1984, 1984, 1990], 1984), 3);
  assert.equal(countUpTo([], 1984), 0);
});
