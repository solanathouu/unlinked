// Vite config for the browser app (root = web/, served under /unlinked/ on GitHub Pages).
// The "unlinked-data" plugin publishes the repository's data/snapshots/<case>/ and queries/*.cypher
// with the site, plus two generated indexes:
//   cases.json   [{ id, title, subtitle, base, fixture }]  real cases, or the fixture when there are none
//   queries.json { name: url }                              queries/ first, fixture copies for missing names
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const web = dirname(fileURLToPath(import.meta.url));
const repo = resolve(web, "..");
const snapshotsDir = join(repo, "data", "snapshots");
const queriesDir = join(repo, "queries");
const fixtureDir = join(web, "public", "fixtures", "demo");
const relateVersion = JSON.parse(readFileSync(join(repo, "node_modules", "@relate", "relate-wasm", "package.json"), "utf8")).version;

type Case = { id: string; title: string; subtitle: string; base: string; fixture: boolean };

function realCases(): Case[] {
  if (!existsSync(snapshotsDir)) return [];
  return readdirSync(snapshotsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(snapshotsDir, d.name, "manifest.json")))
    .map((d) => {
      const m = JSON.parse(readFileSync(join(snapshotsDir, d.name, "manifest.json"), "utf8"));
      return { id: String(m.id ?? d.name), title: String(m.title ?? d.name), subtitle: String(m.subtitle ?? ""), base: `snapshots/${d.name}/`, fixture: false };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

function casesIndex(): Case[] {
  const real = realCases();
  if (real.length) return real;
  const m = JSON.parse(readFileSync(join(fixtureDir, "manifest.json"), "utf8"));
  return [{ id: m.id, title: m.title, subtitle: m.subtitle, base: "fixtures/demo/", fixture: true }];
}

const cypherNames = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".cypher")).map((f) => f.slice(0, -".cypher".length)) : [];

function queriesIndex(): Record<string, string> {
  const index: Record<string, string> = {};
  for (const name of cypherNames(join(fixtureDir, "queries"))) index[name] = `fixtures/demo/queries/${name}.cypher`;
  for (const name of cypherNames(queriesDir)) index[name] = `queries/${name}.cypher`;
  return index;
}

function unlinkedData(): Plugin {
  let outDir = "";
  return {
    name: "unlinked-data",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      const base = server.config.base;
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0]);
        const rel = path.startsWith(base) ? path.slice(base.length) : path.replace(/^\//, "");
        const json = (v: unknown) => {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(v));
        };
        if (rel === "cases.json") return json(casesIndex());
        if (rel === "queries.json") return json(queriesIndex());
        const file =
          rel.startsWith("snapshots/") ? join(snapshotsDir, rel.slice("snapshots/".length))
          : rel.startsWith("queries/") ? join(queriesDir, rel.slice("queries/".length))
          : null;
        if (file && !file.includes("..") && existsSync(file)) {
          res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8");
          return res.end(readFileSync(file));
        }
        next();
      });
    },
    writeBundle() {
      if (existsSync(snapshotsDir)) cpSync(snapshotsDir, join(outDir, "snapshots"), { recursive: true });
      if (existsSync(queriesDir)) {
        mkdirSync(join(outDir, "queries"), { recursive: true });
        for (const name of cypherNames(queriesDir)) cpSync(join(queriesDir, `${name}.cypher`), join(outDir, "queries", `${name}.cypher`));
      }
      writeFileSync(join(outDir, "cases.json"), JSON.stringify(casesIndex(), null, 2));
      writeFileSync(join(outDir, "queries.json"), JSON.stringify(queriesIndex(), null, 2));
    },
  };
}

export default defineConfig({
  base: "/unlinked/",
  define: { __RELATE_WASM_VERSION__: JSON.stringify(relateVersion) },
  worker: { format: "es" },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
  plugins: [unlinkedData()],
});
