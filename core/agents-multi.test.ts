// End to end, without network or key: the five agents on a question naming three literatures, with a stub
// OpenAlex (synthetic keyword works) and a stub LLM that only plans (every other call is refused, so the
// analyst and the writer take their deterministic paths). Checks the concordance lead, its draft, the
// critic's replay, and that the recorded events replay to the same verdicts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAN_SYSTEM, replayAgents, runAgents, type AgentDeps } from "./agents.ts";
import { MEANING_SYSTEM } from "./meaning.ts";
import type { AgentEvent, Trace } from "./agent-events.ts";
import { writeStore } from "../pipeline/graph.ts";
import { loadQuery, runQuery } from "../pipeline/discovery.ts";

const kw = (id: string) => ({ id: `https://openalex.org/keywords/${id}`, display_name: id, score: 0.5 });
const w = (id: string, year: number, ...ks: string[]) => ({ id: `https://openalex.org/${id}`, title: `Work ${id} on ${ks.join(" and ")}`, publication_year: year, doi: null, keywords: ks.map(kw) });
// alpha, beta, gamma: X with each in 3 works (a concordance), P between alpha and beta only (a pairwise bridge)
const side = (topic: string, p: string, withP: boolean) => [
  w(`${p}1`, 2018, topic, "X"), w(`${p}2`, 2019, topic, "X"), w(`${p}3`, 2021, topic, "X"),
  ...(withP ? [w(`${p}4`, 2020, topic, "P"), w(`${p}5`, 2022, topic, "P"), w(`${p}6`, 2023, topic, "P")] : [w(`${p}4`, 2020, topic), w(`${p}5`, 2022, topic)]), // a literature needs 5 works
];
const LITS: Record<string, ReturnType<typeof side>> = { alpha: side("alpha", "A", true), beta: side("beta", "C", true), gamma: side("gamma", "G", false) };
const BACKGROUND = [...Array(100)].map((_, i) => w(`B${i}`, 2020, i === 0 ? "P" : "noise"));

function stubLlm(plan: object) {
  const reply = (system: string) => ({
    model: "claude-haiku-5-5", usage: { input_tokens: 0, output_tokens: 0 },
    ...(system === PLAN_SYSTEM ? { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(plan) }] } : { stop_reason: "refusal", content: [] }),
  });
  return { messages: { create: async (req: { system: string }) => reply(req.system) } } as any;
}

function deps(): AgentDeps & { rows: () => { nodes: Record<string, unknown>[]; rels: Record<string, unknown>[] } } {
  let conn: any = null;
  let rows = { nodes: [] as Record<string, unknown>[], rels: [] as Record<string, unknown>[] };
  return {
    llm: stubLlm({ term_source: "keywords", rationale: "r", year: null, refuse: null, premise: null, literatures: ["alpha", "beta", "gamma"].map((t) => ({ topic: t, label: t, why: "named" })) }),
    fetchJson: async (url) => {
      const u = new URL(url);
      const filter = u.searchParams.get("filter") ?? "";
      const page = Number(u.searchParams.get("page") ?? 1);
      const topic = Object.keys(LITS).find((t) => filter.includes(`search:${t}`) || filter.includes(`search:"${t}"`));
      const all = topic ? LITS[topic] : BACKGROUND;
      if (u.searchParams.get("per-page") === "1") return { meta: { count: all.length }, results: all.slice(0, 1) };
      return { meta: { count: all.length }, results: page === 1 ? all : [] };
    },
    runQuery: async (name, params) => runQuery(conn, name, params),
    loadRows: async (nodes, rels) => {
      rows = { nodes, rels };
      ({ conn } = writeStore(":memory:", {
        terms: nodes.filter((n) => n.label === "Term") as any, works: nodes.filter((n) => n.label === "Work") as any,
        mentions: rels.filter((r) => r.type === "MENTIONS") as any, edges: rels.filter((r) => r.type === "CO_OCCURS") as any,
      }));
    },
    categories: async () => ({}),
    queryText: async (name) => loadQuery(name),
    currentYear: 2026,
    rows: () => rows,
  };
}

