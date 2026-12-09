import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { buildScoreboard, resolvePath, randomRecallAt10 } from "./scoreboard.ts";
import { loadSwanson } from "./swanson.ts";

const FILE = "eval/results/scoreboard.json";
const read = (p: string) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined);

test("random recall@10 baseline", () => {
  assert.equal(randomRecallAt10(32), 10 / 32);
  assert.equal(randomRecallAt10(4), 1);
  assert.equal(randomRecallAt10(32, 2, 3), (2 / 3) * (10 / 32));
});

test("resolvePath", () => {
  assert.equal(resolvePath({ a: { b: [1, { c: 2 }] } }, "a.b.1.c"), 2);
  assert.equal(resolvePath({ a: 1 }, "a.x.y"), undefined);
});

test("committed scoreboard: every claim path resolves to its number and CI", { skip: !existsSync(FILE) }, () => {
  const sb = read(FILE);
  assert.ok(statSync(FILE).size < 300 * 1024, "scoreboard under 300 KB");
  assert.ok(sb.claims.length > 0);
  for (const c of sb.claims) {
    const v = resolvePath(sb, c.path);
    assert.equal(typeof v, "number", `${c.id}: ${c.path} does not resolve to a number`);
    assert.ok(Number.isFinite(v as number), c.id);
    assert.equal(v, c.value, `${c.id}: value differs from the path`);
    if (c.ci95_path) {
      const ci = resolvePath(sb, c.ci95_path) as number[];
      assert.ok(Array.isArray(ci) && ci.length === 2, `${c.id}: ${c.ci95_path} is not an interval`);
      assert.deepEqual(ci, c.ci95);
    } else assert.equal(c.ci95, null);
    assert.ok(!/[–—]/.test(c.text), `${c.id}: dash in claim text`);
  }
});

test("scoreboard is a pure function of the committed result files", { skip: !existsSync(FILE) || !existsSync("eval/results/benchmark-T2015.json") }, () => {
  const rebuilt = buildScoreboard({
    main: read("eval/results/benchmark-T2015.json"),
    transfer: read("eval/results/transfer-vascular.json"),
    robustness: read("eval/results/robustness-T2010.json"),
    era: read("eval/results/era-1985.json"),
    swanson: loadSwanson(),
  });
  assert.deepEqual(JSON.parse(JSON.stringify(rebuilt)), read(FILE));
});
