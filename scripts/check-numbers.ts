// Checks that every figure written in the README and the Devpost text comes from a committed file.
//   npm run check:numbers
// A "figure" is any number with a decimal point (0.946, 1.6.0, 4.33e-4) or a percentage (39%, 92.5%).
// Each one must appear, as the same token, in one of the SOURCES below (exact text match, with number
// boundaries), or be listed in DERIVED with the JSON path whose value rounds to it. Integers (years,
// counts, ranks) are not checked. URLs and HTML comments are skipped. The check also fails on any em dash or en dash.
// When this fails, fix the text, never the lists below (unless a new committed result file is added).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Files whose figures are checked. */
const TARGETS = ["README.md", "docs/devpost.md", "docs/agents.md", "docs/evaluation.md", "docs/relate.md", "docs/run.md"];

/** Committed files a figure may come from (results, snapshots, measured docs, specs, pinned versions). */
const SOURCES = [
  "eval/results/REPORT.md",
  "eval/results/scoreboard.json",
  "eval/results/brief-g4.json",
  "eval/results/agents-stress.json",
  "eval/results/agents-swanson.json",
  "eval/results/agents-swanson-v2d.json",
  "eval/results/agents-stress-v2d.json",
  "eval/results/agents-swanson-v2d-shipped.json",
  "eval/results/agents-stress-v2d-shipped.json",
  "eval/results/agents-swanson-v2d-wording.json",
  "eval/results/agents-stress-v2d-wording.json",
  "docs/specs/2026-12-09-agents-v2d-threshold-protocol.md",
  "eval/results/meaning-check.json",
  "eval/results/multi-literature.json",
  "docs/specs/2026-12-10-meaning-check-protocol.md",
  "data/swanson-v2-summary.json",
  "data/snapshots/raynaud-fish-oil/replay.json",
  "data/snapshots/raynaud-fish-oil/manifest.json",
  "data/snapshots/migraine-magnesium/replay.json",
  "data/snapshots/migraine-magnesium/manifest.json",
  "data/snapshots/somatomedin-arginine/replay.json",
  "data/snapshots/somatomedin-arginine/manifest.json",
  "data/snapshots/alzheimer-estrogen/replay.json",
  "data/snapshots/alzheimer-estrogen/manifest.json",
  "docs/run-times.md",
  "docs/mcp.md",
  "docs/design/kie-ledger.md",
  "docs/specs/2026-12-08-eval-protocol.md",
  "docs/specs/2026-12-08-swanson-protocol.md",
  "docs/specs/2026-12-08-data-contract.md",
  "pipeline/cases.ts",
  "queries/hybrid-evidence.cypher",
  "queries/closed-discovery.cypher",
  "eval/queries/features.cypher",
  "package.json",
];

/** Figures rounded from a JSON value: the value at `path` must round to `text` at its number of decimals. */
const DERIVED: { text: string; file: string; path: string }[] = [
  { text: "0.129", file: "data/snapshots/raynaud-fish-oil/rankings.json", path: "pair_by_year.1985.p" },
  { text: "0.098", file: "data/snapshots/raynaud-fish-oil/rankings.json", path: "pair_by_year.1985.lo" },
  { text: "0.170", file: "data/snapshots/raynaud-fish-oil/rankings.json", path: "pair_by_year.1985.hi" },
  { text: "0.052", file: "data/snapshots/raynaud-fish-oil/rankings.json", path: "pair_by_year.1981.p" },
  { text: "0.667", file: "data/swanson-v2-summary.json", path: "cases.0.recall_at_10" },
  { text: "0.333", file: "data/swanson-v2-summary.json", path: "cases.0.count_recall_at_10" },
  { text: "0.208", file: "data/swanson-v2-summary.json", path: "cases.0.random_recall_at_10" },
  { text: "0.182", file: "data/swanson-v2-summary.json", path: "gate_g1_v2.median_recall_at_10" },
  { text: "0.091", file: "data/swanson-v2-summary.json", path: "gate_g1_v2.median_count_recall_at_10" },
  { text: "0.025", file: "data/swanson-v2-summary.json", path: "cases.1.random_recall_at_10" },
  { text: "0.012", file: "data/swanson-v2-summary.json", path: "cases.2.random_recall_at_10" },
  { text: "0.019", file: "data/swanson-v2-summary.json", path: "gate_g1_v2.median_random_recall_at_10" },
  { text: "0.341", file: "data/swanson-v2-summary.json", path: "history.0.median_recall_at_10" },
  { text: "0.295", file: "data/swanson-v2-summary.json", path: "history.0.median_count_recall_at_10" },
  { text: "0.273", file: "data/swanson-v2-summary.json", path: "cases.1.other_variant.v2d.recall_at_10" },
];

