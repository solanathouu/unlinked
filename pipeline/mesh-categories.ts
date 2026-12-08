// node pipeline/mesh-categories.ts
// Build data/mesh-categories.json: every current MeSH descriptor -> its tree categories, from the
// NLM MeSH SPARQL endpoint (paged, 1000 rows per call, calls counted; no bulk download).
// Compact form: a comma-separated list where categories C and F keep their 3-character subtree
// (e.g. "C14", "C23", "F02", the level the mechanism rule needs) and every other category is its
// letter ("D", "G"). isMechanism() in pipeline/mech.ts reads both forms.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMechanism } from "./mech.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = `${ROOT}data/mesh-categories.json`;
// The endpoint refuses offsets of 10000 and more: the query is split by UI block (D00.., D01..).
const query = (block: string) => `PREFIX meshv: <http://id.nlm.nih.gov/mesh/vocab#>
SELECT ?d (GROUP_CONCAT(DISTINCT SUBSTR(STRAFTER(STR(?tn), "mesh/"), 1, 3); separator=",") AS ?cats)
FROM <http://id.nlm.nih.gov/mesh>
WHERE { ?d a meshv:TopicalDescriptor ; meshv:treeNumber ?tn .
  FILTER(STRSTARTS(STR(?d), "http://id.nlm.nih.gov/mesh/${block}")) }
GROUP BY ?d ORDER BY ?d`;

export function compactCategories(prefixes: string[]): string {
  const out = new Set<string>();
  for (const p of prefixes) out.add(p[0] === "C" || p[0] === "F" ? p : p[0]);
  return [...out].sort().join(",");
}

const map: Record<string, string> = {};
let calls = 0;
for (const block of ["D000", "D001", "D002", "D003", "D004", "D005", "D006", "D007", "D008", "D009", "D01", "D02", "D03", "D04", "D05", "D06", "D07", "D08", "D09"]) for (let offset = 0; ; offset += 1000) {
  const url = new URL("https://id.nlm.nih.gov/mesh/sparql");
  url.searchParams.set("query", query(block));
  url.searchParams.set("format", "JSON");
  url.searchParams.set("limit", "1000");
  url.searchParams.set("offset", String(offset));
  let rows: any[] | null = null;
  for (let attempt = 0; attempt < 4 && rows === null; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "unlinked-pipeline/0.1", Accept: "application/sparql-results+json" } });
    calls++;
    const text = await res.text();
    if (res.ok && text.trim().startsWith("{")) rows = JSON.parse(text).results.bindings;
    else await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (rows === null) throw new Error(`MeSH SPARQL failed at ${block} offset ${offset}`);
  for (const r of rows) map[r.d.value.split("/").pop()] = compactCategories(r.cats.value.split(","));
  if (rows.length < 1000) break;
}
writeFileSync(OUT, JSON.stringify(map) + "\n");
console.log(`${Object.keys(map).length} descriptors, ${calls} SPARQL calls, ${(JSON.stringify(map).length / 1e3).toFixed(0)} kB -> data/mesh-categories.json`);

// Agreement with the per-descriptor lookups used by the pipeline (data/mesh-tree.json).
const tree: Record<string, string[]> = JSON.parse(readFileSync(`${ROOT}data/mesh-tree.json`, "utf8"));
let same = 0, missing = 0;
const mismatches: string[] = [];
for (const [ui, prefixes] of Object.entries(tree)) {
  // Descriptors absent here are not topical (e.g. Z01 geographic) or have no tree: never mech.
  if (!(ui in map)) missing++;
  const a = isMechanism(prefixes), b = ui in map ? isMechanism(map[ui].split(",")) : false;
  if (a === b) same++; else mismatches.push(`${ui}: tree ${prefixes.join(",")} vs categories ${map[ui]}`);
}
console.log(`mech flag agreement on ${Object.keys(tree).length} descriptors of data/mesh-tree.json: ${same} same, ${mismatches.length} mismatches, ${missing} absent from the topical descriptors (geographic Z01 or no tree), counted as not mech`);
for (const m of mismatches.slice(0, 20)) console.log("  " + m);
