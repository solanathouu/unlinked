import { test } from "node:test";
import assert from "node:assert/strict";
import { meaningItems, parseMeaning, renderMeaning } from "./meaning.ts";
import type { BriefPack } from "./brief.ts";

const pack: BriefPack = {
  case_id: "x", title: "t", year: 1985, a: { id: "a", name: "Fish Oils" } as any, c: { id: "c", name: "Raynaud Disease" } as any, df_a: 10, df_c: 20, n_ac: 0,
  paths: [{
    id: "P1", b: { id: "b", name: "Epoprostenol" } as any, n_ab: 3, n_bc: 7, first_year_ab: 1981, first_year_bc: 1981,
    share_ab_pct: 1, share_bc_pct: 1, wilson_ab_pct: [0, 2], wilson_bc_pct: [0, 2],
    works_ab: [{ id: "W1", year: 1983, title: "Fish oil administration lowers prostacyclin production", sentence: null }],
    works_bc: [{ id: "W2", year: 1982, title: "Prostacyclin infusion in Raynaud's phenomenon", sentence: "Prostacyclin improved symptoms." }],
  }],
};

test("meaningItems: a sentence's sources are its cited works, else its paths' evidence works", () => {
  const items = meaningItems([{ pack, sentences: [
    { text: "s0", path_ids: ["P1"], work_ids: ["W1"], status: "verified", reasons: [] },
    { text: "s1", path_ids: ["P1"], work_ids: [], status: "verified", reasons: [] },
  ] }]);
  assert.deepEqual(items.map((i) => i.sources.map((w) => w.id)), [["W1"], ["W1", "W2"]]);
  assert.match(items[0].facts[0], /3 works \(first in 1981\).*7 works/);
  assert.match(renderMeaning("q", items), /Sentence 1: s1[\s\S]*\[W2\] 1982/);
});

test("parseMeaning keeps valid verdicts, drops unknown ones and works outside the sentence's sources", () => {
  const items = meaningItems([{ pack, sentences: [
    { text: "s0", path_ids: ["P1"], work_ids: ["W1"], status: "verified", reasons: [] },
    { text: "s1", path_ids: ["P1"], work_ids: [], status: "verified", reasons: [] },
    { text: "s2", path_ids: ["P1"], work_ids: [], status: "verified", reasons: [] },
  ] }]);
  const v = parseMeaning(JSON.stringify({ verdicts: [
    { index: 0, verdict: "contradicted", reason: "lowers it", work_ids: ["W1", "W9"] },
    { index: 1, verdict: "maybe", reason: "", work_ids: [] },
    { index: 0, verdict: "supported", reason: "dup", work_ids: [] },
  ] }), items);
  assert.deepEqual(v[0], { verdict: "contradicted", reason: "lowers it", workIds: ["W1"] });
  assert.equal(v[1], null);
  assert.equal(v[2], null);
  assert.deepEqual(parseMeaning("not json", items), [null, null, null]);
});
