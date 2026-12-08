// Retrieve the literatures of a case from OpenAlex (cached) and turn them into a term corpus
// (method v2, docs/specs/2026-12-08-swanson-protocol.md).
// Literature tags: "a" (A literature, pre-cutoff), "c" (C literature, used by closed discovery
// only), "b" (complete literature of an expanded B term, pre-cutoff), "reveal" (works matching
// both A and C after the cutoff, for the time machine). The "open corpus" is every work with a
// tag other than "c": open discovery never sees the C literature, so the answer cannot leak in.
import type { CaseDef } from "./cases.ts";
import { RANKING, RETRIEVAL } from "./cases.ts";
import type { OAWork, OpenAlexClient } from "./openalex.ts";
import { hasAbstract, shortId } from "./openalex.ts";
import type { Seed } from "./terms.ts";
import { isStopDescriptor, meshNameToQuery, meshTermId, normalizeMeshName, titlePhrases, titleTermId } from "./terms.ts";
import { idf } from "./stats.ts";
import { reconstructAbstract } from "./sentences.ts";
import type { TreeMap } from "./meshtree.ts";
import { ensureTrees, isMechanism, loadTree } from "./meshtree.ts";

export type Lit = "a" | "c" | "b" | "reveal";

export type CorpusWork = {
  id: string;
  title: string;
  year: number;
  doi: string | null;
  terms: string[];
  lits: Lit[];
  hasMesh: boolean;
  hasAbstract: boolean;
  /** Abstract text rebuilt from OpenAlex's inverted index (for evidence sentences), or null. */
  abstract: string | null;
};

export type Background = { n: number; df: Map<string, number>; years: string };

export type Expanded = { id: string; name: string; query: string; count: number; fetched: number; skipped?: string };

export type Corpus = {
  caseId: string;
  works: CorpusWork[];
  names: Map<string, string>;
  kinds: Map<string, "mesh" | "title">;
  background: Background;
  expanded: Expanded[];
  filters: Record<string, string>;
  bStepCostUsd: number;
};

/** Shared state across cases for the $0.40 cap on full B literatures. */
export type Budget = { bStepUsd: number; capUsd: number };

export function isOpen(w: { lits: Lit[] }): boolean {
  return w.lits.some((l) => l !== "c");
}

type PoolItem = { raw: OAWork; lits: Set<Lit> };

function addWorks(into: Map<string, PoolItem>, works: OAWork[], lit: Lit, maxYear: number) {
  for (const w of works) {
    if (!w.publication_year || w.publication_year > maxYear) continue;
    const id = shortId(w.id);
    const cur = into.get(id);
    if (cur) cur.lits.add(lit);
    else into.set(id, { raw: w, lits: new Set([lit]) });
  }
}

/**
 * Term extractor for one case state: MeSH descriptors (stop list applied), seeds (MeSH or title
 * pattern), title phrases merged into a MeSH descriptor when the normalized names match, and
 * unmerged title phrases kept only when >= titleMinDf works of the case corpus mention them.
 */
export class TermExtractor {
  seeds: Seed[];
  meshByNorm = new Map<string, string>();
  keptTitle = new Set<string>();
  names = new Map<string, string>();
  kinds = new Map<string, "mesh" | "title">();

  constructor(seeds: Seed[]) {
    this.seeds = seeds;
  }

  /** Rebuild the MeSH name index and the kept title phrases from a set of works. */
  fit(works: OAWork[]) {
    this.meshByNorm.clear();
    for (const w of works) for (const m of w.mesh ?? []) {
      if (isStopDescriptor(m.descriptor_name)) continue;
      const norm = normalizeMeshName(m.descriptor_name);
      if (!this.meshByNorm.has(norm)) this.meshByNorm.set(norm, meshTermId(m.descriptor_ui));
    }
    for (const s of this.seeds) this.meshByNorm.set(normalizeMeshName(s.name), s.id);
    const df = new Map<string, number>();
    for (const w of works) for (const p of titlePhrases(w.title)) {
      if (!this.meshByNorm.has(p) && !this.isSeedPhrase(p)) df.set(p, (df.get(p) ?? 0) + 1);
    }
    this.keptTitle = new Set([...df].filter(([, n]) => n >= RETRIEVAL.titleMinDf).map(([p]) => p));
  }

