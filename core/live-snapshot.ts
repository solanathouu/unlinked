// Live closed discovery: a judge types topic A and topic C; the browser fetches both
// literatures (and a background sample) from OpenAlex as of a year, and this module turns them
// into snapshot rows (docs/specs/2026-12-08-data-contract.md) that load into Relate WASM, where
// the same named Cypher (closed-discovery, edge-evidence, term-search) runs.
// Browser-safe: no node: imports. Every rule (terms, stop list, mech restriction, thresholds,
// ranking, evidence sentences) is the pipeline's own code, imported, not copied (method v2c).
//
// Fetch plan (livePlan): no API key needed. Without a key OpenAlex allows basic paging
// (page=1.., per-page 200, up to 10,000 results) but not cursor paging, about $0.10/day per IP.
// Each literature = 1 count request + a seeded random sample of at most `cap` works
// (sample=cap&seed=42, pages of 200), so the live literature is a sample when the topic has more
// than `cap` works; the manifest records n fetched / total and the sort ("random sample, seed 42").
//
// Term source: "mesh" (MeSH descriptors, PubMed-indexed works) works for any cutoff year.
// "keywords" (OpenAlex keywords) covers non-biomedical topics, but keywords are assigned today by
// a classifier, so they are refused for a past cutoff (they would leak later knowledge into a past
// graph). With keywords, the mech restriction (MeSH only) is replaced by the generic-term filter
// already applied to every term: the hub cap (a term in more than 2% of the background sample
// is never a bridge) and the >= 2 works support on each side.
import type { OAWork } from "../pipeline/oa.ts";
import type { Corpus, PoolItem, TermSource } from "../pipeline/extract.ts";
import { TermExtractor, addWorks, backgroundAsOf, corpusWorks } from "../pipeline/extract.ts";
import type { TreeMap } from "../pipeline/graph-data.ts";
import { buildGraphData } from "../pipeline/graph-data.ts";
import type { ClosedRow } from "../pipeline/rank.ts";
import { CLOSED_LIMIT, FROZEN, closedDiscovery } from "../pipeline/rank.ts";
import { closedEdges, edgeKey, snapshotRows } from "../pipeline/snapshot-rows.ts";
import type { Seed } from "../pipeline/terms.ts";
import { isStopDescriptor, meshTermId } from "../pipeline/terms.ts";
import { RANKING } from "../pipeline/cases.ts";
import { keywordTermId } from "../pipeline/extract.ts";

export type { TermSource } from "../pipeline/extract.ts";

export const LIVE = {
  /** Default number of works sampled per literature. */
  cap: 1000,
  perPage: 200,
  seed: 42,
  /** Background sample (IDF and hub cap): smaller than the pipeline's 10,000, so IDF is noisier. */
  backgroundSample: 2000,
  /** MeSH background years: from this year to the cutoff. Keywords: the 10 years up to the cutoff. */
  backgroundFromYear: 1960,
  api: "https://api.openalex.org/works",
};

export type LiveRequest = {
  role: "a" | "c" | "background";
  kind: "count" | "page";
  page?: number;
  /** Query parameters (no api_key); the caller adds `api_key` when the user has one. */
  params: Record<string, string>;
  /** Same request as a URL without key. */
  url: string;
};

export type LivePlan = {
  termSource: TermSource;
  year: number;
  cap: number;
  filters: { a: string; c: string; background: string };
  select: string;
  sort: string;
  requests: LiveRequest[];
  /** Upper bound in USD with a key (search $0.001, list $0.0001 per call). */
  maxCostUsd: number;
};

