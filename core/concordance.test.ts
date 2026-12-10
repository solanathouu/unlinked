import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMultiSnapshot } from "./multi-snapshot.ts";
import { buildConcordancePack, deterministicConcordance, verifyConcordance, type ConcordancePack } from "./concordance.ts";
import type { EvidenceWork } from "./brief.ts";
import { writeStore } from "../pipeline/graph.ts";
import { runQuery } from "../pipeline/discovery.ts";

// Three keyword literatures (alpha, beta, gamma). X is co-mentioned with each in 3 works, Z with each in 2,
// Y only with alpha and beta. A background of 100 works makes idf finite (Z in 1 of them, so idf(Z) < idf(X)).
const kw = (id: string) => ({ id: `https://openalex.org/keywords/${id}`, display_name: id, score: 0.5 });
const w = (id: string, year: number, ...ks: string[]) => ({ id: `https://openalex.org/${id}`, title: `Work ${id} on ${ks.join(" and ")}`, publication_year: year, doi: null, keywords: ks.map(kw) });
function side(topic: string, p: string, withY: boolean) {
  const works = [
    w(`${p}1`, 2018, topic, "X"), w(`${p}2`, 2019, topic, "X"), w(`${p}3`, 2021, topic, "X"),
    w(`${p}4`, 2020, topic, "Z", ...(withY ? ["Y"] : [])), w(`${p}5`, 2022, topic, "Z", ...(withY ? ["Y"] : [])), w(`${p}6`, 2023, topic),
  ];
  return { topic, works, total: works.length };
}
const background = [...Array(100)].map((_, i) => w(`B${i}`, 2020, i === 0 ? "Z" : "noise"));
const snap = buildMultiSnapshot({ year: 2026, termSource: "keywords", categories: {}, background, sides: [side("alpha", "A", true), side("beta", "C", true), side("gamma", "G", false)] });
const ids = snap.concepts.map((c) => c.id);
const { conn } = writeStore(":memory:", {
  terms: snap.nodes.filter((n) => n.label === "Term") as any, works: snap.nodes.filter((n) => n.label === "Work") as any,
  mentions: snap.rels.filter((r) => r.type === "MENTIONS") as any, edges: snap.rels.filter((r) => r.type === "CO_OCCURS") as any,
});
const rq = async (name: string, params: Record<string, unknown>) => runQuery(conn, name, params);

test("concordances: concepts meeting 3 literatures, ranked by literatures met then score; the Cypher query agrees", async () => {
  assert.deepEqual(snap.concepts.map((c) => c.name), ["alpha", "beta", "gamma"]);
  assert.deepEqual(snap.concordances.map((r) => [r.name, r.k, r.spokes.map((s) => s.n)]), [["X", 3, [3, 3, 3]], ["Z", 3, [2, 2, 2]]]);
  const rows = await rq("concordance", { lits: ids, year: 2026, min_lits: 3 });
  const fromCypher = rows.map((r: any) => [r.b, r.k, r.score, ids.map((id) => r.n[r.lits.indexOf(id)]), ids.map((id) => r.first_year[r.lits.indexOf(id)])]);
  const fromTs = snap.concordances.map((r) => [r.b, r.k, r.score, r.spokes.map((s) => s.n), r.spokes.map((s) => s.first_year)]);
  assert.deepEqual(fromCypher, fromTs);
  assert.ok(snap.concordances[0].score > snap.concordances[1].score);
  // with min_lits 2, Y (alpha and beta only) is listed after every concept meeting 3
  const two = await rq("concordance", { lits: ids, year: 2026, min_lits: 2 });
  assert.deepEqual(two.map((r: any) => [r.name, r.k]), [["X", 3], ["Z", 3], ["Y", 2]]);
  // as of 2019 only the two first co-mentions of X exist on each side
  assert.deepEqual((await rq("concordance", { lits: ids, year: 2019, min_lits: 3 })).map((r: any) => [r.name, r.n]), [["X", [2, 2, 2]]]);
});

test("every spoke of a concordance keeps its evidence works in the store", async () => {
  for (const r of snap.concordances) for (const s of r.spokes) {
    const ev = await rq("edge-evidence", { from: ids[s.lit], to: r.b, year: 2026 });
    assert.equal(ev.length, s.n, `${r.name} / ${snap.concepts[s.lit].name}`);
  }
});

