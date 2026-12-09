// Landing: a two-plate riso print driven by the hero snapshot (landing.json, generated at build time from
// data/snapshots/raynaud-fish-oil and eval/results/scoreboard.json by web/vite.config.ts).
// One dot = one paper of the case corpus, printed in its publication year: the pink plate holds every
// work mentioning A, the blue plate every work mentioning C, violet dots the works mentioning both.
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import { claimList, dumbbell, type Claim } from "./claims.ts";

type Bridge = { concept: string; term: string | null; b: string | null; rank: number | null; count_rank: number | null; n_ab: number | null; n_bc: number | null; shared_from: number | null; ab_years: number[]; bc_years: number[] };
type Pair = { p: number | null; lo: number | null; hi: number | null; abstain: boolean; reason: string; after_cutoff: boolean };
type Landing = {
  case: string; cutoff: number; relate_version: string; run_times: Array<{ command: string; measured: string; context: string }>; store: { nodes: number; relationships: number }; reveal_year: number; reveal_label: string; command: string; method: string;
  a: { id: string; name: string; years: number[] }; c: { id: string; name: string; years: number[] };
  candidates: number; recall_at_10: number; random_recall_at_10: number | null;
  summary: { recall_at_10: number; count_recall_at_10: number; plain_recall_at_10: number; bridges: number } | null; count_recall_at_10: number | null; bridges: Bridge[];
  open_target: { rank: number | null; open_corpus_works_by_cutoff: number; works_with_a_by_cutoff: number; first_year_with_a: number | null } | null;
  pair_by_year: Record<string, Pair>;
  model: { name: string; trained_on: string; calibration_note: string; interval: string };
  reveal: Array<{ id: string; year: number; title: string; doi: string | null }>;
  scoreboard: { command: string; protocol: string; ci_level: number; claims: Claim[] };
};

const $ = (id: string) => document.getElementById(id)!;
const BASE = import.meta.env.BASE_URL;
const REPO = "https://github.com/solanathouu/unlinked";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(location.search);
let forced: number | null = params.has("p") ? parseFloat(params.get("p")!) : null;
const capture = params.has("p") || params.has("cap");
if (capture) document.documentElement.classList.add("capmode");

const f3 = (v: number) => v.toFixed(3);
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const ss = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const countUpTo = (years: number[], y: number) => { let n = 0; for (const v of years) if (v <= y) n++; return n; };
function rnd(s: number) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(src)); i.src = src; });

// ---------------------------------------------------------------------------------------------------------
// Print plates
const PINK = [255, 72, 176], BLUE = [126, 168, 238], VIOLET = [96, 45, 159];
const IW = 1400, IH = 930;
type Dot = { x: number; y: number; s: number; yr: number };

function alphaOf(mask: HTMLImageElement, cutRight: boolean): Float32Array {
  const c = document.createElement("canvas"); c.width = IW; c.height = IH;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(mask, 0, 0, IW, IH);
  const d = g.getImageData(0, 0, IW, IH).data;
  const out = new Float32Array(IW * IH);
  for (let i = 0; i < IW * IH; i++) {
    const x = i % IW, y = (i / IW) | 0;
    let a = d[i * 4 + 3] / 255;
    if (cutRight && x > IW * 0.535) a = 0;               // the pink plate's stray ink on the fish side
    if (y > IH * 0.8) a *= 1 - (y - IH * 0.8) / (IH * 0.2); // feather the bottom and left edges
    if (x < IW * 0.06) a *= x / (IW * 0.06);
    out[i] = a;
  }
  return out;
}

/** Halftone lattice at pitch S: one cell per lattice point where the plate has ink. */
function lattice(alpha: Float32Array, S: number) {
  const ang = 0.26, ca = Math.cos(ang), sa = Math.sin(ang), R = Math.hypot(IW, IH) / 2;
  const out: Array<{ x: number; y: number; a: number }> = [];
  for (let v = -R; v < R; v += S) for (let u = -R; u < R; u += S) {
    const x = IW / 2 + u * ca - v * sa, y = IH / 2 + u * sa + v * ca;
    if (x < 0 || y < 0 || x >= IW || y >= IH) continue;
    const a = alpha[Math.floor(y) * IW + Math.floor(x)];
    if (a >= 0.035) out.push({ x, y, a });
  }
  return out;
}

/** Exactly one dot per paper: the coarsest pitch with enough cells, the n inkiest cells, shuffled, given the years in order. */
function dotsFor(alpha: Float32Array, years: number[], seed: number): Dot[] {
  const n = years.length;
  let lo = 3, hi = 120;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (lattice(alpha, mid).length >= n) lo = mid; else hi = mid; }
  const S = lo;
  const cells = lattice(alpha, S).sort((p, q) => q.a - p.a).slice(0, n);
  const r = rnd(seed);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const sorted = [...years].sort((x, y) => x - y);
  return cells.map((c, i) => ({ x: c.x, y: c.y, s: Math.max(0.45, Math.pow(c.a, 0.7)) * S * 0.6, yr: sorted[i] + 0.15 + 0.7 * r() }));
}

// ---------------------------------------------------------------------------------------------------------
let D: Landing;
let dotsA: Dot[] = [], dotsC: Dot[] = [];
let paperPat: HTMLCanvasElement;
const cv = $("c") as HTMLCanvasElement, cx = cv.getContext("2d")!;
let W = 0, H = 0;

