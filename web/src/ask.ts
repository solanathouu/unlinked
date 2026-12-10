// The agents demo page (/ask/): one question, five agents working in view, a 3D graph of the works they
// fetch, the Cypher they run, the critic's verdicts and the answer. The page only draws AgentEvents
// (web/src/agent/events.ts): a live run with the user's key, or a recorded run replayed without one.
// Nothing on screen is typed by hand: every count comes from an event.
import { Bus, type AgentEvent, type AgentName, type LeadPath, type Literature, type Trace } from "./agent/events.ts";
import { makeView, type GraphView, type PathState } from "./graph3d/index.ts";
import { nearSame } from "../../core/near-same.ts";
import { exampleHtml, exampleRank } from "./examples.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BASE = import.meta.env.BASE_URL;
const KEY = "unlinked.anthropic_key";
const OA_KEY = "unlinked.openalex_key"; // read by the orchestrator (and by the app's live mode)
const RELOADED = "unlinked.reloaded", PENDING = "unlinked.pending"; // one reload after a redeploy (sessionStorage)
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
  if (text !== undefined) setText(id, text);
}
/** A run that ended early: the agent at work stops (no longer highlighted, marked "Stopped"). */
function stopAgents() {
  for (const r of rows.values()) if (r.el.classList.contains("now")) { r.el.classList.remove("now"); r.el.classList.add("stop"); }
}
/** Agent lines as recorded, with singular counts read as such ("1 pairs" -> "1 pair"); on a replay the
 *  researcher's fetch happened when the run was recorded, and its line says so. */
function setText(id: AgentName, text: string) {
  let t = text.replace(/\b1 (lead|pair|literature|work|sentence|concept|call|edge)s\b/g, "1 $1").replace(/\b1 Cypher queries\b/g, "1 Cypher query");
  if (replaying && id === "researcher") t = t.replace(/^([\d,]+) works fetched in /, "Fetched when the run was recorded: $1 works in ");
  const em = rows.get(id)!.em;
  em.textContent = t;
  em.title = t;
}

