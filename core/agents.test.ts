import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { nearSame, parsePlan, replayAgents } from "./agents.ts";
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

test("nearSame sets aside bridges that restate an end, keeps real bridges", () => {
  for (const [b, end] of [["thermal runaway propagation", "thermal runaway"], ["transpiration", "evapotranspiration"], ["meaning in life", "meaning of life"], ["solid electrolytes", "solid electrolyte interphase"], ["Fatty Acids, Omega-3", "omega-3 fatty acid"]]) assert.ok(nearSame(b, end), `${b} / ${end}`);
  for (const [b, end] of [["Platelet Aggregation", "Raynaud Disease"], ["Heat pumps", "data centers"], ["Thromboxanes", "Fish Oils"], ["soil moisture", "heat waves"], ["Blood Viscosity", "Fish Oils"]]) assert.ok(!nearSame(b, end), `${b} / ${end}`);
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
