// The agents demo without its page: it runs a question (a recorded run replayed keyless, or live with the
// visitor's key), keeps the run state, drives the graph view, and calls back after every agent event; the page
// (page.ts) draws from that state. Every count shown comes from an event; struck sentences and the critic's
// meaning verdicts are part of the state, never dropped. ?fixture=1 plays the development fixture
// (web/src/ask-fixture.ts), labelled as such, the one trace with a struck sentence.
import { Bus, type AgentEvent, type AgentName, type LeadPath, type Literature, type Trace } from "../agent/events.ts";
import { makeView, type GraphView, type PathState } from "../graph3d/index.ts";
import { nearSame } from "../../../core/near-same.ts";
import { exampleRank, EXAMPLES } from "../examples.ts";

const BASE = import.meta.env.BASE_URL;
const KEY = "unlinked.anthropic_key";
const OA_KEY = "unlinked.openalex_key";
export const params = new URLSearchParams(location.search);
export const CAPTURE_T = params.has("t") ? parseFloat(params.get("t")!) : null;
export const FIXTURE = params.get("fixture") === "1";
const RELOADED = "unlinked.reloaded", PENDING = "unlinked.pending"; // one reload after a redeploy (sessionStorage)
const SPEED = params.has("speed") ? Math.max(0.1, parseFloat(params.get("speed")!)) : 1;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (n: number) => n.toLocaleString("en-US");

export const AGENTS: { id: AgentName; name: string; role: string }[] = [
  { id: "planner", name: "Planner", role: "Splits the question into literatures and OpenAlex searches" },
  { id: "researcher", name: "Researcher", role: "Fetches the works from OpenAlex and builds the Relate store" },
  { id: "analyst", name: "Analyst", role: "Runs named Cypher queries on the graph" },
  { id: "writer", name: "Writer", role: "Writes the leads, each sentence citing a path" },
  { id: "critic", name: "Critic", role: "Replays every claim in the graph" },
];

export type Meaning = { verdict: "supported" | "contradicted" | "not_addressed"; reason: string; workIds?: string[] };
export const MEANING_LABEL: Record<Meaning["verdict"], string> = { supported: "Sources support it", contradicted: "A source says the opposite", not_addressed: "Sources do not address it" };
/** "4 supported, 2 not addressed", or "" when the run has no meaning verdicts. */
export function meaningSummary(ms: (Meaning | undefined)[]) {
  const got = ms.filter((m): m is Meaning => !!m);
  if (!got.length) return "";
  const n = (v: Meaning["verdict"]) => got.filter((m) => m.verdict === v).length;
  return [n("supported") && `${n("supported")} supported`, n("not_addressed") && `${n("not_addressed")} not addressed`, n("contradicted") && `${n("contradicted")} contradicted`].filter(Boolean).join(", ");
}

export type Sentence = { index: number; text: string; pathIds: string[]; status: "verified" | "struck"; reasons: string[]; meaning?: Meaning };
export type Lead = {
  /** 0-based, in the answer's order (concordances first). */
  n: number;
  pathId: string;
  bridge: string;
  concordance: boolean;
  paths: LeadPath[];
  sentences: Sentence[];
  status: "verified" | "struck" | "partly";
  struck: number;
  meaning: string;
  /** True when the bridge is one Swanson published for this pair of literatures (swanson-bridges.json). */
  swanson: boolean;
};
export type Query = { id: string; agent: AgentName; name: string; params: Record<string, unknown>; cypher: string; rows?: number; ms?: number };
export type Ranked = { name: string; rows: { name: string; picked: boolean; swanson: boolean }[]; anyPicked: boolean; known: boolean };
export type AgentState = { state: "idle" | "now" | "done" | "error" | "stop"; text: string };
export type RunState = {
  question: string;
  replaying: boolean;
  model: string | null;
  lits: Literature[];
  rationale: string;
  year: number | null;
  litWorks: number[];
  litTotal: (number | null)[];
  store: { works: number; terms: number; co_occurs: number } | null;
  concepts: { lit: number; id: string; name: string }[];
  agents: Record<AgentName, AgentState>;
  current: AgentName | null;
  queries: Query[];
  claims: Sentence[];
  gaps: { from: number; to: number; n: number }[];
  answer: null | { leads: Lead[]; total: number; ok: number; meaning: string; notice: string | null; costUsd: number; ranked: Ranked[] };
  /** A run that stopped, or guidance (no key, planner declined): text for the page. */
  message: null | { kind: "error" | "guide"; text: string };
  running: boolean;
  works: number;
};

export type Recorded = { slug: string; question: string; line: string };

