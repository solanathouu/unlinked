// Unlinked, demo film (1:56). Every frame is drawn by render(t) on a 1920x1080 canvas.
// Art direction: the site's riso print (paper, pink plate = fish oil, blue plate = Raynaud's, violet = both).
// The violet thread is the film's single through-line: absent in the hook (0 papers mention both), drawn by Swanson,
// then the title's underline, the text cursor, the Cypher edges, the critic's strike, the proof's dumbbell, the logo.
// Numbers and quotes come from data.js (generated from committed files by data.mjs). Footage = screen takes of the
// live site (record.mjs), served by render.mjs at /rec/<take>/.
'use strict';
const W = 1920, H = 1080, DUR = 116;
window.DUR = DUR;
const BPM = 128, BEAT = 60 / BPM, BAR = 4 * BEAT;
const bar = (n) => n * BAR;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');

// ---------- timeline (seconds; every scene starts on a bar line) ----------
const T = {
  hook: 0, swan: bar(4), title: bar(8), quest: bar(10), qfoot: bar(12), agents: bar(14),
  cypher: bar(24), cyfoot: bar(26.5), critic: bar(28), crMotion: bar(28), crFoot: bar(30.5), answer: bar(32), ansfoot: bar(34), cy2: bar(36),
  dc: bar(38), brk: bar(40), proof: bar(42), bench: bar(46), lose: bar(50), run: bar(53), end: bar(58), logo: bar(59),
};
window.T = T;

// ---------- palette (site tokens, web/src/tokens.css, as sRGB) ----------
const C = {
  paper: '#f4efe3', sheet: '#fbf8f0', ink: '#221c3d', ink2: '#555a70', graphite: '#8a8479', rule: '#d9d3c4',
  pink: '#ff4f9e', pinkI: '#e0287a', blue: '#2f55c4', blueI: '#1f3a96', violet: '#5b2a9e', plate: '#2c4fbd', yellow: '#f2c230',
};
const F = {
  disp: (s, w = 900) => `${w} ${s}px "Big Shoulders Display"`,
  sans: (s, w = 600) => `${w} ${s}px "Hanken Grotesk"`,
  mono: (s, w = 400) => `${w} ${s}px "Martian Mono"`,
};

// ---------- maths ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  lin: (t) => t,
  qOut: (t) => 1 - (1 - t) * (1 - t),
  cOut: (t) => 1 - Math.pow(1 - t, 3),
  cInOut: (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  xOut: (t) => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  xIn: (t) => t <= 0 ? 0 : Math.pow(2, 10 * t - 10),
  xInOut: (t) => t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  back: (t) => { if (t <= 0) return 0; const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  elastic: (t) => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * Math.PI / 3)) + 1,
};
const seg = (t, a, b, e = E.lin) => e(clamp((t - a) / (b - a)));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function gauss(r) { const u = r() || 1e-9, v = r(); return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v), -2.4, 2.4); }
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const boil = (t) => Math.floor(t * 12); // riso "boil": textures and wobble step at 12 per second

// ---------- assets ----------
const IMG = {};
function loadImg(name, src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => { IMG[name] = i; res(); }; i.onerror = rej; i.src = src; }); }

// ---------- footage ----------
const TAKE = {};
const cache = new Map();
async function loadTake(name) { TAKE[name] = await (await fetch(`/rec/${name}/index.json`)).json(); }
function frameUrl(name, tt) {
  const k = TAKE[name]; let lo = 0, hi = k.ts.length - 1;
  if (tt <= k.ts[0]) return `/rec/${name}/${k.files[0]}`;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (k.ts[m] <= tt) lo = m; else hi = m - 1; }
  return `/rec/${name}/${k.files[lo]}`;
}
async function getFrame(url) {
  if (cache.has(url)) { const v = cache.get(url); cache.delete(url); cache.set(url, v); return v; }
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  cache.set(url, bmp);
  while (cache.size > 14) { const [k, v] = cache.entries().next().value; v.close && v.close(); cache.delete(k); }
  return bmp;
}

// A shot: take, video times [a, b], source start s0, speed sp, crop c0 -> c1 (CSS px of the 1920x1080 page), dest d.
const SH = {
  q:     { take: 'fish', a: T.qfoot, b: T.agents + .4, s0: 7.0, sp: 1, c0: [0, 0, 1920, 1080], c1: [0, 0, 1360, 765], d: [0, 0, W, H], full: 1, pre: 1.2 },
  ag0:   { take: 'fish', a: T.agents, b: T.agents + 3.75, s0: 8.7, sp: 1, c0: [0, 64, 700, 394], c1: [0, 84, 560, 315] },
  ag1:   { take: 'fish', a: T.agents + 3.75, b: T.agents + 7.5, s0: 10.0, sp: 1.85, c0: [560, 300, 900, 506], c1: [600, 320, 820, 461] },
  ag2:   { take: 'fish', a: T.agents + 7.5, b: T.agents + 11.25, s0: 19.6, sp: 1, c0: [330, 64, 1500, 844], c1: [380, 70, 1400, 788] },
  ag3:   { take: 'fish', a: T.agents + 11.25, b: T.agents + 15, s0: 21.6, sp: 1, c0: [1100, 70, 820, 461], c1: [1480, 90, 440, 248] },
  ag4:   { take: 'fish', a: T.agents + 15, b: T.cypher + .4, s0: 22.0, sp: 1, c0: [0, 680, 680, 383], c1: [0, 830, 440, 248] },
  log:   { take: 'fish', a: T.cyfoot, b: T.critic, s0: 21.2, sp: 1, c0: [340, 860, 620, 232], c1: [346, 866, 600, 225] },
  stamp: { take: 'fish', a: T.crFoot, b: T.answer + .3, s0: 22.5, sp: 1, c0: [1240, 80, 680, 383], c1: [1300, 90, 620, 349] },
  fly:   { take: 'fish', a: T.ansfoot, b: T.cy2, s0: 27.3, sp: 1, c0: [0, 0, 1920, 1080], c1: [200, 60, 1560, 878], d: [0, 0, W, H], full: 1 },
  cyph:  { take: 'fish', a: T.cy2, b: T.dc, s0: 34.2, sp: 1, c0: [1000, 450, 920, 517], c1: [1080, 540, 840, 473] },
};
function shotSrc(sh, t) { return sh.s0 + (t - sh.a) * sh.sp; }
function needs(t) {
  const out = [];
  for (const sh of Object.values(SH)) if (t >= sh.a - (sh.pre || .05) && t <= sh.b + .05) out.push(frameUrl(sh.take, shotSrc(sh, clamp(t, sh.a, sh.b))));
  return out;
}
// draws a shot into rect d; crop animates c0 -> c1 over the shot (eased), alpha a
function drawShot(c, id, t, d, alpha = 1) {
  const sh = SH[id]; const k = TAKE[sh.take]; const tt = shotSrc(sh, clamp(t, sh.a, sh.b));
  const url = frameUrl(sh.take, tt); const bmp = cache.get(url); if (!bmp) return null;
  const p = seg(t, sh.a, sh.b, E.cInOut);
  const cr = sh.c0.map((v, i) => lerp(v, sh.c1[i], p));
  const s = k.dpr;
  c.save(); c.globalAlpha = alpha;
  c.drawImage(bmp, cr[0] * s, cr[1] * s, cr[2] * s, cr[3] * s, d[0], d[1], d[2], d[3]);
  c.restore();
  // pointer: the take's clicks, drawn where they happened
  for (const e of k.events) {
    if (!e.name.startsWith('click') && e.name !== 'show_cypher') continue;
    const dt = tt - e.t; if (dt < -1.1 || dt > .9) continue;
    const x = d[0] + (e.x - cr[0]) / cr[2] * d[2], y = d[1] + (e.y - cr[1]) / cr[3] * d[3];
    if (x < d[0] || x > d[0] + d[2] || y < d[1] || y > d[1] + d[3]) continue;
    const appear = clamp((dt + 1.1) / .25), fade = 1 - clamp((dt - .6) / .3);
    const sx = x + (1 - E.cOut(clamp((dt + 1.1) / 1.0))) * 160, sy = y + (1 - E.cOut(clamp((dt + 1.1) / 1.0))) * 90;
    pointer(c, sx, sy, alpha * appear * fade, dt >= 0 ? dt : -1);
  }
  return cr;
}
function pointer(c, x, y, a, since) {
  c.save(); c.globalAlpha = a;
  if (since >= 0 && since < .55) { const p = since / .55; c.strokeStyle = C.violet; c.lineWidth = 4 * (1 - p) + 1; c.beginPath(); c.arc(x, y, 12 + 46 * E.cOut(p), 0, 7); c.stroke(); }
  const press = since >= 0 && since < .15 ? .85 : 1;
  c.translate(x, y); c.scale(press * 1.35, press * 1.35);
  const path = () => { c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 26); c.lineTo(7, 20); c.lineTo(12, 31); c.lineTo(17, 29); c.lineTo(12, 18); c.lineTo(21, 18); c.closePath(); };
  c.translate(3, 3); path(); c.fillStyle = C.pink; c.fill(); c.translate(-3, -3);
  path(); c.fillStyle = C.violet; c.fill(); c.strokeStyle = C.sheet; c.lineWidth = 1.6; c.stroke();
  c.restore();
}

