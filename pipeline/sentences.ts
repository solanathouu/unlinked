// Evidence sentences: for a work shown as evidence of an edge (x, y), the abstract sentence that
// mentions both terms (else one), with the character offsets of the matched terms.
// Shipped as Work.sentence and Work.sentence_terms; each sentence_terms entry is the string
// "<start>:<end>:<term id>" (offsets in the sentence, end exclusive), because Relate properties
// cannot hold maps.
import type { Seed } from "./terms.ts";
import { lemma, normalizeMeshName } from "./terms.ts";

export function reconstructAbstract(inv: Record<string, number[]> | null | undefined): string | null {
  if (!inv) return null;
  const words: string[] = [];
  for (const [w, positions] of Object.entries(inv)) for (const p of positions) words[p] = w;
  const text = words.filter((w) => w !== undefined).join(" ").trim();
  return text.length > 0 ? text : null;
}

export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9(\[])/).map((s) => s.trim()).filter((s) => s.length > 0);
}

export type Span = { id: string; start: number; end: number };
export type Matcher = (sentence: string) => [number, number] | null;

/** Matcher for a term: the seed's title pattern, or its normalized phrase on lemmatized tokens. */
export function termMatcher(term: { id: string; name: string }, seeds: Seed[]): Matcher {
  const seed = seeds.find((s) => s.id === term.id);
  if (seed) {
    const re = new RegExp(seed.titlePattern.source, seed.titlePattern.flags.replace("g", ""));
    return (s) => {
      const m = re.exec(s);
      return m ? [m.index, m.index + m[0].length] : null;
    };
  }
  const phrase = (term.id.startsWith("title:") ? term.name : normalizeMeshName(term.name)).split(" ").filter(Boolean);
  return (s) => {
    if (phrase.length === 0) return null;
    const toks: { t: string; start: number; end: number }[] = [];
    for (const m of s.matchAll(/[A-Za-z0-9]+/g)) toks.push({ t: lemma(m[0].toLowerCase()), start: m.index!, end: m.index! + m[0].length });
    for (let i = 0; i + phrase.length <= toks.length; i++) {
      let ok = true;
      for (let k = 0; k < phrase.length; k++) if (toks[i + k].t !== phrase[k]) { ok = false; break; }
      if (ok) return [toks[i].start, toks[i + phrase.length - 1].end];
    }
    return null;
  };
}

/**
 * Best sentence of an abstract for the edges a work supports: a sentence matching both terms of
 * one edge beats one matching a single term; ties go to more matched terms, then the earliest.
 */
export function bestSentence(abstract: string | null, edges: [string, string][], matchers: Map<string, Matcher>): { sentence: string; spans: Span[] } | null {
  if (!abstract || edges.length === 0) return null;
  let best: { sentence: string; spans: Span[]; key: [number, number] } | null = null;
  for (const sentence of splitSentences(abstract)) {
    const spans: Span[] = [];
    const ids = new Set(edges.flat());
    for (const id of ids) {
      const hit = matchers.get(id)?.(sentence);
      if (hit) spans.push({ id, start: hit[0], end: hit[1] });
    }
    if (spans.length === 0) continue;
    const found = new Set(spans.map((s) => s.id));
    const both = edges.some(([x, y]) => found.has(x) && found.has(y)) ? 2 : 1;
    const key: [number, number] = [both, spans.length];
    if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && key[1] > best.key[1])) {
      best = { sentence, spans: spans.sort((a, b) => a.start - b.start), key };
    }
  }
  return best ? { sentence: best.sentence, spans: best.spans } : null;
}

export function encodeSpans(spans: Span[]): string[] {
  return spans.map((s) => `${s.start}:${s.end}:${s.id}`);
}
