// Term graph of a corpus (terms with year lists, co-occurrence edges). Browser-safe: shared by
// the pipeline (graph.ts writes it to Relate) and the live mode.
// Graph model (docs/specs/2026-12-08-data-contract.md) plus these extra properties:
//   Term.years / Term.open_years: one entry per mentioning work (all works / open corpus),
//   Term.bg_df: works mentioning the term in the background sample; Term.idf, Term.hub derived from it,
//   Term.mech: MeSH-backed and in a mechanism-like tree category (protocol v2),
//   CO_OCCURS.open_years: like `years`, restricted to the open corpus (no C literature).
import type { Corpus, TermKind } from "./extract.ts";
import { isOpen } from "./extract.ts";
import { RANKING } from "./cases.ts";
import { idf } from "./stats.ts";
import { isMechanism } from "./mech.ts";

/** Descriptor UI -> tree categories (3-character prefixes, or letters). */
export type TreeMap = Record<string, string[]>;

export type TermRec = {
  id: string;
  name: string;
  kind: TermKind;
  df: number;
  first_year: number;
  years: number[];
  open_years: number[];
  bg_df: number;
  /** ln((bgN + 1) / (bg_df + 1)) */
  idf: number;
  /** bg_df > RANKING.hubShare * bgN: never used as B or C */
  hub: boolean;
  /**
   * MeSH-backed term in a mechanism-like tree category (protocol v2 item 4); with the keyword
   * term source (live mode, present-day cutoff), every keyword term (generic terms are removed by
   * the hub cap instead).
   */
  mech: boolean;
};

export type EdgeRec = {
  from: string;
  to: string;
  n: number;
  first_year: number;
  years: number[];
  open_years: number[];
};

export type GraphData = {
  terms: Map<string, TermRec>;
  edges: EdgeRec[];
  /** adjacency: term -> neighbor -> edge */
  adj: Map<string, Map<string, EdgeRec>>;
  bgN: number;
};

/**
 * Term graph of a corpus. Co-occurrence pairs seen in a single work are dropped unless they
 * touch a seed (A or C): every ranking needs >= 2 works on each edge it uses, and the
 * "never linked to A" test reads the edges of A, which are all kept. Lossless for the queries.
 */
export function buildGraphData(corpus: Corpus, seeds: string[], trees: TreeMap = {}): GraphData {
  const terms = new Map<string, TermRec>();
  const pairs = new Map<string, EdgeRec>();
  for (const w of corpus.works) {
    const open = isOpen(w);
    for (const t of w.terms) {
      let rec = terms.get(t);
      if (!rec) {
        rec = {
          id: t, name: corpus.names.get(t) ?? t, kind: corpus.kinds.get(t) ?? "mesh", df: 0, first_year: w.year,
          years: [], open_years: [], bg_df: corpus.background.df.get(t) ?? 0, idf: 0, hub: false,
          mech: (t.startsWith("mesh:") && isMechanism(trees[t.slice(5)])) || corpus.kinds.get(t) === "keyword",
        };
        terms.set(t, rec);
      }
      rec.df++;
      rec.first_year = Math.min(rec.first_year, w.year);
      rec.years.push(w.year);
      if (open) rec.open_years.push(w.year);
    }
    const ts = w.terms; // sorted, distinct
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        const key = ts[i] + "|" + ts[j];
        let e = pairs.get(key);
        if (!e) {
          e = { from: ts[i], to: ts[j], n: 0, first_year: w.year, years: [], open_years: [] };
          pairs.set(key, e);
        }
        e.n++;
        e.first_year = Math.min(e.first_year, w.year);
        e.years.push(w.year);
        if (open) e.open_years.push(w.year);
      }
    }
  }
  const num = (a: number, b: number) => a - b;
  const bgN = corpus.background.n;
  for (const t of terms.values()) {
    t.years.sort(num);
    t.open_years.sort(num);
    t.idf = idf(bgN, t.bg_df);
    t.hub = t.bg_df > RANKING.hubShare * bgN;
  }
  const keep = new Set(seeds);
  const edges = [...pairs.values()].filter((e) => e.n >= 2 || keep.has(e.from) || keep.has(e.to));
  const adj = new Map<string, Map<string, EdgeRec>>();
  for (const e of edges) {
    e.years.sort(num);
    e.open_years.sort(num);
    if (!adj.has(e.from)) adj.set(e.from, new Map());
    if (!adj.has(e.to)) adj.set(e.to, new Map());
    adj.get(e.from)!.set(e.to, e);
    adj.get(e.to)!.set(e.from, e);
  }
  return { terms, edges, adj, bgN: corpus.background.n };
}