// ---------- drawing primitives ----------
let PAPER_PAT = null, SPECKS = null;
function makeSpecks() {
  const cnv = document.createElement('canvas'); cnv.width = 1024; cnv.height = 1024; const g = cnv.getContext('2d'); const r = rng(7);
  for (let i = 0; i < 260; i++) { g.fillStyle = r() < .5 ? 'rgba(47,85,196,.55)' : r() < .5 ? 'rgba(255,79,158,.5)' : 'rgba(34,28,61,.35)'; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, .8 + r() * 1.6, .6 + r() * 1.2, r() * 3, 0, 7); g.fill(); }
  return cnv;
}
function paperBg(c, t, col = C.paper) {
  c.fillStyle = col; c.fillRect(-60, -60, W + 120, H + 120);
  const b = boil(t), ox = (hash(b) - .5) * 40, oy = (hash(b + 9) - .5) * 40;
  c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = col === C.paper ? .55 : .35;
  c.translate(ox - 100, oy - 100); c.fillStyle = PAPER_PAT; c.fillRect(0, 0, W + 200, H + 200); c.restore();
  c.save(); c.globalAlpha = .7; c.drawImage(SPECKS, (hash(b + 3) * 900) | 0, (hash(b + 5) * 900) | 0, 1024, 1024, 0, 0, W, H); c.restore();
}
function grainOver(c, t) { // the boil of the print on top of everything (very light)
  const b = boil(t); c.save(); c.globalAlpha = .25; c.globalCompositeOperation = 'multiply';
  c.drawImage(SPECKS, (hash(b + 11) * 900) | 0, (hash(b + 13) * 900) | 0, 1024, 1024, 0, 0, W, H); c.restore();
}
// text, optionally misregistered: pink a hair up-left, blue a hair down-right (the site's print signature)
function txt(c, s, x, y, font, col, o = {}) {
  c.save(); c.font = font; c.textAlign = o.align || 'left'; c.textBaseline = o.base || 'alphabetic';
  c.letterSpacing = o.ls || '0px'; c.fontStretch = o.stretch || 'normal'; const A0 = c.globalAlpha; c.globalAlpha = A0 * (o.a ?? 1);
  if (o.reg) {
    const r = o.reg; c.globalCompositeOperation = o.onDark ? 'source-over' : 'multiply';
    c.globalAlpha = A0 * (o.a ?? 1) * (o.onDark ? .55 : .85);
    c.fillStyle = C.pink; c.fillText(s, x - r, y - r * .55); c.fillStyle = o.onDark ? '#7fa0ff' : C.blue; c.fillText(s, x + r, y + r * .55);
    c.globalAlpha = A0 * (o.a ?? 1); c.globalCompositeOperation = 'source-over';
  }
  c.fillStyle = col; c.fillText(s, x, y);
  const w = c.measureText(s).width; c.restore(); return w;
}
function measure(c, s, font, ls = '0px', stretch = 'normal') { c.save(); c.font = font; c.letterSpacing = ls; c.fontStretch = stretch; const w = c.measureText(s).width; c.restore(); return w; }
function wrap(c, s, font, maxW, stretch = 'normal') {
  const words = s.split(' '), lines = []; let cur = '';
  for (const w of words) { const n = cur ? cur + ' ' + w : w; if (measure(c, n, font, '0px', stretch) > maxW && cur) { lines.push(cur); cur = w; } else cur = n; }
  if (cur) lines.push(cur); return lines;
}
// a word stamped in: big and misregistered, then snaps into register
function stamp(c, s, x, y, font, col, t, t0, o = {}) {
  if (t < t0) return;
  const p = seg(t, t0, t0 + (o.d || .38), E.xOut), a = seg(t, t0, t0 + .07);
  const out = o.out != null ? 1 - seg(t, o.out, o.out + .25, E.qOut) : 1;
  if (out <= 0) return;
  c.save(); c.translate(x, y); const sc = lerp(o.from || 1.35, 1, p); c.scale(sc, sc); if (o.rot) c.rotate(o.rot * (1 - p * .0));
  txt(c, s, 0, -(o.rise || 0) * (1 - out), font, col, { ...o, a: a * out * (o.a ?? 1), reg: lerp(o.reg0 ?? 16, o.reg ?? 1.5, p) });
  c.restore();
}
// words rising one after another, masked by their own line
function rise(c, s, x, y, font, col, t, t0, o = {}) {
  if (t < t0) return 0;
  const ws = s.split(' '); let cx = x; const sp = measure(c, ' ', font); const st = o.stagger ?? .055;
  const total = measure(c, s, font); if (o.align === 'center') cx = x - total / 2; if (o.align === 'right') cx = x - total;
  const out = o.out != null ? seg(t, o.out, o.out + .3, E.xIn) : 0;
  ws.forEach((w, i) => {
    const p = seg(t, t0 + i * st, t0 + i * st + .45, E.xOut);
    const ww = measure(c, w, font);
    c.save(); c.beginPath(); c.rect(cx - 10, y - (o.size || 100) * 1.05, ww + 20, (o.size || 100) * 1.35); c.clip();
    txt(c, w, cx, y + (1 - p) * (o.size || 100) * .9 - out * (o.size || 100) * 1.1, font, col, { a: p, reg: o.reg, onDark: o.onDark });
    c.restore(); cx += ww + sp;
  });
  return total;
}
function typed(s, t, t0, cps) { return s.slice(0, Math.floor(clamp((t - t0) * cps, 0, s.length))); }
function rrect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
// a printed sheet: paper card misregistered pink and blue under it
function sheet(c, x, y, w, h, o = {}) {
  c.save();
  c.globalAlpha = o.a ?? 1;
  c.fillStyle = C.pink; c.fillRect(x + (o.off ?? 12), y + (o.off ?? 12), w, h);
  c.fillStyle = C.blue; c.globalAlpha = (o.a ?? 1) * .9; c.fillRect(x - (o.off ?? 12) * .6, y - (o.off ?? 12) * .6, w, h);
  c.globalAlpha = o.a ?? 1; c.fillStyle = o.fill || C.sheet; c.fillRect(x, y, w, h);
  c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeRect(x, y, w, h);
  c.restore();
}
// a hand-pulled line (slight wobble that boils)
function thread(c, pts, p, t, col = C.violet, lw = 5, wob = 1.2) {
  if (p <= 0) return;
  const b = boil(t); const n = 80; c.save(); c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i <= n * p; i++) {
    const u = i / n; const q = bez(pts, u);
    const wx = (hash(i * 3.1 + b) - .5) * wob, wy = (hash(i * 7.7 + b) - .5) * wob;
    i ? c.lineTo(q[0] + wx, q[1] + wy) : c.moveTo(q[0] + wx, q[1] + wy);
  }
  c.stroke(); c.restore();
}
function bez(P, u) { // cubic or quadratic bezier
  if (P.length === 3) { const a = 1 - u; return [a * a * P[0][0] + 2 * a * u * P[1][0] + u * u * P[2][0], a * a * P[0][1] + 2 * a * u * P[1][1] + u * u * P[2][1]]; }
  if (P.length === 2) return [lerp(P[0][0], P[1][0], u), lerp(P[0][1], P[1][1], u)];
  const a = 1 - u; return [0, 1].map((k) => a * a * a * P[0][k] + 3 * a * a * u * P[1][k] + 3 * a * u * u * P[2][k] + u * u * u * P[3][k]);
}
function chip(c, s, x, y, font, fg, bg, o = {}) {
  const w = measure(c, s, font, o.ls || '0px', o.stretch) + (o.px ?? 18) * 2, h = o.h || 40;
  c.save(); c.globalAlpha = o.a ?? 1; if (o.rot) { c.translate(x, y); c.rotate(o.rot); x = 0; y = 0; }
  const X = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  if (o.shadow) { c.fillStyle = o.shadow; c.fillRect(X + 5, y + 5, w, h); }
  c.fillStyle = bg; c.fillRect(X, y, w, h); if (o.border) { c.strokeStyle = o.border; c.lineWidth = 3; c.strokeRect(X, y, w, h); }
  txt(c, s, X + (o.px ?? 18), y + h / 2 + 1, font, fg, { base: 'middle', ls: o.ls, stretch: o.stretch });
  c.restore(); return w;
}
// halftone wipe: dots of colour grow across the frame (p 0 -> 1 covers), dir = +1 left to right
function halftone(c, p, col, dir = 1, cell = 46) {
  if (p <= 0) return; if (p >= 1) { c.fillStyle = col; c.fillRect(0, 0, W, H); return; }
  c.save(); c.fillStyle = col;
  for (let y = 0, row = 0; y < H + cell; y += cell * .866, row++) for (let x = (row % 2) * cell / 2; x < W + cell; x += cell) {
    const u = dir > 0 ? x / W : 1 - x / W; const r = clamp(p * 1.8 - u * .8 - hash(x * .13 + y * .71) * .08) * cell * .78;
    if (r > .5) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  }
  c.restore();
}

// ---------- the two literatures as dots (one dot per paper, counts from data.js) ----------
let DOTS = null;
function makeDots() {
  const mk = (n, cx, cy, sx, sy, seed, col) => {
    const r = rng(seed); const arr = [];
    for (let i = 0; i < n; i++) { const gx = gauss(r), gy = gauss(r); arr.push({ x: cx + gx * sx, y: cy + gy * sy, r: 2.3 + r() * 3.4, a: .65 + r() * .35, d: Math.hypot(gx, gy) + r() * .9, col, j: r() }); }
    arr.sort((p, q) => p.d - q.d); arr.forEach((p, i) => p.k = i / n); return arr;
  };
  return { blue: mk(D.a.works, 560, 600, 150, 92, 11, C.blue), pink: mk(D.c.works, 1390, 600, 82, 58, 23, C.pink) };
}
// draw a cluster: printed fraction pr (in print order), offset/scale for the title collapse
function cluster(c, arr, pr, t, o = {}) {
  c.save(); c.globalCompositeOperation = o.comp || 'multiply';
  const b = boil(t);
  for (const d of arr) {
    if (d.k > pr) break;
    const age = (pr - d.k) * 20; const pop = clamp(age); const s = lerp(2.4, 1, E.cOut(pop));
    let x = d.x + (hash(d.j * 99 + b) - .5) * 1.2 + Math.sin(t * 1.1 + d.j * 40) * 9, y = d.y + (hash(d.j * 77 + b) - .5) * 1.2 + Math.cos(t * .9 + d.j * 31) * 7;
    if (o.burst) { const ang = Math.atan2(y - 600, x - 960) + (d.j - .5) * .6, k = o.burst * (o.far ? 900 + d.j * 700 : 470 + d.j * 520); x += Math.cos(ang) * k; y += Math.sin(ang) * k; }
    if (o.dx) x += o.dx; if (o.dim) c.globalAlpha = d.a * o.dim; else c.globalAlpha = d.a * (o.a ?? 1);
    c.fillStyle = d.col; c.beginPath(); c.arc(x, y, d.r * s * (o.rs || 1), 0, 7); c.fill();
  }
  c.restore();
}

