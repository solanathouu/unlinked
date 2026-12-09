// Render the title card, the end card and one PNG per caption (cards/captions.json) through the same
// headed Chrome as record.mjs (CDP on port 9337), with cards/ served at http://127.0.0.1:8792/.
// usage: node render.mjs <png_dir>   ->  title.png, end.png (1920x1080), cap00.png ... (1920x120)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const caps = JSON.parse(readFileSync(new URL("./cards/captions.json", import.meta.url)));
const targets = await (await fetch("http://127.0.0.1:9337/json")).json();
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const shot = async (file) => writeFileSync(`${out}/${file}`, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const open = async (page, h) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: h, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:8792/${page}` }); await sleep(1500); await ev("document.fonts.ready.then(() => 1)");
};
await send("Page.enable");
await open("title.html", 1080); await shot("title.png");
await open("end.html", 1080); await shot("end.png");
await open("caption.html", 120);
for (const [i, c] of caps.entries()) {
  const over = await ev(`(setCap(${JSON.stringify(c[3])}, ${JSON.stringify(c[4])}), document.fonts.ready.then(() => document.getElementById('t').scrollHeight > 112))`);
  if (over) console.log("caption too long:", i, c[4]);
  await sleep(100); await shot(`cap${String(i).padStart(2, "0")}.png`);
}
console.log("rendered", caps.length, "captions");
ws.close();
