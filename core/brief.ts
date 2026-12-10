// The verified brief: an LLM (or a template) writes a few sentences about the bridges between A
// and C as of a year, and every sentence is checked against the graph before it is shown.
//   buildBriefInput  -> the evidence pack: numbered paths P1..Pn with counts, Wilson intervals and
//                       up to 3 evidence works per edge (pure).
//   BRIEF_SYSTEM, briefSchema, renderPack -> the prompt and the JSON schema of the answer (pure).
//   verifyBrief      -> replays every cited path and work with the named Cypher queries through an
//                       injected runQuery (Node: Relate client; browser: the WASM worker), checks
//                       numbers, years and concept names, and marks each sentence verified or struck.
//   deterministicBrief -> template sentences from the top paths, for use without an API key.
//   gatherPack       -> runs the named queries (closed-discovery, path-replay, edge-evidence) to
//                       collect the bridges, then calls buildBriefInput.
// No I/O of its own: every query goes through the runQuery function the caller passes in.
import { wilson } from "../pipeline/stats.ts";

export type QueryRow = Record<string, any>;
/** Runs a named query from queries/ (`name` without .cypher) and returns its rows. */
export type RunQuery = (name: string, params: Record<string, unknown>) => QueryRow[] | Promise<QueryRow[]>;

export type TermRef = { id: string; name: string };
/** The fields of a case manifest the brief needs (data/snapshots/<case>/manifest.json has them). */
export type BriefCase = { id: string; title: string; a: TermRef; c: TermRef | null };
export type EvidenceWork = { id: string; year: number; title: string; sentence: string | null };

/** One bridge B with the replayed counts (path-replay) and the evidence works (edge-evidence). */
export type BridgeInput = {
  b: string; name: string;
  df_a: number; df_c: number; n_ac: number;
  n_ab: number; n_bc: number;
  first_year_ab: number; first_year_bc: number;
  works_ab: EvidenceWork[]; works_bc: EvidenceWork[];
};

export type PackPath = {
  id: string; // "P1", "P2", ...
  b: TermRef;
  n_ab: number; n_bc: number;
  first_year_ab: number; first_year_bc: number;
  /** P(B|A) = n_ab / df_a and P(B|C) = n_bc / df_c in percent, one decimal, with 95% Wilson intervals. */
  share_ab_pct: number; share_bc_pct: number;
  wilson_ab_pct: [number, number]; wilson_bc_pct: [number, number];
  works_ab: EvidenceWork[]; works_bc: EvidenceWork[];
};

export type BriefPack = {
  case_id: string; title: string; year: number;
  a: TermRef; c: TermRef;
  df_a: number; df_c: number; n_ac: number;
  paths: PackPath[];
};

export type BriefSentence = { text: string; path_ids: string[]; work_ids: string[] };
export type Brief = { sentences: BriefSentence[] };

export type CheckedSentence = BriefSentence & { status: "verified" | "struck"; reasons: string[] };
export type VerifiedBrief = {
  sentences: CheckedSentence[];
  verified: number; struck: number;
  /** verified / sentences (null when there is no sentence). */
  support_rate: number | null;
  /** Named-query calls made to replay the brief. */
  queries: number;
};

export const MAX_SENTENCES = 6;
export const WORKS_PER_EDGE = 3;
export const DEFAULT_PATHS = 5;

const pct1 = (x: number) => Math.round(x * 1000) / 10;

/** A title that reads as English: it has one of the commonest English function words. */
const englishTitle = (t: string) => /\b(the|of|and|in|for|with|on|from|by|to|is|are)\b/i.test(t);

/** Up to WORKS_PER_EDGE works: English titles first (the answer is in English), then those with an evidence sentence, then the most recent. */
export function pickEvidence(works: EvidenceWork[], k = WORKS_PER_EDGE): EvidenceWork[] {
  return [...works]
    .sort((x, y) => Number(englishTitle(y.title)) - Number(englishTitle(x.title)) || Number(y.sentence !== null) - Number(x.sentence !== null) || y.year - x.year || (x.id < y.id ? -1 : 1))
    .slice(0, k);
}

