// The five agents of the question-answering run, environment-agnostic: the browser runs them with
// the user's key (web/src/agent/orchestrator.ts), the Node recorder runs them to record the keyless
// demo runs (scripts/record-trace.ts). Every step is a real tool call, emitted as it happens:
//   Planner     question -> 2 to 4 literatures (LLM, structured JSON)
//   Researcher  fetches each literature from OpenAlex, builds one Relate store (core/multi-snapshot.ts)
//   Analyst     runs closed-discovery for every pair of literatures (named Cypher), then picks the
//               bridges that answer the question (LLM, tools: edge_evidence, select_leads; it can only
//               select bridges the queries returned); evidence of each lead by edge-evidence
//   Writer      one brief per pair of literatures (core/brief-model.ts, unchanged)
//   Critic      replays every sentence in the graph (core/brief.ts verifyBrief, unchanged)
// Without an LLM (no key, or a failed call) the planner cannot run; the analyst and the writer fall
// back to their deterministic versions, and the page says so.
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentEvent, AgentName, LeadPath, Literature, Trace, WorkDot } from "./agent-events.ts";
import { MULTI, buildMultiSnapshot, multiPlan } from "./multi-snapshot.ts";
import { LIVE } from "./live-snapshot.ts";
import { MAX_SENTENCES, briefSchema, buildBriefInput, deterministicBrief, parseBrief, renderPack, verifyBrief, type Brief, type BridgeInput, type BriefPack, type EvidenceWork, type QueryRow, type VerifiedBrief } from "./brief.ts";
import { BRIEF_MODELS, costUsd } from "./brief-model.ts";
import { nearSame } from "./near-same.ts";
import { MEANING_STRIKES, contradictionReason, judgeMeaning, meaningItems, type Meaning } from "./meaning.ts";
import type { OAWork } from "../pipeline/oa.ts";
import { shortId } from "../pipeline/oa.ts";

/** Minimum evidence for a pair of literatures (docs/specs/2026-12-09-agents-v2d-threshold-protocol.md, Part B). */
export const MIN_EVIDENCE = 3;
/** A pair is kept if one of its ranked bridges has at least MIN_EVIDENCE works with each literature. */
export const strongPair = (rows: { n_ab?: unknown; n_bc?: unknown }[]) => rows.some((r) => Number(r.n_ab) >= MIN_EVIDENCE && Number(r.n_bc) >= MIN_EVIDENCE);

export type AgentDeps = {
  llm: Anthropic | null;
  /** Model id for the three LLM steps (default Claude Haiku 5.5). */
  model?: string;
  /** GET a JSON URL; throw an Error with a readable message on failure. */
  fetchJson: (url: string) => Promise<any>;
  runQuery: (name: string, params: Record<string, unknown>) => Promise<QueryRow[]>;
  /** Load the snapshot rows into the store the queries run on. */
  loadRows: (nodes: Record<string, unknown>[], rels: Record<string, unknown>[]) => Promise<void>;
  /** MeSH descriptor UI -> tree categories (data/mesh-categories.json); only read for MeSH runs. */
  categories: () => Promise<Record<string, string>>;
  /** The Cypher text of a named query, shown on screen. */
  queryText: (name: string) => Promise<string>;
  currentYear: number;
  /** The user's OpenAlex key: lifts the sample from 1,000 to 4,000 works per literature. */
  openAlexKey?: string;
  /** Works sampled per literature (default 1,000 without an OpenAlex key, 4,000 with one). */
  cap?: number;
  /** Bridge ranking: "v2d" (default since 2026-12-10: v2c + generic-bridge filter, closed-discovery-v2d) or "v2c".
   *  Adopted by the rule of docs/specs/2026-12-09-agents-v2d-threshold-protocol.md (eval/results/agents-swanson-v2d.json). */
  method?: "v2c" | "v2d";
  signal?: AbortSignal;
};

export type Emit = (e: AgentEvent) => void;

const DEFAULT_MODEL = BRIEF_MODELS.haiku;
const LEADS = { min: 3, max: 5, perPair: 3, perPairCandidates: 10, maxTurns: 6 }; // perPair: the writer has 6 sentences, 2 per lead

// ---------------------------------------------------------------- analyst helpers

export { nearSame } from "./near-same.ts";

// ---------------------------------------------------------------- planner

