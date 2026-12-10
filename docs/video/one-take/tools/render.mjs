// Renders the "one take" cut: a canvas page (one-take/index.html + cut.js) drawn frame by frame by render(t),
// captured by headless Chromium, assembled by ffmpeg. Adapted from a local motion-design
// engine, with the repository root served at / and the screen takes at /rec/.
// usage: REC=<takes_dir> node docs/video/one-take/tools/render.mjs stills 1.0 22.5 ...   -> out/t<time>.png
//        REC=<takes_dir> node docs/video/one-take/tools/render.mjs audio                  -> out/audio.wav
//        REC=<takes_dir> node docs/video/one-take/tools/render.mjs video [fps] [from] [to] -> out/video.mp4 (no audio)
// <takes_dir> holds one folder per take (fish, dc) written by record.mjs: <n>_<timestamp>.jpg frames + meta.json.
// Needs playwright-core and its headless Chromium (already on this Mac for the motion skill) and ffmpeg.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
// playwright-core is not a dependency of the project: PLAYWRIGHT_CORE_FROM names a package.json next to an install of it
const require = createRequire(process.env.PLAYWRIGHT_CORE_FROM || import.meta.url);
const { chromium } = require("playwright-core");

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, "../../../..");
const REC = path.resolve(process.env.REC || ".");
const OUT = path.join(HERE, "..", "out");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".css": "text/css", ".woff2": "font/woff2" };

function takeIndex(take) {
  const d = path.join(REC, take);
  const meta = JSON.parse(fs.readFileSync(path.join(d, "meta.json"), "utf8"));
  // screencast frames can arrive out of order: sort by their timestamp, not by their file number
  const fr = fs.readdirSync(d).filter((f) => f.endsWith(".jpg")).map((f) => ({ f, ts: +f.slice(6, -4) - meta.t0 })).sort((a, b) => a.ts - b.ts);
  return { take, dpr: meta.dpr, pageH: meta.pageH || 1080, events: meta.events.map((e) => ({ ...e, t: e.t - meta.t0 })), files: fr.map((x) => x.f), ts: fr.map((x) => x.ts) };
}
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  let f;
  if (u.startsWith("/rec/")) {
    const [, , take, file] = u.split("/");
    if (file === "index.json" && !fs.existsSync(path.join(REC, take, "meta.json"))) { r.writeHead(404); r.end(); return; }
    if (file === "index.json") { r.writeHead(200, { "Content-Type": "application/json" }); r.end(JSON.stringify(takeIndex(take))); return; }
    f = path.join(REC, take, file);
  } else f = path.join(ROOT, u);
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
    r.end(d);
  });
}).listen(0);

function findChrome() {
  const base = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse();
  for (const d of dirs) { const p = path.join(base, d, "chrome-headless-shell-mac-arm64/chrome-headless-shell"); if (fs.existsSync(p)) return p; }
  throw new Error("headless Chromium not found");
}

const port = srv.address().port;
const browser = await chromium.launch({ executablePath: findChrome() });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("console", (m) => console.log("[page]", m.text()));
page.on("pageerror", (e) => console.error("[pageerror]", e));
await page.goto(`http://localhost:${port}/docs/video/one-take/index.html${process.env.NOCAP ? "?nocap" : ""}`);
await page.evaluate(() => window.ready);
const DUR = await page.evaluate(() => window.DUR);
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2];

if (mode === "stills") {
  for (const t of process.argv.slice(3)) {
    await page.evaluate((t) => render(+t), t);
    await page.screenshot({ path: path.join(OUT, `t${t}.png`) });
  }
}
if (mode === "audio") {
  const b64 = await page.evaluate(() => buildAudio());
  fs.writeFileSync(path.join(OUT, "audio.wav"), Buffer.from(b64, "base64"));
}
if (mode === "srt") {
  const rows = await page.evaluate(() => window.SRT);
  const ts = (s) => { const ms = Math.round(s * 1000); const p = (n, l = 2) => String(n).padStart(l, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  fs.writeFileSync(path.join(OUT, "captions.srt"), rows.map(([a, b, s], i) => `${i + 1}\n${ts(a)} --> ${ts(b)}\n${s}\n`).join("\n"));
}
if (mode === "video") {
  const fps = +(process.argv[3] || 60), from = +(process.argv[4] || 0), to = +(process.argv[5] || DUR);
  const n0 = Math.round(from * fps), n1 = Math.round(to * fps);
  const name = process.argv[4] ? `video-${from}-${to}.mp4` : "video.mp4";
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
    "-t", String(to - from + 1), "-fs", "4000M", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-movflags", "+faststart", path.join(OUT, name)],
    { stdio: ["pipe", "inherit", "inherit"] });
  const t0 = Date.now();
  for (let f = n0; f < n1; f++) {
    await page.evaluate((t) => render(t), f / fps);
    const png = await page.screenshot({ type: "png" });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
    if (f % (fps * 5) === 0) console.log("frame", f, "/", n1, ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  console.log("->", path.join(OUT, name));
}
await browser.close();
srv.close();