export function buildBriefInput(c: BriefCase, year: number, bridges: BridgeInput[]): BriefPack {
  if (!c.c) throw new Error(`case ${c.id} has no C term: the brief covers closed discovery (A and C known)`);
  if (bridges.length === 0) throw new Error(`no bridge between ${c.a.name} and ${c.c.name} as of ${year}`);
  const { df_a, df_c, n_ac } = bridges[0];
  const paths = bridges.map((br, i): PackPath => {
    if (br.df_a !== df_a || br.df_c !== df_c || br.n_ac !== n_ac) throw new Error(`inconsistent totals for bridge ${br.b}`);
    const wab = wilson(br.n_ab, df_a);
    const wbc = wilson(br.n_bc, df_c);
    return {
      id: `P${i + 1}`, b: { id: br.b, name: br.name },
      n_ab: br.n_ab, n_bc: br.n_bc, first_year_ab: br.first_year_ab, first_year_bc: br.first_year_bc,
      share_ab_pct: pct1(br.n_ab / df_a), share_bc_pct: pct1(br.n_bc / df_c),
      wilson_ab_pct: [pct1(wab[0]), pct1(wab[1])], wilson_bc_pct: [pct1(wbc[0]), pct1(wbc[1])],
      works_ab: pickEvidence(br.works_ab), works_bc: pickEvidence(br.works_bc),
    };
  });
  return { case_id: c.id, title: c.title, year, a: { id: c.a.id, name: c.a.name }, c: { id: c.c.id, name: c.c.name }, df_a, df_c, n_ac, paths };
}

// ---------------------------------------------------------------- prompt and schema

export const BRIEF_SYSTEM = `You write a short evidence brief about hidden connections between two scientific literatures (Swanson's literature-based discovery). You receive an evidence pack: numbered paths A - B - C, each edge with the number of works that co-mention its two concepts up to a cutoff year, and a few evidence works (id, year, title, sometimes one abstract sentence).

Rules, all checked by a program that replays every path in the graph database and strikes any sentence that breaks one:
- Write at most ${MAX_SENTENCES} sentences, plain English, one claim per sentence.
- Every sentence cites at least one path in path_ids. Cite in work_ids the works whose title or sentence the claim relies on; only works listed under the cited paths.
- Use only facts in the pack. Copy every number exactly as written in the pack (counts, years, percentages); do not compute new numbers, round, or spell numbers as words.
- Name concepts as in the pack. A name the pack writes inverted around a comma (MeSH style, for example "Fatty Acids, Omega-3") may be written in natural order instead ("omega-3 fatty acids"), singular or plural. Name only the concepts of the paths you cite, unless the word appears in the title or sentence of a work you cite.
- Say nothing about anything after the cutoff year: no later studies, trials, or outcomes. Present a link from A to C through B as a hypothesis suggested by the literature, not as an established fact.
- Do not put path ids or work ids inside the text; they go only in path_ids and work_ids.
- No dashes as punctuation (no em dash or en dash).`;

/** JSON schema of the answer; ids are restricted to the pack's paths and works. */
export function briefSchema(pack: BriefPack): Record<string, unknown> {
  const workIds = [...new Set(pack.paths.flatMap((p) => [...p.works_ab, ...p.works_bc].map((w) => w.id)))];
  return {
    type: "object",
    properties: {
      sentences: {
        type: "array",
        items: {
          type: "object",
          properties: {
            text: { type: "string" },
            path_ids: { type: "array", items: { type: "string", enum: pack.paths.map((p) => p.id) } },
            work_ids: { type: "array", items: workIds.length ? { type: "string", enum: workIds } : { type: "string" } },
          },
          required: ["text", "path_ids", "work_ids"],
          additionalProperties: false,
        },
      },
    },
    required: ["sentences"],
    additionalProperties: false,
  };
}

function renderWork(w: EvidenceWork): string {
  return `    ${w.id} (${w.year}) title: "${w.title}"${w.sentence ? ` sentence: "${w.sentence}"` : ""}`;
}

