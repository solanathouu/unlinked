// The agents demo page (/ask/): one question, five agents working in view, a 3D graph of the works they
// fetch, the Cypher they run, the critic's verdicts and the answer. The page only draws AgentEvents
// (web/src/agent/events.ts): a live run with the user's key, or a recorded run replayed without one.
// Nothing on screen is typed by hand: every count comes from an event.
import { Bus, type AgentEvent, type AgentName, type LeadPath, type Literature, type Trace } from "./agent/events.ts";
import { makeView, type GraphView, type PathState } from "./graph3d/index.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BASE = import.meta.env.BASE_URL;
const KEY = "unlinked.anthropic_key";
const OA_KEY = "unlinked.openalex_key"; // read by the orchestrator (and by the app's live mode)
const params = new URLSearchParams(location.search);
const FIXTURE = params.get("fixture") === "1";
const CAPTURE_T = params.has("t") ? parseFloat(params.get("t")!) : null;
const SPEED = params.has("speed") ? Math.max(0.1, parseFloat(params.get("speed")!)) : 1;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString("en-US");

const AGENTS: { id: AgentName; name: string; role: string }[] = [
  { id: "planner", name: "Planner", role: "Splits the question into literatures and OpenAlex searches" },
  { id: "researcher", name: "Researcher", role: "Fetches the works from OpenAlex and builds the Relate store" },
  { id: "analyst", name: "Analyst", role: "Runs named Cypher queries on the graph" },
  { id: "writer", name: "Writer", role: "Writes the leads, each sentence citing a path" },
  { id: "critic", name: "Critic", role: "Replays every claim in the graph" },
];

// ---------------------------------------------------------------------------------------------------------
// Agent column
const rows = new Map<AgentName, { el: HTMLElement; em: HTMLElement; plan: HTMLElement }>();
for (const a of AGENTS) {
  const el = document.createElement("article");
  el.className = "ag";
  el.innerHTML = `<img class="av" src="${BASE}img/r-${a.id}.webp" alt="" width="112" height="112"><div class="tx"><h2>${a.name}</h2><small>${a.role}</small><em aria-live="polite"></em><div class="plan" hidden></div></div>`;
  $("agents").appendChild(el);
  rows.set(a.id, { el, em: el.querySelector("em")!, plan: el.querySelector(".plan")! });
}
function agentState(id: AgentName, s: "start" | "done" | "error", text?: string) {
  const r = rows.get(id);
  if (!r) return;
  if (s === "start") for (const o of rows.values()) o.el.classList.remove("now");
  r.el.classList.toggle("now", s === "start");
  r.el.classList.add("on");
  r.el.classList.toggle("done", s === "done");
  r.el.classList.toggle("err", s === "error");
  if (text !== undefined) r.em.textContent = text;
}

// ---------------------------------------------------------------------------------------------------------
// Graph
const view: GraphView = makeView($<HTMLCanvasElement>("c"), $("ov"), { capture: CAPTURE_T !== null, flat: params.get("flat") === "1" });
document.body.classList.add(view.kind === "webgl" ? "gl" : "flat");
const desktop = matchMedia("(min-width: 901px)");
function insets() {
  const ans = $("answer"), log = $("log"), leg = $("legend");
  view.setInsets(desktop.matches && !ans.hidden ? ans.offsetWidth + 24 : 0, desktop.matches && !log.hidden ? Math.round(log.offsetHeight * 0.55) : 0,
    !desktop.matches && !leg.hidden ? leg.offsetHeight + 8 : 0); // on a phone the legend sits over the top of the graph
}
desktop.addEventListener("change", insets);
new ResizeObserver(insets).observe($("stage"));
new ResizeObserver(insets).observe($("legend"));

// ---------------------------------------------------------------------------------------------------------
// Run state (reset at each question)
let lits: Literature[] = [];
let year: number | null = null;
let litWorks: number[] = [], litTotal: (number | null)[] = [];
let store: { works: number; terms: number; co_occurs: number } | null = null;
let concepts: { lit: number; name: string }[] = [];
const queries = new Map<string, HTMLElement>();
const paths = new Map<string, LeadPath>();
const verified = new Set<string>(), struck = new Set<string>();
let claims: { index: number; text: string; status: "verified" | "struck"; reasons: string[]; pathIds: string[] }[] = [];
let answered = false;
let pathReplay: Promise<string> | null = null;
/** True while a recorded run is played back (its run:start still says how it was recorded). */
let replaying = false;

