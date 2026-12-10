// The critic's meaning check, measured as its protocol says (docs/specs/2026-12-10-meaning-check-protocol.md):
//   node eval/meaning-check.ts
// 1. the 12 stress questions (same list as scripts/stress-agents.ts), live, default method, meaning check on;
// 2. every judged sentence judged a second time, same prompt and model (stability);
// 3. the sentences of the recorded examples (data/traces/), judged once from their recorded drafts.
// Writes eval/results/meaning-check.json. Failures are kept, not retried.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { runAgents } from "../core/agents.ts";
import type { AgentEvent, Trace } from "../core/agent-events.ts";
import { costUsd } from "../core/brief-model.ts";
import { judgeMeaning, meaningItems, type Meaning } from "../core/meaning.ts";
import type { BriefPack, CheckedSentence } from "../core/brief.ts";
import { nodeAgentDeps } from "../scripts/node-agent-deps.ts";
import { ROOT } from "../pipeline/store.ts";

// Same questions as scripts/stress-agents.ts (importing that file would run it).
const QUESTIONS = [
  "Could magnesium deficiency be involved in migraine?", "What links estrogen to Alzheimer's disease?",
  "Why might gut bacteria influence Parkinson's disease?", "Can exercise reduce the symptoms of depression?",
  "What could make lithium-ion batteries safer?", "Can urban trees reduce heat waves in cities?",
  "How can machine learning help predict earthquakes?", "How could microplastics affect soil fertility?",
  "fish oil", "Comment réduire l'empreinte carbone du ciment ?", "What is the meaning of life?",
  "Is there a link between blockchain and quantum gravity?",
];
const MODEL = "claude-haiku-5-5";

type Draft = { pack: BriefPack; sentences: CheckedSentence[] };
const draftsOf = (events: AgentEvent[]): Draft[] => events.flatMap((e) => (e.type === "draft" ? [{ pack: e.pack, sentences: e.brief.sentences.map((s) => ({ ...s, status: "verified" as const, reasons: [] })) }] : []));

let spent = 0;
function metered() {
  const deps = nodeAgentDeps();
  const create = deps.llm!.messages.create.bind(deps.llm!.messages);
  (deps.llm!.messages as any).create = async (...a: any[]) => {
    const res: any = await (create as any)(...a);
    const u = res.usage;
    spent += costUsd(res.model, u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), u.output_tokens);
    return res;
  };
  return deps;
}

const questions: Record<string, unknown>[] = [];
const pairs: { first: Meaning | null; second: Meaning | null }[] = [];
for (const q of QUESTIONS) {
  const deps = metered();
  const events: AgentEvent[] = [];
  const t0 = Date.now();
  let error: string | null = null;
  try { await runAgents(q, deps, (e) => events.push(e)); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  const answer = events.find((e) => e.type === "answer") as Extract<AgentEvent, { type: "answer" }> | undefined;
  const first = (answer?.sentences ?? []).map((s) => s.meaning ?? null);
  let second: (Meaning | null)[] = [];
  if (answer) {
    const items = meaningItems(draftsOf(events));
    second = (await judgeMeaning(deps.llm!, MODEL, q, items).catch(() => ({ verdicts: items.map(() => null) }))).verdicts;
    first.forEach((m, i) => pairs.push({ first: m, second: second[i] ?? null }));
  }
  questions.push({
    question: q, ok: !!answer, error, seconds: Math.round((Date.now() - t0) / 100) / 10,
    sentences: (answer?.sentences ?? []).map((s, i) => ({ text: s.text, status: s.status, reasons: s.reasons, meaning: s.meaning ?? null, second_pass: second[i] ?? null })),
  });
  console.log(`${answer ? "OK " : "ERR"} ${q}  ${answer ? first.map((m) => m?.verdict[0] ?? "-").join("") + " / " + second.map((m) => m?.verdict[0] ?? "-").join("") : error}`);
}

// the recorded examples, judged once from their drafts
const traces: Record<string, unknown>[] = [];
for (const slug of readdirSync(`${ROOT}data/traces`)) {
  const trace: Trace = JSON.parse(readFileSync(`${ROOT}data/traces/${slug}/trace.json`, "utf8"));
  const items = meaningItems(draftsOf(trace.events));
  const r = await judgeMeaning(metered().llm!, MODEL, trace.question, items).catch(() => ({ verdicts: items.map(() => null) }));
  traces.push({ slug, question: trace.question, sentences: items.map((it, i) => ({ text: it.text, sources: it.sources.map((w) => `${w.id} ${w.year} ${w.title}`), meaning: r.verdicts[i] ?? null })) });
  console.log(`trace ${slug}: ${r.verdicts.map((m) => m?.verdict[0] ?? "-").join("")}`);
}

const judged = pairs.filter((p) => p.first && p.second);
const agree = judged.filter((p) => p.first!.verdict === p.second!.verdict).length;
const all = questions.flatMap((q: any) => q.sentences) as { text: string; meaning: Meaning | null; second_pass: Meaning | null }[];
const count = (v: string) => all.filter((s) => s.meaning?.verdict === v).length;
const contraEither = judged.filter((p) => p.first!.verdict === "contradicted" || p.second!.verdict === "contradicted").length;
const contraBoth = judged.filter((p) => p.first!.verdict === "contradicted" && p.second!.verdict === "contradicted").length;
const agreement = judged.length ? Math.round((agree / judged.length) * 1000) / 1000 : null;
const out = {
  about: "The critic's meaning check (supported, contradicted, not addressed against each sentence's own sources), measured as its protocol says: docs/specs/2026-12-10-meaning-check-protocol.md. No ground truth: distribution, stability across two independent passes, and every strike listed.",
  command: "node eval/meaning-check.ts", model: MODEL, run_at: new Date().toISOString(),
  questions_answered: questions.filter((q: any) => q.ok).length, questions: questions.length,
  sentences: all.length, judged: all.filter((s) => s.meaning).length,
  supported: count("supported"), contradicted: count("contradicted"), not_addressed: count("not_addressed"),
  struck_by_meaning: all.filter((s: any) => s.reasons?.some((r: string) => r.startsWith("contradicted by its source"))).length,
  stability: { judged_twice: judged.length, same_verdict: agree, agreement, contradicted_in_either_pass: contraEither, contradicted_in_both: contraBoth },
  adoption: { rule: "contradicted sentences are struck by default if the two passes agree on at least 80% of the stress-set sentences", met: agreement !== null && agreement >= 0.8 },
  contradicted_sentences: all.filter((s) => s.meaning?.verdict === "contradicted").map((s) => ({ text: s.text, reason: s.meaning!.reason, works: s.meaning!.workIds, second_pass: s.second_pass?.verdict ?? null })),
  llm_cost_usd: Math.round(spent * 1e5) / 1e5,
  results: questions, recorded_examples: traces,
};
writeFileSync(`${ROOT}eval/results/meaning-check.json`, JSON.stringify(out, null, 2) + "\n");
console.log(`\n${out.questions_answered}/${out.questions} answered; ${out.judged}/${out.sentences} judged: ${out.supported} supported, ${out.contradicted} contradicted, ${out.not_addressed} not addressed; agreement ${agreement} over ${judged.length}; contradicted in either pass ${contraEither}, both ${contraBoth}; LLM ${out.llm_cost_usd} USD`);