// ================= SCENES =================
function sceneHook(c, t) {
  paperBg(c, t);
  const pb = seg(t, .05, 1.75, E.qOut), pp = seg(t, 1.95, 3.0, E.qOut);
  const leave = seg(t, T.swan - .3, T.swan + .4, E.cInOut);
  cluster(c, DOTS.blue, pb, t); cluster(c, DOTS.pink, pp, t);
  // labels and counters (counter = dots printed so far)
  const lb = seg(t, .1, .4), lp = seg(t, 1.95, 2.25);
  txt(c, "RAYNAUD'S DISEASE", 560, 880, F.disp(54, 800), C.blueI, { align: 'center', a: lb, ls: '2px' });
  txt(c, `${fmt(D.a.works * pb)} papers`, 560, 922, F.mono(24, 500), C.ink, { align: 'center', a: lb, stretch: 'semi-condensed' });
  txt(c, 'FISH OIL', 1390, 880, F.disp(54, 800), C.pinkI, { align: 'center', a: lp, ls: '2px' });
  txt(c, `${fmt(D.c.works * pp)} papers`, 1390, 922, F.mono(24, 500), C.ink, { align: 'center', a: lp, stretch: 'semi-condensed' });
  // headline 1
  stamp(c, 'Two fields of medicine.', 120, 220, F.disp(118, 900), C.ink, t, -.22, { out: bar(2) - .25, reg: 1.5 });
  // beat 2: the empty bridge
  if (t > bar(2) - .1) {
    const p = seg(t, bar(2), bar(2) + .5, E.cOut);
    c.save(); c.setLineDash([10, 14]); c.strokeStyle = C.graphite; c.lineWidth = 3; c.globalAlpha = p * (1 - leave);
    c.beginPath(); c.moveTo(800, 600); c.lineTo(lerp(800, 1270, p), 600); c.stroke(); c.restore();
    stamp(c, 'Papers that mention both:', 120, 220, F.disp(118, 900), C.ink, t, bar(2), { out: T.swan - .3 });
    stamp(c, '0', 1035, 690, F.disp(300, 900), C.violet, t, bar(2) + .47, { align: 'center', out: T.swan - .3, from: 1.9, reg: 2 });
  }
  if (t > bar(3)) {
    const p = seg(t, bar(3), bar(3) + .3, E.back);
    c.save(); c.translate(1500, 190); c.rotate(-.06); c.scale(lerp(1.6, 1, p), lerp(1.6, 1, p)); c.globalAlpha = seg(t, bar(3), bar(3) + .06) * (1 - leave);
    chip(c, 'UP TO 31 DECEMBER 1985', 0, -30, F.mono(26, 600), C.sheet, C.violet, { align: 'center', h: 60, px: 26, shadow: C.pink, stretch: 'semi-condensed' });
    c.restore();
  }
  txt(c, "The Swanson replay graph: OpenAlex papers up to 1985. (The live app samples up to 1,000 papers per field.)", 60, 1040, F.mono(17), C.ink2, { a: lb * (1 - leave) * .9, stretch: 'semi-condensed' });
}

const BR1 = [[760, 560], [880, 330], [1120, 330], [1320, 560]];
const BR2 = [[760, 640], [880, 860], [1120, 860], [1320, 640]];
function sceneSwanson(c, t) {
  paperBg(c, t);
  const L = t - T.swan;
  const toTitle = seg(t, T.title - .05, T.title + .55, E.xOut);
  const dim = lerp(1, .5, seg(L, 0, .6));
  cluster(c, DOTS.blue, 1, t, { dim, burst: toTitle }); cluster(c, DOTS.pink, 1, t, { dim, burst: toTitle });
  if (toTitle > .95) return;
  txt(c, "RAYNAUD'S DISEASE", 560, 880, F.disp(54, 800), C.blueI, { align: 'center', ls: '2px', a: (1 - toTitle) * .9 });
  txt(c, 'FISH OIL', 1390, 880, F.disp(54, 800), C.pinkI, { align: 'center', ls: '2px', a: (1 - toTitle) * .9 });
  stamp(c, '1986. Don Swanson reads both, by hand.', 120, 200, F.disp(104, 900), C.ink, t, T.swan + .02, { out: T.swan + bar(2) - .3 });
  stamp(c, 'His bet: fish oil could help Raynaud\'s.', 120, 200, F.disp(104, 900), C.ink, t, T.swan + bar(2), { out: T.swan + bar(3) - .25 });
  // the thread: two of Swanson's bridges, as nodes
  const p1 = seg(L, .9, 2.4, E.cInOut), p2 = seg(L, 1.6, 3.1, E.cInOut);
  const fade = 1 - toTitle;
  c.save(); c.globalAlpha = fade;
  thread(c, BR1, p1, t); thread(c, BR2, p2, t);
  const node = (x, y, s, p, tt) => {
    if (p <= 0) return; const q = seg(L, tt, tt + .35, E.back);
    c.save(); c.translate(x, y); c.scale(q, q); c.fillStyle = C.violet; c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill(); c.restore();
    chip(c, s, x, y - 62, F.mono(21, 600), C.sheet, C.violet, { align: 'center', h: 42, a: q, stretch: 'semi-condensed', shadow: C.pink });
  };
  node(1000, 386, 'BLOOD VISCOSITY', p1, 1.75); node(1000, 804, 'PLATELET AGGREGATION', p2, 2.45);
  c.restore();
  // 1989
  if (t > T.swan + bar(3)) {
    stamp(c, '1989', 120, 230, F.disp(190, 900), C.violet, t, T.swan + bar(3), { from: 1.8, reg: 2, out: T.title - .2 });
    rise(c, 'A double-blind trial backs it.', 520, 222, F.disp(84, 900), C.ink, t, T.swan + bar(3) + .25, { size: 84, out: T.title - .2 });
    txt(c, D.next.replace(/^1989: /, ''), 124, 300, F.mono(19), C.ink2, { a: seg(t, T.swan + bar(3) + .6, T.swan + bar(3) + 1) * fade, stretch: 'semi-condensed' });
  }
  txt(c, 'Swanson, Perspectives in Biology and Medicine, 1986', 60, 1040, F.mono(17), C.ink2, { a: seg(L, .2, .6) * fade * .9, stretch: 'semi-condensed' });
}

function sceneTitle(c, t) {
  paperBg(c, t);
  const L = t - T.title;
  const burst = E.xOut(clamp(L / .6 + .08));
  const far = seg(t, T.quest - .5, T.quest, E.xIn);
  cluster(c, DOTS.blue, 1, t, { burst: burst + far, dim: .42 }); cluster(c, DOTS.pink, 1, t, { burst: burst + far, dim: .55 });
  const outP = seg(t, T.quest - .5, T.quest, E.xIn);
  c.save(); c.translate(960, 520); const sc = lerp(1, .2, outP); c.scale(sc, sc); c.translate(-960, -520); c.globalAlpha = 1 - outP;
  const word = 'UNLINKED'; const font = F.disp(330, 900);
  const total = measure(c, word, font, '6px'); let x = 960 - total / 2;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i]; const w = measure(c, ch, font, '6px');
    stamp(c, ch, x, 600, font, C.ink, t, T.title + i * .035, { from: 1.6, reg: 3, reg0: 26, ls: '6px' });
    x += w;
  }
  // the thread becomes the underline
  thread(c, [[960 - total / 2, 655], [960 + total / 2, 655]], seg(L, .35, .9, E.cOut), t, C.violet, 9, 1.5);
  rise(c, 'finds the links between scientific fields that no paper has made yet.', 960, 745, F.sans(42, 600), C.ink, t, T.title + .95, { align: 'center', size: 46, stagger: .03 });
  txt(c, 'FIVE AGENTS  ·  A RELATE GRAPH IN YOUR BROWSER  ·  EVERY SENTENCE REPLAYED', 960, 820, F.mono(21, 500), C.violet, { align: 'center', a: seg(L, 1.9, 2.3), ls: '1px', stretch: 'semi-condensed' });
  c.restore();
}

// the question, typed, then shrunk into the live search box (match cut on the real input)
const QBOX = [175, 15, 674, 34];
function sceneQuest(c, t) {
  const L = t - T.quest;
  const morph = seg(t, T.qfoot - 1.0, T.qfoot, E.xInOut);
  if (morph > 0) { // the real page fades in under the morph
    drawShot(c, 'q', T.qfoot, [0, 0, W, H], 1);
    c.save(); c.globalAlpha = 1 - seg(t, T.qfoot - .55, T.qfoot - .05); paperBg(c, t); c.restore();
  } else paperBg(c, t);
  const q = D.question; const s = typed(q, t, T.quest + .3, 33);
  const font = F.sans(78, 600); const lines = wrap(c, q, font, 1500);
  const bx = lerp(150, QBOX[0] - 10, morph), by = lerp(330, QBOX[1] - 4, morph), bw = lerp(1620, QBOX[2] + 20, morph), bh = lerp(330, QBOX[3] + 8, morph);
  // box draws in after typing
  const boxIn = seg(t, T.qfoot - 1.6, T.qfoot - 1.1, E.cOut);
  if (boxIn > 0) {
    c.save(); c.globalAlpha = boxIn * (1 - seg(t, T.qfoot - .2, T.qfoot));
    c.fillStyle = C.pink; c.fillRect(bx + 10 * (1 - morph) + 3, by + 10 * (1 - morph) + 3, bw, bh);
    c.fillStyle = C.sheet; c.fillRect(bx, by, bw, bh); c.strokeStyle = C.violet; c.lineWidth = lerp(5, 2, morph); c.strokeRect(bx, by, bw, bh); c.restore();
  }
  c.save(); c.globalAlpha = 1 - seg(t, T.qfoot - .15, T.qfoot);
  const sc = lerp(1, 15 / 78, morph); c.translate(lerp(200, QBOX[0] + 4, morph), lerp(450, QBOX[1] + 24, morph)); c.scale(sc, sc);
  let shown = s.length, y = 0, lastW = 0;
  lines.forEach((ln, i) => { const part = ln.slice(0, Math.max(0, shown)); shown -= ln.length + 1; if (part) { lastW = txt(c, part, 0, y, font, C.ink); } if (shown >= 0 || part) y += i < lines.length - 1 && shown >= 0 ? 100 : 0; });
  // the violet cursor (the thread, vertical)
  const blink = (Math.floor((t - T.quest) * 3.2) % 2 === 0) || (s.length > 0 && s.length < q.length);
  if (blink && morph < .9) { c.fillStyle = C.violet; c.fillRect(lastW + 8, y - 66, 9, 84); }
  c.restore();
  if (L < 1.2) txt(c, 'Ask a question across the scientific literature.', 200, 300, F.mono(24, 500), C.violet, { a: seg(L, .1, .4) * (1 - seg(L, .9, 1.2)), stretch: 'semi-condensed' });
}