function reset() {
  lits = []; year = null; litWorks = []; litTotal = []; store = null; concepts = [];
  queries.clear(); paths.clear(); verified.clear(); struck.clear(); claims = []; answered = false;
  for (const r of rows.values()) { r.el.className = "ag"; r.em.textContent = ""; r.plan.hidden = true; r.plan.innerHTML = ""; }
  $("loglist").innerHTML = ""; $("logcount").textContent = "";
  $("log").hidden = true; $("answer").hidden = true; $("answer").innerHTML = "";
  $("legend").hidden = true; $("tag").hidden = true;
  view.clear();
  insets();
}

const pathState = (id: string): PathState => (verified.has(id) ? "verified" : struck.has(id) ? "struck" : "found");
const litName = (i: number) => lits[i]?.label ?? `Literature ${i + 1}`;

function legend() {
  // per literature: works fetched (and how many OpenAlex holds), in the planner's list
  for (const [i, el] of rows.get("planner")!.plan.querySelectorAll<HTMLElement>(".cnt").entries()) {
    el.textContent = litWorks[i] ? `${fmt(litWorks[i])}${litTotal[i] != null ? ` of ${fmt(litTotal[i]!)}` : ""}` : "";
  }
  const el = $("legend");
  const total = litWorks.reduce((s, n) => s + n, 0);
  el.hidden = total === 0;
  el.innerHTML = (total ? `<p class="on-graph"><b>${fmt(view.model.works.size)}</b> works on the graph${year ? `, as of ${year}` : ""}</p>` : "")
    + (store ? `<p>Relate store: ${fmt(store.works)} evidence works, ${fmt(store.terms)} terms, ${fmt(store.co_occurs)} co-occurrence edges</p>` : "")
    + (concepts.length ? `<p>Terms: ${concepts.map((c) => `<span class="ink${c.lit}">${esc(c.name)}</span>`).join(", ")}</p>` : "");
}

const compact = (cy: string) => cy.split("\n").filter((l) => !l.trim().startsWith("//")).join(" ").replace(/\s+/g, " ").trim();

function logQuery(e: Extract<AgentEvent, { type: "query:start" }>) {
  const li = document.createElement("li");
  li.className = "running";
  li.innerHTML = `<div class="qh"><i class="who">${esc(e.agent)}</i><b>${esc(e.name)}</b><span class="pr">${esc(JSON.stringify(e.params))}</span><span class="st">running</span></div><button class="cy" type="button" aria-expanded="false" title="Show the whole query">${esc(compact(e.cypher))}</button>`;
  li.querySelector("button")!.addEventListener("click", (ev) => {
    const b = ev.currentTarget as HTMLElement;
    const open = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(open));
    b.textContent = open ? e.cypher.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n") : compact(e.cypher);
  });
  $("loglist").appendChild(li);
  queries.set(e.id, li);
  $("log").hidden = false;
  $("logcount").textContent = `${queries.size} ${queries.size === 1 ? "query" : "queries"}, analyst and critic`;
  const list = $("loglist");
  list.scrollTop = list.scrollHeight;
  insets();
}

// ---------------------------------------------------------------------------------------------------------
// Critic's desk, then the answer
function renderClaims() {
  if (answered) return;
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<h2>Critic's desk</h2><ol class="claims">${claims.map((c) => `<li class="${c.status}"><span class="stamp">${c.status === "verified" ? "Holds" : "Struck"}</span><p>${esc(c.text)}</p>${c.reasons.length ? `<ul class="why">${c.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ol>`;
  insets();
}

function pathLine(p: LeadPath) {
  return `<div class="pp"><span class="ink${p.from}">${esc(p.a.name)}</span> &rarr; <b>${esc(p.bridge.name)}</b> &rarr; <span class="ink${p.to}">${esc(p.c.name)}</span></div>`
    + `<div class="nn">${fmt(p.n_ab)} works co-mention ${esc(p.a.name)} and ${esc(p.bridge.name)}; ${fmt(p.n_bc)} co-mention ${esc(p.bridge.name)} and ${esc(p.c.name)}${year ? `, up to ${year}` : ""}.</div>`;
}

