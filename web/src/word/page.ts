// The tool page, "The word": the five agents converge on one word, the bridge two literatures never said together.
// One subject per screen: the question as the title, then Link and the agent at work over the graph, then the word,
// huge, with its proof, small and exact. Everything else waits behind "Show more"; the proof of the method has its
// own page (proof/). Struck sentences and the critic's meaning verdicts never fold.
import { mascot } from "./mascots.ts";
import { exampleHtml } from "../examples.ts";
import { createEngine, natural, AGENTS, MEANING_LABEL, CAPTURE_T, FIXTURE, esc, fmt, type Lead, type RunState } from "./engine.ts";
import type { AgentName, LeadPath } from "../agent/events.ts";

declare global {
  interface Window {
    __proto: { run(match: string): void; answered(): boolean; lead(i: number): void; more(open: boolean): void };
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BASE = import.meta.env.BASE_URL;
/** The critic's reasons, one sentence each (they start with a capital), raw OpenAlex ids named by their works. */
const reasons = (rs: string[]) => rs.map((r) => { const t = engine.readable(r.trim()); return /[.!?]$/.test(t) ? t : `${t}.`; }).join(" ");
/** A sentence never starts in lower case, whatever the bridge's name. */
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const OUT = "cubic-bezier(.16, 1, .3, 1)";
const capture = CAPTURE_T !== null;
if (capture) document.body.classList.add("cap");

type Phase = "ask" | "work" | "answer";
let phase: Phase = "ask";
let sel = 0;
let moreOpen = false;
let answerShown = false;

// ---------------------------------------------------------------------------------------------------------
// The five glyphs: two circles (the planner splits the question in two), a stack (the works fetched), a junction
// (the analyst's paths meet), a line (the writer), a check (the critic).
const GLYPH: Record<AgentName, string> = {
  planner: `<circle cx="12" cy="16" r="7"/><circle cx="20" cy="16" r="7"/>`,
  researcher: `<rect x="6" y="13" width="16" height="12" rx="1.5"/><path d="M10 9h16v12"/>`,
  analyst: `<path d="M6 8l10 8-10 8M16 16h10"/><circle cx="16" cy="16" r="2.4" class="fill"/>`,
  writer: `<path d="M6 16h20"/>`,
  critic: `<path d="M7 16.5l6 6L25 10"/>`,
};
const glyph = (id: AgentName) => `<svg viewBox="0 0 32 32" aria-hidden="true">${GLYPH[id]}</svg>`;

const glyphs = $("glyphs");
glyphs.innerHTML = AGENTS.map((a) => `<li data-a="${a.id}" title="${esc(a.name)}: ${esc(a.role)}">${glyph(a.id)}<span class="sr">${esc(a.name)}</span></li>`).join("");

// Link (mascots.ts) works beside the agent's line, then climbs onto the bridge word when it is found.
const link = mascot();
link.classList.add("crewm");
$("now").before(link);
glyphs.hidden = true; // the five glyphs stay for the agents' list in "Show more"
// On the answer, Link stays out (Nathan, 10/12); ?link=word puts it back, hooked onto the last letters of the word.
const PERCH = new URLSearchParams(location.search).get("link") === "word";
const perch = document.createElement("div");
perch.className = "perch";
perch.hidden = true;
const hooked = mascot();
hooked.dataset.state = "found";
perch.append(hooked);
if (PERCH) $("answer").append(perch);
/** Link stands on the x-height of the word's last letters (the line box's bottom is about 0.24 em under the baseline). */
function placePerch() {
  if (!PERCH) return;
  const w = $("word"), host = $("answer");
  const r = document.createRange(); r.selectNodeContents(w);
  const rects = r.getClientRects(), last = rects[rects.length - 1];
  if (!last || w.classList.contains("struck")) { perch.hidden = true; return; }
  perch.hidden = false;
  const h = host.getBoundingClientRect(), ph = perch.offsetHeight, pw = perch.offsetWidth;
  const size = parseFloat(getComputedStyle(w).fontSize);
  perch.style.left = `${Math.max(0, Math.min(last.right - h.left - pw * 0.55, host.clientWidth - pw - 12))}px`;
  perch.style.top = `${last.bottom - h.top - size * 0.68 - ph}px`;
}
/** Link hops again at every bridge. */
function hop() {
  if (capture || !PERCH) return;
  hooked.dataset.state = "idle"; void hooked.offsetWidth; hooked.dataset.state = "found";
}
/** Numbers in the tally count up instead of jumping. */
const shown = new Map<string, number>();
function countUp(root: HTMLElement) {
  if (capture) return;
  for (const el of root.querySelectorAll<HTMLElement>("[data-n]")) {
    const k = el.dataset.k!, to = Number(el.dataset.n), from = shown.get(k) ?? 0;
    shown.set(k, to);
    if (from === to) continue;
    const t0 = performance.now();
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Engine
const engine = createEngine({ canvas: $<HTMLCanvasElement>("c"), overlay: $("ov"), onEvent });
engine.view.setInsets(0, 0, 0);

function onEvent(e: { type: string }, s: RunState) {
  if (e.type === "reset") { shown.clear(); perch.hidden = true; cyOpen.clear(); }
  if (e.type === "reset") { sel = 0; answerShown = false; setMore(false); $("sheet").innerHTML = ""; setPhase("work"); }
  if (e.type === "ended") {
    if (s.answer) { setPhase("answer"); }
    else if (s.message?.kind === "guide") { setPhase("ask"); }
  }
  if (phase === "work") renderWork(s);
  if (phase === "answer" && !answerShown) showAnswer(s);
}

function setPhase(p: Phase) {
  if (p === phase) return;
  const from = phase;
  phase = p;
  document.body.dataset.phase = p;
  $("ask").hidden = p !== "ask";
  $("work").hidden = p !== "work";
  $("answer").hidden = p !== "answer";
  if (p === "ask") { renderMsg(); scrollTo(0, 0); }
  place(from === "work" && p === "answer");
}

// ---------------------------------------------------------------------------------------------------------
// The stage (canvas + labels) is one element that moves between two slots: the main frame while the agents
// work, the figure beside the answer. Moving it (not the canvas inside) keeps the WebGL view sharp.
const stage = $("stage"), main = $("main");
let glideTimer = 0;
function place(glide = false) {
  const slot = phase === "work" ? $("slot-work") : phase === "answer" ? $("slot-fig") : null;
  stage.classList.toggle("off", !slot);
  if (!slot) return;
  const r = slot.getBoundingClientRect(), m = main.getBoundingClientRect();
  // on a phone the figure is below the text: a glide would carry the graph's labels across the answer, so it moves at once
  if (glide && !capture && innerWidth > 760) {
    stage.classList.add("glide");
    clearTimeout(glideTimer);
    glideTimer = window.setTimeout(() => stage.classList.remove("glide"), 1100);
  }
  Object.assign(stage.style, { left: `${r.left - m.left}px`, top: `${r.top - m.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  // the camera frames for the canvas's shape: tell the view now, not on the next resize callback
  engine.view.resize();
}
const ro = new ResizeObserver(() => { place(); if (phase === "answer") { fitWord(); placePerch(); } });
for (const el of [main, $("slot-work"), $("slot-fig")]) ro.observe(el);

// ---------------------------------------------------------------------------------------------------------
// Ask
const q = $<HTMLTextAreaElement>("q");
let emptyH = 0;
/** The title field grows with the question, never below the example's height (no jump at the first keystroke). */
function grow() { q.style.height = "auto"; if (!q.value) emptyH = q.scrollHeight; q.style.height = `${Math.max(q.scrollHeight, emptyH)}px`; }
q.addEventListener("input", grow);
// the placeholder wraps differently at another width: measure the empty field again, then fit the question
addEventListener("resize", () => { const v = q.value; q.value = ""; q.style.height = "auto"; emptyH = q.scrollHeight; q.value = v; grow(); });
q.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); $<HTMLFormElement>("form").requestSubmit(); } });
$<HTMLFormElement>("form").addEventListener("submit", (ev) => { ev.preventDefault(); const v = q.value.trim(); if (v) run(v); else askFirst(); });
/** Ask with an empty field: the caret goes to the title and the hint says, in the link blue, what to do. */
const HINT = "Type your question above, or pick an example";
q.addEventListener("input", () => { const h = $("hint"); if (h.classList.contains("nudge")) { h.classList.remove("nudge"); h.textContent = HINT; } });
function askFirst() {
  q.focus();
  const h = $("hint");
  h.textContent = "Type a question, or pick an example below";
  h.classList.remove("nudge"); void h.offsetWidth; h.classList.add("nudge");
  if (!capture) $("examples").animate([{ opacity: .35 }, { opacity: 1 }], { duration: 900, easing: OUT });
}
requestAnimationFrame(grow);
// with a mouse, the caret waits in the title: the question field is visibly a field
if (!capture && matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => q.focus({ preventScroll: true }));
document.fonts.ready.then(grow);

// The question lives in the URL (?ask=...): a recorded answer can be shared by its link, Back returns to the
// question screen instead of leaving the site, and a reload in the middle of a run asks again from the start.
const urlAsk = () => new URLSearchParams(location.search).get("ask");
function setUrl(question: string | null, push = true) {
  if (capture || FIXTURE) return;
  const u = new URL(location.href);
  if (question) u.searchParams.set("ask", question); else u.searchParams.delete("ask");
  if (u.href === location.href) return;
  (push ? history.pushState : history.replaceState).call(history, null, "", u);
}
function run(question: string, push = true) {
  q.value = question; grow();
  engine.state.message = null;
  setUrl(question, push);
  void engine.ask(question);
}
/** Stops the run under way and returns to the question, the question kept in the field. */
function stopRun() {
  engine.cancel();
  engine.state.message = { kind: "guide", text: "Run stopped." };
  setUrl(null, false);
  setPhase("ask");
  q.focus();
}
/** A question from the URL runs by itself only if it replays a recorded example (free); a live question (it may
 *  cost the visitor's key) is put in the field and waits for Ask. */
async function fromUrl(a: string) {
  const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
  if ((await engine.examples()).some((r) => norm(r.question) === norm(a))) { run(a, false); return; }
  engine.cancel();
  setPhase("ask");
  q.value = a; grow(); q.focus();
}
addEventListener("popstate", () => {
  const a = urlAsk();
  if (a) { if (a !== engine.state.question || phase === "ask") void fromUrl(a); return; }
  if (phase !== "ask") { engine.cancel(); setPhase("ask"); }
});

void engine.examples().then((list) => {
  $("examples").innerHTML = list.map((x) => exampleHtml(x.slug, x.question)).join("");
});
$("examples").addEventListener("click", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-q]");
  if (b?.dataset.q) run(b.dataset.q);
});

function renderMsg() {
  const m = engine.state.message, el = $("msg");
  el.hidden = !m;
  el.textContent = (m?.text ?? "").replace(/\bunder Your key\b(?!s)/g, "under Your keys");
  el.classList.toggle("err", m?.kind === "error");
  // OpenAlex's keyless allowance spent: where to get a free key, and the field to paste it in
  if (m && /^OpenAlex limits/.test(m.text)) {
    el.insertAdjacentHTML("beforeend", ` <a href="https://openalex.org/settings/api-key" target="_blank" rel="noopener">Get a free OpenAlex key</a> <button type="button" class="quiet" data-oakey>Add it here</button>`);
    el.querySelector("[data-oakey]")!.addEventListener("click", () => openKeys(true));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Work: the question, the five glyphs, one line for the agent at work, the graph.
function renderWork(s: RunState) {
  $("wq").textContent = s.question;
  for (const li of glyphs.children as HTMLCollectionOf<HTMLElement>) li.dataset.s = s.agents[li.dataset.a as AgentName].state;
  link.dataset.state = s.current ?? "idle";
  const cur = s.current ? AGENTS.find((a) => a.id === s.current) : null;
  const now = $("now");
  if (s.message?.kind === "error") {
    now.classList.add("err");
    now.innerHTML = `<b>Stopped</b><span>${esc(s.message.text)}</span>`;
  } else if (cur) {
    now.classList.remove("err");
    const t = s.agents[cur.id].text || cur.role;
    now.innerHTML = `<b>${esc(cur.name)}</b><span>${esc(t)}</span>`;
  } else {
    now.classList.remove("err");
    now.innerHTML = `<b>Starting</b><span>${s.replaying ? "Replaying the recorded run" : "Loading the agents"}</span>`;
  }
  const num = (k: string, n: number) => `<span data-k="${k}" data-n="${n}">${fmt(capture ? n : shown.get(k) ?? 0)}</span>`;
  const bits = [
    FIXTURE ? `<span class="src">Development fixture, not real data</span>` : s.replaying ? `<span class="src">Recorded run, replayed in this tab${s.model ? ` (${esc(s.model)})` : ""}</span>` : s.model ? `<span class="src">Live run, ${esc(s.model)}</span>` : "",
    s.lits.length && `${s.lits.length} literatures`,
    s.works && `${num("w", s.works)} distinct works`,
    s.store && `${num("t", s.store.terms)} concepts`,
    s.queries.length && `${num("q", s.queries.length)} ${s.queries.length === 1 ? "query" : "queries"}`,
    s.claims.length && `${s.claims.filter((c) => c.status === "verified").length} of ${s.claims.length} sentences replayed`,
    s.year && `up to ${s.year}`,
  ].filter(Boolean);
  $("tally").innerHTML = bits.map((b) => `<span>${b}</span>`).join("") + (s.message?.kind === "error" ? `<button type="button" class="quiet" data-back>Ask another question</button>` : "");
  countUp($("tally"));
}
$("tally").addEventListener("click", (ev) => { if ((ev.target as HTMLElement).closest("[data-back]")) setPhase("ask"); });

// ---------------------------------------------------------------------------------------------------------
// Answer
const leads = () => engine.state.answer?.leads ?? [];
/** Sentences of a lead the critic read as supported by their sources. */
const supported = (L: Lead) => L.sentences.filter((x) => x.meaning?.verdict === "supported").length;
/** The bridge shown first: the most supported sentences and none struck; ties keep the analyst's order. Display
 *  only: the leads keep their order in the data and in the list. */
function best(): number {
  const ls = leads();
  let b = 0;
  ls.forEach((L, i) => { const ok = L.status !== "struck" && !L.struck, bok = ls[b].status !== "struck" && !ls[b].struck;
    if ((ok && !bok) || (ok === bok && supported(L) > supported(ls[b]))) b = i; });
  return b;
}
const lead = () => leads()[sel] as Lead | undefined;
const NUM = ["zero", "one", "two", "three", "four", "five", "six"];
const works = (n: number) => `${fmt(n)} ${n === 1 ? "work" : "works"}`;

function showAnswer(s: RunState) {
  answerShown = true;
  const from = FIXTURE ? "Development fixture, not real data" : s.replaying ? `Recorded run, replayed in this tab${s.model ? ` (${s.model})` : ""}` : `Live run${s.model ? `, ${s.model}` : ""}`;
  $("aq").innerHTML = `${esc(s.question)} <span class="src">${esc(from)}</span>`;
  const cap = [s.works && `${works(s.works)} fetched`, s.lits.length && `${s.lits.length} literatures`, s.year && `up to ${s.year}`].filter(Boolean).join(", ");
  const src = FIXTURE ? "Development fixture, not real data. " : s.replaying ? `Recorded run, replayed in this tab${s.model ? ` (${s.model})` : ""}. ` : s.model ? `Live run, ${s.model}. ` : "";
  $("cap").textContent = `${src}${cap}.${engine.view.kind === "webgl" ? " Drag to turn the graph; click a bridge to read it." : ""}`;
  select(best(), true);
  // 5. no blank left column after the answer: the text is there at once (the word still opens, the graph recedes)
}

function select(i: number, first = false) {
  const ls = leads();
  if (!ls.length) { renderEmpty(); return; }
  sel = ((i % ls.length) + ls.length) % ls.length;
  const L = ls[sel];
  const word = $("word");
  // MeSH headings are inverted ("Fatty Acids, Nonesterified"): the word reads in natural order (display only)
  word.textContent = cap(L.bridge);
  word.classList.toggle("struck", L.status === "struck");
  fitWord();
  if (!capture) $("wordbox").animate([{ clipPath: "inset(-10% 100% -20% 0)" }, { clipPath: "inset(-10% 0 -20% 0)" }], { duration: 900, easing: OUT });
  renderPublished(L);
  renderLine(L);
  renderProof(L);
  renderOthers();
  renderCounts(L);
  requestAnimationFrame(() => { placePerch(); hop(); });
  // the first time, the camera flies to the bridge once the graph has receded into its figure
  if (first && !capture) window.setTimeout(() => { if (sel === 0 && phase === "answer") engine.focus(L.pathId || null); }, 1000);
  else engine.focus(L.pathId || null);
  if (moreOpen) renderSheet();
  if (!first) place();
}

function renderEmpty() {
  const s = engine.state;
  $("word").textContent = "No bridge";
  $("word").classList.add("struck");
  fitWord();
  $("line").textContent = s.answer?.notice ?? s.message?.text ?? "The agents found no concept that both literatures meet.";
  $("proof").innerHTML = "";
  $("pub").hidden = true;
  $("others").innerHTML = "";
  $("counts").textContent = "";
}

/** Biggest size at which the word fits its box without cutting: one line, or two if one line would be small. */
function fitWord() {
  const w = $("word"), box = $("wordbox");
  if (!w.textContent || box.clientWidth === 0) return;
  const phone = innerWidth < 700;
  // the word leaves room for the answer, the bridges, Show more and the graph in one screen
  const max = phone ? Math.min(104, innerWidth * 0.26) : Math.min(200, innerHeight * 0.19);
  const fit = (lines: number) => {
    for (let size = max; size > 14; size *= 0.96) {
      w.style.fontSize = `${size}px`;
      if (w.scrollWidth <= w.clientWidth + 1 && w.offsetHeight <= size * (0.95 * lines + 0.06) + 4) return size;
    }
    return 14;
  };
  const one = fit(1);
  if (one >= max * 0.62) { w.style.fontSize = `${one}px`; return; }
  const two = fit(2);
  w.style.fontSize = `${Math.max(one, two)}px`;
}

/** Under the word: when the bridge is one Swanson published for these two literatures, say so (swanson-bridges.json,
 *  the same list as "Swanson published it" in Show more). For a concordance, the pair is named. */
function renderPublished(L: Lead) {
  const el = $("pub"), p = L.paths[0];
  el.hidden = !L.swanson || !p;
  if (el.hidden || !p) { el.textContent = ""; return; }
  const pair = L.concordance ? ` for ${esc(engine.litName(p.from))} and ${esc(engine.litName(p.to))}` : "";
  el.innerHTML = `<span>Swanson published this bridge${pair}</span> Unlinked found it again from the literature alone.`;
}

/** The answer in one line or two, from the graph's counts. */
function renderLine(L: Lead) {
  const s = engine.state, p = L.paths[0];
  const year = s.year ? `, up to ${s.year}` : "";
  if (!p) { $("line").textContent = ""; return; }
  if (L.status === "struck") { $("line").innerHTML = `The critic struck this bridge: its sentences do not hold in the graph.`; return; }
  // the strong verb only when a source supports the bridge; a candidate otherwise; no claim when sources were not read
  const read = L.sentences.some((x) => x.meaning), backed = supported(L) > 0;
  const b = `<span class="b">${esc(cap(L.bridge))}</span>`;
  const verdict = backed ? "" : read ? ", a hypothesis no single source states" : " in the graph; their sources were not read";
  if (L.concordance && p.spokes) {
    const k = p.spokes.length;
    $("line").innerHTML = `All ${NUM[k] ?? k} literatures meet ${b}${year}${verdict}.`;
    return;
  }
  const gap = s.gaps.find((g) => (g.from === p.from && g.to === p.to) || (g.from === p.to && g.to === p.from));
  const a = esc(engine.litName(p.from)), c = esc(engine.litName(p.to));
  const first = !gap ? "" : gap.n === 0 ? `No work in this sample names both ${a} and ${c}${year}. ` : `These fields already meet: ${works(gap.n)} in this sample name both ${a} and ${c}${year}. `;
  $("line").innerHTML = `${first}Both fields meet ${b}${verdict}.`;
}

/** The counts behind the bridge, one quiet line: works naming the bridge with each literature (and the first year). */
function renderCounts(L: Lead) {
  const p = L.paths[0], s = engine.state;
  if (!p) { $("counts").textContent = ""; return; }
  const sp = L.concordance && p.spokes ? p.spokes : [{ lit: p.from, n: p.n_ab, first_year: 0 }, { lit: p.to, n: p.n_bc, first_year: 0 }];
  const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const ls = leads(), top = ls.length > 1 && sel === best() && supported(L) > 0;
  $("counts").innerHTML = (top ? `<span class="bs">Best supported of ${ls.length} bridges.</span> ` : "") + (L.status === "partly" ? `<span class="sx">The critic struck ${L.struck} of the ${L.sentences.length} sentences for this bridge (below).</span>` : "") + `${esc(upper(L.bridge))} with ` + sp.map((k) => `<span class="ink${k.lit}">${esc(engine.litName(k.lit))}</span> ${works(k.n)}${k.first_year ? ` (first in ${k.first_year})` : ""}`).join(", ") + (s.year ? `, up to ${s.year}` : "") + "."
    // the answer's notice (no Anthropic key: template sentences; a premise; a concordance note) stays in view
    + (s.answer?.notice ? `<span class="nt">${esc(s.answer.notice)}</span>` : "");
}

/** The writer's sentences for this bridge, each with the critic's two readings: replayed in the graph or struck
 *  (with its reasons), and the meaning verdict. These never fold. */
function renderProof(L: Lead) {
  // a lead is a hypothesis no single source states: say what "not addressed" means before the reader takes it for a failure
  const unstated = L.sentences.some((sn) => sn.meaning?.verdict === "not_addressed");
  $("proof").innerHTML = L.sentences.map((sn) => {
    const mark = sn.status === "verified"
      ? `<span class="rp">Replayed in the graph</span>`
      : `<span class="rp no">Struck: ${esc(reasons(sn.reasons) || "it does not hold in the graph.")}</span>`;
    const mean = sn.meaning ? `<span class="mn v-${sn.meaning.verdict}">${esc(MEANING_LABEL[sn.meaning.verdict])}</span>` : "";
    return `<li class="${sn.status}"><p class="st">${esc(sn.text)}</p><p class="vd">${mark}${mean}</p></li>`;
  }).join("") + (unstated ? `<li class="why">"Sources do not address it" is expected for a bridge: it links two literatures that no single source joins, so its own sources rarely speak to the link. The check is there to catch a source that says the opposite.</li>` : "");
}

function renderOthers() {
  const ls = leads();
  if (ls.length < 2) { $("others").innerHTML = ""; return; }
  $("others").innerHTML = `<button type="button" class="nav" data-step="-1" aria-label="Previous bridge">←</button>`
    + `<span class="count">${sel + 1} of ${ls.length}</span>`
    + `<button type="button" class="nav" data-step="1" aria-label="Next bridge">→</button>`
    + `<ul>${ls.map((l, i) => `<li><button type="button" data-i="${i}" class="${i === sel ? "on" : ""} ${l.status}" ${i === sel ? `aria-current="true"` : ""}>${esc(l.bridge)}${l.concordance ? `<small>${l.paths[0]?.spokes?.length ?? 3} literatures</small>` : ""}${l.swanson ? `<small class="sw">Swanson published it</small>` : ""}</button></li>`).join("")}</ul>`;
}
$("others").addEventListener("click", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.step) select(sel + Number(b.dataset.step));
  else if (b.dataset.i && Number(b.dataset.i) !== sel) select(Number(b.dataset.i));
});
$("others").addEventListener("pointerover", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-i]");
  engine.hover(b ? leads()[Number(b.dataset.i)]?.pathId ?? null : null);
});
$("others").addEventListener("pointerleave", () => engine.hover(null));
addEventListener("keydown", (ev) => {
  if (phase !== "answer" || (ev.target as HTMLElement).closest("input, textarea, dialog")) return;
  if (ev.key === "ArrowRight") select(sel + 1);
  if (ev.key === "ArrowLeft") select(sel - 1);
});

// a bridge label in the graph is a handle on its lead
const leadOf = (pathId: string) => leads().findIndex((l) => l.paths.some((p) => p.pathId === pathId));
$("ov").addEventListener("pick", (ev) => { const i = leadOf((ev as CustomEvent<string>).detail); if (phase === "answer" && i >= 0 && i !== sel) select(i); });
$("ov").addEventListener("hoverpath", (ev) => { const id = (ev as CustomEvent<string | null>).detail; engine.hover(id && leadOf(id) >= 0 ? id : null); });

// ---------------------------------------------------------------------------------------------------------
// Show more: the dense, exact sheet.
const morebtn = $("morebtn");
function setMore(open: boolean) {
  moreOpen = open;
  morebtn.setAttribute("aria-expanded", String(open));
  morebtn.textContent = open ? "Show less" : "Show more";
  $("sheet").hidden = !open;
  if (open && engine.state.answer) renderSheet();
}
morebtn.addEventListener("click", () => {
  setMore(!moreOpen);
  if (!moreOpen || capture) return;
  $("sheet").animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 700, easing: OUT });
  // the detail opens under the fold: bring it into view, the click asked for it
  requestAnimationFrame(() => $("sheet").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
});
$("again").addEventListener("click", () => { setUrl(null); engine.view.clear(); setPhase("ask"); q.focus(); q.select(); });
$("stop").addEventListener("click", stopRun);

const meaningOf = (m: { verdict: keyof typeof MEANING_LABEL; reason: string } | undefined) => m ? `<p class="mr"><span class="mn v-${m.verdict}">${esc(MEANING_LABEL[m.verdict])}</span> ${esc(engine.readable(m.reason))}</p>` : "";
const pathLine = (p: LeadPath) => p.spokes?.length
  ? `${esc(p.pathId)}: ${p.spokes.map((k) => `${esc(natural(k.term.name, k.term.id))} ${fmt(k.n)}`).join(", ")}`
  : `${esc(p.pathId)}: ${esc(natural(p.a.name, p.a.id))} ${fmt(p.n_ab)}, ${esc(natural(p.c.name, p.c.id))} ${fmt(p.n_bc)}`;

function renderSheet() {
  const s = engine.state, A = s.answer;
  if (!A) return;
  // the critic's own line counts supported and contradicted only: say its three readings, as the answer counts them
  const nq = (id: AgentName) => s.queries.filter((x) => x.agent === id).length;
  const lineOf = (id: AgentName) => id === "analyst" ? s.agents[id].text.replace(/\b\d+ Cypher quer(y|ies)\b/, `${nq("analyst")} Cypher ${nq("analyst") === 1 ? "query" : "queries"}`) : id === "critic" ? `${A.ok} of ${A.total} sentences replayed in the graph; ${A.total - A.ok} struck${A.meaning ? `; read against their sources: ${A.meaning}` : ""}` : s.agents[id].text;
  const agents = AGENTS.map((a) => `<li class="ag" data-s="${s.agents[a.id].state}">${glyph(a.id)}<p><b>${esc(a.name)}</b> <span class="role">${esc(a.role)}</span><br>${esc(lineOf(a.id))}</p></li>`).join("");
  const byLead = A.leads.map((l, i) => `<li class="ld${i === sel ? " on" : ""}">
      <h3><span class="b">${esc(l.bridge)}</span> <small>${l.paths.map(pathLine).join("; ")}</small></h3>
      <p class="sum">${l.sentences.length - l.struck} of ${l.sentences.length} replayed${l.struck ? `, ${l.struck} struck` : ""}${l.meaning ? `; meaning: ${esc(l.meaning)}` : ""}</p>
      <ol>${l.sentences.map((sn) => `<li class="${sn.status}"><p>${esc(sn.text)}</p>
        <p class="mr">${sn.status === "verified" ? `<span class="rp">Replayed</span>` : `<span class="rp no">Struck</span> ${esc(reasons(sn.reasons))}`} <span class="pid">${esc(sn.pathIds.join(", "))}</span></p>${meaningOf(sn.meaning)}</li>`).join("")}</ol>
      <button type="button" class="quiet cy" data-cy="${i}">Show the Cypher</button><pre class="code" hidden></pre></li>`).join("");
  const queries = s.queries.map((x) => `<details><summary><code>${esc(x.name)}</code><span>${esc(x.agent)}</span><span class="n">${x.rows === undefined ? "" : fmt(x.rows)}</span><span class="n">${x.ms === undefined ? "" : `${fmt(Math.round(x.ms))} ms`}</span></summary><pre class="code">${esc(x.cypher)}</pre><p class="params">${esc(JSON.stringify(x.params))}</p></details>`).join("");
  const ranked = A.ranked.map((r) => `<div class="rk"><code>${esc(r.name)}</code><ol>${r.rows.map((x) => `<li class="${x.picked ? "picked" : ""}">${esc(x.name)}${x.picked ? " <small>picked</small>" : ""}${x.swanson ? " <small>Swanson published it</small>" : ""}</li>`).join("")}</ol>${r.anyPicked ? "" : `<p class="note">The analyst picked none of these five.</p>`}</div>`).join("");
  const run: [string, string][] = [
    ["Run", s.replaying ? "Recorded, replayed in this tab" : "Live, in this tab"],
    ["Model", s.model ?? "None"],
    ["Literatures", s.lits.map((l) => l.label).join(", ")],
    ["Works fetched", `${s.litWorks.map((n, i) => `${engine.litName(i)} ${fmt(n)}`).join(", ")}; ${fmt(s.works)} distinct (a work found by two searches counts once)`],
    ...(s.store ? [["Graph", `${fmt(s.store.works)} of those works kept as evidence, ${fmt(s.store.terms)} concepts, ${fmt(s.store.co_occurs)} co-occurrence edges`] as [string, string]] : []),
    ["Cypher queries", `${fmt(s.queries.length)}: ${AGENTS.map((a) => [a.name.toLowerCase(), s.queries.filter((x) => x.agent === a.id).length] as const).filter(([, n]) => n).map(([n, k]) => `${n} ${k}`).join(", ")}`],
    ["Sentences", `${A.ok} of ${A.total} replayed${A.meaning ? `; meaning: ${A.meaning}` : ""}`],
    ["Cost", `$${A.costUsd.toFixed(4)}`],
    ...(A.notice ? [["Notice", A.notice] as [string, string]] : []),
  ];
  $("sheet").innerHTML = `
    <section class="s-leads"><h2>Every sentence, as the critic read it</h2><ol class="lds">${byLead}</ol></section>
    <section class="s-agents"><h2>The five agents</h2><ol class="ags">${agents}</ol>
      ${s.rationale ? `<p class="why">${esc(s.rationale)}</p>` : ""}</section>
    <section class="s-ranked"><h2>What the queries ranked first</h2>${ranked || `<p class="note">No ranking in this run.</p>`}</section>
    <section class="s-queries"><h2>Cypher run on the graph</h2><div class="qs"><p class="qh"><span>Query</span><span>Agent</span><span class="n">Rows</span><span class="n">Time</span></p>${queries}</div></section>
    <section class="s-run"><h2>This run</h2><dl>${run.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></section>
    <p class="foot"><a class="quiet" href="${BASE}proof/">How we know it works</a></p>`;
  for (const b of $("sheet").querySelectorAll<HTMLButtonElement>("button[data-cy]")) if (cyOpen.has(Number(b.dataset.cy))) showCypher(b, true);
}
/** The Cypher blocks open in Show more, by lead: they stay open when the sheet is redrawn for another bridge. */
const cyOpen = new Set<number>();
function showCypher(b: HTMLButtonElement, open: boolean) {
  const i = Number(b.dataset.cy), L = leads()[i], pre = b.nextElementSibling as HTMLElement;
  if (!L) return;
  if (!open) { cyOpen.delete(i); pre.hidden = true; b.textContent = "Show the Cypher"; return; }
  cyOpen.add(i);
  b.textContent = "Loading the Cypher";
  engine.pathCypher(L).then((t) => { pre.textContent = t; }, (err) => { pre.textContent = `Could not load the query: ${err instanceof Error ? err.message : String(err)}`; })
    .finally(() => { pre.hidden = false; b.textContent = "Hide the Cypher"; });
}
$("sheet").addEventListener("click", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-cy]");
  if (b) showCypher(b, (b.nextElementSibling as HTMLElement).hidden === true);
});

// ---------------------------------------------------------------------------------------------------------
// Your key: small, out of the way.
const dlg = $<HTMLDialogElement>("keydlg");
/** The header says which keys are set: an Anthropic key and an OpenAlex key do different things. */
function keyLabel() {
  const a = !!engine.key.get(), o = !!engine.key.openalex();
  $("keybtn").textContent = a && o ? "Keys set" : a ? "Anthropic key set" : o ? "OpenAlex key set" : "Your keys";
  $("mode").textContent = engine.key.mode() + (o ? " Your OpenAlex key is set." : " No OpenAlex key: a few live runs a day per connection.");
}
function openKeys(openalex = false) { keyLabel(); dlg.showModal(); if (openalex) $<HTMLInputElement>("oakey").focus(); }
keyLabel();
$("keybtn").addEventListener("click", () => openKeys());
dlg.addEventListener("close", () => {
  const k = $<HTMLInputElement>("key"), oa = $<HTMLInputElement>("oakey");
  if (dlg.returnValue === "save") engine.key.set(k.value, oa.value);
  if (dlg.returnValue === "forget") engine.key.forget();
  k.value = ""; oa.value = "";
  keyLabel();
});

document.fonts.ready.then(() => { place(); if (phase === "answer") { fitWord(); placePerch(); } });

// An example clicked before this module ran (index.html keeps it), or a question kept across a reload after a redeploy
const w0 = window as unknown as { __askReady?: boolean; __askEarly?: string };
w0.__askReady = true;
const first = engine.pending ?? w0.__askEarly ?? null;
if (first !== null && !capture) run(first, false);
else if (urlAsk() && !capture) void fromUrl(urlAsk()!);
else if (FIXTURE && !capture) run("");

// ---------------------------------------------------------------------------------------------------------
// Recording hook
window.__proto = {
  run(match: string) { void engine.examples().then((l) => { const r = l.find((x) => x.question.toLowerCase().includes(match.toLowerCase())); if (r) run(r.question); }); },
  answered: () => phase === "answer" && answerShown,
  lead(i: number) { if (phase === "answer") select(i); },
  more(open: boolean) { if (phase === "answer" && open !== moreOpen) morebtn.click(); },
};
