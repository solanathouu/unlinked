// The page: case picker, time machine slider, sigma graph of A -> B -> C paths, ranked hypotheses
// from rankings.json, evidence works and "Show the Cypher" on every number. All queries run in the
// graph worker (Relate WASM).
import Graph from "graphology";
import Sigma from "sigma";
import type { LoadResult, Params, QueryResult, Request, Response, Row } from "./protocol.ts";

type Case = { id: string; title: string; subtitle: string; base: string; fixture: boolean };
type Manifest = {
  id: string; title: string; subtitle: string;
  a: { id: string; name: string }; c: { id: string; name: string } | null;
  cutoff_year: number; reveal_year: number | null; reveal_label: string | null;
  year_range: [number, number]; built_at: string; source: string; command: string;
  notes: string[]; fixture?: boolean;
};
type Path = { b: string; name: string; n_ab: number; n_bc: number; wilson_ab: [number, number]; wilson_bc: [number, number]; fragile: boolean };
type Open = { c: string; name: string; p: number | null; lo: number | null; hi: number | null; abstain: boolean; rank: number; paths: Path[] };
type Closed = { b: string; name: string; score: number; rank: number; n_ab: number; n_bc: number };
type Rankings = { model: { name: string; version: string; trained_on: string; calibration: string }; by_year: Record<string, { closed?: Closed[]; open: Open[] }> };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const site = new URL(import.meta.env.BASE_URL, location.href).href;
const fmt = (v: number, d = 2) => v.toFixed(d);
const GRAPH_TOP = 10; // hypotheses drawn
const GRAPH_PATHS = 4; // paths per hypothesis drawn

// --- Worker client -------------------------------------------------------------------------------
let worker = startWorker();
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function startWorker(): Worker {
  const w = new Worker(new URL("./graph.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (ev: MessageEvent<Response | { type: "phase"; text: string }>) => {
    const msg = ev.data;
    if ("type" in msg) return setStatus(msg.text);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.value);
    else {
      if (msg.trap) worker = startWorker(); // the instance is dead; the next load gets a fresh one
      p.reject(new Error(msg.error));
    }
  };
  return w;
}

type Body<T> = T extends unknown ? Omit<T, "id"> : never;
function call<T>(req: Body<Request>): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker.postMessage({ ...req, id });
  });
}
const runQuery = (spec: QuerySpec) => call<QueryResult>({ op: "query", name: spec.name, cypher: spec.cypher, params: spec.params });

// --- State ---------------------------------------------------------------------------------------
let cases: Case[] = [];
let manifest: Manifest;
let rankings: Rankings;
let years: number[] = [];
let year = 0;
let selected: string | null = null; // selected hypothesis (C id)
let loaded: LoadResult | null = null;
let sigma: Sigma | null = null;
const graph = new Graph({ type: "undirected", multi: false });

function setStatus(text: string) {
  $("status").textContent = text;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(new URL(url, site));
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

// --- "Show the Cypher" ---------------------------------------------------------------------------
type QuerySpec = { name?: string; cypher?: string; params: Params; note?: string };

/** A number that toggles a panel with the exact query behind it, its params and a re-run button. */
function num(label: string, spec: QuerySpec, title = "Show the Cypher behind this number"): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "num";
  b.textContent = label;
  b.title = title;
  b.setAttribute("aria-expanded", "false");
  let panel: HTMLElement | null = null;
  b.addEventListener("click", () => {
    if (panel) {
      panel.remove();
      panel = null;
      b.setAttribute("aria-expanded", "false");
      return;
    }
    panel = cypherPanel(spec);
    const host = b.closest(".row") ?? b.parentElement!;
    host.after(panel);
    b.setAttribute("aria-expanded", "true");
  });
  return b;
}