/** The evidence pack as the user message of the brief request. */
export function renderPack(pack: BriefPack): string {
  const { a, c, year } = pack;
  const lines = [
    `Case: ${pack.title}. Cutoff: the literature up to the end of ${year}.`,
    `A = ${a.name} (${pack.df_a} works up to ${year}). C = ${c.name} (${pack.df_c} works up to ${year}). ${a.name} and ${c.name} are co-mentioned in ${pack.n_ac} work${pack.n_ac === 1 ? "" : "s"} up to ${year}.`,
    `Paths (share = fraction of the works of A, or of C, that also mention B; 95% Wilson interval):`,
  ];
  for (const p of pack.paths) {
    lines.push(
      `${p.id}: ${a.name} -[${p.n_ab} works, first in ${p.first_year_ab}, share ${p.share_ab_pct}% (${p.wilson_ab_pct[0]}% to ${p.wilson_ab_pct[1]}%)]- ${p.b.name} -[${p.n_bc} works, first in ${p.first_year_bc}, share ${p.share_bc_pct}% (${p.wilson_bc_pct[0]}% to ${p.wilson_bc_pct[1]}%)]- ${c.name}`,
      `  evidence ${a.name} + ${p.b.name}:`, ...p.works_ab.map(renderWork),
      `  evidence ${p.b.name} + ${c.name}:`, ...p.works_bc.map(renderWork),
    );
  }
  lines.push(`Write the brief (at most ${MAX_SENTENCES} sentences) as JSON.`);
  return lines.join("\n");
}

/**
 * An OpenAlex work id written inside a sentence ("with W7172263154 reporting") becomes "a <year> work" when the
 * sentence cites that work (its year is then a number the critic accepts), else "a work". Ids belong in work_ids only;
 * the writer is told so, and this catches the ones it still writes. Applied to live drafts before the critic replays them.
 */
export function stripWorkIds(brief: Brief, works: EvidenceWork[]): Brief {
  const year = new Map(works.map((w) => [w.id, w.year]));
  return {
    sentences: brief.sentences.map((s) => ({
      ...s,
      text: s.text.replace(/\b(W\d{4,})\b/g, (_, id: string) => (s.work_ids.includes(id) && year.has(id) ? `a ${year.get(id)} work` : "a work")),
    })),
  };
}

/** Parses the model's JSON answer; keeps at most MAX_SENTENCES sentences. */
export function parseBrief(text: string): { brief: Brief; dropped: number } {
  const raw = JSON.parse(text) as Brief;
  if (!raw || !Array.isArray(raw.sentences)) throw new Error("brief: no sentences array");
  const sentences = raw.sentences.map((s) => ({
    text: String(s.text ?? ""), path_ids: (s.path_ids ?? []).map(String), work_ids: (s.work_ids ?? []).map(String),
  }));
  return { brief: { sentences: sentences.slice(0, MAX_SENTENCES) }, dropped: Math.max(0, sentences.length - MAX_SENTENCES) };
}

// ---------------------------------------------------------------- verification

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A MeSH-style inverted name in natural order ("Fatty Acids, Omega-3" -> "Omega-3 Fatty Acids"); null when the name has not exactly one comma. */
export function naturalName(name: string): string | null {
  const m = name.match(/^([^,]+), ([^,]+)$/);
  return m ? `${m[2]} ${m[1]}` : null;
}

/** The forms a sentence may use for a concept name: as written, and in natural order when it is inverted. */
export function nameForms(name: string): string[] {
  const n = naturalName(name);
  return n ? [name, n] : [name];
}

