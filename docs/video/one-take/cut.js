// Unlinked, "one take" cut, v3 (2026-12-10): the live site's interface "Le mot", a voice-over, the music lower.
// Every frame is the real site, full frame: screen takes of a local build of main (tools/record3.mjs) and two
// full-page stills of static pages (the Show more sheet, the proof page), re-framed by a virtual camera (crop, zoom,
// motion blur) and re-timed (speed ramps, a rewind). render(t) draws one 1920x1080 frame.
// The voice lines (voice/vo.json, ElevenLabs, voice chosen blind by the author) are placed on film time below; the music
// (music/track.mp3, the track chosen on 2026-12-09) is laid out in sound.js from window.MUSIC.
'use strict';
const W = 1920, H = 1080, FPS = 60;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');

// ---------- grid ----------
let BPM = 132, DOWN = 0;
const BEAT = () => 60 / BPM, BAR = () => 4 * 60 / BPM;
const tbar = (n) => DOWN + (n - 1) * BAR(); // start of bar n in the track
let DUR = 0;

// ---------- palette and type (the site's tokens, web/src/word/word.css) ----------
const C = { paper: '#f7f8fa', sheet: '#ffffff', ink: '#22252e', ink2: '#5b6070', ink3: '#8c909b', signal: '#2440e6' };
const F = { sans: (s, w = 500) => `${w} ${s}px "Switzer"` };

// ---------- maths ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  lin: (t) => t,
  cOut: (t) => 1 - Math.pow(1 - t, 3),
  cInOut: (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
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
const still = (x, y, w) => () => [x, y, w];

// ---------- footage ----------
const TAKE = {};
const cache = new Map();
async function loadTake(name) { const r = await fetch(`/rec/${name}/index.json`); if (r.ok) TAKE[name] = await r.json(); }
const ev = (take, name, i = 0) => { const e = TAKE[take].events.filter((x) => x.name === name)[i]; if (!e) throw new Error(`no event ${name} in ${take}`); return e.t; };
// the first "now" event of an agent (the work screen names the agent at work)
const evAgent = (take, agent) => { const e = TAKE[take].events.find((x) => x.name === 'now' && x.text && x.text.startsWith(agent)); return e ? e.t : null; };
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
// { a, b, take, src(t) -> take time, cam(t) -> [cx, cy, w], fx(c, t): overlay }
let SHOTS = [];
const shotAt = (t) => { let s = SHOTS[0]; for (const x of SHOTS) if (t >= x.a) s = x; return s; };
function camAt(sh, t) {
  const [x, y, w] = sh.cam(clamp(t, sh.a, sh.b - 1e-4));
  const hh = w * 9 / 16, ph = TAKE[sh.take].pageH || 1080;
  return [clamp(x - w / 2, 0, 1920 - w), clamp(y - hh / 2, 0, ph - hh), w, hh];
}
// how many sub-frames to blend for a 180-degree shutter: camera travel in film pixels and source frames skipped
function subframes(sh, t) {
  const dt = 1 / FPS, c0 = camAt(sh, t - dt), c1 = camAt(sh, t);
  const s = W / c1[2];
  const move = Math.hypot((c1[0] + c1[2] / 2 - c0[0] - c0[2] / 2) * s, (c1[1] + c1[3] / 2 - c0[1] - c0[3] / 2) * s) + Math.abs(c1[2] - c0[2]) * s / 2;
  const skip = Math.abs(sh.src(t) - sh.src(t - dt)) * 30;
  return Math.round(clamp(Math.max(move / 6, skip * .9), 1, 12));
}

// ---------- overlays ----------
function chip(c, s, x, y, a = 1, o = {}) {
  if (a <= 0) return;
  c.save(); c.globalAlpha = a; c.font = F.sans(o.size || 26, 500); c.textBaseline = 'middle';
  const w = c.measureText(s).width + 44, h = (o.size || 26) + 26;
  if (o.right) x = W - x - w;
  c.fillStyle = o.bg || C.ink; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill();
  c.fillStyle = o.fg || C.paper; c.fillText(s, x + 22, y + h / 2 + 1); c.restore();
}
function pointer(c, x, y, a, since) {
  c.save(); c.globalAlpha = a;
  if (since >= 0 && since < .55) { const p = since / .55; c.strokeStyle = C.signal; c.lineWidth = 4 * (1 - p) + 1; c.beginPath(); c.arc(x, y, 12 + 44 * E.cOut(p), 0, 7); c.stroke(); }
  const press = since >= 0 && since < .15 ? .85 : 1;
  c.translate(x, y); c.scale(press * 1.4, press * 1.4);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 26); c.lineTo(7, 20); c.lineTo(12, 31); c.lineTo(17, 29); c.lineTo(12, 18); c.lineTo(21, 18); c.closePath();
  c.fillStyle = C.ink; c.fill(); c.strokeStyle = C.sheet; c.lineWidth = 1.6; c.stroke();
  c.restore();
}
// the take's clicks, drawn where they happened (the page has no cursor)
function clicks(c, sh, t, cr) {
  const tt = sh.src(t);
  for (const e of TAKE[sh.take].events) {
    if (e.x === undefined || sh.noPointer) continue;
    const dt = tt - e.t; if (dt < -1.0 || dt > .9) continue;
    const x = (e.x - cr[0]) / cr[2] * W, y = (e.y - cr[1]) / cr[3] * H;
    if (x < 0 || x > W || y < 0 || y > H) continue;
    const k = 1 - E.cOut(clamp((dt + 1.0) / .9));
    pointer(c, x + k * 180, y + k * 100, clamp((dt + 1.0) / .2) * (1 - clamp((dt - .6) / .3)), dt >= 0 ? dt : -1);
  }
}