// ---------------------------------------------------------------------------------------------------------
// Graph
const view: GraphView = makeView($<HTMLCanvasElement>("c"), $("ov"), { capture: CAPTURE_T !== null, flat: params.get("flat") === "1" });
document.body.classList.add(view.kind === "webgl" ? "gl" : "flat");
const desktop = matchMedia("(min-width: 901px)");
function insets() {
  const ans = $("answer"), log = $("log"), leg = $("legend");
  view.setInsets(desktop.matches && !ans.hidden ? ans.offsetWidth + 24 : 0, desktop.matches && !log.hidden ? Math.round(log.offsetHeight * 0.55) : 0,
    !leg.hidden ? leg.offsetTop + leg.offsetHeight + 4 : 0); // the legend sits over the top of the graph: labels stay below it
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
let concepts: { lit: number; id: string; name: string }[] = [];
const queries = new Map<string, HTMLElement>();
/** path-replay queries by id (their rows carry n_ac, the works naming both literatures), and the pairs already drawn. */
const replays = new Map<string, { a: string; c: string }>();
const gapsDrawn = new Set<string>();
type RankedRow = { b: string; name: string };
const ranked = new Map<string, { name: string; a: string; c: string; rows: RankedRow[] }>(); // analyst closed-discovery query id (v2c or v2d) -> its rows
/** Swanson's published bridges per case (pipeline/cases.ts, through swanson-bridges.json), to mark them where they are ranked. */
let swanson: { a: string; c: string; bridges: { label: string; mesh: string[] }[] }[] = [];
fetch(`${BASE}swanson-bridges.json`).then((r) => (r.ok ? r.json() : [])).then((x) => { swanson = x; }).catch(() => {});
const paths = new Map<string, LeadPath>();
const verified = new Set<string>(), struck = new Set<string>();
let claims: { index: number; text: string; status: "verified" | "struck"; reasons: string[]; pathIds: string[] }[] = [];
/** The critic's meaning check (core/meaning.ts): each sentence against its own sources, by sentence index. */
type Meaning = { verdict: "supported" | "contradicted" | "not_addressed"; reason: string; workIds?: string[] };
const meanings = new Map<number, Meaning>();
const MEANING_LABEL: Record<Meaning["verdict"], string> = { supported: "Sources support it", contradicted: "A source says the opposite", not_addressed: "Sources do not address it" };
// a contradicted verdict is shown, never struck (core/meaning.ts MEANING_STRIKES: agreement with a second reading under the bar set before the test)
const meaningChip = (m: Meaning | undefined) => (m ? `<span class="mn mn-${m.verdict}" title="${esc(m.reason)}${m.verdict === "contradicted" ? " (an LLM's reading: shown, it does not strike the sentence)" : ""}">${MEANING_LABEL[m.verdict] ?? esc(m.verdict)}</span>` : "");
/** "4 supported, 2 not addressed": the meaning verdicts of some sentences, or "" when the run has none. */
function meaningSummary(ms: (Meaning | undefined)[]) {
  const got = ms.filter((m): m is Meaning => !!m);
  if (!got.length) return "";
  const n = (v: Meaning["verdict"]) => got.filter((m) => m.verdict === v).length;
  return [n("supported") && `${n("supported")} supported`, n("not_addressed") && `${n("not_addressed")} not addressed`, n("contradicted") && `${n("contradicted")} contradicted`].filter(Boolean).join(", ");
}
let answered = false;
let pathReplay: Promise<string> | null = null;
/** True while a recorded run is played back (its run:start still says how it was recorded). */
let replaying = false;

function reset() {
  lits = []; year = null; litWorks = []; litTotal = []; store = null; concepts = [];
  meanings.clear(); queries.clear(); replays.clear(); gapsDrawn.clear(); ranked.clear(); paths.clear(); verified.clear(); struck.clear(); claims = []; answered = false;
  for (const r of rows.values()) { r.el.className = "ag"; r.em.textContent = ""; r.em.title = ""; r.plan.hidden = true; r.plan.innerHTML = ""; }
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
  // the dots are the works the researcher fetched (a sample); the store keeps only some of them, as evidence
  el.innerHTML = (total ? `<p class="on-graph"><b>${fmt(view.model.works.size)}</b> works fetched from OpenAlex${replaying ? " when this run was recorded" : ""}${year ? `, as of ${year}` : ""}, a sample <span class="smp" title="The agents read a random sample of each literature; the proof below and the npx command read the case's full corpus, so their counts are higher.">(the proof and the CLI read the full corpus)</span></p>` : "")
    + (store ? `<p>Relate store: ${fmt(store.terms)} terms, ${fmt(store.co_occurs)} co-occurrence edges, ${fmt(store.works)} of those works kept as evidence</p>` : "")
    + (concepts.length ? `<p>Terms: ${concepts.map((c) => `<span class="ink${c.lit}">${esc(c.name)}</span>`).join(", ")}</p>` : "")
    // how to read the picture, once there is something to read
    + (total ? `<p class="key"><span><i class="k-dot"></i>one work, coloured by literature${view.kind === "webgl" ? " (larger: cited by a lit path)" : ""}</span><span><i class="k-node"></i>a bridge concept on a lit path</span>${view.kind === "webgl" ? `<span><i class="k-ring"></i>a literature's place</span>` : ""}</p>` : "");
}

/** The line between the two literatures of a pair, captioned with n_ac from the path-replay rows (works in this
 *  sample that name both, up to the cutoff): the gap the question is about, drawn from a query the log shows. */
function gapLine(id: string, rows: Record<string, unknown>[]) {
  const q = replays.get(id), n = Number(rows[0]?.n_ac);
  if (!q || !Number.isFinite(n)) return;
  const lit = (t: string) => concepts.find((k) => k.id === t)?.lit;
  const from = lit(q.a), to = lit(q.c);
  if (from === undefined || to === undefined || gapsDrawn.has(`${from}-${to}`)) return;
  gapsDrawn.add(`${from}-${to}`);
  const works = `${fmt(n)} ${n === 1 ? "work" : "works"}`;
  view.gap(from, to, n, `${n === 0 ? "No work" : works} in this sample ${n === 1 || n === 0 ? "names" : "name"} both${year ? `, up to ${year}` : ""}`);
}

const compact = (cy: string) => cy.split("\n").filter((l) => !l.trim().startsWith("//")).join(" ").replace(/\s+/g, " ").trim();

function logQuery(e: Extract<AgentEvent, { type: "query:start" }>) {
  const li = document.createElement("li");
  li.className = "running";
  for (const o of $("loglist").children) o.classList.remove("last");
  li.classList.add("last");
  li.innerHTML = `<div class="qh"><i class="who">${esc(e.agent)}</i><b>${esc(e.name)}</b><span class="pr">${esc(JSON.stringify(e.params))}</span><span class="st">running</span></div><button class="cy" type="button" aria-expanded="false" title="Show the whole query">${esc(compact(e.cypher))}</button>`;
  li.querySelector(".qh")!.addEventListener("click", () => li.querySelector<HTMLElement>("button")!.click());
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
  fitLog();
  insets();
}

/** The log shows whole rows only: its height is cut to the last rows that fit, then it scrolls to the end. */
function fitLog() {
  const list = $("loglist"), items = [...list.children] as HTMLElement[];
  list.style.maxHeight = "";
  const cap = parseFloat(getComputedStyle(list).maxHeight) || 150, end = list.scrollHeight;
  const first = items.find((li) => end - (li.offsetTop - items[0].offsetTop) <= cap);
  if (first) list.style.maxHeight = `${end - (first.offsetTop - items[0].offsetTop)}px`;
  list.scrollTop = list.scrollHeight;
}

// ---------------------------------------------------------------------------------------------------------
// Critic's desk, then the answer
function renderClaims() {
  if (answered) return;
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<h2>Critic's desk</h2><ol class="claims">${claims.map((c) => `<li class="${c.status}"><span class="stamp">${c.status === "verified" ? "Holds" : "Struck"}</span>${meaningChip(meanings.get(c.index))}<p>${esc(c.text)}</p>${c.reasons.length ? `<ul class="why">${c.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ol>`;
  insets();
}

/** What the query ranked first, next to what the analyst picked: the reader sees the choice (an LLM's, with a key). */
function rankedLine(picked: LeadPath[]) {
  const ids = new Set(picked.map((p) => p.bridge.id));
  const ends = new Map(concepts.map((k) => [k.id, k.name]));
  return [...ranked.values()].map(({ name, a, c, rows }) => {
    // the analyst's own filter: a bridge that is an end, or restates one, is set aside
    const top = rows.filter((r) => !ends.has(r.b) && !nearSame(r.name, ends.get(a) ?? "") && !nearSame(r.name, ends.get(c) ?? "")).slice(0, 5);
    if (!top.length) return "";
    const known = swanson.find((k) => (k.a === a && k.c === c) || (k.a === c && k.c === a));
    const isSwanson = (r: RankedRow) => !!known?.bridges.some((bc) => bc.mesh.includes(r.name.toLowerCase()));
    const item = (r: RankedRow, i: number) => { const t = `${i + 1}. ${esc(r.name)}${isSwanson(r) ? " (Swanson)" : ""}`; return ids.has(r.b) ? `<b>${t}</b>` : t; };
    const anyPicked = top.some((r) => ids.has(r.b));
    return `<p class="ranked">Ranked first by <code>${esc(name)}</code> in this sample: ${top.map(item).join(", ")}.${anyPicked ? " In bold, the bridges the analyst picked." : " The analyst picked none of these five."}${known ? " (Swanson) marks a bridge Swanson published." : ""} Counts come from the works fetched for this run, so they are lower than in the full literatures of the proof below.</p>`;
  }).join("");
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
  // the critic's meaning verdicts: carried by the answer, else by the claim:meaning events (same sentence order)
  const meaningOf = (sn: (typeof e.sentences)[number]) => (sn as { meaning?: Meaning }).meaning ?? meanings.get(e.sentences.indexOf(sn));
  const allMeaning = meaningSummary(e.sentences.map(meaningOf));
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<h2>Answer <span>${n} ${n === 1 ? "lead" : "leads"}, ${ok} of ${total} sentences replayed in the graph (counts, years, citations, concepts)${allMeaning ? `; read against their sources: ${allMeaning}` : ""}</span></h2>`
    + (e.notice ? `<p class="notice">${esc(e.notice)}</p>` : "")
    + `<ol class="leads"></ol>`
    + rankedLine(e.paths)
    + (e.costUsd > 0 ? `<p class="cost">LLM cost ${replaying ? "when this run was recorded" : "of this run"}: ${e.costUsd.toFixed(4)} USD</p>` : "");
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
    li.innerHTML = `<div class="k">Lead ${i + 1} of ${n}<span class="stamp" title="The critic replayed each sentence in the graph: its path exists, every number and year matches, each cited paper is evidence of the path, and every concept it names is on the path or in a cited paper. It does not judge whether the idea is right.">${status === "verified" ? "Replayed" : status === "struck" ? "Struck" : `${bad} struck`}</span>${(() => { const s = meaningSummary(g.sentences.map(meaningOf)); return s ? `<span class="mstamp" title="The critic read each sentence against the works it cites (or its path's evidence): supported, contradicted (a source states the opposite, direction included) or not addressed. An LLM's reading, recorded with the run.">${s}</span>` : ""; })()}</div>`
      + `<h3>${esc(ps[0]?.bridge.name ?? ids.join(", "))}</h3>`
      + g.sentences.map((sn) => `<p class="s ${sn.status}">${esc(sn.text)} ${meaningChip(meaningOf(sn))}</p>`
        + (sn.reasons.length ? `<ul class="why">${sn.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "")).join("")
      + ps.map(pathLine).join("")
      + (ps.length ? `<button class="cybtn" type="button" aria-expanded="false">Show the Cypher</button><pre class="cypher" hidden></pre>` : "");
    li.addEventListener("click", () => select(li, true));
    li.addEventListener("pointerenter", () => hoverPath(li.dataset.path || null));
    li.addEventListener("pointerleave", () => hoverPath(null));
    li.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target === li) select(li, true); });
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
function select(li: HTMLElement | null, byUser = false) {
  if (li?.classList.contains("sel")) li = null;
  for (const o of $("answer").querySelectorAll(".lead")) o.classList.toggle("sel", o === li);
  view.focus(li?.dataset.path || null);
  // on a narrow screen the graph sits far above the leads: bring it into view so the camera move is seen
  if (byUser && !desktop.matches) $("stage").querySelector(".viz")!.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("answer").querySelector(".lead.sel")) select(null);
});
/** The lead card of a path, once the answer is on screen. */
const leadOf = (pathId: string | null) => (pathId ? [...$("answer").querySelectorAll<HTMLElement>(".lead")].find((li) => li.dataset.path === pathId) ?? null : null);
/** Pointer on a lead or on its bridge label: both light up, and the path in the graph. */
function hoverPath(pathId: string | null) {
  view.hover(pathId);
  for (const li of $("answer").querySelectorAll<HTMLElement>(".lead")) li.classList.toggle("hov", !!pathId && li.dataset.path === pathId);
}
// a click on a bridge label in the graph selects its lead (and scrolls the answer to it)
$("ov").addEventListener("pick", (ev) => {
  const li = leadOf((ev as CustomEvent<string>).detail);
  if (!li) return;
  if (!li.classList.contains("sel")) select(li, false);
  li.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
});
$("ov").addEventListener("hoverpath", (ev) => { const id = (ev as CustomEvent<string | null>).detail; hoverPath(id && leadOf(id) ? id : null); });

