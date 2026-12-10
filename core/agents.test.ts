import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { keylessPlan, nearSame, parsePlan, replayAgents, strongPair } from "./agents.ts";
import { MEANING_STRIKES } from "./meaning.ts";
import type { AgentEvent, Trace } from "./agent-events.ts";
import { writeStore } from "../pipeline/graph.ts";
import { runQuery } from "../pipeline/discovery.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TRACES = `${ROOT}data/traces`;

test("parsePlan keeps 2 to 4 distinct literatures and refuses fewer", () => {
  const p = parsePlan(JSON.stringify({ term_source: "keywords", rationale: "r", literatures: [
    { topic: "data center", label: "Data centers", why: "w" }, { topic: "Data Center", label: "dup", why: "w" },
    { topic: '"district heating"', label: "", why: "w" }, { topic: "a", label: "a", why: "w" }, { topic: "b", label: "b", why: "w" }, { topic: "c", label: "c", why: "w" },
  ] }));
  assert.deepEqual(p.literatures.map((l) => [l.index, l.topic, l.label]), [[0, "data center", "Data centers"], [1, "district heating", "district heating"], [2, "a", "a"], [3, "b", "b"]]);
  assert.throws(() => parsePlan(JSON.stringify({ term_source: "mesh", rationale: "", literatures: [{ topic: "x", label: "x", why: "" }] })), /at least 2/);
});

test("strongPair: a pair needs one bridge with at least 3 works on each side", () => {
  assert.equal(strongPair([{ n_ab: 40, n_bc: 2 }, { n_ab: 2, n_bc: 9 }]), false);
  assert.equal(strongPair([{ n_ab: 40, n_bc: 2 }, { n_ab: 3, n_bc: 3 }]), true);
  assert.equal(strongPair([]), false);
});

test("parsePlan keeps a loaded premise restated as an open question, null otherwise", () => {
  const lits = [{ topic: "vaccine", label: "Vaccines", why: "" }, { topic: "autism", label: "Autism", why: "" }];
  assert.equal(parsePlan(JSON.stringify({ term_source: "mesh", rationale: "", year: null, refuse: null, premise: "Is there a link between vaccines and autism?", literatures: lits })).premise, "Is there a link between vaccines and autism?");
  assert.equal(parsePlan(JSON.stringify({ term_source: "mesh", rationale: "", year: null, refuse: null, premise: null, literatures: lits })).premise, null);
});

test("parsePlan: a past year forces MeSH; a refusal has no literatures", () => {
  const p = parsePlan(JSON.stringify({ term_source: "keywords", rationale: "r", year: 1985, refuse: null, literatures: [{ topic: "fish oil", label: "Fish oil", why: "" }, { topic: "Raynaud", label: "Raynaud", why: "" }] }), 2026);
  assert.equal(p.year, 1985); assert.equal(p.termSource, "mesh");
  assert.equal(parsePlan(JSON.stringify({ term_source: "keywords", rationale: "", year: 2031, refuse: null, literatures: [{ topic: "a", label: "a", why: "" }, { topic: "b", label: "b", why: "" }] }), 2026).year, null);
  const r = parsePlan(JSON.stringify({ term_source: "keywords", rationale: "", year: null, refuse: "Not a scientific question.", literatures: [] }));
  assert.equal(r.refuse, "Not a scientific question."); assert.equal(r.literatures.length, 0);
});

test("keylessPlan reads two topics and an optional past year", () => {
  const p = keylessPlan("As of 1985, fish oil and Raynaud?", 2026);
  assert.deepEqual(p.literatures.map((l) => l.topic), ["fish oil", "Raynaud"]); assert.equal(p.year, 1985); assert.equal(p.termSource, "mesh");
  const q = keylessPlan("data center vs district heating", 2026);
  assert.deepEqual(q.literatures.map((l) => l.topic), ["data center", "district heating"]); assert.equal(q.year, null); assert.equal(q.termSource, "keywords");
  assert.throws(() => keylessPlan("How can waste heat be reused?", 2026), /two topics joined by "and"/);
  assert.throws(() => keylessPlan("Could curcumin help with Alzheimer's disease?", 2026), /two topics joined by "and"/);
  assert.throws(() => keylessPlan("What links magnesium and migraine in women over fifty years?", 2026), /two topics joined by "and"/);
  assert.deepEqual(keylessPlan("melatonin and jet lag", 2026).literatures.map((l) => l.topic), ["melatonin", "jet lag"]);
  assert.deepEqual(keylessPlan("curcumin with Alzheimer's disease", 2026).literatures.map((l) => l.topic), ["curcumin", "Alzheimer's disease"]);
});

test("nearSame sets aside bridges that restate an end, keeps real bridges", () => {
  for (const [b, end] of [["thermal runaway propagation", "thermal runaway"], ["transpiration", "evapotranspiration"], ["meaning in life", "meaning of life"], ["solid electrolytes", "solid electrolyte interphase"], ["Fatty Acids, Omega-3", "omega-3 fatty acid"], ["Air Pollutants", "Air Pollution"], ["Air Pollution", "air pollutant"]]) assert.ok(nearSame(b, end), `${b} / ${end}`);
  for (const [b, end] of [["Particulate Matter", "Air Pollution"], ["Oxidative Stress", "Obesity"], ["Prostaglandins", "Migraine Disorders"], ["Inflammation", "Inflammatory Bowel Diseases"], ["Platelet Aggregation", "Raynaud Disease"], ["Heat pumps", "data centers"], ["Thromboxanes", "Fish Oils"], ["soil moisture", "heat waves"], ["Blood Viscosity", "Fish Oils"]]) assert.ok(!nearSame(b, end), `${b} / ${end}`);
});

