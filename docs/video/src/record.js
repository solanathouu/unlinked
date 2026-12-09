// Screen recording used for docs/video/unlinked.mp4.
// Each block below is the body passed to the Playwright MCP tool `browser_run_code_unsafe`
// (signature `async (page) => { ... }`), run against the deployed site in a real Chromium.
// Viewport 1920x960; the bottom 120 px of the 1920x1080 video is the caption band.
// Frames come from a CDP screencast (Page.startScreencast, JPEG q90, every frame) and are POSTed
// with their timestamps to recv.py (python3 recv.py <frames_dir>, port 8791), because the
// Playwright sandbox has no file system access. seg.py turns each folder into a 30 fps clip.
// The violet ring is drawn by this script to show where it clicks; it is not part of the app.

// Shared helpers (pasted at the top of every block).
const HELPERS = `
const POST = (seg, n, b) => page.request.post('http://127.0.0.1:8791/' + seg + '/' + n, { data: b });
async function startRec(seg) {
  const cdp = await page.context().newCDPSession(page); let i = 0; const pend = [];
  cdp.on('Page.screencastFrame', f => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    pend.push(POST(seg, String(i++).padStart(5, '0') + '_' + f.metadata.timestamp.toFixed(4) + '.jpg', Buffer.from(f.data, 'base64')));
  });
  const t0 = Date.now() / 1000;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 960, everyNthFrame: 1 });
  return async (extra = {}) => {
    const t1 = Date.now() / 1000;
    await cdp.send('Page.stopScreencast'); await Promise.all(pend); await cdp.detach();
    await POST(seg, 'meta.json', Buffer.from(JSON.stringify({ t0, t1, frames: i, ...extra })));
  };
}
const ring = (x, y) => page.evaluate(([x, y]) => { let r = document.getElementById('__ring'); if (!r) { r = document.createElement('div'); r.id = '__ring';
  r.style.cssText = 'position:fixed;z-index:99999;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #5b2a9e;border-radius:50%;pointer-events:none;transition:left .6s,top .6s;left:1300px;top:600px;box-shadow:0 0 0 3px rgba(255,255,255,.7)';
  document.body.appendChild(r); } r.style.left = x + 'px'; r.style.top = y + 'px'; }, [x, y]);
const clickAt = async (expr) => { const b = await page.evaluate(expr); await ring(b.x, b.y); await page.waitForTimeout(750); await page.mouse.click(b.x, b.y); };
const scrollPlan = (plan) => page.evaluate(async (plan) => { const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
  for (const [y, d, h] of plan) { const y0 = scrollY; if (d > 0) await new Promise(res => { const s = performance.now();
    const step = n => { const t = Math.min(1, (n - s) / d); window.scrollTo(0, y0 + (y - y0) * ease(t)); t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    if (h > 0) await new Promise(r => setTimeout(r, h)); } }, plan);
`;

// 1. landing: scroll the riso scene from 1962 to the 1989 card. Key points are in units of a 900 px viewport.
const LANDING = `
await page.goto('https://solanathouu.github.io/unlinked/'); await page.waitForTimeout(2500);
const stop = await startRec('landing'); const k = (await page.evaluate(() => innerHeight)) / 900;
await scrollPlan([[0,0,1500],[700*k,3000,0],[1400*k,3000,1500],[2100*k,2500,1200],[2800*k,2500,1200],[3500*k,2000,3500]]);
await stop();
`;

// 2. app: fresh load (OPFS cache cleared, so the status line says "downloaded"), Blood Pressure then Blood Viscosity,
// evidence panel scrolled to the 1984 BMJ paper (DOI 10.1136/bmj.288.6417.592), Show the Cypher on "38", Run in page, Play to 1989.
const APP = `
await page.goto('https://solanathouu.github.io/unlinked/');
await page.evaluate(async () => { const r = await navigator.storage.getDirectory(); for await (const [n] of r.entries()) await r.removeEntry(n, { recursive: true }); });
await page.goto('about:blank'); const stop = await startRec('app');
await page.goto('https://solanathouu.github.io/unlinked/app/?case=raynaud-fish-oil&year=1985');
await page.waitForFunction(() => /loaded in/.test(document.querySelector('.status')?.innerText || '')); await page.waitForTimeout(3500);
const row = name => \`(()=>{const li=[...document.querySelectorAll('li')].find(e=>/^\\\\s*\\\\d+\\\\s*\\\\n?\\\\s*\${name}/.test(e.innerText)); const r=li.getBoundingClientRect(); return {x:r.left+r.width*0.35,y:r.top+r.height*0.3};})()\`;
await clickAt(row('Blood Pressure')); await page.waitForTimeout(1600);
await clickAt(row('Blood Viscosity')); await page.waitForTimeout(1800);
// smooth-scroll #evidence (2.2 s) to the paper "Beneficial effect of fish oil on blood viscosity...", tint it, ring on its first mark; hold 4.2 s
// click the "38" count of row 2 (Show the Cypher), wait 2.2 s, click button.run, hold 4 s, close (#sh-close), click Play,
// wait for "PAPERS WITH BOTH 2", hold 3 s
await stop();
`;

// 3. live: Pair button, "Swanson's pair, re-fetched live as of 1985" (#lv-ex1), "Fetch and rank" (#lv-go),
// wait for "live: N OpenAlex calls" in the status line, hold 6 s. No key: the app's own keyless sample.
// 4. proof: landing #benchmark, hold 5 s, scroll 2.6 s so "Where we lose" sits mid screen, hold 5.4 s.
// 5. term: http://127.0.0.1:8792/term.html (python3 -m http.server 8792 in src/cards), window.play().
//    term.json holds the captured stdout and stderr of the two npx commands (home directory shown as ~).
