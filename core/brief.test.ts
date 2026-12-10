import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBriefInput, deterministicBrief, gatherPack, nameForms, nameSpans, pickEvidence, stripWorkIds, numbersIn, renderPack, briefSchema, verifyBrief, type BriefCase, type QueryRow } from "./brief.ts";

// A toy store answering the named queries the brief uses, as of 1985.
const CASE: BriefCase = { id: "toy", title: "Toy case", a: { id: "mesh:A", name: "Raynaud Disease" }, c: { id: "mesh:C", name: "Fish Oils" } };
const TERMS: Record<string, string> = { "mesh:F": "Affect", "mesh:A": "Raynaud Disease", "mesh:B1": "Blood Viscosity", "mesh:B2": "Platelet Aggregation", "mesh:C": "Fish Oils", "mesh:V": "Viscosity", "mesh:E": "Erythrocyte Deformability", "mesh:B3": "Fatty Acids, Nonesterified", "mesh:FA": "Fatty Acids" };
const EDGES: Record<string, { n: number; first: number }> = { "mesh:A|mesh:B1": { n: 38, first: 1965 }, "mesh:B1|mesh:C": { n: 2, first: 1984 }, "mesh:A|mesh:B2": { n: 12, first: 1970 }, "mesh:B2|mesh:C": { n: 5, first: 1979 }, "mesh:A|mesh:B3": { n: 3, first: 1973 }, "mesh:B3|mesh:C": { n: 4, first: 1969 } };
const WORKS: Record<string, QueryRow[]> = {
  "mesh:A|mesh:B1": [{ id: "W1", title: "Blood viscosity and Raynaud's disease", year: 1965, sentence: null },
    { id: "W6", title: "Blood viscosity and platelet aggregation in Raynaud's disease", year: 1975, sentence: null }],
  "mesh:B1|mesh:C": [{ id: "W2", title: "Beneficial effect of fish oil on blood viscosity", year: 1984, sentence: "Fish oil lowered blood viscosity, 1.8 g/day." },
    { id: "W3", title: "Omega-3 fatty acids and erythrocyte deformability", year: 1985, sentence: null }],
  "mesh:A|mesh:B2": [{ id: "W4", title: "Platelet aggregation in Raynaud's phenomenon", year: 1980, sentence: null }],
  "mesh:B2|mesh:C": [{ id: "W5", title: "Fish oil and platelet aggregation", year: 1983, sentence: null }],
};
const key = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);
const calls: string[] = [];
function runQuery(name: string, p: Record<string, any>): QueryRow[] {
  calls.push(name);
  if (name === "closed-discovery") return [{ b: "mesh:B1", name: "Blood Viscosity" }, { b: "mesh:B2", name: "Platelet Aggregation" }];
  if (name === "path-replay") {
    const e1 = EDGES[key(p.a, p.b)], e2 = EDGES[key(p.b, p.c)];
    return [{ a_name: TERMS[p.a], b_name: TERMS[p.b], c_name: TERMS[p.c], df_a: 1682, df_c: 167, n_ab: e1?.n ?? 0, n_bc: e2?.n ?? 0, n_ac: 0, first_year_ab: e1?.first ?? null, first_year_bc: e2?.first ?? null }];
  }
  if (name === "edge-evidence") return (WORKS[key(p.from, p.to)] ?? []).filter((w) => w.year <= p.year);
  if (name === "terms-in-text") return Object.entries(TERMS).filter(([, n]) => p.text.toLowerCase().includes(n.toLowerCase().replace(/s$/, ""))).map(([id, name]) => ({ id, name }));
  throw new Error(`unexpected query ${name}`);
}

test("pack: numbered paths, Wilson intervals in percent, evidence with sentences first", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  assert.equal(pack.paths.length, 2);
  assert.equal(pack.paths[0].id, "P1");
  assert.equal(pack.paths[0].share_ab_pct, 2.3); // 38 / 1682
  assert.ok(pack.paths[0].wilson_ab_pct[0] < 2.3 && 2.3 < pack.paths[0].wilson_ab_pct[1]);
  assert.deepEqual(pack.paths[0].works_bc.map((w) => w.id), ["W2", "W3"]);
  const text = renderPack(pack);
  assert.match(text, /P1: Raynaud Disease -\[38 works, first in 1965/);
  const schema: any = briefSchema(pack);
  assert.deepEqual(schema.properties.sentences.items.properties.path_ids.items.enum, ["P1", "P2"]);
});

test("deterministic brief verifies at 100%", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const v = await verifyBrief(deterministicBrief(pack), pack, runQuery);
  assert.equal(v.struck, 0, JSON.stringify(v.sentences.filter((s) => s.status === "struck")));
  assert.equal(v.support_rate, 1);
});

