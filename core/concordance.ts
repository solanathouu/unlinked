// Concordances in an answer (docs/specs/2026-12-10-multi-literature-protocol.md): a concept B co-mentioned
// with three or four literatures of the question, drawn as a star (one spoke per literature). This module is
// the writer's pack, prompt and schema for them, the template sentences used without a key, the critic's
// replay of every sentence (queries/concordance-replay.cypher and edge-evidence, through an injected
// runQuery), and the meaning-check items. Pure: no I/O of its own.
import { EVERYDAY_WORDS, MAX_SENTENCES, briefSchema, nameForms, nameSpans, numbersIn, pickEvidence, type Brief, type BriefPack, type CheckedSentence, type EvidenceWork, type RunQuery, type TermRef, type VerifiedBrief } from "./brief.ts";
import type { MeaningItem } from "./meaning.ts";

/** One literature a concordance meets, with the replayed counts and its evidence works. */
export type PackSpoke = { lit: number; term: TermRef; df: number; n: number; first_year: number; works: EvidenceWork[] };
/** One concordance of the pack: K1, K2... */
export type Star = { id: string; b: TermRef; spokes: PackSpoke[] };
export type ConcordancePack = {
  case_id: string; title: string; year: number;
  /** Every literature of the question (its term), in order. */
  lits: TermRef[];
  stars: Star[];
};

/** Input of one star: the concordance-replay rows and the edge-evidence works of each spoke. */
export type StarInput = { b: TermRef; spokes: { lit: number; term: TermRef; df: number; n: number; first_year: number; works: EvidenceWork[] }[] };

export function buildConcordancePack(c: { id: string; title: string; lits: TermRef[] }, year: number, stars: StarInput[]): ConcordancePack {
  if (!stars.length) throw new Error("no concordance");
  const df = new Map<string, number>();
  for (const s of stars) for (const sp of s.spokes) {
    if (df.has(sp.term.id) && df.get(sp.term.id) !== sp.df) throw new Error(`inconsistent totals for ${sp.term.name}`);
    df.set(sp.term.id, sp.df);
  }
  return {
    case_id: c.id, title: c.title, year, lits: c.lits.map((l) => ({ id: l.id, name: l.name })),
    stars: stars.map((s, i) => ({ id: `K${i + 1}`, b: { id: s.b.id, name: s.b.name }, spokes: s.spokes.map((sp) => ({ ...sp, term: { id: sp.term.id, name: sp.term.name }, works: pickEvidence(sp.works) })) })),
  };
}

export const CONCORDANCE_SYSTEM = `You are the writer of Unlinked. You answer the user's question (given on the first line of the pack) with concordances found in the scientific literature: a concordance is one concept B that is co-mentioned with each of three or four literatures of the question, up to a cutoff year. You receive an evidence pack: numbered concordances, each with B and, for each literature it meets, the number of works that co-mention that literature and B up to the cutoff and the first year, plus a few evidence works (id, year, title, sometimes one abstract sentence).

For each concordance write exactly 2 sentences, in concordance order:
1. The concordance as an answer to the question: B is a concept these literatures share, naming B and every literature it meets with its number of works co-mentioning it and B. Present B as a common thread suggested by the literature that may connect them, a hypothesis, not an established fact. Call B a mechanism only if it is a process, pathway or molecule at work; a drug, a disease, a device or a population is a related concept that the literatures share, so say that instead.
2. Its strongest support: the first years of those co-mentions (written as "earliest in this sample in <year>": the sample is not the whole literature), or what a cited work says, quoting its title or sentence when you rely on it.

Rules, all checked by a program that replays every concordance in the graph database and strikes any sentence that breaks one:
- Plain English, one claim per sentence, at most ${MAX_SENTENCES} sentences in all.
- Every sentence cites its concordance in path_ids. Cite in work_ids the works whose title or sentence the claim relies on; only works listed under the cited concordance.
- Use only facts in the pack. Copy every number exactly as written in the pack; do not compute new numbers, add counts up, round, or spell numbers as words.
- Name concepts as in the pack. A name the pack writes inverted around a comma (MeSH style, for example "Fatty Acids, Omega-3") may be written in natural order instead ("omega-3 fatty acids"), singular or plural. Name only B and the literatures, unless the word appears in the title or sentence of a work you cite. Never name any other concept, even one you know to be relevant: your own knowledge is not in the graph, and the program strikes the sentence.
- Write "1 work", never "1 works".
- Say nothing about anything after the cutoff year. Do not present the link as an established fact.
- Do not put concordance ids or work ids (W followed by digits) inside the text: refer to a work by its title or its year. No dashes as punctuation (no em dash or en dash).`;

/** JSON schema of the answer: path_ids are the pack's concordance ids, work_ids its works. */
export function concordanceSchema(pack: ConcordancePack): Record<string, unknown> {
  const schema = briefSchema({ paths: [] } as unknown as BriefPack) as any;
  const workIds = [...new Set(pack.stars.flatMap((s) => s.spokes.flatMap((sp) => sp.works.map((w) => w.id))))];
  const item = schema.properties.sentences.items.properties;
  item.path_ids = { type: "array", items: { type: "string", enum: pack.stars.map((s) => s.id) } };
  item.work_ids = { type: "array", items: workIds.length ? { type: "string", enum: workIds } : { type: "string" } };
  return schema;
}