function cypherPanel(spec: QuerySpec): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "cypher";
  const head = document.createElement("div");
  head.className = "meta";
  head.textContent = spec.name ? `Named query queries/${spec.name}.cypher (same text in the browser, the relate CLI and the MCP server)` : "Cypher";
  const pre = document.createElement("pre");
  pre.textContent = spec.cypher ?? "Loading...";
  const params = document.createElement("textarea");
  params.rows = 2;
  params.setAttribute("aria-label", "Parameters (JSON)");
  params.value = JSON.stringify(spec.params);
  const run = document.createElement("button");
  run.type = "button";
  run.textContent = "Run again";
  const out = document.createElement("div");
  panel.append(head);
  if (spec.note) {
    const n = document.createElement("p");
    n.className = "meta";
    n.textContent = spec.note;
    panel.append(n);
  }
  panel.append(pre, params, run, out);
  const go = async () => {
    out.textContent = "Running...";
    let p: Params;
    try {
      p = JSON.parse(params.value) as Params;
    } catch {
      out.innerHTML = `<p class="error">Parameters are not valid JSON.</p>`;
      return;
    }
    try {
      const r = await runQuery({ ...spec, params: p });
      pre.textContent = r.cypher.trim();
      out.replaceChildren(resultView(r));
    } catch (e) {
      out.innerHTML = "";
      const err = document.createElement("p");
      err.className = "error";
      err.textContent = e instanceof Error ? e.message : String(e);
      out.append(err);
    }
  };
  run.addEventListener("click", go);
  void go();
  return panel;
}

function resultView(r: QueryResult): HTMLElement {
  const box = document.createElement("div");
  const meta = document.createElement("p");
  meta.className = r.error ? "error" : "meta";
  meta.textContent = r.error
    ? `Error: ${r.error}`
    : `${r.rows.length} row${r.rows.length === 1 ? "" : "s"} in ${r.ms} ms (engine ${r.engineMs ?? "?"} ms), Relate WASM ${loaded?.relateVersion ?? ""}`;
  box.append(meta);
  if (!r.error && r.rows.length) {
    const table = document.createElement("table");
    const head = table.createTHead().insertRow();
    for (const c of r.columns) head.insertCell().outerHTML = `<th>${escapeHtml(c)}</th>`;
    const body = table.createTBody();
    for (const row of r.rows.slice(0, 25)) {
      const tr = body.insertRow();
      for (const c of r.columns) tr.insertCell().textContent = cell(row[c]);
    }
    box.append(table);
    if (r.rows.length > 25) {
      const more = document.createElement("p");
      more.className = "meta";
      more.textContent = `First 25 of ${r.rows.length} rows shown.`;
      box.append(more);
    }
  }
  return box;
}

const cell = (v: unknown) => (v === null || v === undefined ? "null" : typeof v === "object" ? JSON.stringify(v) : String(v));
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

// --- Rendering -----------------------------------------------------------------------------------
function currentYearData() {
  return rankings.by_year[String(year)] ?? { open: [], closed: [] };
}

function render() {
  $("year-out").textContent = String(year);
  const reveal = $("reveal");
  if (manifest.reveal_year !== null && manifest.reveal_label && year >= manifest.reveal_year) {
    reveal.hidden = false;
    reveal.textContent = `${manifest.reveal_year}: ${manifest.reveal_label}`;
  } else reveal.hidden = true;
  renderHypotheses();
  renderClosed();
  renderGraph();
}

function edgeSpec(from: string, to: string): QuerySpec {
  return { name: "edge-evidence", params: { from, to, year } };
}

