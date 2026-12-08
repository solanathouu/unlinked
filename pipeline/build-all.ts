// npm run build:data [case-id ...]
// Fetch (or read from the data/raw cache) the OpenAlex literatures of each case, build the
// full Relate store data/raw/<case>-full.rl (gitignored), the browser snapshot
// data/snapshots/<case>/ with replay.json, and the compact store data/<case>.rl built from the
// snapshot (same answers to the named queries for the ranked years; committed).
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CASES, getCase } from "./cases.ts";
import { OpenAlexClient } from "./openalex.ts";
import { buildCorpus, coverage, fetchBackground } from "./corpus.ts";
import { buildGraphData, storeInputFromCorpus, writeStore } from "./graph.ts";
import { printReplay, replayCase } from "./replay.ts";
import { writeSnapshot } from "./snapshot.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const log = (s: string) => console.log(s);

try { process.loadEnvFile(`${ROOT}.env`); } catch { /* no .env: cache-only build */ }
const client = new OpenAlexClient({ cacheDir: `${ROOT}data/raw`, apiKey: process.env.OPENALEX_API_KEY, log });

const ids = process.argv.slice(2);
const cases = ids.length ? ids.map(getCase) : CASES;
const t0 = Date.now();
log("background sample...");
const bg = await fetchBackground(client);
log(`  ${bg.length} background works`);

for (const c of cases) {
  log(`\n# ${c.id}`);
  const corpus = await buildCorpus(c, client, bg, log);
  const cov = coverage(corpus);
  log(`  works: ${corpus.works.length}; background works with MeSH <= ${c.cutoff_year}: ${corpus.background.n}`);
  for (const [lit, v] of Object.entries(cov)) {
    log(`  lit ${lit}: ${v.works} works, MeSH ${(100 * v.with_mesh / v.works).toFixed(1)}%, abstract ${(100 * v.with_abstract / v.works).toFixed(1)}%`);
  }
  const g = buildGraphData(corpus, [c.a.id, c.c.id]);
  log(`  graph: ${g.terms.size} terms, ${g.edges.length} co-occurrence pairs`);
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
  writeFileSync(`${snapDir}/replay.json`, JSON.stringify({
    ...replay,
    command: `npm run build:data -- ${c.id}  (or, from the committed store: npm run swanson -- ${c.id})`,
    coverage: cov,
    expanded_b: corpus.expanded,
    filters: corpus.filters,
    background: { works_with_mesh: corpus.background.n, years: corpus.background.years },
    snapshot_check: snap.check,
  }, null, 2) + "\n");
  conn.close();
  db.close();
  log(`  full store ${(statSync(storePath).size / 1e6).toFixed(1)} MB (data/raw, not committed); compact store data/${c.id}.rl ${(statSync(compactPath).size / 1e6).toFixed(1)} MB`);
}

log(`\nOpenAlex: ${client.stats.calls} calls, ${client.stats.cacheHits} cache hits, cost $${client.stats.costUsd.toFixed(4)} (this run); ${((Date.now() - t0) / 1000).toFixed(0)} s`);
