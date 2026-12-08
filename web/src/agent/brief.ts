// The verified brief in the browser. The LLM step calls the Claude API directly from the page with
// the user's own key (kept by the UI in localStorage, never bundled); every sentence is then
// replayed on the in-browser Relate store through the graph worker, exactly as in the CLI.
// Without a key, or when the API call fails, the deterministic brief is returned (also verified).
import Anthropic from "@anthropic-ai/sdk";
import { deterministicBrief, gatherPack, verifyBrief, type BriefCase, type BriefPack, type RunQuery, type VerifiedBrief } from "../../../core/brief.ts";
import { BRIEF_MODELS, draftBrief, type BriefModelName } from "../../../core/brief-model.ts";

export type { BriefCase, BriefPack, RunQuery, VerifiedBrief } from "../../../core/brief.ts";
export { BRIEF_MODELS } from "../../../core/brief-model.ts";

export type RunBriefOptions = {
  /** The user's Anthropic API key; null or "" gives the deterministic brief. */
  apiKey: string | null;
  model?: BriefModelName; // "haiku" (default, Claude Haiku 5.5) or "sonnet" (Claude Sonnet 5.5)
  /** The case manifest (id, title, a, c): needed to gather the pack when `pack` is not given. */
  caseInfo: BriefCase;
  year: number;
  /** Runs a named query in the graph worker and returns its rows (throw on a query error). */
  runQuery: RunQuery;
  /** Optional: a pack already gathered for this case and year. */
  pack?: BriefPack;
};

export type RunBriefResult = {
  source: "llm" | "deterministic";
  pack: BriefPack;
  /** Sentences with status "verified" or "struck" (+ reasons), support_rate, replay count. */
  brief: VerifiedBrief;
  /** Set for source "llm": the model that answered, tokens and cost in USD. */
  model: string | null;
  usage: { input_tokens: number; output_tokens: number; cost_usd: number } | null;
  /** Why the deterministic brief is shown, or a note about the LLM answer; null otherwise. */
  notice: string | null;
};

export async function runBrief(o: RunBriefOptions): Promise<RunBriefResult> {
  const pack = o.pack ?? (await gatherPack(o.caseInfo, o.year, o.runQuery));
  const fallback = async (notice: string): Promise<RunBriefResult> => ({
    source: "deterministic", pack, brief: await verifyBrief(deterministicBrief(pack), pack, o.runQuery), model: null, usage: null, notice,
  });
  if (!o.apiKey) return fallback("No API key: template brief written from the top paths.");
  const client = new Anthropic({ apiKey: o.apiKey, dangerouslyAllowBrowser: true });
  try {
    const d = await draftBrief(client, BRIEF_MODELS[o.model ?? "haiku"], pack);
    const usage = { input_tokens: d.input_tokens, output_tokens: d.output_tokens, cost_usd: d.cost_usd };
    if (!d.brief) return { ...(await fallback(`No LLM brief (${d.failure}): template brief shown.`)), model: d.model, usage };
    return {
      source: "llm", pack, brief: await verifyBrief(d.brief, pack, o.runQuery), model: d.model, usage,
      notice: d.dropped ? `${d.dropped} sentences beyond the limit of 6 were dropped.` : null,
    };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return fallback("The API key was refused: template brief shown.");
    if (e instanceof Anthropic.RateLimitError) return fallback("Rate limited by the API: template brief shown.");
    if (e instanceof Anthropic.APIError) return fallback(`API error ${e.status ?? ""}: template brief shown.`);
    throw e;
  }
}
