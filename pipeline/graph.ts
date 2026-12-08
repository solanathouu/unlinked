// Build the term graph from a corpus and write it to a Relate store.
// Graph model (docs/specs/2026-12-08-data-contract.md) plus these extra properties:
//   Term.years / Term.open_years: one entry per mentioning work (all works / open corpus),
//   Term.bg_df: works mentioning the term in the background sample; Term.idf, Term.hub derived from it,
//   Term.mech: MeSH-backed and in a mechanism-like tree category (protocol v2),
//   CO_OCCURS.open_years: like `years`, restricted to the open corpus (no C literature),
//   Work.lits: retrieval routes ("a", "c", "b", "reveal"), Work.open: in the open corpus.
import { createRequire } from "node:module";
import { existsSync, rmSync } from "node:fs";
import type { Corpus, CorpusWork } from "./corpus.ts";
import { isOpen } from "./corpus.ts";
import { RANKING } from "./cases.ts";
import { idf } from "./stats.ts";
import type { TreeMap } from "./meshtree.ts";
import { isMechanism } from "./meshtree.ts";

const require = createRequire(import.meta.url);
export const { Database } = require("@relate/relate") as { Database: any };

export type TermRec = {
  id: string;
  name: string;
  kind: "mesh" | "title";
  df: number;
  first_year: number;
  years: number[];
  open_years: number[];
  bg_df: number;
  /** ln((bgN + 1) / (bg_df + 1)) */
  idf: number;
  /** bg_df > RANKING.hubShare * bgN: never used as B or C */
  hub: boolean;
  /** MeSH-backed term in a mechanism-like tree category (protocol v2 item 4) */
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
          mech: t.startsWith("mesh:") && isMechanism(trees[t.slice(5)]),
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

const SCHEMA = [
  "CREATE CONSTRAINT term_id IF NOT EXISTS FOR (t:Term) REQUIRE t.id IS UNIQUE",
  "CREATE CONSTRAINT work_id IF NOT EXISTS FOR (w:Work) REQUIRE w.id IS UNIQUE",
  "CREATE INDEX work_year IF NOT EXISTS FOR (w:Work) ON (w.year)",
  "CREATE FULLTEXT INDEX term_name FOR (t:Term) ON EACH [t.name]",
];

function batched<T>(conn: any, cypher: string, rows: T[], size = 5000) {
  for (let i = 0; i < rows.length; i += size) {
    conn.begin();
    conn.query(cypher, { rows: rows.slice(i, i + size) });
    conn.commit();
  }
}

export type StoreInput = {
  terms: TermRec[];
  works: (Pick<CorpusWork, "id" | "title" | "year" | "doi" | "lits"> & { sentence?: string | null; sentence_terms?: string[] | null })[];
  mentions: { from: string; to: string }[];
  edges: EdgeRec[];
};

/** Write a fresh store at `path` (an existing file is replaced). `path` may be ":memory:". */
export function writeStore(path: string, input: StoreInput): any {
  if (path !== ":memory:" && existsSync(path)) rmSync(path, { recursive: true, force: true });
  const db = Database.open(path);
  const conn = db.connect();
  for (const s of SCHEMA) conn.query(s);
  batched(conn,
    "UNWIND $rows AS r CREATE (:Term {id: r.id, name: r.name, kind: r.kind, df: r.df, first_year: r.first_year, years: r.years, open_years: r.open_years, bg_df: r.bg_df, idf: r.idf, hub: r.hub, mech: r.mech})",
    input.terms);
  batched(conn,
    "UNWIND $rows AS r CREATE (:Work {id: r.id, title: r.title, year: r.year, doi: r.doi, lits: r.lits, open: r.open, sentence: r.sentence, sentence_terms: r.sentence_terms})",
    input.works.map((w) => ({ id: w.id, title: w.title, year: w.year, doi: w.doi, lits: w.lits, open: isOpen(w), sentence: w.sentence ?? null, sentence_terms: w.sentence_terms ?? null })));
  batched(conn,
    "UNWIND $rows AS r MATCH (w:Work {id: r.from}), (t:Term {id: r.to}) CREATE (w)-[:MENTIONS]->(t)",
    input.mentions);
  batched(conn,
    "UNWIND $rows AS r MATCH (a:Term {id: r.from}), (b:Term {id: r.to}) CREATE (a)-[:CO_OCCURS {n: r.n, first_year: r.first_year, years: r.years, open_years: r.open_years}]->(b)",
    input.edges);
  return { db, conn };
}

/** Full store for a corpus: every work, term, mention and co-occurrence. */
export function storeInputFromCorpus(corpus: Corpus, g: GraphData): StoreInput {
  const mentions: { from: string; to: string }[] = [];
  for (const w of corpus.works) for (const t of w.terms) mentions.push({ from: w.id, to: t });
  return { terms: [...g.terms.values()], works: corpus.works, mentions, edges: g.edges };
}