const NUMBER = /(?<![\w.])\d+(?:\.\d+)+(?:e-?\d+)?%?|(?<![\w.])\d+%/g;
const URL_RE = /https?:\/\/[^\s)>\]]+/g;

function containsToken(text: string, token: string): boolean {
  let i = text.indexOf(token);
  while (i >= 0) {
    const before = text[i - 1] ?? "";
    const after = text.slice(i + token.length, i + token.length + 2);
    const okBefore = !/[\d.]/.test(before);
    const okAfter = !/^\d/.test(after) && !/^\.\d/.test(after);
    if (okBefore && okAfter) return true;
    i = text.indexOf(token, i + 1);
  }
  return false;
}

function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
}

// docs/design/ is left out of the GitHub tarball (.gitattributes export-ignore): from an archive its files are
// skipped and said so; a figure found only there then fails. Any other missing source is an error.
const OPTIONAL = (f: string) => f.startsWith("docs/design/");
const skipped = SOURCES.filter((f) => !existsSync(ROOT + f));
for (const f of skipped) if (!OPTIONAL(f)) throw new Error(`source file missing: ${f}`);
const sources = SOURCES.filter((f) => !skipped.includes(f)).map((f) => ({ file: f, text: readFileSync(ROOT + f, "utf8") }));

const failures: string[] = [];
const derivedOk = new Set<string>();
for (const d of DERIVED) {
  const v = at(JSON.parse(readFileSync(ROOT + d.file, "utf8")), d.path);
  const decimals = (d.text.split(".")[1] ?? "").length;
  if (typeof v !== "number" || v.toFixed(decimals) !== d.text) {
    failures.push(`DERIVED ${d.text}: ${d.file} ${d.path} is ${JSON.stringify(v)}`);
  } else derivedOk.add(d.text);
}

let checked = 0;
for (const target of TARGETS) {
  if (!existsSync(ROOT + target)) { failures.push(`${target}: missing`); continue; }
  const lines = readFileSync(ROOT + target, "utf8").split("\n");
  let inComment = false;
  lines.forEach((raw, n) => {
    // HTML comments (e.g. the video slot the coordinator fills later) are not published text.
    const opens = raw.includes("<!--"), closes = raw.includes("-->");
    if (inComment || opens) { inComment = !closes; return; }
    if (/[–—]/.test(raw)) failures.push(`${target}:${n + 1}: em dash or en dash`);
    const line = raw.replace(URL_RE, "");
    for (const m of line.matchAll(NUMBER)) {
      checked++;
      const token = m[0];
      if (derivedOk.has(token)) continue;
      if (sources.some((s) => containsToken(s.text, token))) continue;
      failures.push(`${target}:${n + 1}: ${token} not found in any source file`);
    }
  });
}

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check:numbers FAILED: ${failures.length} problem(s), ${checked} figures checked`);
  process.exit(1);
}
console.log(`check:numbers OK: ${checked} figures in ${TARGETS.join(", ")} found in ${sources.length} source files (${DERIVED.length} rounded from a named JSON path); no em or en dash${skipped.length ? ` (not in this copy, skipped: ${skipped.join(", ")})` : ""}`);