const slugs = existsSync(TRACES) ? readdirSync(TRACES) : [];
for (const slug of slugs) {
  test(`replay of ${slug} re-executes every query and re-verifies every sentence with the recorded results`, async () => {
    const trace: Trace = JSON.parse(readFileSync(`${TRACES}/${slug}/trace.json`, "utf8"));
    const lines = (f: string) => readFileSync(`${TRACES}/${slug}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const rows = { nodes: lines("nodes.jsonl"), rels: lines("rels.jsonl") };
    let conn: any = null;
    const out: AgentEvent[] = [];
    await replayAgents(trace, rows, {
      loadRows: async (nodes, rels) => {
        ({ conn } = writeStore(":memory:", {
          terms: nodes.filter((n) => n.label === "Term") as any, works: nodes.filter((n) => n.label === "Work") as any,
          mentions: rels.filter((r) => r.type === "MENTIONS") as any, edges: rels.filter((r) => r.type === "CO_OCCURS") as any,
        }));
        conn.query("CREATE FULLTEXT INDEX work_text FOR (w:Work) ON EACH [w.title, w.sentence]");
      },
      runQuery: async (name, params) => runQuery(conn, name, params),
    }, (e) => out.push(e), { sleep: async () => {} });

    const recorded = trace.events.filter((e) => e.type === "query:rows") as Extract<AgentEvent, { type: "query:rows" }>[];
    const replayed = out.filter((e) => e.type === "query:rows") as Extract<AgentEvent, { type: "query:rows" }>[];
    assert.equal(replayed.length, recorded.length);
    for (const r of recorded) assert.deepEqual(replayed.find((x) => x.id === r.id)!.rows, r.rows, `query ${r.id}`);
    const claims = (list: AgentEvent[]) => list.filter((e) => e.type === "claim:verified" || e.type === "claim:struck").map((e: any) => [e.type, e.text]);
    assert.deepEqual(claims(out), claims(trace.events));
    assert.equal(out.filter((e) => e.type === "answer").length, 1);
  });
}

test("a recorded contradicted meaning verdict reaches the replay (struck only if MEANING_STRIKES); the others keep their verdicts", async () => {
  const slug = "fish-oil-raynaud-1985";
  if (!existsSync(`${TRACES}/${slug}`)) return;
  const trace: Trace = JSON.parse(readFileSync(`${TRACES}/${slug}/trace.json`, "utf8"));
  const lines = (f: string) => readFileSync(`${TRACES}/${slug}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const rows = { nodes: lines("nodes.jsonl"), rels: lines("rels.jsonl") };
  // a synthetic contradicted verdict on sentence 0, where a live run emits it (just before its claim event),
  // replacing the recorded verdict of that sentence if there is one
  const synthetic = (text: string) => ({ type: "claim:meaning", index: 0, text, verdict: "contradicted", reason: "the source reports the opposite effect", workIds: [] }) as AgentEvent;
  const kept = trace.events.map((e, i) => ({ e, t: trace.times[i] })).filter(({ e }) => !(e.type === "claim:meaning" && e.index === 0));
  const at = kept.findIndex(({ e }) => (e.type === "claim:verified" || e.type === "claim:struck") && e.index === 0);
  const first = kept[at].e as Extract<AgentEvent, { type: "claim:verified" }>;
  const events = [...kept.slice(0, at).map((x) => x.e), synthetic(first.text), ...kept.slice(at).map((x) => x.e)];
  const times = [...kept.slice(0, at).map((x) => x.t), kept[at].t, ...kept.slice(at).map((x) => x.t)];
  const recorded = new Map(trace.events.flatMap((e) => (e.type === "claim:meaning" ? [[e.index, e.verdict] as const] : [])));
  let conn: any = null;
  const out: AgentEvent[] = [];
  await replayAgents({ ...trace, events, times }, rows, {
    loadRows: async (nodes, rels) => {
      ({ conn } = writeStore(":memory:", {
        terms: nodes.filter((n) => n.label === "Term") as any, works: nodes.filter((n) => n.label === "Work") as any,
        mentions: rels.filter((r) => r.type === "MENTIONS") as any, edges: rels.filter((r) => r.type === "CO_OCCURS") as any,
      }));
      conn.query("CREATE FULLTEXT INDEX work_text FOR (w:Work) ON EACH [w.title, w.sentence]");
    },
    runQuery: async (name, params) => runQuery(conn, name, params),
  }, (e) => out.push(e), { sleep: async () => {} });
  const claims = out.filter((e) => e.type.startsWith("claim:")).map((e: any) => `${e.type} ${e.index}`);
  assert.deepEqual(claims.slice(0, 2), ["claim:meaning 0", MEANING_STRIKES ? "claim:struck 0" : "claim:verified 0"]);
  assert.equal(claims.filter((c) => c.endsWith(" 0")).length, 2, "sentence 0 emitted once");
  const answer = out.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }>;
  assert.equal(answer.sentences[0].status, MEANING_STRIKES ? "struck" : "verified");
  assert.equal(answer.sentences[0].meaning?.verdict, "contradicted");
  assert.equal(answer.sentences[0].reasons.some((r) => r.startsWith("contradicted by its source")), MEANING_STRIKES);
  answer.sentences.slice(1).forEach((s, k) => { assert.equal(s.status, "verified"); assert.equal(s.meaning?.verdict, recorded.get(k + 1)); });
});