function sceneQFoot(c, t) {
  drawShot(c, 'q', t, [0, 0, W, H]);
}

const AG = [
  { k: 'planner', n: 'PLANNER', job: 'Splits the question into fields and a year: fish oil, Raynaud\'s syndrome, as of 1985.' },
  { k: 'researcher', n: 'RESEARCHER', job: 'Fetches the papers from OpenAlex and builds a Relate graph in your tab.' },
  { k: 'analyst', n: 'ANALYST', job: 'Runs named Cypher queries on Relate and picks the bridges between the fields.' },
  { k: 'writer', n: 'WRITER', job: 'Drafts the answer. Every sentence cites a path in the graph.' },
  { k: 'critic', n: 'CRITIC', job: 'Replays every sentence in the graph: counts, years, citations, concepts.' },
];
function sceneAgents(c, t) {
  paperBg(c, t);
  const L = t - T.agents; const i = clamp(Math.floor(L / 3.75), 0, 4); const l = L - i * 3.75; const a = AG[i];
  const out = i === 4 ? seg(t, T.cypher - .4, T.cypher, E.xIn) : seg(l, 3.58, 3.75, E.xIn);
  const inn = seg(l, 0, .3, E.xOut);
  const flip = i % 2 === 1; const dir = flip ? -1 : 1;
  // character: left on odd beats, right on even ones (the composition alternates)
  const ch = IMG[a.k]; const cs = 540;
  const cx = flip ? lerp(W + 520, W - cs - 20, inn) + out * 700 : lerp(-520, 20, inn) - out * 700, cy = 440 + Math.sin(L * 5) * 4;
  c.save(); c.globalCompositeOperation = 'multiply';
  c.translate(cx + cs / 2, cy + cs / 2); c.rotate((1 - inn) * -.25 * dir + Math.sin(L * 3.2) * .012); if (flip) c.scale(-1, 1); c.drawImage(ch, -cs / 2, -cs / 2, cs, cs); c.restore();
  // number, name, job
  const tx = flip ? 1240 : 80;
  txt(c, `0${i + 1} / 05`, tx, 150, F.mono(24, 600), C.violet, { a: inn * (1 - out), stretch: 'semi-condensed' });
  stamp(c, a.n, tx - 4, 290, F.disp(150, 900), C.ink, t, T.agents + i * 3.75 + .08, { out: T.agents + i * 3.75 + 3.42, reg: 2 });
  const lines = wrap(c, a.job, F.sans(31, 600), 620);
  lines.forEach((ln, j) => rise(c, ln, tx + 2, 350 + j * 42, F.sans(31, 600), C.ink2, t, T.agents + i * 3.75 + .3 + j * .08, { size: 34, stagger: .025, out: T.agents + i * 3.75 + 3.4 }));
  // footage sheet: the live site, cropped on what this agent changes
  const dw = 1100, dh = 619; const sx0 = flip ? 60 : 760; const sx = flip ? lerp(-dw - 60, sx0, inn) - out * 1200 : lerp(W + 40, sx0, inn) + out * 1200, sy = 120 + (1 - inn) * 40;
  c.save(); c.translate(sx + dw / 2, sy + dh / 2); c.rotate((1 - inn) * .05 * dir); c.translate(-(sx + dw / 2), -(sy + dh / 2));
  sheet(c, sx, sy, dw, dh, { off: 14 });
  drawShot(c, 'ag' + i, t, [sx, sy, dw, dh]);
  c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeRect(sx, sy, dw, dh);
  chip(c, 'DEPLOYED SITE  ·  RECORDED RUN, REPLAYED  ·  RELATE 1.6.0 WASM', sx, sy - 44, F.mono(17, 600), C.sheet, C.ink, { h: 34, px: 12, stretch: 'semi-condensed', a: inn * (1 - out) });
  c.restore();
  // what the agent reports, as the page prints it (large)
  const rep = D.done[a.k]; const rp = seg(l, .9, 1.25, E.back);
  if (rp > 0) {
    const rx = flip ? sx + 20 : sx + dw - 20, ry = sy + dh + 30;
    c.save(); c.globalAlpha = seg(l, .9, .98) * (1 - out); c.translate(rx, ry + 40); c.scale(lerp(1.3, 1, rp), lerp(1.3, 1, rp));
    chip(c, rep.length > 52 ? rep.split(';')[0] : rep, 0, -40, F.mono(30, 600), C.sheet, C.violet, { h: 70, px: 24, stretch: 'semi-condensed', shadow: C.pink, align: flip ? 'left' : 'right' });
    c.restore();
  }
  // the thread, from the character's hands to the sheet
  const hand = flip ? [cx + cs - 430, cy + 250] : [cx + 430, cy + 250], edge = flip ? [sx + dw, sy + dh - 120] : [sx, sy + dh - 120];
  thread(c, [hand, [hand[0] + 80 * dir, hand[1] - 120], [edge[0] - 80 * dir, edge[1] - 40], edge], seg(l, .35, .9, E.cOut) * (1 - out), t, C.violet, 4);
}

const CYPHER_LINES = [
  'MATCH (a:Term {id: $a}), (c:Term {id: $c})',
  'WITH a, c, size([y IN a.years WHERE y <= $year]) AS df_a,',
  '     size([y IN c.years WHERE y <= $year]) AS df_c',
  'MATCH (a)-[r1:CO_OCCURS]-(b:Term)-[r2:CO_OCCURS]-(c)',
  'WHERE r1.first_year <= $year AND r2.first_year <= $year',
  '  AND NOT b.hub AND b.mech',
  'WITH b, df_a, df_c,',
  '     size([y IN r1.years WHERE y <= $year]) AS n_ab,',
  '     size([y IN r2.years WHERE y <= $year]) AS n_bc',
  'WHERE n_ab >= 2 AND n_bc >= 2',
  'RETURN b.name AS name, n_ab, n_bc ...',
  'ORDER BY score DESC LIMIT 30',
];
function sceneCypher(c, t) {
  paperBg(c, t);
  const L = t - T.cypher; const out = seg(t, T.cyfoot - .3, T.cyfoot, E.xIn);
  c.save(); c.translate(0, -out * 80); c.globalAlpha = 1 - out;
  stamp(c, 'Every step is a Cypher query on Relate,', 100, 170, F.disp(86, 900), C.ink, t, T.cypher + .02);
  rise(c, 'running in your browser tab, as WebAssembly.', 104, 240, F.sans(44, 600), C.violet, t, T.cypher + .5, { size: 48, stagger: .035 });
  // code card
  sheet(c, 100, 310, 980, 620, { off: 12 });
  txt(c, 'queries/closed-discovery.cypher', 130, 352, F.mono(18, 600), C.violet, { stretch: 'semi-condensed' });
  const hi = seg(L, 1.6, 1.9, E.cOut);
  CYPHER_LINES.forEach((ln, j) => {
    const s = typed(ln, t, T.cypher + .25 + j * .1, 90); const y = 404 + j * 42;
    if (j === 3 && hi > 0) { c.fillStyle = 'rgba(255,79,158,.28)'; c.fillRect(118, y - 30, 944 * hi, 42); }
    txt(c, s, 130, y, F.mono(21, j === 3 ? 600 : 400), j === 3 ? C.ink : C.ink2, { stretch: 'semi-condensed' });
  });
  // the pattern becomes a path: (Fish Oils) - (b) - (Raynaud Disease)
  const gp = seg(L, 2.0, 2.6, E.xOut);
  const A = [1200, 720], B = [1480, 500], Cc = [1740, 720];
  if (gp > 0) {
    const fromY = 404 + 3 * 42 - 8;
    const node = (pt, col, label, k) => {
      const x = lerp(260 + k * 330, pt[0], gp), y = lerp(fromY, pt[1], gp);
      c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = col; c.beginPath(); c.arc(x, y, lerp(8, 40, gp), 0, 7); c.fill(); c.restore();
      if (label) txt(c, label, x, y + 82, F.disp(38, 800), col === C.violet ? C.violet : col === C.pink ? C.pinkI : C.blueI, { align: 'center', a: gp, ls: '1px' });
    };
    const e1 = seg(L, 2.5, 2.9, E.cOut), e2 = seg(L, 2.7, 3.1, E.cOut);
    thread(c, [A, [1380, 520], B], e1, t, C.pinkI, 6); thread(c, [B, [1660, 520], Cc], e2, t, C.blueI, 6);
    if (e1 > .6) txt(c, ':CO_OCCURS', 1290, 575, F.mono(18, 600), C.ink2, { align: 'center', a: seg(L, 2.8, 3.0), stretch: 'semi-condensed' });
    if (e2 > .6) txt(c, ':CO_OCCURS', 1660, 575, F.mono(18, 600), C.ink2, { align: 'center', a: seg(L, 3.0, 3.2), stretch: 'semi-condensed' });
    node(A, C.pink, 'FISH OILS', 0); node(Cc, C.blue, 'RAYNAUD DISEASE', 2); node(B, C.violet, '', 1);
    // b cycles through the three bridges the analyst picked in this run
    const names = D.leads; const k = clamp(Math.floor((L - 2.9) / .62), 0, names.length - 1);
    if (L > 2.9) { const tk = T.cypher + 2.9 + k * .62; stamp(c, names[k].toUpperCase(), B[0], B[1] - 70, F.disp(44, 900), C.violet, t, tk, { align: 'center', from: 1.5, reg: 1.5, out: k < names.length - 1 ? tk + .55 : null }); }
    txt(c, 'b, the bridge', B[0], B[1] + 82, F.mono(19, 600), C.violet, { align: 'center', a: gp, stretch: 'semi-condensed' });
  }
  c.restore();
}
function sceneCyFoot(c, t) {
  paperBg(c, t);
  const inn = seg(t, T.cyfoot, T.cyfoot + .45, E.xOut);
  const dw = 1640, dh = 615, x = 140, y = lerp(1200, 200, inn);
  sheet(c, x, y, dw, dh, { off: 14 });
  drawShot(c, 'log', t, [x, y, dw, dh]);
  c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeRect(x, y, dw, dh);
  stamp(c, 'CYPHER ON RELATE, LIVE', 140, 150, F.disp(64, 900), C.ink, t, T.cyfoot + .05);
}