/** Character spans [start, end) where a concept name occurs as whole words (case-insensitive, plural tolerant). */
export function nameSpans(text: string, name: string, exactCase = false): [number, number][] {
  const stem = name.length > 4 && /s$/i.test(name) ? name.slice(0, -1) : name;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(stem).replace(/\s+/g, "\\s+")}(?:s|es)?(?![\\p{L}\\p{N}])`, exactCase ? "gu" : "giu");
  return [...text.matchAll(re)].map((m) => [m.index!, m.index! + m[0].length]);
}

/**
 * One-word MeSH concepts of the stores whose name is also an everyday English word in another
 * sense (mostly verbs: "affects", "touch", "light", "lead"). Lowercase, they are read as ordinary
 * English; the concept check matches them only in their exact case, as the pack writes concept
 * names. Picked from the 1,258 one-word mechanism-like MeSH names of the three case stores.
 */
export const EVERYDAY_WORDS = new Set([
  "Affect", "Touch", "Smell", "Taste", "Sleep", "Exercise", "Lead", "Light", "Fear", "Hate", "Panic",
  "Shock", "Time", "Role", "Color", "Water", "Dust", "Cough", "Pressure", "Motion", "Movement",
]);

/** Numbers written with digits in a text, ids (P1, W123, mesh:D0123) removed first. "1,684" reads as 1684. */
export function numbersIn(text: string): number[] {
  const clean = text.replace(/\bmesh:D\d+\b/gi, " ").replace(/\b[PW]\d+\b/g, " ");
  return [...clean.matchAll(/\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
}

function workText(w: EvidenceWork): string {
  return `${w.title} ${w.sentence ?? ""}`;
}

/** Numbers a sentence may use: those of the case header, of the cited paths, and of the cited works (years and text). */
function allowedNumbers(pack: BriefPack, paths: PackPath[], works: EvidenceWork[]): Set<number> {
  const s = new Set<number>([pack.year, pack.df_a, pack.df_c, pack.n_ac]);
  for (const p of paths) {
    for (const x of [p.n_ab, p.n_bc, p.first_year_ab, p.first_year_bc, p.share_ab_pct, p.share_bc_pct, ...p.wilson_ab_pct, ...p.wilson_bc_pct]) s.add(x);
  }
  for (const w of works) {
    s.add(w.year);
    for (const x of numbersIn(workText(w))) s.add(x);
  }
  return s;
}

/**
 * Checks every sentence against the store, replaying with the named queries as of pack.year:
 *  1. cites at least one path, every cited path id exists in the pack;
 *  2. path-replay: each cited path exists (both edges n >= 1) and its counts, first years and the
 *     case totals equal the pack;
 *  3. edge-evidence: each cited work is evidence of an edge of a cited path (it mentions both terms
 *     of the edge), published up to the cutoff, with the pack's title and year;
 *  4. every number written in the sentence equals a number of the cited paths or works;
 *  5. no year after the cutoff;
 *  6. terms-in-text: every mechanism-like concept of the store named in the sentence is a term of a
 *     cited path, or is named in the title or sentence of a cited work; the bridge of an uncited
 *     path of the pack may not be named next to counts of a cited path (they would pass for its own),
 *     except inside a verbatim quotation of a cited work. One-word concepts that are everyday English
 *     words (EVERYDAY_WORDS) count only in their exact case ("affects" is a verb, "Affect" the concept).
 * A sentence that fails any check is struck, with every failing check listed.
 */
export async function verifyBrief(brief: Brief, pack: BriefPack, runQuery: RunQuery): Promise<VerifiedBrief> {
  const cache = new Map<string, Promise<QueryRow[]>>();
  let queries = 0;
  const q = (name: string, params: Record<string, unknown>) => {
    const key = `${name} ${JSON.stringify(params)}`;
    if (!cache.has(key)) {
      queries++;
      cache.set(key, Promise.resolve().then(() => runQuery(name, params)));
    }
    return cache.get(key)!;
  };
  const year = pack.year;
  const pathById = new Map(pack.paths.map((p) => [p.id, p]));
  const sentences: CheckedSentence[] = [];

  for (const s of brief.sentences) {
    const reasons: string[] = [];
    const paths: PackPath[] = [];
    if (s.path_ids.length === 0) reasons.push("cites no path");
    for (const id of s.path_ids) {
      const p = pathById.get(id);
      if (!p) reasons.push(`path ${id} is not in the pack`);
      else if (!paths.includes(p)) paths.push(p);
    }

    // 2. replay the cited paths
    for (const p of paths) {
      const rows = await q("path-replay", { a: pack.a.id, b: p.b.id, c: pack.c.id, year });
      const r = rows[0];
      if (!r) { reasons.push(`${p.id}: a term of the path is not in the store`); continue; }
      const n = (k: string) => (r[k] === null || r[k] === undefined ? null : Number(r[k]));
      if (!(n("n_ab")! >= 1 && n("n_bc")! >= 1)) reasons.push(`${p.id}: path does not exist as of ${year} (n_ab ${n("n_ab")}, n_bc ${n("n_bc")})`);
      const expect: [string, number | null, number][] = [
        ["n_ab", n("n_ab"), p.n_ab], ["n_bc", n("n_bc"), p.n_bc],
        ["first_year_ab", n("first_year_ab"), p.first_year_ab], ["first_year_bc", n("first_year_bc"), p.first_year_bc],
        ["df_a", n("df_a"), pack.df_a], ["df_c", n("df_c"), pack.df_c], ["n_ac", n("n_ac"), pack.n_ac],
      ];
      for (const [k, got, want] of expect) if (got !== want) reasons.push(`${p.id}: ${k} replays as ${got}, pack says ${want}`);
    }

    // 3. replay the cited works
    // A work listed under another path of the pack counts when the replay shows it is evidence of
    // an edge of a cited path too (it mentions both terms of that edge).
    const works: EvidenceWork[] = [];
    for (const wid of s.work_ids) {
      const packed = pack.paths.flatMap((p) => [...p.works_ab, ...p.works_bc]).find((x) => x.id === wid);
      if (!packed) { reasons.push(`work ${wid} is not in the pack`); continue; }
      let found = false;
      for (const p of paths) {
        for (const [from, to] of [[pack.a.id, p.b.id], [p.b.id, pack.c.id]]) {
          if (found) break;
          const r = (await q("edge-evidence", { from, to, year })).find((x) => x.id === wid);
          found = Boolean(r && Number(r.year) <= year && Number(r.year) === packed.year && r.title === packed.title);
        }
      }
      if (found) works.push(packed);
      else reasons.push(`work ${wid} is not replayed as evidence of an edge of the cited paths up to ${year}`);
    }

    // 4 and 5. numbers and years. Digits inside a concept name of the pack ("Caspase 3", "Omega-3") are
    // part of the name, not a number: those spans are blanked first (a false strike seen on 2026-12-09).
    const allowed = allowedNumbers(pack, paths, works);
    let numText = s.text;
    for (const t of [pack.a, pack.c, ...pack.paths.map((p) => p.b)]) {
      if (!/\d/.test(t.name)) continue;
      for (const f of nameForms(t.name)) for (const [b, e] of nameSpans(numText, f)) numText = numText.slice(0, b) + " ".repeat(e - b) + numText.slice(e);
    }
    for (const x of numbersIn(numText)) {
      if (Number.isInteger(x) && x >= 1800 && x <= 2100 && x > year) reasons.push(`mentions ${x}, after the cutoff ${year}`);
      else if (![...allowed].some((v) => Math.abs(v - x) < 1e-9)) reasons.push(`number ${x} is not in the cited paths or works`);
    }

    // 6. concepts named in the sentence
    const covered: [number, number][] = [];
    const pathTerms = new Set<string>();
    for (const p of paths) {
      for (const t of [pack.a, p.b, pack.c]) {
        pathTerms.add(t.id);
        for (const f of nameForms(t.name)) covered.push(...nameSpans(s.text, f));
      }
    }
    const citedText = works.map(workText).join(" ");
    const pathCounts = paths.flatMap((p) => [p.n_ab, p.n_bc, p.first_year_ab, p.first_year_bc, p.share_ab_pct, p.share_bc_pct, ...p.wilson_ab_pct, ...p.wilson_bc_pct]);
    const statesPathCounts = numbersIn(s.text).some((x) => pathCounts.some((v) => Math.abs(v - x) < 1e-9));
    // Verbatim quotations of a cited work's title or sentence ("...") attribute no count.
    const quoted = [...s.text.matchAll(/"([^"]+)"/g)].filter((m) => citedText.includes(m[1])).map((m): [number, number] => [m.index!, m.index! + m[0].length]);
    for (const t of await q("terms-in-text", { text: s.text })) {
      if (pathTerms.has(t.id)) continue;
      const spans = nameSpans(s.text, t.name, EVERYDAY_WORDS.has(t.name)).filter(([b, e]) => !covered.some(([cb, ce]) => cb <= b && e <= ce));
      if (spans.length === 0) continue; // only inside a longer cited name, or not a whole word
      // Counts of a cited path written next to the bridge of an uncited path would pass for that bridge's.
      const other = pack.paths.find((p) => p.b.id === t.id);
      const unquoted = spans.filter(([b, e]) => !quoted.some(([qb, qe]) => qb <= b && e <= qe));
      if (other && statesPathCounts && unquoted.length) { reasons.push(`names ${t.name}, the bridge of ${other.id}, next to counts of a cited path; cite ${other.id}`); continue; }
      if (nameSpans(citedText, t.name).length > 0) continue;
      reasons.push(`names ${t.name}, which is not in the cited paths or works`);
    }

    sentences.push({ ...s, status: reasons.length ? "struck" : "verified", reasons });
  }
  const verified = sentences.filter((x) => x.status === "verified").length;
  return {
    sentences, verified, struck: sentences.length - verified,
    support_rate: sentences.length ? verified / sentences.length : null, queries,
  };
}

// ---------------------------------------------------------------- no-key fallback and pack gathering

/** Template sentences straight from the top paths (counts, years, titles). Goes through verifyBrief like any brief. */
export function deterministicBrief(pack: BriefPack, maxPaths = MAX_SENTENCES - 1): Brief {
  const { a, c, year } = pack;
  const first = pack.paths[0];
  const sentences: BriefSentence[] = [{
    text: `As of ${year}, in this sample, ${a.name} appears in ${pack.df_a} works and ${c.name} in ${pack.df_c}; ${pack.n_ac} work${pack.n_ac === 1 ? "" : "s"} co-mention both.`,
    path_ids: [first.id], work_ids: [],
  }];
  for (const p of pack.paths.slice(0, maxPaths)) {
    const wa = p.works_ab[0];
    const wc = p.works_bc[0];
    const ex = [wa, wc].filter(Boolean).map((w) => `"${w.title.replace(/\.$/, "")}" (${w.year})`).join(" and ");
    sentences.push({
      text: `${p.b.name} links them: ${p.n_ab} works co-mention ${a.name} and ${p.b.name} since ${p.first_year_ab}, and ${p.n_bc} co-mention ${p.b.name} and ${c.name} since ${p.first_year_bc} in this sample${ex ? `, for example ${ex}` : ""}.`,
      path_ids: [p.id], work_ids: [wa, wc].filter(Boolean).map((w) => w.id),
    });
  }
  return { sentences };
}

/** Collects the top bridges of a case as of a year with the named queries, then builds the pack. */
export async function gatherPack(c: BriefCase, year: number, runQuery: RunQuery, k = DEFAULT_PATHS): Promise<BriefPack> {
  if (!c.c) throw new Error(`case ${c.id} has no C term: the brief covers closed discovery (A and C known)`);
  const top = (await runQuery("closed-discovery", { a: c.a.id, c: c.c.id, year })).slice(0, k);
  const toWork = (r: QueryRow): EvidenceWork => ({ id: r.id, year: Number(r.year), title: r.title, sentence: r.sentence ?? null });
  const bridges: BridgeInput[] = [];
  for (const row of top) {
    const [r] = await runQuery("path-replay", { a: c.a.id, b: row.b, c: c.c.id, year });
    const works_ab = (await runQuery("edge-evidence", { from: c.a.id, to: row.b, year })).map(toWork);
    const works_bc = (await runQuery("edge-evidence", { from: row.b, to: c.c.id, year })).map(toWork);
    bridges.push({
      b: row.b, name: row.name,
      df_a: Number(r.df_a), df_c: Number(r.df_c), n_ac: Number(r.n_ac),
      n_ab: Number(r.n_ab), n_bc: Number(r.n_bc), first_year_ab: Number(r.first_year_ab), first_year_bc: Number(r.first_year_bc),
      works_ab, works_bc,
    });
  }
  return buildBriefInput(c, year, bridges);
}