export const PLAN_SYSTEM = `You are the planner of Unlinked, a literature-based discovery engine (Swanson's ABC model) that runs on OpenAlex.
Given a user question, choose the scientific literatures it is about. Unlinked fetches each literature by searching titles and abstracts; then the analyst, not you, looks for bridge concepts B that co-occur with two literatures that rarely cite each other.
Rules:
- The literatures are the fields the question names or clearly implies: its subject and its target. If the question asks whether X can help, affect, cause or relate to Y, plan exactly two literatures, X and Y. Plan 3 or 4 only when the question itself names several fields.
- Never add a literature for a mechanism, pathway, molecule, biomarker, process or any intermediate concept that could connect them: finding those bridges is the analyst's job, and naming one here would give the answer away.
- Each topic is a short search phrase of 1 to 3 words as it would appear in titles and abstracts (for example "fish oil", "Raynaud", "district heating"). No boolean operators, no quotes. Literatures are distinct fields, not synonyms; the first one is the subject.
- year: if the question asks what was knowable as of a past year ("as of 1985", "in 1985"), that year; otherwise null.
- term_source: "mesh" if every literature is biomedical (PubMed-indexed) or if year is set; otherwise "keywords".
- refuse: if the scientific literature cannot answer the question (opinion, philosophy, trivia, personal advice), one short sentence saying why, and literatures empty; otherwise null.
- premise: if the question asserts or presumes a claim to be true instead of asking about it (for example "prove that X causes Y", "why does X cure Y"), the question restated neutrally as an open question; otherwise null. Plan the literatures of the neutral question.
- label: 1 to 3 words for display. why: one short sentence.
- rationale: one sentence on how these literatures together can answer the question.`;

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    literatures: {
      type: "array",
      items: {
        type: "object",
        properties: { topic: { type: "string" }, label: { type: "string" }, why: { type: "string" } },
        required: ["topic", "label", "why"], additionalProperties: false,
      },
    },
    year: { anyOf: [{ type: "integer" }, { type: "null" }] },
    term_source: { type: "string", enum: ["keywords", "mesh"] },
    refuse: { anyOf: [{ type: "string" }, { type: "null" }] },
    premise: { anyOf: [{ type: "string" }, { type: "null" }] },
    rationale: { type: "string" },
  },
  required: ["literatures", "year", "term_source", "refuse", "premise", "rationale"], additionalProperties: false,
};

export type Plan = { literatures: Literature[]; termSource: "keywords" | "mesh"; rationale: string; year: number | null; refuse: string | null; premise?: string | null };

function usageCost(res: { model: string; usage: any }): number {
  const u = res.usage;
  return costUsd(res.model, u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), u.output_tokens);
}

function textOf(res: { content: any[] }): string {
  return res.content.flatMap((b: any) => (b.type === "text" ? [b.text] : [])).join("");
}