// ---------- voice-over and captions ----------
// VO: [{ id, t, file, dur, speech, pauses, show }]; captions: the exact script text, cut at its punctuation into
// chunks of at most CAP chars, each chunk timed on the pauses measured in that line's take
let VO = [], CAPS = [];
const CAP = 62;
function chunks(text) {
  // cut after punctuation followed by a space (never inside 0.946)
  const parts = text.split(/(?<=[.,:;?!])\s+/).map((s) => s.trim()).filter(Boolean);
  const out = []; let cur = '';
  for (const p of parts) {
    const glue = cur && (cur.length < 24 || /:$/.test(cur));
    if (cur && !glue && (cur + ' ' + p).length > CAP) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p;
  }
  if (cur) out.push(cur);
  // a chunk still too long is cut at the word nearest its middle
  const res = out.flatMap((s) => { if (s.length <= CAP) return [s]; const m = s.lastIndexOf(' ', s.length / 2 + 6); return [s.slice(0, m), s.slice(m + 1)]; });
  // a chunk never ends on a word that announces the next one ("Here:"): it moves to the next chunk
  for (let i = 0; i < res.length - 1; i++) { const m = res[i].match(/^(.*\S)\s+(\S+:)$/); if (m) { res[i] = m[1]; res[i + 1] = m[2] + ' ' + res[i + 1]; } }
  return res;
}
function captionsFor(v) {
  const cs = chunks(v.show), total = cs.reduce((a, s) => a + s.length, 0);
  const mids = v.pauses.map(([a, b]) => (a + b) / 2);
  let acc = 0, prev = 0, used = -1; const rows = [];
  cs.forEach((s, i) => {
    acc += s.length;
    let end = v.speech;
    if (i < cs.length - 1) {
      const want = acc / total * v.speech; let best = null;
      mids.forEach((m, j) => { if (j > used && (best === null || Math.abs(m - want) < Math.abs(mids[best] - want))) best = j; });
      if (best !== null && Math.abs(mids[best] - want) < 1.2) { end = mids[best]; used = best; } else end = want;
    }
    rows.push([v.t + prev, v.t + end, s]); prev = end;
  });
  return rows;
}
function drawCaption(c, t) {
  const row = CAPS.find(([a, b]) => t >= a - .02 && t < b + .12);
  if (!row) return;
  const [a, b, s] = row, al = Math.min(seg(t, a - .02, a + .1), 1 - seg(t, b, b + .12));
  c.save(); c.globalAlpha = al; c.font = F.sans(36, 500); c.textBaseline = 'middle';
  const w = c.measureText(s).width + 48, h = 62, x = (W - w) / 2, y = 1080 - 58 - h;
  c.fillStyle = 'rgba(255,255,255,0.93)'; c.beginPath(); c.roundRect(x, y, w, h, 14); c.fill();
  c.strokeStyle = 'rgba(34,37,46,0.10)'; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = C.ink; c.fillText(s, x + 24, y + h / 2 + 1);
  c.restore();
}

