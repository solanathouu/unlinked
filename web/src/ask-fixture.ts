// DEVELOPMENT FIXTURE, NOT REAL DATA. A synthetic Trace that follows the event contract, used only with
// ?fixture=1 while the orchestrator and the recorded traces are being built. The page labels it on screen
// ("Development fixture, not real data"). Every number in it is made up by this file.
import type { AgentEvent, LeadPath, Trace, WorkDot } from "./agent/events.ts";

function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LITS = [
  { index: 0, topic: "data center waste heat", label: "Data centers", why: "Where the heat comes from: server rooms and their cooling loops." },
  { index: 1, topic: "district heating network", label: "District heating", why: "Networks that already move low-grade heat to buildings." },
  { index: 2, topic: "greenhouse heating horticulture", label: "Greenhouses", why: "Large, steady demand for warmth at modest temperatures." },
];
const SIZES = [720, 680, 600];

export function fixtureTrace(): Trace {
  const r = rng(42);
  const T: number[] = [], E: AgentEvent[] = [];
  const at = (ms: number, e: AgentEvent) => { T.push(ms); E.push(e); };
  const q = "How can waste heat from data centers be reused?";

  // works per literature, with some fetched by two literatures (shared ids)
  const works: WorkDot[][] = SIZES.map((n, l) => Array.from({ length: n }, (_, i) => ({ id: `fixture-${l}-${i}`, year: 1995 + Math.floor(r() * 31), title: `Fixture work ${l}-${i}` })));
  for (let i = 0; i < 60; i++) works[1][i * 7] = works[0][i * 11];
  for (let i = 0; i < 30; i++) works[2][i * 9] = works[1][i * 13 + 1];
  const evidence = (l: number, k: number, seed: number) => Array.from({ length: k }, (_, i) => works[l][(seed * 31 + i * 47) % works[l].length].id);

  at(0, { type: "run:start", question: q, mode: "replay", model: null, at: "2026-12-09T00:00:00Z" });
  at(100, { type: "agent:start", agent: "planner" });
  at(400, { type: "agent:status", agent: "planner", text: "Reading the question (fixture)" });
  at(1300, { type: "plan", literatures: LITS, year: 2026, termSource: "keywords", rationale: "Fixture rationale: heat leaves servers at 30 to 60 C, which matches what district networks and greenhouses can take. Each literature is searched apart so their overlap is found, not assumed." });
  at(1500, { type: "agent:done", agent: "planner", text: "3 literatures, 3 OpenAlex searches" });
  at(1600, { type: "agent:start", agent: "researcher" });
  let t = 1700, calls = 0, fetched = 0;
  for (let page = 0; page < 4; page++) {
    for (let l = 0; l < 3; l++) {
      const per = Math.ceil(SIZES[l] / 4);
      const chunk = works[l].slice(page * per, (page + 1) * per);
      calls++; fetched += chunk.length;
      at(t, { type: "fetch:page", lit: l, page: page + 1, works: chunk, total: [18412, 9730, 6215][l], calls, costUsd: 0 });
      at(t + 20, { type: "agent:status", agent: "researcher", text: `${LITS[l].label}: page ${page + 1}, ${chunk.length} works` });
      t += 280;
    }
  }
  at(t + 100, { type: "store:ready", counts: { works: 1910, terms: 3264, mentions: 15876, co_occurs: 40211 }, concepts: [{ lit: 0, id: "fx:dc", name: "Data center" }, { lit: 1, id: "fx:dh", name: "District heating" }, { lit: 2, id: "fx:gh", name: "Greenhouse" }] });
  at(t + 200, { type: "agent:done", agent: "researcher", text: `${fetched} works fetched, Relate store built` });
  t += 300;
  at(t, { type: "agent:start", agent: "analyst" });

  const P = (pathId: string, from: number, to: number, a: [string, string], c: [string, string], b: [string, string], n_ab: number, n_bc: number, seed: number): LeadPath => ({
    pathId, from, to, a: { id: a[0], name: a[1] }, c: { id: c[0], name: c[1] }, bridge: { id: b[0], name: b[1] }, n_ab, n_bc,
    works: [...evidence(from, Math.min(n_ab, 8), seed), ...evidence(to, Math.min(n_bc, 8), seed + 3)],
  });
  const paths = [
    P("P1", 0, 1, ["fx:dc", "Data center"], ["fx:dh", "District heating"], ["fx:hp", "Heat pumps"], 14, 31, 1),
    P("P2", 0, 2, ["fx:dc", "Data center"], ["fx:gh", "Greenhouse"], ["fx:lt", "Low-temperature heat"], 9, 6, 2),
    P("P3", 1, 2, ["fx:dh", "District heating"], ["fx:gh", "Greenhouse"], ["fx:ts", "Thermal storage"], 22, 5, 3),
    P("P4", 0, 2, ["fx:dc", "Data center"], ["fx:gh", "Greenhouse"], ["fx:fd", "Food drying"], 2, 3, 4),
  ];
  const Q = [
    { name: "term-search", params: { q: "data center" }, cypher: "CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score RETURN node.id AS id, node.name AS name, score ORDER BY score DESC LIMIT 20", rows: 20, ms: 6 },
    { name: "term-search", params: { q: "district heating" }, cypher: "CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score RETURN node.id AS id, node.name AS name, score ORDER BY score DESC LIMIT 20", rows: 20, ms: 5 },
    { name: "term-search", params: { q: "greenhouse" }, cypher: "CALL db.index.fulltext.queryNodes('term_name', $q) YIELD node, score RETURN node.id AS id, node.name AS name, score ORDER BY score DESC LIMIT 20", rows: 18, ms: 5 },
    { name: "closed-discovery", params: { a: "fx:dc", c: "fx:dh", year: 2026 }, cypher: "MATCH (a:Term {id: $a}), (c:Term {id: $c}) MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c) WHERE r1.first_year <= $year AND r2.first_year <= $year RETURN b.id AS b, b.name AS name, n_ab, n_bc ORDER BY score DESC LIMIT 30", rows: 30, ms: 41, paths: [0] },
    { name: "closed-discovery", params: { a: "fx:dc", c: "fx:gh", year: 2026 }, cypher: "MATCH (a:Term {id: $a}), (c:Term {id: $c}) MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c) WHERE r1.first_year <= $year AND r2.first_year <= $year RETURN b.id AS b, b.name AS name, n_ab, n_bc ORDER BY score DESC LIMIT 30", rows: 24, ms: 37, paths: [1, 3] },
    { name: "closed-discovery", params: { a: "fx:dh", c: "fx:gh", year: 2026 }, cypher: "MATCH (a:Term {id: $a}), (c:Term {id: $c}) MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c) WHERE r1.first_year <= $year AND r2.first_year <= $year RETURN b.id AS b, b.name AS name, n_ab, n_bc ORDER BY score DESC LIMIT 30", rows: 27, ms: 39, paths: [2] },
  ];
  Q.forEach((qq, i) => {
    t += 350;
    at(t, { type: "query:start", id: `q${i + 1}`, agent: "analyst", name: qq.name, params: qq.params, cypher: qq.cypher });
    at(t + 20, { type: "agent:status", agent: "analyst", text: `${qq.name} ${JSON.stringify(qq.params)}` });
    t += 300;
    at(t, { type: "query:rows", id: `q${i + 1}`, rows: Array.from({ length: qq.rows }, (_, k) => ({ rank: k + 1 })), ms: qq.ms });
    for (const p of qq.paths ?? []) { t += 200; at(t, { type: "path:highlight", path: paths[p] }); }
  });
  t += 300;
  at(t, { type: "agent:done", agent: "analyst", text: "6 named queries, 4 paths between literatures" });

  const S = [
    { text: "Heat pumps lift data center heat to district heating temperatures (P1).", pathIds: ["P1"], status: "verified" as const, reasons: [] },
    { text: "Low-temperature heat from server rooms can warm greenhouses directly (P2).", pathIds: ["P2"], status: "verified" as const, reasons: [] },
    { text: "Thermal storage lets a district network buffer heat for greenhouses at night (P3).", pathIds: ["P3"], status: "verified" as const, reasons: [] },
    { text: "Food drying is an established outlet for data center heat, with 12 supporting works (P4).", pathIds: ["P4"], status: "struck" as const, reasons: ["The graph has 2 works for Data center and Food drying, not 12.", "Each edge of P4 rests on fewer than 5 works."] },
  ];
  t += 100;
  at(t, { type: "agent:start", agent: "critic" });
  S.forEach((s, i) => {
    t += 400;
    at(t, s.status === "verified" ? { type: "claim:verified", index: i, text: s.text, pathIds: s.pathIds } : { type: "claim:struck", index: i, text: s.text, pathIds: s.pathIds, reasons: s.reasons });
    at(t + 20, { type: "agent:status", agent: "critic", text: `Claim ${i + 1}: path-replay ${s.pathIds[0]}, ${s.status}` });
  });
  t += 300;
  at(t, { type: "agent:done", agent: "critic", text: "3 claims hold, 1 struck" });
  t += 100;
  at(t, { type: "agent:start", agent: "writer" });
  at(t + 300, { type: "agent:status", agent: "writer", text: "Ordering the leads by support" });
  t += 900;
  at(t, { type: "answer", sentences: S, paths, notice: null, costUsd: 0 });
  at(t + 100, { type: "agent:done", agent: "writer", text: "4 leads, each sentence cites a path" });
  return { version: 1, question: q, recorded_at: "fixture", model: null, times: T, events: E };
}
