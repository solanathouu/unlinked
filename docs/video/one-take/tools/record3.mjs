// Screen takes of a LOCAL build of main for the v3 cut (interface "Le mot", 2026-12-10), over CDP (Node's WebSocket).
// Chrome is started by this script, headed, with its own profile (PROFILE), so keys pasted by hand in that profile
// for the live take stay there and never pass through this script.
// usage: node record3.mjs <take> <frames_dir> [live question]
//   fish:  home, the 1985 question typed into the real box, Enter (an exact match replays the recorded run), the
//          answer, Show more, a slow read of the sheet (agents, Cypher log, ranking, This run)
//   three: home, the three-literature example clicked, the answer, the sentences with their verdicts
//   proof: the proof page, read slowly
//   live:  the Your keys panel shown (keys already set), a free question typed, Enter, the live run to the answer,
//          Show more (model and cost)
//   open:  only opens Chrome on the site (for pasting the keys by hand), then exits leaving it open
// Viewport 1920x1080 CSS at deviceScaleFactor DPR (default 1.5), so the edit can crop and stay sharp.
// meta.json logs each event and click (time, x, y in CSS px); the page draws no cursor, the edit draws the pointer.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [take, dir, liveQ] = process.argv.slice(2);
const SITE = process.env.SITE || "http://127.0.0.1:4181/unlinked/";
const PROFILE = process.env.PROFILE || "/tmp/unlinked-capture-profile";
const DPR = Number(process.env.DPR || 1.5), W = 1920, H = 1080, PORT = 9341;
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ver;
try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch {}
if (!ver) {
  spawn(CH, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, "--no-first-run", "--no-default-browser-check",
    "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
    "--window-size=1600,1000", take === "open" ? SITE : "about:blank"], { stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 60 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(250); } }
}
if (take === "open") { console.log("chrome open on", SITE); process.exit(0); }

mkdirSync(dir, { recursive: true });
let page;
for (let i = 0; i < 40 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page"); if (!page) { if (i === 8) await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }); await sleep(250); } }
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
    writeFileSync(`${dir}/${String(frames++).padStart(5, "0")}_${m.params.metadata.timestamp.toFixed(4)}.jpg`, Buffer.from(m.params.data, "base64"));
  }
});
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const events = [];
let t0 = 0;
const mark = (name, extra = {}) => { events.push({ name, t: Date.now() / 1000, ...extra }); console.log(name, (Date.now() / 1000 - t0).toFixed(2), Object.keys(extra).length ? JSON.stringify(extra) : ""); };
const until = async (cond, maxMs) => { for (let w = 0; w < maxMs; w += 50) { if (await ev(cond)) return true; await sleep(50); } return false; };
const SCROLL = `window.__scroll = (y, d) => new Promise((res) => { const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t); const tgt = document.scrollingElement; const y0 = tgt.scrollTop, s = performance.now();
  const step = (n) => { const t = Math.min(1, (n - s) / d); tgt.scrollTop = y0 + (y - y0) * ease(t); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); }); 'ok'`;
const top = (sel) => `(() => { const e = ${sel}; return e ? e.getBoundingClientRect().top + scrollY : null; })()`;
const scrollTo = async (name, sel, offset, ms) => { const y = await ev(top(sel)); if (y === null) { mark(name + "_missing"); return; } mark(name, { y: Math.max(0, y - offset) }); await ev(`__scroll(${Math.max(0, y - offset)}, ${ms})`); };
const center = (sel) => `(() => { const e = ${sel}; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }; })()`;
const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
const click = async (name, sel) => {
  const p = await ev(center(sel));
  await mouse("mouseMoved", p.x, p.y); await sleep(120);
  mark(name, p);
  await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y);
  return p;
};
const type = async (q) => {
  await click("click_input", `document.getElementById('q')`);
  await sleep(500);
  mark("type_start");
  for (const ch of q) { await send("Input.insertText", { text: ch }); await sleep(45 + (ch === " " ? 25 : 0)); }
  mark("type_end");
  await sleep(700);
  mark("enter");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
};
// the agent named on the work screen, logged each time it changes
const watchAgents = async (maxMs) => {
  let last = "";
  for (let w = 0; w < maxMs; w += 100) {
    const s = await ev(`({ now: document.getElementById('now')?.innerText.replace(/\\s+/g, ' ').trim() || '', done: !!window.__proto?.answered(), fail: /limits live runs|run stopped|refused|failed|error|declin/i.test(document.getElementById('main')?.innerText || '') && !window.__proto?.answered() })`);
    if (s.now && s.now !== last) { last = s.now; mark("now", { text: s.now }); }
    if (s.done) { mark("answer"); return true; }
    if (s.fail && w > 3000) { mark("failed", { text: (await ev(`document.getElementById('main').innerText.slice(0, 300)`)) }); return false; }
    await sleep(100);
  }
  mark("timeout"); return false;
};

