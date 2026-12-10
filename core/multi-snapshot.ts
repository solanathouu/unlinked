// Live closed discovery across 2 to 4 literatures, for the question-answering agents.
// The planner turns a question into literatures; the researcher fetches each one from OpenAlex
// (multiPlan); this module builds ONE store holding all of them, with the pipeline's own rules,
// and ranks Swanson bridges B for every pair of literatures. With two literatures it is the same
// computation as buildLiveSnapshot (core/live-snapshot.ts, method v2c), which stays unchanged for
// the evaluated cases; the test checks the two agree.
// Browser-safe: no node: imports.
import type { OAWork } from "../pipeline/oa.ts";
import { shortId } from "../pipeline/oa.ts";
import type { Corpus, PoolItem, TermSource } from "../pipeline/extract.ts";
import { TermExtractor, addWorks, backgroundAsOf, corpusWorks } from "../pipeline/extract.ts";
import type { EdgeRec, GraphData, TreeMap } from "../pipeline/graph-data.ts";
import { buildGraphData } from "../pipeline/graph-data.ts";
import type { ClosedRow } from "../pipeline/rank.ts";
import { CLOSED_LIMIT, FROZEN, closedDiscovery, round12 } from "../pipeline/rank.ts";
import { countUpTo } from "../pipeline/stats.ts";
import { closedEdges, edgeKey, snapshotRows } from "../pipeline/snapshot-rows.ts";
import type { Seed } from "../pipeline/terms.ts";
import { RANKING } from "../pipeline/cases.ts";
import { LIVE, rankTopicTerms, toUrl, topicPattern, topicQuery, type LiveSide, type Resolution } from "./live-snapshot.ts";

export const MULTI = { minLits: 2, maxLits: 4 };

/** Lower-case word stems of a topic or term name (plural "s" and possessive "'s" dropped, words of 3+ letters). */
function topicWords(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/'s\b/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 3).map((w) => w.replace(/s$/, "")));
}

export type MultiRequest = {
  /** Literature index, or "background". */
  role: number | "background";
  kind: "count" | "page";
  page?: number;
  params: Record<string, string>;
  url: string;
};

export type MultiPlan = {
  termSource: TermSource;
  year: number;
  cap: number;
  filters: { lits: string[]; background: string };
  sort: string;
  requests: MultiRequest[];
  maxCostUsd: number;
};

/** Same filters, sample and pages as livePlan, for N literatures. */
export function multiPlan(opts: { topics: string[]; year: number; currentYear: number; cap?: number; termSource?: TermSource; withAbstracts?: boolean }): MultiPlan {
  const termSource = opts.termSource ?? "keywords";
  if (opts.topics.length < MULTI.minLits || opts.topics.length > MULTI.maxLits) throw new Error(`between ${MULTI.minLits} and ${MULTI.maxLits} literatures, got ${opts.topics.length}`);
  const cap = Math.min(opts.cap ?? LIVE.cap, 10000);
  if (termSource === "keywords" && opts.year !== opts.currentYear) {
    throw new Error(`keywords are refused for a past cutoff (${opts.year}): OpenAlex assigns them today with a classifier. Use termSource "mesh", or the current year (${opts.currentYear}).`);
  }
  const base = termSource === "mesh" ? "indexed_in:pubmed," : "";
  const lits = opts.topics.map((t) => `${base}title_and_abstract.search:${topicQuery(t)},publication_year:<${opts.year + 1}`);
  const bgYears = termSource === "mesh" ? `${LIVE.backgroundFromYear}-${opts.year}` : `${opts.year - 9}-${opts.year}`;
  const background = `${base}publication_year:${bgYears}`;
  const controlled = termSource === "mesh" ? "mesh" : "keywords";
  const select = `id,title,publication_year,doi,${controlled}${opts.withAbstracts ? ",abstract_inverted_index" : ""}`;
  const requests: MultiRequest[] = [];
  const add = (role: MultiRequest["role"], kind: MultiRequest["kind"], params: Record<string, string>, page?: number) =>
    requests.push({ role, kind, page, params, url: toUrl(params) });
  lits.forEach((filter, i) => {
    add(i, "count", { filter, "per-page": "1", select: "id" });
    for (let p = 1; p <= Math.ceil(cap / LIVE.perPage); p++) {
      add(i, "page", { filter, select, sample: String(cap), seed: String(LIVE.seed), "per-page": String(LIVE.perPage), page: String(p) }, p);
    }
  });
  for (let p = 1; p <= Math.ceil(LIVE.backgroundSample / LIVE.perPage); p++) {
    add("background", "page", { filter: background, select: `id,title,publication_year,${controlled}`, sample: String(LIVE.backgroundSample), seed: String(LIVE.seed), "per-page": String(LIVE.perPage), page: String(p) }, p);
  }
  const search = requests.filter((r) => r.role !== "background").length;
  return {
    termSource, year: opts.year, cap, filters: { lits, background }, sort: `random sample (sample=${cap}, seed=${LIVE.seed})`, requests,
    maxCostUsd: search * 0.001 + (requests.length - search) * 0.0001,
  };
}

