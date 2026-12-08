import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildLiveSnapshot, livePlan, resolveTopic, topicPattern, topicQuery } from "./live-snapshot.ts";
import { OpenAlexClient } from "../pipeline/openalex.ts";
import { getCase, RETRIEVAL } from "../pipeline/cases.ts";
import { fetchBackground } from "../pipeline/corpus.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test("livePlan: page paging (no cursor), sample cap, keywords refused for a past cutoff", () => {
  const p = livePlan({ topicA: "raynaud", topicC: "fish oil", year: 1985, currentYear: 2026 });
  assert.equal(p.filters.c, 'indexed_in:pubmed,title_and_abstract.search:"fish oil",publication_year:<1986');
  assert.equal(p.requests.filter((r) => r.role === "a" && r.kind === "page").length, 5);
  assert.ok(p.requests.every((r) => !("cursor" in r.params) && !r.url.includes("api_key")));
  assert.ok(p.maxCostUsd < 0.02);
  assert.throws(() => livePlan({ topicA: "data center", topicC: "waste heat", year: 2010, currentYear: 2026, termSource: "keywords" }), /refused for a past cutoff/);
  assert.equal(livePlan({ topicA: "data center", topicC: "waste heat", year: 2026, currentYear: 2026, termSource: "keywords" }).filters.a,
    'title_and_abstract.search:"data center",publication_year:<2027');
  assert.equal(topicQuery("raynaud"), "raynaud");
  assert.ok(topicPattern("fish oil").test("Fish-oil supplementation") && topicPattern("raynaud").test("Raynaud's phenomenon"));
});

test("resolveTopic picks the most frequent major-topic MeSH descriptor", () => {
  const m = (ui: string, name: string, major: boolean) => ({ descriptor_ui: ui, descriptor_name: name, qualifier_ui: null, qualifier_name: null, is_major_topic: major });
  const works = [
    { id: "W1", title: "", publication_year: 1980, doi: null, mesh: [m("D1", "Raynaud Disease", true), m("D006801", "Humans", true), m("D2", "Skin", false)] },
    { id: "W2", title: "", publication_year: 1980, doi: null, mesh: [m("D1", "Raynaud Disease", true), m("D2", "Skin", false), m("D2", "Skin", false)] },
    { id: "W3", title: "", publication_year: 1980, doi: null, mesh: [m("D2", "Skin", true)] },
  ];
  const r = resolveTopic(works, "mesh")!;
  assert.equal(r.id, "mesh:D1");
  assert.equal(r.major, 2);
  assert.equal(resolveTopic([], "mesh"), null);
});

// Reproduction on the cached raw responses (data/raw is gitignored: skipped without the cache).
const cached = existsSync(`${ROOT}data/raw`) && existsSync(`${ROOT}data/snapshots/raynaud-fish-oil/replay.json`);
test("live snapshot reproduces the committed fish oil / Raynaud closed top 10 from the same literatures", { skip: !cached && "no data/raw cache" }, async (t) => {
  const c = getCase("raynaud-fish-oil");
  const client = new OpenAlexClient({ cacheDir: `${ROOT}data/raw` }); // no key: cache only
  const base = RETRIEVAL.baseFilter;
  const A = await client.fetchAll(`${base},title_and_abstract.search:${c.a.search},publication_year:<${c.cutoff_year + 1}`);
  const C = await client.fetchAll(`${base},title_and_abstract.search:${c.c.search},publication_year:<${c.cutoff_year + 1}`);
  const reveal = await client.fetchAll(`${base},title_and_abstract.search:(${c.a.search}) AND (${c.c.search}),publication_year:${c.cutoff_year + 1}-${c.reveal_year}`);
  const replay = JSON.parse(readFileSync(`${ROOT}data/snapshots/raynaud-fish-oil/replay.json`, "utf8"))["replay-v2"];
  const B = [];
  for (const e of replay.expanded_b) {
    if (e.skipped) continue;
    B.push(...await client.fetchAll(`${base},title_and_abstract.search:${e.query},publication_year:<${c.cutoff_year + 1}`, { select: RETRIEVAL.bSelect }));
  }
  const bg = await fetchBackground(client, c.cutoff_year);
  const categories = JSON.parse(readFileSync(`${ROOT}data/mesh-categories.json`, "utf8"));
  const committed = JSON.parse(readFileSync(`${ROOT}data/snapshots/raynaud-fish-oil/rankings.json`, "utf8")).by_year[String(c.cutoff_year)].closed.slice(0, 10);

  const full = buildLiveSnapshot({
    year: c.cutoff_year, termSource: "mesh", categories, background: bg,
    a: { topic: "raynaud", works: A, total: A.length, termId: c.a.id, seed: c.a },
    c: { topic: "fish oil", works: C, total: C.length, termId: c.c.id, seed: c.c },
    extra: [{ works: reveal, lit: "reveal", maxYear: c.reveal_year }, { works: B, lit: "b", maxYear: c.cutoff_year }],
  });
  assert.deepEqual(full.closed.slice(0, 10).map((r) => [r.b, r.score]), committed.map((r: any) => [r.b, r.score]));

  // Live conditions: A and C literatures only (no B literatures), same background.
  const live = buildLiveSnapshot({
    year: c.cutoff_year, termSource: "mesh", categories, background: bg,
    a: { topic: "raynaud", works: A, total: A.length, termId: c.a.id, seed: c.a },
    c: { topic: "fish oil", works: C, total: C.length, termId: c.c.id, seed: c.c },
  });
  const liveTop = live.closed.slice(0, 10).map((r) => r.name);
  const committedTop = committed.map((r: any) => r.name);
  t.diagnostic(`A and C only, top 10: ${liveTop.join("; ")}`);
  t.diagnostic(`committed (with B literatures): ${committedTop.join("; ")}`);
  // Same terms in the same order is not required here: B literatures add co-mentions.
  assert.ok(liveTop.filter((n: string) => committedTop.includes(n)).length >= 7);
});