function pathItem(h: Open, p: Path): HTMLLIElement {
  const li = document.createElement("li");
  li.className = "path";
  const row = document.createElement("div");
  row.className = "row";
  const link = document.createElement("button");
  link.type = "button";
  link.className = "path-link";
  link.textContent = `via ${p.name}`;
  link.title = "Show the works behind this path";
  link.addEventListener("click", () => void showEvidence(h, p));
  const ab = num(String(p.n_ab), edgeSpec(manifest.a.id, p.b), "Works linking A and B (click for the Cypher)");
  const bc = num(String(p.n_bc), edgeSpec(p.b, h.c), "Works linking B and C (click for the Cypher)");
  row.append(link, "A-B works", ab, `[${fmt(p.wilson_ab[0])}, ${fmt(p.wilson_ab[1])}]`, "B-C works", bc, `[${fmt(p.wilson_bc[0])}, ${fmt(p.wilson_bc[1])}]`);
  if (p.fragile) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = "fragile";
    tag.title = "At least one edge rests on a single work";
    row.append(tag);
  }
  li.append(row);
  return li;
}

function renderHypotheses() {
  const list = $("hypotheses");
  list.replaceChildren();
  const open = currentYearData().open;
  if (!open.length) {
    list.innerHTML = `<li class="abstain">No hypothesis for ${year}.</li>`;
    return;
  }
  for (const h of open) {
    const li = document.createElement("li");
    li.className = "hyp" + (h.c === selected ? " selected" : "");
    li.dataset.c = h.c;
    const row = document.createElement("div");
    row.className = "row";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = h.name;
    row.append(name);
    const spec: QuerySpec = {
      name: "open-discovery",
      params: { a: manifest.a.id, year },
      note: `The probability comes from rankings.json (model ${rankings.model.name}, calibration: ${rankings.model.calibration}). The paths it is built on come from this query.`,
    };
    if (h.abstain || h.p === null) {
      const s = document.createElement("span");
      s.className = "abstain";
      s.textContent = "not enough evidence";
      row.append(s, num(`${h.paths.length} path${h.paths.length === 1 ? "" : "s"}`, spec));
    } else {
      row.append("p =", num(fmt(h.p), spec));
      if (h.lo !== null && h.hi !== null) row.append(`90% interval [${fmt(h.lo)}, ${fmt(h.hi)}]`);
    }
    li.append(row);
    const paths = document.createElement("ul");
    paths.className = "paths";
    for (const p of h.paths) paths.append(pathItem(h, p));
    li.append(paths);
    list.append(li);
  }
}

function renderClosed() {
  const section = $("closed-section");
  const c = manifest.c;
  const closed = currentYearData().closed ?? [];
  section.hidden = !c;
  if (!c) return;
  $("closed-a").textContent = manifest.a.name;
  $("closed-c").textContent = c.name;
  const list = $("closed");
  list.replaceChildren();
  if (!closed.length) {
    list.innerHTML = `<li class="abstain">No bridge in ${year}.</li>`;
    return;
  }
  const spec: QuerySpec = { name: "closed-discovery", params: { a: manifest.a.id, c: c.id, year } };
  for (const b of closed) {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "row";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = b.name;
    row.append(name, "score", num(fmt(b.score, 3), spec), "A-B", num(String(b.n_ab), edgeSpec(manifest.a.id, b.b)), "B-C", num(String(b.n_bc), edgeSpec(b.b, c.id)));
    li.append(row);
    list.append(li);
  }
}

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

