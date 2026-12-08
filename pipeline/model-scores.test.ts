import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel, scoreOpen, scorePair } from "./model-scores.ts";
import type { CorpusWork } from "./corpus.ts";

const w = (id: string, year: number, terms: string[], lits: CorpusWork["lits"] = ["a"]): CorpusWork =>
  ({ id, title: id, year, doi: null, terms, lits, hasMesh: true, hasAbstract: false, abstract: null });

const works: CorpusWork[] = [
  ...Array.from({ length: 6 }, (_, i) => w(`A${i}`, 1980, ["mesh:A", "mesh:B", "title:x"])),
  ...Array.from({ length: 6 }, (_, i) => w(`C${i}`, 1981, ["mesh:C", "mesh:B", "title:x"], ["c"])),
  ...Array.from({ length: 6 }, (_, i) => w(`D${i}`, 1981, ["mesh:D", "mesh:B"], ["b"])),
  w("R", 1986, ["mesh:A", "mesh:C"], ["reveal"]),
];

test("model scores: MeSH only, title terms not scored, years as of 31 Dec, open corpus without C", () => {
  const bundle = loadModel();
  const open = scoreOpen({ works }, "mesh:A", 1985, ["mesh:D", "title:x", "mesh:C"], bundle);
  assert.equal(open.get("title:x")!.reason, "title term, not scored");
  assert.equal(open.get("title:x")!.p, null);
  assert.equal(open.get("mesh:D")!.reason === "ok" || open.get("mesh:D")!.reason === "wide_interval", true);
  assert.ok(open.get("mesh:D")!.p! > 0 && open.get("mesh:D")!.lo! <= open.get("mesh:D")!.p! && open.get("mesh:D")!.p! <= open.get("mesh:D")!.hi!);
  // C exists only in the C literature: not eligible on the open corpus.
  assert.equal(open.get("mesh:C")!.reason, "not_eligible");
  // The pair uses every work; linked from the 1986 reveal on.
  assert.notEqual(scorePair({ works }, "mesh:A", "mesh:C", 1985, bundle).reason, "already_linked");
  assert.equal(scorePair({ works }, "mesh:A", "mesh:C", 1986, bundle).reason, "already_linked");
});
