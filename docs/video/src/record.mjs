// Screen recording for docs/video/unlinked.mp4 (December 2026 cut: the question-answering home page).
// Drives a HEADED Chrome over CDP (Node's built-in WebSocket), started with its own profile:
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=<scratch>/prof \
//     --remote-debugging-port=9337 --no-first-run --disable-background-timer-throttling \
//     --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --window-size=1600,1000 about:blank
// (without the three throttling flags the replay stalls when the window is not in front).
// usage: SITE=<url> node record.mjs <take> <frames_dir>      take = fish | dc | term
// SITE defaults to the deployed site; the 2026-12-09 cut was recorded from the local dev server
// (http://localhost:5191/unlinked/, the commit about to be deployed; the screencast shows no URL bar).
//   fish: home page, "As of 1985, could fish oil help people with Raynaud's syndrome?", the replay in real time,
//         lead 3, Platelet Aggregation (camera flies to its path), Show the Cypher, the proof section, back to the top.
//   dc:   fresh load, "How can waste heat from data centers be reused?", the replay to the answer.
//   term: cards/term.html served at http://127.0.0.1:8792/term.html (python3 -m http.server 8792 in cards/), window.play().
// Viewport 1920x960 (Emulation.setDeviceMetricsOverride); the bottom 120 px of the video is the caption band.
// Frames: Page.startScreencast, JPEG q90, every frame, written as <n>_<timestamp>.jpg; meta.json holds
// t0, t1 and the time of each scripted event (same clock as the frame timestamps). seg.py makes the 30 fps clip.
// The violet ring (where the script clicks) and the violet boxes on the proof section are drawn by this
// script; they are recording artefacts, not part of the app.
import { mkdirSync, writeFileSync } from "node:fs";
const [take, dir] = process.argv.slice(2);
const SITE = process.env.SITE || "https://solanathouu.github.io/unlinked/";
mkdirSync(dir, { recursive: true });
const targets = await (await fetch("http://127.0.0.1:9337/json")).json();
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0, frames = 0, lastTs = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
  if (m.method === "Page.screencastFrame") {
    send("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => {});
    lastTs = m.params.metadata.timestamp;
    writeFileSync(`${dir}/${String(frames++).padStart(5, "0")}_${lastTs.toFixed(4)}.jpg`, Buffer.from(m.params.data, "base64"));
  }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const events = [];
const mark = (name) => { events.push([name, Date.now() / 1000]); console.log(name, (Date.now() / 1000 - t0).toFixed(2)); };
const until = async (cond, maxMs) => { for (let w = 0; w < maxMs; w += 250) { if (await ev(cond)) return true; await sleep(250); } return false; };

// In-page helpers: ring, smooth scroll of the page or an element, highlight boxes.
const HELPERS = `(() => {
  const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  window.__ring = (x, y) => { let r = document.getElementById('__ring'); if (!r) { r = document.createElement('div'); r.id = '__ring';
    r.style.cssText = 'position:fixed;z-index:99999;width:38px;height:38px;margin:-19px 0 0 -19px;border:3px solid #5b2a9e;border-radius:50%;pointer-events:none;transition:left .7s ease,top .7s ease,transform .15s;left:' + x + 'px;top:' + (y + 60) + 'px;box-shadow:0 0 0 3px rgba(255,255,255,.75)';
    document.body.appendChild(r); r.getBoundingClientRect(); } r.style.left = x + 'px'; r.style.top = y + 'px'; r.style.opacity = 1; };
  window.__pulse = () => { const r = document.getElementById('__ring'); if (!r) return; r.style.transform = 'scale(.7)'; setTimeout(() => r.style.transform = 'scale(1)', 160); };
  window.__hideRing = () => { const r = document.getElementById('__ring'); if (r) r.style.opacity = 0; };
  window.__scroll = (el, y, d) => new Promise((res) => { const tgt = el || document.scrollingElement; const y0 = tgt.scrollTop, s = performance.now();
    const step = (n) => { const t = Math.min(1, (n - s) / d); tgt.scrollTop = y0 + (y - y0) * ease(t); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
  window.__box = (x, y, w, h) => { let b = document.getElementById('__box'); if (!b) { b = document.createElement('div'); b.id = '__box';
    b.style.cssText = 'position:absolute;z-index:99998;pointer-events:none;border:3px solid #5b2a9e;background:rgba(255,72,176,.07);box-shadow:5px 5px 0 rgba(255,72,176,.55);transition:all .6s ease;opacity:0'; document.body.appendChild(b); }
    Object.assign(b.style, { left: x + 'px', top: (y + scrollY) + 'px', width: w + 'px', height: h + 'px', opacity: 1 }); };
  window.__unbox = () => { const b = document.getElementById('__box'); if (b) b.style.opacity = 0; };
  return 'ok';
})()`;
const center = (sel) => `(() => { const e = ${sel}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`;
const click = async (sel, dwell = 800) => {
  const p = await ev(center(sel));
  await ev(`__ring(${p.x}, ${p.y})`); await sleep(dwell);
  await ev(`__pulse()`);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
};
const example = (txt) => `[...document.querySelectorAll('#examples button')].find((x) => x.textContent.includes(${JSON.stringify(txt)}))`;

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 960, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: take === "term" ? "http://127.0.0.1:8792/term.html" : SITE });
await sleep(5000);
await ev(HELPERS);
const t0 = Date.now() / 1000;
await send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1920, maxHeight: 960, everyNthFrame: 1 });
await sleep(400);
mark("start");