function renderAnswer(e: Extract<AgentEvent, { type: "answer" }>) {
  answered = true;
  for (const p of e.paths) if (!paths.has(p.pathId)) { paths.set(p.pathId, p); view.addPath(p); view.setPathState(p.pathId, pathState(p.pathId)); }
  // one lead per cited path, its sentences in order (the writer gives the lead, then its support)
  const groups: { key: string; sentences: typeof e.sentences }[] = [];
  for (const sn of e.sentences) {
    const key = sn.pathIds[0] ?? `s${groups.length}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.sentences.push(sn); else groups.push({ key, sentences: [sn] });
  }
  const n = groups.length, total = e.sentences.length, ok = e.sentences.filter((sn) => sn.status === "verified").length;
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<h2>Answer <span>${n} ${n === 1 ? "lead" : "leads"}, ${ok} of ${total} sentences replayed in the graph (counts, years, citations, concepts)</span></h2>`
    + (e.notice ? `<p class="notice">${esc(e.notice)}</p>` : "")
    + `<ol class="leads"></ol>`
    + (e.costUsd > 0 ? `<p class="cost">LLM cost of this run: ${e.costUsd.toFixed(4)} USD</p>` : "");
  const ol = el.querySelector(".leads")!;
  groups.forEach((g, i) => {
    const ids = [...new Set(g.sentences.flatMap((sn) => sn.pathIds))];
    const ps = ids.map((id) => paths.get(id)).filter((p): p is LeadPath => !!p);
    const bad = g.sentences.filter((sn) => sn.status === "struck").length;
    const status = bad === 0 ? "verified" : bad === g.sentences.length ? "struck" : "partly";
    const li = document.createElement("li");
    li.className = `lead ${status}`;
    li.tabIndex = 0;
    li.dataset.path = ps[0]?.pathId ?? "";
    li.innerHTML = `<div class="k">Lead ${i + 1} of ${n}<span class="stamp" title="The critic replayed each sentence in the graph: its path exists, every number and year matches, each cited paper is evidence of the path, and every concept it names is on the path or in a cited paper. It does not judge whether the idea is right.">${status === "verified" ? "Replayed" : status === "struck" ? "Struck" : `${bad} struck`}</span></div>`
      + `<h3>${esc(ps[0]?.bridge.name ?? ids.join(", "))}</h3>`
      + g.sentences.map((sn) => `<p class="s ${sn.status}">${esc(sn.text)}</p>`
        + (sn.reasons.length ? `<ul class="why">${sn.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "")).join("")
      + ps.map(pathLine).join("")
      + (ps.length ? `<button class="cybtn" type="button" aria-expanded="false">Show the Cypher</button><pre class="cypher" hidden></pre>` : "");
    li.addEventListener("click", () => select(li));
    li.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target === li) select(li); });
    li.querySelector(".cybtn")?.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const b = ev.currentTarget as HTMLElement, pre = li.querySelector("pre")!;
      const open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      b.textContent = open ? "Hide the Cypher" : "Show the Cypher";
      pre.hidden = !open;
      if (open && !pre.textContent) {
        pathReplay ??= fetch(`${BASE}queries/path-replay.cypher`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
        try {
          const cy = (await pathReplay).split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
          pre.textContent = ps.map((p) => `// ${p.pathId}: params ${JSON.stringify({ a: p.a.id, b: p.bridge.id, c: p.c.id, year })}`).join("\n") + "\n" + cy;
        } catch { pathReplay = null; pre.textContent = "Could not load queries/path-replay.cypher."; }
      }
    });
    ol.appendChild(li);
  });
  insets();
  const first = ol.querySelector<HTMLElement>(".lead.verified:not([data-path=''])") ?? ol.querySelector<HTMLElement>(".lead:not([data-path=''])");
  if (first) select(first);
}

/** Flies to a lead's path; a second click on the selected lead (or Escape) flies back to the whole graph. */
function select(li: HTMLElement | null) {
  if (li?.classList.contains("sel")) li = null;
  for (const o of $("answer").querySelectorAll(".lead")) o.classList.toggle("sel", o === li);
  view.focus(li?.dataset.path || null);
}
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("answer").querySelector(".lead.sel")) select(null);
});