// ---------- the cut ----------
function build() {
  const f = 'fish', T = 'three', L = TAKE.live ? 'live' : null, SH = 'sheetshot', P = 'proofshot';
  // fish take events
  const fClick = ev(f, 'click_input'), fEnter = ev(f, 'enter'), fAns = ev(f, 'answer'), fMore = ev(f, 'show_more');
  const fRes = evAgent(f, 'Researcher'), fAna = evAgent(f, 'Analyst');
  // three take events
  const tClick = ev(T, 'click_example'), tAns = ev(T, 'answer'), tRes = evAgent(T, 'Researcher');

  // the film's anchors (seconds)
  const ENTER = 14.8;                         // Enter on the 1985 question = the drop
  const M0 = ENTER - tbar(3);                 // the track starts here (its bar 3 is the drop)
  const fb = (n) => M0 + tbar(n);             // track bar n in film time, before the repeat
  const REP = 4;                              // bars 33-36 of the track played twice (room for the live run)
  const BREAK = fb(37) + REP * BAR();         // "A good answer is not a proof": the track's break
  const RET = BREAK + 2 * BAR();              // the return
  const HIT = RET + 15 * BAR();               // the last hit, on the name (3 bars more than v4.3: room for the proof)
  const END = HIT + 2.9;
  const WORD = 28.6;                          // the word lands (fish)
  const MORE = 36.6;                          // Show more clicked
  const THREE = 47.6;                         // the three-literature example clicked
  const WORD3 = 53.0;                         // its word lands
  const LIVE = 67.3;                          // the live part starts

  // voice lines on film time
  const at = { l01: .25, l02: 9.3, l03: 15.55, l04: 28.65, l05: 37.5, l06: 47.9, l07: 53.6, l08: 67.4, l09: 0, l11: BREAK + .3, l12: 0 };
  const vo = Object.fromEntries(window.VOJSON.map((v) => [v.id, v]));
  at.l12 = at.l11 + vo.l11.dur + .1;
  VO = window.VOJSON.filter((v) => at[v.id] !== undefined).map((v) => ({ ...v, t: at[v.id] }));

  // live take (a real run with the author's own key): Enter after l08; the run sped up to land its word before the break
  let liveShots = [], LENTER = 0;
  if (L) {
    const lKeys = ev(L, 'click_keys'), lClosed = ev(L, 'keys_closed'), lType = ev(L, 'type_start'), lEnter = ev(L, 'enter'), lAns = ev(L, 'answer');
    LENTER = 77.5;
    VO.find((v) => v.id === 'l09').t = LENTER + .25;
    const lWord = BREAK - 1.7;
    const clock = (c, t) => { const sh = shotAt(t), sec = clamp(sh.src(t) - lEnter, 0, lAns - lEnter);
      chip(c, `Live run, sped up: ${sec.toFixed(1)} s of real time`, 60, 900, seg(t, LENTER + .1, LENTER + .4), { size: 24, bg: C.signal, right: true }); };
    liveShots = [
      // v4.5, on l08 ("For your own question, paste your Anthropic key here, and a free OpenAlex key for bigger samples. No key?
      // Click an example to replay a run."): the question page, the keys panel (its fields are empty: a saved key is never shown
      // again) held while both keys are named, closed, the examples, then the question typed
      { a: LIVE, b: LIVE + 1.2, take: L, src: mono([[LIVE, .5], [LIVE + 1.18, lKeys - .05], [LIVE + 1.2, lKeys + .1]]),
        cam: camPath([[LIVE, 960, 540, 1920], [LIVE + 1.2, 1500, 160, 1150, E.cInOut]]) },
      { a: LIVE + 1.2, b: 73.9, take: L, src: mono([[LIVE + 1.2, lKeys + .1], [73.9, lClosed - .1]]),
        cam: camPath([[LIVE + 1.2, 1500, 160, 1150], [LIVE + 1.9, 960, 520, 1200, E.spring], [73.9, 960, 560, 1020, E.lin]]) },
      { a: 73.9, b: 76.3, take: L, src: mono([[73.9, lClosed + .2], [76.3, lClosed + 1.1]]),
        cam: camPath([[73.9, 960, 560, 1020], [74.5, 650, 740, 1200, E.cInOut], [76.3, 640, 740, 1160, E.lin]]) },
      { a: 76.3, b: LENTER, take: L, src: mono([[76.3, lType - .1], [LENTER - .05, lEnter - .05], [LENTER, lEnter]]),
        cam: camPath([[76.3, 640, 740, 1160], [76.75, 930, 420, 1860, E.cInOut], [LENTER, 930, 420, 1840, E.lin]]) },
      { a: LENTER, b: lWord, take: L, src: mono([[LENTER, lEnter], [LENTER + .8, lEnter + 2.0], [lWord - .4, lAns - .2], [lWord, lAns + .9]]),
        cam: camPath([[LENTER, 930, 420, 1840], [LENTER + .6, 960, 540, 1920, E.cInOut], [lWord, 960, 560, 1860, E.lin]]), fx: clock },
      { a: lWord, b: BREAK, take: L, src: mono([[lWord, lAns + .9], [BREAK, lAns + 2.6]]),
        cam: camPath([[lWord, 960, 540, 1920], [BREAK, 960, 500, 1800, E.lin]]), fx: clock },
    ];
  } else {
    // before the live take exists: a hold on the home page, so the cut can be checked end to end
    LENTER = at.l08 + vo.l08.speech + .25;
    VO.find((v) => v.id === 'l09').t = LENTER + .25;
    liveShots = [{ a: LIVE, b: BREAK, take: f, src: () => fClick - .5, cam: still(960, 540, 1920),
      fx: (c, t) => chip(c, 'LIVE TAKE NOT RECORDED YET', 60, 44, 1, { bg: '#c0392b', right: true }) }];
  }

  // proof page still: coordinates in its CSS px (page height in the take)
  const pr = { title: [560, 300, 1700], ranks: [880, 600, 1250], rank2: [800, 560, 900], dumb: [900, 1360, 1150], main: [1050, 1300, 760], hard: [820, 1370, 900], run: [960, 1800, 1700] };

  SHOTS = [
    // 1. Cold open on the answer: the word and the lit path, a slow push (voice only, no music yet)
    { a: 0, b: 3.2, take: f, src: mono([[0, fMore - 3.0], [3.2, fMore - 1.2]]), noPointer: true,
      cam: camPath([[0, 960, 540, 1920], [3.2, 900, 480, 1700, E.cInOut]]) },
    // 2. Rewind: back through the run to the empty question page, fast and braking
    { a: 3.2, b: 4.4, take: f, src: mono([[3.2, fMore - 1.2], [3.35, fMore - 3], [4.2, fClick - .3], [4.4, fClick - .35]]), noPointer: true,
      cam: camPath([[3.2, 900, 480, 1700], [4.4, 960, 540, 1920, E.cOut]]) },
    // 3. The question page held (the hero line), then the question typed into the real box, Enter on the drop
    { a: 4.4, b: ENTER, take: f, src: mono([[4.4, fClick - .35], [11.0, fClick - .3], [ENTER - .02, fEnter - .02], [ENTER, fEnter]]),
      cam: camPath([[4.4, 960, 540, 1920], [10.6, 930, 420, 1860, E.cInOut], [ENTER, 930, 420, 1840, E.lin]]) }, // v4.5: the whole question in frame
    // 4. The five agents at work, a little slower than recorded so the word lands after the line that names them
    { a: ENTER, b: WORD, take: f, src: mono([[ENTER, fEnter], [WORD - .3, fAns - .05], [WORD, fAns + .1]]),
      cam: camPath([[ENTER, 930, 420, 1840], [ENTER + .5, 570, 230, 1100, E.spring], [ENTER + 2.4, 645, 260, 1250, E.cInOut],
        [ENTER + (fRes + 1.5 - fEnter) * .87, 960, 560, 1920, E.cInOut], [ENTER + (fAna - fEnter) * .87, 1010, 600, 1700, E.lin], [WORD, 1000, 560, 1650, E.lin]]) },
    // 5. The word, then the line under it, then the lit path in the graph
    { a: WORD, b: MORE + 1.0, take: f, src: mono([[WORD, fAns + .1], [MORE - .1, fMore - .1], [MORE, fMore], [MORE + 1.0, fMore + 1.0]]),
      cam: camPath([[WORD, 960, 540, 1920], [WORD + 1.4, 700, 320, 1420, E.cInOut], [WORD + 4.5, 520, 430, 1100, E.cInOut],
        [WORD + 6.2, 1420, 600, 1100, E.cInOut], [MORE - .3, 700, 440, 1500, E.cInOut], [MORE + 1.0, 960, 540, 1920, E.cInOut]]) },
    // 6. Show more, read on the full-page still of the same page (no screencast while scrolling: it tears)
    { a: MORE + 1.0, b: THREE, take: SH, src: () => 0,
      cam: camPath([[MORE + 1.0, 960, 540, 1920], [MORE + 2.6, 1460, 1250, 1100, E.cInOut], [MORE + 4.6, 1300, 1560, 900, E.cInOut],
        [MORE + 5.8, 960, 2560, 1900, E.cInOut], [MORE + 7.6, 960, 2700, 1900, E.lin], [MORE + 8.8, 520, 3230, 1000, E.cInOut], [THREE, 520, 3250, 960, E.lin]]) },
    // 7. The three-literature example, clicked on the question page, its run sped up
    { a: THREE, b: WORD3, take: T, src: mono([[THREE, tClick - 1.2], [THREE + 1.0, tClick + .1], [THREE + 1.6, tRes + .8], [WORD3 - .3, tAns - .1], [WORD3, tAns + .1]]),
      cam: camPath([[THREE, 1100, 620, 1400], [THREE + 1.2, 960, 540, 1920, E.cInOut], [WORD3, 960, 560, 1920, E.lin]]) },
    // 8. Its word, the line, then the critic's two verdicts, read close
    { a: WORD3, b: LIVE, take: T, src: mono([[WORD3, tAns + .1], [LIVE, tAns + 12.5]]), noPointer: true,
      cam: camPath([[WORD3, 960, 540, 1920], [WORD3 + 1.6, 720, 330, 1380, E.cInOut], [WORD3 + 4.0, 1420, 690, 1050, E.cInOut],
        [at.l07 + 5.6, 420, 760, 1000, E.cInOut], [at.l07 + 6.7, 330, 800, 780, E.cInOut], [at.l07 + 8.5, 330, 690, 780, E.cInOut],
        [at.l07 + 10.4, 500, 700, 1250, E.cInOut], [LIVE, 960, 540, 1920, E.cInOut]]) },
    // 9. Live, with the author's own key
    ...liveShots,
    // 10. The proof page
    { a: BREAK, b: at.l12, take: P, src: () => 0,
      cam: camPath([[BREAK, ...pr.title], [BREAK + 2.2, ...pr.title.slice(0, 2), 1500, E.lin], [at.l11 + 2.9, ...pr.ranks, E.cInOut],
        [at.l11 + 7.2, ...pr.ranks.slice(0, 2), 1150, E.lin], [at.l11 + 8.2, ...pr.rank2, E.cInOut], [at.l12, ...pr.rank2.slice(0, 2), 860, E.lin]]) },
    { a: at.l12, b: HIT, take: P, src: () => 0,
      cam: camPath([[at.l12, ...pr.rank2], [at.l12 + 1.4, ...pr.dumb, E.cInOut], [at.l12 + 4.6, ...pr.main, E.cInOut], [at.l12 + 7.9, ...pr.main.slice(0, 2), 700, E.lin],
        [at.l12 + 8.6, ...pr.hard, E.cInOut], [at.l12 + 10.6, ...pr.hard.slice(0, 2), 860, E.lin], [at.l12 + 11.6, ...pr.run, E.cInOut], [HIT, ...pr.run.slice(0, 2), 1650, E.lin]]) },
    // 11. The last hit: the address, on the site's own paper
    { a: HIT, b: END, take: P, src: () => 0, noPointer: true,
      cam: camPath([[HIT, ...pr.run.slice(0, 2), 1650], [END, ...pr.run.slice(0, 2), 1600, E.lin]]),
      fx: (c, t) => {
        const a = seg(t, HIT, HIT + .25, E.cOut);
        c.save(); c.globalAlpha = a; c.fillStyle = C.paper; c.fillRect(0, 0, W, H); c.restore();
        c.save(); c.globalAlpha = a; c.textBaseline = 'alphabetic';
        c.font = F.sans(150, 600); c.fillStyle = C.ink; c.letterSpacing = '-4px'; c.fillText('Unlinked', 120, 470); c.letterSpacing = '0px';
        c.font = F.sans(54, 500); c.fillStyle = C.signal; c.fillText('solanathouu.github.io/unlinked', 126, 580);
        c.globalAlpha = seg(t, HIT + .3, HIT + .6); c.font = F.sans(36, 500); c.fillStyle = C.ink2; c.fillText('No install. No key for the examples.', 126, 660);
        c.globalAlpha = seg(t, HIT + .5, HIT + .8); c.font = F.sans(26, 400); c.fillStyle = C.ink3;
        c.fillText('Graph: Relate by Neo4j, in the browser tab. Works: OpenAlex.', 126, 900); c.fillText('Music: Eleven Music (ElevenLabs). Voice: ElevenLabs.', 126, 940);
        c.restore();
      } },
  ];

  CAPS = VO.flatMap(captionsFor);
  window.SRT = CAPS;
  // music, in film time: the teaser (track 0 to the tape stop), the drop on Enter, bars 33-36 twice, the break,
  // the return, the hit (sound.js)
  window.MUSIC = { M0, ENTER, stopAt: ENTER - .64, repFrom: fb(37), repTrack: [tbar(33), tbar(37)], after: tbar(37), BREAK, RET, HIT, hitFrom: tbar(41) - .005, end: END };
  window.VOICE = VO.map((v) => ({ t: v.t, file: v.file, speech: v.speech }));
  window.SFX = [
    { k: 'rewind', t: 3.22, t1: 4.3 },
    { k: 'typing', t: 11.0 + .05, n: 64, cps: 64 / (ENTER - 11.0 - .7) },
    { k: 'key', t: ENTER },
    { k: 'whoosh', t: ENTER + .5, lead: .25, amp: .12 },
    { k: 'stamp', t: WORD, amp: .6 },
    { k: 'click', t: MORE }, { k: 'whoosh', t: MORE + 2.6, lead: .5, amp: .1 },
    { k: 'click', t: THREE + 1.0 }, { k: 'stamp', t: WORD3, amp: .6 },
    { k: 'key', t: LENTER }, { k: 'click', t: LIVE + 1.2 }, { k: 'stamp', t: BREAK - 1.7, amp: .5 },
    { k: 'whoosh', t: HIT, lead: 1.6, amp: .14 },
  ];
  DUR = Math.min(END, window.CUT_END || 1e9);
  window.DUR = DUR; window.MUSIC.end = Math.min(window.MUSIC.end, DUR);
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
  if (!location.search.includes("nocap")) drawCaption(ctx, t);
}
window.render = render;

window.ready = (async () => {
  await Promise.all([F.sans(100, 600), F.sans(36, 500), F.sans(26, 400)].map((f) => document.fonts.load(f)));
  try { const g = await (await fetch('music/grid.json')).json(); BPM = g.bpm; DOWN = g.downbeat; } catch { /* plan grid */ }
  await Promise.all(['fish', 'three', 'live', 'sheetshot', 'proofshot'].map(loadTake));
  window.VOJSON = (await (await fetch('voice/vo.json')).json()).map((v) => ({ ...v, file: v.file }));
  build();
})();
