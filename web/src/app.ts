// The app: closed discovery on a Relate WASM store, a time machine over the years, the evidence behind every
// link and the Cypher behind every number. Every count on screen comes from a named query run in the worker
// (queries/*.cypher) or from a precomputed file shipped with the snapshot (rankings.json, replay.json),
// and the panel that opens on a number says which.
import { claimList, dumbbell, type Claim } from "./claims.ts";
import { loadCase, loadLiveRows, onPhase, persist, runCypher, runQuery, type LoadResult, type Params, type QueryResult } from "./client.ts";

// ---------------------------------------------------------------------------------------------------------
// Types of the shipped files (docs/specs/2026-12-08-data-contract.md)
type Case = { id: string; title: string; subtitle: string; base: string };
type Manifest = {
  id: string; title: string; subtitle: string; a: { id: string; name: string }; c: { id: string; name: string } | null;
  cutoff_year: number; reveal_year: number | null; reveal_label: string | null; year_range: [number, number];
  counts: { works: number; terms: number; mentions: number; co_occurs: number }; built_at: string; command: string; source: string; notes: string[];
};
type Path = { b: string; name: string; n_ab: number; n_bc: number; wilson_ab: [number, number]; wilson_bc: [number, number]; fragile: boolean };
type OpenRow = { c: string; name: string; p: number | null; lo: number | null; hi: number | null; abstain: boolean; reason: string; rank: number; score: number; n_paths: number; paths: Path[] };
type Pair = { p: number | null; lo: number | null; hi: number | null; abstain: boolean; reason: string; after_cutoff: boolean };
type Rankings = {
  model: { name: string; trained_on: string; calibration: string; interval: string; calibration_note: string; ranking: string; source: string };
  pair_by_year?: Record<string, Pair>;
  by_year: Record<string, { closed?: unknown[]; open: OpenRow[] }>;
};
type ConceptRank = { concept: string; rank: number | null; term: string | null };
type Replay = {
  frozen?: { name: string };
  variants: Record<string, {
    closed: { candidates: number; recall_at_10: number; concept_ranks: ConceptRank[]; baselines?: Record<string, { recall_at_10: number; concept_ranks: ConceptRank[] }> };
    open?: { candidates: number; targets?: Array<{ id: string; name: string; rank: number | null; open_corpus_works_by_cutoff: number; works_with_a_by_cutoff: number; first_year_with_a: number | null }> };
  }>;
};
type ClosedRow = { b: string; name: string; score: number; n_ab: number; n_bc: number; p_ab: number; p_bc: number };
type Work = { id: string; title: string; year: number; doi: string | null; sentence: string | null; sentence_terms: string[] | null };

