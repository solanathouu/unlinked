// Unlinked, "one take" cut (concept B, docs/video/2026-12-09-brainstorm.md). Every frame is the real site,
// full frame: screen takes of a local build of the deployed commit (tools/record.mjs), re-framed by a virtual
// camera (crop, zoom, motion blur) and re-timed (speed ramps, rewind). render(t) draws one 1920x1080 frame.
// Times are on the music's bar grid (music/grid.json, measured on the chosen track by tools/tempo.py).
'use strict';
const W = 1920, H = 1080, FPS = 60;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');

// ---------- grid ----------
let BPM = 132, DOWN = 0; // DOWN: time of the first downbeat of bar 1 in the track
const BEAT = () => 60 / BPM, BAR = () => 4 * 60 / BPM;
const bar = (n) => DOWN + (n - 1) * BAR(); // start of bar n (1-based)
let DUR = 0;

// ---------- palette and type (site tokens, web/src/tokens.css) ----------
const C = { paper: '#f4efe3', sheet: '#fbf8f0', ink: '#221c3d', ink2: '#555a70', pink: '#ff4f9e', blue: '#2f55c4', violet: '#5b2a9e', yellow: '#f2c230' };
const F = {
  disp: (s, w = 900) => `${w} ${s}px "Big Shoulders Display"`,
  sans: (s, w = 600) => `${w} ${s}px "Hanken Grotesk"`,
  mono: (s, w = 500) => `${w} ${s}px "Martian Mono"`,
};

// ---------- maths ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  lin: (t) => t,
  cOut: (t) => 1 - Math.pow(1 - t, 3),
  cInOut: (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  xOut: (t) => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  xInOut: (t) => t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  // a "physical" settle: fast, slight overshoot, rest (Screen Studio style)
  spring: (t) => t >= 1 ? 1 : 1 - Math.exp(-7 * t) * Math.cos(5.2 * t),
};
const seg = (t, a, b, e = E.lin) => e(clamp((t - a) / (b - a)));

// Monotone cubic through [x, y] keys (Fritsch-Carlson): source time as a function of film time. Speed ramps
// stay smooth, never run backwards unless the keys do (the rewind), and never overshoot a key.
function mono(keys) {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  if (n === 1) return () => ys[0];
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0] + (x - xs[0]) * m[0];
    if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]) * m[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
// Camera path: keys [t, cx, cy, w, ease] in page CSS px (crop centre and width; height = w * 9 / 16).
// The ease of a key shapes the move that ARRIVES at it. Width is interpolated in log space (zoom feels even).
function camPath(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0].slice(1, 4);
    for (let i = 1; i < keys.length; i++) {
      const [t1, x1, y1, w1, e] = keys[i];
      if (t <= t1) {
        const [t0, x0, y0, w0] = keys[i - 1];
        const p = (e || E.cInOut)(clamp((t - t0) / (t1 - t0)));
        return [lerp(x0, x1, p), lerp(y0, y1, p), Math.exp(lerp(Math.log(w0), Math.log(w1), p))];
      }
    }
    return keys[keys.length - 1].slice(1, 4);
  };
}

// ---------- footage ----------
const TAKE = {};
const cache = new Map();
async function loadTake(name) { TAKE[name] = await (await fetch(`/rec/${name}/index.json`)).json(); }
const ev = (take, name) => { const e = TAKE[take].events.find((x) => x.name === name); if (!e) throw new Error(`no event ${name} in ${take}`); return e.t; };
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
  while (cache.size > 48) { const [k, v] = cache.entries().next().value; v.close && v.close(); cache.delete(k); }
  return bmp;
}

// ---------- shots ----------
// { a, b, take, src(t) -> take time, cam(t) -> [cx, cy, w], punch: beat pulse on, fx(c, t): overlay }
let SHOTS = [];
const shotAt = (t) => { let s = SHOTS[0]; for (const x of SHOTS) if (t >= x.a) s = x; return s; };