async function packOf(names: string[]): Promise<ConcordancePack> {
  const lits = snap.concepts.map((c) => ({ id: c.id, name: c.name }));
  const stars = [];
  for (const name of names) {
    const r = snap.concordances.find((x) => x.name === name)!;
    const rep = await rq("concordance-replay", { b: r.b, lits: r.spokes.map((s) => ids[s.lit]), year: 2026 });
    const spokes = [];
    for (const s of r.spokes) {
      const x: any = rep.find((y: any) => y.lit === ids[s.lit]);
      const works: EvidenceWork[] = (await rq("edge-evidence", { from: ids[s.lit], to: r.b, year: 2026 })).map((e: any) => ({ id: e.id, year: Number(e.year), title: e.title, sentence: e.sentence ?? null }));
      spokes.push({ lit: s.lit, term: lits[s.lit], df: Number(x.df), n: Number(x.n), first_year: Number(x.first_year), works });
    }
    stars.push({ b: { id: r.b, name: r.name }, spokes });
  }
  return buildConcordancePack({ id: "t", title: "Question: test", lits }, 2026, stars);
}

test("concordance-replay gives the counts of every spoke; the pack and the template sentences replay", async () => {
  const pack = await packOf(["X", "Z"]);
  assert.deepEqual(pack.stars.map((s) => [s.id, s.b.name, s.spokes.map((sp) => [sp.term.name, sp.n, sp.first_year, sp.df])]), [
    ["K1", "X", [["alpha", 3, 2018, 6], ["beta", 3, 2018, 6], ["gamma", 3, 2018, 6]]],
    ["K2", "Z", [["alpha", 2, 2020, 6], ["beta", 2, 2020, 6], ["gamma", 2, 2020, 6]]],
  ]);
  const v = await verifyConcordance(deterministicConcordance(pack), pack, rq);
  assert.equal(v.sentences.length, 4);
  assert.deepEqual(v.sentences.map((s) => s.reasons), [[], [], [], []]);
});

test("the critic strikes a wrong count, a year after the cutoff, a foreign number, an uncited work and a missing citation", async () => {
  const pack = await packOf(["X", "Z"]);
  const w1 = pack.stars[0].spokes[0].works[0].id;
  const wZ = pack.stars[1].spokes[0].works[0].id;
  const brief = { sentences: [
    { text: "X is shared by alpha in 3 works, beta in 3 works and gamma in 3 works.", path_ids: ["K1"], work_ids: [w1] },
    { text: "X is co-mentioned with alpha in 4 works.", path_ids: ["K1"], work_ids: [] },
    { text: "X was confirmed in 2030.", path_ids: ["K1"], work_ids: [] },
    { text: "X is shared by 9 literatures.", path_ids: ["K1"], work_ids: [] },
    { text: "X is shared by alpha, beta and gamma.", path_ids: ["K1"], work_ids: [wZ] },
    { text: "X is shared by alpha, beta and gamma.", path_ids: [], work_ids: [] },
    { text: "Z is shared by alpha in 2 works and gamma in 2 works.", path_ids: ["K2"], work_ids: [] },
  ] };
  const v = await verifyConcordance(brief, pack, rq);
  const r = v.sentences.map((s) => s.reasons.join("; "));
  assert.equal(v.sentences[0].status, "verified", r[0]);
  assert.match(r[1], /number 4 is not in the cited concordances or works/);
  assert.match(r[2], /mentions 2030, after the cutoff 2026/);
  assert.match(r[3], /number 9 is not/);
  assert.match(r[4], /is not replayed as evidence of a spoke/);
  assert.match(r[5], /cites no concordance/);
  assert.equal(v.sentences[6].status, "verified", r[6]);
});

test("a pack whose counts no longer match the store is struck on replay", async () => {
  const pack = await packOf(["X"]);
  pack.stars[0].spokes[1].n = 5;
  const v = await verifyConcordance({ sentences: [{ text: "X is shared by alpha, beta and gamma.", path_ids: ["K1"], work_ids: [] }] }, pack, rq);
  assert.match(v.sentences[0].reasons.join("; "), /K1: beta n replays as 3, pack says 5/);
});