  /** A phrase matching a seed's title pattern is the seed itself (the work already mentions it). */
  isSeedPhrase(p: string): boolean {
    return this.seeds.some((s) => s.titlePattern.test(p));
  }

  terms(w: Pick<OAWork, "title" | "mesh">): string[] {
    const ids = new Set<string>();
    for (const m of w.mesh ?? []) {
      if (isStopDescriptor(m.descriptor_name)) continue;
      const seed = this.seeds.find((s) => s.alsoUis.includes(m.descriptor_ui));
      const id = seed ? seed.id : meshTermId(m.descriptor_ui);
      ids.add(id);
      if (!seed && !this.names.has(id)) { this.names.set(id, m.descriptor_name); this.kinds.set(id, "mesh"); }
    }
    for (const p of titlePhrases(w.title)) {
      const merged = this.meshByNorm.get(p);
      if (merged) ids.add(merged);
      else if (this.keptTitle.has(p) && !this.isSeedPhrase(p)) {
        const id = titleTermId(p);
        ids.add(id);
        if (!this.names.has(id)) { this.names.set(id, p); this.kinds.set(id, "title"); }
      }
    }
    for (const s of this.seeds) {
      if (w.title && s.titlePattern.test(w.title)) ids.add(s.id);
      if (ids.has(s.id)) { this.names.set(s.id, s.name); this.kinds.set(s.id, "mesh"); }
    }
    return [...ids].sort();
  }
}

/** Shared background sample of PubMed-indexed works (with titles), for IDF and the hub cap. */
export async function fetchBackground(client: OpenAlexClient, cutoff: number): Promise<OAWork[]> {
  const bg = RETRIEVAL.background;
  return client.fetchAll(`${RETRIEVAL.baseFilter},publication_year:${bg.fromYear}-${cutoff}`, {
    select: "id,title,publication_year,mesh", sample: bg.sample, seed: bg.seed,
  });
}