// ---------------------------------------------------------------------------------------------------------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BASE = import.meta.env.BASE_URL;
const SITE = new URL(BASE, location.href).href;
const REPO = "https://github.com/solanathouu/unlinked";
const NS = "http://www.w3.org/2000/svg";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const f2 = (v: number) => v.toFixed(2), f3 = (v: number) => v.toFixed(3);
const fmtInt = (v: number) => v.toLocaleString("en-US");
const plural = (n: number, w: string) => `${fmtInt(n)} ${w}${n === 1 ? "" : "s"}`;
async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(new URL(url, SITE));
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}
/** 95% Wilson score interval for k successes out of n. */
function wilson(k: number, n: number): [number, number] {
  if (n <= 0) return [0, 1];
  const z = 1.959964, p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

// Small statements shown verbatim in the Cypher panel (not named queries: one-line counts).
const Q_DF = `// document frequency of A and C up to $year (Term.years: one entry per work)
MATCH (t:Term) WHERE t.id IN [$a, $c]
RETURN t.id AS id, t.name AS name, size([y IN t.years WHERE y <= $year]) AS df`;
const Q_LINK = `// works printing A and C together up to $year
MATCH (a:Term {id: $a})-[r:CO_OCCURS]-(c:Term {id: $c})
RETURN r.first_year AS first_year, size([y IN r.years WHERE y <= $year]) AS n`;
const Q_CAND = `// every bridge candidate up to $year: the filters of queries/closed-discovery.cypher, counted (that query returns the top 30)
MATCH (a:Term {id: $a}), (c:Term {id: $c})
MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)
WHERE r1.first_year <= $year AND r2.first_year <= $year AND NOT b.hub AND b.mech
WITH b, size([y IN r1.years WHERE y <= $year]) AS n_ab, size([y IN r2.years WHERE y <= $year]) AS n_bc
WHERE n_ab >= 2 AND n_bc >= 2
RETURN count(b) AS candidates`;
const qCand = () => method() === "v2d" ? Q_CAND.replace("AND b.mech", "AND b.mech AND NOT b.generic").replace("queries/closed-discovery.cypher", "queries/closed-discovery-v2d.cypher") : Q_CAND;
const Q_YEARS = `MATCH (t:Term) WHERE t.id IN [$a, $c] RETURN t.id AS id, t.years AS years`;
const Q_NODES = "MATCH (n:Term|Work) RETURN count(n) AS nodes";
const Q_RELS = "MATCH ()-[r]->() RETURN count(r) AS relationships";

// ---------------------------------------------------------------------------------------------------------
// State
const S = {
  cases: [] as Case[],
  caseInfo: null as Case | null,
  m: null as Manifest | null,
  rk: null as Rankings | null,
  replay: null as Replay | null,
  loaded: null as LoadResult | null,
  years: { a: [] as number[], c: [] as number[] },
  year: 0,
  mode: "closed" as "closed" | "open",
  evMode: "evidence" as "evidence" | "brief",
  closed: [] as ClosedRow[],
  df: { a: 0, c: 0 },
  link: { first_year: null as number | null, n: 0 },
  selB: null as string | null,
  selC: null as string | null,
  openPath: null as { b: string; name: string } | null,
  token: 0,
  showAll: false,
  cutRanks: new Map<string, number>(),
  /** A custom pair picked from the loaded graph (null = the case's own A and C). */
  custom: null as { a: { id: string; name: string }; c: { id: string; name: string } } | null,
  candidates: 0,
  summary: null as SummaryRow | null,
  method: "v2c" as "v2c" | "v2d",
  /** Live mode: the pair was fetched from OpenAlex in this tab and built into a fresh store. */
  live: null as null | { calls: number; costUsd: number; ms: number; loadMs: number; termSource: string; cap: number; keyed: boolean; manifest: Record<string, any> },
};
type Recall = { recall_at_10: number; count_recall_at_10: number; plain_recall_at_10: number; random_recall_at_10?: number };
type SummaryRow = Recall & { case: string; bridges: number; other_variant?: Record<string, Recall> };
/** The closed method: v2c (frozen, the headline) or v2d (the generic-bridge filter, declared after v2c). Live mode is always v2c. */
const method = () => (S.live ? "v2c" : S.method);
const closedQuery = () => (method() === "v2d" ? "closed-discovery-v2d" : "closed-discovery");
const A = () => S.custom?.a ?? S.m!.a, C = () => S.custom?.c ?? S.m!.c!;
const EMPTY_VARIANT = { closed: { candidates: 0, recall_at_10: 0, concept_ranks: [] as ConceptRank[] }, open: undefined };
const variant = () => { const r = S.replay; if (!r) return EMPTY_VARIANT as Replay["variants"][string]; return r.variants[method()] ?? r.variants[r.frozen?.name ?? Object.keys(r.variants).pop()!]; };
const conceptOf = (name: string) => S.custom || S.live ? undefined : variant().closed.concept_ranks.find((c) => c.term === name);
const casePair = () => S.custom || S.live ? undefined : S.rk?.pair_by_year?.[String(S.year)];
/** Expected recall at 10 of a random order of the candidates: the bridges present among them, each in the top 10 with probability 10 / candidates. */
function randomRecall(conceptRanks: ConceptRank[], candidates: number) {
  const present = conceptRanks.filter((c) => c.rank !== null).length;
  return conceptRanks.length && candidates ? (present / conceptRanks.length) * Math.min(1, 10 / candidates) : 0;
}

// ---------------------------------------------------------------------------------------------------------
// The Cypher sheet: every number opens the exact statement that produced it, its parameters, and runs it here.
type Spec = { title: string; what: string; name?: string; cypher?: string; params: Params; check?: (r: QueryResult) => string | null };
let sheetBtn: HTMLElement | null = null;
let sheetSpec: Spec | null = null;

function cy(label: string, spec: () => Spec, cls = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button"; b.className = `cy ${cls}`.trim(); b.textContent = label;
  b.title = "Show the Cypher behind this number";
  b.addEventListener("click", (ev) => { ev.stopPropagation(); openSheet(spec(), b); });
  return b;
}
function hiCypher(text: string, collapse = false): string {
  if (collapse) {
    const lines = text.split("\n"), n = lines.findIndex((l) => !l.trim().startsWith("//"));
    if (n > 2) return `<details class="hdr"><summary>Header: what the query returns (${n} comment lines)</summary>${hiCypher(lines.slice(0, n).join("\n"))}</details>${hiCypher(lines.slice(n).join("\n"))}`;
  }
  return text.split("\n").map((l) => {
    const i = l.indexOf("//");
    const code = i >= 0 ? l.slice(0, i) : l, com = i >= 0 ? l.slice(i) : "";
    return esc(code).replace(/\$(\w+)/g, '<span class="pr">$$$1</span>') + (com ? `<span class="c">${esc(com)}</span>` : "");
  }).join("\n");
}
async function openSheet(spec: Spec, btn: HTMLElement) {
  sheetBtn?.classList.remove("on");
  sheetBtn = btn; btn.classList.add("on");
  sheetSpec = spec;
  $("sh-title").textContent = spec.title;
  $("sh-what").innerHTML = spec.what;
  $("sh-name").textContent = spec.name ? `queries/${spec.name}.cypher` : "inline statement";
  $("sh-cypher").innerHTML = spec.cypher ? hiCypher(spec.cypher, true) : "Loading the query text...";
  $<HTMLTextAreaElement>("sh-params").value = JSON.stringify(spec.params, null, 1).replace(/\n\s*/g, " ");
  $("sheet").hidden = false;
  $("backdrop").hidden = false;
  await runSheet();
}
async function runSheet() {
  const spec = sheetSpec!;
  const res = $("sh-res");
  let params: Params;
  try { params = JSON.parse($<HTMLTextAreaElement>("sh-params").value); } catch { res.innerHTML = `<span class="err">Parameters are not valid JSON.</span>`; return; }
  res.textContent = "Running in Relate WASM...";
  try {
    const r = spec.name ? await runQuery(spec.name, params) : await runCypher(spec.cypher!, params);
    if (spec !== sheetSpec) return;
    $("sh-cypher").innerHTML = hiCypher(r.cypher.trim(), true);
    if (r.error) { res.innerHTML = `<span class="err">${esc(r.error)}</span>`; return; }
    const check = JSON.stringify(params) === JSON.stringify(spec.params) && spec.check ? spec.check(r) : null;
    const cols = r.columns;
    const rows = r.rows.slice(0, 40);
    res.innerHTML = `<div>${plural(r.rows.length, "row")} in ${r.ms} ms (engine ${r.engineMs ?? "?"} ms), Relate WASM ${esc(S.loaded?.relateVersion)}</div>`
      + (check ? `<div class="ok">${check}</div>` : "")
      + (rows.length ? `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${cols.map((c) => `<td title="${esc(cell(row[c]))}">${esc(cell(row[c]))}</td>`).join("")}</tr>`).join("")}</tbody></table>` : "")
      + (r.rows.length > rows.length ? `<div>First ${rows.length} rows shown.</div>` : "")
      + (cols.length > 4 ? `<div>${cols.length} columns: scroll the table sideways.</div>` : "");
  } catch (e) {
    res.innerHTML = `<span class="err">${esc(e instanceof Error ? e.message : e)}</span>`;
  }
}
const cell = (v: unknown) => v === null || v === undefined ? "null" : typeof v === "object" ? JSON.stringify(v) : typeof v === "number" && !Number.isInteger(v) ? String(Math.round(v * 1e4) / 1e4) : String(v);
function closeSheet() { $("sheet").hidden = true; $("backdrop").hidden = true; sheetBtn?.classList.remove("on"); sheetBtn?.focus(); sheetBtn = null; sheetSpec = null; }

// Specs for the numbers the app shows
const closedSpec = (what: string, b: string | null, col: keyof ClosedRow | null, shown: number | null): Spec => ({
  title: b ? (S.closed.find((r) => r.b === b)?.name ?? "Bridge") : "Bridges",
  what,
  name: closedQuery(),
  params: { a: A().id, c: C().id, year: S.year },
  check: (r) => {
    if (!b || !col || shown === null) return null;
    const row = r.rows.find((x) => x.b === b);
    return row ? `Row ${esc(b)}: ${esc(col)} = ${esc(cell(row[col]))}, the number shown is ${esc(cell(shown))}.` : null;
  },
});
const dfSpec = (): Spec => ({
  title: "Papers per topic",
  what: `How many works mention <b>${esc(A().name)}</b> and <b>${esc(C().name)}</b> up to 31 Dec ${S.year}. The rates P(B|A) = n<sub>ab</sub> / df<sub>A</sub> and P(B|C) = n<sub>bc</sub> / df<sub>C</sub> divide by these; the 95% Wilson intervals are computed from the same two numbers.`,
  cypher: Q_DF, params: { a: A().id, c: C().id, year: S.year },
});
const linkSpec = (): Spec => ({
  title: "Printed together",
  what: `Works mentioning both <b>${esc(A().name)}</b> and <b>${esc(C().name)}</b> up to 31 Dec ${S.year}. Zero rows or n = 0 means the link is not in print yet.`,
  cypher: Q_LINK, params: { a: A().id, c: C().id, year: S.year },
});
const edgeSpec = (from: string, to: string, label: string): Spec => ({
  title: label,
  what: `The works behind this edge, published up to ${S.year}, oldest first, with the abstract sentence that names the terms when the work has one. The snapshot ships at most 12 works per edge (the earliest and the most recent), so a count above 12 lists 12.`,
  name: "edge-evidence", params: { from, to, year: S.year },
});

// ---------------------------------------------------------------------------------------------------------
// Header status
function renderStatus() {
  const l = S.loaded!;
  const s = $("status");
  s.classList.remove("err");
  s.replaceChildren(
    `Relate WASM ${l.relateVersion} · `,
    cy(fmtInt(l.nodes), () => ({ title: "Nodes", what: "Terms and works loaded into the in-browser store for this case.", cypher: Q_NODES, params: {}, check: (r) => `Engine says ${esc(cell(r.rows[0]?.nodes))}.` })),
    " nodes · ",
    cy(fmtInt(l.relationships), () => ({ title: "Relationships", what: "MENTIONS and CO_OCCURS relationships in the store.", cypher: Q_RELS, params: {}, check: (r) => `Engine says ${esc(cell(r.rows[0]?.relationships))}.` })),
    S.live ? ` relationships · live: ${S.live.calls} OpenAlex calls, built and loaded in ${fmtInt(S.live.ms + S.live.loadMs)} ms` : ` relationships · loaded in ${fmtInt(l.ms)} ms, ${l.source === "opfs-cache" ? "from this browser's cache" : "downloaded"}`,
  );
}

// ---------------------------------------------------------------------------------------------------------
// Graph (SVG): A on the left in pink, C on the right in blue, the top bridges between them.
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.append(el);
  return el;
}
let stampShown = false;
function renderGraph() {
  if (S.mode === "open") return renderOpenGraph();
  const g = $("g") as unknown as SVGSVGElement;
  const box = g.getBoundingClientRect();
  const W = Math.max(320, box.width), H = Math.max(300, box.height);
  g.setAttribute("viewBox", `0 0 ${W} ${H}`);
  g.replaceChildren();
  const phone = W < 600;
  const top = S.closed.slice(0, phone ? 8 : 12);
  // A and C carry their labels on the outer side, so no edge or arc crosses them.
  const ax = phone ? 40 : Math.max(140, W * 0.2), cxp = W - (phone ? 46 : Math.max(140, W * 0.2)), bx = phone ? W * 0.42 : W * 0.44;
  const y0 = phone ? 168 : 200, y1 = H - (phone ? 90 : 100);
  const midY = (y0 + y1) / 2;
  const by = (i: number) => top.length <= 1 ? midY : y0 + (i * (y1 - y0)) / (top.length - 1);
  const linked = S.link.n > 0;
  const pair = casePair();

  // A - C: inferred keyline or printed link
  const low = H - (phone ? 46 : 40);
  const ctl = (low - 0.25 * midY) / 0.75;
  const arc = `M${ax} ${midY} C ${ax + 60} ${ctl}, ${cxp - 60} ${ctl}, ${cxp} ${midY}`;
  if (linked) svg("path", { d: arc, fill: "none", stroke: "var(--violet)", "stroke-width": 4, "stroke-linecap": "round" }, g);
  else svg("path", { d: arc, fill: "none", stroke: "var(--graphite)", "stroke-width": 2.4, "stroke-dasharray": "9 6", opacity: .8 }, g);
  const al = linked ? null : svg("text", { x: (ax + cxp) / 2, y: low - 9, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: linked ? "var(--violet)" : "var(--ink-2)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 5 }, g);
  if (al) al.textContent = linked ? `printed together: ${plural(S.link.n, "work")} since ${S.link.first_year}` : pair?.p != null ? `not printed together; model score ${f3(pair.p)} [${f3(pair.lo!)}, ${f3(pair.hi!)}]` : "not printed together up to this year";

  if (linked) {
    // The same stamp as the landing, struck where the arc is printed.
    const st = svg("g", { class: "stamp", transform: `translate(${(ax + cxp) / 2} ${low - 2}) rotate(-4)` }, g);
    svg("rect", { x: -118, y: -26, width: 236, height: 46, fill: "var(--paper)", stroke: "var(--violet)", "stroke-width": 3 }, st);
    svg("rect", { x: -112, y: -20, width: 224, height: 34, fill: "none", stroke: "var(--violet)", "stroke-width": 1.2 }, st);
    const t1 = svg("text", { x: 0, y: -1, "text-anchor": "middle", "font-family": "Switzer, sans-serif", "font-weight": 600, "font-size": 21, fill: "var(--violet)" }, st);
    t1.textContent = "PRINTED TOGETHER";
    const t2 = svg("text", { x: 0, y: 11, "text-anchor": "middle", "font-family": "ui-monospace, Menlo, monospace", "font-size": 9.5, fill: "var(--violet)" }, st);
    t2.textContent = `FIRST IN ${S.link.first_year} · ${S.link.n} ${S.link.n === 1 ? "WORK" : "WORKS"} BY ${S.year}`;
    if (!stampShown) { st.classList.add("strike"); stampShown = true; }
  } else stampShown = false;
  const maxS = Math.max(...top.map((r) => r.score), 1e-9);
  const w = (n: number) => 1 + Math.min(6, Math.log2(1 + n));
  top.forEach((r, i) => {
    const sel = r.b === S.selB;
    const op = sel ? .35 : S.selB ? .3 : .9;
    svg("path", { d: `M${ax} ${midY} L${bx} ${by(i)}`, stroke: "var(--pink)", "stroke-width": sel ? 1.2 : w(r.n_ab), fill: "none", opacity: op, style: "mix-blend-mode:multiply" }, g);
    svg("path", { d: `M${bx} ${by(i)} L${cxp} ${midY}`, stroke: "var(--blue)", "stroke-width": sel ? 1.2 : w(r.n_bc), fill: "none", opacity: op, style: "mix-blend-mode:multiply" }, g);
  });
  top.forEach((r, i) => {
    const sel = r.b === S.selB;
    const rad = 5 + 6 * Math.sqrt(r.score / maxS);
    const node = svg("g", { class: "bnode", tabindex: 0, role: "button", "aria-label": `${r.name}, bridge ${i + 1}` }, g);
    svg("circle", { class: "hit", cx: bx, cy: by(i), r: rad + 6, fill: "transparent" }, node);
    svg("circle", { cx: bx - 1.5, cy: by(i), r: rad, fill: sel ? "var(--sheet)" : "var(--paper)", stroke: "var(--pink)", "stroke-width": sel ? 3.5 : 2.4 }, node);
    svg("circle", { cx: bx + 1.5, cy: by(i) + 1, r: rad, fill: "none", stroke: "var(--blue)", "stroke-width": sel ? 3.5 : 2.4, style: "mix-blend-mode:multiply" }, node);
    const c = conceptOf(r.name);
    // The selected bridge's label sits right of its node like the others, raised above (or lowered below) its
    // own dotted path to C, which leaves the node downward (or upward); centred over the node it hit the next label.
    const above = by(i) <= midY;
    const lpos = sel && !phone ? { x: bx + rad + 9, y: above ? by(i) - 5 : by(i) + 16, "text-anchor": "start" } : { x: bx + rad + 9, y: by(i) + 4, "text-anchor": "start" };
    const label = svg("text", { ...lpos, "font-size": (sel ? 14 : 12.5) + (phone ? 1.5 : 0), "font-weight": sel || c ? 700 : 500, fill: S.selB && !sel ? "var(--ink-2)" : "var(--ink)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 4, "stroke-linejoin": "round" }, node);
    label.textContent = phone && sel ? `${i + 1}. ${r.name}  ${r.n_ab} | ${r.n_bc}` : `${i + 1}. ${r.name}${c ? "  (Swanson)" : ""}`;
    const was = S.cutRanks.get(r.b);
    if (S.year !== S.m!.cutoff_year && was !== undefined && was !== i + 1) {
      const t = svg("tspan", { dx: 8, "font-family": "ui-monospace, Menlo, monospace", "font-size": 10.5, "font-weight": 500, fill: was > i + 1 ? "var(--violet)" : "var(--ink-2)" }, label);
      t.textContent = `${was > i + 1 ? "up" : "down"} ${Math.abs(was - i - 1)} since ${S.m!.cutoff_year}`;
    }
    node.addEventListener("click", () => selectBridge(r.b));
    node.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); selectBridge(r.b); } });
  });
  // The selected bridge, drawn over the labels: each edge becomes a row of dots, one dot per paper, with its count.
  const si = top.findIndex((r) => r.b === S.selB);
  if (si >= 0) {
    const r = top[si];
    const row = (x1: number, y1: number, x2: number, y2: number, n: number, col: string) => {
      const shown = Math.min(n, 90);
      const len = Math.hypot(x2 - x1, y2 - y1), rad = Math.max(1.6, Math.min(4.2, (len / (shown + 1)) * 0.42));
      for (let i = 0; i < shown; i++) {
        const t = (i + 1) / (shown + 1);
        svg("circle", { cx: x1 + (x2 - x1) * t, cy: y1 + (y2 - y1) * t, r: rad, fill: col, style: "mix-blend-mode:multiply" }, g);
      }
    };
    const chip = (x: number, y: number, t: string, col: string) => {
      const gg = svg("g", {}, g);
      const wdt = 14 + t.length * 7;
      svg("rect", { x: x - wdt / 2, y: y - 11, width: wdt, height: 19, fill: "var(--paper)", stroke: col, "stroke-width": 1.5 }, gg);
      const tx = svg("text", { x, y: y + 3.5, "text-anchor": "middle", "font-size": 11.5, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--ink)" }, gg);
      tx.textContent = t;
    };
    // Labels sit off the line, along its upward normal, so they never cover a dot or the line.
    const at = (x1: number, y1: number, x2: number, y2: number, t: number) => {
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len, ny = dx / len;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const d = 16 + 34 * Math.abs(nx); // more room when the line is steep (the label is wide)
      return [x1 + dx * t + nx * d, y1 + dy * t + ny * d];
    };
    // On a phone the counts go in the bridge's label (a chip would cover a neighbouring label).
    if (!phone) {
      const [x1, y1] = at(ax, midY, bx, by(si), 0.4), [x2, y2] = at(bx, by(si), cxp, midY, 0.8);
      chip(x1, y1, `${r.n_ab} papers`, "var(--pink)");
      chip(x2, y2, `${r.n_bc} papers`, "var(--blue)");
    }
    // Dots last, so no label or chip ever hides one: the count on the chip is the number of dots.
    row(ax, midY, bx, by(si), r.n_ab, "var(--pink)");
    row(bx, by(si), cxp, midY, r.n_bc, "var(--blue)");
  }
  if (!top.length) {
    const t = svg("text", { x: bx, y: midY, "text-anchor": "middle", "font-size": 14, fill: "var(--ink-2)" }, g);
    t.textContent = `No bridge with at least 2 works on each side by ${S.year}.`;
  }
  // A and C
  svg("circle", { cx: ax, cy: midY, r: 20, fill: "none", stroke: "var(--pink)", "stroke-width": 3 }, g);
  svg("circle", { cx: ax, cy: midY, r: 13, fill: "var(--pink)" }, g);
  svg("circle", { cx: cxp, cy: midY, r: 20, fill: "none", stroke: "var(--blue)", "stroke-width": 3 }, g);
  svg("circle", { cx: cxp, cy: midY, r: 13, fill: "var(--blue)" }, g);
  const lab = (x: number, y: number, t: string, sub: string, anchor: string) => {
    const words = t.split(" "), lines: string[] = [];
    for (const w of words) { const last = lines[lines.length - 1]; if (last && (last + " " + w).length <= 14) lines[lines.length - 1] = last + " " + w; else lines.push(w); }
    const room = anchor === "end" ? x - 4 : W - x - 4, longest = Math.max(...lines.map((l) => l.length));
    const fsz = Math.max(11, Math.min(phone ? 14 : 16, room / (longest * 0.58))), lh = fsz + 2;
    lines.forEach((l, i) => {
      const a = svg("text", { x, y: y + i * lh, "text-anchor": anchor, "font-size": fsz, "font-weight": 700, fill: "var(--ink)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 5 }, g);
      a.textContent = l;
    });
    const b = svg("text", { x, y: y + lines.length * lh, "text-anchor": anchor, "font-size": phone ? 12 : 11, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--ink-2)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 4 }, g);
    b.textContent = sub;
  };
  if (phone) {
    lab(8, midY + 40, A().name, `A · ${plural(S.df.a, "paper")}`, "start");
    lab(W - 8, midY + 40, C().name, `C · ${plural(S.df.c, "paper")}`, "end");
  } else {
    lab(ax - 30, midY - 4, A().name, `A · ${plural(S.df.a, "paper")}`, "end");
    lab(cxp + 30, midY - 4, C().name, `C · ${plural(S.df.c, "paper")}`, "start");
  }
}

/** Open mode: A, the top paths of the selected open candidate (rankings.json, counted on the open corpus), that candidate. */
function renderOpenGraph() {
  const g = $("g") as unknown as SVGSVGElement;
  const box = g.getBoundingClientRect();
  const W = Math.max(320, box.width), H = Math.max(300, box.height);
  g.setAttribute("viewBox", `0 0 ${W} ${H}`);
  g.replaceChildren();
  const phone = W < 600;
  const row = S.custom ? undefined : S.rk!.by_year[String(S.year)]?.open.find((x) => x.c === S.selC);
  const note = svg("text", { x: W / 2, y: H - 24, "text-anchor": "middle", "font-size": 12.5, fill: "var(--ink-2)" }, g);
  if (!row) { note.textContent = S.custom ? "Open discovery is precomputed for the case's own topic A only." : "Pick an open candidate on the right."; return; }
  note.textContent = `Open discovery as of ${S.year}: top ${row.paths.length} of ${row.n_paths} paths, counted on the open corpus (precomputed, rankings.json)`;
  const paths = row.paths.slice(0, phone ? 8 : 10);
  const ax = phone ? 40 : Math.max(140, W * 0.2), cxp = W - (phone ? 46 : Math.max(140, W * 0.2)), bx = phone ? W * 0.42 : W * 0.44;
  const y0 = phone ? 130 : 178, y1 = H - (phone ? 90 : 100), midY = (y0 + y1) / 2;
  const by = (i: number) => paths.length <= 1 ? midY : y0 + (i * (y1 - y0)) / (paths.length - 1);
  const w = (n: number) => 1 + Math.min(6, Math.log2(1 + n));
  paths.forEach((p, i) => {
    const dash: Record<string, string> = { "stroke-dasharray": "2 4", "stroke-linecap": "round" };
    svg("path", { d: `M${ax} ${midY} L${bx} ${by(i)}`, stroke: p.n_ab === 1 ? "var(--foxing)" : "var(--pink)", "stroke-width": w(p.n_ab), fill: "none", opacity: .85, style: "mix-blend-mode:multiply", ...(p.n_ab === 1 ? dash : {}) }, g);
    svg("path", { d: `M${bx} ${by(i)} L${cxp} ${midY}`, stroke: p.n_bc === 1 ? "var(--foxing)" : "var(--blue)", "stroke-width": w(p.n_bc), fill: "none", opacity: .85, style: "mix-blend-mode:multiply", ...(p.n_bc === 1 ? dash : {}) }, g);
  });
  paths.forEach((p, i) => {
    svg("circle", { cx: bx - 1.5, cy: by(i), r: 7, fill: "var(--paper)", stroke: "var(--pink)", "stroke-width": 2.4 }, g);
    svg("circle", { cx: bx + 1.5, cy: by(i) + 1, r: 7, fill: "none", stroke: "var(--blue)", "stroke-width": 2.4, style: "mix-blend-mode:multiply" }, g);
    const t = svg("text", { x: bx + 16, y: by(i) + 4, "font-size": phone ? 14 : 12.5, fill: "var(--ink)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 4 }, g);
    t.textContent = `${p.name}  ${p.n_ab} | ${p.n_bc}${p.fragile ? "  fragile" : ""}`;
  });
  for (const [x, col, name, sub, anchor] of [[ax, "var(--pink)", A().name, "A", "end"], [cxp, "var(--blue)", row.name, row.p !== null && !row.abstain ? `C · p ${f3(row.p)} [${f2(row.lo!)}, ${f2(row.hi!)}]` : "C · not enough evidence", "start"]] as const) {
    svg("circle", { cx: x, cy: midY, r: 20, fill: "none", stroke: col, "stroke-width": 3 }, g);
    svg("circle", { cx: x, cy: midY, r: 13, fill: col }, g);
    const lx = phone ? (anchor === "end" ? 8 : W - 8) : anchor === "end" ? x - 30 : x + 30;
    const an = phone ? (anchor === "end" ? "start" : "end") : anchor;
    const lines: string[] = [];
    for (const wd of name.split(" ")) { const last = lines[lines.length - 1]; if (last && (last + " " + wd).length <= 14) lines[lines.length - 1] = last + " " + wd; else lines.push(wd); }
    const room = an === "end" ? lx - 4 : W - lx - 4, longest = Math.max(...lines.map((l) => l.length));
    const fsz = Math.max(11, Math.min(phone ? 14 : 16, room / (longest * 0.58)));
    const lh = fsz + 2, top = phone ? midY + 42 : midY - 4;
    lines.forEach((l, i) => {
      const a = svg("text", { x: lx, y: top + i * lh, "text-anchor": an, "font-size": fsz, "font-weight": 700, fill: "var(--ink)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 5 }, g);
      a.textContent = l;
    });
    const b = svg("text", { x: lx, y: top + lines.length * lh, "text-anchor": an, "font-size": 11, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--ink-2)", "paint-order": "stroke", stroke: "var(--paper)", "stroke-width": 4 }, g);
    b.textContent = sub;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Ranked list
function intervalBar(lo: number, hi: number, p: number | null, max = 1) {
  const x = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return `<div class="bar" aria-hidden="true"><div class="axis"></div><div class="iv" style="left:${x(lo)};width:calc(${x(hi)} - ${x(lo)})"></div>${p !== null ? `<div class="pt" style="left:${x(p)}"></div>` : ""}</div>`;
}

function renderList() {
  const m = S.m!;
  $("mode-closed").setAttribute("aria-pressed", String(S.mode === "closed"));
  $("mode-open").setAttribute("aria-pressed", String(S.mode === "open"));
  const ol = $("rank");
  ol.replaceChildren();
  const sw = $("swanson");
  sw.replaceChildren();
  $("honest").textContent = "";
  if (S.mode === "closed") {
    $("list-title").textContent = "Bridges";
    $("list-sub").innerHTML = `Terms printed with both ${esc(A().name)} and ${esc(C().name)} up to ${S.year}, at least 2 works on each side, ranked by idf times the weaker of P(B|A) and P(B|C).`;
    const meta = $("list-meta"); meta.replaceChildren();
    const left = document.createElement("span");
    left.append(`${S.closed.length} shown of `, cy(plural(S.candidates, "candidate"), () => ({ title: "Candidates", what: `Every term printed with both topics in at least 2 works on each side up to ${S.year}. The named query returns the top 30 of them.`, cypher: qCand(), params: { a: A().id, c: C().id, year: S.year }, check: (q) => `Engine says ${esc(cell(q.rows[0]?.candidates))}; shown ${S.candidates}.` })));
    meta.append(left);
    if (!S.live) {
      const tg = document.createElement("span");
      tg.className = "mtoggle";
      for (const [mv, label, title] of [["v2c", "v2c frozen (headline)", "The method frozen on the development case before the held-out cases were run."], ["v2d", "v2d generic filter (post hoc)", "v2c plus: terms in the top 1% of the background by document frequency are never bridges. Declared after seeing v2c."]] as const) {
        const b = document.createElement("button");
        b.textContent = label; b.title = title; b.setAttribute("aria-pressed", String(S.method === mv));
        b.addEventListener("click", () => { if (S.method === mv) return; S.method = mv; S.selB = null; void loadPairData().then(() => setYear(S.year)).catch(fail); });
        tg.append(b);
      }
      meta.append(tg);
    }
    // Swanson's own bridges, as the frozen replay ranked them at the cutoff
    const v = variant().closed;
    if (S.live) {
      const lm = S.live.manifest, sa = lm.sampled;
      sw.innerHTML = `<b>Live from OpenAlex</b>: ${esc(lm.a.topic)} resolved to <b>${esc(lm.a.name)}</b>, ${esc(lm.c.topic)} to <b>${esc(lm.c.name)}</b> (${esc(lm.a.resolution)}). Sampled ${fmtInt(sa.a.fetched)} of ${fmtInt(sa.a.total)} and ${fmtInt(sa.c.fetched)} of ${fmtInt(sa.c.total)} works, ${esc(sa.a.sort)}; background ${fmtInt(sa.background.fetched)} works. Terms: <b>${lm.term_source === "mesh" ? "MeSH descriptors" : "OpenAlex keywords, present day only"}</b>. Live mode uses the A and C literatures only (no B literatures), so ranks can differ from a precomputed case.`;
    } else if (S.custom) {
      sw.innerHTML = `<b>Custom pair</b> picked from the ${esc(m.title)} graph. Swanson's bridges and the model score belong to the case's own pair; <button class="linkish" id="pair-reset">back to ${esc(m.a.name)} and ${esc(m.c!.name)}</button>.`;
      sw.querySelector("#pair-reset")!.addEventListener("click", () => void setPair(null));
    } else if (S.year === m.cutoff_year) {
      const count = v.baselines?.count?.concept_ranks ?? [];
      const fmt = (c: ConceptRank) => {
        const cr = count.find((x) => x.concept === c.concept)?.rank;
        return `<span class="sw">${esc(c.term ?? c.concept)}</span> ${c.rank === null ? "not ranked" : `#${c.rank}`} (count baseline ${cr == null ? "not ranked" : `#${cr}`})`;
      };
      const shown = v.concept_ranks.filter((c) => c.rank !== null && c.rank <= 30);
      const rest = v.concept_ranks.filter((c) => !shown.includes(c));
      const sm0 = S.summary;
      const sm: Recall | undefined = sm0 ? (method() === "v2d" ? sm0.other_variant?.v2d : sm0) : undefined;
      const rnd = sm?.random_recall_at_10 ?? (v as { random_recall_at_10?: number }).random_recall_at_10 ?? randomRecall(v.concept_ranks, v.candidates);
      const tail = sm
        ? `Recall at 10 over Swanson's ${sm0!.bridges} bridges (${method()}): <b>Unlinked ${f3(sm.recall_at_10)}</b>, same weakest link without idf ${f3(sm.plain_recall_at_10)}, paper count ${f3(sm.count_recall_at_10)}, random order ${f3(rnd)} (${v.candidates} candidates)${sm.plain_recall_at_10 === sm.recall_at_10 ? ". Here idf adds nothing over the plain weakest link" : ""}.${method() === "v2d" ? " <b>v2d was declared after seeing v2c; v2c stays the headline.</b>" : ""} <a href="${REPO}/blob/main/data/swanson-v2-summary.json">swanson-v2-summary.json</a>`
        : `Recall at 10: ${f3(v.recall_at_10)} vs ${v.baselines?.count ? f3(v.baselines.count.recall_at_10) : "n/a"} by count.`;
      sw.innerHTML = `<b>Swanson's published bridges</b>, frozen replay as of ${m.cutoff_year}: ${shown.map(fmt).join(", ") || "none in the top 30"}${rest.length && rest.length <= 2 ? `, ${rest.map(fmt).join(", ")}` : ""}. ${tail}`
        + (rest.length > 2 ? ` <details><summary>${rest.length} more below the top 30 or not ranked</summary>${rest.map(fmt).join(", ")}.</details>` : "");
    } else {
      sw.innerHTML = `<b>Swanson's published bridges</b> are tagged where they rank in ${S.year}. Move the handle to ${m.cutoff_year} for the frozen replay and the count baseline.`;
    }
    if (!S.closed.length) ol.innerHTML = `<li class="empty">No term is printed with both topics in at least 2 works on each side by ${S.year}.</li>`;
    S.closed.forEach((r, i) => {
      const li = document.createElement("li");
      li.tabIndex = 0;
      li.className = r.b === S.selB ? "sel" : "";
      li.setAttribute("aria-selected", String(r.b === S.selB));
      const c = conceptOf(r.name);
      const wa = wilson(r.n_ab, S.df.a), wc = wilson(r.n_bc, S.df.c);
      const was = S.cutRanks.get(r.b), cy0 = S.m!.cutoff_year;
      const delta = S.year === cy0 ? "" : was === undefined ? `<span class="dl new" title="not in the top 30 as of ${cy0}">new since ${cy0}</span>` : was !== i + 1 ? `<span class="dl ${was > i + 1 ? "up" : "down"}" title="rank ${was} as of ${cy0}">${was > i + 1 ? "up" : "down"} ${Math.abs(was - i - 1)} since ${cy0}</span>` : "";
      li.innerHTML = `<span class="n">${i + 1}</span><span class="name">${esc(r.name)}${c ? `<span class="tag sw" title="${esc(c.concept)}">Swanson</span>` : ""}</span><span class="p"></span>${delta ? `<div class="mv">${delta}</div>` : ""}<div class="sub"><span class="a"></span><span class="c"></span></div>`;
      li.querySelector(".p")!.append(cy(f3(r.score), () => closedSpec(`Score of <b>${esc(r.name)}</b>: idf(B) times min(P(B|A), P(B|C)), as of ${S.year}.`, r.b, "score", r.score)));
      const sa = li.querySelector(".sub .a")!, sc = li.querySelector(".sub .c")!;
      sa.append("A ", cy(String(r.n_ab), () => closedSpec(`Works mentioning both <b>${esc(A().name)}</b> and <b>${esc(r.name)}</b> up to ${S.year} (n<sub>ab</sub>).`, r.b, "n_ab", r.n_ab)), ` [${f3(wa[0])}, ${f3(wa[1])}]`);
      sc.append("C ", cy(String(r.n_bc), () => closedSpec(`Works mentioning both <b>${esc(r.name)}</b> and <b>${esc(C().name)}</b> up to ${S.year} (n<sub>bc</sub>).`, r.b, "n_bc", r.n_bc)), ` [${f3(wc[0])}, ${f3(wc[1])}]`);
      li.addEventListener("click", () => selectBridge(r.b));
      li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectBridge(r.b); } });
      ol.append(li);
    });
    if (S.closed.length > 10 && matchMedia("(max-width: 980px)").matches && !S.showAll) {
      ol.classList.add("short");
      const more = document.createElement("li");
      more.className = "empty more-btn";
      const b = document.createElement("button");
      b.className = "cy"; b.textContent = `Show all ${S.closed.length} bridges`;
      b.addEventListener("click", () => { S.showAll = true; renderList(); });
      more.append(b); ol.append(more);
    } else ol.classList.remove("short");
    $("honest").textContent = `Brackets: 95% Wilson intervals on P(B|A) and P(B|C). Ranks are shown as computed; nothing is pinned.`;
  } else {
    const rows = S.custom ? undefined : S.rk!.by_year[String(S.year)]?.open;
    const ranked = Object.keys(S.rk!.by_year).sort();
    $("list-title").textContent = "Open discovery";
    $("list-sub").innerHTML = `Topics never printed with ${esc(A().name)} up to ${S.year}, reached through shared terms. Ranked by the path score (right). The bar is the model score p with its 90% interval: the chance of being printed together within five years.`;
    const t = S.custom ? undefined : variant().open?.targets?.find((x) => x.id === C().id);
    $("list-meta").innerHTML = rows ? `<span>${plural(rows.length, "candidate")} (top 50), sorted by path score</span><span>${plural(rows.filter((r) => r.abstain).length, "abstention")}</span>` : "";
    if (t) sw.innerHTML = t.rank === null
      ? `<b>${esc(C().name)} is not an open-discovery candidate from this corpus</b>: ${t.open_corpus_works_by_cutoff} works of the open corpus mention it by ${m.cutoff_year}. The list below is the open ranking as computed.`
      : `<b>${esc(C().name)}</b> ranks #${t.rank} in open discovery as of ${m.cutoff_year}.`;
    if (S.live) {
      ol.innerHTML = `<li class="empty">Live mode runs closed discovery only: open discovery is precomputed in Node for the published cases.</li>`;
    } else if (S.custom) {
      ol.innerHTML = `<li class="empty">Open discovery is precomputed in Node for the case's own topic A (${esc(S.m!.a.name)}), not for a custom pair. Closed discovery runs live for any pair.</li>`;
    } else if (!rows) {
      ol.innerHTML = `<li class="empty">The open ranking is precomputed for ${ranked[0]} to ${ranked[ranked.length - 1]}. Move the handle into that range.</li>`;
    } else {
      for (const r of rows) {
        const li = document.createElement("li");
        li.tabIndex = 0;
        li.className = (r.abstain ? "abs " : "") + (r.c === S.selC ? "sel" : "");
        li.innerHTML = `<span class="n">${r.rank}</span><span class="name">${esc(r.name)}</span><span class="p"></span>`
          + (r.abstain || r.p === null ? `<div class="sub"><span>p: not enough evidence (${esc(r.reason.replace(/_/g, " "))})</span><span></span></div>` : intervalBar(r.lo!, r.hi!, r.p) + `<div class="sub"><span class="pp">p ${f3(r.p)} [${f2(r.lo!)}, ${f2(r.hi!)}]</span><span></span></div>`);
        li.querySelector(".p")!.append(cy(f2(r.score), () => openPSpec(r)));
        li.querySelector(".sub span:last-child")!.append(cy(plural(r.n_paths, "path"), () => openPSpec(r)));
        li.addEventListener("click", () => selectOpen(r.c));
        li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectOpen(r.c); } });
        ol.append(li);
      }
    }
    $("honest").textContent = `Model: ${S.rk!.model.calibration_note} Ranked by the transparent path score; the model gives p.`;
  }
}
const openPSpec = (r: OpenRow): Spec => ({
  title: r.name,
  what: `The rank, the path score and the path count come from this query, run here. <b>p and its interval are not Cypher</b>: they come from rankings.json, computed in Node by core/score-pairs.ts with eval/results/model-1985.json (${esc(S.rk!.model.interval)}).`,
  name: "open-discovery", params: { a: A().id, year: S.year },
  check: (q) => { const row = q.rows.find((x) => x.c === r.c); return row ? `Row ${esc(r.c)}: score = ${esc(cell(row.score))}, n_paths = ${esc(cell(row.n_paths))}; shown ${f2(r.score)} and ${r.n_paths}.` : null; },
});