// ---------------------------------------------------------------------------------------------------------
// Events
function handle(e: AgentEvent) {
  switch (e.type) {
    case "run:start": {
      sessionStorage.removeItem(RELOADED);
      $<HTMLInputElement>("q").value = e.question;
      const tag = $("tag");
      tag.hidden = false;
      tag.className = FIXTURE ? "tag fixture" : "tag";
      tag.textContent = FIXTURE ? "Development fixture, not real data" : replaying || e.mode === "replay" ? `Recorded run, replayed${e.model ? ` (${e.model})` : ""}` : `Live run${e.model ? `, ${e.model}` : ""}`;
      $("empty").classList.add("gone"); $("empty").classList.remove("boot");
      break;
    }
    case "agent:start": agentState(e.agent, "start"); break;
    case "agent:status": setText(e.agent, e.text); break;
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
    case "query:start":
      logQuery(e);
      if (e.agent === "analyst" && e.name.startsWith("closed-discovery")) ranked.set(e.id, { name: e.name, a: String(e.params.a), c: String(e.params.c), rows: [] });
      if (e.name === "path-replay") replays.set(e.id, { a: String(e.params.a), c: String(e.params.c) });
      break;
    case "query:rows": {
      const rk = ranked.get(e.id);
      if (rk) rk.rows = e.rows.map((r) => ({ b: String(r.b), name: String(r.name) }));
      gapLine(e.id, e.rows);
      const li = queries.get(e.id);
      if (!li) break;
      li.classList.replace("running", "ran");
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
    case "claim:meaning": // the critic's meaning check of one sentence (core/meaning.ts): critic's desk and answer
      meanings.set(e.index, { verdict: e.verdict, reason: e.reason, workIds: e.workIds });
      renderClaims();
      break;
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
const listRecorded = () => (recorded ??= fetch(`${BASE}traces.json`)
  .then((r) => (r.ok ? (r.json() as Promise<Recorded[]>) : []))
  .catch((): Recorded[] => [])
  .then((list) => list.slice().sort((a, b) => exampleRank(a.slug) - exampleRank(b.slug))));
const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

function notice(text: string, kind: "error" | "guide" = "error") {
  const el = $("answer");
  el.hidden = false;
  el.innerHTML = `<p class="${kind}">${esc(text)}</p>`;
  insets();
}

/** The recorded examples again, at the end of the answer panel, once a run has ended (or did not start). */
async function examplesAgain(current: string) {
  // a recorded run on the same topics first (e.g. "fish oil and Raynaud" when OpenAlex refused a keyless live run)
  const words = (q: string) => new Set(norm(q).replace(/[^a-z0-9 ]/g, " ").split(" ").filter((w) => w.length > 3 && !/^(could|help|people|with|from|been|reused|1985|1987)$/.test(w)));
  const mine = words(current), overlap = (r: Recorded) => [...words(r.question)].filter((w) => mine.has(w) || mine.has(w.replace(/s$/, ""))).length;
  const list = (await listRecorded()).filter((r) => norm(r.question) !== norm(current)).sort((a, b) => overlap(b) - overlap(a));
  if (!list.length) return;
  const same = !answered && overlap(list[0]) >= 2;
  const el = $("answer");
  el.hidden = false;
  const box = document.createElement("div");
  box.className = "examples again";
  box.innerHTML = `<span>${answered ? "Try another example" : same ? "The same topics, recorded: replay it, no key needed" : "Try an example, no key needed"}</span>`;
  for (const ex of list) box.appendChild(exampleButton(ex));
  el.appendChild(box);
  insets();
}

async function ask(question: string) {
  replaying = false;
  ctl?.abort();
  ctl = new AbortController();
  const signal = ctl.signal;
  bus.reset();
  reset();
  // until the first event: the stage says what is loading (the recorded run, the engine), instead of a blank sheet
  const known = !FIXTURE && (await listRecorded()).some((r) => norm(r.question) === norm(question));
  $("boot").textContent = known ? "Loading the recorded run and starting Relate (WebAssembly) in this tab" : "Starting Relate (WebAssembly) in this tab";
  $("empty").classList.remove("gone"); $("empty").classList.add("boot");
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
    if (signal.aborted) return;
    const msg = err instanceof Error ? err.message : String(err);
    // a tab opened before a redeploy asks for a code chunk that no longer exists: reload once, then ask again
    if (/dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg) && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, "1");
      sessionStorage.setItem(PENDING, question);
      location.reload();
      return;
    }
    if (!getKey() && !lits.length && !replaying) {
      // no key and no two topics: nothing ran, the agents go back to waiting and the message is guidance
      for (const r of rows.values()) { r.el.className = "ag"; r.em.textContent = ""; r.em.title = ""; }
      $("tag").hidden = true;
      notice(msg, "guide");
    } else {
      stopAgents();
      // the planner declining a question is an answer, not a failure
      // the planner declining, OpenAlex's keyless allowance spent, or no bridge in the sample is guidance, not a failure
      if (!answered) /^The planner declined|^OpenAlex limits|^No bridge/.test(msg) ? notice(msg, "guide") : notice(`The run stopped: ${msg}`);
    }
  }
  if (signal.aborted) return;
  $("empty").classList.add("gone"); $("empty").classList.remove("boot");
  if (FIXTURE) return;
  await examplesAgain(question);
  // on a narrow screen the message sits below the agents and the graph: bring it into view
  if (!answered && !desktop.matches) $("answer").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

$("askform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const q = $<HTMLInputElement>("q").value.trim();
  if (q || FIXTURE) void ask(q);
});
function exampleButton(ex: Recorded) {
  const t = document.createElement("template");
  t.innerHTML = exampleHtml(ex.slug, ex.question);
  return t.content.firstElementChild as HTMLElement;
}
// one listener for every example button, wherever it is (printed in index.html at build, or added after a run)
document.addEventListener("click", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-q]");
  if (!b) return;
  const q = b.dataset.q!;
  $<HTMLInputElement>("q").value = q;
  void ask(q);
});
// the build prints the examples into the page; without them (a dev server without the plugin), add them now
if (!$("examples").querySelector("button")) void listRecorded().then((list) => { for (const ex of list) $("examples").appendChild(exampleButton(ex)); });