export type PairResult = { from: number; to: number; closed: ClosedRow[] };

/** One literature a concordance meets: its index in the literature list, and the counts up to the cutoff. */
export type ConcordanceSpoke = { lit: number; n: number; first_year: number; df: number };
export type ConcordanceRow = { b: string; name: string; k: number; score: number; spokes: ConcordanceSpoke[] };

/**
 * Concordances (docs/specs/2026-12-10-multi-literature-protocol.md): concepts B co-mentioned with at
 * least `minLits` of the literatures `ids`, each in >= 2 works up to `year`, with the rules of v2d (not a
 * hub, mechanism-like, not generic, not one of `ids`). Score idf(B) * min P(B|L) over the literatures met;
 * ordered by literatures met, score, id. Same computation as queries/concordance.cypher.
 */
export function concordances(g: GraphData, ids: string[], year: number, minLits = 3): ConcordanceRow[] {
  const acc = new Map<string, ConcordanceSpoke[]>();
  ids.forEach((id, lit) => {
    const t = g.terms.get(id);
    if (!t) return;
    const df = countUpTo(t.years, year);
    for (const [b, e] of g.adj.get(id) ?? new Map<string, EdgeRec>()) {
      const tb = g.terms.get(b)!;
      if (ids.includes(b) || e.first_year > year || tb.hub || (FROZEN.semantic && !tb.mech) || tb.generic) continue;
      const n = countUpTo(e.years, year);
      if (n < 2) continue;
      if (!acc.has(b)) acc.set(b, []);
      acc.get(b)!.push({ lit, n, first_year: e.first_year, df });
    }
  });
  const rows: ConcordanceRow[] = [];
  for (const [b, spokes] of acc) {
    if (spokes.length < minLits) continue;
    const p = Math.min(...spokes.map((s) => s.n / s.df));
    rows.push({ b, name: g.terms.get(b)!.name, k: spokes.length, score: round12(p * g.terms.get(b)!.idf), spokes });
  }
  rows.sort((x, y) => y.k - x.k || y.score - x.score || (x.b < y.b ? -1 : 1));
  return rows;
}

export type MultiSnapshot = {
  nodes: Record<string, unknown>[];
  rels: Record<string, unknown>[];
  manifest: Record<string, unknown>;
  /** The controlled term that stands for each literature in the graph. */
  concepts: (Resolution | { id: string; name: string; rule: string })[];
  /** Closed discovery for every pair i < j (top CLOSED_LIMIT). */
  pairs: PairResult[];
  /** With 3 or 4 literatures: the top CLOSED_LIMIT concordances (concepts meeting at least 3 of them); else empty. */
  concordances: ConcordanceRow[];
};

