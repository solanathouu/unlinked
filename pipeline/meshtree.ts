// MeSH tree categories (protocol v2, item 4): descriptor UI -> 3-character tree prefixes
// (e.g. "G09", "C14"), looked up on the NLM MeSH SPARQL endpoint for the descriptors we
// actually use, cached in data/mesh-tree.json (committed). No bulk download.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const ENDPOINT = "https://id.nlm.nih.gov/mesh/sparql";
export type TreeMap = Record<string, string[]>;

export function loadTree(path: string): TreeMap {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

/** Adds missing descriptors to the cached map. Returns the number of HTTP calls made. */
export async function ensureTrees(uis: string[], path: string, log: (s: string) => void): Promise<number> {
  const map = loadTree(path);
  const missing = [...new Set(uis)].filter((u) => !(u in map)).sort();
  let calls = 0;
  for (let i = 0; i < missing.length; i += 150) {
    const batch = missing.slice(i, i + 150);
    const q = `PREFIX meshv: <http://id.nlm.nih.gov/mesh/vocab#>
PREFIX mesh: <http://id.nlm.nih.gov/mesh/>
SELECT ?d ?tn WHERE { VALUES ?d { ${batch.map((u) => `mesh:${u}`).join(" ")} } ?d meshv:treeNumber ?tn }`;
    const url = new URL(ENDPOINT);
    url.searchParams.set("query", q);
    url.searchParams.set("format", "JSON");
    url.searchParams.set("limit", "1000");
    const res = await fetch(url, { headers: { "User-Agent": "unlinked-pipeline/0.1", Accept: "application/sparql-results+json" } });
    calls++;
    if (!res.ok) throw new Error(`MeSH SPARQL ${res.status}`);
    const body: any = await res.json();
    if (body.results.bindings.length >= 1000) throw new Error("MeSH SPARQL page full, lower the batch size");
    for (const u of batch) map[u] = [];
    for (const b of body.results.bindings) {
      const ui = b.d.value.split("/").pop();
      const prefix = b.tn.value.split("/").pop().slice(0, 3);
      if (!map[ui].includes(prefix)) map[ui].push(prefix);
    }
  }
  if (missing.length) {
    const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v.sort()]));
    writeFileSync(path, JSON.stringify(sorted) + "\n");
    log(`  MeSH tree lookup: ${missing.length} descriptors, ${calls} SPARQL calls`);
  }
  return calls;
}

/** Protocol v2 item 4: mechanism-like categories. */
export const MECHANISM_PREFIXES = ["D", "G", "F01", "F02", "C23"];

export function isMechanism(trees: string[] | undefined): boolean {
  return !!trees && trees.some((t) => MECHANISM_PREFIXES.some((p) => t.startsWith(p)));
}
