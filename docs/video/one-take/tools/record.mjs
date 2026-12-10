// Screen takes of a LOCAL build of the deployed commit for the "one take" cut (docs/video/one-take/).
// Drives a HEADED Google Chrome over CDP (Node's built-in WebSocket), started with its own profile:
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=<scratch>/prof \
//     --remote-debugging-port=9337 --no-first-run --disable-background-timer-throttling \
//     --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --window-size=1600,1000 about:blank
// usage: node record.mjs <take> <frames_dir>      take = fish | dc
//   fish: home page, the question typed into the real box and sent with Enter (an exact match of a recorded
//         question replays that run), the replay in real time, lead 3 (camera flies to its path), Show the Cypher,
//         the proof section.
//   dc:   fresh load, the data-centre example clicked, the replay to the answer.
// Viewport 1920x1080 CSS at deviceScaleFactor 1.5 (frames 2880x1620), so the edit can crop into a panel and stay sharp.
// No cursor is drawn in the page: meta.json logs each click (time, x, y in CSS px) and the edit draws the pointer.
import { mkdirSync, writeFileSync } from "node:fs";
const [take, dir] = process.argv.slice(2);
const SITE = process.env.SITE || "http://127.0.0.1:4180/unlinked/";
const DPR = Number(process.env.DPR || 2), W = 1920, H = 1080;
mkdirSync(dir, { recursive: true });
const targets = await (await fetch("http://127.0.0.1:9337/json")).json();
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0, frames = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
  if (m.method === "Page.screencastFrame") {
    send("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => {});
    const ts = m.params.metadata.timestamp;
    writeFileSync(`${dir}/${String(frames++).padStart(5, "0")}_${ts.toFixed(4)}.jpg`, Buffer.from(m.params.data, "base64"));
  }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const events = [];
let t0 = 0;
const mark = (name, extra = {}) => { events.push({ name, t: Date.now() / 1000, ...extra }); console.log(name, (Date.now() / 1000 - t0).toFixed(2)); };
const until = async (cond, maxMs) => { for (let w = 0; w < maxMs; w += 50) { if (await ev(cond)) return true; await sleep(50); } return false; };
const SCROLL = `window.__scroll = (el, y, d) => new Promise((res) => { const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t); const tgt = el || document.scrollingElement; const y0 = tgt.scrollTop, s = performance.now();
  const step = (n) => { const t = Math.min(1, (n - s) / d); tgt.scrollTop = y0 + (y - y0) * ease(t); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); }); 'ok'`;
const center = (sel) => `(() => { const e = ${sel}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }; })()`;
const mouse = async (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
const click = async (name, sel) => {
  const p = await ev(center(sel));
  await mouse("mouseMoved", p.x, p.y); await sleep(120);
  mark(name, { x: p.x, y: p.y, w: p.w, h: p.h });
  await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y);
  return p;
};
const example = (txt) => `[...document.querySelectorAll('#examples button')].find((x) => x.textContent.includes(${JSON.stringify(txt)}))`;

// fly: frame-by-frame camera flight along a lit path (capture mode, window.__fly), one screenshot per film frame.
// usage: node record.mjs fly <frames_dir> [bridge name] [frames]   (default Platelet Aggregation, 150 frames)
if (take === "fly") {
  const bridge = process.argv[4] || "Platelet Aggregation", N = +(process.argv[5] || 150);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await send("Page.navigate", { url: SITE + "?q=0&t=30" });
  await until(`typeof window.__fly === 'function' && window.__paths().length > 0`, 30000);
  await sleep(1500);
  const paths = await ev(`window.__paths()`);
  const p = paths.find((x) => x.bridge === bridge);
  if (!p) throw new Error("no path " + bridge + " in " + JSON.stringify(paths));
  for (let i = 0; i < N; i++) {
    await ev(`window.__fly(${JSON.stringify(p.id)}, ${i / (N - 1)})`);
    const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    writeFileSync(`${dir}/${String(i).padStart(5, "0")}_${(i / 60).toFixed(4)}.jpg`, Buffer.from(shot.data, "base64"));
  }
  writeFileSync(`${dir}/meta.json`, JSON.stringify({ take, site: SITE, dpr: DPR, t0: 0, t1: N / 60, frames: N, path: p, events: [] }, null, 1));
  console.log("frames", N, JSON.stringify(p));
  ws.close();
  process.exit(0);
}

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
await send("Page.navigate", { url: SITE });
await sleep(6000);
await ev(SCROLL);
t0 = Date.now() / 1000;
await send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
await sleep(400);
mark("start");

if (take === "fish") {
  await sleep(2500);
  const q = "As of 1985, could fish oil help people with Raynaud's syndrome?";
  await click("click_input", `document.getElementById('q')`);
  await sleep(500);
  mark("type_start");
  for (const ch of q) { await send("Input.insertText", { text: ch }); await sleep(45 + (ch === " " ? 25 : 0)); }
  mark("type_end");
  await sleep(700);
  mark("enter");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await until(`[...document.querySelectorAll('#agents .ag')][0]?.className.includes('done')`, 15000); mark("planner_done");
  await until(`[...document.querySelectorAll('#agents .ag')][2]?.className.includes('now')`, 40000); mark("analyst_on");
  await until(`document.querySelectorAll('#loglist li').length > 0`, 40000); mark("first_query");
  const on = (i) => `/now|done/.test([...document.querySelectorAll('#agents .ag')][${i}]?.className || '')`;
  await until(on(3), 40000); mark("writer_on");
  await until(on(4), 40000); mark("critic_on");
  await until(`document.querySelectorAll('.lead').length > 0`, 40000); mark("answer");
  await sleep(5000);
  // the lead to open: LEAD=<bridge name> (default the first lead)
  const li = await ev(`(() => { const ls = [...document.querySelectorAll('.lead')]; const i = ls.findIndex((l) => l.querySelector('h3')?.textContent.toLowerCase().includes(${JSON.stringify((process.env.LEAD || "").toLowerCase())})); return i < 0 ? 0 : i; })()`);
  await click("click_lead", `[...document.querySelectorAll('.lead')][${li}].querySelector('h3')`);
  await sleep(6000);
  await click("show_cypher", `[...document.querySelectorAll('.lead')][${li}].querySelector('.cybtn')`);
  await sleep(600);
  await ev(`(() => { const a = document.getElementById('answer'), pre = [...document.querySelectorAll('.lead')][${li}].querySelector('pre'); return __scroll(a, pre.getBoundingClientRect().top - a.getBoundingClientRect().top + a.scrollTop - 330, 1500); })()`);
  await sleep(5000);
  mark("to_proof");
  await ev(`__scroll(null, document.getElementById('proof').offsetTop + 10, 2400)`);
  await sleep(5000);
  mark("to_dumbbell");
  await ev(`(() => { const s = document.querySelector('svg.dumbbell'); return __scroll(null, s.getBoundingClientRect().top + scrollY - 200, 2000); })()`);
  await sleep(5000);
}

if (take === "live") {
  // a live run with the user's own key, set beforehand by hand in this Chrome profile (localStorage), never by
  // this script: the question typed into the real box, Enter, the run until the answer, then a few seconds more
  const q = process.argv[4];
  if (!(await ev(`!!localStorage.getItem('unlinked.anthropic_key')`))) throw new Error("no key in this profile: paste it in the page first");
  await sleep(2000);
  await click("click_input", `document.getElementById('q')`);
  await sleep(400);
  mark("type_start");
  for (const ch of q) { await send("Input.insertText", { text: ch }); await sleep(45 + (ch === " " ? 25 : 0)); }
  mark("type_end");
  await sleep(600);
  mark("enter");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  const on = (i) => `/now|done/.test([...document.querySelectorAll('#agents .ag')][${i}]?.className || '')`;
  const failed = `/limits live runs|run stopped|failed|error/i.test(document.getElementById('answer')?.textContent || '')`;
  for (const [i, n] of [[1, "researcher_on"], [2, "analyst_on"], [3, "writer_on"], [4, "critic_on"]]) {
    if (!(await until(`${on(i)} || ${failed}`, 120000))) break;
    if (await ev(failed)) { mark("failed"); break; }
    mark(n);
  }
  if (await until(`document.querySelectorAll('.lead').length > 0 || /declin|error/i.test(document.getElementById('answer')?.textContent || '')`, 120000)) mark("answer");
  await sleep(6000);
  const info = await ev(`({ tag: document.getElementById('tag')?.textContent, leads: document.querySelectorAll('.lead').length, cost: document.querySelector('#answer .cost')?.textContent, head: document.querySelector('#answer h2')?.textContent })`);
  events.push({ name: "page", t: Date.now() / 1000, ...info });
  console.log(JSON.stringify(info));
}

if (take === "proof") {
  // the proof section, read slowly: headline and ranks, the benchmark dumbbell, run it yourself
  await sleep(1500);
  const y = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e.getBoundingClientRect().top + scrollY; })()`;
  mark("to_proof"); await ev(`__scroll(null, document.getElementById('proof').offsetTop + 60, 1800)`); await sleep(4500);
  mark("to_ranks"); await ev(`__scroll(null, ${y("#proof ol.pf-ranks")} - 300, 1500)`); await sleep(4500);
  mark("to_dumbbell"); await ev(`__scroll(null, ${y("#proof svg.dumbbell")} - 160, 1600)`); await sleep(5000);
  mark("to_claims"); await ev(`__scroll(null, ${y("#proof ol.claimlist")} - 120, 1600)`); await sleep(5000);
  mark("to_run"); await ev(`__scroll(null, ${y("#proof pre.pf-cmd")} - 260, 1600)`); await sleep(5000);
}

if (take === "dc") {
  await sleep(2000);
  await click("click_dc", example("data centers"));
  await until(`document.querySelectorAll('#loglist li').length > 0`, 40000); mark("first_query");
  await until(`document.querySelectorAll('.lead').length > 0`, 40000); mark("answer");
  await sleep(6000);
}

mark("stop");
await send("Page.stopScreencast");
await sleep(300);
writeFileSync(`${dir}/meta.json`, JSON.stringify({ take, site: SITE, dpr: DPR, t0, t1: Date.now() / 1000, frames, events }, null, 1));
console.log("frames", frames);
ws.close();