if (take === "fish") {
  await sleep(1800);
  const p = await ev(center(example("fish oil")));
  await ev(`__ring(${p.x}, ${p.y})`);
  await sleep(3400);
  await click(example("fish oil"), 200);
  mark("click_fish");
  const tc = Date.now();
  await until(`!!document.querySelector('#agents .ag.done') || [...document.querySelectorAll('#agents .ag')][0].className.includes('done')`, 10000); mark("planner_done");
  await ev(`__hideRing()`);
  await until(`document.querySelectorAll('#loglist li').length > 0`, 40000); mark("first_query");
  await until(`[...document.querySelectorAll('#agents .ag')][3].className.includes('now')`, 40000); mark("writer_on");
  await until(`document.querySelectorAll('.lead').length > 0`, 40000); mark("answer");
  // hold on the full answer while the captions explain the writer and the critic
  await sleep(Math.max(0, tc + 30500 - Date.now()));
  await click(`[...document.querySelectorAll('.lead')][2].querySelector('h3')`);
  mark("click_lead3");
  await sleep(6500);
  await click(`[...document.querySelectorAll('.lead')][2].querySelector('.cybtn')`);
  mark("show_cypher");
  await sleep(700);
  await ev(`__hideRing()`);
  await ev(`(() => { const a = document.getElementById('answer'), pre = [...document.querySelectorAll('.lead')][2].querySelector('pre'); return __scroll(a, pre.getBoundingClientRect().top - a.getBoundingClientRect().top + a.scrollTop - 330, 1500); })()`);
  await sleep(6500);
  mark("to_proof");
  await ev(`__scroll(null, document.getElementById('proof').offsetTop + 10, 2400)`);
  await sleep(1200);
  mark("box_swanson");
  await ev(`(() => { const r = document.querySelector('.pf-ranks').getBoundingClientRect(); __box(r.left - 14, r.top - 10, r.width + 28, r.height + 16); })()`);
  await sleep(6500);
  const row = (i) => `(() => { const s = document.querySelector('svg.dumbbell'), r = s.getBoundingClientRect(), k = r.width / s.viewBox.baseVal.width; const y = r.top + (30 + ${i} * 52 - 10) * k; __box(r.left - 12, y, r.width + 24, 62 * k); })()`;
  mark("box_main");
  await ev(row(0));
  await sleep(6500);
  mark("box_hard");
  await ev(row(1));
  await sleep(7000);
  await ev(`__unbox()`);
  mark("to_top");
  await ev(`__scroll(null, 0, 1800)`);
  await sleep(1500);
}

if (take === "dc") {
  await sleep(1200);
  await click(example("data centers"), 1200);
  mark("click_dc");
  await sleep(800); await ev(`__hideRing()`);
  await until(`document.querySelectorAll('#loglist li').length > 0`, 40000); mark("first_query");
  await until(`document.querySelectorAll('.lead').length > 0`, 40000); mark("answer");
  await sleep(7000);
}

if (take === "term") {
  await sleep(800);
  mark("play");
  await ev(`window.play()`);
  mark("done");
  await sleep(600);
}

mark("stop");
await send("Page.stopScreencast");
await sleep(300);
writeFileSync(`${dir}/meta.json`, JSON.stringify({ take, t0, t1: Date.now() / 1000, frames, events }, null, 1));
console.log("frames", frames);
ws.close();
