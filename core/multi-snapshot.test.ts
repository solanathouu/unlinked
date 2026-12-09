import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildLiveSnapshot } from "./live-snapshot.ts";
import { buildMultiSnapshot, multiPlan } from "./multi-snapshot.ts";
import { OpenAlexClient } from "../pipeline/openalex.ts";
import { getCase, RETRIEVAL } from "../pipeline/cases.ts";
import { fetchBackground } from "../pipeline/corpus.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test("multiPlan: one count and sampled pages per literature, keywords refused for a past cutoff, 2 to 4 literatures", () => {
  const p = multiPlan({ topics: ["data center", "waste heat", "district heating"], year: 2026, currentYear: 2026 });
  assert.equal(p.filters.lits[2], 'title_and_abstract.search:"district heating",publication_year:<2027');
  for (const i of [0, 1, 2]) {
    assert.equal(p.requests.filter((r) => r.role === i && r.kind === "count").length, 1);
    assert.equal(p.requests.filter((r) => r.role === i && r.kind === "page").length, 5);
  }
  assert.ok(p.requests.every((r) => !r.url.includes("api_key")));
  assert.throws(() => multiPlan({ topics: ["a", "b"], year: 2010, currentYear: 2026 }), /refused for a past cutoff/);
  assert.throws(() => multiPlan({ topics: ["a"], year: 2026, currentYear: 2026 }), /between 2 and 4/);
  assert.throws(() => multiPlan({ topics: ["a", "b", "c", "d", "e"], year: 2026, currentYear: 2026 }), /between 2 and 4/);
});

const cached = existsSync(`${ROOT}data/raw`) && existsSync(`${ROOT}data/mesh-categories.json`);
test("with two literatures, buildMultiSnapshot ranks exactly like buildLiveSnapshot (fish oil / Raynaud, cached)", { skip: !cached && "no data/raw cache" }, async (t) => {
  const c = getCase("raynaud-fish-oil");
  const client = new OpenAlexClient({ cacheDir: `${ROOT}data/raw` });
  const base = RETRIEVAL.baseFilter;
  const A = await client.fetchAll(`${base},title_and_abstract.search:${c.a.search},publication_year:<${c.cutoff_year + 1}`);
  const C = await client.fetchAll(`${base},title_and_abstract.search:${c.c.search},publication_year:<${c.cutoff_year + 1}`);
  const bg = await fetchBackground(client, c.cutoff_year);
  const categories = JSON.parse(readFileSync(`${ROOT}data/mesh-categories.json`, "utf8"));
  const a = { topic: "raynaud", works: A, total: A.length, termId: c.a.id, seed: c.a };
  const cc = { topic: "fish oil", works: C, total: C.length, termId: c.c.id, seed: c.c };
  const live = buildLiveSnapshot({ year: c.cutoff_year, termSource: "mesh", categories, background: bg, a, c: cc });
  const multi = buildMultiSnapshot({ year: c.cutoff_year, termSource: "mesh", categories, background: bg, sides: [a, cc] });
  assert.equal(multi.pairs.length, 1);
  assert.deepEqual(multi.pairs[0].closed.map((r) => [r.b, r.score, r.n_ab, r.n_bc]), live.closed.map((r) => [r.b, r.score, r.n_ab, r.n_bc]));
  assert.equal(multi.nodes.length, live.nodes.length);
  assert.equal(multi.rels.length, live.rels.length);
  t.diagnostic(`top 3: ${multi.pairs[0].closed.slice(0, 3).map((r) => r.name).join("; ")}`);
});

test("a literature whose top concept is taken gets its next one; with nothing free it is refused", () => {
  const kw = (id: string, name: string) => ({ id: `https://openalex.org/keywords/${id}`, display_name: name, score: 0.5 });
  const w = (id: string, ...k: ReturnType<typeof kw>[]) => ({ id, title: "t", publication_year: 2020, doi: null, keywords: k });
  const heat = kw("heat", "Heat"), pump = kw("pump", "Pump");
  const snap = buildMultiSnapshot({
    year: 2026, termSource: "keywords", categories: {}, background: [],
    sides: [{ topic: "heat a", works: [w("W1", heat), w("W2", heat)], total: 2 }, { topic: "heat b", works: [w("W3", heat, pump), w("W4", heat)], total: 2 }],
  });
  assert.deepEqual(snap.concepts.map((c) => c.name), ["Heat", "Pump"]);
  assert.match(snap.concepts[1].rule, /skipped Heat \(taken by literature 1\)/);
  assert.throws(() => buildMultiSnapshot({
    year: 2026, termSource: "keywords", categories: {}, background: [],
    sides: [{ topic: "heat a", works: [w("W1", heat)], total: 1 }, { topic: "heat b", works: [w("W2", heat)], total: 1 }],
  }), /already taken/);
});

test("a term carrying the topic's words is preferred to the literature's most frequent term", () => {
  const kw = (id: string, name: string) => ({ id: `https://openalex.org/keywords/${id}`, display_name: name, score: 0.5 });
  const w = (id: string, ...k: ReturnType<typeof kw>[]) => ({ id, title: "t", publication_year: 2020, doi: null, keywords: k });
  const breast = kw("breast", "Breast Neoplasms"), estro = kw("estro", "Estrogens"), alz = kw("alz", "Alzheimer Disease");
  const snap = buildMultiSnapshot({
    year: 2026, termSource: "keywords", categories: {}, background: [],
    sides: [{ topic: "estrogen", works: [w("W1", breast), w("W2", breast), w("W3", breast, estro)], total: 3 }, { topic: "Alzheimer's disease", works: [w("W4", alz)], total: 1 }],
  });
  assert.deepEqual(snap.concepts.map((c) => c.name), ["Estrogens", "Alzheimer Disease"]);
});

test("a rare term carrying the topic's word does not beat a frequent one (cancer -> Neoplasms, not Early Detection of Cancer)", () => {
  // Counts as in the 2026 OpenAlex sample of "cancer" (audit 2026-12-09): Neoplasms 109 works, Early Detection of Cancer 11.
  const kw = (id: string, name: string) => ({ id: `https://openalex.org/keywords/${id}`, display_name: name, score: 0.5 });
  const neo = kw("neo", "Neoplasms"), early = kw("early", "Early Detection of Cancer"), fish = kw("fish", "Fish Oils");
  const works = [...Array(109)].map((_, i) => ({ id: `W${i}`, title: "t", publication_year: 2020, doi: null, keywords: i < 11 ? [neo, early] : [neo] }));
  const snap = buildMultiSnapshot({
    year: 2026, termSource: "keywords", categories: {}, background: [],
    sides: [{ topic: "fish oil", works: [{ id: "F1", title: "t", publication_year: 2020, doi: null, keywords: [fish] }], total: 1 }, { topic: "cancer", works, total: 109 }],
  });
  assert.deepEqual(snap.concepts.map((c) => c.name), ["Fish Oils", "Neoplasms"]);
});