function sceneStampFoot(c, t) {
  paperBg(c, t);
  const inn = seg(t, T.crFoot, T.crFoot + .4, E.xOut), out = seg(t, T.answer - .25, T.answer + .2, E.xIn);
  const dw = 1420, dh = 798, x = lerp(W, 250, inn) - out * 1700, y = 170;
  sheet(c, x, y, dw, dh, { off: 14 });
  drawShot(c, 'stamp', t, [x, y, dw, dh]);
  c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeRect(x, y, dw, dh);
  const p = seg(t, T.crFoot + 1.1, T.crFoot + 1.45, E.back);
  c.save(); c.translate(x + dw - 220, y + 40); c.rotate(-.07); c.scale(lerp(2, 1, p), lerp(2, 1, p));
  chip(c, `${D.verified} OF ${D.sentences} HOLD`, 0, -36, F.disp(46, 900), C.sheet, C.violet, { align: 'center', h: 70, a: seg(t, T.crFoot + 1.1, T.crFoot + 1.15), shadow: C.pink, ls: '2px' });
  c.restore();
}

function sceneCritic(c, t) {
  paperBg(c, t);
  const L = t - T.crMotion; const out = seg(t, T.crFoot - .3, T.crFoot, E.xIn);
  c.save(); c.translate(-out * 300, 0); c.globalAlpha = 1 - out;
  c.save(); c.globalCompositeOperation = 'multiply'; const cs = 330; const ci = seg(L, 0, .4, E.xOut);
  c.drawImage(IMG.critic, lerp(-300, 1540, ci), 10, cs, cs); c.restore();
  stamp(c, 'A sentence the graph can\'t back', 100, 160, F.disp(96, 900), C.ink, t, T.crMotion + .02);
  stamp(c, 'gets struck.', 100, 258, F.disp(96, 900), C.pinkI, t, T.crMotion + .3);
  // the card with the real struck sentence (live stress run)
  const cx = 100, cy = 330, cw = 1720, chh = 600;
  sheet(c, cx, cy, cw, chh, { off: 12, a: seg(L, .3, .55) });
  if (L > .35) {
    txt(c, 'Q: ' + D.struck.question, cx + 36, cy + 56, F.mono(22, 600), C.violet, { stretch: 'semi-condensed' });
    const font = F.mono(25, 400); const lines = wrap(c, D.struck.text, font, cw - 80, 'semi-condensed');
    const n = Math.floor(clamp((L - .45) * 300, 0, D.struck.text.length)); let used = 0;
    lines.forEach((ln, j) => {
      const part = ln.slice(0, clamp(n - used, 0, ln.length)); used += ln.length + 1;
      const y = cy + 120 + j * 44; txt(c, part, cx + 36, y, font, C.ink, { stretch: 'semi-condensed', a: 1 - seg(L, 1.9, 2.3) * .45 });
      // the strike, pulled by hand, line after line
      const sp = seg(L, 1.45 + j * .1, 1.7 + j * .1, E.cOut);
      if (sp > 0) { const w = measure(c, ln, font, '0px', 'semi-condensed'); thread(c, [[cx + 30, y - 9], [cx + 36 + w + 6, y - 11]], sp, t, C.pinkI, 4.5, 2.2); }
    });
    const sp = seg(L, 1.95, 2.25, E.back);
    if (sp > 0) { c.save(); c.translate(cx + cw - 150, cy - 10); c.rotate(-.1); c.scale(lerp(2.3, 1, sp), lerp(2.3, 1, sp));
      chip(c, 'STRUCK', 0, -40, F.disp(64, 900), C.sheet, C.pinkI, { align: 'center', h: 80, px: 26, a: seg(L, 1.95, 2.0), shadow: C.violet, ls: '3px' }); c.restore(); }
    // the critic's own reason, then the same in plain words
    c.save(); c.fillStyle = C.rule; c.fillRect(cx + 36, cy + 360, cw - 72, 2); c.restore();
    rise(c, 'The critic\'s reason: ' + D.struck.reason, cx + 36, cy + 420, F.mono(23, 600), C.violet, t, T.crMotion + 2.25, { size: 28, stagger: .02 });
    rise(c, 'In plain words: it names a fact from a path it does not cite.', cx + 36, cy + 500, F.sans(40, 700), C.ink, t, T.crMotion + 2.65, { size: 44, stagger: .03 });
  }
  txt(c, 'From a live run of the 12-question stress test (eval/results/agents-stress.json, commit ed06f7d)', 100, 1000, F.mono(18), C.ink2, { a: seg(L, 1, 1.4), stretch: 'semi-condensed' });
  c.restore();
}

function sceneAnswer(c, t) {
  paperBg(c, t);
  const L = t - T.answer; const out = seg(t, T.ansfoot - .35, T.ansfoot, E.xIn);
  c.save(); c.globalAlpha = 1 - out; c.translate(0, -out * 60);
  stamp(c, `The answer: ${D.leads.length} leads, ${D.verified} of ${D.sentences} sentences replayed.`, 100, 190, F.disp(86, 900), C.ink, t, T.answer + .02);
  const focus = seg(L, 2.1, 2.5, E.cInOut);
  D.leads.forEach((name, i) => {
    const t0 = T.answer + .45 + i * .3; if (t < t0) return; const p = seg(t, t0, t0 + .35, E.back);
    const isPA = name === 'Platelet Aggregation'; const dimK = isPA ? 1 : 1 - focus * .7;
    const x = 90 + i * 590, y = 300 + (1 - p) * 60 - (isPA ? focus * 24 : 0);
    c.save(); c.globalAlpha = dimK * seg(t, t0, t0 + .08);
    sheet(c, x, y, 560, 330, { off: 10, fill: isPA && focus > 0 ? '#fff4fa' : C.sheet });
    txt(c, `LEAD ${i + 1} OF ${D.leads.length}`, x + 28, y + 56, F.mono(21, 600), C.ink2, { stretch: 'semi-condensed' });
    const fs = measure(c, name.toUpperCase(), F.disp(72, 900)) > 500 ? 60 : 72;
    txt(c, name.toUpperCase(), x + 28, y + 145, F.disp(fs, 900), C.violet, { reg: 1.2 });
    txt(c, 'Fish Oils → ' + name + ' → Raynaud Disease', x + 28, y + 205, F.mono(name.length > 14 ? 15 : 17, 500), C.ink2, { stretch: 'condensed' });
    chip(c, 'REPLAYED', x + 28, y + 250, F.mono(20, 600), C.sheet, C.violet, { h: 40, stretch: 'semi-condensed' });
    c.restore();
  });
  if (focus > 0) {
    thread(c, [[1450, 640], [1430, 770], [1150, 760], [1060, 800]], seg(L, 2.4, 2.9, E.cOut), t, C.violet, 5);
    rise(c, 'Lead 3 is one of the bridges', 100, 820, F.disp(96, 900), C.ink, t, T.answer + 2.55, { size: 100, stagger: .045 });
    rise(c, 'Swanson named in 1986.', 100, 920, F.disp(96, 900), C.violet, t, T.answer + 2.75, { size: 100, stagger: .045 });
    txt(c, 'In this run the analyst skipped Blood Viscosity, another of Swanson\'s bridges: its pick is an LLM judgment.', 100, 1010, F.mono(20, 500), C.ink2, { a: seg(L, 3.0, 3.3), stretch: 'semi-condensed' });
  }
  c.restore();
}

function caption(c, s, t, t0, t1, o = {}) {
  if (t < t0 || t > t1) return;
  const a = seg(t, t0, t0 + .2) * (1 - seg(t, t1 - .2, t1));
  const font = F.sans(30, 600); const lines = wrap(c, s, font, 1500);
  const lh = 40, h = lines.length * lh + 26; const w = Math.max(...lines.map((l) => measure(c, l, font))) + 48;
  const y = (o.y ?? 1040) - h + (1 - a) * 12;
  c.save(); c.globalAlpha = a * .94; c.fillStyle = C.sheet; c.fillRect(960 - w / 2, y, w, h); c.fillStyle = C.violet; c.fillRect(960 - w / 2, y, 6, h); c.restore();
  lines.forEach((ln, i) => txt(c, ln, 960, y + 13 + lh * .78 + i * lh, font, C.ink, { align: 'center', a }));
}

function sceneFly(c, t) { drawShot(c, 'fly', t, [0, 0, W, H]); }
function sceneCy2(c, t) {
  paperBg(c, t);
  const inn = seg(t, T.cy2, T.cy2 + .4, E.xOut);
  const dw = 1500, dh = 762, x = 210, y = lerp(1100, 150, inn);
  sheet(c, x, y, dw, dh, { off: 14 });
  drawShot(c, 'cyph', t, [x, y, dw, dh]);
  c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeRect(x, y, dw, dh);
  stamp(c, 'SHOW THE CYPHER', 210, 115, F.disp(60, 900), C.ink, t, T.cy2 + .1);
}