function blank(): RunState {
  const agents = Object.fromEntries(AGENTS.map((a) => [a.id, { state: "idle", text: "" }])) as Record<AgentName, AgentState>;
  return { question: "", replaying: false, model: null, lits: [], rationale: "", year: null, litWorks: [], litTotal: [], store: null, concepts: [], agents, current: null, queries: [], claims: [], gaps: [], answer: null, message: null, running: false, works: 0 };
}

export type Engine = {
  state: RunState;
  view: GraphView;
  ask(q: string): Promise<void>;
  examples(): Promise<Recorded[]>;
  focus(pathId: string | null): void;
  hover(pathId: string | null): void;
  pathCypher(lead: Lead): Promise<string>;
  /** A critic's or writer's text with raw OpenAlex ids (W2053732677) replaced by the work's short title and year. */
  readable(text: string): string;
  /** Stops the run under way (its events stop; the page decides where to go). */
  cancel(): void;
  key: { get(): string | null; openalex(): string | null; set(anthropic: string, openalex: string): void; forget(): void; mode(): string };
  warm(): void;
  litName(i: number): string;
  pending: string | null;
};

/** Agent lines as recorded, singular counts read as such; on a replay the researcher's fetch says when it happened. */
/** MeSH headings are inverted ("Fatty Acids, Nonesterified"): every place the page names a term reads it in natural
 *  order ("Nonesterified Fatty Acids"). Display only: ids, queries and the writer's sentences keep the heading. */
export function natural(name: string, id = "mesh:"): string {
  const inv = /^([^,]+), ([^,]+)$/.exec(name);
  return inv && id.startsWith("mesh:") ? `${inv[2]} ${inv[1]}` : name;
}
/** A path for the graph's labels: the literatures named as the question names them, the bridge in natural order. */
const shown = (p: LeadPath, lit: (i: number) => string): LeadPath => ({
  ...p, a: { ...p.a, name: lit(p.from) }, c: { ...p.c, name: lit(p.to) }, bridge: { ...p.bridge, name: natural(p.bridge.name, p.bridge.id) },
  spokes: p.spokes?.map((k) => ({ ...k, term: { ...k.term, name: lit(k.lit) } })),
});

function agentText(id: AgentName, text: string, replaying: boolean, works: number) {
  let t = text.replace(/\b1 (lead|pair|literature|work|sentence|concept|call|edge)s\b/g, "1 $1").replace(/\b1 Cypher queries\b/g, "1 Cypher query");
  if (replaying && id === "researcher") t = t.replace(/^([\d,]+) works fetched in /, "Fetched when the run was recorded: $1 works in ")
    .replace(/^Fetching (\d+) literatures from OpenAlex/, "Replaying the fetch of $1 literatures from OpenAlex, as recorded");
  // the researcher counts each literature's works; a work found by two searches is one dot: say both
  if (id === "researcher" && works) t = t.replace(/([\d,]+) works/, (m, n: string) => Number(n.replace(/,/g, "")) > works ? `${m} (${fmt(works)} distinct)` : m);
  return t;
}

