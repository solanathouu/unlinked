// Unlinked, "one take" cut. Every frame is the real site,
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
  // a "physical" settle: fast, slight overshoot, rest (screen-recording style)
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
  if (o.right) x = W - x - w;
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


// big type over the footage: one line, word by word on the beat grid, misregistered pink under ink (riso)
function bigText(c, s, t, t0, t1, o = {}) {
  if (t < t0 || t > t1) return;
  const size = o.size || 112, words = s.split(' '), step = o.step || .11;
  c.save(); c.font = F.disp(size, 900); c.letterSpacing = '1px'; c.textBaseline = 'alphabetic';
  const sp = c.measureText(' ').width, ws = words.map((w) => c.measureText(w).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
  let x = o.x ?? (W - total) / 2; const y = o.y ?? 980;
  const out = clamp((t1 - t) / .12);
  if (o.band !== false) {
    const k = E.cOut(clamp((t - t0) / .18));
    c.globalAlpha = out; c.fillStyle = C.paper; c.fillRect(0, y - size * .86 - 22, W * k, size + 34);
    c.fillStyle = C.pink; c.fillRect(0, y + 12, W * k, 8);
  }
  words.forEach((w, i) => {
    const ti = t0 + .08 + i * step; if (t < ti) { x += ws[i] + sp; return; }
    const p = E.spring(clamp((t - ti) / .22));
    c.globalAlpha = out;
    c.save(); c.translate(x + ws[i] / 2, y); c.scale(lerp(1.35, 1, p), lerp(1.35, 1, p)); c.translate(-ws[i] / 2, 0);
    c.fillStyle = C.pink; c.fillText(w, 4, 4);
    c.fillStyle = o.ink || C.violet; c.fillText(w, 0, 0); c.restore();
    x += ws[i] + sp;
  });
  c.restore();
}
// one source frame, cropped (CSS px of the page) into a rect of the film
function drawFoot(c, take, src, crop, rect) {
  const bmp = cache.get(frameUrl(take, src)); if (!bmp) return;
  const s = TAKE[take].dpr;
  c.drawImage(bmp, crop[0] * s, crop[1] * s, crop[2] * s, crop[3] * s, rect[0], rect[1], rect[2], rect[3]);
}
function panel(c, x, y, w, h, title, sub) {
  c.save(); c.fillStyle = C.sheet; c.fillRect(x, y, w, h);
  c.strokeStyle = C.ink; c.lineWidth = 3; c.strokeRect(x, y, w, h);
  c.fillStyle = C.pink; c.fillRect(x, y + h, w, 7);
  c.font = F.disp(44, 900); c.fillStyle = C.ink; c.letterSpacing = '1px'; c.textBaseline = 'alphabetic'; c.fillText(title, x + 28, y + 62);
  c.font = F.mono(19, 500); c.fillStyle = C.ink2; c.letterSpacing = '0px'; c.fillText(sub, x + 28, y + 96);
  c.restore();
}
// a terminal: lines typed at cps, the last line keeps a cursor
function term(c, x, y, w, h, lines, t, t0, o = {}) {
  c.save(); c.fillStyle = '#1b1830'; c.fillRect(x, y, w, h);
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.font = F.mono(o.size || 21, 500); c.letterSpacing = '0px'; c.textBaseline = 'top';
  const lh = (o.size || 21) * 1.55; let budget = (t - t0) * (o.cps || 900), yy = y + 22;
  const cw = c.measureText('M').width, per = Math.max(10, Math.floor((w - 48) / cw));
  for (const [txt, col] of lines) {
    if (budget <= 0) break;
    const shown = txt.slice(0, Math.max(0, Math.floor(budget)));
    budget -= txt.length + 6;
    c.fillStyle = col || '#e9e4f5';
    let rest = shown, first = true;
    do {
      const room = per - (first ? 0 : 4);
      let cut = rest.length <= room ? rest.length : rest.lastIndexOf(' ', room);
      if (cut <= room * .5) cut = Math.min(rest.length, room);
      c.fillText((first ? '' : '    ') + rest.slice(0, cut), x + 24, yy); yy += lh;
      rest = rest.slice(cut).replace(/^ +/, ''); first = false;
    } while (rest.length);
  }
  c.restore();
}

// ---------- the cut ----------
function build() {
  const f = 'fish';
  const enter = ev(f, 'enter'), typed = ev(f, 'type_end'), pdone = ev(f, 'planner_done'), q1 = ev(f, 'first_query');
  const lead = ev(f, 'click_lead'), answer = ev(f, 'answer'), cy = ev(f, 'show_cypher');
  const runSec = Math.round(answer - enter); // Enter to the answer, in the take
  const lc = TAKE[f].events.find((e) => e.name === 'click_lead');
  const L = 'live', lType = ev(L, 'type_start'), lEnter = ev(L, 'enter'), lAna = ev(L, 'analyst_on'), lWri = ev(L, 'writer_on');
  const lAns = ev(L, 'answer'), lStop = ev(L, 'stop'), lCrit = ev(L, 'critic_on');
  const dcClick = ev('dc', 'click_dc'), dcAns = ev('dc', 'answer');
  const liveTypeSpeed = (lEnter - .03 - lType + .4) / (bar(15) - bar(13));
  // the live run's clock: real seconds since Enter in the take, whatever the speed of the shot
  const liveClock = (c, t) => { const sh = shotAt(t), sec = clamp(sh.src(t) - lEnter, 0, lAns - lEnter);
    chip(c, `Live run, sped up: ${sec.toFixed(1)} s of real time`, 64, 990, 1, { size: 24, bg: C.violet, right: true }); };
  // recap: a cut per beat for 6 bars, then per half beat for 4: the film's own shots, faster and faster
  const recap = (a, b) => {
    const pool = [
      ['fly', 1.6, [930, 560, 1000]], [f, enter + .8, [560, 190, 900]], [f, q1 + 3.2, [930, 560, 1000]], [f, answer + 1, [960, 540, 1880]],
      [f, lead + 1.2, [980, 520, 1150]], [f, cy + 2, [1650, 750, 620]], [L, lAna + 1, [650, 1000, 820]], [L, lAns + 2, [960, 540, 1600]],
      ['dc', dcAns + 1, [980, 540, 1300]], ['proof', 7, [330, 420, 760]], ['proof', 7, [1520, 440, 860]], ['fly', .6, [930, 560, 1000]],
    ];
    const out = []; let t = a, i = 0;
    while (t < b - 1e-6) {
      const d = t < bar(57) ? BEAT() : BEAT() / 2, [k, x, cam] = pool[i % pool.length];
      out.push({ a: t, b: t + d, take: k, src: mono([[t, x], [t + d, x + d * 1.5]]), cam: camPath([[t, cam[0], cam[1], cam[2] * 1.06], [t + d, cam[0], cam[1], cam[2], E.lin]]) });
      t += d; i++;
    }
    return out;
  };
  const B = bar;
  SHOTS = [
    // 1. Flash-forward: the camera flies along the lit path of the lead the film opens later
    // (frame-by-frame flight from capture mode, window.__fly, take "fly": 150 frames at 1/60 s)
    { a: 0, b: B(2), take: 'fly', src: mono([[0, 0], [B(2), TAKE.fly.ts[TAKE.fly.ts.length - 1]]]),
      cam: camPath([[0, 930, 560, 1150], [B(2), 930, 560, 1050, E.lin]]), punch: false },
    // 2. Rewind to the question, x30 and braking, then hold while the tape stops
    { a: B(2), b: B(3), take: f, src: mono([[B(2), lead + 2.0], [B(2) + .25, lead - 4], [B(3) - .45, typed + .5], [B(3), typed + .45]]),
      cam: camPath([[B(2), 1000, 500, 700], [B(3) - .4, 560, 300, 1100, E.cInOut]]), punch: false,
      fx: (c, t) => chip(c, `${runSec} seconds earlier`, 64, 960, seg(t, B(2) + .35, B(2) + .6), { right: true }) },
    // 3. Enter on the drop: the camera punches on the box, then springs onto the planner (1x)
    { a: B(3), b: B(4), take: f, src: mono([[B(3), enter - .02], [B(4), enter - .02 + BAR()]]),
      cam: camPath([[B(3), 560, 300, 1100], [B(3) + .3, 540, 190, 900, E.spring], [B(3) + .8, 200, 250, 620, E.spring], [B(4), 195, 255, 580, E.lin]]) },
    // 4. The researcher: x3 ramp, the works counter climbs while the two clusters fill
    { a: B(4), b: B(5), take: f, src: mono([[B(4), enter - .02 + BAR()], [B(4) + .3, enter + 2.4], [B(5) - .3, q1 - .8], [B(5), q1 - .45]]),
      cam: camPath([[B(4), 560, 170, 620], [B(4) + .9, 620, 200, 760, E.cInOut], [B(5), 1060, 600, 1150, E.cInOut]]) },
    // 5. The analyst's first Cypher queries on Relate (1x)
    { a: B(5), b: B(6), take: f, src: mono([[B(5), q1 - .45], [B(6), q1 + 1.0]]),
      cam: camPath([[B(5), 660, 860, 1300], [B(5) + .35, 650, 1000, 860, E.spring], [B(6), 650, 1000, 820, E.lin]]) },
    // 6. The bridges light up in the graph
    { a: B(6), b: B(7), take: f, src: mono([[B(6), q1 + 1.0], [B(7), q1 + 2.75]]),
      cam: camPath([[B(6), 900, 600, 1250], [B(7), 930, 560, 1000, E.lin]]) },
    // 7. Writer and critic: 6 of 6 sentences hold; the answer arrives (wide)
    { a: B(7), b: B(8), take: f, src: mono([[B(7), q1 + 2.75], [B(8), answer + .9]]),
      cam: camPath([[B(7), 170, 880, 560], [B(7) + 1.0, 170, 930, 540, E.cInOut], [B(7) + 1.35, 960, 540, 1920, E.spring], [B(8), 960, 540, 1880, E.lin]]) },
    // 8. The answer column: the camera glides down the three leads, then onto the one that gets clicked
    { a: B(8), b: B(10), take: f, src: mono([[B(8), answer + .9], [B(10) - .1, lead - .9], [B(10), lead - .75]]),
      cam: camPath([[B(8), 1690, 330, 760], [B(9), 1690, 640, 760, E.cInOut], [B(10), Math.min(1370, lc.x), clamp(lc.y, 310, 770), 1100, E.cInOut]]) },
    // 9. The click on that lead: the page's camera flies to its path (1x)
    { a: B(10), b: B(11), take: f, src: mono([[B(10), lead - .75], [B(11), lead + 1.15]]),
      cam: camPath([[B(10), 1100, 560, 1650], [B(11), 980, 520, 1250, E.cInOut]]) },
    // 10. Show the Cypher: ramp to the click, then the query itself, close
    { a: B(11), b: B(13), take: f, src: mono([[B(11), lead + 1.15], [B(11) + .8, cy - .6], [B(12), cy + .2], [B(13), cy + 2.6]]),
      cam: camPath([[B(11), 980, 520, 1250], [B(11) + .9, 1600, 820, 1000, E.cInOut], [B(12) + .3, 1650, 760, 640, E.spring], [B(13), 1650, 740, 600, E.lin]]) },

    // ---------- live, with the key (take "live": a real run, the user's Anthropic key, no OpenAlex key) ----------
    // 11. The question typed into the real box; the page says the key is set
    { a: B(13), b: B(15), take: L, src: mono([[B(13), lType - .4], [B(15), lEnter - .03]]),
      cam: camPath([[B(13), 650, 366, 1300], [B(15), 560, 250, 1000, E.cInOut]]),
      fx: (c, t) => bigText(c, 'Any question.', t, B(13) + .2, B(14) + 1.6, { y: 960 }) },
    // 12. Enter: the planner splits it into two literatures (1x)
    { a: B(15), b: B(16), take: L, src: mono([[B(15), lEnter - .03], [B(16), lEnter + 1.8]]),
      cam: camPath([[B(15), 560, 250, 1000], [B(15) + .45, 200, 250, 620, E.spring], [B(16), 195, 255, 580, E.lin]]), fx: liveClock },
    // 13. The researcher fetches from OpenAlex, about x2
    { a: B(16), b: B(18), take: L, src: mono([[B(16), lEnter + 1.8], [B(18), lAna]]),
      cam: camPath([[B(16), 560, 170, 620], [B(16) + 1.2, 620, 200, 760, E.cInOut], [B(18), 1060, 600, 1150, E.cInOut]]), fx: liveClock },
    // 14. The analyst's Cypher on Relate, then its bridges
    { a: B(18), b: B(19), take: L, src: mono([[B(18), lAna], [B(19), lWri]]),
      cam: camPath([[B(18), 650, 1000, 860], [B(19), 650, 1000, 820, E.lin]]), fx: liveClock },
    // 15. The writer, about x3, the paths lit in the graph
    { a: B(19), b: B(21), take: L, src: mono([[B(19), lWri], [B(21), lCrit]]),
      cam: camPath([[B(19), 1000, 560, 1350], [B(21), 1000, 520, 1050, E.lin]]), fx: liveClock },
    // 16. The critic replays every sentence; the answer arrives
    { a: B(21), b: B(22), take: L, src: mono([[B(21), lCrit], [B(22), lAns + 1.0]]),
      cam: camPath([[B(21), 170, 930, 560], [B(21) + .9, 960, 540, 1920, E.spring], [B(22), 960, 540, 1880, E.lin]]), fx: liveClock },
    // 17. The answer, read close
    { a: B(22), b: B(25), take: L, src: mono([[B(22), lAns + 1.0], [B(25), lStop - .2]]),
      cam: camPath([[B(22), 1690, 330, 760], [B(24), 1690, 520, 760, E.cInOut], [B(25), 1600, 600, 1000, E.cInOut]]),
      fx: (c, t) => bigText(c, 'Your keys, kept in your browser.', t, B(23), B(25) - .05, { size: 92, y: 990 }) },
    // 18. Not only medicine: a recorded example from another field, about x2
    { a: B(25), b: B(29), take: 'dc', src: mono([[B(25), dcClick - .9], [B(26), dcClick + .6], [B(28), dcAns + .2], [B(29), dcAns + 2.6]]),
      cam: camPath([[B(25), 1125, 489, 1000], [B(26), 1000, 560, 1500, E.cInOut], [B(28), 980, 540, 1300, E.lin], [B(28) + .5, 1690, 360, 800, E.spring], [B(29), 1690, 420, 780, E.lin]]),
      fx: (c, t) => bigText(c, 'Not only medicine.', t, B(25) + .1, B(26) + 1.2) },
    // ---------- Relate: the same Cypher in three runtimes ----------
    // 19. In the browser: the query log of the fish oil run (Relate compiled to WebAssembly, in the tab)
    { a: B(29), b: B(31), take: f, src: mono([[B(29), answer + .2], [B(31), answer + 3.8]]),
      cam: camPath([[B(29), 650, 990, 900], [B(31), 640, 1000, 760, E.lin]]),
      fx: (c, t) => chip(c, '1  In the browser: Relate compiled to WebAssembly', 64, 64, seg(t, B(29) + .1, B(29) + .3), { size: 30, right: true }) },
    // 20. In a terminal: one npx command, the same closed-discovery query (real output)
    { a: B(31), b: B(33), draw: (c, t) => {
        panel(c, 120, 120, 1680, 840, 'npx, one command', 'an excerpt of its real output, captured on 2026-12-09 (Node 22.18 or later)');
        term(c, 120, 240, 1680, 720, TERMLINES, t, B(31) + .2, { size: 18, cps: 650 });
      }, fx: (c, t) => chip(c, '2  In a terminal: named Cypher on Relate', 64, 960, seg(t, B(31) + .1, B(31) + .3), { size: 30 }) },
    // 21. In Claude Code over MCP: read_cypher on the read-only server (real exchange)
    { a: B(33), b: B(35), draw: (c, t) => {
        panel(c, 120, 120, 1680, 840, 'Claude Code, over MCP, read-only', MCP.server);
        term(c, 120, 240, 1680, 720, MCPLINES, t, B(33) + .2, { size: 24, cps: 420 });
      }, fx: (c, t) => chip(c, '3  In your assistant: the same Relate store', 64, 960, seg(t, B(33) + .1, B(33) + .3), { size: 30 }) },
    // 22. The three side by side
    { a: B(35), b: B(37), extra: () => [[f, q1 + .3]], draw: (c, t) => {
        const cols = [[60, 'Browser'], [660, 'Terminal'], [1260, 'MCP']], k = (i) => E.spring(clamp((t - B(35) - i * BEAT()) / .3));
        cols.forEach(([x, name], i) => {
          c.save(); c.globalAlpha = clamp(k(i) * 3); c.translate(0, (1 - k(i)) * 80);
          panel(c, x, 140, 600, 680, name, i === 0 ? 'Relate WASM, in the tab' : i === 1 ? 'npx (Node 22.18 or later)' : 'relate serve --mcp --read-only');
          if (i === 0) { drawFoot(c, f, q1 + .3, [346, 990, 600, 75], [x + 20, 270, 560, 70]); term(c, x + 20, 370, 560, 420, THREE[0], 99, 0, { size: 17 }); }
          else term(c, x + 20, 270, 560, 520, THREE[i], 99, 0, { size: 17 });
          c.restore();
        });
      }, fx: (c, t) => bigText(c, 'Named Cypher. Three runtimes.', t, B(36) - .2, B(37) - .05, { size: 96, y: 1000 }) },
    // ---------- the break, then the proof (take "proof": the proof section of the same page) ----------
    { a: B(37), b: B(39), take: 'proof', src: mono([[B(37), .5], [B(37) + .6, 2.0], [B(38) + .8, 4.2], [B(39), 4.6]]),
      cam: camPath([[B(37), 960, 540, 1920], [B(39), 900, 420, 1500, E.cInOut]]),
      fx: (c, t) => bigText(c, 'A good answer is not a proof.', t, B(37) + .25, B(39) - .1, { size: 104, y: 1000 }) },
    { a: B(39), b: B(41), take: 'proof', src: mono([[B(39), 6], [B(41), 8]]),
      cam: camPath([[B(39), 600, 150, 1250], [B(40), 330, 400, 760, E.spring], [B(40) + BEAT() * 2, 330, 470, 760, E.spring], [B(41), 330, 450, 740, E.lin]]) },
    { a: B(41), b: B(45), take: 'proof', src: mono([[B(41), 8], [B(45), 12]]),
      cam: camPath([[B(41), 390, 560, 820], [B(43), 390, 600, 800, E.lin], [B(43) + .4, 1290, 440, 1150, E.spring], [B(45), 1300, 450, 1100, E.lin]]) },
    { a: B(45), b: B(51), take: 'proof', src: mono([[B(45), 16], [B(51), 22]]),
      cam: camPath([[B(45), 1290, 510, 1150], [B(47), 1280, 530, 1060, E.cInOut], [B(47) + .4, 390, 500, 820, E.spring], [B(49), 390, 520, 780, E.lin], [B(49) + .4, 1310, 570, 1150, E.spring], [B(51), 1300, 600, 1050, E.lin]]),
      fx: (c, t) => bigText(c, 'Where it loses, it says so.', t, B(45) + .1, B(47) - .05, { size: 96, y: 1000 }) },
    // ---------- the recap: the film again, one cut per beat, then per half beat ----------
    ...recap(B(51), B(61)),
    // ---------- the last hit: the site's own footer ----------
    { a: B(61), b: B(61) + 3.5, take: 'proof', src: mono([[B(61), 32], [B(61) + 3.5, 33]]), punch: false,
      cam: camPath([[B(61), 520, 930, 1500], [B(61) + .5, 520, 900, 1050, E.spring], [B(61) + 3.5, 520, 900, 960, E.lin]]),
      fx: (c, t) => {
        const a = seg(t, B(61) + .3, B(61) + .6);
        c.save(); c.globalAlpha = a; c.fillStyle = C.paper; c.fillRect(0, 0, W, 300); c.fillStyle = C.pink; c.fillRect(0, 300, W * a, 6); c.restore();
        chip(c, 'solanathouu.github.io/unlinked', 64, 56, a, { size: 40 });
        chip(c, 'No install. No key for the examples.', 64, 150, seg(t, B(61) + .45, B(61) + .75), { size: 28, bg: C.violet });
        c.save(); c.globalAlpha = seg(t, B(61) + .55, B(61) + .85); c.font = F.mono(24, 500); c.fillStyle = C.ink; c.letterSpacing = '0px'; c.fillText('Music: Eleven Music (ElevenLabs)', 64, 262); c.restore();
      } },
    ];
  DRUMS = [[B(3), B(37)], [B(39), B(61)]];
  // sound: tape stop 0.3 s of silence before the drop; effects on the cuts and camera moves
  window.MIX = { stopAt: B(3) - .64, dropAt: B(3), breakFrom: B(37), breakTo: B(39), hitAt: B(61), hitFrom: B(41) - .005, end: 1e9 };
  window.SFX = [
    { k: 'rewind', t: B(2) + .02, t1: B(3) - .6 },
    { k: 'key', t: B(3) },
    { k: 'whoosh', t: B(3) + .3, lead: .2 }, { k: 'whoosh', t: B(3) + .8, lead: .3 },
    { k: 'whoosh', t: B(5) + .35, lead: .3 }, { k: 'whoosh', t: B(6), lead: .3, amp: .15 },
    { k: 'stamp', t: B(7) + (answer - q1 - 2.75) / (answer + .9 - q1 - 2.75) * BAR() }, { k: 'whoosh', t: B(7) + 1.35, lead: .3 },
    { k: 'click', t: B(10) + .75 * BAR() / 1.9 }, { k: 'click', t: B(12) - .02 },
    { k: 'whoosh', t: B(11) + .9, lead: .5 }, { k: 'whoosh', t: B(12) + .3, lead: .25 },
    // live
    { k: 'typing', t: B(13) + .4 / liveTypeSpeed, n: 46, cps: 46 / ((ev(L, 'type_end') - lType) / liveTypeSpeed) },
    { k: 'stamp', t: B(13) + .2 }, { k: 'key', t: B(15) },
    { k: 'whoosh', t: B(15) + .45, lead: .3 }, { k: 'whoosh', t: B(16), lead: .3, amp: .15 }, { k: 'whoosh', t: B(18), lead: .3, amp: .15 },
    { k: 'whoosh', t: B(19), lead: .3, amp: .15 }, { k: 'whoosh', t: B(21) + .9, lead: .3 }, { k: 'whoosh', t: B(22), lead: .3, amp: .15 },
    { k: 'stamp', t: B(23) }, { k: 'stamp', t: B(25) + .1 }, { k: 'click', t: B(25) + .9 / 1.5 * BAR() },
    // Relate
    { k: 'whoosh', t: B(29), lead: .3 }, { k: 'whoosh', t: B(31), lead: .3 }, { k: 'whoosh', t: B(33), lead: .3 }, { k: 'whoosh', t: B(35), lead: .3 },
    { k: 'stamp', t: B(36) - .2 },
    // break and proof
    { k: 'whoosh', t: B(37) + .6, lead: .6, amp: .3 }, { k: 'stamp', t: B(37) + .25 },
    { k: 'whoosh', t: B(39), lead: 1.2, amp: .3 }, { k: 'whoosh', t: B(40), lead: .25 }, { k: 'whoosh', t: B(40) + BEAT() * 2, lead: .2 },
    { k: 'whoosh', t: B(43) + .4, lead: .3 }, { k: 'stamp', t: B(45) + .1 }, { k: 'whoosh', t: B(47) + .4, lead: .3 }, { k: 'whoosh', t: B(49) + .4, lead: .3 },
    // recap and the last hit
    { k: 'whoosh', t: B(51), lead: .3 }, { k: 'whoosh', t: B(61), lead: 2.5, amp: .3 }, { k: 'stamp', t: B(61) },
  ];
  DUR = Math.min(SHOTS[SHOTS.length - 1].b, window.CUT_END || 1e9);
  window.DUR = DUR; window.MIX.end = Math.min(window.MIX.end, DUR);
}

// ---------- render ----------
async function render(t) {
  const sh = shotAt(t);
  if (sh.extra) await Promise.all(sh.extra(t).map(([k, x]) => getFrame(frameUrl(k, x))));
  if (sh.draw) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H);
    const z = (1 + .012 * punch(t)) * (1 + .07 * E.cInOut(clamp((t - sh.a) / (sh.b - sh.a)))); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
    sh.draw(ctx, t); ctx.restore();
    if (sh.fx) sh.fx(ctx, t);
    return;
  }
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
  await Promise.all(['fish', 'fly', 'live', 'dc', 'proof'].map(loadTake));
  const term1 = await (await fetch('/docs/video/src/cards/term.json')).json();
  window.TERMLINES = [['$ ' + term1.cmd1, '#ff8ac4'], ...term1.out1.filter((l, i) => [0, 3].includes(i) || (i >= 5 && i <= 16) || i === 18).map((l) => [l, /Swanson|recall@10/.test(l) ? '#c7b3ff' : '#e9e4f5'])];
  window.MCP = await (await fetch('/docs/video/motion/mcp-capture.json')).json();
  // the same named query in the three runtimes (texts from the captures and the page)
  window.THREE = [
    [['closed-discovery-v2d.cypher', '#ff8ac4'], ['the analyst, in the tab,'], ['on this run\'s sample:'], ['19 rows (log above)']],
    [['$ npx ... swanson', '#ff8ac4'], ['    raynaud-fish-oil', '#ff8ac4'], ['closed-discovery.cypher:'], ['equal to TypeScript,'], ['30 rows', '#c7b3ff'], ['2. Blood Viscosity'], ['10. Platelet Aggregation']],
    [['read_cypher', '#ff8ac4'], ['closed-discovery.cypher', '#ff8ac4'], [`${MCP.read_cypher.rows_returned} rows in ${MCP.read_cypher.elapsed_ms.toFixed(1)} ms`, '#c7b3ff'], ['2. Blood Viscosity'], ['10. Platelet Aggregation']],
  ];
  const r = MCP.read_cypher;
  window.MCPLINES = [['> unlinked: get_schema', '#ff8ac4'], [`:Work ${MCP.get_schema.Work.count.toLocaleString('en-US')}  (MENTIONS -> :Term)    :Term ${MCP.get_schema.Term.count.toLocaleString('en-US')}  (CO_OCCURS -> :Term)`],
    ['> unlinked: read_cypher  queries/closed-discovery.cypher  ' + JSON.stringify(r.parameters), '#ff8ac4'],
    [`${r.rows_returned} rows in ${r.elapsed_ms.toFixed(1)} ms; top 10:`],
    ...r.top10.map((x, i) => [`${String(i + 1).padStart(3)}. ${x.name.padEnd(24)} n_ab ${String(x.n_ab).padStart(3)}  n_bc ${String(x.n_bc).padStart(2)}`, /Blood Viscosity|Platelet Aggregation/.test(x.name) ? '#c7b3ff' : '#e9e4f5'])];
  build();
})();