test("three literatures: a concordance lead with its spokes, its draft first, every sentence replayed; the trace replays the same", async () => {
  const d = deps();
  const events: AgentEvent[] = [];
  const times: number[] = [];
  const t0 = Date.now();
  await runAgents("What connects alpha, beta and gamma?", d, (e) => { events.push(e); times.push(Date.now() - t0); });

  const plan = events.find((e) => e.type === "plan") as Extract<AgentEvent, { type: "plan" }>;
  assert.deepEqual(plan.literatures.map((l) => l.topic), ["alpha", "beta", "gamma"]);
  assert.ok(events.some((e) => e.type === "query:start" && e.name === "concordance"));
  const paths = events.flatMap((e) => (e.type === "path:highlight" ? [e.path] : []));
  const k1 = paths.find((p) => p.pathId === "K1")!;
  assert.equal(k1.kind, "concordance");
  assert.equal(k1.bridge.name, "X");
  assert.deepEqual(k1.spokes!.map((s) => [s.lit, s.term.name, s.n]), [[0, "alpha", 3], [1, "beta", 3], [2, "gamma", 3]]);
  assert.deepEqual([k1.from, k1.to, k1.a.name, k1.c.name, k1.n_ab, k1.n_bc], [0, 1, "alpha", "beta", 3, 3]);
  // the concordance's centre is not repeated as a pairwise lead; P (alpha and beta only) is one
  assert.ok(paths.filter((p) => p.kind !== "concordance").every((p) => p.bridge.name !== "X"));
  assert.ok(paths.some((p) => p.pathId === "L1" && p.kind === undefined && p.bridge.name === "P"));

  const drafts = events.filter((e) => e.type === "draft" || e.type === "draft:concordance").map((e) => e.type);
  assert.equal(drafts[0], "draft:concordance");
  const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }>;
  assert.deepEqual(answer.sentences.slice(0, 2).map((s) => s.pathIds), [["K1"], ["K1"]]);
  assert.deepEqual(answer.sentences.map((s) => [s.status, s.reasons]), answer.sentences.map(() => ["verified", []]));
  assert.equal(answer.paths[0].pathId, "K1");

  // replay of the recorded run: same queries, same verdicts
  const trace: Trace = { version: 1, question: "q", recorded_at: "", model: null, times, events };
  const r = deps();
  const out: AgentEvent[] = [];
  await replayAgents(trace, d.rows(), { loadRows: r.loadRows, runQuery: r.runQuery }, (e) => out.push(e), { sleep: async () => {} });
  const rowsOf = (list: AgentEvent[]) => list.filter((e) => e.type === "query:rows").map((e: any) => [e.id, e.rows]);
  assert.deepEqual(rowsOf(out), rowsOf(events));
  const claims = (list: AgentEvent[]) => list.filter((e) => e.type === "claim:verified" || e.type === "claim:struck").map((e: any) => [e.type, e.text]);
  assert.deepEqual(claims(out), claims(events));
});

test("three literatures with no concept shared by all three: pairwise leads and a notice that says so", async () => {
  const saved = LITS.gamma;
  LITS.gamma = [w("G1", 2018, "gamma", "P"), w("G2", 2019, "gamma", "P"), w("G3", 2021, "gamma", "P"), w("G4", 2021, "gamma"), w("G5", 2022, "gamma")];
  try {
    // P now meets all three with 3 works each; X meets alpha and beta only: a concordance on P, pairwise X
    const events: AgentEvent[] = [];
    await runAgents("What connects alpha, beta and gamma?", deps(), (e) => events.push(e));
    const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }>;
    assert.equal(answer.paths[0].bridge.name, "P");
    LITS.gamma = [1, 2, 3, 4, 5].map((i) => w(`G${i}`, 2020, "gamma"));
    const ev2: AgentEvent[] = [];
    await runAgents("What connects alpha, beta and gamma?", deps(), (e) => ev2.push(e));
    const a2 = ev2.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }>;
    assert.ok(a2.paths.every((p) => p.kind !== "concordance"));
    assert.match(a2.notice ?? "", /No concept met 3 of these literatures with at least 3 works each/);
  } finally { LITS.gamma = saved; }
});

test("the meaning check reads only the sentences that cite works; the others keep no verdict (checked by the replay)", async () => {
  const d = deps();
  const sent: string[] = [];
  const plan = { term_source: "keywords", rationale: "r", year: null, refuse: null, premise: null, literatures: ["alpha", "beta", "gamma"].map((t) => ({ topic: t, label: t, why: "named" })) };
  d.llm = { messages: { create: async (req: { system: string; messages: { content: string }[] }) => {
    const base = { model: "claude-haiku-5-5", usage: { input_tokens: 0, output_tokens: 0 } };
    if (req.system === PLAN_SYSTEM) return { ...base, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(plan) }] };
    if (req.system === MEANING_SYSTEM) {
      sent.push(req.messages[0].content);
      const n = [...req.messages[0].content.matchAll(/^Sentence (\d+):/gm)].map((m) => Number(m[1]));
      return { ...base, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ verdicts: n.map((index) => ({ index, verdict: "supported", reason: "r", work_ids: [] })) }) }] };
    }
    return { ...base, stop_reason: "refusal", content: [] };
  } } } as any;
  const events: AgentEvent[] = [];
  await runAgents("What connects alpha, beta and gamma?", d, (e) => events.push(e));
  const drafts = events.flatMap((e) => (e.type === "draft" || e.type === "draft:concordance" ? e.brief.sentences : []));
  const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }>;
  assert.equal(sent.length, 1);
  const cited = drafts.map((s) => s.work_ids.length > 0);
  assert.ok(cited.includes(true) && cited.includes(false));
  assert.equal([...sent[0].matchAll(/^Sentence \d+:/gm)].length, cited.filter(Boolean).length);
  answer.sentences.forEach((s, i) => assert.equal(s.meaning?.verdict, cited[i] ? "supported" : undefined, `sentence ${i}`));
  assert.deepEqual(events.filter((e) => e.type === "claim:meaning").map((e: any) => e.index), cited.flatMap((c, i) => (c ? [i] : [])));
});
