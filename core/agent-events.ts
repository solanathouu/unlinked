// The contract between the agents (core/agents.ts, run by web/src/agent/orchestrator.ts) and what the page draws
// (agent panel, 3D graph, answer). Every event is something an agent really did: a live run emits
// them as it works; a recorded run (data/traces/*.json) is the same list, replayed in order, and its
// Relate queries are executed again on the replayed store, so the numbers on screen are real.

import type { Brief, BriefPack } from "./brief.ts";
import type { ConcordancePack } from "./concordance.ts";
import type { Meaning, MeaningVerdict } from "./meaning.ts";

export type AgentName = "planner" | "researcher" | "analyst" | "critic" | "writer";

/** One literature the planner asked for. `index` is its colour (ink) on the page, in order. */
export type Literature = {
  index: number;
  /** OpenAlex search text (title and abstract). */
  topic: string;
  /** Short label for the page. */
  label: string;
  /** Why the planner wants it, one sentence. */
  why: string;
};

export type WorkDot = { id: string; year: number; title: string };

/** One literature a concordance meets (docs/specs/2026-12-10-multi-literature-protocol.md). */
export type Spoke = {
  /** Literature index (its colour). */
  lit: number;
  /** The controlled term that stands for the literature. */
  term: { id: string; name: string };
  /** Works co-mentioning the literature and the bridge, up to the cutoff year, and the first of them. */
  n: number;
  first_year: number;
};

export type LeadPath = {
  /** L1, L2... for a pair, K1, K2... for a concordance, as cited by the answer's sentences. */
  pathId: string;
  /** "concordance": one bridge met by 3 or 4 literatures, listed in `spokes`; the pair fields below then hold
   *  its first two spokes (a real part of it, for a page that only draws pairs). Absent on pairs. */
  kind?: "pair" | "concordance";
  spokes?: Spoke[];
  /** Literature indexes of the two ends. */
  from: number;
  to: number;
  /** Controlled terms that stand for the two literatures in the graph. */
  a: { id: string; name: string };
  c: { id: string; name: string };
  bridge: { id: string; name: string };
  /** Works co-mentioning A and B, and B and C, up to the cutoff year (graph counts). */
  n_ab: number;
  n_bc: number;
  /** Evidence works behind the two edges (ids of WorkDots when they were fetched). */
  works: string[];
};

export type AgentEvent =
  | { type: "run:start"; question: string; mode: "live" | "replay"; model: string | null; at: string }
  | { type: "agent:start"; agent: AgentName }
  | { type: "agent:status"; agent: AgentName; text: string }
  | { type: "agent:done"; agent: AgentName; text: string }
  | { type: "plan"; literatures: Literature[]; year: number; termSource: "keywords" | "mesh"; rationale: string }
  | { type: "fetch:page"; lit: number; page: number; works: WorkDot[]; total: number | null; calls: number; costUsd: number }
  | { type: "store:ready"; counts: { works: number; terms: number; mentions: number; co_occurs: number }; concepts: { lit: number; id: string; name: string }[] }
  | { type: "query:start"; id: string; agent: AgentName; name: string; params: Record<string, unknown>; cypher: string }
  | { type: "query:rows"; id: string; rows: Record<string, unknown>[]; ms: number }
  | { type: "path:highlight"; path: LeadPath }
  /** The writer's draft over one pair of literatures (the critic replays it; replay mode re-verifies it live). */
  | { type: "draft"; pair: number; from: number; to: number; pack: BriefPack; brief: Brief; pathIds: Record<string, string>; model: string | null; costUsd: number }
  /** The writer's draft over the concordances (3 or 4 literatures); replay re-verifies it live, like the pairs' drafts.
   *  Its sentences come first in the answer. */
  | { type: "draft:concordance"; pack: ConcordancePack; brief: Brief; pathIds: Record<string, string>; model: string | null; costUsd: number }
  /** The critic's meaning check of sentence `index` against its own sources (LLM, recorded; docs/specs/2026-12-10-meaning-check-protocol.md).
   *  Emitted just before that sentence's claim:verified or claim:struck. Replays show the recorded verdict. */
  | { type: "claim:meaning"; index: number; text: string; verdict: MeaningVerdict; reason: string; workIds: string[] }
  | { type: "claim:verified"; index: number; text: string; pathIds: string[] }
  | { type: "claim:struck"; index: number; text: string; pathIds: string[]; reasons: string[] }
  | { type: "answer"; sentences: { text: string; pathIds: string[]; status: "verified" | "struck"; reasons: string[]; meaning?: Meaning }[]; paths: LeadPath[]; notice: string | null; costUsd: number }
  | { type: "error"; agent: AgentName | null; message: string };

/** A recorded run: what replay mode plays back (keyless). */
export type Trace = {
  version: 1;
  question: string;
  recorded_at: string;
  model: string | null;
  /** Milliseconds since the run started, one per event. */
  times: number[];
  events: AgentEvent[];
};

export type Listener = (e: AgentEvent) => void;

/** A minimal event bus: the orchestrator emits, the panel, the 3D scene and the answer listen. */
export class Bus {
  private ls = new Set<Listener>();
  readonly log: { t: number; e: AgentEvent }[] = [];
  private t0 = performance.now();
  on(f: Listener) { this.ls.add(f); return () => this.ls.delete(f); }
  emit(e: AgentEvent) {
    this.log.push({ t: Math.round(performance.now() - this.t0), e });
    for (const f of this.ls) f(e);
  }
  reset() { this.log.length = 0; this.t0 = performance.now(); }
}
