import { test } from "node:test";
import assert from "node:assert/strict";
import type { Corpus, CorpusWork, Lit } from "./corpus.ts";
import { buildGraphData, storeInputFromCorpus, writeStore } from "./graph.ts";
import { closedDiscovery, compareRankings, openDiscovery, runQuery } from "./discovery.ts";
import { meshNameToQuery, workTermIds } from "./terms.ts";

// Deterministic synthetic corpus: A = "mesh:A", C = "mesh:C", bridges B1..B4, noise terms.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function syntheticCorpus(): Corpus {
  const r = rng(7);
  const works: CorpusWork[] = [];
  const pick = (n: number, pool: string[]) => [...new Set(Array.from({ length: n }, () => pool[Math.floor(r() * pool.length)]))];
  const noise = Array.from({ length: 40 }, (_, i) => `mesh:N${String(i).padStart(2, "0")}`);
  const bridges = ["mesh:B1", "mesh:B2", "mesh:B3", "mesh:B4"];
  const add = (terms: string[], lit: Lit, year: number) => {
    const id = `W${works.length + 1}`;
    works.push({ id, title: id, year, doi: null, terms: [...new Set(terms)].sort(), lits: [lit], hasMesh: true, hasAbstract: false, abstract: null });
  };
  for (let i = 0; i < 120; i++) add(["mesh:A", ...pick(2, bridges.slice(0, 3)), ...pick(3, noise)], "a", 1975 + Math.floor(r() * 11));
  for (let i = 0; i < 80; i++) add(["mesh:C", ...pick(2, bridges.slice(1)), ...pick(3, noise)], "c", 1975 + Math.floor(r() * 11));
  for (let i = 0; i < 150; i++) add([...pick(1, bridges), ...pick(4, noise)], "b", 1975 + Math.floor(r() * 11));
  add(["mesh:A", "mesh:C"], "reveal", 1989);
  const names = new Map<string, string>();
  for (const w of works) for (const t of w.terms) names.set(t, t.replace("mesh:", "Term "));
  const df = new Map<string, number>();
  for (let i = 0; i < 40; i++) df.set(noise[i], i % 7); // varied idf; no hubs
  df.set("mesh:N00", 200); // a hub (> 2% of 1000)
  return { caseId: "synthetic", works, names, kinds: new Map(), background: { n: 1000, df, years: "test" }, expanded: [], filters: {}, bStepCostUsd: 0 };
}

test("named Cypher queries give the same rankings as the TypeScript implementation", () => {
  const corpus = syntheticCorpus();
  // Semantic categories: bridges and half of the noise terms are mechanism-like (G09).
  const trees: Record<string, string[]> = { A: ["C14"], C: ["D10"] };
  for (const b of ["B1", "B2", "B3", "B4"]) trees[b] = ["G09"];
  for (let i = 0; i < 40; i++) trees[`N${String(i).padStart(2, "0")}`] = i % 2 ? ["C14"] : ["G09"];
  const g = buildGraphData(corpus, ["mesh:A", "mesh:C"], trees);
  assert.ok(g.terms.get("mesh:N00")!.hub);
  const { db, conn } = writeStore(":memory:", storeInputFromCorpus(corpus, g));
  for (const year of [1980, 1985]) {
    const closed = closedDiscovery(g, "mesh:A", "mesh:C", year);
    const closedCy = runQuery(conn, "closed-discovery", { a: "mesh:A", c: "mesh:C", year });
    assert.ok(closed.length > 0);
    const cc = compareRankings(closed.slice(0, 30).map((x) => ({ id: x.b, score: x.score })), closedCy.map((x: any) => ({ id: x.b, score: x.score })));
    assert.ok(cc.equal, cc.mismatches.join("\n"));
    assert.ok(!closed.some((x) => x.b === "mesh:N00"), "hub excluded");

    const open = openDiscovery(g, "mesh:A", year);
    const openCy = runQuery(conn, "open-discovery", { a: "mesh:A", year });
    assert.ok(open.length > 0);
    const oc = compareRankings(open.slice(0, 50).map((x) => ({ id: x.c, score: x.score })), openCy.map((x: any) => ({ id: x.c, score: x.score })));
    assert.ok(oc.equal, oc.mismatches.join("\n"));
    // Path detail of every returned candidate matches.
    for (let i = 0; i < openCy.length; i++) {
      assert.deepEqual(open[i].paths.map((p) => p.b), openCy[i].paths.map((p: any) => p.b));
    }
    // C literature never feeds the open ranking: C is not linked to A before 1989 and has
    // only C-literature works, so it is not a candidate.
    assert.ok(!open.some((x) => x.c === "mesh:C"));
  }
  // The reveal: A and C co-occur from 1989 on.
  const ev = runQuery(conn, "edge-evidence", { from: "mesh:A", to: "mesh:C", year: 1990 });
  assert.deepEqual(ev.map((r: any) => r.year), [1989]);
  assert.equal(runQuery(conn, "edge-evidence", { from: "mesh:A", to: "mesh:C", year: 1988 }).length, 0);
  const hits = runQuery(conn, "term-search", { q: "B1" });
  assert.ok(hits.some((h: any) => h.id === "mesh:B1"));
  conn.close();
  db.close();
});

test("workTermIds drops check tags, dedupes descriptors and folds seeds by title", () => {
  const seeds = [{ id: "mesh:D011928", name: "Raynaud Disease", alsoUis: [], titlePattern: /raynaud/i }];
  const mesh = (ui: string, name: string) => ({ descriptor_ui: ui, descriptor_name: name, qualifier_ui: null, qualifier_name: null, is_major_topic: false });
  const ids = workTermIds(
    { title: "Cold-induced Raynaud's phenomenon", mesh: [mesh("D006801", "Humans"), mesh("D001809", "Blood Viscosity"), mesh("D001809", "Blood Viscosity"), mesh("D008297", "Male")] },
    seeds,
  );
  assert.deepEqual(ids, ["mesh:D001809", "mesh:D011928"]);
});

test("meshNameToQuery inverts comma names", () => {
  assert.equal(meshNameToQuery("Fatty Acids, Unsaturated"), '"unsaturated fatty acids"');
  assert.equal(meshNameToQuery("Blood Viscosity"), '"blood viscosity"');
});

test("edge-evidence returns the evidence sentence and its term offsets", () => {
  const { db, conn } = writeStore(":memory:", {
    terms: [
      { id: "mesh:A", name: "A", kind: "mesh", df: 1, first_year: 1984, years: [1984], open_years: [1984], bg_df: 0, idf: 1, hub: false, mech: true, generic: false },
      { id: "mesh:B", name: "B", kind: "mesh", df: 1, first_year: 1984, years: [1984], open_years: [1984], bg_df: 0, idf: 1, hub: false, mech: true, generic: false },
    ],
    works: [{ id: "W1", title: "t", year: 1984, doi: null, lits: ["a"], sentence: "A raises B.", sentence_terms: ["0:1:mesh:A", "9:10:mesh:B"] }],
    mentions: [{ from: "W1", to: "mesh:A" }, { from: "W1", to: "mesh:B" }],
    edges: [],
  });
  const rows = runQuery(conn, "edge-evidence", { from: "mesh:A", to: "mesh:B", year: 1985 });
  assert.equal(rows[0].sentence, "A raises B.");
  assert.deepEqual(rows[0].sentence_terms, ["0:1:mesh:A", "9:10:mesh:B"]);
  conn.close();
  db.close();
});