// ---------------------------------------------------------------------------------------------------------
// Events
function handle(e: AgentEvent) {
  switch (e.type) {
    case "run:start": {
      $<HTMLInputElement>("q").value = e.question;
      const tag = $("tag");
      tag.hidden = false;
      tag.className = FIXTURE ? "tag fixture" : "tag";
      tag.textContent = FIXTURE ? "Development fixture, not real data" : replaying || e.mode === "replay" ? `Recorded run, replayed${e.model ? ` (${e.model})` : ""}` : `Live run${e.model ? `, ${e.model}` : ""}`;
      $("empty").classList.add("gone");
      break;
    }
    case "agent:start": agentState(e.agent, "start"); break;
    case "agent:status": rows.get(e.agent)!.em.textContent = e.text; break;
    case "agent:done": agentState(e.agent, "done", e.text); break;
    case "plan": {
      lits = e.literatures.slice().sort((a, b) => a.index - b.index);
      year = e.year;
      litWorks = lits.map(() => 0); litTotal = lits.map(() => null);
      view.plan(lits.map((l) => ({ label: l.label, why: l.why })));
      const p = rows.get("planner")!.plan;
      p.hidden = false;
      p.innerHTML = `<ul>${lits.map((l, i) => `<li title="${esc(l.why)}"><i class="sw ink${i}"></i><b>${esc(l.label)}</b><span class="cnt"></span></li>`).join("")}</ul><p>${esc(e.rationale)}</p>`;
      p.querySelector("p")!.addEventListener("click", (ev) => (ev.currentTarget as HTMLElement).classList.toggle("open"));
      legend();
      break;
    }
    case "fetch:page": {
      view.addWorks(e.lit, e.works);
      litWorks[e.lit] = (litWorks[e.lit] ?? 0) + e.works.length;
      if (e.total != null) litTotal[e.lit] = e.total;
      legend();
      break;
    }
    case "store:ready":
      store = e.counts;
      concepts = e.concepts;
      legend();
      break;
    case "query:start": logQuery(e); break;
    case "query:rows": {
      const li = queries.get(e.id);
      if (!li) break;
      li.className = "ran";
      li.querySelector(".st")!.textContent = `${fmt(e.rows.length)} ${e.rows.length === 1 ? "row" : "rows"}, ${fmt(Math.round(e.ms))} ms`;
      break;
    }
    case "path:highlight":
      paths.set(e.path.pathId, e.path);
      view.addPath(e.path);
      view.setPathState(e.path.pathId, pathState(e.path.pathId));
      break;
    case "claim:verified":
    case "claim:struck": {
      for (const id of e.pathIds) (e.type === "claim:verified" ? verified : struck).add(id);
      for (const id of e.pathIds) view.setPathState(id, pathState(id));
      claims = claims.filter((c) => c.index !== e.index);
      claims.push({ index: e.index, text: e.text, pathIds: e.pathIds, status: e.type === "claim:verified" ? "verified" : "struck", reasons: e.type === "claim:struck" ? e.reasons : [] });
      claims.sort((a, b) => a.index - b.index);
      renderClaims();
      break;
    }
    case "answer": renderAnswer(e); break;
    case "error": {
      if (e.agent) agentState(e.agent, "error", e.message);
      const el = $("answer");
      el.hidden = false;
      el.insertAdjacentHTML("afterbegin", `<p class="error">${e.agent ? `${esc(e.agent)}: ` : ""}${esc(e.message)}</p>`);
      insets();
      break;
    }
    default: break; // events this page does not draw (e.g. the writer's draft)
  }
}

const bus = new Bus();
bus.on(handle);

// ---------------------------------------------------------------------------------------------------------
// Key and mode line
const getKey = () => localStorage.getItem(KEY) || null;
function modeLine() {
  const k = getKey();
  $("mode").textContent = FIXTURE ? "Development fixture, not real data." : k ? "Your key is set: questions run live, from this tab." : "No key: the examples replay recorded runs; two topics joined by \"and\" run live. Your key: ask anything.";
  $("keybtn").textContent = k ? "Key set" : "Your key";
  $("keybtn").classList.toggle("set", !!k);
  $("keyforget").hidden = !k && !localStorage.getItem(OA_KEY);
}
$("keybtn").addEventListener("click", () => {
  const p = $("keypanel"), open = p.hidden;
  p.hidden = !open;
  $("keybtn").setAttribute("aria-expanded", String(open));
  if (open) $<HTMLInputElement>("key").focus();
});
$("keysave").addEventListener("click", () => {
  const v = $<HTMLInputElement>("key").value.trim();
  if (v) localStorage.setItem(KEY, v);
  const oa = $<HTMLInputElement>("oakey").value.trim();
  if (oa) localStorage.setItem(OA_KEY, oa);
  $<HTMLInputElement>("key").value = ""; $<HTMLInputElement>("oakey").value = "";
  $("keypanel").hidden = true; $("keybtn").setAttribute("aria-expanded", "false");
  modeLine();
});
$("keyforget").addEventListener("click", () => {
  localStorage.removeItem(KEY); localStorage.removeItem(OA_KEY);
  $<HTMLInputElement>("key").value = ""; $<HTMLInputElement>("oakey").value = "";
  modeLine();
});
modeLine();

// ---------------------------------------------------------------------------------------------------------
// Running a question
let ctl: AbortController | null = null;

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((res) => {
  const t = setTimeout(res, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true });
});