function resize() {
  const dpr = Math.min(devicePixelRatio, 2); W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function word(t: string, x: number, y: number, size: number, col: number[], a: number, font = `800 ${size}px "Big Shoulders Display"`) {
  cx.globalCompositeOperation = "multiply"; cx.font = font; cx.textAlign = "center"; cx.fillStyle = rgba(col, a); cx.fillText(t, x, y);
}
/** A paper-coloured knockout behind a label, so type never sits on the dots. */
function knock(t: string, x: number, y: number, font: string, a: number) {
  cx.font = font;
  const w = cx.measureText(t).width, m = cx.measureText("M");
  const h = (m.actualBoundingBoxAscent || 10) * 1.25;
  cx.globalCompositeOperation = "source-over"; cx.fillStyle = `rgba(246,241,229,${0.82 * a})`;
  cx.fillRect(x - w / 2 - h * 0.25, y - h, w + h * 0.5, h * 1.25);
}
function regMark(x: number, y: number, dx: number, col: number[]) {
  cx.globalCompositeOperation = "multiply"; cx.strokeStyle = rgba(col, .95); cx.lineWidth = 1.6;
  cx.beginPath(); cx.arc(x + dx, y, 11, 0, Math.PI * 2); cx.moveTo(x + dx - 18, y); cx.lineTo(x + dx + 18, y); cx.moveTo(x + dx, y - 18); cx.lineTo(x + dx, y + 18); cx.stroke();
}

const START = 1962;
function yearAt(q: number) {
  const K = [[0, START], [0.14, 1975], [0.40, 1985.2], [0.50, 1986.2], [0.62, 1988.6], [0.74, 1989.6], [0.86, 1990.15], [1, 1990.6]];
  for (let i = 1; i < K.length; i++) if (q <= K[i][0]) { const [a0, y0] = K[i - 1], [a1, y1] = K[i]; return y0 + (y1 - y0) * (q - a0) / (a1 - a0); }
  return 1990.6;
}
function progress() {
  if (forced !== null) return forced;
  if (reduce) return 1;
  const s = $("scene"), r = s.getBoundingClientRect();
  return Math.min(1, Math.max(0, -r.top / (s.offsetHeight - innerHeight)));
}

// Captions: every number is read from landing.json.
function captions() {
  const pair = D.pair_by_year[String(D.cutoff)];
  const nA = countUpTo(D.a.years, D.cutoff), nC = countUpTo(D.c.years, D.cutoff);
  const both = D.reveal.filter((w) => w.year <= D.cutoff).length;
  const shared = D.bridges.filter((b) => b.shared_from !== null).sort((x, y) => x.shared_from! - y.shared_from!);
  const firstShared = shared[0]?.shared_from ?? 1980;
  const reveal1 = D.reveal[0], revealLast = D.reveal[D.reveal.length - 1];
  const A = esc(D.a.name), C = esc(D.c.name);
  return [
    { from: 0, to: firstShared, k: `Pink plate: ${A}. Blue plate: ${C}. One dot, one paper of the case corpus, printed in its year.`, t: `Two literatures <span class="p">print</span> <span class="b">apart</span>, year after year.` },
    { from: firstShared, to: 1984.5, k: "Terms printed by both plates, never on the same paper.", t: `They share findings: ${shared.map((b) => `<b>${esc(b.term!.toLowerCase())}</b> from ${b.shared_from}`).join(", ")}.` },
    { from: 1984.5, to: 1986.2, k: `31 December ${D.cutoff}. Unlinked reads up to here, not beyond.`, t: `<span class="n">${nA}</span> <span class="p">${A}</span> papers, <span class="n">${nC}</span> <span class="b">${C}</span> papers, <span class="n">${both}</span> with <span class="v">both inks</span>.` + (pair?.p != null ? ` Model score for the link: <span class="n">${f3(pair.p)}</span>, 90% interval <span class="n">${f3(pair.lo!)}</span> to <span class="n">${f3(pair.hi!)}</span>.` : "") },
    { from: 1986.2, to: 1988.7, k: `${reveal1.year}. The first paper that names both.`, t: `Swanson infers the bridge from the literature alone: <i>${esc(reveal1.title)}</i>` },
    { from: 1988.7, to: 9999, k: `${revealLast.year}. A double-blind trial.`, t: `The plates meet. Where both inks fall on one paper, it prints <span class="v">violet</span>.` },
  ];
}
let CAPS: ReturnType<typeof captions> = [];
let lastCap = -1;
function caption(year: number) {
  const i = CAPS.findIndex((c) => year >= c.from && year < c.to);
  if (i === lastCap) return; lastCap = i;
  if (i < 0) return $("cap").classList.add("hidden");
  $("capk").innerHTML = CAPS[i].k; $("capt").innerHTML = CAPS[i].t; $("cap").classList.remove("hidden");
}

let shown = 0;
const t0 = performance.now();
let plateA: HTMLImageElement, plateC: HTMLImageElement;

function frame(now = performance.now()) {
  const p = progress();
  shown += (p - shown) * (forced !== null || reduce ? 1 : 0.12);
  const year = yearAt(shown);
  // Reduced motion: the finished print beside the headline, nothing moves.
  const phone = W < 760, out = reduce && forced === null ? 0 : Math.min(1, shown * 16);
  cx.globalCompositeOperation = "source-over";
  cx.fillStyle = cx.createPattern(paperPat, "repeat")!; cx.fillRect(0, 0, W, H);

  const meet = ss(year, 1988.95, 1989.6);
  const cStart = phone ? [-IW * 0.47, IH * 0.66] : [0, 0], cEnd = [-IW * 0.36, IH * 0.02];
  const cCtl = [(cStart[0] + cEnd[0]) / 2, Math.min(cStart[1], cEnd[1]) - IH * 0.34];
  const qb = (t: number, a: number, c: number, b: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
  const cdx = qb(meet, cStart[0], cCtl[0], cEnd[0]), cdy = qb(meet, cStart[1], cCtl[1], cEnd[1]);
  const minX = Math.min(0, IW * 0.52 + cdx), maxX = Math.max(IW * 0.5, IW * 0.99 + cdx), minY = -IH * 0.1, maxY = Math.max(IH, IH + cdy) + (phone ? IH * 0.26 : IH * 0.16);
  const cw = maxX - minX, ch = maxY - minY;
  const leadIn = reduce && forced === null ? 0 : ss(year, 1990.1, 1990.35);
  const box0 = phone ? { x: 6, y: lerp(H * 0.44, H * 0.13, out), w: W - 12, h: lerp(H * 1.1, H * 0.64, out) } // on a phone the print starts under the headline and grows as you scroll
    : { x: lerp(W * 0.42, W * 0.05, out), y: lerp(108, 96, out), w: lerp(W * 0.56, W * 0.74, out), h: lerp(H - 170, H - 200, out) };
  const box = phone ? box0 : { x: lerp(box0.x, W * 0.03, leadIn), y: box0.y, w: lerp(box0.w, W * 0.58, leadIn), h: box0.h };
  const hold = ss(year, 1989.5, 1990.1);
  const sc = Math.min(box.w / cw, box.h / ch) * (1 + 0.04 * meet + 0.03 * hold);
  const u = 1 / sc; // one screen pixel in plate units: labels keep a readable size at every scale
  const ox = box.x + (box.w - cw * sc) / 2 - minX * sc, oy = box.y + (box.h - ch * sc) / 2 - minY * sc + (phone ? 0 : 22 * meet);
  const jit = reduce || forced !== null ? 0 : Math.sin((now - t0) / 650) * 0.9;
  const off = 5 * (1 - meet) + jit;
  const monoFont = (px: number) => `500 ${px * u}px "Martian Mono"`;

  cx.save(); cx.translate(ox, oy); cx.scale(sc, sc);
  // The plates themselves, unprinted: a faint guide so the two pictures read before many papers exist.
  cx.globalCompositeOperation = "multiply"; cx.globalAlpha = 0.085;
  cx.drawImage(plateA, -off, -off * 0.4); cx.drawImage(plateC, cdx + off, cdy + off * 0.4); cx.globalAlpha = 1;
  for (const [list, col, dx, dy, grow] of [[dotsA, PINK, -off, -off * 0.4, 1 + 0.3 * meet], [dotsC, BLUE, cdx + off, cdy + off * 0.4, 1 + 0.45 * meet]] as const) {
    cx.fillStyle = rgba(col, .95); cx.beginPath();
    for (const d of list) {
      const age = year - d.yr; if (age < 0) continue;
      const s = d.s * Math.min(1, 0.35 + age * 1.6) * grow;
      cx.moveTo(d.x + dx + s, d.y + dy); cx.arc(d.x + dx, d.y + dy, s, 0, Math.PI * 2);
    }
    cx.fill();
  }

  // Shared terms (Swanson's bridges with a closed-discovery rank), each appearing in the year it is first printed on both sides:
  // a pink copy by the A plate, a blue copy by the C plate; in 1989 the blue ink prints onto the pink copy, in register.
  const fs = (phone ? 17 : 26) * u;
  const pX = phone ? IW * 0.26 : IW * 0.17, pY = phone ? IH * 0.07 : IH * 0.05;
  const bX = phone ? IW * 0.26 : IW * 0.80, bY = phone ? IH * 1.74 : IH * 1.06;
  const away = ss(meet, 0.05, 0.45), onto = ss(meet, 0.55, 0.95);
  const shared = D.bridges.filter((b) => b.shared_from !== null && b.term).sort((x, y) => x.shared_from! - y.shared_from!);
  // One label line per plate (paper count, then the shared terms on their own lines below it).
  const firstA = shared.length ? ss(year, shared[0].shared_from!, shared[0].shared_from! + 1.2) : 0;
  const counting = year < 1986.2 ? ss(year, START + 1, START + 3) * (1 - ss(year, 1985.6, 1986.2)) : 0;
  const yc = Math.min(Math.floor(year), D.cutoff);
  const m = phone ? 11 : 12.5, lineGap = m * u * 1.9;
  // One count line per plate; the bridges themselves are drawn as nodes below.
  const head = (name: string, years: number[]) => counting > 0.02 ? `${countUpTo(years, yc)} ${name.toUpperCase()} PAPERS` : "";
  const ha = head(D.a.name, D.a.years), hb = head(D.c.name, D.c.years);
  if (ha) { knock(ha, pX, pY, monoFont(m), counting); word(ha, pX, pY, 0, PINK, .92 * counting, monoFont(m)); }
  if (hb) { knock(hb, bX, bY - fs, monoFont(m), counting); word(hb, bX, bY - fs, 0, BLUE, .92 * counting, monoFont(m)); }
  void firstA; void away; void onto; void lineGap;
  // The mechanism: Swanson's bridges B as printed nodes between the plates. Each ink path is a row of dots,
  // one per paper that names A and B (pink, from the hands) or B and C (blue, to the fish), printed in its year.
  // The bridges stay: in 1989 their rings print in both inks. While the 1986 keyline is drawn, their paths step back.
  const gone = 1 - 0.7 * ss(year, 1986.0, 1986.6) * (1 - ss(year, 1988.9, 1989.4));
  const hA = [IW * 0.40 - off, IH * 0.48 - off * 0.4], fC = [IW * 0.76 + cdx + off, IH * 0.45 + cdy + off * 0.4];
  const mid = [(hA[0] + fC[0]) / 2, (hA[1] + fC[1]) / 2];
  const len = Math.hypot(fC[0] - hA[0], fC[1] - hA[1]) || 1;
  const perp = [-(fC[1] - hA[1]) / len, (fC[0] - hA[0]) / len];
  const ranked = D.bridges.filter((b) => b.rank !== null && b.term);
  if (gone > 0) ranked.forEach((b, k) => {
    const side = ranked.length === 1 ? 0 : k === 0 ? -1 : 1;
    const node = [mid[0] + perp[0] * side * IH * 0.21, mid[1] + perp[1] * side * IH * 0.21];
    const nAB = b.ab_years.filter((y) => y <= year).length, nBC = b.bc_years.filter((y) => y <= year).length;
    if (!nAB && !nBC) return;
    const row = (from: number[], to: number[], years: number[], col: number[]) => {
      const sorted = [...years].sort((x, y) => x - y), N = sorted.length;
      const ctl = [(from[0] + to[0]) / 2 + perp[0] * side * IH * 0.05, (from[1] + to[1]) / 2 + perp[1] * side * IH * 0.05];
      const at = (t: number) => [qb(t, from[0], ctl[0], to[0]), qb(t, from[1], ctl[1], to[1])];
      const printed = sorted.filter((y) => y <= year).length;
      cx.globalCompositeOperation = "source-over"; cx.strokeStyle = `rgba(246,241,229,${0.45 * gone * Math.min(1, printed / Math.max(3, N * 0.3))})`; cx.lineWidth = 11 * u; cx.lineCap = "round";
      cx.beginPath(); for (let i = 0; i <= 30; i++) { const [x, y] = at(i / 30); if (i) cx.lineTo(x, y); else cx.moveTo(x, y); } cx.stroke();
      cx.globalCompositeOperation = "multiply"; cx.fillStyle = rgba(col, .95 * gone); cx.beginPath();
      sorted.forEach((y, i) => { if (y > year) return; const [x, yy] = at((i + 1) / (N + 1)); cx.moveTo(x + 2.6 * u, yy); cx.arc(x, yy, 2.6 * u, 0, Math.PI * 2); });
      cx.fill();
    };
    row(hA, node, b.ab_years, PINK);
    row(node, fC, b.bc_years, BLUE);
    const a = ss(year, b.shared_from!, b.shared_from! + 0.8); // the node keeps full ink; only its paths step back in 1986 to 1988
    if (a > 0) {
      cx.globalCompositeOperation = "source-over"; cx.fillStyle = `rgba(246,241,229,${a})`;
      cx.beginPath(); cx.arc(node[0], node[1], 13 * u, 0, Math.PI * 2); cx.fill();
      cx.lineWidth = 3 * u;
      cx.globalCompositeOperation = "multiply";
      const reg = 1.6 * u * (1 - meet); // misregistered until 1989, then in register: pink over blue prints violet
      cx.strokeStyle = rgba(PINK, a); cx.beginPath(); cx.arc(node[0] - reg, node[1], 11 * u, 0, Math.PI * 2); cx.stroke();
      cx.strokeStyle = rgba(BLUE, a); cx.beginPath(); cx.arc(node[0] + reg, node[1] + reg * 0.6, 11 * u, 0, Math.PI * 2); cx.stroke();
      if (meet > 0) { cx.fillStyle = rgba(VIOLET, .9 * meet * a); cx.beginPath(); cx.arc(node[0], node[1], 7 * u, 0, Math.PI * 2); cx.fill(); }
      const lab = phone ? `#${b.rank}` : `${b.term!.toUpperCase()}, BRIDGE #${b.rank}`;
      const ly = node[1] + (side < 0 ? -22 : 30) * u, lf = monoFont(phone ? 13 : 12.5);
      const la = a * (1 - ss(meet, 0, 0.4)); // full labels give way to short ones when the plates meet
      if (la > 0.01) { knock(lab, node[0], ly, lf, la); word(lab, node[0], ly, 0, [50, 40, 60], .95 * la, lf); }
      if (meet > 0.4) { const sh = `#${b.rank}`; knock(sh, node[0], ly, monoFont(13), a * ss(meet, 0.4, 0.8)); word(sh, node[0], ly, 0, VIOLET, .95 * a * ss(meet, 0.4, 0.8), monoFont(13)); }
      if (!phone && la > 0.01) { const cnt = `${nAB} | ${nBC} PAPERS`; knock(cnt, node[0], ly + 16 * u, monoFont(11.5), la); word(cnt, node[0], ly + 16 * u, 0, [50, 40, 60], .85 * la, monoFont(11.5)); }
    }
  });
  // 1986: Swanson's inference, a keyline from the fingertips along the fish's path; behind the fish it prints violet in 1989.
  const key = ss(year, 1986.2, 1987.4), trail = 1 - ss(year, 1989.6, 1990.0);
  const M = [IW * 0.555, IH * 0.64];
  // On a phone the plates are stacked: the keyline is a short arc from the hands to the fish, beside them.
  const PH = { a: [IW * 0.20, IH * 0.70], ctl: [IW * 0.62, IH * 0.80], b: [IW * 0.32, IH * 0.98] };
  const P = phone
    ? (t: number) => [qb(1 - t, PH.a[0], PH.ctl[0], PH.b[0]), qb(1 - t, PH.a[1], PH.ctl[1], PH.b[1])]
    : (t: number) => [M[0] + qb(t, cStart[0], cCtl[0], cEnd[0]), M[1] + qb(t, cStart[1], cCtl[1], cEnd[1])];
  if (key > 0 && trail > 0) {
    const n = 90;
    cx.globalCompositeOperation = "multiply"; cx.setLineDash([22, 13]); cx.lineWidth = Math.max(7, 3 * u); cx.strokeStyle = "rgba(50,40,60,.85)";
    cx.beginPath(); let first = true;
    for (let i = 0; i <= n; i++) { const t = 1 - i / n; if (i / n > key || (!phone && t < meet) || (phone && meet > 0.3)) break; const [x, y] = P(t); if (first) cx.moveTo(x, y); else cx.lineTo(x, y); first = false; }
    cx.stroke(); cx.setLineDash([]);
    if (meet > 0 && !phone) {
      cx.lineWidth = Math.max(9, 4 * u); cx.lineCap = "round"; cx.strokeStyle = rgba(VIOLET, .9 * trail); cx.beginPath();
      for (let i = 0; i <= n; i++) { const t = i / n; if (t > meet) break; const [x, y] = P(t); if (i) cx.lineTo(x, y); else cx.moveTo(x, y); }
      cx.stroke();
    }
    if (key > .9 && meet < .05) {
      const pair = D.pair_by_year[String(D.cutoff)];
      const tx0 = phone ? IW * 0.26 : IW * 0.20, ty0 = phone ? IH * 1.72 : IH * 0.06;
      const lines = ["INFERRED, NOT YET A TRIAL"];
      if (pair?.p != null) lines.push(`AS OF ${D.cutoff}: MODEL SCORE ${f3(pair.p)}`, `90% INTERVAL ${f3(pair.lo!)} TO ${f3(pair.hi!)}`);
      const fsz = (phone ? 11.5 : 13.5) * u, lh = fsz * 1.45;
      cx.font = monoFont(phone ? 11.5 : 13.5);
      const wmax = Math.max(...lines.map((l) => cx.measureText(l).width));
      cx.globalCompositeOperation = "source-over"; cx.fillStyle = "rgba(246,241,229,.96)";
      cx.fillRect(tx0 - wmax / 2 - 10 * u, ty0 - fsz - 6 * u, wmax + 20 * u, lines.length * lh + 10 * u);
      cx.strokeStyle = "rgba(50,40,60,.9)"; cx.lineWidth = 1.5 * u;
      cx.strokeRect(tx0 - wmax / 2 - 10 * u, ty0 - fsz - 6 * u, wmax + 20 * u, lines.length * lh + 10 * u);
      lines.forEach((l, i) => word(l, tx0, ty0 + i * lh, 0, [50, 40, 60], .95, monoFont(phone ? 11.5 : 13.5)));
    }
  }
  // Violet dots: the papers that name both, above the fingertips, each in its year.
  D.reveal.forEach((w, k) => {
    const a = ss(year, w.year + 0.2, w.year + 0.6); if (!a) return;
    const [x, y] = phone ? P(0.5) : P(0);
    const dx = phone ? x + 18 * u + k * 46 * u : x - 70 * u + k * 46 * u, dy = phone ? y : y - 120 * u;
    cx.globalCompositeOperation = "multiply"; cx.fillStyle = rgba(VIOLET, .95 * a);
    cx.beginPath(); cx.arc(dx, dy, 8 * u, 0, Math.PI * 2); cx.fill();
    cx.globalCompositeOperation = "source-over"; cx.fillStyle = `rgba(246,241,229,${.92 * a})`;
    cx.fillRect(dx - 19 * u, dy - 28 * u, 38 * u, 18 * u);
    word(String(w.year), dx, dy - 14 * u, 0, VIOLET, .95 * a, monoFont(phone ? 11 : 12.5));
  });
  if (hold > 0) {
    const hit = Math.min(1, hold * 3), k = (phone ? 1.15 : 1) * (1.35 - 0.35 * hit);
    cx.save(); cx.translate(phone ? IW * 0.30 : IW * 0.56 + cdx * 0.15, phone ? IH * 0.92 : IH * 0.80); cx.rotate(-0.12); cx.scale(k, k);
    cx.globalAlpha = hit < 1 ? 0 : 1;
    cx.globalCompositeOperation = "source-over"; cx.fillStyle = "rgba(246,241,229,.86)"; cx.fillRect(-220, -48, 440, 96);
    cx.globalCompositeOperation = "multiply"; cx.strokeStyle = rgba(VIOLET, 1); cx.fillStyle = rgba(VIOLET, 1); cx.lineWidth = 5;
    cx.strokeRect(-230, -58, 460, 116); cx.lineWidth = 2; cx.strokeRect(-220, -48, 440, 96);
    cx.textAlign = "center"; cx.font = '800 46px "Big Shoulders Display"'; cx.fillText("PRINTED TOGETHER", 0, -2);
    cx.font = '500 20px "Martian Mono"'; cx.fillText(`${D.reveal_year} · DOUBLE-BLIND TRIAL`, 0, 32); cx.restore(); cx.globalAlpha = 1;
  }
  cx.restore();

  // Registration marks at two corners of the sheet: apart until the plates meet in register.
  if (!phone) {
    for (const [x, y] of [[box.x + 6, box.y + 18], [box.x + box.w - 6, box.y + box.h - 10]]) { regMark(x, y, -off * 2, PINK); regMark(x, y, off * 2, BLUE); }
  }

  const yshow = year >= 1984.5 && year < 1986.2 ? D.cutoff : year >= 1988.95 ? D.reveal_year : Math.min(Math.floor(year), 1988);
  $("year").textContent = String(yshow); $("year").className = "y" + (year >= 1988.95 ? " ink" : "");
  const bothNow = D.reveal.filter((w) => w.year <= Math.floor(yshow)).length;
  $("both").textContent = String(bothNow);
  $("both").className = bothNow ? "ink" : "";
  $("ylbl").textContent = year < 1984.5 ? "papers printed up to this year" : year < 1986.2 ? "31 December: Unlinked reads up to here" : year < 1988.95 ? "inferred: a keyline, not yet a trial" : "printed together";
  caption(year < 1988.95 ? Math.min(year, 1988.6) : 1989);
  const hero = $("hero");
  hero.style.opacity = String(1 - out); hero.style.transform = `translateY(${-out * 30}px)`; hero.style.pointerEvents = out > .5 ? "none" : "auto";
  hero.setAttribute("aria-hidden", out > .5 ? "true" : "false");
  $("cue").style.opacity = String(Math.max(0, 1 - out * 3));
  const lead = reduce && forced === null ? 0 : phone ? ss(year, 1990.38, 1990.55) : ss(year, 1990.1, 1990.35);
  $("clock").style.opacity = String(out);
  const leadEl = $("lead");
  leadEl.style.opacity = String(lead); leadEl.style.pointerEvents = lead > .5 ? "auto" : "none";
  if (!phone) leadEl.style.transform = `translateY(${(1 - lead) * 24}px)`;
  $("cap").style.opacity = String(reduce && forced === null ? 0 : 1 - lead);
  $("cap").style.visibility = out < .5 && !(reduce && forced === null) ? "hidden" : "visible"; // the hero owns the first screen
  if (!reduce && forced === null) requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------------------------
// Static parts filled from data
function appLink(extra = "") {
  const b = D.bridges.find((x) => x.rank !== null && x.b);
  return `${BASE}app/?case=${encodeURIComponent(D.case)}&year=${D.cutoff}${b ? `&b=${encodeURIComponent(b.b!)}` : ""}${extra}`;
}

function fillStatic() {
  $("engine").innerHTML = `<b>Relate ${esc(D.relate_version)}</b>, compiled to WebAssembly, runs the app in your tab. This case: <b>${D.store.nodes.toLocaleString("en-US")}</b> nodes, <b>${D.store.relationships.toLocaleString("en-US")}</b> relationships. Every count in the app opens its Cypher.`;
  for (const id of ["cta", "cta2"]) ($(id) as HTMLAnchorElement).href = appLink();
  ($("lead-cta") as HTMLAnchorElement).href = appLink("&play=1"); // the last card hands its climax to the app: it plays the years
  const pair = D.pair_by_year[String(D.cutoff)];
  $("lead-k").textContent = `Unlinked, graph as of 31 Dec ${D.cutoff}: ${D.a.name} and ${D.c.name}`;
  if (pair?.p != null) {
    $("lead-p").textContent = f3(pair.p);
    $("lead-iv").textContent = `model score, 90% interval ${f3(pair.lo!)} to ${f3(pair.hi!)}`;
  } else {
    $("lead-p").textContent = "no score";
    $("lead-iv").textContent = pair?.reason ?? "";
  }
  $("lead-note").textContent = `Probability that the two are printed together in at least 2 works within five years, from a model trained on another literature (${D.model.trained_on.split(",")[0]}). ${D.model.calibration_note}`;
  const list = $("lead-bridges");
  list.replaceChildren();
  const head = document.createElement("li");
  head.innerHTML = `<b>Swanson's bridges</b><span class="r" title="In brackets: the rank when sorted by paper count">rank of ${D.candidates} (by count)</span>`;
  list.append(head);
  for (const b of D.bridges) {
    const li = document.createElement("li");
    if (b.rank === null) li.className = "none";
    li.innerHTML = `<b>${esc(b.term ?? b.concept)}</b><span class="r">${b.rank === null ? "not ranked" : `#${b.rank}`} <span style="color:var(--ink-2)">(${b.count_rank === null ? "not ranked" : `#${b.count_rank}`})</span></span>`;
    list.append(li);
  }

  const sm = D.summary;
  if (sm) {
    const li = document.createElement("li");
    li.className = "recall";
    li.innerHTML = `<b>Recall at 10</b><span class="r">${f3(sm.recall_at_10)}</span><small>Same weakest link without idf ${f3(sm.plain_recall_at_10)}, paper count ${f3(sm.count_recall_at_10)}, random order ${D.random_recall_at_10 === null ? "n/a" : f3(D.random_recall_at_10)}.${sm.plain_recall_at_10 === sm.recall_at_10 ? " Here idf adds nothing over the plain weakest link." : ""}</small>`;
    list.append(li);
  }
  $("key").innerHTML = `<span><i style="background:var(--pink)"></i>${esc(D.a.name)} papers</span><span><i style="background:var(--blue)"></i>${esc(D.c.name)} papers</span><span><i style="background:var(--violet)"></i>both on one paper</span>`;

  const ranked = D.bridges.filter((b) => b.rank !== null).map((b) => `${esc(b.term!)} #${b.rank}`).join(", ");
  const unranked = D.bridges.filter((b) => b.rank === null).map((b) => esc(b.concept)).join(", ");
  $("how-closed").innerHTML = `On ${esc(D.a.name)} and ${esc(D.c.name)} as of ${D.cutoff}, Swanson's published bridges rank <b>${ranked}</b> of ${D.candidates} candidates${unranked ? `; ${unranked} is not ranked` : ""}. Recall at 10: <b>${D.recall_at_10.toFixed(3)}</b>; the same weakest link without idf ${D.summary ? D.summary.plain_recall_at_10.toFixed(3) : "n/a"}, ranking by paper count ${D.count_recall_at_10?.toFixed(3) ?? "n/a"}, a random order ${D.random_recall_at_10?.toFixed(3) ?? "n/a"}${D.summary && D.summary.plain_recall_at_10 === D.summary.recall_at_10 ? ": on this case idf adds nothing" : ""}.`;
  const t = D.open_target;
  $("how-open").innerHTML = t && t.rank === null
    ? `From ${esc(D.a.name)} alone, ${esc(D.c.name)} is <b>not</b> an open-discovery candidate in this corpus: <b>${t.open_corpus_works_by_cutoff}</b> works of the open corpus mention it by ${D.cutoff}. The app shows the open ranking as it is.`
    : t ? `From ${esc(D.a.name)} alone, ${esc(D.c.name)} ranks #${t.rank} in open discovery.` : "";

  // Benchmark: the claims of eval/results/scoreboard.json, as a chart and as sentences.
  $("claims").innerHTML = dumbbell(D.scoreboard.claims) + claimList(D.scoreboard.claims);
  $("abc").innerHTML = abcDiagram();
  $("bench-cmd").innerHTML = `Reproduce: <code>${esc(D.scoreboard.command)}</code> rebuilds the file from the frozen results in <a href="${REPO}/tree/main/eval/results">eval/results/</a>. Protocol written before the results: <a href="${REPO}/blob/main/${esc(D.scoreboard.protocol)}">${esc(D.scoreboard.protocol)}</a>. Full report: <a href="${REPO}/blob/main/eval/results/REPORT.md">REPORT.md</a>.`;

  $("cmds").innerHTML = [
    `<span class="c"># replay Swanson's fish oil case (Node 22.18 or later)</span>`,
    `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz swanson raynaud-fish-oil`,
    ``,
    `<span class="c"># one named query, its Cypher printed</span>`,
    `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz query ${esc(D.case)} \\`,
    `  closed-discovery a=${esc(D.a.id)} c=${esc(D.c.id)} year=${D.cutoff}`,
    ``,
    `<span class="c"># the same graph for your assistant, read-only: this builds the store</span>`,
    `<span class="c"># and prints the exact "claude mcp add" line with its absolute path</span>`,
    `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp ${esc(D.case)}`,
    ``,
    `<span class="c"># from a clone instead: build the stores, then add the server</span>`,
    `node pipeline/cli.ts store`,
    `claude mcp add unlinked -- relate serve --mcp stdio \\`,
    `  --database ./data/${esc(D.case)}.rl --read-only`,
    ``,
    `<span class="c"># the Relate CLI, pinned to 1.6.0 (macOS arm64 shown; darwin-amd64,</span>`,
    `<span class="c"># linux-amd64, linux-arm64 and windows-amd64.exe on the same release)</span>`,
    `curl -fsSL -o relate https://github.com/relatedb/relate/releases/download/v1.6.0/relate-darwin-arm64`,
    `chmod +x relate && ./relate --version`,
  ].join("\n");
  $("times").innerHTML = D.run_times.length
    ? `<h3>Measured, <a href="${REPO}/blob/main/docs/run-times.md">docs/run-times.md</a></h3><table>${D.run_times.map((r) => `<tr><td><code>${esc(r.command)}</code></td><td><b>${esc(r.measured)}</b></td><td>${esc(r.context)}</td></tr>`).join("")}</table>`
    : "";
  $("refs").innerHTML = D.reveal.map((w) => `${w.year}: ${w.doi ? `<a href="${esc(w.doi)}">${esc(w.title)}</a>` : esc(w.title)}`).join(". ") + ". Leads, not findings.";
}

async function fillQuery() {
  try {
    const text = await (await fetch(`${BASE}queries/edge-evidence.cypher`)).text();
    const body = text.split("\n").filter((l) => !l.startsWith("//")).join("\n").trim();
    $("q-edge").innerHTML = `<span class="c">// queries/edge-evidence.cypher, run in this page by the app</span>\n` + esc(body).replace(/\$(\w+)/g, '<span class="pr">$$$1</span>');
  } catch {
    $("q-edge").textContent = "queries/edge-evidence.cypher";
  }
}

/** Warm the app's heaviest downloads once the landing is idle (the engine and the hero snapshot). */
function prefetch() {
  const go = () => {
    for (const href of [wasmUrl, `${BASE}snapshots/${D.case}/nodes.jsonl`, `${BASE}snapshots/${D.case}/rels.jsonl`]) {
      const l = document.createElement("link"); l.rel = "prefetch"; l.href = href; document.head.append(l);
    }
  };
  if ("requestIdleCallback" in window) (window as any).requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 2500);
}

/** A, the ranked Swanson bridges, C as of the cutoff: every edge is a row of dots, one dot per paper. */
function abcDiagram() {
  const W = 1100, H = 330, ax = 90, bx = 560, cxp = 1010, my = 150;
  const ranked = D.bridges.filter((b) => b.rank !== null && b.n_ab !== null && b.n_bc !== null);
  const by = (i: number) => ranked.length <= 1 ? my : 70 + (i * 160) / (ranked.length - 1);
  const dots = (x1: number, y1: number, x2: number, y2: number, n: number, col: string) => {
    let s = "";
    const shown = Math.min(n, 60);
    for (let i = 0; i < shown; i++) {
      const t = (i + 1) / (shown + 1);
      s += `<circle cx="${(x1 + (x2 - x1) * t).toFixed(1)}" cy="${(y1 + (y2 - y1) * t).toFixed(1)}" r="4.2" fill="${col}" style="mix-blend-mode:multiply"/>`;
    }
    return s;
  };
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(D.a.name)} and ${esc(D.c.name)} as of ${D.cutoff}, through Swanson's bridges; one dot per paper">`;
  const nA = countUpTo(D.a.years, D.cutoff), nC = countUpTo(D.c.years, D.cutoff);
  s += `<path d="M${ax} ${my + 26} C ${ax + 120} ${H + 10}, ${cxp - 120} ${H + 10}, ${cxp} ${my + 26}" fill="none" stroke="var(--graphite)" stroke-width="2.4" stroke-dasharray="9 7"/>`;
  s += `<text x="${(ax + cxp) / 2}" y="${H - 18}" text-anchor="middle" class="dl">no paper names both by ${D.cutoff}: inferred</text>`;
  ranked.forEach((b, i) => {
    s += dots(ax, my, bx, by(i), b.n_ab!, "var(--pink)") + dots(bx, by(i), cxp, my, b.n_bc!, "var(--blue)");
    s += `<circle cx="${bx - 2}" cy="${by(i)}" r="11" fill="var(--paper)" stroke="var(--pink)" stroke-width="3"/><circle cx="${bx + 2}" cy="${by(i) + 1}" r="11" fill="none" stroke="var(--blue)" stroke-width="3" style="mix-blend-mode:multiply"/>`;
    const up = by(i) <= my;
    s += `<text x="${bx}" y="${up ? by(i) - 22 : by(i) + 34}" text-anchor="middle" class="bn" paint-order="stroke" stroke="var(--paper)" stroke-width="6">${esc(b.term!)} <tspan class="dm">bridge #${b.rank}</tspan></text>`;
    const lab = (x1: number, y1: number, x2: number, y2: number, t: string, cls: string) => {
      const x = x1 + (x2 - x1) * 0.5, y = y1 + (y2 - y1) * 0.5;
      return `<text x="${x}" y="${y + (up ? -12 : 22)}" text-anchor="middle" class="dn ${cls}" paint-order="stroke" stroke="var(--paper)" stroke-width="5">${t}</text>`;
    };
    s += lab(ax, my, bx, by(i), `${b.n_ab} papers with both`, "p") + lab(bx, by(i), cxp, my, `${b.n_bc} papers with both`, "b");
  });
  s += `<circle cx="${ax}" cy="${my}" r="22" fill="var(--pink)"/><text x="${ax}" y="${my + 50}" text-anchor="middle" class="an">${esc(D.a.name)}</text><text x="${ax}" y="${my + 68}" text-anchor="middle" class="dm">A, ${nA} papers</text>`;
  s += `<circle cx="${cxp}" cy="${my}" r="22" fill="var(--blue)"/><text x="${cxp}" y="${my + 50}" text-anchor="middle" class="an">${esc(D.c.name)}</text><text x="${cxp}" y="${my + 68}" text-anchor="middle" class="dm">C, ${nC} papers</text>`;
  return s + "</svg>";
}

// Capture hook for recordings: window.__setP(p) renders one exact frame.
(window as any).__setP = (p: number) => { forced = p; frame(); };

async function main() {
  D = await (await fetch(`${BASE}landing.json`)).json();
  CAPS = captions();
  $("cue").textContent = `Scroll: the papers print year by year, ${START} to ${D.reveal_year}`;
  fillStatic();
  void fillQuery();
  const [mA, mC, paper] = await Promise.all([load(`${BASE}img/b-plate-pink.webp`), load(`${BASE}img/b-plate-blue.webp`), load(`${BASE}img/b-paper.webp`), document.fonts.ready]);
  // Papers that name both are the violet dots; the plates hold the rest.
  const bothYears = D.reveal.map((w) => w.year);
  const minus = (years: number[]) => { const left = [...years]; for (const y of bothYears) { const i = left.lastIndexOf(y); if (i >= 0) left.splice(i, 1); } return left; };
  dotsA = dotsFor(alphaOf(mA, true), minus(D.a.years), 3);
  dotsC = dotsFor(alphaOf(mC, false), minus(D.c.years), 9);
  const tint = (m: HTMLImageElement, col: number[]) => {
    const c = document.createElement("canvas"); c.width = IW; c.height = IH; const g = c.getContext("2d")!;
    g.fillStyle = rgba(col, 1); g.fillRect(0, 0, IW, IH); g.globalCompositeOperation = "destination-in"; g.drawImage(m, 0, 0, IW, IH);
    g.globalCompositeOperation = "destination-out";
    if (col === PINK) g.fillRect(IW * 0.535, 0, IW, IH); // the pink plate's stray ink on the fish side, as in alphaOf
    const img = new Image(); img.src = c.toDataURL(); return img;
  };
  plateA = tint(mA, PINK); plateC = tint(mC, BLUE);
  const pc = document.createElement("canvas"); pc.width = pc.height = 384; pc.getContext("2d")!.drawImage(paper as HTMLImageElement, 0, 0, 384, 384); paperPat = pc;
  resize();
  addEventListener("resize", resize);
  if (forced !== null) (window as any).__setP(forced); else frame();
  prefetch();
}

main().catch((e) => {
  console.error(e);
  $("capk").textContent = "The print could not load.";
  $("capt").textContent = String(e instanceof Error ? e.message : e);
  $("cap").classList.remove("hidden");
});