/** OpenAlex search text for a topic: commas removed; several words become a phrase. */
export function topicQuery(topic: string): string {
  const t = topic.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  if (/["()]|\b(OR|AND|NOT)\b/.test(t) || !t.includes(" ")) return t;
  return `"${t}"`;
}

export function toUrl(params: Record<string, string>, apiKey?: string): string {
  const u = new URL(LIVE.api);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (apiKey) u.searchParams.set("api_key", apiKey);
  return u.toString();
}

/**
 * The requests to make, in order. Throws for keywords with a past cutoff. The caller stops a
 * literature's paging early when a page returns fewer than `perPage` results.
 */
export function livePlan(opts: {
  topicA: string; topicC: string; year: number; currentYear: number;
  cap?: number; termSource?: TermSource; withAbstracts?: boolean;
}): LivePlan {
  const termSource = opts.termSource ?? "mesh";
  const cap = Math.min(opts.cap ?? LIVE.cap, 10000);
  if (termSource === "keywords" && opts.year !== opts.currentYear) {
    throw new Error(`keywords are refused for a past cutoff (${opts.year}): OpenAlex assigns them today with a classifier, so they would leak later knowledge into the ${opts.year} graph. Use termSource "mesh" (biomedical topics), or the current year (${opts.currentYear}).`);
  }
  const base = termSource === "mesh" ? "indexed_in:pubmed," : "";
  const lit = (topic: string) => `${base}title_and_abstract.search:${topicQuery(topic)},publication_year:<${opts.year + 1}`;
  const bgYears = termSource === "mesh" ? `${LIVE.backgroundFromYear}-${opts.year}` : `${opts.year - 9}-${opts.year}`;
  const filters = { a: lit(opts.topicA), c: lit(opts.topicC), background: `${base}publication_year:${bgYears}` };
  const controlled = termSource === "mesh" ? "mesh" : "keywords";
  const select = `id,title,publication_year,doi,${controlled}${opts.withAbstracts ? ",abstract_inverted_index" : ""}`;
  const requests: LiveRequest[] = [];
  const add = (role: LiveRequest["role"], kind: LiveRequest["kind"], params: Record<string, string>, page?: number) =>
    requests.push({ role, kind, page, params, url: toUrl(params) });
  for (const role of ["a", "c"] as const) {
    add(role, "count", { filter: filters[role], "per-page": "1", select: "id" });
    for (let p = 1; p <= Math.ceil(cap / LIVE.perPage); p++) {
      add(role, "page", { filter: filters[role], select, sample: String(cap), seed: String(LIVE.seed), "per-page": String(LIVE.perPage), page: String(p) }, p);
    }
  }
  for (let p = 1; p <= Math.ceil(LIVE.backgroundSample / LIVE.perPage); p++) {
    add("background", "page", { filter: filters.background, select: `id,title,publication_year,${controlled}`, sample: String(LIVE.backgroundSample), seed: String(LIVE.seed), "per-page": String(LIVE.perPage), page: String(p) }, p);
  }
  const search = requests.filter((r) => r.role !== "background").length;
  const list = requests.length - search;
  return { termSource, year: opts.year, cap, filters, select, sort: `random sample (sample=${cap}, seed=${LIVE.seed})`, requests, maxCostUsd: search * 0.001 + list * 0.0001 };
}

export type Resolution = { id: string; name: string; rule: string; major: number; total: number };

/**
 * Topic -> controlled term, from the topic's own literature (no extra call). MeSH: the
 * descriptor (stop list excluded) most often marked as a major topic among the fetched works;
 * ties broken by total occurrences, then by UI. Keywords: the most frequent keyword, ties by id.
 * Returns null when no work carries a controlled term.
 */
export function resolveTopic(works: OAWork[], termSource: TermSource): Resolution | null {
  return rankTopicTerms(works, termSource)[0] ?? null;
}

/** Every controlled term of a topic's literature, in resolveTopic's order (first = resolveTopic). */
export function rankTopicTerms(works: OAWork[], termSource: TermSource): Resolution[] {
  const tally = new Map<string, { name: string; major: number; total: number }>();
  for (const w of works) {
    const seen = new Set<string>();
    if (termSource === "mesh") {
      for (const m of w.mesh ?? []) {
        if (isStopDescriptor(m.descriptor_name)) continue;
        const id = meshTermId(m.descriptor_ui);
        const t = tally.get(id) ?? { name: m.descriptor_name, major: 0, total: 0 };
        if (!seen.has(id)) { t.total++; seen.add(id); }
        if (m.is_major_topic && !seen.has(id + "#major")) { t.major++; seen.add(id + "#major"); }
        tally.set(id, t);
      }
    } else {
      for (const k of w.keywords ?? []) {
        const id = keywordTermId(k.id);
        if (seen.has(id)) continue;
        seen.add(id);
        const t = tally.get(id) ?? { name: k.display_name, major: 0, total: 0 };
        t.total++;
        tally.set(id, t);
      }
    }
  }
  const rule = termSource === "mesh"
    ? "most frequent major-topic MeSH descriptor (stop list excluded) in the topic's fetched literature; ties: total occurrences, then UI"
    : "most frequent OpenAlex keyword in the topic's fetched literature; ties: id";
  return [...tally.entries()].sort(([ia, a], [ib, b]) => b.major - a.major || b.total - a.total || ia.localeCompare(ib))
    .map(([id, t]) => ({ id, name: t.name, rule, major: t.major, total: t.total }));
}

/** Title pattern for a typed topic: its words in order, separated by spaces or hyphens. */
export function topicPattern(topic: string): RegExp {
  const words = topic.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\b${words.join("[\\s-]+")}`, "i");
}

export type LiveSide = {
  topic: string;
  works: OAWork[];
  /** meta.count of the literature (all matching works, before sampling). */
  total: number;
  /** Override the resolved term (tests, or a term the user picked). */
  termId?: string;
  seed?: Seed;
};

export type LiveSnapshot = {
  nodes: Record<string, unknown>[];
  rels: Record<string, unknown>[];
  manifest: Record<string, unknown>;
  rankings: Record<string, unknown>;
  closed: ClosedRow[];
  a: Resolution | { id: string; name: string; rule: string };
  c: Resolution | { id: string; name: string; rule: string };
};

/**
 * Snapshot rows for live closed discovery. `extra` adds literatures beyond A and C (the
 * precomputed cases add their B literatures; the test uses it to reproduce them).
 */
export function buildLiveSnapshot(input: {
  year: number;
  termSource: TermSource;
  a: LiveSide;
  c: LiveSide;
  background: OAWork[];
  /** Descriptor UI -> categories (data/mesh-categories.json). */
  categories: Record<string, string>;
  extra?: { works: OAWork[]; lit: "b" | "reveal"; maxYear: number }[];
  plan?: LivePlan;
  /** v2d generic-bridge filter (protocol): generic terms (top 1% background df) are never bridges. Default off. */
  genericFilter?: boolean;
}): LiveSnapshot {
  const { year, termSource } = input;
  const side = (s: LiveSide, label: string) => {
    if (s.termId) return { id: s.termId, name: s.seed?.name ?? s.termId, rule: "given" };
    const r = resolveTopic(s.works, termSource);
    if (!r) throw new Error(`no ${termSource === "mesh" ? "MeSH descriptor" : "keyword"} in the ${label} literature for "${s.topic}"`);
    return r;
  };
  const ra = side(input.a, "A"), rc = side(input.c, "C");
  const seedA: Seed = input.a.seed ?? { id: ra.id, name: ra.name, alsoUis: [], titlePattern: topicPattern(input.a.topic) };
  const seedC: Seed = input.c.seed ?? { id: rc.id, name: rc.name, alsoUis: [], titlePattern: topicPattern(input.c.topic) };
  const A = seedA.id, C = seedC.id;

  const pool = new Map<string, PoolItem>();
  addWorks(pool, input.a.works, "a", year);
  addWorks(pool, input.c.works, "c", year);
  for (const e of input.extra ?? []) addWorks(pool, e.works, e.lit, e.maxYear);
  const ex = new TermExtractor([seedA, seedC], termSource);
  ex.fit([...pool.values()].map((p) => p.raw));
  const bgFrom = termSource === "mesh" ? LIVE.backgroundFromYear : year - 9;
  const background = backgroundAsOf(input.background, ex, year, bgFrom);
  const works = corpusWorks(pool, ex);
  const corpus: Corpus = { caseId: "live", works, names: ex.names, kinds: ex.kinds, background, expanded: [], filters: input.plan?.filters ?? {}, bStepCostUsd: 0 };
  const trees: TreeMap = {};
  for (const w of works) for (const t of w.terms) {
    if (!t.startsWith("mesh:")) continue;
    const cats = input.categories[t.slice(5)];
    if (cats) trees[t.slice(5)] = cats.split(",");
  }
  const g = buildGraphData(corpus, [A, C], trees);
  const closed = closedDiscovery(g, A, C, year, { generic: input.genericFilter ?? false }).slice(0, CLOSED_LIMIT);

  const edges = closedEdges(g, A, C);
  const evidenceEdges = new Set<string>();
  if (g.adj.get(A)?.has(C)) evidenceEdges.add(edgeKey(A, C));
  for (const r of closed) { evidenceEdges.add(edgeKey(A, r.b)); evidenceEdges.add(edgeKey(r.b, C)); }
  const rows = snapshotRows({ g, works, edges, evidenceEdges, A, C, seeds: [seedA, seedC] });

  const n = (role: "a" | "c") => works.filter((w) => w.lits.includes(role)).length;
  const sampled = {
    a: { fetched: input.a.works.length, total: input.a.total, kept_up_to_year: n("a"), sort: input.plan?.sort ?? "as given" },
    c: { fetched: input.c.works.length, total: input.c.total, kept_up_to_year: n("c"), sort: input.plan?.sort ?? "as given" },
    background: { fetched: input.background.length, with_terms: background.n, years: background.years },
  };
  const manifest = {
    id: "live", live: true,
    title: `${ra.name} and ${rc.name}`,
    subtitle: `Live closed discovery as of ${year}`,
    a: { id: A, name: seedA.name, topic: input.a.topic, resolution: ra.rule },
    c: { id: C, name: seedC.name, topic: input.c.topic, resolution: rc.rule },
    cutoff_year: year, reveal_year: null, reveal_label: null,
    year_range: [Math.min(...works.map((w) => w.year), year), year],
    counts: { works: rows.works.length, terms: rows.terms.length, mentions: rows.mentions.length, co_occurs: rows.edges.length },
    built_at: new Date().toISOString(),
    command: "core/live-snapshot.ts buildLiveSnapshot",
    query: input.plan?.filters ?? null,
    source: "OpenAlex",
    term_source: termSource,
    method: input.genericFilter ? "v2d (v2c + generic-bridge filter)" : "v2c",
    generic_filter: input.genericFilter ?? false,
    sampled,
    evidence: rows.stats,
    notes: [
      `Method v2c of the precomputed cases (docs/specs/2026-12-08-swanson-protocol.md), on the A and C literatures only (no B literatures): closed score = idf(B) * min(P(B|A), P(B|C)), >= 2 works on each side, hub cap ${RANKING.hubShare * 100}% of the background${termSource === "mesh" ? ", B must be a mechanism-like MeSH term (tree D, G, F01, F02 or C23)" : ""}.`,
      `Literatures: ${input.plan?.sort ?? "as given"} of at most ${input.plan?.cap ?? "all"} works each; background ${sampled.background.fetched} works (${background.years}), smaller than the precomputed cases' 10,000, so IDF is noisier.`,
      termSource === "keywords"
        ? "Term source: OpenAlex keywords (assigned today by a classifier; allowed only because the cutoff is the current year). No MeSH mech restriction: generic terms are removed by the hub cap and the support threshold."
        : "Term source: MeSH descriptors of PubMed-indexed works, plus title phrases.",
      "No calibrated probability in live mode (p, lo, hi null): the model scores precomputed cases only.",
    ],
  };
  const rankings = {
    model: { name: "weakest-link-idf", version: FROZEN.semantic ? "0.2-v2c" : "0.2-v2", trained_on: null, calibration: null },
    by_year: { [String(year)]: { closed: closed.map((r, i) => ({ b: r.b, name: r.name, score: r.score, rank: i + 1, n_ab: r.n_ab, n_bc: r.n_bc })), open: [] } },
  };
  return { nodes: rows.nodes, rels: rows.rels, manifest, rankings, closed, a: ra, c: rc };
}
