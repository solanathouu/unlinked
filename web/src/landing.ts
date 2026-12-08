// Landing: a two-plate riso print driven by the hero snapshot (landing.json, generated at build time from
// data/snapshots/raynaud-fish-oil and eval/results/scoreboard.json by web/vite.config.ts).
// One dot = one paper of the case corpus, printed in its publication year: the pink plate holds every
// work mentioning A, the blue plate every work mentioning C, violet dots the works mentioning both.
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

type Bridge = { concept: string; term: string | null; b: string | null; rank: number | null; count_rank: number | null; n_ab: number | null; n_bc: number | null; shared_from: number | null };
type Pair = { p: number | null; lo: number | null; hi: number | null; abstain: boolean; reason: string; after_cutoff: boolean };
type Claim = { id: string; text: string; path: string; value: number; ci95_path: string | null; ci95: [number, number] | null };
type Landing = {
  case: string; cutoff: number; reveal_year: number; reveal_label: string; command: string; method: string;
  a: { id: string; name: string; years: number[] }; c: { id: string; name: string; years: number[] };
  candidates: number; recall_at_10: number; count_recall_at_10: number | null; bridges: Bridge[];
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
function regMark(x: number, y: number, dx: number, col: number[]) {
  cx.globalCompositeOperation = "multiply"; cx.strokeStyle = rgba(col, .95); cx.lineWidth = 1.6;
  cx.beginPath(); cx.arc(x + dx, y, 11, 0, Math.PI * 2); cx.moveTo(x + dx - 18, y); cx.lineTo(x + dx + 18, y); cx.moveTo(x + dx, y - 18); cx.lineTo(x + dx, y + 18); cx.stroke();
}

const START = 1955;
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
  const minX = Math.min(0, IW * 0.52 + cdx), maxX = Math.max(IW * 0.5, IW * 0.99 + cdx), minY = 0, maxY = Math.max(IH, IH + cdy) + (phone ? IH * 0.26 : 0);
  const cw = maxX - minX, ch = maxY - minY;
  const leadIn = reduce && forced === null ? 0 : ss(year, 1990.1, 1990.35);
  const box0 = phone ? { x: 10, y: out ? H * 0.17 : H * 0.62, w: W - 20, h: out ? H * 0.58 : H * 0.36 }
    : { x: lerp(W * 0.42, W * 0.05, out), y: lerp(108, 100, out), w: lerp(W * 0.56, W * 0.74, out), h: lerp(H - 170, H - 250, out) };
  const box = phone ? box0 : { x: lerp(box0.x, W * 0.03, leadIn), y: box0.y, w: lerp(box0.w, W * 0.58, leadIn), h: box0.h };
  const hold = ss(year, 1989.5, 1990.1);
  const sc = Math.min(box.w / cw, box.h / ch) * (1 + 0.04 * meet + 0.03 * hold);
  const ox = box.x + (box.w - cw * sc) / 2 - minX * sc, oy = box.y + (box.h - ch * sc) / 2 - minY * sc + (phone ? 0 : 22 * meet);
  const jit = reduce || forced !== null ? 0 : Math.sin((now - t0) / 650) * 0.9;
  const off = 5 * (1 - meet) + jit;

  cx.save(); cx.translate(ox, oy); cx.scale(sc, sc);
  cx.globalCompositeOperation = "multiply";
  for (const [list, col, dx, dy] of [[dotsA, PINK, -off, -off * 0.4], [dotsC, BLUE, cdx + off, cdy + off * 0.4]] as const) {
    cx.fillStyle = rgba(col, .95); cx.beginPath();
    for (const d of list) {
      const age = year - d.yr; if (age < 0) continue;
      const s = d.s * Math.min(1, 0.35 + age * 1.6);
      cx.moveTo(d.x + dx + s, d.y + dy); cx.arc(d.x + dx, d.y + dy, s, 0, Math.PI * 2);
    }
    cx.fill();
  }
  // The fish plate's outline stays faint until it is printed: a light keyline of the unprinted sheet.
  if (year < 1975) { cx.globalAlpha = 0.05 * (1 - ss(year, 1960, 1975)); cx.drawImage(plateA, 0, 0); cx.drawImage(plateC, cdx, cdy); cx.globalAlpha = 1; }

  // Shared terms (closed-discovery bridges with a rank), each appearing in the year it is first printed on both sides.
  const fs = phone ? 54 : 42;
  const pX = phone ? IW * 0.26 : IW * 0.17, pY = phone ? IH * 0.04 : IH * 0.03;
  const bX = phone ? IW * 0.26 : IW * 0.80, bY = phone ? IH * 1.74 : IH * 1.04;
  const away = ss(meet, 0.05, 0.45), onto = ss(meet, 0.55, 0.95);
  const shared = D.bridges.filter((b) => b.shared_from !== null && b.term).sort((x, y) => x.shared_from! - y.shared_from!);
  shared.forEach((b, k) => {
    const a = ss(year, b.shared_from!, b.shared_from! + 1.2); if (!a) return;
    const t = b.term!.toUpperCase();
    word(t, pX - off * 0.4, pY + k * fs * 1.05, fs, PINK, .95 * a);
    if (away < 1) word(t, bX + off * 0.4, bY + k * fs * 1.05, fs, BLUE, .95 * a * (1 - away));
    if (onto > 0) word(t, pX, pY + k * fs * 1.05, fs, BLUE, .95 * onto);
  });
  // Per-plate counters (works up to the year shown, frozen at the cutoff: later only papers naming both were fetched).
  if (year < 1986.2) {
    const c = ss(year, START + 1, START + 3) * (1 - ss(year, 1985.6, 1986.2));
    const yc = Math.min(Math.floor(year), D.cutoff);
    const mono = `500 ${phone ? 28 : 22}px "Martian Mono"`;
    word(`${D.a.name.toUpperCase()}: ${countUpTo(D.a.years, yc)} PAPERS`, pX, pY + Math.max(1, shared.length) * fs * 1.05 + fs * 0.6, 0, PINK, .95 * c, mono);
    word(`${D.c.name.toUpperCase()}: ${countUpTo(D.c.years, yc)} PAPERS`, bX, bY + Math.max(1, shared.length) * fs * 1.05 + fs * 0.6, 0, BLUE, .95 * c, mono);
    const nx = IW * 0.56, ny = IH * 0.24;
    const both = D.reveal.filter((w) => w.year <= yc).length;
    if (!phone) word("BOTH INKS", nx, ny, 0, [60, 40, 90], .9 * c, mono); if (!phone) word("ON ONE PAPER", nx, ny + 30, 0, [60, 40, 90], .9 * c, mono); if (!phone) word(String(both), nx, ny + 64, 0, [60, 40, 90], .9 * c, `500 ${phone ? 36 : 30}px "Martian Mono"`);
  }
  // 1986: Swanson's inference, a keyline from the fingertips to the fish; behind the fish it prints violet in 1989.
  const key = ss(year, 1986.2, 1987.4), trail = 1 - ss(year, 1989.6, 1990.0);
  const M = [IW * 0.555, IH * 0.64];
  const P = (t: number) => [M[0] + qb(t, cStart[0], cCtl[0], cEnd[0]), M[1] + qb(t, cStart[1], cCtl[1], cEnd[1])];
  if (key > 0 && trail > 0) {
    const n = 90;
    cx.globalCompositeOperation = "multiply"; cx.setLineDash([22, 13]); cx.lineWidth = 7; cx.strokeStyle = "rgba(50,40,60,.85)";
    cx.beginPath(); let first = true;
    for (let i = 0; i <= n; i++) { const t = 1 - i / n; if (i / n > key || t < meet) break; const [x, y] = P(t); if (first) cx.moveTo(x, y); else cx.lineTo(x, y); first = false; }
    cx.stroke(); cx.setLineDash([]);
    if (meet > 0) {
      cx.lineWidth = 9; cx.lineCap = "round"; cx.strokeStyle = rgba(VIOLET, .9 * trail); cx.beginPath();
      for (let i = 0; i <= n; i++) { const t = i / n; if (t > meet) break; const [x, y] = P(t); if (i) cx.lineTo(x, y); else cx.moveTo(x, y); }
      cx.stroke();
    }
    if (key > .9 && meet < .05) {
      const pair = D.pair_by_year[String(D.cutoff)];
      const tx0 = phone ? IW * 0.26 : IW * 0.47, ty0 = phone ? IH * 0.70 : IH * 0.13;
      const lines = ["INFERRED, NOT YET A TRIAL"];
      if (pair?.p != null) lines.push(`AS OF ${D.cutoff}: MODEL SCORE ${f3(pair.p)}`, `90% INTERVAL ${f3(pair.lo!)} TO ${f3(pair.hi!)}`);
      const fsz = phone ? 26 : 24;
      cx.font = `500 ${fsz}px "Martian Mono"`;
      const wmax = Math.max(...lines.map((l) => cx.measureText(l).width));
      cx.globalCompositeOperation = "source-over"; cx.fillStyle = "rgba(246,241,229,.94)";
      cx.fillRect(tx0 - wmax / 2 - 14, ty0 - fsz - 8, wmax + 28, lines.length * (fsz + 10) + 16);
      lines.forEach((l, i) => word(l, tx0, ty0 + i * (fsz + 10), 0, [50, 40, 60], .95, `500 ${fsz}px "Martian Mono"`));
    }
  }
  // Violet dots: the papers that name both, near the fingertips, each in its year.
  D.reveal.forEach((w, k) => {
    const a = ss(year, w.year + 0.2, w.year + 0.6); if (!a) return;
    const [x, y] = P(0);
    const dx = x + 30 + k * (phone ? 120 : 96), dy = y + 30;
    cx.globalCompositeOperation = "multiply"; cx.fillStyle = rgba(VIOLET, .95 * a);
    cx.beginPath(); cx.arc(dx, dy, 14, 0, Math.PI * 2); cx.fill();
    word(String(w.year), dx, dy + 44, 0, VIOLET, .95 * a, `500 ${phone ? 30 : 20}px "Martian Mono"`);
  });
  if (hold > 0) {
    const hit = Math.min(1, hold * 3);
    cx.save(); cx.translate(phone ? IW * 0.26 : IW * 0.56 + cdx * 0.15, phone ? IH * 0.92 : IH * 0.80); cx.rotate(-0.12); cx.scale(1.35 - 0.35 * hit, 1.35 - 0.35 * hit);
    cx.globalCompositeOperation = "multiply"; cx.globalAlpha = hit < 1 ? 0 : 1; cx.strokeStyle = rgba(VIOLET, 1); cx.fillStyle = rgba(VIOLET, 1); cx.lineWidth = 5;
    cx.strokeRect(-230, -58, 460, 116); cx.lineWidth = 2; cx.strokeRect(-220, -48, 440, 96);
    cx.textAlign = "center"; cx.font = '800 46px "Big Shoulders Display"'; cx.fillText("PRINTED TOGETHER", 0, -2);
    cx.font = '500 20px "Martian Mono"'; cx.fillText(`${D.reveal_year} · DOUBLE-BLIND TRIAL`, 0, 32); cx.restore(); cx.globalAlpha = 1;
  }
  cx.restore();

  for (const [x, y] of [[ox + cw * sc + minX * sc + 70, oy + ch * sc * 0.45], [ox + cw * sc + minX * sc + 70, oy + ch * sc - 40]]) {
    regMark(x, y, -off * 2, PINK); regMark(x, y, off * 2, BLUE);
  }

  const yshow = year >= 1984.5 && year < 1986.2 ? D.cutoff : year >= 1988.95 ? D.reveal_year : Math.min(Math.floor(year), 1988);
  $("year").textContent = String(yshow); $("year").className = "y" + (year >= 1988.95 ? " ink" : "");
  $("ylbl").textContent = year < 1984.5 ? "papers printed up to this year" : year < 1986.2 ? "31 December: Unlinked reads up to here" : year < 1988.95 ? "inferred: a keyline, not yet a trial" : "printed together";
  caption(year < 1988.95 ? Math.min(year, 1988.6) : 1989);
  const hero = $("hero");
  hero.style.opacity = String(1 - out); hero.style.transform = `translateY(${-out * 30}px)`; hero.style.pointerEvents = out > .5 ? "none" : "auto";
  hero.setAttribute("aria-hidden", out > .5 ? "true" : "false");
  const lead = reduce && forced === null ? 0 : phone ? ss(year, 1990.38, 1990.55) : ss(year, 1990.1, 1990.35);
  $("clock").style.opacity = String(out * (1 - lead));
  const leadEl = $("lead");
  leadEl.style.opacity = String(lead); leadEl.style.pointerEvents = lead > .5 ? "auto" : "none";
  if (!phone) leadEl.style.transform = `translateY(calc(-50% + ${(1 - lead) * 24}px))`;
  $("cap").style.opacity = String(reduce && forced === null ? 0 : 1 - lead);
  if (phone) $("cap").style.visibility = out < .5 ? "hidden" : "visible";
  if (!reduce && forced === null) requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------------------------
// Static parts filled from data
function appLink(extra = "") {
  const b = D.bridges.find((x) => x.rank !== null && x.b);
  return `${BASE}app/?case=${encodeURIComponent(D.case)}&year=${D.cutoff}${b ? `&b=${encodeURIComponent(b.b!)}` : ""}${extra}`;
}

function fillStatic() {
  for (const id of ["cta", "cta2", "lead-cta"]) ($(id) as HTMLAnchorElement).href = appLink();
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
  head.innerHTML = `<b>Swanson's bridges, closed discovery</b><span class="r">rank of ${D.candidates}</span><small>Method ${esc(D.method)} frozen before the run. Count baseline in brackets.</small>`;
  list.append(head);
  for (const b of D.bridges) {
    const li = document.createElement("li");
    if (b.rank === null) li.className = "none";
    li.innerHTML = `<b>${esc(b.term ?? b.concept)}</b><span class="r">${b.rank === null ? "not ranked" : `#${b.rank}`} <span style="color:var(--ink-2)">(${b.count_rank === null ? "not ranked" : `#${b.count_rank}`})</span></span>`;
    list.append(li);
  }

  $("key").innerHTML = `<span><i style="background:var(--pink)"></i>${esc(D.a.name)} papers</span><span><i style="background:var(--blue)"></i>${esc(D.c.name)} papers</span><span><i style="background:var(--violet)"></i>both on one paper</span>`;

  const ranked = D.bridges.filter((b) => b.rank !== null).map((b) => `${esc(b.term!)} #${b.rank}`).join(", ");
  const unranked = D.bridges.filter((b) => b.rank === null).map((b) => esc(b.concept)).join(", ");
  $("how-closed").innerHTML = `On ${esc(D.a.name)} and ${esc(D.c.name)} as of ${D.cutoff}, Swanson's published bridges rank <b>${ranked}</b> of ${D.candidates} candidates${unranked ? `; ${unranked} is not ranked` : ""}. Recall at 10: <b>${D.recall_at_10.toFixed(3)}</b>, against <b>${D.count_recall_at_10?.toFixed(3) ?? "n/a"}</b> for ranking by paper count.`;
  const t = D.open_target;
  $("how-open").innerHTML = t && t.rank === null
    ? `From ${esc(D.a.name)} alone, ${esc(D.c.name)} is <b>not</b> an open-discovery candidate in this corpus: <b>${t.open_corpus_works_by_cutoff}</b> works of the open corpus mention it by ${D.cutoff}. The app shows the open ranking as it is.`
    : t ? `From ${esc(D.a.name)} alone, ${esc(D.c.name)} ranks #${t.rank} in open discovery.` : "";

  // Benchmark claims, grouped, each value linked to its path in scoreboard.json.
  const groups: Array<[string, (id: string) => boolean]> = [
    ["Main benchmark: graph frozen at the end of 2014, links 2015 to 2019", (id) => id.startsWith("main_") && !id.startsWith("main_ratio")],
    ["Calibration", (id) => id.startsWith("main_ratio") || id === "era_ratio" || id === "transfer_ratio"],
    ["Robustness, transfer and the Swanson era", (id) => ["robust_auc", "transfer_as_is", "transfer_trained", "era_auc", "era_pa_auc"].includes(id)],
    ["Relate check", (id) => id.startsWith("relate_")],
  ];
  const box = $("claims");
  const sbUrl = `${REPO}/blob/main/eval/results/scoreboard.json`;
  for (const [title, pick] of groups) {
    const items = D.scoreboard.claims.filter((c) => pick(c.id));
    if (!items.length) continue;
    const h = document.createElement("h3"); h.textContent = title; box.append(h);
    for (const c of items) {
      const row = document.createElement("div");
      row.className = "claim" + (/loses/i.test(c.text) ? " loss" : "");
      const isAuc = c.path.endsWith("roc_auc.value") && c.ci95;
      const x = (v: number) => `${((v - 0.5) / 0.5) * 100}%`;
      const ax = isAuc
        ? `<div class="ax" aria-hidden="true"><div class="line"></div><div class="ci" style="left:${x(c.ci95![0])};width:calc(${x(c.ci95![1])} - ${x(c.ci95![0])})"></div><div class="pt" style="left:${x(c.value)}"></div><span class="t" style="left:0">0.5</span><span class="t" style="left:50%">0.75</span><span class="t" style="left:100%">1</span></div>`
        : `<div class="ax" aria-hidden="true"></div>`;
      const shown = Number.isInteger(c.value) ? String(c.value) : c.value < 0.1 ? c.value.toFixed(3) : c.value >= 2 ? c.value.toFixed(2) : c.value.toFixed(3);
      const ci = c.ci95 ? `95% CI ${c.ci95[0].toFixed(3)} to ${c.ci95[1].toFixed(3)}` : "";
      row.innerHTML = `<p>${esc(c.text)}</p>${ax}<a class="v" href="${sbUrl}" title="${esc(c.path)}"><b>${shown}</b><span>${ci}</span><span>${esc(c.path).replace(/\./g, ".<wbr>")}</span></a>`;
      box.append(row);
    }
  }
  $("bench-cmd").innerHTML = `Reproduce: <code>${esc(D.scoreboard.command)}</code> rebuilds the file from the frozen results in <a href="${REPO}/tree/main/eval/results">eval/results/</a>. Protocol written before the results: <a href="${REPO}/blob/main/${esc(D.scoreboard.protocol)}">${esc(D.scoreboard.protocol)}</a>. Full report: <a href="${REPO}/blob/main/eval/results/REPORT.md">REPORT.md</a>.`;

  $("cmds").innerHTML = [
    `<span class="c"># replay the three Swanson cases (Node 22.18 or later)</span>`,
    `npx -y github:solanathouu/unlinked swanson`,
    ``,
    `<span class="c"># one named query, its Cypher printed</span>`,
    `npx -y github:solanathouu/unlinked query ${esc(D.case)} \\`,
    `  closed-discovery a=${esc(D.a.id)} c=${esc(D.c.id)} year=${D.cutoff}`,
    ``,
    `<span class="c"># the same graph for your assistant, read-only (relate CLI 1.6.0)</span>`,
    `npx -y github:solanathouu/unlinked mcp ${esc(D.case)}`,
    `claude mcp add unlinked -- relate serve --mcp stdio \\`,
    `  --database ./data/${esc(D.case)}.rl --read-only`,
  ].join("\n");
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

// Capture hook for recordings: window.__setP(p) renders one exact frame.
(window as any).__setP = (p: number) => { forced = p; frame(); };

async function main() {
  D = await (await fetch(`${BASE}landing.json`)).json();
  CAPS = captions();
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
