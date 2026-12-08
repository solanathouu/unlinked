// Term normalization: MeSH descriptors only (title terms are not used yet), with a stop list
// of check tags and generic study-design descriptors, and "seed" folding for the case concepts.
import type { OAMesh, OAWork } from "./openalex.ts";

/**
 * MeSH descriptors that say nothing about the topic: check tags (species, sex, age groups),
 * publication-type-like descriptors and generic study design / method terms.
 * Matched on lower-cased descriptor name.
 */
export const STOP_DESCRIPTORS: ReadonlySet<string> = new Set([
  // check tags: species, sex, age, pregnancy
  "humans", "animals", "male", "female", "pregnancy",
  "infant, newborn", "infant", "child, preschool", "child", "adolescent", "young adult",
  "adult", "middle aged", "aged", "aged, 80 and over",
  "rats", "mice", "dogs", "cats", "rabbits", "cattle", "swine", "sheep", "horses", "guinea pigs",
  "cricetinae", "mesocricetus", "chick embryo", "chickens", "haplorhini", "macaca mulatta", "macaca",
  "rats, inbred strains", "rats, sprague-dawley", "rats, wistar", "rats, inbred shr", "rats, inbred wky",
  "mice, inbred strains", "mice, inbred c57bl", "mice, inbred balb c", "papio", "cercopithecus aethiops",
  // publication-type-like
  "english abstract", "case reports", "comparative study", "history", "in vitro techniques",
  "review", "research support", "periodicals as topic",
  // study design and generic methods
  "time factors", "follow-up studies", "retrospective studies", "prospective studies",
  "longitudinal studies", "cross-sectional studies", "cross-over studies",
  "double-blind method", "single-blind method", "random allocation", "placebos",
  "clinical trials as topic", "controlled clinical trials as topic", "randomized controlled trials as topic",
  "multicenter studies as topic", "pilot projects", "research design", "evaluation studies as topic",
  "reference values", "kinetics", "methods", "statistics as topic", "age factors", "sex factors",
  "dose-response relationship, drug", "species specificity", "drug evaluation", "drug evaluation, preclinical",
  "surveys and questionnaires", "questionnaires", "risk factors", "risk", "prognosis",
  "disease models, animal", "models, biological", "models, theoretical", "cells, cultured",
  "molecular sequence data", "base sequence", "amino acid sequence",
  "drug therapy, combination", "drug combinations", "follow up studies",
]);

export function isStopDescriptor(name: string): boolean {
  return STOP_DESCRIPTORS.has(name.toLowerCase());
}

/** A case concept (A or C): a MeSH descriptor plus a title pattern, folded into one Term. */
export type Seed = {
  /** Term id, `mesh:<descriptor_ui>`. */
  id: string;
  name: string;
  /** Extra descriptor UIs folded into this seed (empty by default: no alias folding). */
  alsoUis: string[];
  /** A work whose title matches mentions the seed even without the MeSH descriptor. */
  titlePattern: RegExp;
};

export function meshTermId(ui: string): string {
  return `mesh:${ui}`;
}

/** Distinct term ids of a work: non-stop MeSH descriptors plus matching seeds. */
export function workTermIds(work: Pick<OAWork, "title" | "mesh">, seeds: Seed[], names?: Map<string, string>): string[] {
  const ids = new Set<string>();
  for (const m of (work.mesh ?? []) as OAMesh[]) {
    if (isStopDescriptor(m.descriptor_name)) continue;
    const seed = seeds.find((s) => s.alsoUis.includes(m.descriptor_ui));
    const id = seed ? seed.id : meshTermId(m.descriptor_ui);
    ids.add(id);
    if (names && !seed) names.set(id, m.descriptor_name);
  }
  for (const s of seeds) {
    if (work.title && s.titlePattern.test(work.title)) ids.add(s.id);
    if (names && ids.has(s.id)) names.set(s.id, s.name);
  }
  return [...ids].sort();
}

/**
 * Text query for a MeSH descriptor name, used to retrieve that term's literature:
 * "Fatty Acids, Unsaturated" -> "unsaturated fatty acids"; quoted as a phrase.
 */
export function meshNameToQuery(name: string): string {
  let n = name.replace(/\(.*?\)/g, " ").trim();
  const parts = n.split(", ").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 2) n = `${parts[1]} ${parts[0]}`;
  n = n.replace(/[",]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return `"${n}"`;
}

// ---------------------------------------------------------------------------------------
// Title terms (protocol v2, docs/specs/2026-12-08-swanson-protocol.md, item 2).

/** English function words plus generic research words; an n-gram containing one is dropped. */
export const STOP_WORDS: ReadonlySet<string> = new Set((
  "a an the and or but nor not no of in on at to for from by with without within into onto over under " +
  "between among during before after about against through via per than then as is are was were be been " +
  "being has have had do doe did its it this that these those their there which who whom whose what when " +
  "where why how all any both each few more most other some such only own same so too very can will " +
  "may might must should would could also using use used versus vs new old non one two three four five " +
  "first second third i ii iii iv v " +
  // generic research words
  "study studie effect influence role case report patient subject human man men woman women child " +
  "children adult rat mouse mice dog cat rabbit animal treatment therapy result finding analysis " +
  "evaluation assessment observation investigation experience review clinical experimental preliminary " +
  "trial comparison comparative relation relationship association change level value factor aspect " +
  "problem method technique measurement determination response action mechanism part type form " +
  "group series note letter editorial comment reply further current recent possible significance " +
  "following induced related associated certain various different increased decreased high low " +
  "normal acute chronic primary secondary report reported year month day week"
).split(/\s+/).filter(Boolean));

/** Lemmatize one lower-cased token (protocol rule). */
export function lemma(tok: string): string {
  if (tok.length > 4 && tok.endsWith("ies")) return tok.slice(0, -3) + "y";
  if (tok.endsWith("sses")) return tok.slice(0, -2);
  if (tok.length > 3 && tok.endsWith("s") && !/(ss|us|is|as)$/.test(tok)) return tok.slice(0, -1);
  return tok;
}

export function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(lemma);
}

/** Distinct normalized 1- to 3-gram phrases of a title. */
export function titlePhrases(title: string | null | undefined): string[] {
  if (!title) return [];
  const toks = tokenize(title);
  const ok = toks.map((t) => !STOP_WORDS.has(t) && !/^\d+$/.test(t));
  const out = new Set<string>();
  for (let i = 0; i < toks.length; i++) {
    for (let n = 1; n <= 3 && i + n <= toks.length; n++) {
      let good = true;
      for (let k = i; k < i + n; k++) if (!ok[k]) { good = false; break; }
      if (!good) break;
      if (n === 1 && toks[i].length < 3) continue;
      out.add(toks.slice(i, i + n).join(" "));
    }
  }
  return [...out];
}

/** Normalized MeSH name, comparable with title phrases ("Fatty Acids, Unsaturated" -> "unsaturated fatty acid"). */
export function normalizeMeshName(name: string): string {
  let n = name.replace(/\(.*?\)/g, " ").trim();
  const parts = n.split(", ").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 2) n = `${parts[1]} ${parts[0]}`;
  return tokenize(n).join(" ");
}

export function titleTermId(phrase: string): string {
  return `title:${phrase}`;
}
