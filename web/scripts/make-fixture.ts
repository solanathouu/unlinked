// Writes a small SYNTHETIC snapshot to web/public/fixtures/demo/ following
// docs/specs/2026-12-08-data-contract.md. It only exists so the web app can be
// built and tested before the pipeline produces real snapshots. Every name and
// number in it is generated here and is not a research result.
//
// Run: node web/scripts/make-fixture.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "fixtures", "demo");
mkdirSync(out, { recursive: true });

// Deterministic PRNG (mulberry32) so the fixture is reproducible.
let seed = 42;
function rand(): number {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

type Term = { id: string; name: string; kind: "mesh" | "title" };
const A: Term = { id: "title:fixture-topic-a", name: "fixture topic A", kind: "title" };
const B: Term[] = [1, 2, 3, 4, 5, 6].map((i) => ({ id: `mesh:FIXB${i}`, name: `bridge term B${i}`, kind: "mesh" }));
const C: Term[] = [1, 2, 3, 4, 5].map((i) => ({ id: `title:fixture-candidate-c${i}`, name: `candidate C${i}`, kind: "title" }));
const F: Term[] = [1, 2, 3, 4].map((i) => ({ id: `title:fixture-filler-${i}`, name: `filler term F${i}`, kind: "title" }));
const terms = [A, ...B, ...C, ...F];

type Work = { id: string; title: string; year: number; doi: string | null; terms: string[] };
const works: Work[] = [];
function work(year: number, ts: Term[]) {
  const n = works.length + 1;
  works.push({ id: `WFIX${String(n).padStart(4, "0")}`, title: `Synthetic fixture work ${n} (${ts.map((t) => t.name).join(", ")})`, year, doi: null, terms: ts.map((t) => t.id) });
}

const YEAR_MIN = 1975;
const YEAR_MAX = 1990;
const CUTOFF = 1985;
const REVEAL = 1989;

// A - B edges: B1..B4 strong, B5 weak, B6 single work (fragile).
const abCounts = [6, 5, 4, 3, 2, 1];
B.forEach((b, i) => { for (let k = 0; k < abCounts[i]; k++) work(pick(YEAR_MIN, CUTOFF), [A, b]); });
// B - C edges: C1 is reachable through many bridges, C5 through one.
const bcPlan: Array<[number, number, number]> = [
  [0, 0, 4], [1, 0, 3], [2, 0, 3], [3, 0, 2],
  [0, 1, 2], [4, 1, 2],
  [1, 2, 2], [5, 2, 1],
  [2, 3, 1], [3, 3, 1],
  [5, 4, 1],
];
for (const [bi, ci, n] of bcPlan) for (let k = 0; k < n; k++) work(pick(YEAR_MIN + 2, CUTOFF), [B[bi], C[ci]]);
// Fillers so the graph is not only the answer.
for (let k = 0; k < 20; k++) work(pick(YEAR_MIN, YEAR_MAX), [F[k % 4], B[k % 6]]);
for (let k = 0; k < 6; k++) work(pick(YEAR_MIN, YEAR_MAX), [F[k % 4], C[(k + 1) % 5]]);
// The "reveal": A and C1 first co-occur in REVEAL, C3 in REVEAL + 1.
work(REVEAL, [A, C[0]]);
work(REVEAL + 1, [A, C[0]]);
work(REVEAL + 1, [A, C[2]]);

// CO_OCCURS from works: one undirected pair, stored once with from < to.
const co = new Map<string, number[]>();
for (const w of works) {
  const ids = [...w.terms].sort();
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const key = `${ids[i]}|${ids[j]}`;
    if (!co.has(key)) co.set(key, []);
    co.get(key)!.push(w.year);
  }
}
const df = new Map<string, number>();
for (const w of works) for (const t of w.terms) df.set(t, (df.get(t) ?? 0) + 1);

const nodes = [
  ...terms.map((t) => ({ label: "Term", id: t.id, name: t.name, kind: t.kind, df: df.get(t.id) ?? 0 })),
  ...works.map((w) => ({ label: "Work", id: w.id, title: w.title, year: w.year, doi: w.doi })),
];
const rels: object[] = [];
for (const w of works) for (const t of w.terms) rels.push({ type: "MENTIONS", from: w.id, to: t });
for (const [key, years] of co) {
  const [from, to] = key.split("|");
  years.sort((x, y) => x - y);
  rels.push({ type: "CO_OCCURS", from, to, n: years.length, first_year: years[0], years });
}