// ---------- the blue plate: the proof ----------
function plate(c, t) {
  c.fillStyle = C.plate; c.fillRect(-60, -60, W + 120, H + 120);
  // a halftone wave rolls across the plate (the ink layer of the print, moving)
  c.save(); c.fillStyle = 'rgba(15,30,110,.28)'; const cell = 30;
  for (let y = -40, row = 0; y < H + 40; y += cell * .866, row++) for (let x = -40 + (row % 2) * cell / 2; x < W + 40; x += cell) {
    const r = (.5 + .5 * Math.sin(x * .0035 + y * .0021 - t * 1.1)) * (.5 + .5 * Math.sin(y * .004 - x * .0012 + t * .7)) * 11;
    if (r > .6) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  }
  c.restore();
  const b = boil(t); c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = .35;
  c.translate((hash(b) - .5) * 40 - 100, (hash(b + 2) - .5) * 40 - 100); c.fillStyle = PAPER_PAT; c.fillRect(0, 0, W + 200, H + 200); c.restore();
}
const P = '#f4efe3';
function sceneBreak(c, t) {
  plate(c, t);
  stamp(c, 'A good answer is not a proof.', 120, 470, F.disp(130, 900), P, t, T.brk + .25, { onDark: true, out: T.brk + bar(1) + .6 });
  stamp(c, 'So we turned back the clock.', 120, 470, F.disp(130, 900), P, t, T.brk + bar(1) + .95, { onDark: true, out: T.proof - .35 });
  // year counter rolling back to 1985
  const p = seg(t, T.brk + bar(1) + .9, T.proof, E.xInOut);
  if (p > 0) { const y = Math.round(lerp(2026, 1985, p)); txt(c, String(y), 1800, 950, F.disp(220, 900), P, { align: 'right', a: .9, reg: 2, onDark: true }); }
}
function interval(c, x, y, w, lo, hi, max, col) {
  c.save(); c.strokeStyle = 'rgba(244,239,227,.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke();
  c.fillStyle = col; c.fillRect(x + lo / max * w, y - 7, Math.max(4, (hi - lo) / max * w), 14); c.restore();
}
function sceneProof(c, t) {
  plate(c, t);
  const L = t - T.proof; const out = seg(t, T.bench - .35, T.bench, E.xIn);
  c.save(); c.globalAlpha = 1 - out; c.translate(-out * 120, 0);
  stamp(c, '31 DEC 1985', 110, 230, F.disp(170, 900), P, t, T.proof, { onDark: true, from: 1.6 });
  rise(c, 'Only papers printed by then.', 114, 300, F.sans(36, 600), P, t, T.proof + .3, { size: 40, stagger: .03, onDark: true });
  chip(c, 'SWANSON REPLAY  ·  OUR DEVELOPMENT CASE', 114, 330, F.mono(18, 600), C.plate, P, { h: 36, px: 12, a: seg(L, .5, .8), stretch: 'semi-condensed' });
  // the ranking, with each P(B|A) as a 95% Wilson interval
  const X = 880, Y0 = 170, RH = 64;
  txt(c, `TOP 10 OF ${D.candidates} CANDIDATE BRIDGES`, X, Y0 - 30, F.mono(20, 600), P, { a: seg(L, .5, .8), stretch: 'semi-condensed' });
  txt(c, 'P(B | Raynaud), 95% Wilson interval', X + 470, Y0 - 30, F.mono(17), 'rgba(244,239,227,.7)', { a: seg(L, .5, .8), stretch: 'semi-condensed' });
  D.top10.forEach((r, i) => {
    const t0 = T.proof + .2 + i * .06; if (t < t0) return; const p = seg(t, t0, t0 + .3, E.xOut);
    const y = Y0 + 30 + i * RH; const hl = r.swanson ? seg(L, 2.2 + (r.rank > 5 ? .45 : 0), 2.5 + (r.rank > 5 ? .45 : 0), E.cOut) : 0;
    c.save(); c.globalAlpha = p; c.translate((1 - p) * 60, 0);
    if (hl > 0) { c.fillStyle = C.pink; c.fillRect(X - 20, y - 40, 940 * hl, RH - 8); }
    txt(c, `#${r.rank}`, X, y, F.disp(40, 900), P, {});
    txt(c, r.name, X + 80, y, F.sans(30, hl > 0 ? 800 : 500), P, {});
    interval(c, X + 640, y - 10, 240, r.ab[0], r.ab[1], 6, hl > 0 ? P : 'rgba(244,239,227,.8)');
    if (hl > .5) chip(c, 'SWANSON', X + 470, y - 31, F.mono(16, 600), C.pinkI, P, { h: 34, px: 12, stretch: 'semi-condensed' });
    c.restore();
  });
  txt(c, 'Swanson\'s third bridge, vascular reactivity: not ranked.', X, Y0 + 30 + 10 * RH, F.mono(19, 500), 'rgba(244,239,227,.8)', { a: seg(L, 3.6, 4.0), stretch: 'semi-condensed' });
  // the result, big
  if (L > 3.0) {
    stamp(c, `${Math.round(D.recall10 * D.bridges)} of ${D.bridges}`, 110, 620, F.disp(250, 900), P, t, T.proof + 3.0, { onDark: true, from: 1.8, reg: 2.5 });
    rise(c, 'of Swanson\'s bridges in the top 10,', 116, 700, F.sans(40, 600), P, t, T.proof + 3.35, { size: 44, stagger: .03, onDark: true });
    rise(c, 'reading only papers printed by 1985.', 116, 752, F.sans(40, 600), P, t, T.proof + 3.6, { size: 44, stagger: .03, onDark: true });
    txt(c, `Same candidates ranked by paper count: ${Math.round(D.count10 * D.bridges)} of ${D.bridges}.`, 116, 860, F.mono(22, 500), 'rgba(244,239,227,.9)', { a: seg(L, 4.3, 4.7), stretch: 'semi-condensed' });
    txt(c, `A random order: ${(D.random10 * D.bridges).toFixed(1)} of ${D.bridges} on average.`, 116, 900, F.mono(22, 500), 'rgba(244,239,227,.9)', { a: seg(L, 4.5, 4.9), stretch: 'semi-condensed' });
  }
  txt(c, 'Concepts are MeSH tags read from OpenAlex.   $ npx -y github:solanathouu/unlinked swanson raynaud-fish-oil', 110, 1030, F.mono(19), 'rgba(244,239,227,.75)', { a: seg(L, 1, 1.4), stretch: 'semi-condensed' });
  c.restore();
}
function dumbbell(c, t, t0, lo, hi, rows, o = {}) {
  const X = 160, Wd = 1600, Y = o.y || 640;
  const px = (v) => X + (v - lo) / (hi - lo) * Wd;
  const ax = seg(t, t0, t0 + .5, E.cOut);
  c.save(); c.globalAlpha = ax; c.strokeStyle = 'rgba(244,239,227,.5)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(X, Y + 200); c.lineTo(X + Wd * ax, Y + 200); c.stroke();
  for (let v = lo; v <= hi + 1e-9; v += o.step) { const x = px(v); if (Math.abs(v - .5) < 1e-9) txt(c, 'chance', x, Y + 268, F.mono(16), 'rgba(244,239,227,.6)', { align: 'center', stretch: 'semi-condensed' }); c.beginPath(); c.moveTo(x, Y + 192); c.lineTo(x, Y + 208); c.stroke(); txt(c, v.toFixed(2), x, Y + 240, F.mono(18), 'rgba(244,239,227,.75)', { align: 'center', stretch: 'semi-condensed' }); }
  txt(c, 'ROC AUC, higher is better', X + Wd, Y + 268, F.mono(18), 'rgba(244,239,227,.75)', { align: 'right', stretch: 'semi-condensed' });
  c.restore();
  // the thread between the two scores
  const a = rows[0], b = rows[1];
  thread(c, [[px(a.v), Y], [px(b.v), Y]], seg(t, t0 + .75, t0 + 1.2, E.cInOut), t, C.violet, 10, 1.2);
  rows.forEach((r, i) => {
    const tt = t0 + .3 + i * .9; if (t < tt) return; const p = seg(t, tt, tt + .35, E.back);
    const shown = r.v; const x = px(r.v);
    c.save(); c.strokeStyle = r.col; c.lineWidth = 4; c.globalAlpha = p;
    c.beginPath(); c.moveTo(px(r.ci[0]), Y); c.lineTo(px(r.ci[1]), Y); c.stroke();
    c.fillStyle = r.col; c.beginPath(); c.arc(x, Y, 22 * p, 0, 7); c.fill(); c.strokeStyle = P; c.lineWidth = 3; c.stroke();
    const up = r.up ? -1 : 1;
    txt(c, shown.toFixed(3), x, Y + up * 62 + (up < 0 ? 0 : 20), F.disp(64, 900), r.col === P ? P : r.col, { align: 'center', a: p });
    txt(c, r.label, x, Y + up * 120 + (up < 0 ? 0 : 0), F.mono(22, 600), P, { align: 'center', a: p, stretch: 'semi-condensed' });
    txt(c, `95% CI [${r.ci[0].toFixed(3)}, ${r.ci[1].toFixed(3)}]`, x, Y + up * 150, F.mono(17), 'rgba(244,239,227,.8)', { align: 'center', a: p, stretch: 'semi-condensed' });
    c.restore();
  });
}
function sceneBench(c, t) {
  plate(c, t);
  const L = t - T.bench; const out = seg(t, T.lose - .3, T.lose, E.xIn);
  c.save(); c.globalAlpha = 1 - out;
  stamp(c, `Then we froze a whole field, as of ${D.bench.graphYears.split('..')[1]}.`, 110, 190, F.disp(100, 900), P, t, T.bench + .02, { onDark: true });
  const k = D.bench;
  const stat = (big, small, x, t0) => { stamp(c, big, x, 360, F.disp(84, 900), P, t, t0, { onDark: true, from: 1.5 }); txt(c, small, x + 4, 402, F.mono(20, 500), 'rgba(244,239,227,.85)', { a: seg(t, t0 + .2, t0 + .4), stretch: 'semi-condensed' }); };
  stat(fmt(k.works), `papers, graph up to ${k.graphYears.split('..')[1]}`, 114, T.bench + .55);
  txt(c, `The benchmark field: ${D.benchField}.`, 114, 255, F.sans(32, 600), P, { a: seg(L, .3, .6) });
  stat(fmt(k.positives), `pairs that got linked in ${k.labelYears.replace('..', ' to ')}`, 640, T.bench + .95);
  stat(fmt(k.negatives), 'pairs that did not', 1230, T.bench + 1.35);
  dumbbell(c, t, T.bench + 2.0, .5, 1, [
    { v: k.pa.value, ci: k.pa.ci95, col: P, label: 'POPULARITY BASELINE', up: true },
    { v: k.auc.value, ci: k.auc.ci95, col: C.pink, label: 'UNLINKED', up: false },
  ], { step: .1, y: 640 });
  c.restore();
}
function sceneLose(c, t) {
  plate(c, t);
  const out = seg(t, T.run - .35, T.run, E.xIn);
  c.save(); c.globalAlpha = 1 - out;
  stamp(c, 'Where it loses, we say so.', 110, 190, F.disp(100, 900), P, t, T.lose + .02, { onDark: true });
  rise(c, 'On pairs matched for popularity, plain vector similarity does better.', 114, 262, F.sans(38, 600), P, t, T.lose + .4, { size: 42, stagger: .025, onDark: true });
  const k = D.bench;
  dumbbell(c, t, T.lose + .7, .5, 1, [
    { v: k.hardCos.value, ci: k.hardCos.ci95, col: P, label: 'VECTOR SIMILARITY', up: true },
    { v: k.hard.value, ci: k.hard.ci95, col: C.pink, label: 'UNLINKED', up: false },
  ], { step: .1, y: 500 });
  const h = D.heldOut; const hp = seg(t, T.lose + 2.5, T.lose + 2.9, E.xOut);
  if (hp > 0) {
    c.save(); c.globalAlpha *= hp; c.fillStyle = 'rgba(15,30,110,.55)'; c.fillRect(110, 830 + (1 - hp) * 30, 1700, 170); c.fillStyle = C.pink; c.fillRect(110, 830 + (1 - hp) * 30, 10, 170); c.restore();
    txt(c, `On ${h.held_out_cases} held-out Swanson cases: ${h.median_recall_at_10.toFixed(2)} of the bridges in the top 10 (median).`, 150, 890, F.sans(36, 700), P, { a: hp });
    txt(c, `Above paper count (${h.median_count_recall_at_10.toFixed(2)}) and random (${h.median_random_recall_at_10.toFixed(2)}), below the ${h.criterion.match(/>= ([\d.]+)/)[1]} bar we set in advance.`, 150, 950, F.mono(24, 500), 'rgba(244,239,227,.9)', { a: hp, stretch: 'semi-condensed' });
  }
  c.restore();
}

