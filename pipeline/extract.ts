// Term corpus building shared by the pipeline (Node) and the live mode (browser).
// Browser-safe: no node: imports. corpus.ts adds the OpenAlex fetching on top of this.
// Literature tags: "a" (A literature), "c" (C literature, closed discovery only), "b" (literature
// of an expanded B term), "reveal" (works matching both A and C after the cutoff). The "open
// corpus" is every work with a tag other than "c".
import { RETRIEVAL } from "./cases.ts";
import type { OAWork } from "./oa.ts";
import { hasAbstract, shortId } from "./oa.ts";
import type { Seed } from "./terms.ts";
import { isStopDescriptor, meshTermId, normalizeMeshName, titlePhrases, titleTermId, tokenize } from "./terms.ts";
import { reconstructAbstract } from "./sentences.ts";

export type Lit = "a" | "c" | "b" | "reveal";
export type TermKind = "mesh" | "title" | "keyword";

/**
 * Where controlled terms come from. "mesh": MeSH descriptors (biomedicine; safe for past cutoffs).
 * "keywords": OpenAlex keywords, assigned today by a classifier, so allowed only when the cutoff
 * is the current year (no leakage of later knowledge into a past graph).
 */
export type TermSource = "mesh" | "keywords";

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
  kinds: Map<string, TermKind>;
  background: Background;
  expanded: Expanded[];
  filters: Record<string, string>;
  bStepCostUsd: number;
};

/** Shared state across cases for the cap on full B literatures. */
export type Budget = { bStepUsd: number; capUsd: number };

export function isOpen(w: { lits: Lit[] }): boolean {
  return w.lits.some((l) => l !== "c");
}

export type PoolItem = { raw: OAWork; lits: Set<Lit> };

export function addWorks(into: Map<string, PoolItem>, works: OAWork[], lit: Lit, maxYear: number) {
  for (const w of works) {
    if (!w.publication_year || w.publication_year > maxYear) continue;
    const id = shortId(w.id);
    const cur = into.get(id);
    if (cur) cur.lits.add(lit);
    else into.set(id, { raw: w, lits: new Set([lit]) });
  }
}

export function keywordTermId(keywordId: string): string {
  return `kw:${keywordId.replace("https://openalex.org/keywords/", "")}`;
}

/**
 * Term extractor for one corpus state: controlled terms (MeSH descriptors with the stop list, or
 * OpenAlex keywords), seeds (controlled term or title pattern), title phrases merged into a
 * controlled term when the normalized names match, and unmerged title phrases kept only when
 * >= RETRIEVAL.titleMinDf works of the corpus mention them.
 */
export class TermExtractor {
  seeds: Seed[];
  source: TermSource;
  meshByNorm = new Map<string, string>();
  keptTitle = new Set<string>();
  names = new Map<string, string>();
  kinds = new Map<string, TermKind>();

  constructor(seeds: Seed[], source: TermSource = "mesh") {
    this.seeds = seeds;
    this.source = source;
  }

  /** Controlled terms of a work: [id, display name] pairs. */
  private controlled(w: Pick<OAWork, "mesh" | "keywords">): [string, string, string][] {
    if (this.source === "keywords") return (w.keywords ?? []).map((k) => [keywordTermId(k.id), k.display_name, k.id]);
    return (w.mesh ?? []).filter((m) => !isStopDescriptor(m.descriptor_name)).map((m) => [meshTermId(m.descriptor_ui), m.descriptor_name, m.descriptor_ui]);
  }

  /** Rebuild the controlled-name index and the kept title phrases from a set of works. */
  fit(works: OAWork[]) {
    this.meshByNorm.clear();
    for (const w of works) for (const [id, name] of this.controlled(w)) {
      const norm = this.source === "mesh" ? normalizeMeshName(name) : tokenize(name).join(" ");
      if (!this.meshByNorm.has(norm)) this.meshByNorm.set(norm, id);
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

  terms(w: Pick<OAWork, "title" | "mesh" | "keywords">): string[] {
    const ids = new Set<string>();
    const kind: TermKind = this.source === "mesh" ? "mesh" : "keyword";
    for (const [cid, name, raw] of this.controlled(w)) {
      const seed = this.seeds.find((s) => s.alsoUis.includes(raw));
      const id = seed ? seed.id : cid;
      ids.add(id);
      if (!seed && !this.names.has(id)) { this.names.set(id, name); this.kinds.set(id, kind); }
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
      if (ids.has(s.id)) { this.names.set(s.id, s.name); this.kinds.set(s.id, kind); }
    }
    return [...ids].sort();
  }
}

/** Background document frequencies as of a year (works carrying at least one controlled term). */
export function backgroundAsOf(bgWorks: OAWork[], ex: TermExtractor, year: number, fromYear = RETRIEVAL.background.fromYear): Background {
  const df = new Map<string, number>();
  let n = 0;
  for (const w of bgWorks) {
    const controlled = ex.source === "mesh" ? (w.mesh ?? []).length : (w.keywords ?? []).length;
    if (w.publication_year > year || !controlled) continue;
    n++;
    for (const t of ex.terms(w)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  return { n, df, years: `${fromYear}-${year}, works with ${ex.source === "mesh" ? "MeSH" : "keywords"}` };
}

/** Corpus works (sorted by id) from a pool, with terms from the fitted extractor. */
export function corpusWorks(pool: Map<string, PoolItem>, ex: TermExtractor): CorpusWork[] {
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
  return works.sort((x, y) => x.id.localeCompare(y.id));
}

/** Share of works with MeSH and with an abstract, per literature. */
export function coverage(corpus: { works: CorpusWork[] }) {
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