test("verifier strikes each kind of unsupported sentence", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const brief = { sentences: [
    { text: "Blood Viscosity links Raynaud Disease and Fish Oils through 38 and 2 works.", path_ids: ["P1"], work_ids: ["W2"] },
    { text: "Fish oil lowers blood viscosity at 1.8 g/day.", path_ids: ["P1"], work_ids: ["W2"] },
    { text: "No path cited here.", path_ids: [], work_ids: [] },
    { text: "A ghost path.", path_ids: ["P9"], work_ids: [] },
    { text: "Blood Viscosity links them through 39 works.", path_ids: ["P1"], work_ids: [] },
    { text: "A trial in 1989 confirmed it.", path_ids: ["P1"], work_ids: [] },
    { text: "Fish Oils also change Platelet Aggregation.", path_ids: ["P1"], work_ids: [] },
    { text: "Fish Oils change erythrocyte deformability.", path_ids: ["P1"], work_ids: ["W3"] },
    { text: "Blood Viscosity work.", path_ids: ["P1"], work_ids: ["W4"] },
  ] };
  const v = await verifyBrief(brief, pack, runQuery);
  const st = v.sentences.map((s) => s.status);
  assert.deepEqual(st, ["verified", "verified", "struck", "struck", "struck", "struck", "struck", "verified", "struck"]);
  assert.match(v.sentences[2].reasons[0], /cites no path/);
  assert.match(v.sentences[3].reasons[0], /P9 is not in the pack/);
  assert.match(v.sentences[4].reasons.join(), /number 39/);
  assert.match(v.sentences[5].reasons.join(), /1989, after the cutoff 1985/);
  assert.match(v.sentences[6].reasons.join(), /names Platelet Aggregation, which is not in the cited paths or works/);
  assert.match(v.sentences[8].reasons.join(), /W4 is not replayed as evidence of an edge of the cited paths/);
  assert.equal(v.support_rate, 3 / 9);
});

test("a number of one path attributed to the bridge of another is struck", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const v = await verifyBrief({ sentences: [
    { text: "Blood Viscosity is linked to Raynaud Disease in 12 works.", path_ids: ["P2"], work_ids: [] },
    { text: "Platelet Aggregation is linked to Raynaud Disease in 12 works.", path_ids: ["P2"], work_ids: [] },
    { text: "Blood Viscosity: 38 works, for example \"Blood viscosity and platelet aggregation in Raynaud's disease\" (1975).", path_ids: ["P1"], work_ids: ["W6"] },
    { text: "Blood Viscosity and platelet aggregation: 38 works in Raynaud's disease (1975).", path_ids: ["P1"], work_ids: ["W6"] },
  ] }, pack, runQuery);
  assert.deepEqual(v.sentences.map((s) => s.status), ["struck", "verified", "verified", "struck"]);
  assert.match(v.sentences[0].reasons.join(), /Blood Viscosity, the bridge of P1, next to counts of a cited path/);
});

test("everyday words: lowercase is English, exact case is the concept; uncited bridges stay struck", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const v = await verifyBrief({ sentences: [
    { text: "These paths do not show that Fish Oils affect Raynaud Disease, nor that it affects it.", path_ids: ["P1"], work_ids: [] },
    { text: "Fish Oils change Affect in Raynaud Disease.", path_ids: ["P1"], work_ids: [] },
    { text: "Blood Viscosity is linked to Raynaud Disease in 12 works, which may affect it.", path_ids: ["P2"], work_ids: [] },
  ] }, pack, runQuery);
  assert.deepEqual(v.sentences.map((s) => s.status), ["verified", "struck", "struck"]);
  assert.match(v.sentences[1].reasons.join(), /names Affect/);
  assert.match(v.sentences[2].reasons.join(), /Blood Viscosity, the bridge of P1, next to counts/);
});

test("verifier strikes a path whose replayed counts differ from the pack", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  pack.paths[0].n_ab = 40;
  const v = await verifyBrief({ sentences: [{ text: "Blood Viscosity bridges the two.", path_ids: ["P1"], work_ids: [] }] }, pack, runQuery);
  assert.match(v.sentences[0].reasons.join(), /n_ab replays as 38, pack says 40/);
});

test("verifier caches replayed queries", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const v = await verifyBrief({ sentences: [
    { text: "Blood Viscosity.", path_ids: ["P1"], work_ids: [] },
    { text: "Blood Viscosity again.", path_ids: ["P1"], work_ids: [] },
  ] }, pack, runQuery);
  assert.equal(v.queries, 3); // one path-replay, two terms-in-text
});

test("text helpers", () => {
  assert.deepEqual(numbersIn("P1 and W2087 cite 1,684 works, 2.3% in 1985 (mesh:D011928)"), [1684, 2.3, 1985]);
  assert.deepEqual(nameSpans("fish oil and Fish Oils, shellfish oil", "Fish Oils"), [[0, 8], [13, 22]]);
  assert.throws(() => buildBriefInput({ ...CASE, c: null }, 1985, []), /no C term/);
});