export function backgroundAsOf(bgWorks: OAWork[], ex: TermExtractor, year: number): Background {
  const df = new Map<string, number>();
  let n = 0;
  for (const w of bgWorks) {
    if (w.publication_year > year || !(w.mesh ?? []).length) continue;
    n++;
    for (const t of ex.terms(w)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  return { n, df, years: `${RETRIEVAL.background.fromYear}-${year}, works with MeSH` };
}

/**
 * Retrieval method. v2: expansion list from all non-hub B terms, B literatures over 4000 works
 * skipped. v3 (protocol amendment, method change on the development case): the expansion list
 * obeys the v2c semantic restriction (MeSH-backed, mechanism-like tree), and every B literature
 * is fetched completely.
 */
export type RetrievalMethod = "v2" | "v3";
export type CorpusOpts = {
  method?: RetrievalMethod; treePath?: string; dryRun?: boolean;
  /** Per-case cap (USD): stop before the B literatures if spent + estimate exceeds it. */
  caseCapUsd?: number;
  /** Live key balance check before each fetch batch; throws when the batch cannot fit. */
  guard?: (stage: string, estimateUsd: number) => Promise<void>;
};
export type ExpansionPlan = { method: RetrievalMethod; b: { id: string; name: string; count: number | null; pages: number | null; skipped?: string }[]; morePages: number | null; estimateUsd: number | null; uncachedCounts: number };

export async function buildCorpus(c: CaseDef, client: OpenAlexClient, budget: Budget, log: (s: string) => void, opts: CorpusOpts = {}): Promise<Corpus & { plan: ExpansionPlan }> {
  const method = opts.method ?? "v2";
  const caseStart = client.stats.costUsd;
  const bgWorks = await fetchBackground(client, c.cutoff_year);
  const base = RETRIEVAL.baseFilter;
  const filters: Record<string, string> = {
    a: `${base},title_and_abstract.search:${c.a.search},publication_year:<${c.cutoff_year + 1}`,
    c: `${base},title_and_abstract.search:${c.c.search},publication_year:<${c.cutoff_year + 1}`,
    reveal: `${base},title_and_abstract.search:(${c.a.search}) AND (${c.c.search}),publication_year:${c.cutoff_year + 1}-${c.reveal_year}`,
  };
  const pool = new Map<string, PoolItem>();
  addWorks(pool, await client.fetchAll(filters.a), "a", c.cutoff_year);
  log(`  A literature: ${pool.size} works`);
  const cWorks = await client.fetchAll(filters.c, c.c.sample ? { sample: c.c.sample, seed: RETRIEVAL.seed } : {});
  addWorks(pool, cWorks, "c", c.cutoff_year);
  log(`  C literature: ${cWorks.length} works fetched${c.c.sample ? ` (seeded sample of ${c.c.sample})` : ""}`);
  addWorks(pool, await client.fetchAll(filters.reveal), "reveal", c.reveal_year);

  // Choose the B terms to expand from the A literature, as of the cutoff (v2 term set fitted
  // on the A, C and reveal works fetched so far).
  const ex = new TermExtractor([c.a, c.c]);
  ex.fit([...pool.values()].map((p) => p.raw));
  const bg0 = backgroundAsOf(bgWorks, ex, c.cutoff_year);
  const termsA = [...pool.values()].filter((w) => w.lits.has("a")).map((w) => ex.terms(w.raw));
  const dfA = termsA.filter((t) => t.includes(c.a.id)).length;
  const nAB = new Map<string, number>();
  for (const t of termsA) if (t.includes(c.a.id)) for (const b of t) if (b !== c.a.id) nAB.set(b, (nAB.get(b) ?? 0) + 1);
  const hubMax = RANKING.hubShare * bg0.n;
  let trees: TreeMap = {};
  if (method === "v3") {
    if (!opts.treePath) throw new Error("v3 needs the MeSH tree map path");
    const uis = new Set<string>();
    for (const t of termsA) for (const b of t) if (b.startsWith("mesh:")) uis.add(b.slice(5));
    await ensureTrees([...uis], opts.treePath, log);
    trees = loadTree(opts.treePath);
  }
  const semanticOk = (b: string) => method === "v2" || (b.startsWith("mesh:") && isMechanism(trees[b.slice(5)]));
  const candidates = [...nAB.entries()]
    .filter(([b, n]) => n >= RANKING.expandMinAB && (bg0.df.get(b) ?? 0) <= hubMax && b !== c.c.id && semanticOk(b))
    .map(([b, n]) => ({ b, score: (n / dfA) * idf(bg0.n, bg0.df.get(b) ?? 0) }))
    .sort((x, y) => y.score - x.score || x.b.localeCompare(y.b))
    .slice(0, RETRIEVAL.expandTopB);

  // Full B literatures: first page gives the size; then the estimate; then the rest.
  const costBefore = client.stats.costUsd;
  const plans: (Expanded & { filter: string; pages: number })[] = [];
  let uncachedCounts = 0;
  for (const { b } of candidates) {
    const name = ex.names.get(b)!;
    const query = b.startsWith("title:") ? `"${name}"` : meshNameToQuery(name);
    const filter = `${base},title_and_abstract.search:${query},publication_year:<${c.cutoff_year + 1}`;
    const params = { filter, select: RETRIEVAL.bSelect, "per-page": "200", cursor: "*" };
    if (opts.dryRun && !client.isCached(params)) {
      uncachedCounts++;
      plans.push({ id: b, name, query, count: -1, fetched: 0, filter, pages: -1 });
      continue;
    }
    const first = await client.page(params);
    const count = first.meta.count as number;
    plans.push({ id: b, name, query, count, fetched: 0, filter, pages: Math.ceil(count / 200),
      skipped: method === "v2" && count > RETRIEVAL.bMaxWorks ? `more than ${RETRIEVAL.bMaxWorks} works` : undefined });
  }
  const known = plans.filter((p) => p.pages >= 0);
  const remaining = known.filter((p) => !p.skipped).reduce((s, p) => s + Math.max(0, p.pages - 1), 0);
  const estimate = remaining * 0.001;
  const firstPagesCost = client.stats.costUsd - costBefore;
  const plan: ExpansionPlan = {
    method,
    b: plans.map((p) => ({ id: p.id, name: p.name, count: p.count >= 0 ? p.count : null, pages: p.pages >= 0 ? p.pages : null, skipped: p.skipped })),
    morePages: uncachedCounts ? null : remaining, estimateUsd: uncachedCounts ? null : estimate, uncachedCounts,
  };
  if (opts.dryRun) {
    log(`  [plan ${method}] ${plans.length} B terms; ${uncachedCounts} counts not cached; known: ${remaining} more pages, $${estimate.toFixed(3)}`);
    return { caseId: c.id, works: [], names: ex.names, kinds: ex.kinds, background: bg0, expanded: [], filters, bStepCostUsd: 0, plan };
  }
  log(`  full B literatures: ${plans.filter((p) => !p.skipped).length} of ${plans.length} B terms under ${RETRIEVAL.bMaxWorks} works; ${remaining} more pages, est. <= $${estimate.toFixed(3)} if uncached (first pages: $${firstPagesCost.toFixed(3)}; step so far $${budget.bStepUsd.toFixed(3)} of $${budget.capUsd})`);
  const caseSpent = client.stats.costUsd - caseStart;
  if (opts.caseCapUsd !== undefined && caseSpent + estimate > opts.caseCapUsd) {
    throw new Error(`case cap: spent $${caseSpent.toFixed(4)} + B estimate $${estimate.toFixed(3)} > $${opts.caseCapUsd}; stopping before the B literatures`);
  }
  await opts.guard?.("B literatures", estimate);
  if (budget.bStepUsd + firstPagesCost + estimate > budget.capUsd) {
    throw new Error(`B literature step would exceed the $${budget.capUsd} cap (protocol ${method}); stopping`);
  }
  for (const p of plans) {
    if (p.skipped) continue;
    const ws = await client.fetchAll(p.filter, { select: RETRIEVAL.bSelect });
    p.fetched = ws.length;
    addWorks(pool, ws, "b", c.cutoff_year);
  }
  const bStepCostUsd = client.stats.costUsd - costBefore;
  budget.bStepUsd += bStepCostUsd;

  // Final term set fitted on the whole case corpus.
  ex.fit([...pool.values()].map((p) => p.raw));
  const background = backgroundAsOf(bgWorks, ex, c.cutoff_year);
  const works: CorpusWork[] = [];
  for (const [id, { raw, lits }] of pool) {
    works.push({
      id,
      title: raw.title ?? "",
      year: raw.publication_year,
      doi: raw.doi,
      terms: ex.terms(raw),
      lits: [...lits].sort() as Lit[],
      hasMesh: (raw.mesh ?? []).length > 0,
      hasAbstract: hasAbstract(raw),
      abstract: reconstructAbstract(raw.abstract_inverted_index),
    });
  }
  works.sort((x, y) => x.id.localeCompare(y.id));
  const expanded = plans.map(({ filter: _f, pages: _p, ...rest }) => rest);
  return { caseId: c.id, works, names: ex.names, kinds: ex.kinds, background, expanded, filters, bStepCostUsd, plan };
}

/** Share of works with MeSH and with an abstract, per literature. */
export function coverage(corpus: Corpus) {
  const out: Record<string, { works: number; with_mesh: number; with_abstract: number }> = {};
  for (const w of corpus.works) {
    for (const l of w.lits) {
      const o = (out[l] ??= { works: 0, with_mesh: 0, with_abstract: 0 });
      o.works++;
      if (w.hasMesh) o.with_mesh++;
      if (w.hasAbstract) o.with_abstract++;
    }
  }
  return out;
}
