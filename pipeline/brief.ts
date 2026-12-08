// `brief <case> [year] [--model haiku|sonnet]`: the verified brief from the command line.
// The pack and the verification run on the Relate store through the same named queries as the
// browser; the LLM step needs ANTHROPIC_API_KEY (environment, or .env at the repo root). Without a
// key it prints the deterministic brief, verified the same way, and exits 0.
import { existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { deterministicBrief, gatherPack, verifyBrief, type BriefCase, type BriefPack, type RunQuery, type VerifiedBrief } from "../core/brief.ts";
import { BRIEF_MODELS, draftBrief, type BriefModelName, type DraftResult } from "../core/brief-model.ts";
import { runQuery } from "./discovery.ts";
import { ROOT } from "./store.ts";

/** Loads .env from the repo root when present (the key is never printed). True when a key is available. */
export function loadApiKey(): boolean {
  if (!process.env.ANTHROPIC_API_KEY && existsSync(`${ROOT}.env`)) process.loadEnvFile(`${ROOT}.env`);
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function parseBriefArgs(args: string[]): { caseId: string; year: number | null; model: BriefModelName } {
  let model: BriefModelName = "haiku";
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--model") {
      const m = args[++i];
      if (m !== "haiku" && m !== "sonnet") throw new Error(`--model must be haiku or sonnet, got ${m}`);
      model = m;
    } else rest.push(args[i]);
  }
  if (!rest[0]) throw new Error("usage: brief <case> [year] [--model haiku|sonnet]");
  return { caseId: rest[0], year: rest[1] ? Number(rest[1]) : null, model };
}

export const storeRunQuery = (conn: any): RunQuery => (name, params) => runQuery(conn, name, params);

export function printVerified(pack: BriefPack, v: VerifiedBrief) {
  for (const s of v.sentences) {
    if (s.status === "verified") console.log(`  ✓ ${s.text}`);
    else console.log(`  ✗ [struck] ${s.text}\n      why: ${s.reasons.join("; ")}`);
    console.log(`      cites ${s.path_ids.join(", ") || "no path"}${s.work_ids.length ? `; works ${s.work_ids.join(", ")}` : ""}`);
  }
  const rate = v.support_rate === null ? "n/a" : `${(100 * v.support_rate).toFixed(0)}%`;
  console.log(`Support: ${v.verified} of ${v.sentences.length} sentences verified (${rate}); struck sentences are shown struck, never as facts. ${v.queries} named-query replays.`);
  console.log(`Paths in the evidence pack (as of ${pack.year}):`);
  for (const p of pack.paths) {
    console.log(`  ${p.id}: ${pack.a.name} -[${p.n_ab} works since ${p.first_year_ab}]- ${p.b.name} -[${p.n_bc} works since ${p.first_year_bc}]- ${pack.c.name}`);
  }
}

/** Runs the whole brief for one case on an open store connection; prints it. */
export async function briefCommand(conn: any, c: BriefCase & { cutoff_year: number }, year: number | null, model: BriefModelName) {
  const y = year ?? c.cutoff_year;
  const rq = storeRunQuery(conn);
  const pack = await gatherPack(c, y, rq);
  console.log(`\n== Brief: ${c.title}, the literature up to 31 Dec ${y}, ${pack.paths.length} top bridges (closed discovery)`);
  if (!loadApiKey()) {
    console.log("No ANTHROPIC_API_KEY (environment or .env): showing the deterministic brief, written from the top paths and verified the same way.");
    console.log("For the LLM brief: export ANTHROPIC_API_KEY=... and run the command again.\n");
    printVerified(pack, await verifyBrief(deterministicBrief(pack), pack, rq));
    return;
  }
  const id = BRIEF_MODELS[model];
  let d: DraftResult;
  try {
    d = await draftBrief(new Anthropic(), id, pack);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) console.log("The API key was refused (401).");
    else if (e instanceof Anthropic.RateLimitError) console.log("Rate limited (429): try again in a minute.");
    else if (e instanceof Anthropic.APIError) console.log(`API error ${e.status}: ${e.message}`);
    else throw e;
    console.log("Showing the deterministic brief instead.\n");
    printVerified(pack, await verifyBrief(deterministicBrief(pack), pack, rq));
    return;
  }
  console.log(`Model ${d.model}${d.model !== id ? ` (fallback from ${id})` : ""}: ${d.input_tokens} input + ${d.output_tokens} output tokens, $${d.cost_usd.toFixed(5)}.\n`);
  if (!d.brief) {
    console.log(`No brief: ${d.failure}. Showing the deterministic brief instead.\n`);
    printVerified(pack, await verifyBrief(deterministicBrief(pack), pack, rq));
    return;
  }
  if (d.dropped) console.log(`(${d.dropped} sentences beyond the limit of 6 were dropped)`);
  printVerified(pack, await verifyBrief(d.brief, pack, rq));
}