// ---------------------------------------------------------------------------------------------------------
// Evidence
function highlight(w: Work, ids: { a: string[]; b: string[]; c: string[] }) {
  const s = w.sentence!;
  const spans = (w.sentence_terms ?? []).map((t) => {
    const i = t.indexOf(":"), j = t.indexOf(":", i + 1);
    return { start: Number(t.slice(0, i)), end: Number(t.slice(i + 1, j)), id: t.slice(j + 1) };
  }).filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end)).sort((x, y) => x.start - y.start);
  let out = "", at = 0;
  for (const sp of spans) {
    if (sp.start < at) continue;
    const cls = ids.a.includes(sp.id) ? "a" : ids.c.includes(sp.id) ? "c" : ids.b.includes(sp.id) ? "b" : "";
    out += esc(s.slice(at, sp.start)) + `<mark class="${cls}">${esc(s.slice(sp.start, sp.end))}</mark>`;
    at = sp.end;
  }
  return out + esc(s.slice(at));
}
function papers(rows: Work[], n: number, ids: { a: string[]; b: string[]; c: string[] }) {
  const doi = (d: string | null) => d ? (d.startsWith("http") ? d : `https://doi.org/${d}`) : null;
  return rows.map((w) => `<div class="paper"><span class="yr">${w.year}</span><div><span class="t">${esc(w.title)}</span>${doi(w.doi) ? ` <a href="${esc(doi(w.doi))}" target="_blank" rel="noopener">DOI</a>` : ""}${w.sentence ? `<blockquote>${highlight(w, ids)}</blockquote>` : `<span class="nos">no abstract sentence in OpenAlex</span>`}</div></div>`).join("")
    + (n > rows.length ? `<div class="more">${n - rows.length} more works up to ${S.year} are counted but not shipped: the snapshot keeps the earliest and the most recent 12 per edge.</div>` : "");
}
async function edgeBlock(from: string, to: string, fromName: string, toName: string, n: number | null, cls: string, ids: { a: string[]; b: string[]; c: string[] }) {
  const div = document.createElement("div");
  div.className = `edge ${cls}`;
  const spec = edgeSpec(from, to, `${fromName} and ${toName}`);
  const head = document.createElement("div");
  head.className = "eh";
  head.append(`${fromName} and ${toName}`);
  div.append(head, Object.assign(document.createElement("div"), { className: "placeholder", textContent: "Loading the works..." }));
  void runQuery("edge-evidence", spec.params).then((r) => {
    // Works with an abstract sentence first (newest first), then title-only works, newest first.
    const rows = (r.rows as unknown as Work[]).slice().sort((x, y) => Number(!!y.sentence) - Number(!!x.sentence) || y.year - x.year);
    const w = document.createElement("span");
    w.className = "w";
    w.append(n !== null ? `${plural(n, "work")} up to ${S.year}, ` : "", cy(`${rows.length} listed`, () => ({ ...spec, check: (q) => `${q.rows.length} rows, ${rows.length} listed here.` })), ", those with an abstract sentence first");
    head.append(w);
    div.lastElementChild!.outerHTML = r.error ? `<p class="err">${esc(r.error)}</p>` : papers(rows, n ?? rows.length, ids);
  }).catch((e) => { div.lastElementChild!.outerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return div;
}

function pairCard(): HTMLElement {
  const m = S.m!;
  const card = document.createElement("div");
  card.className = "pairc";
  const pair = casePair();
  const k = document.createElement("div");
  k.className = "k";
  k.textContent = `${A().name} and ${C().name}, as of 31 Dec ${S.year}`;
  card.append(k);
  const row = document.createElement("div");
  row.className = "row";
  if (S.link.n > 0) {
    const big = document.createElement("div");
    big.className = "big linked";
    big.append("Printed together: ", cy(String(S.link.n), linkSpec));
    row.append(big);
    const lab = document.createElement("div");
    lab.className = "lab";
    lab.innerHTML = `first in <b>${S.link.first_year}</b>. ${m.reveal_label ? esc(m.reveal_label) + "." : ""}`;
    card.append(row, lab);
  } else if (pair && pair.p !== null && !pair.abstain) {
    const big = document.createElement("div");
    big.className = "big";
    big.append(cy(f3(pair.p), () => ({
      title: "Model score",
      what: `Not a Cypher result: <b>rankings.json, pair_by_year.${S.year}</b> (p ${f3(pair.p!)}, interval ${f3(pair.lo!)} to ${f3(pair.hi!)}), computed in Node by core/score-pairs.ts with eval/results/model-1985.json. ${esc(S.rk!.model.calibration_note)} The statement below shows the pair is not yet in print.`,
      cypher: Q_LINK, params: { a: A().id, c: C().id, year: S.year },
    })));
    const lab = document.createElement("div");
    lab.className = "lab";
    lab.innerHTML = `model score, <b>90% interval ${f3(pair.lo!)} to ${f3(pair.hi!)}</b><br>probability that the two are printed together in at least 2 works within 5 years`;
    row.append(big, lab);
    const iv = document.createElement("div");
    const max = Math.max(0.25, Math.ceil(pair.hi! * 10) / 10);
    const x = (v: number) => `${(v / max) * 100}%`;
    iv.className = "ivbig";
    iv.innerHTML = `<div class="axis"></div><div class="iv" style="left:${x(pair.lo!)};width:calc(${x(pair.hi!)} - ${x(pair.lo!)})"></div><div class="pt" style="left:${x(pair.p!)}"></div><span class="t" style="left:0">0</span><span class="t" style="right:0">${max}</span>`;
    card.append(row, iv);
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = `Trained on another literature (${S.rk!.model.trained_on.split(",")[0]}). ${S.rk!.model.calibration_note}`;
    card.append(note);
  } else {
    const lab = document.createElement("div");
    lab.className = "lab";
    lab.innerHTML = S.live ? `No calibrated probability in live mode: the model scores precomputed cases only.` : S.custom ? `Model score not computed for custom pairs in the browser: it is precomputed in Node for the case's own pair only.` : pair ? `No model score: <b>${esc(pair.reason.replace(/_/g, " "))}</b>.` : `No model score for ${S.year}: pair scores cover ${Object.keys(S.rk?.pair_by_year ?? {}).join(", ") || "no year"}.`;
    row.append(lab);
    card.append(row);
    const n = document.createElement("p");
    n.className = "note";
    n.append("Works printing both up to this year: ", cy(String(S.link.n), linkSpec), ".");
    card.append(n);
  }
  return card;
}

async function renderEvidence() {
  const box = $("evidence");
  box.replaceChildren(pairCard());
  const ids = { a: [A().id], b: [] as string[], c: [C().id] };
  if (S.mode === "closed") {
    const r = S.closed.find((x) => x.b === S.selB);
    if (!r) { box.append(Object.assign(document.createElement("p"), { className: "placeholder", textContent: "Pick a bridge to see the works behind it." })); }
    else {
      ids.b = [r.b];
      const i = S.closed.indexOf(r);
      const c = conceptOf(r.name);
      const h = document.createElement("div");
      h.className = "bridgeh";
      h.innerHTML = `<div class="kicker">Bridge ${i + 1} (${S.closed.length} shown of ${S.candidates} candidates), as of ${S.year}${c ? `, one of Swanson's (${esc(c.concept)})` : ""}</div><h3>${esc(r.name)}<small></small></h3>`;
      const small = h.querySelector("small")!;
      small.append("P(B|A) ", cy(f3(r.p_ab), () => closedSpec(`P(B|A) = n<sub>ab</sub> / df<sub>A</sub> for <b>${esc(r.name)}</b>.`, r.b, "p_ab", r.p_ab)),
        " with 95% Wilson ", ...wil(r.n_ab, S.df.a), ", P(B|C) ", cy(f3(r.p_bc), () => closedSpec(`P(B|C) = n<sub>bc</sub> / df<sub>C</sub> for <b>${esc(r.name)}</b>.`, r.b, "p_bc", r.p_bc)),
        " with ", ...wil(r.n_bc, S.df.c), ".");
      box.append(h, await edgeBlock(A().id, r.b, A().name, r.name, r.n_ab, "", ids), await edgeBlock(r.b, C().id, r.name, C().name, r.n_bc, "c", ids));
    }
  } else {
    const row = S.rk!.by_year[String(S.year)]?.open.find((x) => x.c === S.selC);
    if (!row) { box.append(Object.assign(document.createElement("p"), { className: "placeholder", textContent: "Pick a candidate to see its paths." })); }
    else {
      const h = document.createElement("div");
      h.className = "bridgeh";
      h.innerHTML = `<div class="kicker">Open candidate ${row.rank}, as of ${S.year}</div><h3>${esc(row.name)}<small>${row.abstain || row.p === null ? `not enough evidence (${esc(row.reason.replace(/_/g, " "))})` : `model score ${f3(row.p)}, 90% interval ${f3(row.lo!)} to ${f3(row.hi!)}`}. Top ${row.paths.length} of ${row.n_paths} paths, counted on the open corpus.</small></h3>`;
      box.append(h);
      const ul = document.createElement("div");
      row.paths.forEach((p, i) => {
        const d = document.createElement("div");
        d.className = "paper";
        d.innerHTML = `<span class="yr">${i + 1}</span><div><span class="t">via ${esc(p.name)}</span>${p.fragile ? ' <span class="tag fragile" title="one edge rests on a single work">fragile</span>' : ""}<span class="nos">A ${esc(p.n_ab)} works, P(B|A) [${f3(p.wilson_ab[0])}, ${f3(p.wilson_ab[1])}] · C ${esc(p.n_bc)} works, P(C|B) [${f3(p.wilson_bc[0])}, ${f3(p.wilson_bc[1])}], 95% Wilson</span></div>`;
        const btn = document.createElement("button");
        btn.className = "cy"; btn.textContent = "show works"; btn.style.marginLeft = "8px"; btn.style.fontSize = "11.5px";
        btn.addEventListener("click", async () => {
          const ids2 = { a: [A().id], b: [p.b], c: [row.c] };
          d.after(await edgeBlock(A().id, p.b, A().name, p.name, p.n_ab, "", ids2), await edgeBlock(p.b, row.c, p.name, row.name, p.n_bc, "c", ids2));
          btn.remove();
        });
        d.querySelector(".t")!.after(btn);
        ul.append(d);
      });
      box.append(ul);
    }
  }
  if (S.link.n > 0) box.append(await edgeBlock(A().id, C().id, A().name, C().name, S.link.n, "ac", { a: [A().id], b: [], c: [C().id] }));
}
const wil = (k: number, n: number) => { const [lo, hi] = wilson(k, n); return [`[${f3(lo)}, ${f3(hi)}] (df `, cy(fmtInt(n), dfSpec), ")"]; };

// ---------------------------------------------------------------------------------------------------------
// Brief: the agent layer (web/src/agent/brief.ts, owned by the agent lane), loaded only when the tab opens.
type BriefSentence = { text: string; path_ids: string[]; work_ids: string[]; status: "verified" | "struck"; reasons: string[] };
type BriefResult = {
  source: "llm" | "deterministic"; notice: string | null; model: string | null;
  usage: { input_tokens: number; output_tokens: number; cost_usd: number } | null;
  brief: { sentences: BriefSentence[]; support_rate: number; queries: number };
  pack: { paths: Array<{ id: string; b: { id: string; name: string } }> };
};
const agentModules = import.meta.glob("./agent/brief.ts");
const KEY = "unlinked.anthropic_key";
async function renderBrief() {
  const box = $("brief");
  box.className = "evbody brief";
  const loader = agentModules["./agent/brief.ts"];
  if (!loader) {
    box.innerHTML = `<h2>Brief</h2><p>A short written brief where every sentence cites a path that the page replays in Cypher. It is not part of this build.</p>`;
    return;
  }
  if (!S.m?.c) { box.innerHTML = `<h2>Brief</h2><p>The brief needs a case with both topics.</p>`; return; }
  box.innerHTML = `<h2>Brief</h2><p>Six sentences on ${esc(A().name)} and ${esc(C().name)} as of ${S.year}. The page replays every path a sentence cites, in Cypher, and strikes what the graph does not support.</p>
    <div class="form"><label><span>Anthropic key, optional, kept in this browser</span><input id="br-key" type="password" autocomplete="off" spellcheck="false" placeholder="none: template brief"></label>
    <label><span>Model</span><select id="br-model"><option value="haiku">Claude Haiku 5.5</option><option value="sonnet">Claude Sonnet 5.5</option></select></label></div>
    <div class="acts"><button class="btn small" id="br-run">Write and check the brief</button><button class="linkish" id="br-forget">Forget my key</button></div>
    <div class="out" id="br-out"></div>`;
  const key = $<HTMLInputElement>("br-key"), sel = $<HTMLSelectElement>("br-model");
  key.value = localStorage.getItem(KEY) ?? "";
  key.addEventListener("change", () => { if (key.value) localStorage.setItem(KEY, key.value); else localStorage.removeItem(KEY); });
  $("br-forget").addEventListener("click", () => { localStorage.removeItem(KEY); key.value = ""; });
  $("br-run").addEventListener("click", async () => {
    const out = $("br-out");
    out.textContent = key.value ? "Asking Claude, then replaying every cited path..." : "Writing the template brief and replaying its paths...";
    try {
      const mod = await loader() as { runBrief: (o: unknown) => Promise<BriefResult> };
      const res = await mod.runBrief({
        apiKey: key.value || null, model: sel.value, caseInfo: S.m, year: S.year,
        runQuery: async (name: string, params: Params) => { const r = await runQuery(name, params); if (r.error) throw new Error(r.error); return r.rows; },
      });
      const paths = new Map(res.pack.paths.map((p) => [p.id, p.b]));
      const ok = res.brief.sentences.filter((x) => x.status === "verified").length, struck = res.brief.sentences.length - ok;
      out.replaceChildren();
      const head = document.createElement("div");
      head.className = "tally";
      head.innerHTML = `<b>${ok}</b> supported <b class="${struck ? "bad" : ""}">${struck}</b> struck <span>${res.brief.queries} Cypher replays in this tab; underlined numbers were matched by them. ${res.source === "llm" ? `Written by ${esc(res.model)}${res.usage ? `, ${res.usage.cost_usd.toFixed(4)} USD` : ""}.` : "Template brief, no model called."}</span>`;
      out.append(head);
      if (res.notice && !/^No API key/.test(res.notice)) out.append(Object.assign(document.createElement("p"), { className: "notice", textContent: res.notice }));
      for (const x of res.brief.sentences) {
        const p = document.createElement("div");
        p.className = `sent ${x.status}`;
        const mark = document.createElement("span");
        mark.className = "mark"; mark.textContent = x.status === "verified" ? "checked" : "struck";
        const body = document.createElement("div");
        body.innerHTML = x.status === "verified"
          ? x.text.split(/((?<![\w.\-])\d(?:[\d,]*\d)?(?![\w\-]))/).map((part, i) => i % 2 ? `<span class="num-ok" title="matched by the replay">${esc(part)}</span>` : esc(part)).join("")
          : `<s>${esc(x.text)}</s><span class="why">${esc(x.reasons.join("; "))}</span>`;
        const cites = document.createElement("div");
        cites.className = "cites";

        for (const id of x.path_ids) {
          const bt = paths.get(id);
          if (!bt) continue;
          const open = document.createElement("button");
          open.className = "cy"; open.textContent = `${id}, ${bt.name}`; open.title = `Show the path ${A().name}, ${bt.name}, ${C().name} in the graph`;
          open.addEventListener("click", () => { S.evMode = "evidence"; $("ev-tab-evidence").click(); selectBridge(bt.id); });
          const replay = cy("replay", () => ({ title: `Path ${id}`, what: `The counts this sentence relies on, replayed on the store in this tab: ${esc(A().name)}, <b>${esc(bt.name)}</b>, ${esc(C().name)} as of ${S.year}.`, name: "path-replay", params: { a: A().id, b: bt.id, c: C().id, year: S.year } }));
          const chip = document.createElement("span");
          chip.className = "chip";
          chip.append(Object.assign(document.createElement("span"), { className: "lbl", textContent: "checked: " }), replay, " ", open);
          cites.append(chip, " ");
        }
        body.append(cites);
        p.append(mark, body);
        out.append(p);
      }
    } catch (e) { out.innerHTML = `<span class="err">${esc(e instanceof Error ? e.message : e)}</span>`; }
  });
}

// ---------------------------------------------------------------------------------------------------------
// Time machine
function yearRange(): [number, number] {
  const m = S.m!;
  if (S.live) return [Math.max(m.year_range[0], m.cutoff_year - 14), m.cutoff_year];
  return [Math.max(m.year_range[0], m.cutoff_year - 14), Math.max(m.cutoff_year, m.reveal_year ?? m.cutoff_year)];
}
function renderTM() {
  const m = S.m!;
  const [y0, y1] = yearRange();
  const el = $("tm") as unknown as SVGSVGElement;
  const box = el.getBoundingClientRect();
  const W = Math.max(200, box.width), H = Math.max(60, box.height);
  el.setAttribute("viewBox", `0 0 ${W} ${H}`);
  el.replaceChildren();
  const pad = 18, n = y1 - y0 + 1, bw = (W - 2 * pad) / n, mid = H * 0.5;
  const X = (y: number) => pad + (y - y0) * bw;
  const per = (ys: number[]) => { const c = new Map<number, number>(); for (const y of ys) c.set(y, (c.get(y) ?? 0) + 1); return c; };
  const pa = per(S.years.a), pc = per(S.years.c);
  let max = 1;
  for (let y = y0; y <= y1; y++) max = Math.max(max, pa.get(y) ?? 0, pc.get(y) ?? 0);
  const hmax = H * 0.36;
  const defs = svg("defs", {}, el);
  const pat = svg("pattern", { id: "hatch", width: 5, height: 5, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  svg("line", { x1: 0, y1: 0, x2: 0, y2: 5, stroke: "var(--rule)", "stroke-width": 1.4 }, pat);
  for (let y = y0; y <= y1; y++) {
    const after = y > m.cutoff_year;
    if (after) svg("rect", { x: X(y) + 1, y: 6, width: bw - 2, height: H - 26, fill: "url(#hatch)" }, el);
    const ha = ((pa.get(y) ?? 0) / max) * hmax, hc = ((pc.get(y) ?? 0) / max) * hmax;
    const dim = y > S.year ? .25 : 1;
    svg("rect", { x: X(y) + 2, y: mid - ha, width: Math.max(1, bw - 4), height: ha, fill: "var(--pink)", opacity: .8 * dim }, el);
    svg("rect", { x: X(y) + 2, y: mid + 1, width: Math.max(1, bw - 4), height: hc, fill: "var(--blue)", opacity: .85 * dim }, el);
  }
  svg("line", { x1: pad, x2: W - pad, y1: mid, y2: mid, stroke: "var(--ink)", "stroke-width": 1 }, el);
  const small = W < 500;
  for (let y = y0; y <= y1; y++) {
    if (y % (small ? 10 : 5) !== 0 && y !== y1) continue;
    const t = svg("text", { x: X(y) + bw / 2, y: H - 6, "text-anchor": "middle", "font-size": 10, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--ink-2)" }, el);
    t.textContent = String(y);
  }
  // Years where A and C are printed together
  const both = S.link.first_year;
  if (both !== null && both <= y1) {
    const x = X(both) + bw / 2;
    svg("line", { x1: x, x2: x, y1: 8, y2: H - 20, stroke: "var(--violet)", "stroke-width": 1.4, "stroke-dasharray": "3 3" }, el);
    if (!small) { const t = svg("text", { x: x + 4, y: 16, "font-size": 10, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--violet)" }, el); t.textContent = `${both}: printed together`; }
  }
  // Handle
  const hx = X(S.year) + bw;
  const hg = svg("g", { class: "handle" }, el);
  svg("line", { x1: hx, x2: hx, y1: 2, y2: H - 18, stroke: "var(--ink)", "stroke-width": 2 }, hg);
  svg("rect", { x: hx - 22, y: mid - 10, width: 44, height: 20, rx: 10, fill: "var(--ink)" }, hg);
  const ht = svg("text", { x: hx, y: mid + 4, "text-anchor": "middle", "font-size": 11, "font-family": "ui-monospace, Menlo, monospace", fill: "var(--sheet)" }, hg);
  ht.textContent = String(S.year);
  $("tm-date").textContent = `31 Dec ${S.year}`;
  const nA = S.years.a.filter((y) => y <= S.year).length, nC = S.years.c.filter((y) => y <= S.year).length;
  $("tm-legend").innerHTML = `<div class="row"><span class="sw" style="background:var(--pink)"></span>${esc(A().name)}: ${fmtInt(nA)} papers</div>`
    + `<div class="row"><span class="sw" style="background:var(--blue)"></span>${esc(C().name)}: ${fmtInt(nC)} papers</div>`
    + (S.live ? `<div class="row">live sample: ${fmtInt(S.live.manifest.sampled.a.fetched)} and ${fmtInt(S.live.manifest.sampled.c.fetched)} works</div>` : `<div class="row"><span class="sw" style="background:repeating-linear-gradient(45deg,var(--rule) 0 1.5px,transparent 1.5px 4px)"></span>after ${m.cutoff_year}: papers naming both only</div>`);
}

// ---------------------------------------------------------------------------------------------------------
// Year
async function setYear(y: number) {
  S.year = y;
  const tok = ++S.token;
  const m = S.m!;
  $<HTMLInputElement>("year").value = String(y);
  $("g-year").textContent = String(y);
  $("g-year").className = "y" + (S.link.first_year !== null && y >= S.link.first_year ? " ink" : "");
  $("g-year-note").textContent = y > m.cutoff_year
    ? `The graph as of 31 December ${y}. After ${m.cutoff_year} only the papers naming both topics were fetched, so other counts stop growing.`
    : `The graph as it stood on 31 December ${y}. Nothing published later is counted.`;
  const p = { a: A().id, c: C().id, year: y };
  const [closed, df, link, cand] = await Promise.all([runQuery(closedQuery(), p), runCypher(Q_DF, p), runCypher(Q_LINK, p), runCypher(qCand(), p)]);
  if (tok !== S.token) return;
  for (const r of [closed, df, link, cand]) if (r.error) throw new Error(r.error);
  S.candidates = Number(cand.rows[0]?.candidates ?? 0);
  S.closed = closed.rows as unknown as ClosedRow[];
  S.df = { a: Number(df.rows.find((r) => r.id === A().id)?.df ?? 0), c: Number(df.rows.find((r) => r.id === C().id)?.df ?? 0) };
  S.link = { first_year: (link.rows[0]?.first_year as number | undefined) ?? null, n: Number(link.rows[0]?.n ?? 0) };
  $("g-year").className = "y" + (S.link.n > 0 ? " ink" : "");
  $("g-both").textContent = String(S.link.n);
  $("g-both").className = S.link.n > 0 ? "ink" : "";
  if (!S.selB || !S.closed.some((r) => r.b === S.selB)) S.selB = S.closed.find((r) => conceptOf(r.name))?.b ?? S.closed[0]?.b ?? null;
  const open = S.rk!.by_year[String(y)]?.open;
  if (open && (!S.selC || !open.some((r) => r.c === S.selC))) S.selC = open[0]?.c ?? null;
  renderAll();
  syncUrl();
}
// Play: step the time machine one year at a time from the start of the range to the end.
let playing = false;
function stopPlay() { playing = false; $("play").setAttribute("aria-pressed", "false"); $("play").innerHTML = `<i aria-hidden="true"></i>Play`; $("play").setAttribute("aria-label", "Play the years"); }
async function play() {
  const [y0, y1] = yearRange();
  playing = true;
  $("play").setAttribute("aria-pressed", "true"); $("play").innerHTML = `<i aria-hidden="true"></i>Pause`; $("play").setAttribute("aria-label", "Pause");
  for (let y = S.year >= y1 ? y0 : S.year; y <= y1 && playing; y++) {
    await setYear(y).catch(fail);
    await new Promise((r) => setTimeout(r, y === S.m!.cutoff_year || y === S.link.first_year ? 1400 : 650));
  }
  stopPlay();
}
function renderAll() {
  renderGraph();
  renderList();
  renderTM();
  if (S.evMode === "evidence") void renderEvidence();
}
function selectBridge(b: string) { S.selB = b; S.mode = "closed"; renderAll(); syncUrl(); if (matchMedia("(max-width: 980px)").matches) $("evidence").scrollIntoView({ block: "start" }); }
function selectOpen(c: string) { S.selC = c; S.mode = "open"; renderList(); renderGraph(); void renderEvidence(); syncUrl(); }

function syncUrl() {
  if (S.live) { history.replaceState(null, "", `?live=1`); return; }
  const q = new URLSearchParams({ case: S.m!.id, year: String(S.year) });
  if (S.mode === "closed" && S.selB) q.set("b", S.selB);
  if (S.custom) { q.set("a", S.custom.a.id); q.set("c", S.custom.c.id); }
  if (S.mode === "open" && !S.custom) { q.set("mode", "open"); if (S.selC) q.set("oc", S.selC); }
  const tab = document.querySelector<HTMLElement>(".tabs [aria-selected=true]")?.id.replace("tab-", "");
  if (tab && tab !== "replay") q.set("tab", tab);
  history.replaceState(null, "", `?${q}`);
}

// ---------------------------------------------------------------------------------------------------------
// Pairs: the case's own A and C, or any two terms of the loaded graph
async function loadPairData() {
  const m = S.m!;
  const yrs = await runCypher(Q_YEARS, { a: A().id, c: C().id });
  S.years = { a: (yrs.rows.find((r) => r.id === A().id)?.years as number[]) ?? [], c: (yrs.rows.find((r) => r.id === C().id)?.years as number[]) ?? [] };
  // Ranks at the cutoff, so other years can show how a bridge moved.
  const cut = await runQuery(closedQuery(), { a: A().id, c: C().id, year: m.cutoff_year });
  S.cutRanks = new Map((cut.rows as unknown as ClosedRow[]).map((r, i) => [r.b, i + 1]));
  $("lg-a").textContent = A().name; $("lg-c").textContent = C().name;
  $("pairbtn").innerHTML = `<span>Pair</span> ${esc(A().name)} <i>and</i> ${esc(C().name)}${S.custom ? ' <em>custom</em>' : ""}`;
}
async function setPair(pair: typeof S.custom) {
  S.custom = pair && (pair.a.id !== S.m!.a.id || pair.c.id !== S.m!.c!.id) ? pair : null;
  S.selB = null; S.mode = "closed";
  closePairPanel();
  await loadPairData();
  await setYear(S.year);
}
let summaryRows: SummaryRow[] = [];

function closePairPanel() { $("pairpanel").hidden = true; $("pairbtn").setAttribute("aria-expanded", "false"); }
function wirePairPanel() {
  const panel = $("pairpanel"), btn = $("pairbtn");
  btn.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open) { $<HTMLInputElement>("pp-a").value = A().name; $<HTMLInputElement>("pp-c").value = C().name; picked = { a: A(), c: C() }; $<HTMLButtonElement>("pp-go").disabled = false; $<HTMLInputElement>("pp-a").focus(); }
  });
  $("pp-close").addEventListener("click", closePairPanel);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) closePairPanel(); });
  let picked: { a: { id: string; name: string } | null; c: { id: string; name: string } | null } = { a: null, c: null };
  for (const side of ["a", "c"] as const) {
    const input = $<HTMLInputElement>(`pp-${side}`), hits = $(`pp-${side}-hits`);
    let timer = 0;
    input.addEventListener("input", () => {
      picked[side] = null; $<HTMLButtonElement>("pp-go").disabled = true;
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { hits.replaceChildren(); return; }
      timer = window.setTimeout(async () => {
        // Full-text on Term.name, the named query term-search; quoted words are matched as typed.
        const r = await runQuery("term-search", { q: q.replace(/[^\p{L}\p{N} -]/gu, " ") });
        hits.replaceChildren();
        if (r.error || !r.rows.length) { hits.innerHTML = `<li class="none">${r.error ? esc(r.error) : "No term of this graph matches."}</li>`; return; }
        for (const row of r.rows.slice(0, 8)) {
          const li = document.createElement("li");
          const b = document.createElement("button");
          b.type = "button";
          b.innerHTML = `${esc(row.name)} <small>${esc(row.kind)}, ${esc(row.df)} works</small>`;
          b.addEventListener("click", () => { picked[side] = { id: String(row.id), name: String(row.name) }; input.value = String(row.name); hits.replaceChildren(); $<HTMLButtonElement>("pp-go").disabled = !(picked.a && picked.c && picked.a.id !== picked.c.id); });
          li.append(b); hits.append(li);
        }
      }, 180);
    });
  }
  $("pp-go").addEventListener("click", () => { if (picked.a && picked.c) void setPair({ a: picked.a, c: picked.c }).catch(fail); });
  $("pp-reset").addEventListener("click", () => void setPair(null).catch(fail));
  const ex = (a: string, c: string, y: number) => { $<HTMLInputElement>("lv-a").value = a; $<HTMLInputElement>("lv-c").value = c; $<HTMLInputElement>("lv-year").value = String(y); };
  const setSource = (src: "mesh" | "keywords") => { ($(`lv-src-${src}`) as HTMLInputElement).checked = true; };
  $("lv-ex1").addEventListener("click", () => { ex("raynaud", "fish oil", 1985); setSource("mesh"); void goLive(); });
  $("lv-ex2").addEventListener("click", () => { ex("data center", "waste heat", new Date().getFullYear()); setSource("keywords"); void goLive(); });
  const key = $<HTMLInputElement>("lv-key");
  key.value = localStorage.getItem(OA_KEY) ?? "";
  key.addEventListener("change", () => { if (key.value.trim()) localStorage.setItem(OA_KEY, key.value.trim()); else localStorage.removeItem(OA_KEY); });
  $("lv-go").addEventListener("click", () => void goLive());
}

const OA_KEY = "unlinked.openalex_key";
let liveAbort: AbortController | null = null;
async function goLive() {
  const topicA = $<HTMLInputElement>("lv-a").value.trim(), topicC = $<HTMLInputElement>("lv-c").value.trim();
  const year = Number($<HTMLInputElement>("lv-year").value);
  const termSource = ($("lv-src-keywords") as HTMLInputElement).checked ? "keywords" as const : "mesh" as const;
  const st = $("lv-status");
  if (!topicA || !topicC || !Number.isFinite(year)) { st.innerHTML = `<span class="err">Type topic A, topic C and a year.</span>`; return; }
  liveAbort?.abort();
  liveAbort = new AbortController();
  const go = $<HTMLButtonElement>("lv-go");
  go.disabled = true;
  st.textContent = "Loading the live builder...";
  try {
    const { runLive } = await import("./live.ts");
    const res = await runLive({
      topicA, topicC, year, termSource, apiKey: localStorage.getItem(OA_KEY) || undefined, site: SITE, signal: liveAbort.signal,
      onProgress: (p) => {
        st.innerHTML = `${esc(p.phase)}: ${p.calls} of at most ${p.planned} calls, works fetched A ${fmtInt(p.works.a)}${p.totals.a !== undefined ? ` of ${fmtInt(p.totals.a)}` : ""}, C ${fmtInt(p.works.c)}${p.totals.c !== undefined ? ` of ${fmtInt(p.totals.c)}` : ""}, background ${fmtInt(p.works.background)}. Cost at OpenAlex prices about ${p.costUsd.toFixed(4)} USD${localStorage.getItem(OA_KEY) ? " (your key)" : " (free allowance, no key)"}.`;
      },
    });
    st.textContent = `Built ${fmtInt(res.snap.nodes.length)} nodes and ${fmtInt(res.snap.rels.length)} relationships; loading them into a fresh Relate store...`;
    const m = res.snap.manifest as any;
    const loaded = await loadLiveRows(res.snap.nodes, res.snap.rels, m.built_at);
    S.live = { calls: res.calls, costUsd: res.costUsd, ms: res.ms, loadMs: loaded.ms, termSource: res.termSource, cap: res.cap, keyed: res.keyed, manifest: m };
    S.m = { ...m, c: m.c, notes: m.notes ?? [] } as Manifest;
    S.rk = res.snap.rankings as unknown as Rankings;
    S.replay = null; S.custom = null; S.summary = null; S.selB = null; S.mode = "closed";
    S.loaded = loaded;
    const sel = $<HTMLSelectElement>("case");
    sel.querySelector("option[value=live]")?.remove();
    const opt = new Option(`Live: ${m.a.name} and ${m.c.name}`, "live");
    sel.add(opt, 0); sel.value = "live";
    document.title = `Unlinked live: ${m.a.name} and ${m.c.name}`;
    renderStatus();
    await loadPairData();
    const [y0, y1] = yearRange();
    const slider = $<HTMLInputElement>("year");
    slider.min = String(y0); slider.max = String(y1);
    await setYear(year);
    st.textContent = `Done in ${(res.ms / 1000).toFixed(1)} s: ${res.calls} calls, about ${res.costUsd.toFixed(4)} USD at OpenAlex prices. ${res.snap.closed.length} bridges.`;
    closePairPanel();
    showTab("replay");
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    st.innerHTML = `<span class="err">${esc(e instanceof Error ? e.message : e)}</span>`;
  } finally {
    go.disabled = false;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Case loading
async function openCase(c: Case, want: URLSearchParams | null) {
  S.caseInfo = c;
  S.live = null;
  $<HTMLSelectElement>("case").querySelector("option[value=live]")?.remove();
  $<HTMLSelectElement>("case").value = c.id;
  const loading = $("loading");
  loading.classList.remove("done", "err");
  loading.querySelector("b")!.textContent = "Loading the graph";
  $("phase").textContent = `Downloading ${c.title}`;
  const [m, rk, rp] = await Promise.all([fetchJson<Manifest>(`${c.base}manifest.json`), fetchJson<Rankings>(`${c.base}rankings.json`), fetchJson<Record<string, Replay>>(`${c.base}replay.json`)]);
  S.m = m; S.rk = rk; S.replay = rp["replay-v2"] ?? rp[Object.keys(rp).pop()!];
  document.title = `Unlinked: ${m.a.name} and ${m.c?.name ?? ""}, as of any year`;
  S.loaded = await loadCase(m.id, new URL(c.base, SITE).href, m.built_at, SITE);
  renderStatus();
  S.summary = summaryRows.find((r) => r.case === m.id) ?? null;
  S.custom = null;
  const wa = want?.get("a"), wc = want?.get("c");
  if (wa && wc && (wa !== m.a.id || wc !== m.c!.id)) {
    const names = await runCypher("MATCH (t:Term) WHERE t.id IN [$a, $c] RETURN t.id AS id, t.name AS name", { a: wa, c: wc });
    const na = names.rows.find((r) => r.id === wa)?.name, nc = names.rows.find((r) => r.id === wc)?.name;
    if (na && nc) S.custom = { a: { id: wa, name: String(na) }, c: { id: wc, name: String(nc) } };
  }
  await loadPairData();
  const [y0, y1] = yearRange();
  const slider = $<HTMLInputElement>("year");
  slider.min = String(y0); slider.max = String(y1);
  const wy = Number(want?.get("year"));
  S.selB = want?.get("b") ?? null;
  S.selC = want?.get("oc") ?? null;
  S.mode = want?.get("mode") === "open" ? "open" : "closed";
  await setYear(wy >= y0 && wy <= y1 ? wy : m.cutoff_year);
  loading.classList.add("done");
  if (S.loaded.persistKey) persist(S.loaded.persistKey, new URL(c.base, SITE).href, m.built_at);
  if (document.querySelector("#tab-method[aria-selected=true]")) renderMethod();
  if (document.querySelector("#tab-code[aria-selected=true]")) void renderCode();
}

// ---------------------------------------------------------------------------------------------------------
// Pages: scoreboard, method, code
type Metric = { value: number; ci95: [number, number] };
type Setting = { label: string; source_file: string; command: string; corpus: { label: string; works: number }; scorers: Record<string, Record<string, Metric>>; reliability: Record<string, Array<{ mean_predicted: number; observed_rate: number; n: number }>>; mean_predicted_over_observed?: Record<string, number>; abstention?: { rule: string; test_at_threshold: { coverage: number; positives_retained: number } } };
type Scoreboard = { about: string; protocol: string; command: string; claims: Claim[]; settings: Record<string, Setting> };
const SCORER: Record<string, string> = { full: "Unlinked", full_cos: "Unlinked + vector (post hoc)", no_path: "without paths (ablation)", no_idf: "without IDF (ablation)", pa: "Preferential attachment", cn: "Common neighbors", aa: "Adamic-Adar", cosine: "Vector similarity", headache_as_is: "Unlinked, headache model as is", vascular_trained: "Unlinked, trained on vascular", era_full: "Unlinked, era model" };
const OURS = new Set(["full", "headache_as_is", "vascular_trained", "era_full"]);
const METRICS: Array<[string, string]> = [["roc_auc", "ROC AUC"], ["pr_auc", "PR AUC"], ["hard_roc_auc", "Hard set AUC"], ["mrr", "MRR"], ["hit_at_10", "Hit@10"]];
let sbCache: Scoreboard | null = null;
async function renderScoreboard() {
  const v = $("view-scoreboard");
  if (sbCache) return;
  v.innerHTML = `<p>Loading eval/results/scoreboard.json...</p>`;
  const sb = sbCache = await fetchJson<Scoreboard>("eval/scoreboard.json");
  let html = `<h1>Scoreboard</h1><p>${esc(sb.about)} Rebuild it with <code>${esc(sb.command)}</code>; the protocol was written before the results: <a href="${REPO}/blob/main/${esc(sb.protocol)}">${esc(sb.protocol)}</a>. Intervals are 95% bootstrap. Where a baseline wins, the line says so; hover a value for its path in the file.</p><h2>Claims</h2>`;
  html += `<div class="claims">${dumbbell(sb.claims as Claim[])}${claimList(sb.claims as Claim[])}</div>`;
  for (const [key, s] of Object.entries(sb.settings)) {
    const sw = s as unknown as { label: string; source_file: string; command: string; cases?: Array<{ case: string; role: string; bridges: number; candidates: number; recall_at_10: number; count_recall_at_10: number; plain_recall_at_10: number; random_recall_at_10: number }>; gate_g1_v2?: { criterion: string; median_recall_at_10: number; median_count_recall_at_10: number; passed?: boolean } };
    if (sw.cases) {
      // Swanson closed discovery: per case recall at 10 next to its baselines (no scorer table, no reliability bins).
      html += `<h2>${esc(sw.label)}</h2><p>Source: <a href="${REPO}/blob/main/${esc(sw.source_file)}">${esc(sw.source_file)}</a>, <code>${esc(sw.command)}</code>.</p>`;
      html += `<div class="tablewrap"><table class="sb"><thead><tr><th>Case</th><th>Role</th><th>Bridges</th><th>Candidates</th><th>Recall at 10</th><th>Count</th><th>No idf</th><th>Random</th></tr></thead><tbody>`;
      for (const c of sw.cases) html += `<tr><td>${esc(c.case)}</td><td>${esc(c.role)}</td><td>${c.bridges}</td><td>${fmtInt(c.candidates)}</td><td>${f3(c.recall_at_10)}</td><td>${f3(c.count_recall_at_10)}</td><td>${f3(c.plain_recall_at_10)}</td><td>${f3(c.random_recall_at_10)}</td></tr>`;
      html += `</tbody></table></div>`;
      if (sw.gate_g1_v2) html += `<p>Gate G1, declared before the held-out runs: ${esc(sw.gate_g1_v2.criterion)}. Held-out median ${f3(sw.gate_g1_v2.median_recall_at_10)} against ${f3(sw.gate_g1_v2.median_count_recall_at_10)} for the count baseline: ${sw.gate_g1_v2.median_recall_at_10 >= 0.25 && sw.gate_g1_v2.median_recall_at_10 > sw.gate_g1_v2.median_count_recall_at_10 ? "passed" : "<b>not passed</b>"}.</p>`;
      continue;
    }
    html += `<h2>${esc(s.label)}</h2><p>${esc(s.corpus.label)}, ${fmtInt(s.corpus.works)} works. Source: <a href="${REPO}/blob/main/${esc(s.source_file)}">${esc(s.source_file)}</a>, <code>${esc(s.command)}</code>.${s.mean_predicted_over_observed ? ` Mean predicted over observed: ${Object.entries(s.mean_predicted_over_observed).map(([k, v]) => `${esc(SCORER[k] ?? k)} ${f2(v)}`).join(", ")}.` : ""}${s.abstention ? ` Abstention (${esc(s.abstention.rule)}): coverage ${f3(s.abstention.test_at_threshold.coverage)}, ${fmtInt(s.abstention.test_at_threshold.positives_retained)} positives kept.` : ""}</p>`;
    const best: Record<string, number> = {};
    for (const [mk] of METRICS) best[mk] = Math.max(...Object.values(s.scorers).map((x) => x[mk]?.value ?? -1));
    html += `<div class="tablewrap"><table class="sb"><thead><tr><th>Method</th>${METRICS.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>`;
    for (const [sk, sc] of Object.entries(s.scorers)) {
      html += `<tr class="${OURS.has(sk) ? "ours" : ""}"><td>${esc(SCORER[sk] ?? sk)}</td>${METRICS.map(([mk]) => { const mv = sc[mk]; return mv ? `<td class="${mv.value === best[mk] ? "win" : ""}" title="settings.${esc(key)}.scorers.${esc(sk)}.${mk}"><span class="v">${f3(mv.value)}</span><span class="ci">${f3(mv.ci95[0])} to ${f3(mv.ci95[1])}</span></td>` : "<td></td>"; }).join("")}</tr>`;
    }
    html += `</tbody></table></div>`;
    html += `<div class="relgrid">${Object.entries(s.reliability).map(([rk, bins]) => `<figure>${reliability(bins)}<figcaption>Reliability, ${esc(rk.replace(/_/g, " "))}: mean predicted against observed rate per bin (log scales). On the diagonal = calibrated.</figcaption></figure>`).join("")}</div>`;
  }
  html += `<p>Violet: the best value in its column. Ablations and the post hoc variant are listed for completeness; the shipped model is the first row of each table.</p>`;
  v.innerHTML = html;
}
function reliability(bins: Array<{ mean_predicted: number; observed_rate: number; n: number }>) {
  const pts = bins.filter((b) => b.mean_predicted > 0 && b.observed_rate > 0);
  const all = pts.flatMap((b) => [b.mean_predicted, b.observed_rate]);
  if (!all.length) return "<svg viewBox='0 0 240 200'></svg>";
  const lo = Math.floor(Math.log10(Math.min(...all))), hi = Math.ceil(Math.log10(Math.max(...all)));
  const X = (v: number) => 30 + ((Math.log10(v) - lo) / (hi - lo)) * 200, Y = (v: number) => 180 - ((Math.log10(v) - lo) / (hi - lo)) * 170;
  let s = `<svg viewBox="0 0 240 200" role="img" aria-label="Reliability diagram"><line x1="30" y1="180" x2="230" y2="10" stroke="var(--graphite)" stroke-dasharray="4 4"/><line x1="30" y1="180" x2="230" y2="180" stroke="var(--rule)"/><line x1="30" y1="10" x2="30" y2="180" stroke="var(--rule)"/>`;
  s += `<text x="30" y="196" font-size="9" font-family="ui-monospace, Menlo, monospace" fill="var(--ink-2)">1e${lo}</text><text x="230" y="196" font-size="9" text-anchor="end" font-family="ui-monospace, Menlo, monospace" fill="var(--ink-2)">1e${hi}</text>`;
  s += `<polyline fill="none" stroke="var(--violet)" stroke-width="1.6" points="${pts.map((b) => `${X(b.mean_predicted)},${Y(b.observed_rate)}`).join(" ")}"/>`;
  s += pts.map((b) => `<circle cx="${X(b.mean_predicted)}" cy="${Y(b.observed_rate)}" r="3" fill="var(--violet)"/>`).join("");
  return s + "</svg>";
}
function renderMethod() {
  const m = S.m!;
  const v = $("view-method");
  const doc = (p: string, t: string) => `<a href="${REPO}/blob/main/${p}">${t}</a>`;
  v.innerHTML = `<h1>Method</h1>
  <p>Unlinked replays Swanson's literature-based discovery (the ABC model) on a graph built from OpenAlex: works mention terms (MeSH descriptors and title phrases), and two terms co-occur when a work mentions both. "The graph as of 31 December Y" counts only the works published up to Y; nothing in the store changes with the year, the queries filter on it.</p>
  <h2>Closed discovery</h2><p>Given A and C, the bridges B are the terms printed with both, in at least 2 works on each side. Score = idf(B) times the weaker of P(B|A) and P(B|C), a transparent heuristic. The method (v2c) was frozen on the fish oil case before the two held-out cases were run: ${doc("docs/specs/2026-12-08-swanson-protocol.md", "Swanson protocol")}.</p>
  <h2>Open discovery and the model score</h2><p>From A alone, candidates C never printed with A are ranked by the sum of path links on the open corpus (the C literature is left out, so the known answer cannot leak in). The model score p is a logistic model over graph features, calibrated with Platt scaling and given a 90% bootstrap interval with refit; it abstains when the interval is too wide. ${esc(S.rk?.model.calibration_note ?? "")} Benchmark: ${doc("docs/specs/2026-12-08-eval-protocol.md", "evaluation protocol")}, ${doc("eval/results/REPORT.md", "report")}.</p>
  <h2>Confidence on every number</h2><ul><li>Each edge count opens the works behind it, up to 12 per edge, with the abstract sentence naming the terms when OpenAlex has an abstract.</li><li>Rates carry 95% Wilson intervals. An edge resting on one work is tagged fragile.</li><li>Every number opens its Cypher; the same files in ${doc("queries", "queries/")} run in the relate CLI and the MCP server.</li></ul>
  <h2>This case: ${esc(m.title)}</h2><p>${esc(m.subtitle)}. Built with <code>${esc(m.command)}</code> on ${esc(m.built_at.slice(0, 10))}: ${fmtInt(m.counts.works)} works, ${fmtInt(m.counts.terms)} terms, ${fmtInt(m.counts.co_occurs)} co-occurrence pairs. Data contract: ${doc("docs/specs/2026-12-08-data-contract.md", "data contract")}.</p>
  <h3>Notes shipped with the snapshot</h3><ul>${m.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
}
async function renderCode() {
  const v = $("view-code");
  const m = S.m!;
  const index = await fetchJson<Record<string, string>>("queries.json");
  const defaults: Record<string, Params> = {
    "closed-discovery": { a: m.a.id, c: m.c!.id, year: S.year },
    "open-discovery": { a: m.a.id, year: S.year },
    "edge-evidence": { from: m.a.id, to: S.selB ?? m.c!.id, year: S.year },
    "term-search": { q: m.a.name.split(/[ ,]/)[0].toLowerCase() },
    "hybrid-evidence": { vector: null, q: `${m.c!.name} ${S.closed.find((r) => r.b === S.selB)?.name ?? ""}`.trim(), terms: [m.a.id, m.c!.id], year: S.year },
  };
  let html = `<h1>Code</h1><p>Everything this page computes runs in Relate 1.6.0 compiled to WebAssembly, in a worker of this tab. The same named queries run on your machine:</p>
  <div class="codeblk"><div class="ch"><span>terminal, Node 22.18 or later, nothing to install first</span></div><pre><span class="c"># replay the three Swanson cases</span>
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson

<span class="c"># one named query, its Cypher printed</span>
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz \\
  query ${esc(m.id)} closed-discovery a=${esc(m.a.id)} c=${esc(m.c!.id)} year=${S.year}

<span class="c"># the same graph for your assistant, read-only: builds the store and prints</span>
<span class="c"># the exact "claude mcp add" line with the store's absolute path</span>
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp ${esc(m.id)}

<span class="c"># from a clone instead: build the stores, then add the server</span>
node pipeline/cli.ts store
claude mcp add unlinked -- relate serve --mcp stdio --database ./data/${esc(m.id)}.rl --read-only

<span class="c"># the Relate CLI, pinned to 1.6.0 (macOS arm64 shown; darwin-amd64, linux-amd64,</span>
<span class="c"># linux-arm64 and windows-amd64.exe are on the same release, with SHA256SUMS)</span>
curl -fsSL -o relate https://github.com/relatedb/relate/releases/download/v1.6.0/relate-darwin-arm64
chmod +x relate && ./relate --version</pre></div>
  <p>MCP details: <a href="${REPO}/blob/main/docs/mcp.md">docs/mcp.md</a>. Source: <a href="${REPO}">github.com/solanathouu/unlinked</a>.</p><h2>Named queries</h2><p>Run any of them here, on ${esc(m.title)} as of ${S.year}. Parameters are editable.</p>`;
  const names = Object.keys(index).sort();
  for (const n of names) html += `<div class="codeblk" id="code-${esc(n)}"><div class="ch"><span>queries/${esc(n)}.cypher</span>${defaults[n] ? `<button class="run" data-q="${esc(n)}">Run in page</button>` : `<span>${n === "similar-works" ? "needs the vector index: CLI and MCP only" : "run by the Brief tab"}</span>`}</div><pre>Loading...</pre>${defaults[n] ? `<label class="params" style="display:block;padding:0 12px 8px;font-size:11px;color:var(--ink-2)">Parameters<textarea rows="2" style="display:block;width:100%;font-family:var(--mono);font-size:11px">${esc(JSON.stringify(defaults[n]))}</textarea></label>` : ""}<div class="res"></div></div>`;
  v.innerHTML = html;
  for (const n of names) {
    const blk = $(`code-${n}`);
    fetch(new URL(index[n], SITE)).then((r) => r.text()).then((t) => { blk.querySelector("pre")!.innerHTML = hiCypher(t.trim()); });
    blk.querySelector<HTMLButtonElement>(".run")?.addEventListener("click", async () => {
      const res = blk.querySelector(".res")!;
      let params: Params;
      try { params = JSON.parse(blk.querySelector("textarea")!.value); } catch { res.innerHTML = `<span class="err">Parameters are not valid JSON.</span>`; return; }
      res.textContent = "Running...";
      const r = await runQuery(n, params);
      res.innerHTML = r.error ? `<span class="err">${esc(r.error)}</span>` : `${plural(r.rows.length, "row")} in ${r.ms} ms (engine ${r.engineMs ?? "?"} ms)<table><thead><tr>${r.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${r.rows.slice(0, 20).map((row) => `<tr>${r.columns.map((c) => `<td>${esc(cell(row[c]))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Wiring
function showTab(name: string) {
  for (const t of ["replay", "scoreboard", "method", "code"]) {
    $(`tab-${t}`).setAttribute("aria-selected", String(t === name));
    $(`view-${t}`).hidden = t !== name;
  }
  if (name === "scoreboard") void renderScoreboard().catch(fail);
  if (name === "method" && S.m) renderMethod();
  if (name === "code" && S.m) void renderCode().catch(fail);
  if (name === "replay" && S.m) requestAnimationFrame(() => { renderGraph(); renderTM(); });
  if (S.m) syncUrl();
}
function fail(e: unknown) {
  console.error(e);
  const msg = e instanceof Error ? e.message : String(e);
  const s = $("status"); s.textContent = `Error: ${msg}`; s.classList.add("err");
  const l = $("loading"); l.classList.remove("done"); l.classList.add("err");
  l.querySelector("b")!.textContent = "Could not load the graph";
  $("phase").textContent = msg;
}

async function main() {
  onPhase((t) => { $("phase").textContent = t; });
  for (const t of ["replay", "scoreboard", "method", "code"]) $(`tab-${t}`).addEventListener("click", () => showTab(t));
  $("mode-closed").addEventListener("click", () => { S.mode = "closed"; renderList(); renderGraph(); void renderEvidence(); syncUrl(); });
  $("mode-open").addEventListener("click", () => { S.mode = "open"; renderList(); renderGraph(); void renderEvidence(); syncUrl(); });
  $("ev-tab-evidence").addEventListener("click", () => { S.evMode = "evidence"; $("ev-tab-evidence").setAttribute("aria-selected", "true"); $("ev-tab-brief").setAttribute("aria-selected", "false"); $("evidence").hidden = false; $("brief").hidden = true; void renderEvidence(); });
  $("ev-tab-brief").addEventListener("click", () => { S.evMode = "brief"; $("ev-tab-brief").setAttribute("aria-selected", "true"); $("ev-tab-evidence").setAttribute("aria-selected", "false"); $("evidence").hidden = true; $("brief").hidden = false; void renderBrief(); });
  $("year").addEventListener("input", (e) => { stopPlay(); void setYear(Number((e.target as HTMLInputElement).value)).catch(fail); });
  $("play").addEventListener("click", () => { if (playing) stopPlay(); else void play(); });
  $("sh-close").addEventListener("click", closeSheet);
  $("backdrop").addEventListener("click", closeSheet);
  $("sh-run").addEventListener("click", () => void runSheet());
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
  new ResizeObserver(() => { if (S.m) { renderGraph(); renderTM(); } }).observe($("g").parentElement!);

  S.cases = await fetchJson<Case[]>("cases.json");
  summaryRows = (await fetchJson<{ cases: SummaryRow[] }>("swanson-summary.json").catch(() => ({ cases: [] as SummaryRow[] }))).cases.filter((r) => typeof r.recall_at_10 === "number");
  wirePairPanel();
  const sel = $<HTMLSelectElement>("case");
  for (const c of S.cases) sel.add(new Option(c.title, c.id));
  const q = new URLSearchParams(location.search);
  const first = S.cases.find((c) => c.id === q.get("case")) ?? S.cases[0];
  if (!first) throw new Error("No case is published.");
  sel.value = first.id;
  sel.addEventListener("change", () => { const c = S.cases.find((x) => x.id === sel.value); if (c) void openCase(c, null).catch(fail); });
  const tab = q.get("tab");
  if (tab && ["scoreboard", "method", "code"].includes(tab)) showTab(tab);
  await openCase(first, q);
  // Arriving from the landing's last card: play the years once (never under reduced motion).
  if (q.get("play") === "1" && !matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => void play(), 900);
  if (tab && ["method", "code"].includes(tab)) showTab(tab);
}
main().catch(fail);
