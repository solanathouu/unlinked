// Vite config for the site (root = web/, served under /unlinked/ on GitHub Pages).
// Pages: the agents demo (index.html), the proof of the method (proof/index.html), the Swanson scroll story (story/index.html), the app
// (app/index.html), and ask/index.html, which redirects to the home page (old links).
// The "unlinked-data" plugin publishes, with the site:
//   snapshots/<case>/*       data/snapshots/<case>/ (manifest, nodes, rels, rankings, replay; no embeddings)
//   queries/<name>.cypher    queries/*.cypher, the same files the CLI and the MCP server run
//   eval/scoreboard.json     eval/results/scoreboard.json
//   img/*.webp               docs/design/images/web/b-*.webp (direction B plates and paper), r-*.webp (Riso agents and scene)
//   traces/<slug>/*          data/traces/<slug>/{trace.json,nodes.jsonl,rels.jsonl} (recorded agent runs)
//   traces.json              [{ slug, question }] from those traces
//   cases.json               [{ id, title, subtitle, base }]
//   queries.json             { name: url }
//   landing.json             the hero case reduced to what the landing draws (see landingData below)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { CASES } from "../pipeline/cases.ts";
import { exampleHtml, exampleRank } from "./src/examples.ts";

const web = dirname(fileURLToPath(import.meta.url));
const repo = resolve(web, "..");
const snapshotsDir = join(repo, "data", "snapshots");
const queriesDir = join(repo, "queries");
const scoreboard = join(repo, "eval", "results", "scoreboard.json");
const imagesDir = join(repo, "docs", "design", "images", "web");
const swansonSummary = join(repo, "data", "swanson-v2-summary.json");
const meshCategories = join(repo, "data", "mesh-categories.json");
const tracesDir = join(repo, "data", "traces");
const TRACE_FILES = ["trace.json", "nodes.jsonl", "rels.jsonl"];
const HERO_CASE = "raynaud-fish-oil";
const SNAPSHOT_FILES = ["manifest.json", "nodes.jsonl", "rels.jsonl", "rankings.json", "replay.json"];
const relateVersion = JSON.parse(readFileSync(join(repo, "node_modules", "@relate", "relate-wasm", "package.json"), "utf8")).version;

type Case = { id: string; title: string; subtitle: string; base: string };
const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const jsonl = (p: string) => readFileSync(p, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

function caseDirs(): string[] {
  if (!existsSync(snapshotsDir)) return [];
  return readdirSync(snapshotsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(snapshotsDir, d.name, "manifest.json")))
    .map((d) => d.name);
}

/** Recorded agent runs (data/traces/<slug>/trace.json): [{ slug, question }], replayed keyless by /ask/. */
function traceDirs(): string[] {
  if (!existsSync(tracesDir)) return [];
  return readdirSync(tracesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(tracesDir, d.name, "trace.json")))
    .map((d) => d.name)
    .sort();
}
const tracesIndex = () => traceDirs().map((slug) => ({ slug, question: String(readJson(join(tracesDir, slug, "trace.json")).question ?? slug) }));

function casesIndex(): Case[] {
  const cases = caseDirs().map((dir) => {
    const m = readJson(join(snapshotsDir, dir, "manifest.json"));
    return { id: String(m.id ?? dir), title: String(m.title ?? dir), subtitle: String(m.subtitle ?? ""), base: `snapshots/${dir}/` };
  });
  // The hero case first, then by id.
  return cases.sort((a, b) => (a.id === HERO_CASE ? -1 : b.id === HERO_CASE ? 1 : a.id.localeCompare(b.id)));
}

const cypherNames = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".cypher")).map((f) => f.slice(0, -".cypher".length)) : [];

function queriesIndex(): Record<string, string> {
  return Object.fromEntries(cypherNames(queriesDir).map((n) => [n, `queries/${n}.cypher`]));
}

/**
 * Everything the landing draws, read from the hero snapshot and the scoreboard. Nothing is typed by hand:
 * counts per year come from Term.years, bridge ranks from replay.json (frozen method), counts and first
 * shared years from rankings.json and rels.jsonl, the pair score from rankings.json pair_by_year.
 */