// Rankings: computed from the fixture graph with a made-up score. Synthetic.
const countAt = (x: string, y: string, year: number) => {
  const key = x < y ? `${x}|${y}` : `${y}|${x}`;
  return (co.get(key) ?? []).filter((v) => v <= year).length;
};
const dfAt = (t: string, year: number) => works.filter((w) => w.year <= year && w.terms.includes(t)).length;
function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.6449; // 90%
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(Math.max(0, mid - half)), r(Math.min(1, mid + half))];
}
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const by_year: Record<string, unknown> = {};
for (let year = 1980; year <= YEAR_MAX; year++) {
  const closed = B.map((b) => ({ b: b.id, name: b.name, n_ab: countAt(A.id, b.id, year), n_bc: countAt(b.id, C[0].id, year) }))
    .filter((r) => r.n_ab > 0 && r.n_bc > 0)
    .map((r) => ({ ...r, score: round3(Math.min(r.n_ab, r.n_bc) / 6) }))
    .sort((x, y) => y.score - x.score)
    .map((r, i) => ({ b: r.b, name: r.name, score: r.score, rank: i + 1, n_ab: r.n_ab, n_bc: r.n_bc }));
  const open = C.filter((c) => countAt(A.id, c.id, year) === 0)
    .map((c) => {
      const paths = B.map((b) => {
        const n_ab = countAt(A.id, b.id, year);
        const n_bc = countAt(b.id, c.id, year);
        return { b: b.id, name: b.name, n_ab, n_bc, wilson_ab: wilson(n_ab, dfAt(A.id, year)), wilson_bc: wilson(n_bc, dfAt(c.id, year)), fragile: n_ab === 1 || n_bc === 1 };
      }).filter((p) => p.n_ab > 0 && p.n_bc > 0).sort((x, y) => Math.min(y.n_ab, y.n_bc) - Math.min(x.n_ab, x.n_bc));
      const support = paths.reduce((s, p) => s + Math.min(p.n_ab, p.n_bc), 0);
      const p = round3(1 - Math.exp(-0.12 * support));
      const abstain = support < 2;
      return { c: c.id, name: c.name, p: abstain ? null : p, lo: abstain ? null : round3(Math.max(0, p - 0.15)), hi: abstain ? null : round3(Math.min(1, p + 0.1)), abstain, paths };
    })
    .filter((r) => r.paths.length > 0)
    .sort((x, y) => (y.p ?? -1) - (x.p ?? -1))
    .map((r, i) => ({ c: r.c, name: r.name, p: r.p, lo: r.lo, hi: r.hi, abstain: r.abstain, rank: i + 1, paths: r.paths }));
  by_year[String(year)] = { closed, open };
}

const builtAt = "2026-12-08T00:00:00Z"; // fixed so the OPFS cache key is stable
const manifest = {
  id: "demo",
  title: "Fixture (synthetic data)",
  subtitle: "Generated test data for the web shell. Not a research result.",
  a: { id: A.id, name: A.name },
  c: { id: C[0].id, name: C[0].name },
  cutoff_year: CUTOFF,
  reveal_year: REVEAL,
  reveal_label: "Fixture: A and C1 first co-occur",
  year_range: [YEAR_MIN, YEAR_MAX],
  counts: { works: works.length, terms: terms.length, mentions: rels.filter((r: any) => r.type === "MENTIONS").length, co_occurs: co.size },
  built_at: builtAt,
  command: "node web/scripts/make-fixture.ts",
  source: "synthetic fixture",
  fixture: true,
  notes: ["Synthetic fixture for the web shell. Every name and number is generated, none is a result."],
};
const rankings = { model: { name: "fixture-synthetic", version: "0", trained_on: "none", calibration: "none (synthetic score)" }, by_year };

writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(join(out, "nodes.jsonl"), nodes.map((n) => JSON.stringify(n)).join("\n") + "\n");
writeFileSync(join(out, "rels.jsonl"), rels.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(join(out, "rankings.json"), JSON.stringify(rankings) + "\n");
console.log(`fixture: ${nodes.length} nodes, ${rels.length} rels -> ${out}`);
