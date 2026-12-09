// Write the term graph of a corpus (graph-data.ts) to a Relate store.
// Also stored: Work.lits (retrieval routes "a", "c", "b", "reveal"), Work.open (in the open
// corpus), Work.sentence / Work.sentence_terms (evidence sentences).
import { createRequire } from "node:module";
import { existsSync, rmSync } from "node:fs";
import type { Corpus, CorpusWork } from "./extract.ts";
import { isOpen } from "./extract.ts";
import type { EdgeRec, GraphData, TermRec } from "./graph-data.ts";

export type { TermRec, EdgeRec, GraphData, TreeMap } from "./graph-data.ts";
export { buildGraphData } from "./graph-data.ts";

const require = createRequire(import.meta.url);
export const { Database } = require("@relate/relate") as { Database: any };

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
    "UNWIND $rows AS r CREATE (:Term {id: r.id, name: r.name, kind: r.kind, df: r.df, first_year: r.first_year, years: r.years, open_years: r.open_years, bg_df: r.bg_df, idf: r.idf, hub: r.hub, mech: r.mech, generic: r.generic})",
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