// ---------- run it yourself ----------
function term(c, x, y, w, h, lines, t, t0, cps = 55) {
  c.save(); c.fillStyle = C.ink; c.fillRect(x, y, w, h); c.fillStyle = C.pink; c.fillRect(x, y, w, 8);
  [0, 1, 2].forEach((i) => { c.fillStyle = 'rgba(244,239,227,.35)'; c.beginPath(); c.arc(x + 28 + i * 24, y + 34, 7, 0, 7); c.fill(); });
  c.beginPath(); c.rect(x, y + 56, w, h - 56); c.clip();
  let ty = y + 100; let clock = t0;
  for (const ln of lines) {
    if (t < clock) break;
    if (ln.cmd) { const s = typed('$ ' + ln.cmd, t, clock, cps); txt(c, s, x + 30, ty, F.mono(ln.size || 24, 600), C.yellow, { stretch: 'semi-condensed' }); clock += (ln.cmd.length + 2) / cps + .25; }
    else { txt(c, ln.s, x + 30, ty, F.mono(ln.size || 19), ln.col || '#d9d4ea', { stretch: 'semi-condensed' }); clock += ln.d ?? .06; }
    ty += ln.lh || 36;
  }
  c.restore();
}
function nodeBox(c, x, y, w, h, label, count, col, p) {
  c.save(); c.globalAlpha = p; c.translate(x + w / 2, y + h / 2); const s = lerp(.6, 1, E.back(p)); c.scale(s, s); c.translate(-(x + w / 2), -(y + h / 2));
  c.fillStyle = col; c.fillRect(x + 10, y + 10, w, h); c.fillStyle = C.sheet; c.fillRect(x, y, w, h); c.strokeStyle = C.ink; c.lineWidth = 3; c.strokeRect(x, y, w, h);
  txt(c, label, x + w / 2, y + 74, F.disp(64, 900), C.ink, { align: 'center' });
  txt(c, count, x + w / 2, y + 120, F.mono(24, 600), C.violet, { align: 'center', stretch: 'semi-condensed' });
  c.restore();
}
function sceneRelate(c, t) {
  paperBg(c, t);
  const l = t - T.dc; const out = seg(t, T.brk - .3, T.brk, E.xIn);
  c.save(); c.globalAlpha = 1 - out;
  stamp(c, 'All of it runs on Relate.', 100, 160, F.disp(104, 900), C.ink, t, T.dc + .05);
  // the schema of the store, as the MCP server reports it (get_schema), and the three places it runs
  const g = D.mcp.get_schema; const p1 = seg(l, .3, .65), p2 = seg(l, .5, .85);
  nodeBox(c, 180, 270, 420, 150, ':Work', `${fmt(g.Work.count)} papers`, C.blue, p1);
  nodeBox(c, 960, 270, 420, 150, ':Term', `${fmt(g.Term.count)} concepts`, C.pink, p2);
  const e1 = seg(l, .75, 1.1, E.cOut);
  thread(c, [[600, 345], [960, 345]], e1, t, C.ink, 5); if (e1 > .9) { c.fillStyle = C.ink; c.beginPath(); c.moveTo(960, 345); c.lineTo(940, 333); c.lineTo(940, 357); c.fill(); }
  txt(c, ':MENTIONS', 780, 325, F.mono(22, 600), C.ink2, { align: 'center', a: e1, stretch: 'semi-condensed' });
  const e2 = seg(l, .9, 1.35, E.cOut);
  thread(c, [[1380, 310], [1560, 210], [1600, 450], [1380, 390]], e2, t, C.violet, 5);
  txt(c, ':CO_OCCURS', 1600, 340, F.mono(22, 600), C.violet, { a: e2, stretch: 'semi-condensed' });
  txt(c, `The Swanson replay store, ${D.yearRange[0]} to ${D.yearRange[1]}, as get_schema reports it over MCP`, 180, 490, F.mono(19), C.ink2, { a: p2, stretch: 'semi-condensed' });
  const RT = [['IN THE BROWSER', '@relate/relate-wasm, in a Web Worker'], ['IN NODE', '@relate/relate, the npx CLI'], ['AS AN MCP SERVER', 'relate serve --mcp --read-only']];
  RT.forEach(([a, b], i) => {
    const tt = T.dc + 1.1 + i * .22; const q = seg(t, tt, tt + .35, E.back); if (q <= 0) return;
    const x = 180 + i * 560, y = 570 + (1 - q) * 50;
    c.save(); c.globalAlpha *= seg(t, tt, tt + .1);
    c.fillStyle = C.violet; c.fillRect(x, y, 520, 150); c.fillStyle = C.pink; c.fillRect(x, y + 150, 520, 8);
    txt(c, a, x + 26, y + 62, F.disp(46, 900), C.sheet, { ls: '1px' }); txt(c, b, x + 26, y + 112, F.mono(20, 500), C.sheet, { stretch: 'semi-condensed' });
    c.restore();
  });
  rise(c, 'The same named Cypher files run in all three: queries/*.cypher', 180, 810, F.sans(36, 600), C.ink, t, T.dc + 1.9, { size: 40, stagger: .03 });
  c.restore();
}
function sceneRun(c, t) {
  paperBg(c, t);
  const peel = seg(t, T.run - .05, T.run + .5, E.xInOut);
  const beats = [T.run, T.run + bar(2)];
  const k = t < beats[1] ? 0 : 1; const l = t - beats[k];
  const out = k === 1 ? seg(t, T.end - .35, T.end, E.xIn) : seg(t, beats[1] - .3, beats[1], E.xIn);
  const inn = seg(l, k === 0 ? .3 : 0, (k === 0 ? .3 : 0) + .4, E.xOut);
  const head = ['One command. No install, no key.', 'Claude Code asks the graph, over MCP.'][k];
  c.save(); c.globalAlpha = 1 - out; c.translate(-out * 200, 0);
  stamp(c, head, 100, 165, F.disp(100, 900), C.ink, t, beats[k] + (k === 0 ? .3 : .05));
  const yy = 240 + (1 - inn) * 120;
  if (k === 0) {
    const out1 = D.term.out1;
    term(c, 100, yy, 1720, 760, [{ cmd: D.term.cmd1, size: 26, lh: 46 }, ...[0, 2, 3, 4].map((i) => ({ s: out1[i], d: .05, lh: 31, size: 18 })), ...D.top10.map((r, i) => ({ s: out1[5 + i], d: .05, lh: 31, size: 18, col: r.swanson ? C.yellow : null }))], t, beats[0] + .3, 90);
  } else {
    const m = D.mcp.read_cypher;
    const rows = m.top10.map((r, i) => `  ${String(i + 1).padStart(2)}. ${r.name.padEnd(22)} n_ab ${String(r.n_ab).padStart(3)}   n_bc ${String(r.n_bc).padStart(2)}`);
    term(c, 100, yy, 1720, 760, [
      { s: 'Claude Code  ·  MCP server "unlinked": relate serve --mcp stdio --read-only', col: '#a99cff', size: 20, lh: 50 },
      { s: '● unlinked - read_cypher (MCP)', col: C.yellow, size: 24, lh: 38, d: .2 },
      { s: `    statement: queries/closed-discovery.cypher   params: ${JSON.stringify(m.parameters)}`, size: 18, lh: 40, d: .15, col: '#bdb7d4' },
      { s: `  ⎿ ${m.rows_returned} rows in ${m.elapsed_ms.toFixed(1)} ms, the same ranking as the proof`, col: C.pink, size: 22, lh: 42, d: .2 },
      ...rows.map((s) => ({ s, size: 21, lh: 33, d: .06, col: /Blood Viscosity|Platelet/.test(s) ? C.yellow : '#e8e4f4' })),
      { s: '', lh: 20 }, { s: 'No write tool: write_cypher is absent, SET is refused (checked in CI).', col: '#a99cff', size: 20, d: .2 },
    ], t, beats[1] + .2, 90);
  }
  c.restore();
  if (peel < 1) { c.save(); c.beginPath(); c.rect(lerp(0, W + 300, peel), -60, W + 360, H + 120); c.clip(); plate(c, t); c.restore(); c.save(); c.fillStyle = C.pink; c.fillRect(lerp(0, W + 300, peel) - 18, -60, 18, H + 120); c.restore(); }
}