function renderGraph() {
  graph.clear();
  const top = currentYearData().open.slice(0, GRAPH_TOP);
  const a = manifest.a;
  graph.addNode(a.id, { label: a.name, x: 0, y: 0, size: 12, color: cssVar("--node-a") });
  const bs: Array<{ id: string; name: string; w: number }> = [];
  for (const h of top) for (const p of h.paths.slice(0, GRAPH_PATHS)) {
    const seen = bs.find((b) => b.id === p.b);
    if (seen) seen.w += p.n_ab;
    else bs.push({ id: p.b, name: p.name, w: p.n_ab });
  }
  const spread = (i: number, n: number) => (n <= 1 ? 0 : (0.5 - i / (n - 1)) * 2); // rank 1 on top
  bs.forEach((b, i) => graph.addNode(b.id, { label: b.name, x: 1, y: spread(i, bs.length), size: 5 + Math.min(8, Math.log2(1 + b.w) * 2), color: cssVar("--node-b") }));
  top.forEach((h, i) => {
    const color = h.c === selected ? cssVar("--node-selected") : cssVar("--node-c");
    graph.addNode(h.c, { label: h.name, x: 2, y: spread(i, top.length), size: 5 + 8 * (h.p ?? 0), color });
  });
  const edge = (s: string, t: string, n: number) => {
    if (!graph.hasEdge(s, t)) graph.addEdge(s, t, { size: 1 + Math.min(5, Math.log2(1 + n)), color: cssVar("--edge") });
  };
  for (const h of top) for (const p of h.paths.slice(0, GRAPH_PATHS)) {
    edge(a.id, p.b, p.n_ab);
    edge(p.b, h.c, p.n_bc);
  }
  if (!sigma) {
    sigma = new Sigma(graph, $("graph"), {
      // sigma 4 defaults to sizes in graph units; ours are pixels
      settings: { itemSizesReference: "screen", renderEdgeLabels: false, labelRenderedSizeThreshold: 0, labelDensity: 10, enableCameraRotation: false },
    });
    sigma.on("clickNode", ({ node }) => {
      if (!currentYearData().open.some((h) => h.c === node)) return;
      select(node);
      document.querySelector(`.hyp[data-c="${CSS.escape(node)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  } else sigma.refresh();
}

/** Marks a hypothesis as selected without rebuilding the lists (open Cypher panels stay open). */
function select(c: string) {
  selected = c;
  for (const li of document.querySelectorAll<HTMLElement>(".hyp")) li.classList.toggle("selected", li.dataset.c === c);
  renderGraph();
}

async function showEvidence(h: Open, p: Path) {
  select(h.c);
  const section = $("evidence-section");
  const box = $("evidence");
  section.hidden = false;
  box.textContent = "Loading the works...";
  const block = async (title: string, from: string, to: string, n: number) => {
    const wrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.textContent = title;
    wrap.append(h3);
    const spec = edgeSpec(from, to);
    const r = await runQuery(spec);
    const row = document.createElement("div");
    row.className = "row";
    row.append(`${r.rows.length} work${r.rows.length === 1 ? "" : "s"} in the snapshot, ${n} counted up to ${year}`, num("Cypher", spec));
    wrap.append(row);
    if (r.error) {
      const e = document.createElement("p");
      e.className = "error";
      e.textContent = r.error;
      wrap.append(e);
    }
    const ol = document.createElement("ol");
    for (const w of r.rows as Row[]) {
      const li = document.createElement("li");
      li.append(`${cell(w.year)}. ${cell(w.title)}`);
      const doi = typeof w.doi === "string" && w.doi ? (w.doi.startsWith("http") ? w.doi : `https://doi.org/${w.doi}`) : null;
      if (doi) {
        const a = document.createElement("a");
        a.href = doi;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "DOI";
        li.append(" ", a);
      }
      ol.append(li);
    }
    wrap.append(ol);
    return wrap;
  };
  try {
    const parts = await Promise.all([
      block(`${manifest.a.name} and ${p.name}`, manifest.a.id, p.b, p.n_ab),
      block(`${p.name} and ${h.name}`, p.b, h.c, p.n_bc),
    ]);
    box.replaceChildren(...parts);
    section.scrollIntoView({ block: "nearest", behavior: "smooth" });
  } catch (e) {
    box.textContent = e instanceof Error ? e.message : String(e);
  }
}

// --- Loading -------------------------------------------------------------------------------------
async function loadCase(c: Case) {
  setStatus(`Loading ${c.title}`);
  const base = new URL(c.base, site).href;
  [manifest, rankings] = await Promise.all([fetchJson<Manifest>(`${c.base}manifest.json`), fetchJson<Rankings>(`${c.base}rankings.json`)]);
  $("case-subtitle").textContent = manifest.subtitle;
  $("a-name").textContent = manifest.a.name;
  const banner = $("banner");
  banner.hidden = !c.fixture && manifest.source === "OpenAlex";
  banner.textContent = c.fixture || manifest.fixture
    ? "Fixture: synthetic data generated to test this page. No name or number here is a research result."
    : `Source: ${manifest.source}.`;

  years = Object.keys(rankings.by_year).map(Number).sort((x, y) => x - y);
  const slider = $<HTMLInputElement>("year");
  slider.min = String(years[0]);
  slider.max = String(years[years.length - 1]);
  year = years.includes(manifest.cutoff_year) ? manifest.cutoff_year : years[years.length - 1];
  slider.value = String(year);
  slider.disabled = false;
  selected = null;
  $("evidence-section").hidden = true;

  loaded = await call<LoadResult>({ op: "load", caseId: manifest.id, base, builtAt: manifest.built_at, site });
  render();
  renderStatus();
  document.body.dataset.readyMs = String(Math.round(performance.now()));
  if (loaded.persistKey) persist(loaded.persistKey, base, manifest.built_at);
}

function renderStatus() {
  if (!loaded) return;
  const s = $("status");
  s.replaceChildren(
    `Relate WASM ${loaded.relateVersion}, `,
    num(loaded.nodes.toLocaleString("en-US"), { cypher: "MATCH (n:Term|Work) RETURN count(n) AS nodes", params: {} }),
    " nodes, ",
    num(loaded.relationships.toLocaleString("en-US"), { cypher: "MATCH ()-[r]->() RETURN count(r) AS relationships", params: {} }),
    ` relationships loaded in ${loaded.ms} ms (${loaded.source === "opfs-cache" ? "from the OPFS cache of an earlier visit" : "downloaded"}, store in ${loaded.storage}).`,
  );
}

function persist(key: string, base: string, builtAt: string) {
  const w = new Worker(new URL("./persist.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (ev: MessageEvent<{ ok: boolean; ms?: number; error?: string }>) => {
    if (!ev.data.ok) console.info("OPFS cache not written:", ev.data.error);
    w.terminate();
  };
  w.postMessage({ key, base, builtAt });
}

function onYear() {
  const v = Number($<HTMLInputElement>("year").value);
  year = years.reduce((best, y) => (y <= v ? y : best), years[0]);
  render();
}

async function search(ev: Event) {
  ev.preventDefault();
  const q = $<HTMLInputElement>("q").value.trim();
  const out = $("search-results");
  if (!q) return;
  const spec: QuerySpec = { name: "term-search", params: { q } };
  const r = await runQuery(spec);
  const row = document.createElement("div");
  row.className = "row";
  row.append(`${r.rows.length} match${r.rows.length === 1 ? "" : "es"}`, num("Cypher", spec));
  const ol = document.createElement("ol");
  for (const t of r.rows) {
    const li = document.createElement("li");
    li.textContent = `${cell(t.name)} (${cell(t.kind)}, ${cell(t.df)} works)`;
    ol.append(li);
  }
  out.replaceChildren(row, ...(r.error ? [Object.assign(document.createElement("p"), { className: "error", textContent: r.error })] : []), ol);
}

async function main() {
  cases = await fetchJson<Case[]>("cases.json");
  const select = $<HTMLSelectElement>("case");
  for (const c of cases) select.add(new Option(c.title, c.id));
  select.addEventListener("change", () => {
    const c = cases.find((x) => x.id === select.value);
    if (c) loadCase(c).catch(fail);
  });
  $("year").addEventListener("input", onYear);
  $("search").addEventListener("submit", (ev) => void search(ev).catch(fail));
  const fromHash = cases.find((c) => `#${c.id}` === location.hash);
  const first = fromHash ?? cases[0];
  if (!first) throw new Error("No case is published (cases.json is empty).");
  select.value = first.id;
  await loadCase(first);
}

function fail(e: unknown) {
  setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
  console.error(e);
}

main().catch(fail);