// beat pulse of the camera while the drums play (a 1.2 % push on each kick, stronger on the downbeat)
let DRUMS = [];
function punch(t) {
  for (const [a, b] of DRUMS) if (t >= a && t < b) {
    const k = Math.floor((t - a) / BEAT() + 1e-6), since = t - a - k * BEAT();
    return (k % 4 === 0 ? 1 : .5) * Math.exp(-since * 10);
  }
  return 0;
}
function camAt(sh, t) {
  const [x, y, w] = sh.cam(clamp(t, sh.a, sh.b - 1e-4));
  const ww = w * (1 - .014 * (sh.punch === false ? 0 : punch(t)));
  const hh = ww * 9 / 16;
  // keep the crop on the page
  return [clamp(x - ww / 2, 0, 1920 - ww), clamp(y - hh / 2, 0, 1080 - hh), ww, hh];
}
// how many sub-frames to blend for a 180-degree shutter: camera travel in film pixels and source frames skipped
function subframes(sh, t) {
  const dt = 1 / FPS, c0 = camAt(sh, t - dt), c1 = camAt(sh, t);
  const s = W / c1[2];
  const move = Math.hypot((c1[0] + c1[2] / 2 - c0[0] - c0[2] / 2) * s, (c1[1] + c1[3] / 2 - c0[1] - c0[3] / 2) * s) + Math.abs(c1[2] - c0[2]) * s / 2;
  const skip = Math.abs(sh.src(t) - sh.src(t - dt)) * 30; // source frames per film frame (takes run at ~30 fps)
  return Math.round(clamp(Math.max(move / 6, skip * .9), 1, 12));
}

// ---------- overlays ----------
function chip(c, s, x, y, a = 1, o = {}) {
  c.save(); c.globalAlpha = a; c.font = F.mono(o.size || 26, 500); c.letterSpacing = '0px'; c.textBaseline = 'middle';
  const w = c.measureText(s).width + 36, h = (o.size || 26) + 26;
  c.fillStyle = o.bg || C.ink; c.fillRect(x, y, w, h);
  c.fillStyle = C.pink; c.fillRect(x, y + h, w, 5);
  c.fillStyle = o.fg || C.sheet; c.fillText(s, x + 18, y + h / 2 + 1); c.restore();
}
function pointer(c, x, y, a, since) {
  c.save(); c.globalAlpha = a;
  if (since >= 0 && since < .55) { const p = since / .55; c.strokeStyle = C.violet; c.lineWidth = 5 * (1 - p) + 1; c.beginPath(); c.arc(x, y, 14 + 56 * E.cOut(p), 0, 7); c.stroke(); }
  const press = since >= 0 && since < .15 ? .85 : 1;
  c.translate(x, y); c.scale(press * 1.5, press * 1.5);
  const path = () => { c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 26); c.lineTo(7, 20); c.lineTo(12, 31); c.lineTo(17, 29); c.lineTo(12, 18); c.lineTo(21, 18); c.closePath(); };
  c.translate(3, 3); path(); c.fillStyle = C.pink; c.fill(); c.translate(-3, -3);
  path(); c.fillStyle = C.violet; c.fill(); c.strokeStyle = C.sheet; c.lineWidth = 1.6; c.stroke();
  c.restore();
}
// the take's clicks, drawn where they happened (the page has no cursor)
function clicks(c, sh, t, cr) {
  const tt = sh.src(t);
  for (const e of TAKE[sh.take].events) {
    if (e.x === undefined) continue;
    const dt = tt - e.t; if (dt < -1.0 || dt > .9) continue;
    const x = (e.x - cr[0]) / cr[2] * W, y = (e.y - cr[1]) / cr[3] * H;
    if (x < 0 || x > W || y < 0 || y > H) continue;
    const k = 1 - E.cOut(clamp((dt + 1.0) / .9));
    pointer(c, x + k * 180, y + k * 100, clamp((dt + 1.0) / .2) * (1 - clamp((dt - .6) / .3)), dt >= 0 ? dt : -1);
  }
}

