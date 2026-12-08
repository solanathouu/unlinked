// The LLM step of the brief: one Messages API request with structured outputs (JSON schema),
// shared by the CLI (Node) and the browser module (web/src/agent/brief.ts). The client is passed
// in, so this file holds no key and does no I/O of its own.
// Default model: Claude Haiku 5.5 (cheap first, measured in eval/brief.ts); option: Claude Sonnet 5.5,
// sent with the server-side refusal fallback (fallbacks: "default").
import type Anthropic from "@anthropic-ai/sdk";
import { BRIEF_SYSTEM, briefSchema, parseBrief, renderPack, type Brief, type BriefPack } from "./brief.ts";

export const BRIEF_MODELS = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5" } as const;
export type BriefModelName = keyof typeof BRIEF_MODELS;

/** USD per million tokens (Anthropic first-party rates; Haiku 5.5 rate for prompts up to 100K tokens). */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
};

export type DraftResult = {
  brief: Brief | null;
  /** Why there is no brief: refusal, max_tokens, or unparsable JSON. */
  failure: string | null;
  dropped: number;
  stop_reason: string | null;
  model: string; // the model that answered (differs from the request when a fallback ran)
  input_tokens: number; output_tokens: number; cost_usd: number;
};

const MAX_TOKENS = 8000;

export function costUsd(model: string, input: number, output: number): number {
  const p = PRICES[model];
  if (!p) throw new Error(`no price for ${model}`);
  return (input * p.input + output * p.output) / 1e6;
}

/** Asks the model for a brief over the pack. Never throws on a refusal or a cut answer: reports it in `failure`. */
export async function draftBrief(client: Anthropic, model: string, pack: BriefPack): Promise<DraftResult> {
  const common = {
    model,
    max_tokens: MAX_TOKENS,
    system: BRIEF_SYSTEM,
    messages: [{ role: "user" as const, content: renderPack(pack) }],
    output_config: { effort: "medium" as const, format: { type: "json_schema" as const, schema: briefSchema(pack) } },
  };
  const res = model === BRIEF_MODELS.sonnet
    ? await client.beta.messages.create({ ...common, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(common);
  const input_tokens = res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0);
  const output_tokens = res.usage.output_tokens;
  const base = { dropped: 0, stop_reason: res.stop_reason, model: res.model, input_tokens, output_tokens, cost_usd: costUsd(res.model, input_tokens, output_tokens) };
  if (res.stop_reason === "refusal") {
    return { ...base, brief: null, failure: `refusal${res.stop_details?.category ? ` (${res.stop_details.category})` : ""}` };
  }
  if (res.stop_reason === "max_tokens") return { ...base, brief: null, failure: "max_tokens: the answer was cut" };
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    const { brief, dropped } = parseBrief(text);
    return { ...base, brief, dropped, failure: null };
  } catch (e: any) {
    return { ...base, brief: null, failure: `unparsable answer: ${e.message}` };
  }
}