export function buildMultiSnapshot(input: {
  year: number;
  termSource: TermSource;
  sides: LiveSide[];
  background: OAWork[];
  categories: Record<string, string>;
  plan?: MultiPlan;
  genericFilter?: boolean;
}): MultiSnapshot {
  const { year, termSource, sides } = input;
  if (sides.length < MULTI.minLits) throw new Error("at least two literatures");
  // Each literature gets its most frequent controlled term that an earlier literature has not taken
  // (the planner lists the subject first). With two distinct literatures this is resolveTopic.
  const taken = new Map<string, number>();
  const concepts = sides.map((s, i) => {
    if (s.termId) { taken.set(s.termId, i); return { id: s.termId, name: s.seed?.name ?? s.termId, rule: "given" }; }
    // A term that carries the topic's own words comes first ("estrogen" -> Estrogens, not Breast Neoplasms,
    // the estrogen literature's most frequent major topic), if it weighs at least a quarter of the most
    // frequent term ("cancer" -> Neoplasms 109, not Early Detection of Cancer 11); otherwise the most frequent term.
    const words = topicWords(s.topic);
    const all = rankTopicTerms(s.works, termSource);
    const weight = (r: Resolution) => (termSource === "mesh" ? r.major : r.total);
    const floor = all.length ? weight(all[0]) / 4 : 0;
    const own = all.filter((r) => weight(r) >= floor && [...topicWords(r.name)].some((w) => words.has(w)));
    const ranked = [...own.map((r) => ({ ...r, rule: `${r.rule}; first among the terms that share a word with the topic` })), ...all.filter((r) => !own.includes(r))];
    if (!ranked.length) throw new Error(`no ${termSource === "mesh" ? "MeSH descriptor" : "keyword"} in literature ${i + 1} ("${s.topic}")`);
    const free = ranked.find((r) => !taken.has(r.id));
    if (!free) throw new Error(`every concept of literature ${i + 1} ("${s.topic}") is already taken by another literature`);
    const skipped = ranked.slice(0, ranked.indexOf(free));
    taken.set(free.id, i);
    return skipped.length ? { ...free, rule: `${free.rule}; skipped ${skipped.map((x) => `${x.name} (taken by literature ${taken.get(x.id)! + 1})`).join(", ")}` } : free;
  });
  const ids = concepts.map((c) => c.id);
  const seeds: Seed[] = sides.map((s, i) => s.seed ?? { id: concepts[i].id, name: concepts[i].name, alsoUis: [], titlePattern: topicPattern(s.topic) });

  // The pipeline's Lit tags only drive open discovery (unused here): first literature "a", the others "c".
  const pool = new Map<string, PoolItem>();
  sides.forEach((s, i) => addWorks(pool, s.works, i === 0 ? "a" : "c", year));
  const ex = new TermExtractor(seeds, termSource);
  ex.fit([...pool.values()].map((p) => p.raw));
  const bgFrom = termSource === "mesh" ? LIVE.backgroundFromYear : year - 9;
  const background = backgroundAsOf(input.background, ex, year, bgFrom);
  const works = corpusWorks(pool, ex);
  const corpus: Corpus = { caseId: "live", works, names: ex.names, kinds: ex.kinds, background, expanded: [], filters: {}, bStepCostUsd: 0 };
  const trees: TreeMap = {};
  for (const w of works) for (const t of w.terms) {
    if (!t.startsWith("mesh:")) continue;
    const cats = input.categories[t.slice(5)];
    if (cats) trees[t.slice(5)] = cats.split(",");
  }
  const g = buildGraphData(corpus, ids, trees);

  const pairs: PairResult[] = [];
  const edges = new Map<string, EdgeRec>();
  const evidenceEdges = new Set<string>();
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = ids[i], C = ids[j];
    const closed = closedDiscovery(g, A, C, year, { generic: input.genericFilter ?? false }).slice(0, CLOSED_LIMIT);
    pairs.push({ from: i, to: j, closed });
    for (const [k, e] of closedEdges(g, A, C)) edges.set(k, e);
    if (g.adj.get(A)?.has(C)) evidenceEdges.add(edgeKey(A, C));
    for (const r of closed) { evidenceEdges.add(edgeKey(A, r.b)); evidenceEdges.add(edgeKey(r.b, C)); }
  }
  // Concordances: every spoke's edge and its evidence works are kept, so the replay finds them in the store.
  const conc = ids.length >= 3 ? concordances(g, ids, year).slice(0, CLOSED_LIMIT) : [];
  for (const r of conc) for (const s of r.spokes) {
    const k = edgeKey(ids[s.lit], r.b);
    const e = g.adj.get(ids[s.lit])?.get(r.b);
    if (e) edges.set(k, e);
    evidenceEdges.add(k);
  }
  const rows = snapshotRows({ g, works, edges, evidenceEdges, A: ids[0], C: ids[1], seeds });

  // Work ids of each literature (as kept up to the cutoff), for the page's colours.
  const keptIds = new Set(works.map((w) => w.id));
  const sampled = sides.map((s) => ({
    topic: s.topic, fetched: s.works.length, total: s.total,
    kept_up_to_year: s.works.filter((w) => keptIds.has(shortId(w.id))).length, sort: input.plan?.sort ?? "as given",
  }));
  const manifest = {
    id: "live-multi", live: true,
    title: concepts.map((c) => c.name).join(", "),
    subtitle: `Live closed discovery across ${sides.length} literatures as of ${year}`,
    a: { id: ids[0], name: concepts[0].name }, c: { id: ids[1], name: concepts[1].name },
    literatures: concepts.map((c, i) => ({ index: i, id: c.id, name: c.name, topic: sides[i].topic, resolution: c.rule })),
    cutoff_year: year, reveal_year: null, reveal_label: null,
    year_range: [Math.min(...works.map((w) => w.year), year), year],
    counts: { works: rows.works.length, terms: rows.terms.length, mentions: rows.mentions.length, co_occurs: rows.edges.length },
    built_at: new Date().toISOString(),
    command: "core/multi-snapshot.ts buildMultiSnapshot",
    query: input.plan?.filters ?? null,
    source: "OpenAlex",
    term_source: termSource,
    method: input.genericFilter ? "v2d (v2c + generic-bridge filter)" : "v2c",
    sampled,
    background: { fetched: input.background.length, with_terms: background.n, years: background.years },
    evidence: rows.stats,
    notes: [
      `Method v2c on every pair of literatures: closed score = idf(B) * min(P(B|A), P(B|C)), >= 2 works on each side, hub cap ${RANKING.hubShare * 100}% of the background${termSource === "mesh" ? ", B must be a mechanism-like MeSH term" : ""}.`,
      `Literatures: ${input.plan?.sort ?? "as given"} of at most ${input.plan?.cap ?? "all"} works each; background ${input.background.length} works, so IDF is noisier than the precomputed cases.`,
    ],
  };
  return { nodes: rows.nodes, rels: rows.rels, manifest, concepts, pairs, concordances: conc };
}