// ---------- the cut ----------
function build() {
  const f = 'fish';
  const enter = ev(f, 'enter'), typed = ev(f, 'type_end'), pdone = ev(f, 'planner_done'), q1 = ev(f, 'first_query');
  const lead = ev(f, 'click_lead3'), answer = ev(f, 'answer'), cy = ev(f, 'show_cypher');
  const runSec = Math.round(answer - enter); // Enter to the answer, in the take
  const B = bar;
  SHOTS = [
    // 1. Flash-forward: the camera flies to the lit path of lead 3 (the real click, camera flyTo in the page)
    // (frame-by-frame flight from capture mode, window.__fly, take "fly": 150 frames at 1/60 s)
    { a: 0, b: B(2), take: 'fly', src: mono([[0, 0], [B(2), TAKE.fly.ts[TAKE.fly.ts.length - 1]]]),
      cam: camPath([[0, 930, 560, 1150], [B(2), 930, 560, 1050, E.lin]]), punch: false },
    // 2. Rewind to the question, x30 and braking, then hold while the tape stops
    { a: B(2), b: B(3), take: f, src: mono([[B(2), lead + 2.0], [B(2) + .25, lead - 4], [B(3) - .45, typed + .5], [B(3), typed + .45]]),
      cam: camPath([[B(2), 1000, 500, 700], [B(3) - .4, 560, 300, 1100, E.cInOut]]), punch: false,
      fx: (c, t) => chip(c, `${runSec} seconds earlier`, 64, 940, seg(t, B(2) + .35, B(2) + .6)) },
    // 3. Enter on the drop: the camera punches on the box, then springs onto the planner (1x)
    { a: B(3), b: B(4), take: f, src: mono([[B(3), enter - .02], [B(4), enter - .02 + BAR()]]),
      cam: camPath([[B(3), 560, 300, 1100], [B(3) + .3, 540, 190, 900, E.spring], [B(3) + .8, 200, 250, 620, E.spring], [B(4), 195, 255, 580, E.lin]]) },
    // 4. The researcher: x3 ramp, the works counter climbs while the two clusters fill
    { a: B(4), b: B(5), take: f, src: mono([[B(4), enter - .02 + BAR()], [B(4) + .3, enter + 2.4], [B(5) - .3, q1 - .8], [B(5), q1 - .45]]),
      cam: camPath([[B(4), 560, 170, 620], [B(4) + .9, 620, 200, 760, E.cInOut], [B(5), 1060, 600, 1150, E.cInOut]]) },
    // 5. The analyst's first Cypher queries on Relate (1x)
    { a: B(5), b: B(6), take: f, src: mono([[B(5), q1 - .45], [B(6), q1 + 2.0]]),
      cam: camPath([[B(5), 660, 860, 1300], [B(5) + .35, 650, 1000, 860, E.spring], [B(6), 650, 1000, 820, E.lin]]) },
    // 6. The bridges light up in the graph
    { a: B(6), b: B(7), take: f, src: mono([[B(6), q1 + 2.0], [B(7), q1 + 3.6]]),
      cam: camPath([[B(6), 900, 600, 1250], [B(7), 930, 560, 1000, E.lin]]) },
    // 7. Writer and critic: 6 of 6 sentences hold; the answer arrives (wide)
    { a: B(7), b: B(8), take: f, src: mono([[B(7), q1 + 3.6], [B(8), answer + .9]]),
      cam: camPath([[B(7), 170, 880, 560], [B(7) + 1.0, 170, 930, 540, E.cInOut], [B(7) + 1.35, 960, 540, 1920, E.spring], [B(8), 960, 540, 1880, E.lin]]) },
    // 8. The answer column: the camera glides down the three leads to lead 3
    { a: B(8), b: B(10), take: f, src: mono([[B(8), answer + .9], [B(10) - .1, lead - .9], [B(10), lead - .75]]),
      cam: camPath([[B(8), 1690, 330, 760], [B(9), 1690, 640, 760, E.cInOut], [B(10), 1600, 760, 1100, E.cInOut]]) },
    // 9. Click on lead 3: the page's camera flies to its path (1x)
    { a: B(10), b: B(11), take: f, src: mono([[B(10), lead - .75], [B(11), lead + 1.15]]),
      cam: camPath([[B(10), 1100, 560, 1650], [B(11), 980, 520, 1250, E.cInOut]]) },
    // 10. Show the Cypher: ramp to the click, then the query itself, close
    { a: B(11), b: B(13), take: f, src: mono([[B(11), lead + 1.15], [B(11) + .8, cy - .6], [B(12), cy + .2], [B(13), cy + 2.6]]),
      cam: camPath([[B(11), 980, 520, 1250], [B(11) + .9, 1600, 820, 1000, E.cInOut], [B(12) + .3, 1650, 760, 640, E.spring], [B(13), 1650, 740, 600, E.lin]]) },
    ];
  DRUMS = [[B(3), B(37)], [B(39), B(59)]];
  // sound: tape stop 0.3 s of silence before the drop; effects on the cuts and camera moves
  window.MIX = { stopAt: B(3) - .64, dropAt: B(3), end: 1e9 };
  window.SFX = [
    { k: 'rewind', t: B(2) + .02, t1: B(3) - .6 },
    { k: 'key', t: B(3) },
    { k: 'whoosh', t: B(3) + .3, lead: .2 }, { k: 'whoosh', t: B(3) + .8, lead: .3 },
    { k: 'whoosh', t: B(5) + .35, lead: .3 }, { k: 'whoosh', t: B(6), lead: .3, amp: .15 },
    { k: 'stamp', t: B(7) + (ev(f, 'critic_on') - q1 - 3.6) / (answer + .9 - q1 - 3.6) * BAR() }, { k: 'whoosh', t: B(7) + 1.35, lead: .3 },
    { k: 'click', t: B(10) + .75 * BAR() / 1.9 }, { k: 'click', t: B(12) - .02 },
    { k: 'whoosh', t: B(11) + .9, lead: .5 }, { k: 'whoosh', t: B(12) + .3, lead: .25 },
  ];
  DUR = Math.min(SHOTS[SHOTS.length - 1].b, window.CUT_END || 1e9);
  window.DUR = DUR; window.MIX.end = Math.min(window.MIX.end, DUR);
}

// ---------- render ----------
async function render(t) {
  const sh = shotAt(t);
  const K = subframes(sh, t);
  const times = Array.from({ length: K }, (_, i) => t - .5 * (i / K) / FPS);
  const urls = times.map((ti) => frameUrl(sh.take, sh.src(ti)));
  const bmps = await Promise.all(urls.map(getFrame));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1; ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H);
  const s = TAKE[sh.take].dpr;
  times.forEach((ti, i) => {
    const cr = camAt(sh, ti);
    ctx.globalAlpha = 1 / (i + 1);
    ctx.drawImage(bmps[i], cr[0] * s, cr[1] * s, cr[2] * s, cr[3] * s, 0, 0, W, H);
  });
  ctx.globalAlpha = 1;
  clicks(ctx, sh, t, camAt(sh, t));
  if (sh.fx) sh.fx(ctx, t);
}
window.render = render;

window.ready = (async () => {
  await Promise.all([F.disp(100), F.sans(40), F.mono(20)].map((f) => document.fonts.load(f)));
  try { const g = await (await fetch('music/grid.json')).json(); BPM = g.bpm; DOWN = g.downbeat; } catch { /* plan grid */ }
  await Promise.all(['fish', 'fly'].map(loadTake));
  build();
})();