export function parsePlan(text: string, currentYear = new Date().getFullYear()): Plan {
  const j = JSON.parse(text);
  if (typeof j.refuse === "string" && j.refuse.trim()) return { literatures: [], termSource: "keywords", rationale: String(j.rationale ?? ""), year: null, refuse: j.refuse.trim() };
  // a past year means a dated graph: only MeSH (dated descriptors) is allowed there, never present-day keywords
  const year = Number.isInteger(j.year) && j.year >= 1950 && j.year < currentYear ? j.year : null;
  const seen = new Set<string>();
  const lits = (j.literatures ?? [])
    .map((l: any) => ({ topic: String(l.topic ?? "").replace(/["()]/g, " ").replace(/\s+/g, " ").trim(), label: String(l.label ?? "").trim(), why: String(l.why ?? "").trim() }))
    .filter((l: any) => l.topic && !seen.has(l.topic.toLowerCase()) && seen.add(l.topic.toLowerCase()))
    .slice(0, MULTI.maxLits)
    .map((l: any, index: number) => ({ index, ...l, label: l.label || l.topic }));
  if (lits.length < MULTI.minLits) throw new Error(`the planner proposed ${lits.length} literature(s); at least ${MULTI.minLits} are needed`);
  const premise = typeof j.premise === "string" && j.premise.trim() ? j.premise.trim() : null;
  return { literatures: lits, termSource: year !== null || j.term_source === "mesh" ? "mesh" : "keywords", rationale: String(j.rationale ?? ""), year, refuse: null, premise };
}

// ---------------------------------------------------------------- writer

/** The verified brief's rules (core/brief.ts BRIEF_SYSTEM), aimed at answering the user's question in two sentences per path. */
export const ANSWER_SYSTEM = `You are the writer of Unlinked. You answer the user's question (given on the first line of the pack) with leads found in the scientific literature (Swanson's literature-based discovery). You receive an evidence pack: numbered paths A - B - C, each edge with the number of works that co-mention its two concepts up to a cutoff year, and a few evidence works (id, year, title, sometimes one abstract sentence).

For each path write exactly 2 sentences, in path order:
1. The lead, as an answer to the question: what B makes possible between A and C, naming B. State what the graph shows about A and C themselves, with the pack's number: if A and C are co-mentioned in some works (the pack gives how many), say they are already studied together in that many works and present B as a bridge that may explain or extend that link; if they are co-mentioned in 0 works, say that no work of the sample is indexed with both (the graph sees terms, not full texts, so never claim nobody studied them together) and present the link through B as a hypothesis suggested by the literature. Never use the count of works that co-mention A and C as the reason for the lead (no "since" or "because" before it): it is context, B is the lead. Call B a mechanism only if it is a process, pathway or molecule at work between A and C; a drug, a disease, a device or a population is a related concept that both literatures share, so say that instead.
2. Its strongest support: the counts of both edges (and their first years), or what a cited work says, quoting its title or sentence when you rely on it.

Rules, all checked by a program that replays every path in the graph database and strikes any sentence that breaks one:
- Plain English, one claim per sentence, at most ${MAX_SENTENCES} sentences in all.
- Every sentence cites its path in path_ids. Cite in work_ids the works whose title or sentence the claim relies on; only works listed under the cited path.
- Use only facts in the pack. Copy every number exactly as written in the pack; do not compute new numbers, round, or spell numbers as words.
- Name concepts exactly as in the pack. Name only the concepts of the path you cite, unless the word appears in the title or sentence of a work you cite.
- Say nothing about anything after the cutoff year. Do not present the link as an established fact.
- Do not put path ids or work ids inside the text. No dashes as punctuation (no em dash or en dash).`;

async function draftAnswer(llm: Anthropic, model: string, pack: BriefPack): Promise<{ brief: Brief | null; cost: number; model: string }> {
  const res = await llm.messages.create({
    model, max_tokens: 4000, system: ANSWER_SYSTEM,
    messages: [{ role: "user", content: renderPack(pack) }],
    output_config: { format: { type: "json_schema", schema: briefSchema(pack) } },
  } as any) as any;
  const cost = usageCost(res);
  if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return { brief: null, cost, model: res.model };
  try { return { brief: parseBrief(textOf(res)).brief, cost, model: res.model }; } catch { return { brief: null, cost, model: res.model }; }
}

/** The plan without an LLM: two topics joined by "and" (or "vs", "with"), an optional "as of <year>". */
export function keylessPlan(question: string, currentYear: number): Plan {
  let q = question.trim().replace(/[?.!]+$/, "");
  let year: number | null = null;
  const y = q.match(/\b(?:as of|in|before)\s+(1[89]\d\d|20\d\d)\b,?/i);
  if (y && Number(y[1]) >= 1950 && Number(y[1]) < currentYear) { year = Number(y[1]); q = q.replace(y[0], " ").trim(); }
  const m = q.match(/^(.+?)\s+(?:and|vs\.?|versus|with|&)\s+(.+)$/i);
  if (!m) throw new Error('Without a key there is no planner: type two topics joined by "and" (for example "fish oil and Raynaud", or "as of 1985, fish oil and Raynaud"), replay an example, or add your key under Your key.');
  const clean = (t: string) => t.replace(/[,;:]+/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ");
  const [a, c] = [clean(m[1]), clean(m[2])];
  if (!a || !c || a.toLowerCase() === c.toLowerCase()) throw new Error("Type two different topics, for example \"fish oil and Raynaud\".");
  return {
    literatures: [{ index: 0, topic: a, label: a, why: "typed by you" }, { index: 1, topic: c, label: c, why: "typed by you" }],
    termSource: year !== null ? "mesh" : "keywords", year, refuse: null,
    rationale: "No key: the two topics you typed, as they are (no planner).",
  };
}

// ---------------------------------------------------------------- the run

export async function runAgents(question: string, deps: AgentDeps, emit: Emit): Promise<void> {
  const model = deps.model ?? DEFAULT_MODEL;
  let spent = 0;
  let year = deps.currentYear;
  const start = (agent: AgentName) => emit({ type: "agent:start", agent });
  const status = (agent: AgentName, text: string) => emit({ type: "agent:status", agent, text });
  const done = (agent: AgentName, text: string) => emit({ type: "agent:done", agent, text });
  const check = () => { if (deps.signal?.aborted) throw new DOMException("stopped", "AbortError"); };
  emit({ type: "run:start", question, mode: "live", model: deps.llm ? model : null, at: new Date().toISOString() });

  // 1. Planner
  start("planner");
  let plan: Plan;
  if (!deps.llm) {
    // No key, no planner: the visitor names the two literatures ("fish oil and Raynaud", optionally "as of 1985").
    plan = keylessPlan(question, deps.currentYear);
  } else {
  status("planner", "Reading the question");
  const pres = await deps.llm.messages.create({
    model, max_tokens: 2000, system: PLAN_SYSTEM,
    messages: [{ role: "user", content: question }],
    output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
  } as any) as any;
  spent += usageCost(pres);
  if (pres.stop_reason === "refusal") throw new Error("The planner declined this question.");
  plan = parsePlan(textOf(pres), deps.currentYear);
  if (plan.refuse) throw new Error(`The planner declined: ${plan.refuse}`);
  }
  if (plan.year !== null) year = plan.year;
  emit({ type: "plan", literatures: plan.literatures, year, termSource: plan.termSource, rationale: plan.rationale });
  done("planner", `${plan.literatures.length} literatures: ${plan.literatures.map((l) => l.label).join(", ")}`);
  check();

  // 2. Researcher
  start("researcher");
  const lits = plan.literatures;
  const cap = deps.cap ?? (deps.openAlexKey ? 4000 : LIVE.cap);
  const mp = multiPlan({ topics: lits.map((l) => l.topic), year, currentYear: deps.currentYear, cap, termSource: plan.termSource, withAbstracts: true });
  const got: OAWork[][] = lits.map(() => []);
  const background: OAWork[] = [];
  const totals: number[] = lits.map(() => 0);
  let calls = 0, cost = 0;
  const url = (params: Record<string, string>) => {
    const u = new URL(LIVE.api);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    if (deps.openAlexKey) u.searchParams.set("api_key", deps.openAlexKey);
    return u.toString();
  };
  status("researcher", `Fetching ${lits.length} literatures from OpenAlex, a random sample of up to ${cap.toLocaleString("en-US")} works each`);
  await Promise.all([...lits.map((_, i) => i), "background" as const].map(async (role) => {
    for (const r of mp.requests.filter((x) => x.role === role)) {
      check();
      const body = await deps.fetchJson(url(r.params));
      calls++;
      cost += role === "background" ? 0.0001 : 0.001;
      if (role === "background") { background.push(...body.results); if (body.results.length < LIVE.perPage) break; continue; }
      if (r.kind === "count") { totals[role] = body.meta.count; continue; }
      got[role].push(...body.results);
      const works: WorkDot[] = body.results.filter((w: OAWork) => w.publication_year).map((w: OAWork) => ({ id: shortId(w.id), year: w.publication_year!, title: w.title ?? "" }));
      emit({ type: "fetch:page", lit: role, page: r.page!, works, total: totals[role] || null, calls, costUsd: Math.round(cost * 10000) / 10000 });
      if (body.results.length < LIVE.perPage) break;
    }
  }));
  const kept = lits.filter((_, i) => got[i].length >= 5);
  if (kept.length < MULTI.minLits) throw new Error(`Too few works in OpenAlex for ${lits.filter((_, i) => got[i].length < 5).map((l) => `"${l.topic}"`).join(", ")}.`);
  status("researcher", "Building the graph with the pipeline's rules (terms, co-occurrences, bridges)");
  const categories = plan.termSource === "mesh" ? await deps.categories() : {};
  const idx = lits.map((_, i) => i).filter((i) => got[i].length >= 5);
  const snap = buildMultiSnapshot({
    year, termSource: plan.termSource, categories, background, plan: mp, genericFilter: deps.method !== "v2c",
    sides: idx.map((i) => ({ topic: lits[i].topic, works: got[i], total: totals[i] || got[i].length })),
  });
  await deps.loadRows(snap.nodes, snap.rels);
  const counts = snap.manifest.counts as { works: number; terms: number; mentions: number; co_occurs: number };
  const concepts = snap.concepts.map((c, k) => ({ lit: idx[k], id: c.id, name: c.name }));
  emit({ type: "store:ready", counts, concepts });
  done("researcher", `${got.reduce((s, g) => s + g.length, 0).toLocaleString("en-US")} works fetched in ${calls} OpenAlex calls; store: ${counts.terms.toLocaleString("en-US")} concepts, ${counts.co_occurs.toLocaleString("en-US")} co-occurrence edges`);
  check();

  // 3. Analyst
  start("analyst");
  let qn = 0;
  const query = (agent: AgentName) => async (name: string, params: Record<string, unknown>) => {
    const id = `q${++qn}`;
    emit({ type: "query:start", id, agent, name, params, cypher: await deps.queryText(name) });
    const t0 = Date.now();
    const rows = await deps.runQuery(name, params);
    emit({ type: "query:rows", id, rows: rows.slice(0, 30), ms: Date.now() - t0 });
    return rows;
  };
  const aq = query("analyst");
  const pairs: { k: number; from: number; to: number; a: { id: string; name: string }; c: { id: string; name: string }; rows: QueryRow[] }[] = [];
  for (let x = 0; x < concepts.length; x++) for (let y = x + 1; y < concepts.length; y++) {
    const a = concepts[x], c = concepts[y];
    status("analyst", `Bridges between ${lits[a.lit].label} and ${lits[c.lit].label}`);
    const all = await aq(deps.method === "v2c" ? "closed-discovery" : "closed-discovery-v2d", { a: a.id, c: c.id, year });
    // A bridge that only restates one end ("thermal runaway propagation" for "thermal runaway") links nothing new.
    const ends = new Set(concepts.map((k) => k.id)); // a bridge that is itself one of the literatures is not a bridge
    const rows = all.filter((r) => !ends.has(String(r.b)) && !nearSame(String(r.name), a.name) && !nearSame(String(r.name), c.name));
    if (rows.length < all.length) status("analyst", `${all.length - rows.length} bridge(s) set aside as restating ${a.name} or ${c.name}`);
    pairs.push({ k: pairs.length, from: a.lit, to: c.lit, a: { id: a.id, name: a.name }, c: { id: c.id, name: c.name }, rows });
    check();
  }
  if (pairs.every((p) => p.rows.length === 0)) throw new Error("No bridge concept links these literatures in the sample: try other words or a broader question.");
  // Minimum evidence (same protocol, Part B): a pair is kept only if one of its bridges has >= 3 works on each side.
  const strong = (p: { rows: QueryRow[] }) => strongPair(p.rows);
  if (!pairs.some(strong)) throw new Error(`No bridge in the sample has at least ${MIN_EVIDENCE} works on each side: these fields share too little here to answer. Try other words or a broader question.`);
  for (const p of pairs) if (p.rows.length && !strong(p)) { status("analyst", `${lits[p.from].label} and ${lits[p.to].label} set aside: no bridge with ${MIN_EVIDENCE} works on each side`); p.rows = []; }

  type Pick = { pair: number; b: string; why: string };
  let picks: Pick[] | null = null;
  if (deps.llm) {
    status("analyst", "Choosing the bridges that answer the question");
    const r = await pickLeads(deps.llm, model, question, year, lits, pairs, aq).catch(() => null);
    if (r) { spent += r.cost; picks = r.picks; }
  }
  if (!picks) {
    // Deterministic analyst: the best-scored bridges, alternating between pairs.
    const queues = pairs.map((p) => p.rows.slice(0, pairs.length === 1 ? LEADS.perPair : 2).map((row) => ({ pair: p.k, b: String(row.b), why: "top score for this pair" })));
    picks = [];
    for (let round = 0; picks.length < 4 && queues.some((q) => q.length); round++) for (const q of queues) if (q.length && picks.length < 4) picks.push(q.shift()!);
  }

  // Evidence of each lead (two edge-evidence queries), then the 3D path.
  const toWork = (r: QueryRow): EvidenceWork => ({ id: r.id, year: Number(r.year), title: r.title, sentence: r.sentence ?? null });
  const leads: { pick: Pick; row: QueryRow; ab: EvidenceWork[]; bc: EvidenceWork[]; path: LeadPath }[] = [];
  for (const pick of picks) {
    const p = pairs[pick.pair];
    const row = p.rows.find((x) => x.b === pick.b)!;
    const ab = (await aq("edge-evidence", { from: p.a.id, to: pick.b, year })).map(toWork);
    const bc = (await aq("edge-evidence", { from: pick.b, to: p.c.id, year })).map(toWork);
    const path: LeadPath = {
      pathId: `L${leads.length + 1}`, from: p.from, to: p.to, a: p.a, c: p.c, bridge: { id: pick.b, name: String(row.name) },
      n_ab: Number(row.n_ab), n_bc: Number(row.n_bc), works: [...ab, ...bc].map((w) => w.id),
    };
    leads.push({ pick, row, ab, bc, path });
    emit({ type: "path:highlight", path });
  }
  const np = new Set(picks.map((x) => x.pair)).size;
  done("analyst", `${qn} Cypher ${qn === 1 ? "query" : "queries"}; ${leads.length} ${leads.length === 1 ? "lead" : "leads"} across ${np} ${np === 1 ? "pair" : "pairs"} of literatures`);
  check();

  // 4. Writer: one brief per pair that has leads.
  start("writer");
  const drafts: { pack: BriefPack; brief: Brief; ids: Record<string, string> }[] = [];
  for (const p of pairs) {
    const mine = leads.filter((l) => l.pick.pair === p.k);
    if (!mine.length) continue;
    status("writer", `Writing on ${lits[p.from].label} and ${lits[p.to].label}`);
    const bridges: BridgeInput[] = [];
    for (const l of mine) {
      const [r] = await aq("path-replay", { a: p.a.id, b: l.pick.b, c: p.c.id, year });
      bridges.push({
        b: l.pick.b, name: String(l.row.name), df_a: Number(r.df_a), df_c: Number(r.df_c), n_ac: Number(r.n_ac),
        n_ab: Number(r.n_ab), n_bc: Number(r.n_bc), first_year_ab: Number(r.first_year_ab), first_year_bc: Number(r.first_year_bc),
        works_ab: l.ab, works_bc: l.bc,
      });
    }
    const pack = buildBriefInput({ id: "live-multi", title: `Question: ${question} Literatures: ${p.a.name} (A) and ${p.c.name} (C)`, a: p.a, c: p.c }, year, bridges);
    const ids: Record<string, string> = {};
    pack.paths.forEach((pp, i) => { ids[pp.id] = mine[i].path.pathId; });
    let brief: Brief | null = null, used: string | null = null, c = 0;
    if (deps.llm) {
      const d = await draftAnswer(deps.llm, model, pack).catch(() => null);
      if (d) { c = d.cost; spent += c; brief = d.brief; used = d.model; }
    }
    brief ??= deterministicBrief(pack);
    drafts.push({ pack, brief, ids });
    emit({ type: "draft", pair: p.k, from: p.from, to: p.to, pack, brief, pathIds: ids, model: used, costUsd: Math.round(c * 1e5) / 1e5 });
  }
  done("writer", `${drafts.reduce((s, d) => s + d.brief.sentences.length, 0)} sentences, each citing its paths`);

  // 5. Critic
  start("critic");
  const crit = await critique(question, drafts, query("critic"), emit, deps.llm, model);
  spent += crit.cost;

  // 6. Answer
  emitAnswer(crit.checked, leads.map((l) => l.path), emit, spent,
    !deps.llm ? "No Anthropic key: deterministic analyst and template sentences."
      : plan.premise ? `The question asserts a claim; Unlinked does not test claims. It answered the open question "${plan.premise}": the leads show which concepts the two literatures share in a sample, and co-mention is not evidence of cause or effect.` : null);
}

/** The LLM analyst: reads the ranked bridges of every pair and selects the leads, with a tool to read evidence titles. */
async function pickLeads(llm: Anthropic, model: string, question: string, year: number, lits: Literature[], pairs: { k: number; from: number; to: number; a: { id: string; name: string }; c: { id: string; name: string }; rows: QueryRow[] }[],
  aq: (name: string, params: Record<string, unknown>) => Promise<QueryRow[]>): Promise<{ picks: { pair: number; b: string; why: string }[]; cost: number } | null> {
  const table = pairs.map((p) => [
    `Pair ${p.k}: ${lits[p.from].label} (${p.a.name}, id ${p.a.id}) and ${lits[p.to].label} (${p.c.name}, id ${p.c.id})`,
    ...(p.rows.length ? p.rows.slice(0, LEADS.perPairCandidates).map((r, i) => `  ${i + 1}. ${r.name} (id ${r.b}): ${r.n_ab} works with A, ${r.n_bc} with C, score ${Number(r.score).toPrecision(3)}`) : ["  no bridge"]),
  ].join("\n")).join("\n");
  const tools = [
    { name: "edge_evidence", description: "Titles and years of the works that co-mention two concepts (ids) in the graph.", input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] } },
    { name: "select_leads", description: `Select ${LEADS.min} to ${LEADS.max} bridges, by pair number and bridge id, that best answer the question. Only bridges listed for that pair are accepted.`, input_schema: { type: "object", properties: { leads: { type: "array", items: { type: "object", properties: { pair: { type: "integer" }, bridge_id: { type: "string" }, why: { type: "string" } }, required: ["pair", "bridge_id", "why"] } } }, required: ["leads"] } },
  ];
  const system = `You are the graph analyst of Unlinked. The question: "${question}". For each pair of literatures, the closed-discovery query returned the bridge concepts B ranked by score (B co-occurs with both literatures). Pick the bridges that best answer the question. The rank is the measured closed-discovery score: follow it, skipping only bridges that are generic words, measurements or settings (temperature, pressure, time, cooling) rather than specific mechanisms, methods or materials. Prefer pairs that include the first literature (the subject of the question). At most ${LEADS.perPair} leads per pair; 3 or 4 leads in all are best. You may read evidence titles with edge_evidence (at most 4 calls), then call select_leads once.`;
  const messages: any[] = [{ role: "user", content: table }];
  let cost = 0;
  for (let turn = 0; turn < LEADS.maxTurns; turn++) {
    const res = await llm.messages.create({ model, max_tokens: 1500, system, tools, messages } as any) as any;
    cost += usageCost(res);
    messages.push({ role: "assistant", content: res.content });
    const uses = res.content.filter((b: any) => b.type === "tool_use");
    if (!uses.length) return null;
    const results: any[] = [];
    for (const u of uses) {
      if (u.name === "edge_evidence") {
        const rows = await aq("edge-evidence", { from: u.input.from, to: u.input.to, year });
        results.push({ type: "tool_result", tool_use_id: u.id, content: rows.slice(0, 6).map((r) => `${r.year}: ${r.title}`).join("\n") || "no work" });
      } else if (u.name === "select_leads") {
        const picks: { pair: number; b: string; why: string }[] = [];
        const errors: string[] = [];
        for (const l of u.input.leads ?? []) {
          const p = pairs[l.pair];
          if (!p || !p.rows.some((r) => r.b === l.bridge_id)) { errors.push(`pair ${l.pair} has no bridge ${l.bridge_id}`); continue; }
          if (picks.filter((x) => x.pair === l.pair).length >= LEADS.perPair) continue;
          if (!picks.some((x) => x.pair === l.pair && x.b === l.bridge_id)) picks.push({ pair: l.pair, b: l.bridge_id, why: String(l.why ?? "") });
        }
        const need = Math.min(LEADS.min, pairs.reduce((n, p) => n + Math.min(LEADS.perPair, p.rows.length), 0));
        if (picks.length >= need && !errors.length) return { picks: picks.slice(0, LEADS.max), cost };
        results.push({ type: "tool_result", tool_use_id: u.id, is_error: true, content: errors.length ? errors.join("; ") : `select at least ${need} leads, at most ${LEADS.perPair} per pair` });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return null;
}

/** Replays every draft sentence in the graph, then (with a key) judges its meaning against its own sources,
 *  and emits per sentence a claim:meaning event (when judged) and a claim:verified or claim:struck event. */
async function critique(question: string, drafts: { pack: BriefPack; brief: Brief; ids: Record<string, string> }[], runQuery: (name: string, params: Record<string, unknown>) => Promise<QueryRow[]>, emit: Emit, llm: Anthropic | null, model: string): Promise<{ checked: CheckedClaims; cost: number }> {
  const verified: VerifiedBrief[] = [];
  for (const d of drafts) verified.push(await verifyBrief(d.brief, d.pack, runQuery));
  let meanings: (Meaning | null)[] = [];
  let cost = 0;
  if (llm) {
    emit({ type: "agent:status", agent: "critic", text: "Reading each sentence against its own sources" });
    const r = await judgeMeaning(llm, model, question, meaningItems(drafts.map((d, k) => ({ pack: d.pack, sentences: verified[k].sentences })))).catch(() => null);
    if (r) { meanings = r.verdicts; cost = r.cost; }
  }
  const checked = combineClaims(drafts, verified, meanings);
  for (const c of checked.claims) emit(c);
  const all = checked.sentences;
  const judged = all.filter((s) => s.meaning).length;
  const contra = all.filter((s) => s.meaning?.verdict === "contradicted").length;
  emit({ type: "agent:done", agent: "critic", text: `${all.filter((s) => s.status === "verified").length} of ${all.length} sentences hold in the graph; ${all.filter((s) => s.status === "struck").length} struck${judged ? `; meaning read against the sources: ${all.filter((s) => s.meaning?.verdict === "supported").length} supported, ${contra} contradicted` : ""}` });
  return { checked, cost };
}

/** The mechanical verdicts and the meaning verdicts (by global sentence index) into claim events and answer sentences. */
function combineClaims(drafts: { ids: Record<string, string> }[], verified: VerifiedBrief[], meanings: (Meaning | null | undefined)[]): CheckedClaims {
  const claims: AgentEvent[] = [];
  const sentences: CheckedClaims["sentences"] = [];
  verified.forEach((v, k) => v.sentences.forEach((s) => {
    const index = sentences.length;
    const pathIds = s.path_ids.map((p) => drafts[k].ids[p] ?? p);
    const m = meanings[index] ?? null;
    const contradicted = MEANING_STRIKES && m?.verdict === "contradicted";
    const status: "verified" | "struck" = s.status === "verified" && !contradicted ? "verified" : "struck";
    const reasons = contradicted ? [...s.reasons, contradictionReason(m!)] : s.reasons;
    sentences.push({ text: s.text, pathIds, status, reasons, ...(m ? { meaning: m } : {}) });
    if (m) claims.push({ type: "claim:meaning", index, text: s.text, verdict: m.verdict, reason: m.reason, workIds: m.workIds });
    claims.push(status === "verified" ? { type: "claim:verified", index, text: s.text, pathIds } : { type: "claim:struck", index, text: s.text, pathIds, reasons });
  }));
  return { claims, sentences };
}

function emitAnswer(checked: CheckedClaims, paths: LeadPath[], emit: Emit, spent: number, notice: string | null) {
  emit({ type: "answer", sentences: checked.sentences, paths, notice, costUsd: Math.round(spent * 1e5) / 1e5 });
}

// ---------------------------------------------------------------- replay

/**
 * Plays a recorded run without any key. The store is rebuilt from the recorded rows, every recorded
 * query is executed again on it (its rows on screen come from this replay, not from the recording),
 * and the critic re-verifies the recorded drafts live.
 */
export async function replayAgents(trace: Trace, rows: { nodes: Record<string, unknown>[]; rels: Record<string, unknown>[] },
  deps: Pick<AgentDeps, "runQuery" | "loadRows" | "signal">, emit: Emit, opts: { speed?: number; maxGapMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<void> {
  const speed = opts.speed ?? 1;
  const maxGap = opts.maxGapMs ?? 1400;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let loaded: Promise<void> | null = null;
  const drafts: { pack: BriefPack; brief: Brief; ids: Record<string, string> }[] = [];
  let live: CheckedClaims | null = null;
  let paths: LeadPath[] = [];
  // Meaning verdicts need an LLM: a replay shows the recorded ones (the mechanical checks are re-run live).
  const recordedMeaning: Meaning[] = [];
  for (const e of trace.events) if (e.type === "claim:meaning") recordedMeaning[e.index] = { verdict: e.verdict, reason: e.reason, workIds: e.workIds };
  const shown = new Set<number>();
  for (let i = 0; i < trace.events.length; i++) {
    if (deps.signal?.aborted) throw new DOMException("stopped", "AbortError");
    const e = trace.events[i];
    const gap = i ? Math.min(maxGap, trace.times[i] - trace.times[i - 1]) / speed : 0;
    if (gap > 0) await sleep(gap);
    switch (e.type) {
      case "run:start": emit({ ...e, mode: "replay" }); break;
      case "store:ready":
        loaded ??= deps.loadRows(rows.nodes, rows.rels);
        await loaded;
        emit(e);
        break;
      case "query:start": {
        await (loaded ??= deps.loadRows(rows.nodes, rows.rels));
        emit(e);
        const t0 = Date.now();
        const got = await deps.runQuery(e.name, e.params);
        emit({ type: "query:rows", id: e.id, rows: got.slice(0, 30), ms: Date.now() - t0 });
        break;
      }
      case "query:rows": break; // replaced by the live rows above
      case "path:highlight": paths.push(e.path); emit(e); break;
      case "draft": drafts.push({ pack: e.pack, brief: e.brief, ids: e.pathIds }); emit(e); break;
      case "claim:meaning": case "claim:verified": case "claim:struck": {
        // the first event of a sentence emits all of that sentence's live events (meaning, then the verdict)
        live ??= await liveClaims(drafts, deps.runQuery, recordedMeaning);
        if (shown.has(e.index)) break;
        shown.add(e.index);
        for (const c of live.claims) if ((c as { index?: number }).index === e.index) emit(c);
        break;
      }
      case "answer": {
        live ??= await liveClaims(drafts, deps.runQuery, recordedMeaning);
        emit({ ...e, sentences: live.sentences, paths: paths.length ? paths : e.paths, notice: e.notice });
        break;
      }
      default: emit(e);
    }
  }
}

type CheckedClaims = { claims: AgentEvent[]; sentences: { text: string; pathIds: string[]; status: "verified" | "struck"; reasons: string[]; meaning?: Meaning }[] };

async function liveClaims(drafts: { pack: BriefPack; brief: Brief; ids: Record<string, string> }[], runQuery: (name: string, params: Record<string, unknown>) => Promise<QueryRow[]>, meanings: (Meaning | undefined)[]): Promise<CheckedClaims> {
  const verified: VerifiedBrief[] = [];
  for (const d of drafts) verified.push(await verifyBrief(d.brief, d.pack, runQuery));
  return combineClaims(drafts, verified, meanings);
}