const renderWork = (w: EvidenceWork) => `    ${w.id} (${w.year}) title: "${w.title}"${w.sentence ? ` sentence: "${w.sentence}"` : ""}`;

export function renderConcordancePack(pack: ConcordancePack): string {
  const lines = [
    `Case: ${pack.title}. Cutoff: the literature up to the end of ${pack.year}.`,
    `Literatures: ${pack.lits.map((l) => l.name).join("; ")}.`,
    "Concordances (B co-mentioned with each literature listed; works up to the cutoff):",
  ];
  for (const s of pack.stars) {
    lines.push(`${s.id}: ${s.b.name} meets ${s.spokes.length} literatures: ${s.spokes.map((sp) => `${sp.term.name} (${sp.n} works with ${s.b.name}, first in ${sp.first_year}; ${sp.term.name} has ${sp.df} works)`).join("; ")}`);
    for (const sp of s.spokes) lines.push(`  evidence ${sp.term.name} + ${s.b.name}:`, ...sp.works.map(renderWork));
  }
  lines.push(`Write the answer (2 sentences per concordance, at most ${MAX_SENTENCES} sentences) as JSON.`);
  return lines.join("\n");
}

/** Template sentences (no key): the counts of every spoke, then the first years and one title per spoke. Verified like any draft. */
export function deterministicConcordance(pack: ConcordancePack): Brief {
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  return {
    sentences: pack.stars.slice(0, Math.floor(MAX_SENTENCES / 2)).flatMap((s) => {
      const ws = s.spokes.map((sp) => sp.works[0]).filter(Boolean);
      return [
        { text: `${s.b.name} is shared by ${s.spokes.length} literatures as of ${pack.year}: it is co-mentioned with ${list(s.spokes.map((sp) => `${sp.term.name} in ${sp.n} works`))}.`, path_ids: [s.id], work_ids: [] },
        { text: `In this sample, the co-mentions start in ${list(s.spokes.map((sp) => `${sp.first_year} for ${sp.term.name}`))}${ws.length ? `, for example ${list(ws.map((w) => `"${w.title.replace(/\.$/, "")}" (${w.year})`))}` : ""}.`, path_ids: [s.id], work_ids: ws.map((w) => w.id) },
      ];
    }),
  };
}

const workText = (w: EvidenceWork) => `${w.title} ${w.sentence ?? ""}`;

/**
 * The critic's replay of a concordance draft, with the checks of verifyBrief (core/brief.ts) carried over:
 *  1. cites at least one concordance of the pack;
 *  2. concordance-replay: every spoke of each cited concordance exists (n >= 1) and its n, first_year and df equal the pack;
 *  3. edge-evidence: each cited work is evidence of a spoke of a cited concordance (it mentions the literature and B),
 *     up to the cutoff, with the pack's title and year;
 *  4. every number written is one of the cited concordances (counts, first years, number of literatures met) or works; 5. no year after the cutoff;
 *  6. terms-in-text: every mechanism-like concept named is B of a cited concordance, a literature of the pack, or named
 *     in a cited work; the centre of an uncited concordance may not be named next to counts of a cited one, except
 *     inside a verbatim quotation of a cited work.
 */