/** Plays a trace's events at their recorded times (used for the development fixture only). */
async function playLocal(trace: Trace, signal: AbortSignal) {
  const t0 = performance.now();
  for (let i = 0; i < trace.events.length; i++) {
    const wait = trace.times[i] / SPEED - (performance.now() - t0);
    if (wait > 0) await sleep(wait, signal);
    if (signal.aborted) return;
    bus.emit(trace.events[i]);
  }
}

/** The agents (and the Anthropic SDK they need) load only when a question is asked. */
const loadOrchestrator = () => import("./agent/orchestrator.ts");

/** The recorded runs shipped with the site, [{ slug, question }] (traces.json, generated by vite.config.ts). */
type Recorded = { slug: string; question: string };
let recorded: Promise<Recorded[]> | null = null;
/** The examples in the order the page shows them: the measured domain (medicine) first, then the same method
 *  outside it; any other recorded run after those. */
const EXAMPLES: Record<string, string> = {
  "fish-oil-raynaud-1985": "Medicine, as of 1985: the two literatures had never met; Swanson linked them in 1986",
  "data-center-heat": "The same method, outside medicine (not measured)",
};
const rank = (slug: string) => { const i = Object.keys(EXAMPLES).indexOf(slug); return i < 0 ? 99 : i; };
const listRecorded = () => (recorded ??= fetch(`${BASE}traces.json`)
  .then((r) => (r.ok ? (r.json() as Promise<Recorded[]>) : []))
  .catch((): Recorded[] => [])
  .then((list) => list.slice().sort((a, b) => rank(a.slug) - rank(b.slug))));
const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

function notice(text: string) {
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<p class="error">${esc(text)}</p>`;
  insets();
}

async function ask(question: string) {
  replaying = false;
  ctl?.abort();
  ctl = new AbortController();
  const signal = ctl.signal;
  bus.reset();
  reset();
  $("empty").classList.add("gone");
  try {
    if (FIXTURE) {
      const { fixtureTrace } = await import("./ask-fixture.ts");
      await playLocal(fixtureTrace(), signal);
      return;
    }
    const key = getKey();
    const rec = (await listRecorded()).find((r) => norm(r.question) === norm(question));
    if (!rec) {
      // with a key: the five agents, live; without one: two typed topics ("fish oil and Raynaud"), no planner
      await (await loadOrchestrator()).runQuestion({ question, apiKey: key, bus, signal });
      return;
    }
    replaying = true;
    await (await loadOrchestrator()).replayRecorded(rec.slug, bus, { speed: SPEED, signal });
  } catch (err) {
    if (!signal.aborted && !answered) notice(`The run stopped: ${err instanceof Error ? err.message : String(err)}`);
  }
}

$("askform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const q = $<HTMLInputElement>("q").value.trim();
  if (q || FIXTURE) void ask(q);
});
void listRecorded().then((list) => {
  const exEl = $("examples");
  for (const ex of list) {
    const wrap = document.createElement("div");
    wrap.className = "ex";
    if (EXAMPLES[ex.slug]) { const l = document.createElement("small"); l.textContent = EXAMPLES[ex.slug]; wrap.appendChild(l); }
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = ex.question;
    b.addEventListener("click", () => { $<HTMLInputElement>("q").value = ex.question; void ask(ex.question); });
    wrap.appendChild(b);
    exEl.appendChild(wrap);
  }
});

// ---------------------------------------------------------------------------------------------------------
// Capture hook for headless screenshots: ?t=<seconds> applies every event recorded before t at once,
// ends the animations and pins the WebGL frame as an image (?fixture=1&t=9, or ?q=<example index>&t=9).
async function capture(t: number) {
  document.documentElement.classList.add("capmode");
  let trace: Trace | null = null;
  if (FIXTURE) trace = (await import("./ask-fixture.ts")).fixtureTrace();
  else {
    // the recorded events as they were emitted (a screenshot aid; the real replay re-runs every query)
    const list = await listRecorded();
    const ex = list[Number(params.get("q") ?? 0)] ?? list[0];
    replaying = true;
    if (ex) trace = await fetch(`${BASE}traces/${ex.slug}/trace.json`).then((r) => r.json() as Promise<Trace>);
  }
  if (!trace) return;
  reset();
  $("empty").classList.add("gone");
  trace.events.forEach((e, i) => { if (trace!.times[i] <= t * 1000) bus.emit(e); });
  insets();
  view.settle();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  view.pin();
}

if (CAPTURE_T !== null) void capture(CAPTURE_T);
else if (FIXTURE && params.get("auto") !== "0") void ask("");