// full-page stills of static pages (no screencast: scrolling a screencast tears frames): proofshot, sheetshot
if (take === "proofshot" || take === "sheetshot") {
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await send("Page.navigate", { url: take === "proofshot" ? SITE + "proof/" : SITE + "?ask=" + encodeURIComponent("As of 1985, could fish oil help people with Raynaud's syndrome?") });
  await until(`document.readyState === 'complete'`, 20000);
  if (take === "sheetshot") { await until(`!!window.__proto?.answered()`, 90000); await sleep(6000); await ev(`window.__proto.more(true), 'ok'`); }
  await sleep(3500);
  const h = await ev(`Math.ceil(document.scrollingElement.scrollHeight)`);
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 92, captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: h, scale: 1 } });
  writeFileSync(`${dir}/00000_0.0000.jpg`, Buffer.from(shot.data, "base64"));
  writeFileSync(`${dir}/meta.json`, JSON.stringify({ take, site: SITE, dpr: DPR, t0: 0, t1: 0, frames: 1, pageH: h, events: [] }, null, 1));
  console.log("page height", h);
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  ws.close(); process.exit(0);
}

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
await send("Page.navigate", { url: take === "proof" ? SITE + "proof/" : SITE });
await until(`document.readyState === 'complete'`, 20000);
await sleep(take === "proof" ? 2500 : 5000);
await ev(SCROLL);
t0 = Date.now() / 1000;
await send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
await sleep(400);
mark("start");

const readSheet = async () => {
  await click("show_more", `document.getElementById('morebtn')`);
  await sleep(1800);
  await scrollTo("to_sheet", `document.getElementById('sheet')`, 120, 1800); await sleep(4500);
  await scrollTo("to_log", `[...document.querySelectorAll('#sheet h3, #sheet h2, #sheet h4')].find((h) => /Cypher run/i.test(h.textContent))`, 120, 1800); await sleep(3500);
  await scrollTo("to_run", `[...document.querySelectorAll('#sheet h3, #sheet h2, #sheet h4')].find((h) => /This run/i.test(h.textContent))`, 200, 2200); await sleep(4500);
};

if (take === "fish") {
  await sleep(2500);
  await type("As of 1985, could fish oil help people with Raynaud's syndrome?");
  await watchAgents(90000);
  await sleep(7000);
  await readSheet();
}

if (take === "three") {
  await sleep(2500);
  await click("click_example", `[...document.querySelectorAll('#examples button')].find((b) => b.dataset.q.includes('migraine') && b.dataset.q.includes('fish oil'))`);
  await watchAgents(120000);
  await sleep(6000);
  await scrollTo("to_sentences", `document.getElementById('proof')`, 300, 1600); await sleep(6000);
}

if (take === "live") {
  if (!(await ev(`!!localStorage.getItem('unlinked.anthropic_key')`))) throw new Error("no key in this profile: paste it in the page first");
  await sleep(1500);
  await click("click_keys", `document.getElementById('keybtn')`);
  await sleep(2600);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  mark("keys_closed");
  await ev(`document.getElementById('keydlg')?.open && document.getElementById('keydlg').close(), 'ok'`);
  await sleep(1200);
  await type(liveQ);
  await watchAgents(180000);
  await sleep(7000);
  const info = await ev(`({ word: document.getElementById('word')?.textContent, line: document.getElementById('line')?.textContent, src: document.getElementById('aq')?.parentElement?.innerText.slice(0, 200) })`);
  mark("page", info);
  await readSheet();
  const run = await ev(`[...document.querySelectorAll('#sheet .s-run dt')].map((d) => d.textContent + ': ' + d.nextElementSibling.textContent)`);
  mark("this_run", { rows: run });
}

if (take === "proof") {
  await sleep(3000);
  await scrollTo("to_ranks", `document.querySelector('.pf-ranks')`, 260, 1800); await sleep(4500);
  await scrollTo("to_dumbbell", `document.querySelector('.pf-dumbbell')`, 220, 1800); await sleep(5000);
  await scrollTo("to_run", `document.querySelector('.pf-cmd')`, 300, 1800); await sleep(4500);
}

mark("stop");
await send("Page.stopScreencast");
await sleep(300);
writeFileSync(`${dir}/meta.json`, JSON.stringify({ take, site: SITE, dpr: DPR, t0, t1: Date.now() / 1000, frames, events }, null, 1));
console.log("frames", frames);
ws.close();