function landingData() {
  const dir = join(snapshotsDir, HERO_CASE);
  const m = readJson(join(dir, "manifest.json"));
  const rankings = readJson(join(dir, "rankings.json"));
  const replayAll = readJson(join(dir, "replay.json"));
  const replay = replayAll["replay-v2"] ?? replayAll[Object.keys(replayAll).pop()!];
  const frozen = replay.frozen?.name ?? "v2c";
  const variant = replay.variants[frozen];
  const nodes = jsonl(join(dir, "nodes.jsonl"));
  const rels = jsonl(join(dir, "rels.jsonl"));
  const term = new Map(nodes.filter((n) => n.label === "Term").map((n) => [n.id, n]));
  const co = new Map<string, any>();
  for (const r of rels) if (r.type === "CO_OCCURS") co.set([r.from, r.to].sort().join("|"), r);
  const edge = (x: string, y: string) => co.get([x, y].sort().join("|"));
  const cutoff = m.cutoff_year;
  const closed = rankings.by_year[String(cutoff)].closed as Array<{ b: string; name: string; rank: number; n_ab: number; n_bc: number }>;
  const countRanks = new Map<string, number | null>(
    (variant.closed.baselines?.count?.concept_ranks ?? []).map((c: any) => [c.concept, c.rank]),
  );
  const bridges = (variant.closed.concept_ranks as Array<{ concept: string; rank: number | null; term: string | null }>).map((c) => {
    const row = c.term ? closed.find((r) => r.name === c.term) : undefined;
    const ab = row ? edge(m.a.id, row.b) : undefined;
    const bc = row ? edge(row.b, m.c.id) : undefined;
    return {
      concept: c.concept,
      term: c.term,
      b: row?.b ?? null,
      rank: c.rank,
      count_rank: countRanks.get(c.concept) ?? null,
      n_ab: row?.n_ab ?? null,
      n_bc: row?.n_bc ?? null,
      shared_from: ab && bc ? Math.max(ab.first_year, bc.first_year) : null,
      ab_years: (ab?.years ?? []) as number[], // one entry per work printing A and B (the landing draws one dot each)
      bc_years: (bc?.years ?? []) as number[],
    };
  });
  const target = (variant.open?.targets ?? []).find((t: any) => t.id === m.c.id) ?? null;
  const reveal = nodes
    .filter((n) => n.label === "Work" && Array.isArray(n.lits) && n.lits.includes("reveal"))
    .map((w) => ({ id: w.id, year: w.year, title: w.title, doi: w.doi }))
    .sort((x, y) => x.year - y.year);
  const sb = readJson(scoreboard);
  return {
    run_times: runTimes(),
    relate_version: relateVersion,
    store: { nodes: nodes.length, relationships: rels.length },
    case: HERO_CASE,
    built_at: m.built_at,
    command: m.command,
    cutoff,
    reveal_year: m.reveal_year,
    reveal_label: m.reveal_label,
    a: { id: m.a.id, name: m.a.name, years: term.get(m.a.id)?.years ?? [] },
    c: { id: m.c.id, name: m.c.name, years: term.get(m.c.id)?.years ?? [] },
    method: frozen,
    candidates: variant.closed.candidates,
    summary: existsSync(swansonSummary) ? (readJson(swansonSummary).cases ?? []).find((c: any) => c.case === HERO_CASE) ?? null : null,
    random_recall_at_10: (() => {
      const cr = variant.closed.concept_ranks as Array<{ rank: number | null }>;
      const present = cr.filter((c) => c.rank !== null).length;
      return cr.length ? (present / cr.length) * Math.min(1, 10 / variant.closed.candidates) : null;
    })(),
    recall_at_10: variant.closed.recall_at_10,
    count_recall_at_10: variant.closed.baselines?.count?.recall_at_10 ?? null,
    bridges,
    open_target: target && {
      rank: target.rank,
      open_corpus_works_by_cutoff: target.open_corpus_works_by_cutoff,
      works_with_a_by_cutoff: target.works_with_a_by_cutoff,
      first_year_with_a: target.first_year_with_a,
    },
    pair_by_year: rankings.pair_by_year,
    model: rankings.model,
    reveal,
    scoreboard: { command: sb.command, protocol: sb.protocol, ci_level: sb.ci_level, claims: sb.claims },
  };
}

