// npm run build:data [case-id ...]
// Fetch (or read from the data/raw cache) the OpenAlex literatures of each case (method v2,
// docs/specs/2026-12-08-swanson-protocol.md), build the full Relate store
// data/raw/<case>-full.rl (gitignored), the browser snapshot data/snapshots/<case>/ with
// replay.json, and the compact store data/<case>.rl built from the snapshot (same answers to
// the named queries for the ranked years; committed). replay.json keeps the frozen
// "replay-v1" block untouched and rewrites "replay-v2".
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CASES, RETRIEVAL, getCase } from "./cases.ts";
import { OpenAlexClient } from "./openalex.ts";
import type { Budget, RetrievalMethod } from "./corpus.ts";
import { buildCorpus, coverage } from "./corpus.ts";
import { buildGraphData, storeInputFromCorpus, writeStore } from "./graph.ts";
import { ensureTrees, loadTree } from "./meshtree.ts";
import { printReplay, replayCase } from "./replay.ts";
import { writeSnapshot } from "./snapshot.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const log = (s: string) => console.log(s);

// Flags: --method v2|v3 (retrieval method, default v2), --plan (cost plan from the cache only:
// no API key is loaded, nothing is fetched or written except data/swanson-<method>-plan.json).
const argv = process.argv.slice(2);
const flag = (name: string) => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, name === "--plan" ? 1 : 2)[name === "--plan" ? 0 : 1]; };
const method = (flag("--method") ?? "v2") as RetrievalMethod;
const planOnly = flag("--plan") !== null;
// --case-cap <usd>: per-case cost cap (protocol: estrogen / Alzheimer <= 0.25).
// --lane-cap <usd>: stop when this run would spend more than this (live key balance checked).
const caseCap = flag("--case-cap");
const laneCap = flag("--lane-cap");
if (!planOnly) { try { process.loadEnvFile(`${ROOT}.env`); } catch { /* no .env: cache-only build */ } }
const client = new OpenAlexClient({ cacheDir: `${ROOT}data/raw`, apiKey: planOnly ? undefined : process.env.OPENALEX_API_KEY, log });

const ids = argv;
const cases = ids.length ? ids.map(getCase) : CASES;
const t0 = Date.now();
// The $0.40 cap covers all cases: start from what earlier runs spent on cases not rebuilt now.
const budget: Budget = { bStepUsd: 0, capUsd: RETRIEVAL.bStepCapUsd };
for (const other of CASES.filter((x) => !cases.includes(x))) {
  const p = `${ROOT}data/snapshots/${other.id}/replay.json`;
  if (existsSync(p)) budget.bStepUsd += JSON.parse(readFileSync(p, "utf8"))["replay-v2"]?.b_step_cost_usd ?? 0;
}
const treePath = `${ROOT}data/mesh-tree.json`;
const plans: Record<string, unknown> = {};

for (const c of cases) {
  log(`\n# ${c.id} (${c.role})`);
  if (planOnly) {
    try {
      const { plan } = await buildCorpus(c, client, budget, log, { method, treePath, dryRun: true });
      plans[c.id] = plan;
    } catch (e: any) {
      plans[c.id] = { error: String(e.message).slice(0, 200) };
      log(`  [plan ${method}] not available from the cache: ${String(e.message).slice(0, 120)}`);
    }
    continue;
  }
  const guard = async (stage: string, estimateUsd: number) => {
    const live = await client.liveRemainingUsd();
    const spent = client.stats.costUsd;
    log(`  [guard] ${stage}: est. $${estimateUsd.toFixed(3)}, spent this run $${spent.toFixed(4)}, key balance $${live ?? "unknown"}`);
    if (live !== null && estimateUsd > live) throw new Error(`key balance $${live} < estimate $${estimateUsd.toFixed(3)} for ${stage}`);
    if (laneCap !== null && spent + estimateUsd > Number(laneCap)) throw new Error(`lane cap $${laneCap} would be exceeded at ${stage}`);
  };
  await guard("A, C, background literatures", 0);
  const corpus = await buildCorpus(c, client, budget, log, { method, treePath, guard, caseCapUsd: caseCap === null ? undefined : Number(caseCap) });
  const cov = coverage(corpus);
  log(`  works: ${corpus.works.length}; background works with MeSH <= ${c.cutoff_year}: ${corpus.background.n}`);
  for (const [lit, v] of Object.entries(cov)) {
    log(`  lit ${lit}: ${v.works} works, MeSH ${(100 * v.with_mesh / v.works).toFixed(1)}%, abstract ${(100 * v.with_abstract / v.works).toFixed(1)}%`);
  }
  const meshUis = new Set<string>();
  for (const w of corpus.works) for (const t of w.terms) if (t.startsWith("mesh:")) meshUis.add(t.slice(5));
  await ensureTrees([...meshUis], treePath, log);
  const g = buildGraphData(corpus, [c.a.id, c.c.id], loadTree(treePath));
  log(`  graph: ${g.terms.size} terms (${[...g.terms.values()].filter((t) => t.kind === "title").length} title), ${g.edges.length} co-occurrence pairs`);
  const storePath = `${ROOT}data/raw/${c.id}-full.rl`; // gitignored, too large to commit
  const t1 = Date.now();
  const { db, conn } = writeStore(storePath, storeInputFromCorpus(corpus, g));
  log(`  store written in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  const replay = replayCase(c, conn, g);
  printReplay(replay, log);
  const snapDir = `${ROOT}data/snapshots/${c.id}`;
  mkdirSync(snapDir, { recursive: true });
  const compactPath = `${ROOT}data/${c.id}.rl`;
  const snap = writeSnapshot(c, corpus, g, conn, snapDir, compactPath, log);
  const replayPath = `${snapDir}/replay.json`;
  const previous = existsSync(replayPath) ? JSON.parse(readFileSync(replayPath, "utf8")) : {};
  const out: Record<string, unknown> = {};
  if (previous["replay-v1"]) out["replay-v1"] = previous["replay-v1"];
  out["replay-v2"] = {
    ...replay,
    command: `npm run build:data -- ${c.id}  (or, from the committed store: npm run swanson -- ${c.id})`,
    coverage: cov,
    expanded_b: corpus.expanded,
    filters: corpus.filters,
    background: { works_with_mesh: corpus.background.n, years: corpus.background.years },
    // Cost of the first (uncached) fetch; a cached rebuild costs 0 and must not erase it.
    b_step_cost_usd: Math.max(Math.round(corpus.bStepCostUsd * 1e4) / 1e4, previous["replay-v2"]?.b_step_cost_usd ?? 0),
    snapshot_check: snap.check,
  };
  writeFileSync(replayPath, JSON.stringify(out, null, 2) + "\n");
  conn.close();
  db.close();
  log(`  full store ${(statSync(storePath).size / 1e6).toFixed(1)} MB (data/raw, not committed); compact store data/${c.id}.rl ${(statSync(compactPath).size / 1e6).toFixed(1)} MB`);
}

if (planOnly) {
  writeFileSync(`${ROOT}data/swanson-${method}-plan.json`, JSON.stringify({ method, command: `npm run build:data -- --method ${method} --plan`, note: "Estimated from cached first pages only; pages x $0.001 per search call.", cases: plans }, null, 2) + "\n");
}
log(`\nFull-B-literature step: $${budget.bStepUsd.toFixed(4)} of $${budget.capUsd} cap`);
log(`OpenAlex: ${client.stats.calls} calls, ${client.stats.cacheHits} cache hits, cost $${client.stats.costUsd.toFixed(4)} (this run); ${((Date.now() - t0) / 1000).toFixed(0)} s`);
