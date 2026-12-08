// Retrieve the literatures of a case from OpenAlex (cached) and turn them into a term corpus.
// Literature tags: "a" (A literature, pre-cutoff), "c" (C literature, used by closed discovery
// only), "b" (literature of an expanded B term, pre-cutoff), "reveal" (works matching both A and
// C after the cutoff, for the time machine). The "open corpus" is every work with a tag other
// than "c": open discovery never sees the C literature, so the known answer cannot leak in.
import type { CaseDef } from "./cases.ts";
import { RANKING, RETRIEVAL } from "./cases.ts";
import type { OAWork, OpenAlexClient } from "./openalex.ts";
import { hasAbstract, shortId } from "./openalex.ts";
import { meshNameToQuery, workTermIds } from "./terms.ts";
import { idf } from "./stats.ts";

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
};

export type Background = { n: number; df: Map<string, number>; years: string };

export type Corpus = {
  caseId: string;
  works: CorpusWork[];
  names: Map<string, string>;
  background: Background;
  expanded: { id: string; name: string; query: string; fetched: number }[];
  filters: Record<string, string>;
};

export function isOpen(w: { lits: Lit[] }): boolean {
  return w.lits.some((l) => l !== "c");
}

function addWorks(into: Map<string, { raw: OAWork; lits: Set<Lit> }>, works: OAWork[], lit: Lit, maxYear: number) {
  for (const w of works) {
    if (!w.publication_year || w.publication_year > maxYear) continue;
    const id = shortId(w.id);
    const cur = into.get(id);
    if (cur) cur.lits.add(lit);
    else into.set(id, { raw: w, lits: new Set([lit]) });
  }
}

/** Shared background sample of PubMed-indexed works, used for IDF and the hub cap. */
export async function fetchBackground(client: OpenAlexClient): Promise<OAWork[]> {
  const bg = RETRIEVAL.background;
  return client.fetchAll(`${RETRIEVAL.baseFilter},publication_year:${bg.years}`, {
    select: "id,publication_year,mesh", sample: bg.sample, seed: bg.seed,
  });
}

export function backgroundAsOf(bgWorks: OAWork[], c: CaseDef, year: number): Background {
  const df = new Map<string, number>();
  let n = 0;
  for (const w of bgWorks) {
    if (w.publication_year > year) continue;
    const terms = workTermIds({ title: null, mesh: w.mesh }, [c.a, c.c]);
    if (terms.length === 0) continue;
    n++;
    for (const t of terms) df.set(t, (df.get(t) ?? 0) + 1);
  }
  return { n, df, years: `${RETRIEVAL.background.years}, kept <= ${year}` };
}

export async function buildCorpus(c: CaseDef, client: OpenAlexClient, bgWorks: OAWork[], log: (s: string) => void): Promise<Corpus> {
  const base = RETRIEVAL.baseFilter;
  const filters: Record<string, string> = {
    a: `${base},title_and_abstract.search:${c.a.search},publication_year:<${c.cutoff_year + 1}`,
    c: `${base},title_and_abstract.search:${c.c.search},publication_year:<${c.cutoff_year + 1}`,
    reveal: `${base},title_and_abstract.search:(${c.a.search}) AND (${c.c.search}),publication_year:${c.cutoff_year + 1}-${c.reveal_year}`,
  };
  const pool = new Map<string, { raw: OAWork; lits: Set<Lit> }>();
  addWorks(pool, await client.fetchAll(filters.a), "a", c.cutoff_year);
  log(`  A literature: ${pool.size} works`);
  const cWorks = await client.fetchAll(filters.c, c.c.sample ? { sample: c.c.sample, seed: RETRIEVAL.seed } : {});
  addWorks(pool, cWorks, "c", c.cutoff_year);
  log(`  C literature: ${cWorks.length} works fetched${c.c.sample ? ` (seeded sample of ${c.c.sample})` : ""}`);
  addWorks(pool, await client.fetchAll(filters.reveal), "reveal", c.reveal_year);

  const background = backgroundAsOf(bgWorks, c, c.cutoff_year);
  const names = new Map<string, string>();

  // Choose the B terms to expand from the A literature alone, as of the cutoff.
  const seeds = [c.a, c.c];
  const aWorks = [...pool.values()].filter((w) => w.lits.has("a"));
  const termsA = aWorks.map((w) => workTermIds(w.raw, seeds, names));
  const dfA = termsA.filter((t) => t.includes(c.a.id)).length;
  const nAB = new Map<string, number>();
  for (const t of termsA) if (t.includes(c.a.id)) for (const b of t) if (b !== c.a.id) nAB.set(b, (nAB.get(b) ?? 0) + 1);
  const hubMax = RANKING.hubShare * background.n;
  const candidates = [...nAB.entries()]
    .filter(([b, n]) => n >= RANKING.expandMinAB && (background.df.get(b) ?? 0) <= hubMax && b !== c.c.id)
    .map(([b, n]) => ({ b, score: (n / dfA) * idf(background.n, background.df.get(b) ?? 0) }))
    .sort((x, y) => y.score - x.score || x.b.localeCompare(y.b))
    .slice(0, RETRIEVAL.expandTopB);
  log(`  expanding ${candidates.length} B terms (est. <= ${candidates.length * Math.ceil(RETRIEVAL.bSample / 200)} search calls, <= $${(candidates.length * Math.ceil(RETRIEVAL.bSample / 200) * 0.001).toFixed(3)} if uncached)`);
  const expanded: Corpus["expanded"] = [];
  for (const { b } of candidates) {
    const name = names.get(b)!;
    const query = meshNameToQuery(name);
    const filter = `${base},title_and_abstract.search:${query},publication_year:<${c.cutoff_year + 1}`;
    const ws = await client.fetchAll(filter, { sample: RETRIEVAL.bSample, seed: RETRIEVAL.seed });
    addWorks(pool, ws, "b", c.cutoff_year);
    expanded.push({ id: b, name, query, fetched: ws.length });
  }

  const works: CorpusWork[] = [];
  for (const [id, { raw, lits }] of pool) {
    works.push({
      id,
      title: raw.title ?? "",
      year: raw.publication_year,
      doi: raw.doi,
      terms: workTermIds(raw, seeds, names),
      lits: [...lits].sort() as Lit[],
      hasMesh: (raw.mesh ?? []).length > 0,
      hasAbstract: hasAbstract(raw),
    });
  }
  works.sort((x, y) => x.id.localeCompare(y.id));
  return { caseId: c.id, works, names, background, expanded, filters };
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
