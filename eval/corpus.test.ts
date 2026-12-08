import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCorpus, sliceAt } from "./corpus.ts";
import { naturalSet, swapSet, splitByPair } from "./sets.ts";
import { makeRng } from "../core/rng.ts";
import { edgeWeight } from "../core/features.ts";

// A, B, C, D, E: A-B co-mentioned before 2010; A-C only after (twice) -> positive at T=2010
const works = [
  ...Array.from({ length: 5 }, () => ({ year: 2005, terms: ["A", "B", "D"] })),
  ...Array.from({ length: 5 }, () => ({ year: 2006, terms: ["C", "B", "E"] })),
  { year: 2011, terms: ["A", "C"] },
  { year: 2012, terms: ["A", "C"] },
  { year: 2012, terms: ["D", "E"] },
  { year: 2016, terms: ["D", "C"] },
  { year: 2016, terms: ["D", "C"] },
];
const c = buildCorpus(works, new Map());
const id = (t: string) => c.termIds.indexOf(t);

test("pair index keeps sorted years", () => {
  const key = Math.min(id("A"), id("C")) * c.V + Math.max(id("A"), id("C"));
  const p = Array.from(c.pairKey).indexOf(key);
  assert.deepEqual(Array.from(c.pairYears.slice(c.pairOff[p], c.pairOff[p + 1])), [2011, 2012]);
});

test("slice at 2010: graph, eligibility, labels", () => {
  const sl = sliceAt(c, 2010, 5, 2);
  assert.equal(sl.nWorks, 10);
  assert.equal(sl.eligibleList.length, 5);
  assert.equal(edgeWeight(sl.g, id("A"), id("B")), 5);
  assert.equal(edgeWeight(sl.g, id("A"), id("C")), 0);
  const pos = sl.positives.map(([u, v]) => [c.termIds[u], c.termIds[v]].sort().join(""));
  assert.deepEqual(pos, ["AC"]); // D-E has only 1 co-mention in window, D-C is outside the window
  assert.equal(sl.windowOne, 1);
  // 10 eligible pairs - 6 linked (AB AD BD BC BE CE) - 1 positive
  assert.equal(sl.uNeg, 3);
});

test("sets: natural weights, swap and split", () => {
  const sl = sliceAt(c, 2010, 5, 2);
  const { set, weight } = naturalSet(sl, makeRng(1), 100);
  assert.equal(set.y.length, 1 + 3);
  assert.equal(weight, 1);
  const sw = swapSet(sl, makeRng(2));
  assert.ok(sw.y.length >= 1);
  const [tr, va] = splitByPair(set, makeRng(3));
  assert.equal(tr.length + va.length, set.y.length);
});
