import "./claims.css";
// Benchmark claims from eval/results/scoreboard.json, drawn the same way on the landing and in the app.
// Only the `claims` array is read: each value links to the file and carries its JSON path in a tooltip.
export type Claim = { id: string; text: string; path: string; value: number; ci95_path: string | null; ci95: [number, number] | null };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const SCOREBOARD_URL = "https://github.com/solanathouu/unlinked/blob/main/eval/results/scoreboard.json";

/** Pairs of claims shown on one ROC AUC axis: Unlinked against the named baseline of the same test. */
const PAIRS: Array<{ label: string; sub: string; ours: string; base: string; baseName: string }> = [
  { label: "Main benchmark", sub: "vs preferential attachment", ours: "main_auc", base: "main_pa_auc", baseName: "Preferential attachment" },
  { label: "Hard set", sub: "vs vector similarity, popularity matched", ours: "main_hard_full", base: "main_hard_cosine", baseName: "Vector similarity" },
  { label: "Swanson era", sub: "vs preferential attachment, 1980 to 1984", ours: "era_auc", base: "era_pa_auc", baseName: "Preferential attachment" },
  { label: "Robustness", sub: "graph to 2009 (no baseline claim)", ours: "robust_auc", base: "", baseName: "" },
  { label: "Transfer", sub: "as is vs trained on that literature", ours: "transfer_as_is", base: "transfer_trained", baseName: "Trained on that literature" },
];

/** True when two claims' 95% intervals overlap (a tie at that confidence); false when either has none. */
export const overlap = (x: Claim, y: Claim) => !!x.ci95 && !!y.ci95 && x.ci95[0] <= y.ci95[1] && y.ci95[0] <= x.ci95[1];

export const fmtClaim = (v: number) => Number.isInteger(v) ? String(v) : v < 0.1 ? v.toFixed(3) : v >= 2 ? v.toFixed(2) : v.toFixed(3);

/** A dumbbell chart (SVG): one row per test, Unlinked in violet, the baseline hollow, 95% intervals in halftone. */
export function dumbbell(claims: Claim[], width = typeof matchMedia !== "undefined" && matchMedia("(max-width: 760px)").matches ? 470 : 760): string {
  const by = new Map(claims.map((c) => [c.id, c]));
  const rows = PAIRS.filter((p) => by.has(p.ours));
  const narrow = width < 600;
  const lo = 0.6, hi = 1.0, left = narrow ? 200 : 260, right = width - 20, rowH = 62, top = 30;
  const X = (v: number) => left + ((v - lo) / (hi - lo)) * (right - left);
  const H = top + rows.length * rowH + 10;
  const legend = `<p class="dleg"><span class="k-o"></span>Unlinked <span class="k-b"></span>the comparison named on the left <span class="nw"><span class="k-h"></span>95% bootstrap interval.</span> ROC AUC, higher is better.</p>`;
  let s = legend + `<svg class="dumbbell" viewBox="0 0 ${width} ${H}" role="img" aria-label="ROC AUC of Unlinked against named baselines, with 95% intervals">`;
  s += `<defs><pattern id="ht" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.4" style="fill: var(--ci-ours, oklch(0.40 0.16 300 / .8))"/></pattern><pattern id="htb" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.4" fill="oklch(0.44 0.02 262 / .55)"/></pattern></defs>`;
  for (let v = lo; v <= hi + 1e-9; v += 0.1) {
    s += `<line x1="${X(v)}" x2="${X(v)}" y1="${top - 8}" y2="${H - 8}" stroke="var(--rule)"/><text x="${X(v)}" y="${top - 14}" text-anchor="middle" class="tk">${v.toFixed(1)}</text>`;
  }
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    const o = by.get(r.ours)!, b = r.base ? by.get(r.base) : undefined;
    // the comparison is named on every screen, and a row where the baseline wins says so in words, not only by colour
    // two results whose 95% intervals overlap are a tie, whichever point is higher
    const tie = !!b && overlap(o, b), lost = !!b && !tie && b.value > o.value;
    s += `<text x="0" y="${y - 3}" class="rl">${esc(r.label)}</text><text x="0" y="${y + 13}" class="rs">${esc(r.sub)}</text>`
      + (lost ? `<text x="0" y="${y + 27}" class="rw">${esc(r.baseName)} wins here</text>` : tie ? `<text x="0" y="${y + 27}" class="rt">A tie within the 95% intervals</text>` : "");
    if (b) s += `<line x1="${X(Math.min(o.value, b.value))}" x2="${X(Math.max(o.value, b.value))}" y1="${y}" y2="${y}" stroke="var(--ink)" stroke-width="1.5"/>`;
    const dot = (c: Claim, ours: boolean, name: string, dy = 0) => {
      const yy = y + dy;
      const ci = c.ci95 ? `<rect x="${X(c.ci95[0])}" y="${yy - 7}" width="${Math.max(2, X(c.ci95[1]) - X(c.ci95[0]))}" height="14" fill="url(#${ours ? "ht" : "htb"})"/>` : "";
      const mark = ours ? `<circle cx="${X(c.value)}" cy="${yy}" r="7" fill="var(--violet)"/>` : `<circle cx="${X(c.value)}" cy="${yy}" r="6" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/>`;
      const above = ours;
      const lab = `<text x="${X(c.value)}" y="${above ? yy - 13 : yy + 23}" text-anchor="middle" class="${ours ? "vo" : "vb"}">${fmtClaim(c.value)}</text>`;
      return `<a href="${SCOREBOARD_URL}"><title>${esc(name)}: ${fmtClaim(c.value)}${c.ci95 ? ` [${c.ci95[0].toFixed(3)}, ${c.ci95[1].toFixed(3)}]` : ""}. ${esc(c.path)}</title>${ci}${mark}${lab}</a>`;
    };
    // Near ties: the two dots are nudged apart vertically so both stay visible.
    const near = b && Math.abs(o.value - b.value) < 0.012;
    if (b) s += dot(b, false, r.baseName, near ? 6 : 0);
    s += dot(o, true, "Unlinked", near ? -6 : 0);
  });
  return s + "</svg>";
}

/** The claim sentences, each value linked to scoreboard.json with its path as a tooltip. */
export function claimList(claims: Claim[]): string {
  return `<ol class="claimlist">${claims.map((c) => {
    const loss = /loses/i.test(c.text);
    return `<li class="${loss ? "loss" : ""}"><a class="cv" href="${SCOREBOARD_URL}" title="${esc(c.path)}">${fmtClaim(c.value)}</a><p>${loss ? "<b>Where we lose.</b> " : ""}${esc(c.text)}${c.ci95 ? ` <span class="ci">95% CI ${c.ci95[0].toFixed(3)} to ${c.ci95[1].toFixed(3)}</span>` : ""}</p></li>`;
  }).join("")}</ol>`;
}