export async function verifyConcordance(brief: Brief, pack: ConcordancePack, runQuery: RunQuery): Promise<VerifiedBrief> {
  const cache = new Map<string, Promise<any[]>>();
  let queries = 0;
  const q = (name: string, params: Record<string, unknown>) => {
    const key = `${name} ${JSON.stringify(params)}`;
    if (!cache.has(key)) { queries++; cache.set(key, Promise.resolve().then(() => runQuery(name, params))); }
    return cache.get(key)!;
  };
  const year = pack.year;
  const byId = new Map(pack.stars.map((s) => [s.id, s]));
  const allWorks = pack.stars.flatMap((s) => s.spokes.flatMap((sp) => sp.works));
  const sentences: CheckedSentence[] = [];
  for (const s of brief.sentences) {
    const reasons: string[] = [];
    const stars: Star[] = [];
    if (!s.path_ids.length) reasons.push("cites no concordance");
    for (const id of s.path_ids) {
      const st = byId.get(id);
      if (!st) reasons.push(`concordance ${id} is not in the pack`);
      else if (!stars.includes(st)) stars.push(st);
    }

    // 2. replay every spoke of the cited concordances
    for (const st of stars) {
      const rows = await q("concordance-replay", { b: st.b.id, lits: st.spokes.map((sp) => sp.term.id), year });
      for (const sp of st.spokes) {
        const r = rows.find((x) => x.lit === sp.term.id);
        if (!r) { reasons.push(`${st.id}: ${sp.term.name} is not in the store`); continue; }
        const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
        if (!(num(r.n)! >= 1)) reasons.push(`${st.id}: ${sp.term.name} and ${st.b.name} are not co-mentioned as of ${year}`);
        for (const [k, got, want] of [["n", num(r.n), sp.n], ["first_year", num(r.first_year), sp.first_year], ["df", num(r.df), sp.df]] as const) {
          if (got !== want) reasons.push(`${st.id}: ${sp.term.name} ${k} replays as ${got}, pack says ${want}`);
        }
      }
    }

    // 3. replay the cited works
    const works: EvidenceWork[] = [];
    for (const wid of s.work_ids) {
      const packed = allWorks.find((w) => w.id === wid);
      if (!packed) { reasons.push(`work ${wid} is not in the pack`); continue; }
      let found = false;
      for (const st of stars) for (const sp of st.spokes) {
        if (found) break;
        const r = (await q("edge-evidence", { from: sp.term.id, to: st.b.id, year })).find((x) => x.id === wid);
        found = Boolean(r && Number(r.year) <= year && Number(r.year) === packed.year && r.title === packed.title);
      }
      if (found) works.push(packed);
      else reasons.push(`work ${wid} is not replayed as evidence of a spoke of the cited concordances up to ${year}`);
    }

    // 4 and 5. numbers and years (digits inside a concept name are part of the name)
    const counts = stars.flatMap((st) => st.spokes.flatMap((sp) => [sp.n, sp.first_year, sp.df]));
    const allowed = new Set<number>([year, ...counts, ...stars.map((st) => st.spokes.length)]);
    for (const w of works) { allowed.add(w.year); for (const x of numbersIn(workText(w))) allowed.add(x); }
    let numText = s.text;
    for (const t of [...pack.lits, ...pack.stars.map((st) => st.b)]) {
      if (!/\d/.test(t.name)) continue;
      for (const f of nameForms(t.name)) for (const [b, e] of nameSpans(numText, f)) numText = numText.slice(0, b) + " ".repeat(e - b) + numText.slice(e);
    }
    for (const x of numbersIn(numText)) {
      if (Number.isInteger(x) && x >= 1800 && x <= 2100 && x > year) reasons.push(`mentions ${x}, after the cutoff ${year}`);
      else if (![...allowed].some((v) => Math.abs(v - x) < 1e-9)) reasons.push(`number ${x} is not in the cited concordances or works`);
    }

    // 6. concepts named
    const own = new Set<string>([...pack.lits.map((l) => l.id), ...stars.map((st) => st.b.id)]);
    const covered: [number, number][] = [];
    for (const t of [...pack.lits, ...stars.map((st) => st.b)]) for (const f of nameForms(t.name)) covered.push(...nameSpans(s.text, f));
    const citedText = works.map(workText).join(" ");
    const statesCounts = numbersIn(s.text).some((x) => counts.some((v) => Math.abs(v - x) < 1e-9));
    const quoted = [...s.text.matchAll(/"([^"]+)"/g)].filter((m) => citedText.includes(m[1])).map((m): [number, number] => [m.index!, m.index! + m[0].length]);
    for (const t of await q("terms-in-text", { text: s.text })) {
      if (own.has(t.id)) continue;
      const spans = nameSpans(s.text, t.name, EVERYDAY_WORDS.has(t.name)).filter(([b, e]) => !covered.some(([cb, ce]) => cb <= b && e <= ce));
      if (!spans.length) continue;
      const other = pack.stars.find((st) => st.b.id === t.id);
      const unquoted = spans.filter(([b, e]) => !quoted.some(([qb, qe]) => qb <= b && e <= qe));
      if (other && statesCounts && unquoted.length) { reasons.push(`names ${t.name}, the centre of ${other.id}, next to counts of a cited concordance; cite ${other.id}`); continue; }
      if (nameSpans(citedText, t.name).length > 0) continue;
      reasons.push(`names ${t.name}, which is not in the cited concordances or works`);
    }
    sentences.push({ ...s, status: reasons.length ? "struck" : "verified", reasons });
  }
  const verified = sentences.filter((x) => x.status === "verified").length;
  return { sentences, verified, struck: sentences.length - verified, support_rate: sentences.length ? verified / sentences.length : null, queries };
}

/** Meaning-check items of a concordance draft (core/meaning.ts): every spoke's count as graph facts; sources = cited works, else every spoke's works. */
export function concordanceMeaningItems(pack: ConcordancePack, sentences: CheckedSentence[], start: number): MeaningItem[] {
  return sentences.map((s, i) => {
    const stars = pack.stars.filter((st) => s.path_ids.includes(st.id));
    const all = stars.flatMap((st) => st.spokes.flatMap((sp) => sp.works));
    const cited = all.filter((w) => s.work_ids.includes(w.id));
    const uniq = (ws: EvidenceWork[]) => ws.filter((w, k) => ws.findIndex((x) => x.id === w.id) === k);
    return {
      index: start + i, text: s.text,
      facts: stars.map((st) => `${st.b.name} is co-mentioned with ${st.spokes.map((sp) => `${sp.term.name} in ${sp.n} works (first in ${sp.first_year})`).join(", ")}; up to ${pack.year}.`),
      sources: uniq(cited.length ? cited : all),
    };
  });
}