export function createEngine(o: { canvas: HTMLCanvasElement; overlay: HTMLElement; flat?: boolean; onEvent: (e: AgentEvent | { type: "reset" } | { type: "ended" }, s: RunState) => void }): Engine {
  const view = makeView(o.canvas, o.overlay, { capture: CAPTURE_T !== null, flat: o.flat ?? params.get("flat") === "1" });
  document.body.classList.add(view.kind === "webgl" ? "gl" : "flat");
  let s = blank();
  const replays = new Map<string, { a: string; c: string }>();
  const rankedQ = new Map<string, { name: string; a: string; c: string; rows: { b: string; name: string }[] }>();
  const paths = new Map<string, LeadPath>();
  const verified = new Set<string>(), struckP = new Set<string>();
  const meanings = new Map<number, Meaning>();
  const titles = new Map<string, { title: string; year: number }>();
  let swanson: { a: string; c: string; bridges: { label: string; mesh: string[] }[] }[] = [];
  fetch(`${BASE}swanson-bridges.json`).then((r) => (r.ok ? r.json() : [])).then((x) => { swanson = x; }).catch(() => {});
  const pathState = (id: string): PathState => (verified.has(id) ? "verified" : struckP.has(id) ? "struck" : "found");
  const litName = (i: number) => s.lits[i]?.label ?? `Literature ${i + 1}`;

  function reset() {
    s = blank(); eng.state = s;
    replays.clear(); rankedQ.clear(); paths.clear(); verified.clear(); struckP.clear(); meanings.clear();
    view.clear();
    o.onEvent({ type: "reset" }, s);
  }

  function ranked(picked: LeadPath[]): Ranked[] {
    const ids = new Set(picked.map((p) => p.bridge.id));
    const ends = new Map(s.concepts.map((k) => [k.id, k.name]));
    return [...rankedQ.values()].map(({ name, a, c, rows }) => {
      const top = rows.filter((r) => !ends.has(r.b) && !nearSame(r.name, ends.get(a) ?? "") && !nearSame(r.name, ends.get(c) ?? "")).slice(0, 5);
      const known = swanson.find((k) => (k.a === a && k.c === c) || (k.a === c && k.c === a));
      const out = top.map((r) => ({ name: natural(r.name, r.b), picked: ids.has(r.b), swanson: !!known?.bridges.some((bc) => bc.mesh.includes(r.name.toLowerCase())) }));
      return { name, rows: out, anyPicked: out.some((r) => r.picked), known: !!known };
    }).filter((r) => r.rows.length);
  }

  /** Is this path's bridge one of the bridges Swanson published for its two literatures (either order)? */
  const published = (p: LeadPath | undefined) => {
    if (!p) return false;
    const known = swanson.find((k) => (k.a === p.a.id && k.c === p.c.id) || (k.a === p.c.id && k.c === p.a.id));
    return !!known?.bridges.some((bc) => bc.mesh.includes(p.bridge.name.toLowerCase()));
  };

  function answer(e: Extract<AgentEvent, { type: "answer" }>) {
    for (const p of e.paths) if (!paths.has(p.pathId)) { paths.set(p.pathId, p); view.addPath(shown(p, litName)); view.setPathState(p.pathId, pathState(p.pathId)); }
    const sentences: Sentence[] = e.sentences.map((sn, i) => ({ index: i, text: sn.text, pathIds: sn.pathIds, status: sn.status, reasons: sn.reasons, meaning: (sn as { meaning?: Meaning }).meaning ?? meanings.get(i) }));
    const groups: { key: string; ss: Sentence[] }[] = [];
    for (const sn of sentences) {
      const key = sn.pathIds[0] ?? `s${groups.length}`;
      const g = groups.find((x) => x.key === key);
      if (g) g.ss.push(sn); else groups.push({ key, ss: [sn] });
    }
    const leads: Lead[] = groups.map((g, n) => {
      const ids = [...new Set(g.ss.flatMap((sn) => sn.pathIds))];
      const ps = ids.map((id) => paths.get(id)).filter((p): p is LeadPath => !!p);
      const bad = g.ss.filter((sn) => sn.status === "struck").length;
      return {
        n, pathId: ps[0]?.pathId ?? "", bridge: ps[0] ? natural(ps[0].bridge.name, ps[0].bridge.id) : ids.join(", "), concordance: ps[0]?.kind === "concordance", paths: ps, sentences: g.ss,
        status: bad === 0 ? "verified" : bad === g.ss.length ? "struck" : "partly", struck: bad, meaning: meaningSummary(g.ss.map((x) => x.meaning)), swanson: published(ps[0]),
      };
    });
    s.answer = { leads, total: sentences.length, ok: sentences.filter((x) => x.status === "verified").length, meaning: meaningSummary(sentences.map((x) => x.meaning)), notice: e.notice, costUsd: e.costUsd, ranked: ranked(e.paths) };
  }

  function handle(e: AgentEvent) {
    switch (e.type) {
      case "run:start": sessionStorage.removeItem(RELOADED); s.question = e.question; s.model = e.model; s.running = true; break;
      case "agent:start": for (const a of Object.values(s.agents)) if (a.state === "now") a.state = "done"; s.agents[e.agent].state = "now"; s.current = e.agent; break;
      case "agent:status": s.agents[e.agent].text = agentText(e.agent, e.text, s.replaying, s.works); break;
      case "agent:done": s.agents[e.agent] = { state: "done", text: agentText(e.agent, e.text, s.replaying, s.works) }; break;
      case "plan":
        s.lits = e.literatures.slice().sort((a, b) => a.index - b.index);
        s.year = e.year; s.rationale = e.rationale;
        s.litWorks = s.lits.map(() => 0); s.litTotal = s.lits.map(() => null);
        view.plan(s.lits.map((l) => ({ label: l.label, why: l.why })));
        break;
      case "fetch:page":
        for (const w of e.works) titles.set(w.id.replace(/^.*\//, ""), { title: w.title, year: w.year });
        view.addWorks(e.lit, e.works);
        s.litWorks[e.lit] = (s.litWorks[e.lit] ?? 0) + e.works.length;
        if (e.total != null) s.litTotal[e.lit] = e.total;
        s.works = view.model.works.size;
        break;
      case "store:ready": s.store = e.counts; s.concepts = e.concepts; break;
      case "query:start":
        s.queries.push({ id: e.id, agent: e.agent, name: e.name, params: e.params, cypher: e.cypher });
        if (e.agent === "analyst" && e.name.startsWith("closed-discovery")) rankedQ.set(e.id, { name: e.name, a: String(e.params.a), c: String(e.params.c), rows: [] });
        if (e.name === "path-replay") replays.set(e.id, { a: String(e.params.a), c: String(e.params.c) });
        break;
      case "query:rows": {
        const rk = rankedQ.get(e.id);
        if (rk) rk.rows = e.rows.map((r) => ({ b: String(r.b), name: String(r.name) }));
        const q = s.queries.find((x) => x.id === e.id);
        if (q) { q.rows = e.rows.length; q.ms = e.ms; }
        // the gap: works of this sample that name both literatures, from the path-replay rows (n_ac)
        const rp = replays.get(e.id), n = Number(e.rows[0]?.n_ac);
        if (rp && Number.isFinite(n)) {
          const lit = (t: string) => s.concepts.find((k) => k.id === t)?.lit;
          const from = lit(rp.a), to = lit(rp.c);
          if (from !== undefined && to !== undefined && !s.gaps.some((g) => g.from === from && g.to === to)) {
            s.gaps.push({ from, to, n });
            const works = `${fmt(n)} ${n === 1 ? "work" : "works"}`;
            view.gap(from, to, n, `${n === 0 ? "No work" : works} in this sample ${n === 1 || n === 0 ? "names" : "name"} both${s.year ? `, up to ${s.year}` : ""}`);
          }
        }
        break;
      }
      case "path:highlight": paths.set(e.path.pathId, e.path); view.addPath(shown(e.path, litName)); view.setPathState(e.path.pathId, pathState(e.path.pathId)); break;
      case "claim:meaning": meanings.set(e.index, { verdict: e.verdict, reason: e.reason, workIds: e.workIds }); break;
      case "claim:verified":
      case "claim:struck": {
        for (const id of e.pathIds) (e.type === "claim:verified" ? verified : struckP).add(id);
        for (const id of e.pathIds) view.setPathState(id, pathState(id));
        s.claims = s.claims.filter((c) => c.index !== e.index);
        s.claims.push({ index: e.index, text: e.text, pathIds: e.pathIds, status: e.type === "claim:verified" ? "verified" : "struck", reasons: e.type === "claim:struck" ? e.reasons : [], meaning: meanings.get(e.index) });
        s.claims.sort((a, b) => a.index - b.index);
        break;
      }
      case "answer": answer(e); break;
      case "error": if (e.agent) s.agents[e.agent] = { state: "error", text: e.message }; s.message = { kind: "error", text: `${e.agent ? `${e.agent}: ` : ""}${e.message}` }; break;
      default: break;
    }
    o.onEvent(e, s);
  }
  const bus = new Bus();
  bus.on(handle);

  // recorded runs shipped with the site
  let recorded: Promise<Recorded[]> | null = null;
  const examples = () => (recorded ??= fetch(`${BASE}traces.json`).then((r) => (r.ok ? (r.json() as Promise<{ slug: string; question: string }[]>) : []))
    .catch(() => [] as { slug: string; question: string }[])
    .then((list) => list.slice().sort((a, b) => exampleRank(a.slug) - exampleRank(b.slug)).map((x) => ({ ...x, line: EXAMPLES[x.slug] ?? "" }))));
  const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");
  const loadOrchestrator = () => import("../agent/orchestrator.ts");
  let ctl: AbortController | null = null;

  async function ask(question: string) {
    ctl?.abort();
    ctl = new AbortController();
    const signal = ctl.signal;
    bus.reset();
    reset();
    s.question = question; s.running = true;
    try {
      if (FIXTURE) {
        const { fixtureTrace } = await import("../ask-fixture.ts");
        s.replaying = true;
        const tr = fixtureTrace(), t0 = performance.now();
        for (let i = 0; i < tr.events.length && !signal.aborted; i++) {
          const wait = tr.times[i] / SPEED - (performance.now() - t0);
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          if (!signal.aborted) bus.emit(tr.events[i]);
        }
        s.running = false; o.onEvent({ type: "ended" }, s);
        return;
      }
      const rec = (await examples()).find((r) => norm(r.question) === norm(question));
      if (!rec) { await (await loadOrchestrator()).runQuestion({ question, apiKey: key.get(), bus, signal }); }
      else { s.replaying = true; await (await loadOrchestrator()).replayRecorded(rec.slug, bus, { speed: SPEED, signal }); }
    } catch (err) {
      if (signal.aborted) return;
      const msg = err instanceof Error ? err.message : String(err);
      // a tab opened before a redeploy asks for a code chunk that no longer exists: reload once, then ask again
      if (/dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg) && !sessionStorage.getItem(RELOADED)) {
        sessionStorage.setItem(RELOADED, "1");
        sessionStorage.setItem(PENDING, question);
        location.reload();
        return;
      }
      for (const a of Object.values(s.agents)) if (a.state === "now") a.state = "stop";
      if (!key.get() && !s.lits.length && !s.replaying) { for (const a of Object.values(s.agents)) a.state = "idle"; s.message = { kind: "guide", text: msg }; }
      else if (!s.answer) s.message = /^The planner declined|^OpenAlex limits|^OpenAlex refused|^No bridge/.test(msg) ? { kind: "guide", text: msg } : { kind: "error", text: `The run stopped: ${msg}` };
    }
    if (signal.aborted) return;
    s.running = false;
    for (const a of Object.values(s.agents)) if (a.state === "now") a.state = "done";
    o.onEvent({ type: "ended" }, s);
  }

  const key = {
    get: () => localStorage.getItem(KEY) || null,
    openalex: () => localStorage.getItem(OA_KEY) || null,
    set(anthropic: string, openalex: string) { if (anthropic.trim()) localStorage.setItem(KEY, anthropic.trim()); if (openalex.trim()) localStorage.setItem(OA_KEY, openalex.trim()); },
    forget() { localStorage.removeItem(KEY); localStorage.removeItem(OA_KEY); },
    mode: () => (localStorage.getItem(KEY) ? "Your Anthropic key is set: questions run live, from this tab." : "No Anthropic key: the examples replay recorded runs; two topics joined by \"and\" run live. With your key: ask anything."),
  };

  let pathReplay: Promise<string> | null = null;
  async function pathCypher(lead: Lead) {
    const conc = lead.concordance;
    const file = conc ? "concordance-replay" : "path-replay";
    pathReplay = fetch(`${BASE}queries/${file}.cypher`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    const cy = (await pathReplay).split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    const head = lead.paths.map((p) => conc && p.spokes
      ? `// ${p.pathId}: params ${JSON.stringify({ b: p.bridge.id, lits: p.spokes.map((k) => k.term.id), year: s.year })}`
      : `// ${p.pathId}: params ${JSON.stringify({ a: p.a.id, b: p.bridge.id, c: p.c.id, year: s.year })}`).join("\n");
    return `${head}\n${cy}`;
  }

  let warmed = false;
  function warm() {
    if (warmed || CAPTURE_T !== null) return;
    warmed = true;
    void loadOrchestrator().then(() => import("../client.ts")).then((c) => c.warmUp()).catch(() => { warmed = false; });
  }
  addEventListener("load", () => setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(() => warm()) : warm()), 1200));

  /** A question to ask once the page is ready: one kept across a reload after a redeploy. */
  const pending = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  const readable = (text: string) => text.replace(/\b(W\d{6,})\b/g, (id: string) => {
    const w = titles.get(id);
    if (!w) return "a cited work";
    const words = w.title.split(/\s+/);
    return `"${words.slice(0, 6).join(" ")}${words.length > 6 ? "..." : ""}" (${w.year})`;
  });
  const eng: Engine = { readable, state: s, view, ask, examples, cancel: () => { ctl?.abort(); ctl = null; s.running = false; }, focus: (id) => view.focus(id), hover: (id) => view.hover(id), pathCypher, key, warm, litName, pending };

  // capture aid: ?q=<example index>&t=<seconds> applies the recorded events up to t at once and pins the frame
  if (CAPTURE_T !== null) void (async () => {
    let trace: Trace;
    if (FIXTURE) trace = (await import("../ask-fixture.ts")).fixtureTrace();
    else {
      const list = await examples();
      const ex = list[Number(params.get("q") ?? 0)] ?? list[0];
      if (!ex) return;
      trace = await fetch(`${BASE}traces/${ex.slug}/trace.json`).then((r) => r.json() as Promise<Trace>);
    }
    reset();
    s.replaying = true; s.question = trace.question;
    trace.events.forEach((e, i) => { if (trace.times[i] <= CAPTURE_T * 1000) bus.emit(e); });
    if (trace.times[trace.times.length - 1] <= CAPTURE_T * 1000) { s.running = false; o.onEvent({ type: "ended" }, s); }
    view.settle();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    view.pin();
  })();
  return eng;
}