test("digits inside a concept name are not read as numbers (Caspase 3)", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  pack.paths[0].b = { ...pack.paths[0].b, name: "Caspase 3" };
  const v = await verifyBrief({ sentences: [
    { text: "Caspase 3 links Raynaud Disease and Fish Oils through 38 and 2 works.", path_ids: ["P1"], work_ids: [] },
    { text: "Caspase 3 links them through 4 works.", path_ids: ["P1"], work_ids: [] },
  ] }, pack, runQuery);
  assert.deepEqual(v.sentences.map((s) => s.status), ["verified", "struck"], JSON.stringify(v.sentences.map((s) => s.reasons)));
  assert.match(v.sentences[1].reasons.join(" "), /number 4 is not/);
});

test("an inverted MeSH name may be written in natural order, singular or plural; its words are not read as another concept", async () => {
  assert.deepEqual(nameForms("Fatty Acids, Nonesterified"), ["Fatty Acids, Nonesterified", "Nonesterified Fatty Acids"]);
  assert.deepEqual(nameForms("Diabetes Mellitus, Type 2"), ["Diabetes Mellitus, Type 2", "Type 2 Diabetes Mellitus"]);
  assert.deepEqual(nameForms("Blood Viscosity"), ["Blood Viscosity"]);
  const [r] = runQuery("path-replay", { a: "mesh:A", b: "mesh:B3", c: "mesh:C" });
  const pack = buildBriefInput(CASE, 1985, [{ b: "mesh:B3", name: "Fatty Acids, Nonesterified", df_a: 1682, df_c: 167, n_ac: 0, n_ab: 3, n_bc: 4, first_year_ab: 1973, first_year_bc: 1969, works_ab: [], works_bc: [] }]);
  assert.equal(r.n_ab, 3);
  const v = await verifyBrief({ sentences: [
    { text: "Nonesterified fatty acids may link Raynaud Disease and Fish Oils, co-mentioned with them in 3 and 4 works.", path_ids: ["P1"], work_ids: [] },
    { text: "A nonesterified fatty acid could bridge them.", path_ids: ["P1"], work_ids: [] },
    { text: "Fatty acids may link them.", path_ids: ["P1"], work_ids: [] },
  ] }, pack, runQuery);
  assert.deepEqual(v.sentences.map((x) => x.status), ["verified", "verified", "struck"]);
  assert.match(v.sentences[2].reasons.join("; "), /names Fatty Acids, which is not in the cited paths or works/);
  assert.match(renderPack({ ...pack, n_ac: 1 }), /co-mentioned in 1 work up to 1985/);
});

test("evidence works: English titles first, then those with a sentence, then the most recent", () => {
  const w = (id: string, year: number, title: string, sentence: string | null = null) => ({ id, year, title, sentence });
  const got = pickEvidence([w("P", 2026, "IMPACTO DA EXPOSIÇÃO A TELAS NA SECREÇÃO DE MELATONINA", "frase"), w("S", 2026, "Melatonina y glaucoma: conocimientos actuales"), w("E1", 2001, "Melatonin for the prevention of jet lag"), w("E2", 2010, "Light and melatonin in shift work", "One sentence.")]);
  assert.deepEqual(got.map((x) => x.id), ["E2", "E1", "P"]);
});

test("a work id written in a sentence becomes \"a <year> work\" when the sentence cites it, else \"a work\"; the critic accepts the result", async () => {
  const pack = await gatherPack(CASE, 1985, runQuery);
  const w2 = pack.paths[0].works_bc.find((w) => w.id === "W2")!;
  const works = pack.paths.flatMap((p) => [...p.works_ab, ...p.works_bc]).map((w) => (w.id === "W2" ? { ...w, id: "W7172263154" } : w));
  const out = stripWorkIds({ sentences: [
    { text: "Blood Viscosity links them, with W7172263154 reporting that fish oil lowered blood viscosity.", path_ids: ["P1"], work_ids: ["W7172263154"] },
    { text: "Blood Viscosity links them, as W4402232291 suggests.", path_ids: ["P1"], work_ids: [] },
    { text: "Blood Viscosity links them (see W2).", path_ids: ["P1"], work_ids: ["W2"] },
  ] }, works);
  assert.deepEqual(out.sentences.map((s) => s.text), [
    `Blood Viscosity links them, with a ${w2.year} work reporting that fish oil lowered blood viscosity.`,
    "Blood Viscosity links them, as a work suggests.",
    "Blood Viscosity links them (see W2).",
  ]);
  const v = await verifyBrief({ sentences: [{ ...out.sentences[0], work_ids: ["W2"] }] }, pack, runQuery);
  assert.deepEqual(v.sentences[0].reasons, []);
});