// Warm-up: the agents' code and the WebAssembly engine load while the visitor reads the page (or as soon as
// they point at an example or the question bar), so a click starts the run at once. Skipped on Save-Data.
let warmed = false;
function warm() {
  if (warmed || CAPTURE_T !== null || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  warmed = true;
  void loadOrchestrator().then(() => import("./client.ts")).then((c) => c.warmUp()).catch(() => { warmed = false; });
}
$("examples").addEventListener("pointerenter", warm, { once: true });
$("q").addEventListener("focus", warm, { once: true });
addEventListener("load", () => setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(() => warm()) : warm()), 1200));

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
  // for the video recorder: the paths drawn now, and a frame-by-frame camera flight along one of them
  const w = window as unknown as Record<string, unknown>;
  w.__paths = () => [...paths.values()].map((p) => ({ id: p.pathId, start: p.a.name, bridge: p.bridge.name, end: p.c.name }));
  w.__fly = (id: string, p: number) => {
    for (const o of $("answer").querySelectorAll<HTMLElement>(".lead")) o.classList.toggle("sel", o.dataset.path === id);
    return view.fly ? view.fly(id, p) : Promise.reject(new Error("the 2D view has no camera"));
  };
}

const pending = sessionStorage.getItem(PENDING);
sessionStorage.removeItem(PENDING);
// an example clicked before this module ran (the buttons are in the HTML): run it now (inline script in index.html)
const w0 = window as unknown as { __askReady?: boolean; __askEarly?: string };
w0.__askReady = true;
const early = w0.__askEarly ?? null;
document.body.classList.remove("early");
if (CAPTURE_T !== null) void capture(CAPTURE_T);
else if (pending !== null) { $<HTMLInputElement>("q").value = pending; void ask(pending); }
else if (early !== null) { $<HTMLInputElement>("q").value = early; void ask(early); }
else if (FIXTURE && params.get("auto") !== "0") void ask("");
