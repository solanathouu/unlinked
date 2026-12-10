// The critic's meaning check (docs/specs/2026-12-10-meaning-check-protocol.md): after the mechanical replay
// (core/brief.ts verifyBrief), one LLM call judges every sentence of an answer against its own sources, the
// works it cites (else the evidence works of its cited paths) and its paths' counts:
// supported, contradicted (a source states the opposite, direction of an effect included) or not addressed.
// A contradicted sentence is struck (MEANING_STRIKES). Recorded runs keep the verdicts (claim:meaning events).
import type Anthropic from "@anthropic-ai/sdk";
import type { BriefPack, CheckedSentence, EvidenceWork } from "./brief.ts";
import { costUsd } from "./brief-model.ts";

export type MeaningVerdict = "supported" | "contradicted" | "not_addressed";
export type Meaning = { verdict: MeaningVerdict; reason: string; workIds: string[] };

/** Whether a contradicted sentence is struck. The protocol's rule (two passes agree on >= 80% of the stress-set
 *  verdicts) was not met: 0.796 (eval/results/meaning-check.json), so verdicts are shown and strike nothing. */
export const MEANING_STRIKES = false;

export type MeaningItem = { index: number; text: string; facts: string[]; sources: EvidenceWork[] };

/** The sources of each sentence: its cited works, else the evidence works of its cited paths, and the paths' counts. */
export function meaningItems(drafts: { pack: BriefPack; sentences: CheckedSentence[] }[]): MeaningItem[] {
  const items: MeaningItem[] = [];
  for (const d of drafts) {
    const { a, c, year } = d.pack;
    for (const s of d.sentences) {
      const paths = d.pack.paths.filter((p) => s.path_ids.includes(p.id));
      const all = paths.flatMap((p) => [...p.works_ab, ...p.works_bc]);
      const cited = all.filter((w) => s.work_ids.includes(w.id));
      const uniq = (ws: EvidenceWork[]) => ws.filter((w, i) => ws.findIndex((x) => x.id === w.id) === i);
      items.push({
        index: items.length, text: s.text,
        facts: paths.map((p) => `${a.name} and ${p.b.name} are co-mentioned in ${p.n_ab} works (first in ${p.first_year_ab}); ${p.b.name} and ${c.name} in ${p.n_bc} works (first in ${p.first_year_bc}); up to ${year}.`),
        sources: uniq(cited.length ? cited : all),
      });
    }
  }
  return items;
}

export const MEANING_SYSTEM = `You check the sentences of an answer against their own sources: scientific works (title, and an abstract sentence when there is one) and counts from a co-mention graph. For each numbered sentence give a verdict:
- supported: its sources state it or directly imply it.
- contradicted: a source states the opposite, including the direction of an effect (the sentence says X could help, raise or protect, while a source reports that X lowers, worsens or blocks the very thing the sentence relies on).
- not_addressed: its sources neither support nor contradict it.
Counts of co-mentioning works support only statements about co-mention, never a causal claim. A sentence presented as a hypothesis is not_addressed unless a source contradicts it. A source supports a sentence only if it is about the concepts the sentence links; a work on another subject that shares a word or a molecule with it does not support it (not_addressed). Judge only from the sources given, not from your own knowledge. reason: one short plain sentence. work_ids: the source works you relied on, from that sentence's sources (empty if none).`;

const SCHEMA = {
  type: "object",
  properties: {
    verdicts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          verdict: { type: "string", enum: ["supported", "contradicted", "not_addressed"] },
          reason: { type: "string" },
          work_ids: { type: "array", items: { type: "string" } },
        },
        required: ["index", "verdict", "reason", "work_ids"], additionalProperties: false,
      },
    },
  },
  required: ["verdicts"], additionalProperties: false,
};

export function renderMeaning(question: string, items: MeaningItem[]): string {
  const work = (w: EvidenceWork) => `    [${w.id}] ${w.year}, "${w.title}"${w.sentence ? `; sentence: "${w.sentence}"` : ""}`;
  return [`The question: ${question}`, "", ...items.flatMap((it) => [
    `Sentence ${it.index}: ${it.text}`,
    "  Graph counts:", ...it.facts.map((f) => `    ${f}`),
    "  Sources:", ...(it.sources.length ? it.sources.map(work) : ["    (none)"]),
    "",
  ]), "Return one verdict per sentence as JSON."].join("\n");
}

/** Parses the verdicts; a sentence the model skipped, or an unknown verdict, gets no verdict (never a strike). */
export function parseMeaning(text: string, items: MeaningItem[]): (Meaning | null)[] {
  const out: (Meaning | null)[] = items.map(() => null);
  let j: any;
  try { j = JSON.parse(text); } catch { return out; }
  for (const v of j?.verdicts ?? []) {
    const i = Number(v.index);
    if (!Number.isInteger(i) || i < 0 || i >= items.length || out[i]) continue;
    if (!["supported", "contradicted", "not_addressed"].includes(v.verdict)) continue;
    const ids = new Set(items[i].sources.map((w) => w.id));
    out[i] = { verdict: v.verdict, reason: String(v.reason ?? "").trim(), workIds: (v.work_ids ?? []).map(String).filter((id: string) => ids.has(id)) };
  }
  return out;
}

export async function judgeMeaning(llm: Anthropic, model: string, question: string, items: MeaningItem[]): Promise<{ verdicts: (Meaning | null)[]; cost: number; model: string | null }> {
  if (!items.length) return { verdicts: [], cost: 0, model: null };
  const res = await llm.messages.create({
    model, max_tokens: 3000, system: MEANING_SYSTEM,
    messages: [{ role: "user", content: renderMeaning(question, items) }],
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
  } as any) as any;
  const u = res.usage;
  const cost = costUsd(res.model, u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), u.output_tokens);
  if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return { verdicts: items.map(() => null), cost, model: res.model };
  const text = res.content.flatMap((b: any) => (b.type === "text" ? [b.text] : [])).join("");
  return { verdicts: parseMeaning(text, items), cost, model: res.model };
}

/** The reason shown on a struck sentence. */
export const contradictionReason = (m: Meaning) => `contradicted by its source${m.workIds.length ? ` (${m.workIds.join(", ")})` : ""}: ${m.reason}`;