// ---------- end card, born from the printers ----------
function sceneEnd(c, t) {
  paperBg(c, t);
  const L = t - T.end;
  // the five printers, printed in by a halftone reveal
  const rv = seg(L, -.05, .75, E.cOut);
  const iw = 1180, ih = iw * 1360 / 2048, ix = 960 - iw / 2, iy = 1080 - ih + 30;
  if (rv > 0) {
    const m = document.createElement('canvas'); m.width = W; m.height = H; const g = m.getContext('2d');
    if (rv < 1) halftone(g, rv, '#000', 1, 34); else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
    g.globalCompositeOperation = 'source-in'; g.drawImage(IMG.agents, ix, iy, iw, ih);
    c.save(); c.globalCompositeOperation = 'multiply'; c.drawImage(m, 0, Math.sin(L * 2.4) * 3); c.restore();
  }
  // the thread runs in from the left and becomes the underline of the name
  const word = 'UNLINKED'; const font = F.disp(240, 900); const tw = measure(c, word, font, '5px');
  thread(c, [[-40, 420], [400, 300], [700, 380], [960 - tw / 2, 380]], seg(L, .55, 1.85, E.cInOut), t, C.violet, 9, 1.5);
  thread(c, [[960 - tw / 2, 380], [960 + tw / 2, 380]], seg(t, T.logo, T.logo + .5, E.cOut), t, C.violet, 9, 1.5);
  let x = 960 - tw / 2;
  for (let i = 0; i < word.length; i++) { const w = measure(c, word[i], font, '5px'); stamp(c, word[i], x, 340, font, C.ink, t, T.logo - .02 + i * .03, { from: 1.7, reg: 2.5, reg0: 24, ls: '5px' }); x += w; }
  txt(c, 'solanathouu.github.io/unlinked', 960, 452, F.mono(40, 600), C.violet, { align: 'center', a: seg(t, T.logo + .7, T.logo + 1.0), stretch: 'semi-condensed' });
  txt(c, 'Code, data and evaluation: github.com/solanathouu/unlinked', 960, 500, F.sans(28, 600), C.ink2, { align: 'center', a: seg(t, T.logo + 1.2, T.logo + 1.5) });
  chip(c, 'BUILT ON RELATE 1.6.0  ·  OPENALEX  ·  CLAUDE', 960, 532, F.mono(20, 600), C.sheet, C.violet, { align: 'center', h: 44, a: seg(t, T.logo + 1.7, T.logo + 2.0), stretch: 'semi-condensed', shadow: C.pink });
}

// ---------- captions over the footage (also written to captions.srt with the on-screen statements) ----------
const CAPS = [
  [T.qfoot + .2, T.agents - .4, 'No key needed: a recorded run, replayed. Every query reruns live.'],
  [T.cyfoot + .35, T.critic - .05, 'Each query, as it runs: parameters, rows, time.'],
  [T.crFoot + .3, T.answer - .1, `This run: all ${D.sentences} sentences hold.`],
  [T.ansfoot + .2, T.cy2 - .05, 'Click a lead: the camera flies to its path.'],
  [T.cy2 + .3, T.dc - .05, 'Show the Cypher: the exact query, so anyone can rerun it.'],
];
const bv = D.bench;
// every statement on screen, in order, for captions.srt (short enough to read muted)
window.SRT = [
  [0, bar(2), `Two fields of medicine. Raynaud's: ${fmt(D.a.works)} papers. Fish oil: ${fmt(D.c.works)}.`],
  [bar(2), T.swan, 'Papers that mention both, up to 31 December 1985: 0.'],
  [T.swan, T.swan + bar(2), '1986. Don Swanson reads both, by hand.'],
  [T.swan + bar(2), T.swan + bar(3), "His bet: fish oil could help Raynaud's."],
  [T.swan + bar(3), T.title, '1989. A double-blind trial backs it.'],
  [T.title, T.quest, 'Unlinked finds the links between fields that no paper has made yet.'],
  [T.quest, T.qfoot, 'Ask a question across the scientific literature.'],
  CAPS[0],
  ...AG.map((a, i) => [T.agents + i * 3.75, T.agents + (i + 1) * 3.75, `${a.n[0] + a.n.slice(1).toLowerCase()}: ${D.done[a.k].split(';')[0]}.`]),
  [T.cypher, T.cyfoot, 'Every step is a Cypher query on Relate, in your browser tab.'],
  CAPS[1],
  [T.crMotion, T.crFoot, "A sentence the graph can't back gets struck."],
  CAPS[2],
  [T.answer, T.ansfoot, `${D.leads.length} leads. Lead 3 is a bridge Swanson named in 1986.`],
  CAPS[3], CAPS[4],
  [T.dc, T.brk, 'All of it runs on Relate: browser, Node and MCP, same Cypher files.'],
  [T.brk, T.proof, 'A good answer is not a proof. So we turned back the clock.'],
  [T.proof, T.bench, `As of 1985, ${Math.round(D.recall10 * D.bridges)} of Swanson's ${D.bridges} bridges rank in the top 10. Random: ${(D.random10 * D.bridges).toFixed(1)}.`],
  [T.bench, T.lose, `A field frozen in ${bv.graphYears.split('..')[1]}. ROC AUC ${bv.auc.value.toFixed(3)} vs ${bv.pa.value.toFixed(3)} for popularity.`],
  [T.lose, T.lose + 2.5, `Where it loses: vector similarity ${bv.hardCos.value.toFixed(3)}, Unlinked ${bv.hard.value.toFixed(3)}.`],
  [T.lose + 2.5, T.run, `Held-out Swanson cases: ${D.heldOut.median_recall_at_10.toFixed(2)}, below our own bar.`],
  [T.run, T.run + bar(2), 'One command, no install, no key.'],
  [T.run + bar(2), T.end, `Claude Code queries the graph over read-only MCP: ${D.mcp.read_cypher.elapsed_ms.toFixed(1)} ms.`],
  [T.end, DUR, 'Unlinked. solanathouu.github.io/unlinked. Built on Relate 1.6.0.'],
];

// ================= render =================
// scene bounds, for the slow camera push on motion-designed scenes (footage scenes push in on their own)
const SCENES = [T.hook, T.swan, T.title, T.quest, T.qfoot, T.agents, T.cypher, T.cyfoot, T.critic, T.crFoot, T.answer, T.ansfoot, T.cy2, T.dc, T.brk, T.proof, T.bench, T.lose, T.run, T.end, DUR];
const FULL_FOOT = [T.qfoot, T.ansfoot];
// camera punch on the beat while the drums play (the same grid as music.js)
const DRUMS = [[T.title, T.critic], [T.critic + bar(2), T.brk], [T.proof, T.run], [T.run + bar(2), T.logo + .01]];
function punch(t) {
  for (const [a, b] of DRUMS) if (t >= a && t < b + .4) {
    const k = Math.floor((t - a) / BEAT); const since = t - a - k * BEAT; const strong = (k % 4 === 0) ? 1 : .45;
    return strong * Math.exp(-since * 9);
  }
  return 0;
}
function draw(c, t) {
  c.save(); c.fillStyle = C.paper; c.fillRect(0, 0, W, H);
  let si = 0; while (si < SCENES.length - 2 && t >= SCENES[si + 1]) si++;
  const s0 = SCENES[si], s1 = SCENES[si + 1], sp = clamp((t - s0) / (s1 - s0));
  const push = FULL_FOOT.includes(s0) ? 0 : .045 * E.cInOut(sp);
  const zoom = 1 + push + .012 * punch(t);
  const dx = Math.sin(t * .37) * 6, dy = Math.cos(t * .29) * 4;
  c.save(); c.translate(960 + dx, 540 + dy); c.scale(zoom, zoom); c.translate(-960, -540);
  if (t < T.swan) sceneHook(c, t);
  else if (t < T.title) sceneSwanson(c, t);
  else if (t < T.quest) { sceneTitle(c, t); }
  else if (t < T.qfoot) sceneQuest(c, t);
  else if (t < T.agents) sceneQFoot(c, t);
  else if (t < T.cypher) sceneAgents(c, t);
  else if (t < T.cyfoot) sceneCypher(c, t);
  else if (t < T.critic) sceneCyFoot(c, t);
  else if (t < T.crFoot) sceneCritic(c, t);
  else if (t < T.answer) sceneStampFoot(c, t);
  else if (t < T.ansfoot) sceneAnswer(c, t);
  else if (t < T.cy2) sceneFly(c, t);
  else if (t < T.dc) sceneCy2(c, t);
  else if (t < T.brk) sceneRelate(c, t);
  else if (t < T.proof) sceneBreak(c, t);
  else if (t < T.bench) sceneProof(c, t);
  else if (t < T.lose) sceneBench(c, t);
  else if (t < T.run) sceneLose(c, t);
  else if (t < T.end) sceneRun(c, t);
  else sceneEnd(c, t);
  c.restore();
  for (const [a, b, s] of CAPS) caption(c, s, t, a, b);
  // transitions: halftone wipes across hard scene changes
  const wipe = (tc, col, dir = 1, d = .3) => { if (t > tc - d && t < tc + d) halftone(c, t < tc ? seg(t, tc - d, tc, E.qOut) : 1 - seg(t, tc, tc + d, E.qIn ?? E.lin), col, t < tc ? dir : -dir); };
  wipe(T.agents, C.pink, 1); wipe(T.cypher, C.blue, -1); wipe(T.answer, C.violet, 1); wipe(T.ansfoot, C.pink, -1); wipe(T.dc, C.blue, 1); wipe(T.end, C.violet, 1, .28);
  if (t >= T.brk - .45 && t < T.brk + .1) { // the blue plate rolls up over the page
    const p = seg(t, T.brk - .45, T.brk, E.xIn); c.save(); c.beginPath(); c.rect(0, H - H * p - 40, W, H * p + 40); c.clip(); plate(c, t); c.restore();
    c.fillStyle = C.pink; c.fillRect(0, H - H * p - 40, W, 14);
  }
  grainOver(c, t);
  c.restore();
}
async function render(t) {
  await Promise.all(needs(t).map(getFrame));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  draw(ctx, t);
}
window.render = render;

window.ready = (async () => {
  await Promise.all([F.disp(100), F.disp(100, 800), F.sans(40), F.sans(40, 500), F.sans(40, 800), F.mono(20), F.mono(20, 500), F.mono(20, 600)].map((f) => document.fonts.load(f)));
  await Promise.all([['paper', '/docs/design/images/web/b-paper.webp'], ...['planner', 'researcher', 'analyst', 'writer', 'critic', 'agents'].map((k) => [k, `img/${k}.webp`])].map(([k, s]) => loadImg(k, s)));
  await Promise.all(['fish'].map(loadTake));
  PAPER_PAT = ctx.createPattern(IMG.paper, 'repeat'); SPECKS = makeSpecks(); DOTS = makeDots();
  console.log('fonts', document.fonts.check(F.disp(20)), document.fonts.check(F.mono(20)), document.fonts.check(F.sans(20)));
})();
