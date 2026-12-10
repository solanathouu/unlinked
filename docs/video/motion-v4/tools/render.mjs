// Renders the v4 film page (docs/video/motion-v4, built by Vite into dist/) in headless Chromium, with the
// repository root served at / (traces, UI screenshots). Adapted from docs/video/one-take/tools/render.mjs.
// usage: PLAYWRIGHT_CORE_FROM=<package.json> node docs/video/motion-v4/tools/render.mjs stills inside word panels   -> out/<name>.png
// Needs playwright-core and its headless Chromium (already on this Mac for the motion skill) and ffmpeg.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
// playwright-core is not a dependency of the project: PLAYWRIGHT_CORE_FROM names a package.json next to an install of it
const require = createRequire(process.env.PLAYWRIGHT_CORE_FROM || import.meta.url);
const { chromium } = require("playwright-core");

const HERE = path.dirname(new URL(import.meta.url).pathname);
const DIR = path.resolve(HERE, "..");
const ROOT = path.resolve(DIR, "../../..");
const OUT = path.join(DIR, "out");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".css": "text/css", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav" };

execFileSync(path.join(ROOT, "node_modules/.bin/vite"), ["build", DIR, "--base", "./", "--outDir", "dist", "--emptyOutDir", "--logLevel", "warn"], { stdio: "inherit", cwd: ROOT });

const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
    r.end(d);
  });
}).listen(0);
const base = path.join(os.homedir(), "Library/Caches/ms-playwright");
const shell = fs.readdirSync(base).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse()
  .map((d) => path.join(base, d, "chrome-headless-shell-mac-arm64/chrome-headless-shell")).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: shell, args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("console", (m) => console.log("[page]", m.text()));
page.on("pageerror", (e) => console.error("[pageerror]", e));
await page.goto(`http://localhost:${srv.address().port}/docs/video/motion-v4/dist/index.html`);
await page.waitForFunction(() => typeof window.still === "function", null, { timeout: 120000 });
fs.mkdirSync(OUT, { recursive: true });
if (process.argv[2] === "stills") {
  for (const name of process.argv.slice(3)) {
    const t0 = Date.now();
    await page.evaluate((n) => window.still(n), name);
    await page.locator("#out").screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(name, ((Date.now() - t0) / 1000).toFixed(1) + " s");
  }
}
await browser.close();
srv.close();