/** Rows of the table in docs/run-times.md (committed measurements), shown as is on the landing. */
function runTimes() {
  const file = join(repo, "docs", "run-times.md");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n")
    .filter((l) => l.startsWith("|") && !/^\|\s*-/.test(l))
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
    .filter((c) => c.length === 3 && c[0] !== "Command")
    .map(([command, measured, context]) => ({ command: command.replace(/`/g, ""), measured: measured.replace(/`/g, ""), context: context.replace(/`/g, "") }));
}

function unlinkedData(): Plugin {
  let outDir = "";
  const generated = () => ({
    "cases.json": casesIndex(),
    "queries.json": queriesIndex(),
    "landing.json": landingData(),
    "traces.json": tracesIndex(),
    "swanson-bridges.json": CASES.map((c) => ({ a: c.a.id, c: c.c.id, bridges: c.bridges.map((b) => ({ label: b.label, mesh: b.mesh })) })),
    "swanson-summary.json": existsSync(swansonSummary) ? readJson(swansonSummary) : { cases: [] },
  });
  return {
    name: "unlinked-data",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    // the recorded examples printed into the home page, so the first screen never waits for traces.json
    transformIndexHtml(html, ctx) {
      if (!/(^|\/)index\.html$/.test(ctx.path) || ctx.path.includes("/app/") || ctx.path.includes("/story/") || ctx.path.includes("/ask/") || ctx.path.includes("/proof/") || ctx.path.includes("/proto/")) return html;
      const list = tracesIndex().sort((a, b) => exampleRank(a.slug) - exampleRank(b.slug));
      return html.replace(`<ol id="examples" class="examples"></ol>`, `<ol id="examples" class="examples">${list.map((x) => exampleHtml(x.slug, x.question)).join("")}</ol>`);
    },
    configureServer(server) {
      const base = server.config.base;
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0]);
        const rel = path.startsWith(base) ? path.slice(base.length) : path.replace(/^\//, "");
        const gen = generated() as Record<string, unknown>;
        if (rel in gen) {
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify(gen[rel]));
        }
        const file =
          rel.startsWith("snapshots/") ? join(snapshotsDir, rel.slice("snapshots/".length))
          : rel.startsWith("queries/") ? join(queriesDir, rel.slice("queries/".length))
          : rel.startsWith("traces/") ? join(tracesDir, rel.slice("traces/".length))
          : rel === "eval/scoreboard.json" ? scoreboard
          : rel === "mesh-categories.json" ? meshCategories
          : rel.startsWith("img/") ? join(imagesDir, rel.slice("img/".length))
          : null;
        if (file && !file.includes("..") && existsSync(file)) {
          const type = file.endsWith(".json") || file.endsWith(".jsonl") ? "application/json" : file.endsWith(".webp") ? "image/webp" : "text/plain; charset=utf-8";
          res.setHeader("Content-Type", type);
          return res.end(readFileSync(file));
        }
        next();
      });
    },
    writeBundle() {
      // The demo video, served by Pages so it plays in the browser (GitHub does not preview a 27 MB file).
      const video = join(repo, "docs", "video", "unlinked.mp4");
      if (existsSync(video)) { mkdirSync(join(outDir, "video"), { recursive: true }); cpSync(video, join(outDir, "video", "unlinked.mp4")); }
      for (const dir of caseDirs()) {
        mkdirSync(join(outDir, "snapshots", dir), { recursive: true });
        for (const f of SNAPSHOT_FILES) {
          const src = join(snapshotsDir, dir, f);
          if (existsSync(src)) cpSync(src, join(outDir, "snapshots", dir, f));
        }
      }
      for (const slug of traceDirs()) {
        mkdirSync(join(outDir, "traces", slug), { recursive: true });
        for (const f of TRACE_FILES) {
          const src = join(tracesDir, slug, f);
          if (existsSync(src)) cpSync(src, join(outDir, "traces", slug, f));
        }
      }
      mkdirSync(join(outDir, "queries"), { recursive: true });
      for (const n of cypherNames(queriesDir)) cpSync(join(queriesDir, `${n}.cypher`), join(outDir, "queries", `${n}.cypher`));
      mkdirSync(join(outDir, "eval"), { recursive: true });
      cpSync(scoreboard, join(outDir, "eval", "scoreboard.json"));
      if (existsSync(meshCategories)) cpSync(meshCategories, join(outDir, "mesh-categories.json")); // live mode only, loaded lazily
      mkdirSync(join(outDir, "img"), { recursive: true });
      for (const f of readdirSync(imagesDir).filter((f) => (f.startsWith("b-") || f.startsWith("r-")) && f.endsWith(".webp"))) cpSync(join(imagesDir, f), join(outDir, "img", f));
      for (const [name, value] of Object.entries(generated())) writeFileSync(join(outDir, name), JSON.stringify(value));
    },
  };
}

export default defineConfig({
  base: "/unlinked/",
  define: { __RELATE_WASM_VERSION__: JSON.stringify(relateVersion) },
  worker: { format: "es" },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: { input: { home: join(web, "index.html"), proof: join(web, "proof", "index.html"), app: join(web, "app", "index.html"), story: join(web, "story", "index.html"), ask: join(web, "ask", "index.html") } },
  },
  plugins: [unlinkedData()],
});
