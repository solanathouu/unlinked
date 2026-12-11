// Unlinked, film v4: motion design rendered from the product's own graph. The works, their places, the paths and
// their counts come from a recorded run (data/traces/fish-oil-raynaud-1985) laid out by the site's own code
// (web/src/graph3d/model.ts and layout.ts), so every dot is a real OpenAlex work at the spot the site draws it.
// The camera, the depth of field and the type are the film's. UI panels are screenshots of the live site.
// Step 1: style frames only (window.still(name)); step 2 adds render(t) on the voice-over timeline.
import * as THREE from "three";
import { GraphModel, type PathGeo } from "../../../../web/src/graph3d/model.ts";
import { dotSize, hash, inkOf, type V3 } from "../../../../web/src/graph3d/layout.ts";

const W = 1920, H = 1080, SS = 2; // supersampled GL buffer, downscaled into the 2D output canvas
const BG = new THREE.Color(0xf7f8fa);
const SIGNAL = "oklch(0.5 0.27 266)"; // --signal of web/src/word/word.css
const SIGNAL_GL = new THREE.Color(0x2340ff);
const INK = "oklch(0.2 0.012 262)", INK2 = "oklch(0.42 0.012 262)", INK3 = "oklch(0.6 0.01 262)";
const FONT = (px: number, w = 500) => `${w} ${px}px Switzer`;

const out = document.getElementById("out") as HTMLCanvasElement;
const o2 = out.getContext("2d")!;
const glc = document.getElementById("gl") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W * SS, H * SS, false);
renderer.setClearColor(BG, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, W / H, 0.05, 500);
const v3 = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);

// ---------- the real run ----------
type Ev = { type: string; [k: string]: any };
const model = new GraphModel();
const trace: { question: string; events: Ev[] } = await fetch("/data/traces/fish-oil-raynaud-1985/trace.json").then((r) => r.json());
const evidence = new Set<string>();
const titles = new Map<string, { year: number; title: string }>();
for (const e of trace.events) {
  if (e.type === "plan") model.plan(e.literatures.map((l: any) => ({ label: l.label, why: l.why })));
  if (e.type === "fetch:page") { model.addWorks(e.lit, e.works); for (const w of e.works) titles.set(w.id, { year: w.year, title: w.title }); }
  if (e.type === "path:highlight") { model.addPath(e.path); e.path.works.forEach((w: string) => evidence.add(w)); }
}
const paths = [...model.paths.values()];
const L1 = paths.find((p) => p.path.bridge.name === "Blood Viscosity")!;
const fishMid = v3(model.layout.clusterMid(0)), rayMid = v3(model.layout.clusterMid(1));

// ---------- dots with a depth of field (one draw call) ----------
const DOT_V = `
uniform float uScale, uFocus, uAperture, uFar, uBig;
attribute float aSize; attribute vec3 aCol;
varying vec3 vCol; varying float vSharp, vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(0.05, -mv.z);
  float px = aSize * uScale * uBig / d;
  float coc = uAperture * uScale * abs(d - uFocus) / (d * uFocus);
  gl_PointSize = max(1.5, px + min(coc, 140.0));
  vSharp = clamp(px / gl_PointSize, 0.0, 1.0);
  // a blurred dot keeps its ink but spreads it: alpha falls with the area it covers
  vA = clamp((px * px) / (gl_PointSize * gl_PointSize) * 1.3, 0.025, 1.0) * (1.0 - smoothstep(uFar * 0.6, uFar, d) * 0.85);
  vCol = aCol;
  gl_Position = projectionMatrix * mv;
}`;
const DOT_F = `
varying vec3 vCol; varying float vSharp, vA;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float soft = mix(0.55, 0.08, vSharp);
  float a = (1.0 - smoothstep(1.0 - soft, 1.0, r)) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol, a);
}`;
const uDot = { uScale: { value: 1 }, uFocus: { value: 10 }, uAperture: { value: 0.0 }, uFar: { value: 80 }, uBig: { value: 1 } }; // uBig (v4.6): dot size, raised in the motion shots
{
  const pos: number[] = [], size: number[] = [], col: number[] = [];
  for (const w of model.works.values()) {
    pos.push(...w.pos);
    const ev = evidence.has(w.id);
    size.push(dotSize(w.id) * (ev ? 0.085 : 0.05));
    const c = w.lits.length > 1 ? inkOf(0) : inkOf(w.lits[0]);
    col.push(...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
  g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uDot, vertexShader: DOT_V, fragmentShader: DOT_F, transparent: true, depthWrite: false })));
}

// ---------- the paths: the lit one in the signal blue, the others faint ----------
const curveOf = (g: PathGeo) => new THREE.CatmullRomCurve3([v3(g.start), v3(g.bridge), v3(g.end)]);
const pathObjs = new Map<string, THREE.Mesh>();
for (const g of paths) {
  const lit = g === L1;
  const m = new THREE.Mesh(new THREE.TubeGeometry(curveOf(g), 200, lit ? 0.028 : 0.014, 8, false),
    new THREE.MeshBasicMaterial({ color: SIGNAL_GL, transparent: true, opacity: lit ? 1 : 0.22, depthWrite: false }));
  scene.add(m); pathObjs.set(g.path.pathId, m);
  const node = new THREE.Mesh(new THREE.SphereGeometry(lit ? 0.16 : 0.08, 24, 16), new THREE.MeshBasicMaterial({ color: SIGNAL_GL, transparent: true, opacity: lit ? 1 : 0.35 }));
  node.position.copy(v3(g.bridge)); scene.add(node); if (!lit) node.userData.faintOf = g.path.pathId;
}
// the gap: the straight dashed line between the two literatures (on the site: "no work names both")
{
  const gl = new THREE.Line(new THREE.BufferGeometry().setFromPoints([rayMid, fishMid]), new THREE.LineDashedMaterial({ color: 0x8c909b, dashSize: 0.22, gapSize: 0.22, transparent: true, opacity: 0.55 }));
  gl.computeLineDistances(); scene.add(gl);
}

// ---------- type and UI as planes in space ----------
await document.fonts.load(FONT(100, 500)); await document.fonts.load(FONT(100, 600));
type Block = { text: string; px: number; w?: number; color: string; ls?: number; gap?: number };
/** A plane of type: lines drawn on a canvas, world height `h` for the whole block. */
function typePlane(lines: Block[], h: number, align: "left" | "center" = "left") {
  const pad = 40, cv = document.createElement("canvas"), c = cv.getContext("2d")!;
  const meas = lines.map((l) => { c.font = FONT(l.px, l.w); c.letterSpacing = `${(l.ls ?? 0) * l.px}px`; return c.measureText(l.text).width; });
  cv.width = Math.ceil(Math.max(...meas) + pad * 2);
  cv.height = Math.ceil(lines.reduce((s, l) => s + l.px * (l.gap ?? 1.15), 0) + pad * 2);
  let y = pad;
  for (const l of lines) {
    c.font = FONT(l.px, l.w); c.letterSpacing = `${(l.ls ?? 0) * l.px}px`; c.fillStyle = l.color; c.textBaseline = "top";
    c.textAlign = align; c.fillText(l.text, align === "center" ? cv.width / 2 : pad, y);
    y += l.px * (l.gap ?? 1.15);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(h * cv.width / cv.height, h);
  if (align === "left") geo.translate((h * cv.width / cv.height) / 2 - h * pad / cv.height, 0, 0);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
}
const img = (src: string) => new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
/** A screenshot of the live site as a card: rounded, with a soft shadow under it. */
async function card(src: string, w: number, crop?: [number, number, number, number]) {
  const im = await img(src);
  const [sx, sy, sw, sh] = crop ?? [0, 0, im.width, im.height];
  const r = 36, cv = document.createElement("canvas"); cv.width = sw; cv.height = sh;
  const c = cv.getContext("2d")!;
  c.beginPath(); c.roundRect(0, 0, sw, sh, r); c.clip(); c.drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
  c.strokeStyle = "rgba(34,37,46,0.10)"; c.lineWidth = 3; c.beginPath(); c.roundRect(1.5, 1.5, sw - 3, sh - 3, r); c.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const h = w * sh / sw;
  const grp = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  // shadow: a blurred dark rounded rect a little below and behind
  const sc = document.createElement("canvas"); sc.width = 512; sc.height = Math.round(512 * h / w); const s2 = sc.getContext("2d")!;
  s2.filter = "blur(18px)"; s2.fillStyle = "rgba(20,24,40,0.22)"; s2.beginPath(); s2.roundRect(40, 50, 432, sc.height - 80, 20); s2.fill();
  const st = new THREE.CanvasTexture(sc);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.12, h * 1.12), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false }));
  shadow.position.set(0, -h * 0.03, -0.05);
  grp.add(shadow, face);
  return grp;
}

// ---------- overlay: captions (the exact script text), drawn on the output canvas ----------
function caption(text: string) {
  o2.save(); o2.font = FONT(34, 500); o2.letterSpacing = "-0.3px"; o2.textAlign = "center"; o2.textBaseline = "alphabetic";
  o2.lineJoin = "round"; o2.lineWidth = 10; o2.strokeStyle = "rgba(247,248,250,0.92)"; o2.strokeText(text, W / 2, H - 64);
  o2.fillStyle = INK; o2.fillText(text, W / 2, H - 60); o2.restore();
}

// ---------- shots ----------
const objs: THREE.Object3D[] = [];
const clear = () => { for (const x of objs.splice(0)) scene.remove(x); };
function shoot(pos: THREE.Vector3, look: THREE.Vector3, focus: number, aperture: number, fov = 34) {
  camera.fov = fov; camera.position.copy(pos); camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  uDot.uScale.value = (H * SS) / (2 * Math.tan((fov * Math.PI) / 360));
  uDot.uFocus.value = focus; uDot.uAperture.value = aperture;
  for (const x of objs) { if (x.userData.face) x.quaternion.copy(camera.quaternion); else x.lookAt(x.userData.lookAt ?? camera.position); }
  renderer.render(scene, camera);
  o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H);
  o2.imageSmoothingQuality = "high"; o2.drawImage(glc, 0, 0, W, H);
}
const place = (m: THREE.Object3D, p: THREE.Vector3, face = true) => { m.position.copy(p); m.userData.face = face; scene.add(m); objs.push(m); return m; };

const faint = (k: number) => {
  for (const [id, m] of pathObjs) if (id !== L1.path.pathId) (m.material as any).opacity = k;
  scene.traverse((o: any) => { if (o.userData.faintOf) o.visible = k > 0; });
};
const B = v3(L1.bridge), up = new THREE.Vector3(0, 1, 0);
const across = fishMid.clone().sub(rayMid).setY(0).normalize(); // Raynaud to fish oil
const side = new THREE.Vector3(-across.z, 0, across.x); // the camera's side of the ring

/** A world point on the output canvas (CSS px), or null behind the camera. */
const toScreen = (p: THREE.Vector3) => { const q = p.clone().project(camera); return q.z > 1 ? null : [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H] as [number, number]; };
/** Type set along a screen polyline, glyph by glyph, `lift` px above it. */
function textAlong(pts: [number, number][], text: string, font: string, color: string, start: number, lift: number, gap?: [number, number, number], alpha = 1) {
  const seg: number[] = [0]; for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const at = (d: number) => { let i = 1; while (i < pts.length - 1 && seg[i] < d) i++; const t = (d - seg[i - 1]) / Math.max(1e-6, seg[i] - seg[i - 1]); const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a: Math.atan2(y1 - y0, x1 - x0) }; };
  o2.save(); o2.font = font; o2.fillStyle = color; o2.textBaseline = "alphabetic"; o2.letterSpacing = "0px";
  let d = start;
  for (const ch of text) {
    const w = o2.measureText(ch).width; if (d + w > seg[seg.length - 1]) break;
    if (d >= 0) { const m = at(d + w / 2);
      const edge = Math.min(m.x - 60, W - 60 - m.x, m.y - 40, H - 150 - m.y), g = gap ? Math.hypot(m.x - gap[0], m.y - gap[1]) - gap[2] : 99;
      const a = alpha * Math.max(0, Math.min(1, edge / 60, g / 20));
      if (a > 0.01) { o2.globalAlpha = a; o2.save(); o2.translate(m.x, m.y); o2.rotate(m.a); o2.fillText(ch, -w / 2, -lift); o2.restore(); } }
    d += w;
  }
  o2.restore();
}
const pathScreen = (g: PathGeo, n = 600) => { const p = curveOf(g).getPoints(n).map((q) => toScreen(q)).filter((x): x is [number, number] => !!x); return p.length && p[0][0] > p[p.length - 1][0] ? p.reverse() : p; };
/** Does a screen box cross the polyline? */
const crosses = (pts: [number, number][], x0: number, y0: number, x1: number, y1: number) => pts.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
const evTitles = (g: PathGeo) => [...new Set(g.path.works)].map((id) => titles.get(id)).filter((x): x is { year: number; title: string } => !!x).sort((x, y) => x.year - y.year);
const nameTag = (x: number, y: number, txt: string, sub: string | null, o: { size?: number; color?: string; align?: CanvasTextAlign } = {}) => {
  o2.save(); o2.textBaseline = "alphabetic"; o2.textAlign = o.align ?? "left";
  o2.font = FONT(o.size ?? 30, 500); o2.letterSpacing = "-0.2px"; o2.lineJoin = "round"; o2.lineWidth = 8; o2.strokeStyle = "rgba(247,248,250,0.9)";
  o2.strokeText(txt, x, y); o2.fillStyle = o.color ?? INK; o2.fillText(txt, x, y);
  if (sub) { o2.font = FONT((o.size ?? 30) * 0.66, 500); o2.strokeText(sub, x, y + (o.size ?? 30) * 0.95); o2.fillStyle = INK3; o2.fillText(sub, x, y + (o.size ?? 30) * 0.95); }
  o2.restore();
};

const STILLS: Record<string, () => Promise<void>> = {
  // 1. Every dot is a paper: the camera close to the Raynaud side of the blue path, the works that prove it named
  async inside() {
    clear(); faint(0);
    const ray = evTitles(L1).length && [...new Set(L1.path.works)].map((id) => model.works.get(id)!).filter((w) => w && w.lits.length === 1 && w.lits[0] === 1);
    const evMid = ray && ray.length ? ray.reduce((m, w) => m.add(v3(w.pos)), new THREE.Vector3()).multiplyScalar(1 / ray.length) : rayMid;
    const toB = B.clone().sub(evMid).normalize();
    const pos = evMid.clone().addScaledVector(toB, -3.2).addScaledVector(side, 3.6).add(new THREE.Vector3(0, 1.1, 0));
    const look = evMid.clone().lerp(B, 0.42).add(new THREE.Vector3(0, -0.3, 0));
    shoot(pos, look, pos.distanceTo(evMid), 0.11, 42);
    // the bridge, far, in focus by its type only
    const b = toScreen(B); if (b) nameTag(b[0] + 44, b[1] - 14, "Blood Viscosity", "2 works with Fish oil, 9 with Raynaud's syndrome", { size: 40, color: SIGNAL });
    const pl = pathScreen(L1);
    // the Raynaud works on this path: year and title, the real ones
    const placed: [number, number][] = [];
    for (const w of (ray || []).sort((x, y) => (titles.get(x.id)!.year - titles.get(y.id)!.year))) {
      const s = toScreen(v3(w.pos)); if (!s || s[0] < 40 || s[0] > W - 200 || s[1] < 60 || s[1] > H - 170) continue;
      if (placed.some(([x, y]) => Math.abs(x - s[0]) < 560 && Math.abs(y - s[1]) < 50)) continue;
      if (crosses(pl, s[0], s[1] - 30, s[0] + 560, s[1] + 14)) continue;
      if (b && s[1] > b[1] - 70 && s[1] < b[1] + 80 && s[0] + 560 > b[0]) continue;
      placed.push(s);
      const t = titles.get(w.id)!; const ttl = t.title.length > 52 ? t.title.slice(0, 50).replace(/\s+\S*$/, "") + "..." : t.title;
      o2.save(); o2.strokeStyle = "rgba(34,37,46,0.35)"; o2.lineWidth = 1.2; o2.beginPath(); o2.moveTo(s[0] + 6, s[1] - 2); o2.lineTo(s[0] + 22, s[1] - 2); o2.stroke(); o2.restore();
      nameTag(s[0] + 28, s[1] + 6, `${t.year}  ${ttl}`, null, { size: 22, color: INK2 });
    }
    caption("Then they query it in Cypher, write, and check.");
  },
  // 2. The word, and the bridge is made of papers: the eleven works behind it written along the blue path
  async word() {
    clear(); faint(0);
    const word = typePlane([{ text: "Blood Viscosity", px: 300, w: 500, color: SIGNAL, ls: -0.05, gap: 1.02 }], 2.2, "center");
    place(word, B.clone().add(new THREE.Vector3(0, 2.1, 0)));
    const pos = B.clone().addScaledVector(side, 20.5).add(new THREE.Vector3(0, 0.9, 0)).addScaledVector(across, 0.3);
    shoot(pos, B.clone().add(new THREE.Vector3(0, -0.15, 0)), pos.distanceTo(B), 0.07, 38);
    const pts = pathScreen(L1);
    const line = evTitles(L1).map((t) => `${t.year}  ${t.title.replace(/\.$/, "")}`).join("     ");
    textAlong(pts, line, `500 20px Switzer`, SIGNAL, 60, 12);
    const r = toScreen(v3(model.layout.anchor(1)).add(new THREE.Vector3(0, -1.4, 0))), f = toScreen(v3(model.layout.anchor(0)).add(new THREE.Vector3(0, -1.0, 0)));
    if (r) nameTag(Math.max(60, r[0] - 160), r[1] + 330, "Raynaud's syndrome", "1,000 works", { size: 30 });
    if (f) nameTag(Math.min(W - 60, f[0] + 60), Math.min(H - 190, f[1]), "Fish oil", "178 works", { size: 30, align: "right" });
    const b = toScreen(B); if (b) nameTag(b[0], b[1] - 64, "11 works, from 1965 to 1985", null, { size: 30, color: INK2, align: "center" });
    caption("Blood viscosity: one of the bridges Swanson published.");
  },
  // 3. Nothing is hidden: the analyst's first query as it ran, its rows, its time, and its second row lit in the graph
  async panels() {
    clear(); faint(0);
    const q0 = trace.events.find((e) => e.type === "query:start")!, r0 = trace.events.find((e) => e.type === "query:rows" && e.id === q0.id)!;
    const pattern = (q0.cypher as string).split("\n").find((l) => l.includes("CO_OCCURS]-(b:Term)"))!.trim();
    const cv = document.createElement("canvas"), c = cv.getContext("2d")!; cv.width = 2400; cv.height = 1180;
    c.fillStyle = "#ffffff"; c.beginPath(); c.roundRect(0, 0, cv.width, cv.height, 44); c.fill();
    c.strokeStyle = "rgba(34,37,46,0.10)"; c.lineWidth = 3; c.stroke();
    c.textBaseline = "alphabetic"; c.letterSpacing = "0px";
    c.font = FONT(44, 500); c.fillStyle = INK3; c.fillText(`${q0.name}    analyst    ${r0.rows.length} rows    ${Math.round(r0.ms)} ms`, 110, 150);
    c.font = "500 60px Menlo, ui-monospace, monospace"; c.fillStyle = INK; c.fillText(pattern, 110, 300);
    c.strokeStyle = "rgba(34,37,46,0.10)"; c.beginPath(); c.moveTo(110, 380); c.lineTo(cv.width - 110, 380); c.stroke();
    const rowY: number[] = [];
    r0.rows.slice(0, 5).forEach((row: any, i: number) => {
      const y = 500 + i * 140, lit = row.name === "Blood Viscosity"; rowY.push(y);
      c.globalAlpha = 1 - Math.max(0, i - 2) * 0.33;
      c.font = FONT(50, 500); c.fillStyle = INK3; c.fillText(String(i + 1), 110, y);
      c.font = FONT(64, 500); c.letterSpacing = "-0.8px"; c.fillStyle = lit ? SIGNAL : INK; c.fillText(row.name, 220, y); c.letterSpacing = "0px";
      c.font = "500 52px Menlo, ui-monospace, monospace"; c.textAlign = "right"; c.fillStyle = lit ? SIGNAL : INK2; c.fillText(row.score.toFixed(4), cv.width - 110, y); c.textAlign = "left";
      c.globalAlpha = 1;
    });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const w = 3.5, h = w * cv.height / cv.width;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    const pos = B.clone().addScaledVector(side, 12).add(new THREE.Vector3(0, -0.6, 0));
    camera.position.copy(pos); camera.lookAt(B); camera.updateMatrixWorld();
    let camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const look = B.clone().addScaledVector(camRight, -2.6).add(new THREE.Vector3(0, -0.9, 0));
    camera.lookAt(look); camera.updateMatrixWorld();
    camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), fwd = look.clone().sub(pos).normalize();
    const at = pos.clone().addScaledVector(fwd, 5).addScaledVector(camRight, -1.36).addScaledVector(camUp, -0.15);
    place(sheet, at);
    faint(0.12);
    shoot(pos, look, pos.distanceTo(B), 0.06, 40);
    // the lit row leads to its node in the graph
    const iBV = r0.rows.slice(0, 5).findIndex((r: any) => r.name === "Blood Viscosity");
    const rowWorld = at.clone().addScaledVector(camRight, w / 2).addScaledVector(camUp, h / 2 - (rowY[iBV] - 20) / cv.height * h);
    const a = toScreen(rowWorld), b = toScreen(B);
    if (a && b) { o2.save(); o2.strokeStyle = SIGNAL; o2.lineWidth = 2; o2.setLineDash([2, 7]); o2.lineCap = "round"; o2.beginPath(); o2.moveTo(a[0] + 16, a[1]); o2.bezierCurveTo(a[0] + 140, a[1], b[0] - 140, b[1], b[0] - 14, b[1]); o2.stroke(); o2.restore();
      nameTag(b[0] + 34, b[1] - 22, "Blood Viscosity", null, { size: 34, color: SIGNAL }); }
    caption("Nothing is hidden: every query, the rows it returned, its timing.");
  },
};

// =============================================================================================================
// The film (step 2): render(t) on the v3 timeline. Built segment by segment; this one is 0:21 to 0:36.6
// (the page becomes the graph, the flight, the word, back to the page).
const E = { cInOut: (x: number) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, cOut: (x: number) => 1 - Math.pow(1 - x, 3), qOut: (x: number) => 1 - Math.pow(1 - x, 4) };
const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t: number, a: number, b: number, e: (x: number) => number = E.cInOut) => e(cl((t - a) / (b - a)));
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
type Pose = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; ap: number };
const mix = (a: Pose, b: Pose, k: number): Pose => ({ pos: lerpV(a.pos, b.pos, k), look: lerpV(a.look, b.look, k), fov: lerp(a.fov, b.fov, k), focus: lerp(a.focus, b.focus, k), ap: lerp(a.ap, b.ap, k) });
function setCam(p: Pose) {
  camera.fov = p.fov; camera.position.copy(p.pos); camera.lookAt(p.look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  uDot.uScale.value = (H * SS) / (2 * Math.tan((p.fov * Math.PI) / 360)); uDot.uFocus.value = p.focus; uDot.uAperture.value = p.ap;
}

// poses, from the style frames
const C0 = rayMid.clone().lerp(fishMid, 0.5).add(new THREE.Vector3(0, 0.6, 0));
const P_card: Pose = { pos: C0.clone().addScaledVector(side, 20), look: C0.clone(), fov: 36, focus: 20, ap: 0.04 };
const fwd0 = C0.clone().sub(P_card.pos).normalize();
const P_back: Pose = { ...P_card, pos: P_card.pos.clone().addScaledVector(fwd0, -4.5).add(new THREE.Vector3(0, 0.9, 0)), focus: 22 };
const evRay = [...new Set(L1.path.works)].map((id) => model.works.get(id)!).filter((w) => w && w.lits.length === 1 && w.lits[0] === 1);
const evMid = evRay.reduce((m, w) => m.add(v3(w.pos)), new THREE.Vector3()).multiplyScalar(1 / evRay.length);
const toBv = B.clone().sub(evMid).normalize();
const P_inside: Pose = { pos: evMid.clone().addScaledVector(toBv, -4.6).addScaledVector(side, 5.2).add(new THREE.Vector3(0, 1.4, 0)), look: evMid.clone().lerp(B, 0.5).addScaledVector(across, 1.2).add(new THREE.Vector3(0, -0.9, 0)), fov: 44, focus: 7, ap: 0.06 };
const P_word: Pose = { pos: B.clone().addScaledVector(side, 20.5).add(new THREE.Vector3(0, 0.9, 0)).addScaledVector(across, 0.3), look: B.clone().add(new THREE.Vector3(0, 0.35, 0)), fov: 38, focus: 20.5, ap: 0.07 };

// dynamic pieces
const live = { card: null as THREE.Group | null, cardTex: null as THREE.CanvasTexture | null, cardCv: null as HTMLCanvasElement | null, word: null as THREE.Mesh | null, wordN: -1 };
const takeIdx: Record<string, { files: string[]; ts: number[] }> = {};
const imgCache = new Map<string, HTMLImageElement>();
async function takeTex(take: string, src: number) {
  const ix = takeIdx[take] ??= await fetch(`/takes/${take}/index.json`).then((r) => r.json());
  let i = 0; while (i < ix.ts.length - 1 && ix.ts[i + 1] <= src) i++;
  const key = `${take}/${ix.files[i]}`;
  if (!imgCache.has(key)) { imgCache.set(key, await img(`/docs/video/motion-v4/takes/${key}`)); if (imgCache.size > 8) imgCache.delete(imgCache.keys().next().value!); }
  return imgCache.get(key)!;
}
const tube1 = pathObjs.get(L1.path.pathId)!;
const tubeCount = (tube1.geometry.index?.count ?? 0);
const queries = trace.events.filter((e) => e.type === "query:start" && e.agent === "analyst").map((q) => { const r = trace.events.find((e) => e.type === "query:rows" && e.id === q.id); return { name: q.name as string, n: r?.rows.length ?? 0, ms: Math.round(r?.ms ?? 0) }; });
const SITE_WORD = { x: 70, top: 144, w: 1237 }; // the word's ink box on the live page at 1920x1080 (ui/answer-1985.png)
let answerImg: HTMLImageElement | null = null;

// captions: the script's exact text, cut at its punctuation, timed on the characters of each line's speech
type Cap = { a: number; b: number; s: string };
const CAPS: Cap[] = [];
function addLine(t0: number, speech: number, text: string) {
  const parts = text.split(/(?<=[,.:;])\s+/).map((x) => x.trim()).filter(Boolean);
  const chunks: string[] = []; for (const p of parts) { const last = chunks[chunks.length - 1]; if (last && (last + " " + p).length <= 58) chunks[chunks.length - 1] = last + " " + p; else chunks.push(p); }
  const total = chunks.reduce((n, c) => n + c.length, 0); let acc = 0;
  for (const c of chunks) { const a = t0 + speech * acc / total; acc += c.length; CAPS.push({ a, b: t0 + speech * acc / total + 0.15, s: c }); }
}
addLine(0.25, 8.869, "In 1986, Don Swanson linked two literatures that never met: Raynaud's patients have thick blood, and fish oil thins it.");
addLine(9.3, 7.082, "No paper said it, yet a trial backed him. Unlinked finds such links, for researchers and R&D teams.");
addLine(16.45, 12.488, "Ask a question: five agents fetch papers from OpenAlex, build a graph in Relate, Neo4j's embedded graph database, in your browser tab, no server, then query it in Cypher for the missing link.");
addLine(29.0, 8.666, "Given only papers up to 1985, it finds the bridge: blood viscosity, thick blood. A lead to test, not a fact.");
addLine(37.75, 10.08, "Nothing is hidden: every query, the rows it returned, its timing. 25 Cypher queries for this answer, about a third of a cent.");
addLine(47.9, 3.507, "Ask about three fields, and it looks for what all of them share.");
addLine(53.6, 12.065, "Then the critic checks every sentence against the graph, then against its own sources. Here: supported. Here: not addressed. A sentence that fails the graph is struck.");
addLine(67.4, 9.566, "For your own question, paste your Anthropic key here, and a free OpenAlex key for bigger samples. No key? Click an example to replay a run.");
addLine(77.75, 2.607, "This one is live, and far from medicine.");
addLine(84.19, 11.444, "A good answer is not a proof. Swanson named three bridges; frozen at the end of 1985, Unlinked ranks two of them 2nd and 10th of 32.");
addLine(96.2, 15.616, "A blind test on 70,285 papers frozen in 2014. Two topic pairs, one that met by 2019, one that did not: it picks right 95 times in 100. Popularity alone: 89.");
function captionAt(t: number) { const c = CAPS.find((x) => t >= x.a && t < x.b); if (c) caption(c.s); }

function poseAt(t: number): Pose {
  let pose: Pose;
  if (t < 22.6) pose = mix(P_card, P_back, seg(t, 21.35, 22.6));
  else if (t < 27.8) pose = mix(P_back, P_inside, seg(t, 22.6, 27.8));
  else if (t < 29.8) pose = mix(P_inside, P_word, seg(t, 28.0, 29.8));
  else pose = { ...P_word, pos: B.clone().add(P_word.pos.clone().sub(B).applyAxisAngle(new THREE.Vector3(0, 1, 0), (t - 29.8) * 0.045)).lerp(B, (t - 29.8) * 0.012) };
  return { ...pose, pos: pose.pos.clone().add(new THREE.Vector3(0, Math.sin(t * 0.5) * 0.08, 0)) };
}
const WORD_H = 2.2, WORD_PX = 300, WORD_PAD = 40;
const wordCanvas = (() => { const c = document.createElement("canvas").getContext("2d")!; c.font = FONT(WORD_PX, 500); c.letterSpacing = `${-0.05 * WORD_PX}px`; const m = c.measureText("Blood Viscosity"); return { w: Math.ceil(m.width + WORD_PAD * 2), h: Math.ceil(WORD_PX * 1.02 + WORD_PAD * 2) }; })();
/** Where the 3D word's text origin sits (left, top of the canvas text line) for a camera pose. */
function wordAnchor(pose: Pose) {
  setCam(pose);
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const wWorld = WORD_H * wordCanvas.w / wordCanvas.h;
  return B.clone().add(new THREE.Vector3(0, 2.1, 0)).addScaledVector(camRight, -wWorld / 2 + WORD_H * WORD_PAD / wordCanvas.h).addScaledVector(camUp, 0);
}
function wordScreen(pose: Pose) {
  const o = wordAnchor(pose);
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const unit = WORD_H / wordCanvas.h; // world size of one canvas px
  const a = toScreen(o)!, r = toScreen(o.clone().addScaledVector(camRight, unit * 100))!;
  const sc = Math.hypot(r[0] - a[0], r[1] - a[1]) / 100;
  const topCanvas = toScreen(o.clone().addScaledVector(camUp, WORD_H / 2))!;
  return { x: a[0], y: topCanvas[1] + WORD_PAD * sc, sc };
}

async function seg2(t: number) {
  clear();
  const pose = poseAt(t);
  setCam(pose);
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);

  // ---- the page as a card in the graph, then the camera goes through it
  if (t < 23.7) {
    const frame = await v3Frame(t);
    const cw = 6, ch = cw * 9 / 16, d0 = (ch / 2) / Math.tan((36 * Math.PI) / 360);
    if (!live.card) {
      live.cardCv = document.createElement("canvas"); live.cardCv.width = 1920; live.cardCv.height = 1080;
      live.cardTex = new THREE.CanvasTexture(live.cardCv); live.cardTex.colorSpace = THREE.SRGBColorSpace; live.cardTex.anisotropy = 8;
      const sc = document.createElement("canvas"); sc.width = 512; sc.height = 288; const s2 = sc.getContext("2d")!;
      s2.filter = "blur(16px)"; s2.fillStyle = "rgba(20,24,60,0.20)"; s2.beginPath(); s2.roundRect(40, 46, 432, 206, 16); s2.fill();
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(cw * 1.12, ch * 1.12), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
      shadow.position.set(0, -ch * 0.035, -0.03);
      live.card = new THREE.Group(); live.card.add(shadow, new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), new THREE.MeshBasicMaterial({ map: live.cardTex, transparent: true, depthWrite: false })));
    }
    const c = live.cardCv!.getContext("2d")!; c.clearRect(0, 0, 1920, 1080); c.save(); c.beginPath(); c.roundRect(0, 0, 1920, 1080, 26); c.clip(); c.drawImage(frame, 0, 0, 1920, 1080); c.restore();
    c.strokeStyle = "rgba(34,37,46,0.14)"; c.lineWidth = 3; c.beginPath(); c.roundRect(1.5, 1.5, 1917, 1077, 25); c.stroke();
    live.cardTex!.needsUpdate = true;
    const op = 1 - seg(t, 23.15, 23.6, E.cInOut);
    live.card.traverse((m: any) => { if (m.material) m.material.opacity = op; });
    place(live.card, P_card.pos.clone().addScaledVector(fwd0, d0), false); live.card.userData.lookAt = P_card.pos.clone();
  }
  // ---- paths: the lit one draws itself, the two others arrive faint
  tube1.geometry.setDrawRange(0, Math.floor(tubeCount * seg(t, 23.6, 25.4, E.cOut) / 3) * 3);
  const others = [...pathObjs.entries()].filter(([id]) => id !== L1.path.pathId);
  others.forEach(([id, m], i) => { const k = seg(t, 25.0 + i * 0.45, 25.6 + i * 0.45, E.cOut) * (1 - seg(t, 28.0, 28.8)); (m.material as any).opacity = 0.2 * k; });
  scene.traverse((o: any) => { if (o.userData.faintOf) o.visible = t > 25.2 && t < 28.6; });
  const node1 = [...g85.children].find((o: any) => o.isMesh && o.geometry?.type === "SphereGeometry" && !o.userData.faintOf && o.position.distanceTo(B) < 1e-6) as any;
  if (node1) { node1.visible = t > 25.7; const k = E.qOut(cl((t - 25.7) / 0.35)); node1.scale.setScalar(0.4 + 0.6 * k); }

  // ---- the word, typed on the drop, standing on its node
  const nLetters = t < 28.6 ? 0 : Math.min(15, Math.floor((t - 28.6) / 0.045) + 1);
  if (nLetters > 0 && t < 34.6) {
    if (live.wordN !== nLetters) { live.word = typePlane([{ text: "Blood Viscosity".slice(0, nLetters), px: 300, w: 500, color: SIGNAL, ls: -0.05, gap: 1.02 }], 2.2, "left"); live.wordN = nLetters; }
    const at = wordAnchor(pose); setCam(pose);
    (live.word!.material as any).opacity = t < 33.5 ? 1 : 0;
    place(live.word!, at);
  }
  setCam(pose); // planes placed, render
  for (const x of objs) { if (x.userData.face) x.quaternion.copy(camera.quaternion); else x.lookAt(x.userData.lookAt ?? camera.position); }
  renderer.render(scene, camera);
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);

  if (t > 21.5 && t < 23.6) { const a = seg(t, 21.6, 22.0) * (1 - seg(t, 23.1, 23.5)); words(W / 2, 140, "Relate by Neo4j, compiled to WebAssembly, in this tab", 40, INK, { align: "center", alpha: a, ls: -0.01 }); }
  // ---- overlay: query names as the analyst runs them (the trace's 10 queries), then the titles of the works
  const qk = seg(t, 23.9, 26.4, (x) => x);
  if (t > 23.8 && t < 28.2) {
    const shown = Math.min(queries.length, Math.floor(qk * queries.length) + 1);
    o2.save(); o2.textBaseline = "alphabetic";
    for (let i = Math.max(0, shown - 4); i < shown; i++) {
      const q = queries[i], age = shown - 1 - i, y = 132 + (i - Math.max(0, shown - 4)) * 46;
      o2.globalAlpha = (1 - age * 0.24) * (1 - seg(t, 27.6, 28.2));
      o2.font = "500 28px Menlo, ui-monospace, monospace"; o2.fillStyle = i === 0 ? SIGNAL : INK; o2.fillText(q.name, 120, y);
      o2.font = FONT(26, 500); o2.fillStyle = INK2; o2.fillText(`${q.n} rows    ${q.ms} ms`, 520, y);
    }
    o2.restore();
  }
  const b = toScreen(B);
  if (b && t > 25.8 && t < 28.6) { o2.save(); o2.globalAlpha = seg(t, 25.8, 26.3) * (1 - seg(t, 28.0, 28.5)); nameTag(b[0] + 44, b[1] - 14, "Blood Viscosity", "2 works with Fish oil, 9 with Raynaud's syndrome", { size: 40, color: SIGNAL }); o2.restore(); }
  if (t > 26.3 && t < 28.6) {
    const pl = pathScreen(L1); const placed: [number, number][] = [];
    const ws = [...evRay].sort((x, y) => titles.get(x.id)!.year - titles.get(y.id)!.year);
    ws.forEach((w, i) => {
      const s2 = toScreen(v3(w.pos)); if (!s2 || s2[0] < 60 || s2[0] > W - 640 || s2[1] < 90 || s2[1] > H - 190) return;
      if (placed.some(([x, y]) => Math.abs(x - s2[0]) < 580 && Math.abs(y - s2[1]) < 52)) return;
      if (crosses(pl, s2[0], s2[1] - 30, s2[0] + 580, s2[1] + 14) || (b && s2[1] > b[1] - 70 && s2[1] < b[1] + 80 && s2[0] + 580 > b[0])) return;
      placed.push(s2);
      const tt = titles.get(w.id)!; const ttl = tt.title.length > 52 ? tt.title.slice(0, 50).replace(/\s+\S*$/, "") + "..." : tt.title;
      o2.save(); o2.globalAlpha = seg(t, 26.3 + i * 0.12, 26.7 + i * 0.12) * (1 - seg(t, 28.0, 28.5));
      o2.strokeStyle = "rgba(34,37,46,0.35)"; o2.lineWidth = 1.2; o2.beginPath(); o2.moveTo(s2[0] + 6, s2[1] - 2); o2.lineTo(s2[0] + 22, s2[1] - 2); o2.stroke();
      nameTag(s2[0] + 28, s2[1] + 6, `${tt.year}  ${ttl}`, null, { size: 26, color: INK2 }); o2.restore();
    });
  }
  // ---- the bridge written with its papers, flowing along the path
  if (t > 29.3 && t < 34.0) {
    const pts = pathScreen(L1), line = evTitles(L1).map((x) => `${x.year}  ${x.title.replace(/\.$/, "")}`).join("      ");
    textAlong(pts, line, `500 23px Switzer`, SIGNAL, 40 - (t - 29.3) * 70, 12, b ? [b[0], b[1], 22] : undefined, seg(t, 29.3, 29.9) * (1 - seg(t, 33.4, 33.9)));
    const k = seg(t, 30.0, 30.5) * (1 - seg(t, 33.4, 33.9));
    o2.save(); o2.globalAlpha = k;
    if (b) nameTag(b[0], b[1] - 64, "11 works, from 1965 to 1985", null, { size: 30, color: INK2, align: "center" });
    const r = toScreen(v3(model.layout.anchor(1)).add(new THREE.Vector3(0, -1.4, 0))), f = toScreen(v3(model.layout.anchor(0)).add(new THREE.Vector3(0, -1.0, 0)));
    if (r) nameTag(Math.max(120, r[0] - 160), r[1] + 330, "Raynaud's syndrome", "1,000 works", { size: 30 });
    if (f) nameTag(Math.min(W - 120, f[0] + 20), Math.min(H - 200, f[1]), "Fish oil", "178 works", { size: 30, align: "right" });
    o2.restore();
  }
  // ---- back to the page: the word slides to its place on the live page, the page assembles around it
  if (t >= 33.5) {
    answerImg ??= await img("/docs/video/motion-v4/ui/answer-1985.png");
    const k = seg(t, 33.5, 34.6);
    o2.save(); o2.globalAlpha = seg(t, 33.5, 34.3); o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.restore();
    const push = 1 + 0.03 * seg(t, 34.6, 36.6, (x) => x);
    const pageA = seg(t, 34.3, 34.9);
    if (pageA > 0) { o2.save(); o2.globalAlpha = pageA; o2.translate(W / 2, H / 2); o2.scale(push, push); o2.drawImage(answerImg, -W / 2, -H / 2, W, H); o2.restore(); }
    // the moving word: the 3D word's exact screen place at 33.5 s, to the page's word
    const st = wordScreen(poseAt(33.5)); setCam(pose);
    o2.save(); o2.font = FONT(WORD_PX, 500); o2.letterSpacing = `${-0.05 * WORD_PX}px`; o2.textBaseline = "top";
    const m = o2.measureText("Blood Viscosity"), inkW = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
    const sc2 = (SITE_WORD.w * push) / inkW;
    const x2 = W / 2 + (SITE_WORD.x - W / 2) * push + m.actualBoundingBoxLeft * sc2, y2 = H / 2 + (SITE_WORD.top - H / 2) * push + m.actualBoundingBoxAscent * sc2;
    const sc = lerp(st.sc, sc2, k), x = lerp(st.x, x2, k), y = lerp(st.y, y2, k);
    o2.globalAlpha = 1 - seg(t, 34.9, 35.2);
    o2.translate(x, y); o2.scale(sc, sc); o2.fillStyle = SIGNAL; o2.fillText("Blood Viscosity", 0, 0);
    o2.restore();
  }
}


// ---------- the whole film: the screen parts are the v3 cut's own frames (real takes of the site, rendered
// without their captions by one-take/tools/render.mjs with NOCAP=1, 0:09 to 1:24.5 at 30 fps, extracted to v3/)
const V3_FROM = 9, V3_FPS = 30;
const v3Cache = new Map<number, HTMLImageElement>();
async function v3Frame(t: number) {
  const i = Math.max(1, Math.min(2264, Math.round((t - V3_FROM) * V3_FPS) + 1));
  if (!v3Cache.has(i)) { v3Cache.set(i, await img(`/docs/video/motion-v4/v3/f${String(i).padStart(5, "0")}.jpg`)); if (v3Cache.size > 12) v3Cache.delete(v3Cache.keys().next().value!); }
  return v3Cache.get(i)!;
}
async function screen(t: number, alpha = 1) { const f = await v3Frame(t); o2.save(); o2.globalAlpha = alpha; o2.drawImage(f, 0, 0, W, H); o2.restore(); }

// the 1985 graph as one group; the three-literature graph as another, laid out by the site's code from its trace
const gapLine = scene.children.find((o: any) => o.isLine)!;
const g85 = new THREE.Group(); for (const o of [...scene.children]) g85.add(o); scene.add(g85);
const g3 = new THREE.Group(); g3.visible = false; scene.add(g3);
const model3 = new GraphModel();
const trace3: { events: Ev[] } = await fetch("/data/traces/fish-oil-raynaud-migraine-1985/trace.json").then((r) => r.json());
for (const e of trace3.events) {
  if (e.type === "plan") model3.plan(e.literatures.map((l: any) => ({ label: l.label, why: l.why })));
  if (e.type === "fetch:page") model3.addWorks(e.lit, e.works);
  if (e.type === "path:highlight") model3.addPath(e.path);
}
{
  const pos: number[] = [], size: number[] = [], col: number[] = [];
  for (const w of model3.works.values()) { pos.push(...w.pos); size.push(dotSize(w.id) * 0.08); col.push(...(w.lits.length > 1 ? inkOf(0) : inkOf(w.lits[0]))); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1)); g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3));
  g3.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uDot, vertexShader: DOT_V, fragmentShader: DOT_F, transparent: true, depthWrite: false })));
}
const K1 = [...model3.paths.values()].find((g) => g.path.bridge.name === "Prostaglandins")!;
const K1b = v3(K1.bridge);
const spokeEnds = [K1.start, K1.end, ...K1.more].map(v3);
const spokes = spokeEnds.map((e) => { const mid = e.clone().lerp(K1b, 0.5).add(new THREE.Vector3(0, 1.2, 0)); const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([e, mid, K1b]), 120, 0.028, 8, false), new THREE.MeshBasicMaterial({ color: SIGNAL_GL, transparent: true })); g3.add(m); return m; });
const k1node = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshBasicMaterial({ color: SIGNAL_GL })); k1node.position.copy(K1b); g3.add(k1node);
const c3 = model3.labels.map((_, i) => v3(model3.layout.clusterMid(i)));
const c3mid = c3.reduce((m, v) => m.add(v), new THREE.Vector3()).multiplyScalar(1 / c3.length);
const spokeN = (K1.path.spokes ?? []).map((sp: any) => sp.n as number);

// the proof, read from the site's build of committed results (web/dist/landing.json is fetched at load)
const landing: any = await fetch("/web/dist/landing.json").then((r) => r.json());
const swanson = landing.bridges as { term: string | null; concept: string; rank: number | null }[];
const paper86 = landing.reveal.find((r: any) => r.year === 1986);
const SB = { main: 0.946, pa: 0.886, hard: 0.737, cos: 0.794 }; // eval/results/scoreboard.json, 3 decimals as on the proof page

// type helpers on the output canvas
function words(x: number, y: number, txt: string, size: number, color: string, o: { w?: number; align?: CanvasTextAlign; alpha?: number; ls?: number; mono?: boolean } = {}) {
  o2.save(); o2.globalAlpha = o.alpha ?? 1; o2.textAlign = o.align ?? "left"; o2.textBaseline = "alphabetic";
  o2.font = o.mono ? `500 ${size}px Menlo, ui-monospace, monospace` : FONT(size, o.w ?? 500); o2.letterSpacing = `${(o.ls ?? 0) * size}px`;
  o2.fillStyle = color; o2.fillText(txt, x, y); o2.restore();
}
const typed = (txt: string, t: number, t0: number, cps: number) => txt.slice(0, Math.max(0, Math.min(txt.length, Math.floor((t - t0) * cps))));

const shots: Record<string, HTMLImageElement> = {};
async function shot(name: string, cx: number, cy: number, w: number, alpha = 1) {
  const im = shots[name] ??= await img(`/docs/video/motion-v4/ui/${name}.png`); const s2 = im.width / 1920, h = w * 9 / 16;
  o2.save(); o2.globalAlpha = alpha; o2.drawImage(im, (cx - w / 2) * s2, (cy - h / 2) * s2, w * s2, h * s2, 0, 0, W, H); o2.restore();
  return (x: number, y: number) => [(x - (cx - w / 2)) * (W / w), (y - (cy - h / 2)) * (W / w)] as [number, number];
}
type Cam2 = [number, number, number, number]; // t, cx, cy, w
const cam2 = (keys: Cam2[], t: number) => { if (t <= keys[0][0]) return keys[0].slice(1) as number[]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const k = E.cInOut((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])); const [, a, b, c] = keys[i - 1], [, d, e, f] = keys[i]; return [lerp(a, d, k), lerp(b, e, k), Math.exp(lerp(Math.log(c), Math.log(f), k))]; } return keys[keys.length - 1].slice(1) as number[]; };

// 0:37.2 to 0:40.4: "Show more", the camera glides down the real sheet to the query log
async function segMore(t: number) {
  const [cx, cy, w] = cam2([[37.2, 960, 540, 1920], [39.0, 960, 2420, 1920], [40.4, 960, 2470, 1920]], t);
  o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H);
  await shot("answer-1985-more", cx, cy, w);
}
// 0:56.4 to 1:06.4: the critic's verdicts on the real three-literature page, read where the voice names them
async function segVerdict(t: number) {
  const [cx, cy, w] = cam2([[56.4, 960, 540, 1920], [58.2, 960, 540, 1920], [59.6, 440, 740, 1000], [62.9, 440, 760, 960], [64.6, 640, 620, 1500], [66.4, 700, 600, 1600]], t);
  o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H);
  const at = await shot("answer-3lit", cx, cy, w);
  const mark1 = (x0: number, x1: number, y: number, k: number, col: string) => { if (k <= 0) return; const [a, b] = at(x0 - 8, y - 14), [c, d] = at(x1 + 8, y + 14);
    o2.save(); o2.globalAlpha = k; o2.strokeStyle = col; o2.lineWidth = 3; o2.beginPath(); o2.roundRect(a, b, (c - a) * E.cOut(k), d - b, 8); o2.stroke(); o2.restore(); };
  mark1(219, 321, 828, seg(t, 59.9, 60.4), SIGNAL);       // "Sources support it", on "Here: supported"
  mark1(219, 362, 714, seg(t, 61.5, 62.0), INK);          // "Sources do not address it", on "Here: not addressed"
  if (t > 65.9) await screen(t, seg(t, 65.9, 66.4));
}
// ---- 0:00 to 0:13.4: two literatures that never cite each other, then the question
const Q = "As of 1985, could fish oil help people with Raynaud's syndrome?";
const P_ray: Pose = { pos: rayMid.clone().addScaledVector(across, -2.2).addScaledVector(side, 2.6).add(new THREE.Vector3(0, 0.3, 0)), look: rayMid.clone().addScaledVector(across, 1.5).add(new THREE.Vector3(0, -0.2, 0)), fov: 46, focus: 3.2, ap: 0.07 };
const P_gap: Pose = { pos: C0.clone().addScaledVector(side, 23).add(new THREE.Vector3(0, 5.5, 0)), look: C0.clone().add(new THREE.Vector3(0, -0.8, 0)), fov: 38, focus: 23, ap: 0.05 };
const P_q: Pose = { ...P_gap, pos: P_gap.pos.clone().addScaledVector(fwd0, 3), focus: 6 };
const rayWorks = [...model.works.values()].filter((w) => w.lits.length === 1 && w.lits[0] === 1);
const flyStart = rayMid.clone().addScaledVector(across, -3.6).addScaledVector(side, 0.5).add(new THREE.Vector3(0, 0.2, 0));
async function seg1(t: number) {
  g85.visible = true; g3.visible = false; faint(0); tube1.visible = false; gapLine.visible = false;
  scene.traverse((o: any) => { if (o.isMesh && o.geometry?.type === "SphereGeometry") o.visible = false; });
  const flyPos = (x: number) => flyStart.clone().addScaledVector(across, x * 0.85);
  const P_fly = (x: number): Pose => ({ pos: flyPos(x), look: flyPos(x).addScaledVector(across, 5).addScaledVector(side, -0.6).add(new THREE.Vector3(0, -0.15, 0)), fov: 52, focus: 2.4, ap: 0.035 });
  let pose = t < 4.6 ? P_fly(t) : t < 9.4 ? mix(P_fly(4.6 + (t - 4.6) * 0.3), P_gap, seg(t, 4.6, 9.4)) : mix(P_gap, P_q, seg(t, 9.4, 11.0));
  pose = { ...pose, pos: pose.pos.clone().add(new THREE.Vector3(0, Math.sin(t * 0.5) * 0.06, 0)) };
  if (t > 5.0) { const ang = -(t - 5.0) * 0.05 * (1 - 0.6 * seg(t, 9.4, 11.0)); pose = { ...pose, pos: C0.clone().add(pose.pos.clone().sub(C0).applyAxisAngle(new THREE.Vector3(0, 1, 0), ang)) }; }
  uDot.uBig.value = 1 + 1.1 * seg(t, 4.8, 6.2);
  setCam(pose);
  if (t > 9.9) { const f = await v3Frame(t); cardInFront(card3d("home", f), lerp(dFill() * 7, dFill(), E.cInOut(seg(t, 9.9, 11.0))), seg(t, 9.9, 10.2)); }
  renderer.render(scene, camera);
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);
  // every dot is a paper: the works the camera passes show their year and title
  if (t < 5.4) {
    const view = camera.matrixWorldInverse; const out = 1 - seg(t, 4.6, 5.4);
    const tags: [number, number, number, string][] = [];
    for (const w of rayWorks) {
      if (hash(w.id) % 9 !== 0) continue;
      const c = v3(w.pos).applyMatrix4(view), z = -c.z; if (z < 0.9 || z > 5.5) continue;
      const s = toScreen(v3(w.pos)); if (!s || s[0] < 60 || s[0] > W - 560 || s[1] < 110 || s[1] > H - 260) continue;
      const a = Math.min(cl((5.5 - z) / 1.2), cl((z - 0.9) / 0.6)) * out;
      if (a > 0.02) { const tt = titles.get(w.id)!; tags.push([s[0], s[1], a, `${tt.year}  ${tt.title.length > 54 ? tt.title.slice(0, 52).replace(/\s+\S*$/, "") + "..." : tt.title}`]); }
    }
    tags.sort((p, q) => q[2] - p[2]); const placed: [number, number, number][] = [];
    o2.save(); o2.font = FONT(25, 500);
    const widths = tags.map((g) => o2.measureText(g[3]).width + 40); o2.restore();
    for (const [i, [x, y, a, txt]] of tags.entries()) {
      const x1 = x + widths[i]; if (x1 > W - 40) continue;
      if (placed.some(([px, py, px1]) => Math.abs(py - y) < 46 && x < px1 + 30 && x1 > px - 30)) continue; placed.push([x, y, x1]);
      o2.save(); o2.globalAlpha = a; o2.strokeStyle = "rgba(34,37,46,0.4)"; o2.lineWidth = 1.2; o2.beginPath(); o2.moveTo(x + 6, y - 2); o2.lineTo(x + 20, y - 2); o2.stroke();
      nameTag(x + 26, y + 7, txt, null, { size: 25, color: INK }); o2.restore();
    }
  }
  // 1986: the paper of the story, then the two literatures named and counted, then the empty gap between them
  const a86 = seg(t, 1.4, 2.0) * (1 - seg(t, 8.2, 8.8));
  if (a86 > 0) { o2.save(); o2.globalAlpha = a86 * 0.92; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 812, W, 268); o2.globalAlpha = a86; nameTag(120, 870, "1986   Don Swanson", null, { size: 28, color: INK3 }); nameTag(120, 926, paper86.title, null, { size: 46, color: INK }); o2.restore(); }
  const r = toScreen(v3(model.layout.anchor(1))), f = toScreen(v3(model.layout.anchor(0)));
  const al = seg(t, 5.4, 6.2) * (1 - seg(t, 9.9, 10.4));
  o2.save(); o2.globalAlpha = al;
  const inF = (p: [number, number] | null) => p && [cl(p[0], 260, W - 260), cl(p[1], 120, H - 330)] as [number, number];
  const r1 = inF(r), f1 = inF(f);
  if (r1) nameTag(r1[0], r1[1], "Raynaud's syndrome", "1,000 works fetched, up to 1985", { size: 36, align: "center" });
  if (f1) nameTag(f1[0], f1[1], "Fish oil", "178 works fetched, up to 1985", { size: 36, align: "center" });
  const ra = toScreen(rayMid), fa = toScreen(fishMid);
  if (ra && fa) { const k = seg(t, 7.1, 7.5, E.cOut); const mx = (ra[0] + fa[0]) / 2, my = (ra[1] + fa[1]) / 2;
    const th = seg(t, 6.2, 7.2, E.cOut), stop = 0.5;
    o2.globalAlpha = al; o2.strokeStyle = INK2; o2.lineWidth = 2.5; o2.setLineDash([3, 9]); o2.lineCap = "round";
    o2.beginPath(); o2.moveTo(ra[0], ra[1]); o2.lineTo(lerp(ra[0], fa[0], stop * th - 0.04), lerp(ra[1], fa[1], stop * th - 0.04)); o2.stroke(); o2.setLineDash([]);
    // what each literature said (README, Why): thick blood in Raynaud's, fish oil that thins it
    for (const [p, txt, a0] of [[r1, "thick blood", 5.6], [f1, "thins blood", 7.5]] as const) { if (!p) continue; const kk = seg(t, a0, a0 + 0.6, E.qOut);
      if (kk > 0) { o2.globalAlpha = al * kk; } if (kk > 0) scaled(p[0], p[1] + 120 + 30 * (1 - kk), lerp(1.9, 1, kk), () => nameTag(0, 0, txt, null, { size: 72, color: SIGNAL, align: "center" })); }
    o2.globalAlpha = al * k; nameTag(mx, my - 40, "0", null, { size: 170, color: INK, align: "center" });
    nameTag(mx, my + 30, "works in this sample name both, up to 1985", null, { size: 36, color: INK2, align: "center" }); }
  o2.restore();

}

// ---- 0:40 to 0:47.6: the analyst's first query, its rows, its time; then the run's two totals
async function seg3(t: number) {
  g85.visible = true; g3.visible = false; tube1.visible = true; tube1.geometry.setDrawRange(0, Infinity);
  scene.traverse((o: any) => { if (o.isMesh && o.geometry?.type === "SphereGeometry") o.visible = !o.userData.faintOf; });
  faint(0.12);
  const P0 = { pos: B.clone().addScaledVector(side, 12).add(new THREE.Vector3(0, -0.6, 0)), look: B.clone(), fov: 40, focus: 12, ap: 0.06 };
  setCam(P0); const cr = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const look = B.clone().addScaledVector(cr, -2.6 + (t - 40) * 0.05).add(new THREE.Vector3(0, -0.9, 0));
  uDot.uBig.value = 1.7;
  const pose = { ...P0, pos: P0.pos.clone().addScaledVector(cr, (t - 40) * 0.8), look, ap: lerp(0.06, 0.16, seg(t, 42.4, 43.2)) };
  setCam(pose); renderer.render(scene, camera);
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);
  const q0 = trace.events.find((e) => e.type === "query:start")!, r0 = trace.events.find((e) => e.type === "query:rows" && e.id === q0.id)!;
  const pattern = (q0.cypher as string).split("\n").find((l) => l.includes("CO_OCCURS]-(b:Term)"))!.trim();
  const out = seg(t, 41.9, 42.3), inA = seg(t, 40.1, 40.6);
  if (t < 40.4) await shot("answer-1985-more", 960, 2470, 1920, 1 - seg(t, 40.0, 40.4));
  if (out < 1) {
    o2.save(); o2.globalAlpha = inA * (1 - out); o2.translate(0, 30 * (1 - E.cOut(inA)) - 40 * out);
    const X = 150, Y = 250, Wd = 900;
    o2.fillStyle = "#ffffff"; o2.shadowColor = "rgba(20,24,60,0.12)"; o2.shadowBlur = 40; o2.shadowOffsetY = 12; o2.beginPath(); o2.roundRect(X - 50, Y - 80, Wd + 100, 560, 22); o2.fill(); o2.restore();
    o2.save(); o2.globalAlpha = inA * (1 - out); o2.translate(0, 30 * (1 - E.cOut(inA)) - 40 * out);
    words(X, Y - 20, `${q0.name}    analyst    ${r0.rows.length} rows    ${Math.round(r0.ms)} ms`, 22, INK3);
    words(X, Y + 36, typed(pattern, t, 40.3, 90), 26, INK, { mono: true });
    r0.rows.slice(0, 5).forEach((row: any, i: number) => {
      const y = Y + 110 + i * 64, lit = row.name === "Blood Viscosity", a = seg(t, 41.0 + i * 0.12, 41.3 + i * 0.12) * (1 - Math.max(0, i - 2) * 0.3);
      words(X, y, String(i + 1), 22, INK3, { alpha: a }); words(X + 46, y, row.name, 30, lit ? SIGNAL : INK, { alpha: a, ls: -0.01 });
      words(X + Wd, y, row.score.toFixed(4), 24, lit ? SIGNAL : INK2, { alpha: a, mono: true, align: "right" });
      if (lit) { const b = toScreen(B); if (b && t > 41.6) { const k = seg(t, 41.6, 42.1); o2.save(); o2.globalAlpha = a * k; o2.strokeStyle = SIGNAL; o2.lineWidth = 2; o2.setLineDash([2, 7]); o2.lineCap = "round"; o2.beginPath(); o2.moveTo(X + Wd + 30, y - 9); o2.bezierCurveTo(X + Wd + 160, y - 9, b[0] - 160, b[1], b[0] - 14, b[1]); o2.stroke(); o2.restore(); } }
    });
    o2.restore();
  }
  { const z = 1 + 0.012 * Math.max(0, t - 42.6); o2.save(); o2.translate(W / 2, H / 2); o2.scale(z, z); o2.translate(-W / 2, -H / 2);
  // "25 Cypher queries for this answer" and "about a third of a cent": the run's own table (This run)
  const a25 = seg(t, 42.6, 43.1, E.cOut) * (1 - seg(t, 47.1, 47.6));
  if (a25 > 0) {
    o2.save(); o2.globalAlpha = 0.86 * a25; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.restore();
    const yA = 520 - 24 * (1 - a25);
    words(160, yA, String(Math.max(1, Math.min(25, Math.floor(seg(t, 42.6, 43.5, (x) => x) * 25)))), 300, INK, { alpha: a25, ls: -0.05 }); words(170, yA + 70, "Cypher queries on the graph: analyst 10, critic 15", 34, INK2, { alpha: a25 });
    // the 25 queries of this run, as recorded (trace query:start and query:rows): name, agent, rows, time
    const qa = seg(t, 42.7, 43.0) * (1 - seg(t, 45.0, 45.3));
    if (qa > 0) { const allQ = trace.events.filter((e) => e.type === "query:start");
      allQ.forEach((q, i) => { const rr = trace.events.find((e) => e.type === "query:rows" && e.id === q.id); const y = 1150 + i * 52 - seg(t, 42.7, 45.2, (x) => x) * 1900;
        if (y < 120 || y > 1000) return;
        words(1000, y, `${String(i + 1).padStart(2, " ")}  ${q.name}`, 27, q.agent === "critic" ? INK2 : INK, { alpha: qa, mono: true });
        words(1760, y, `${q.agent}  ${rr?.rows.length ?? 0} rows  ${Math.round(rr?.ms ?? 0)} ms`, 24, INK3, { alpha: qa, mono: true, align: "right" }); }); }
    const ac = seg(t, 45.3, 45.8, E.cOut) * (1 - seg(t, 47.1, 47.6));
    words(960, yA, "$" + (0.0035 * seg(t, 45.3, 46.6, E.cOut)).toFixed(4), 240, INK, { alpha: ac, ls: -0.05 }); words(970, yA + 70, "the whole run, claude-haiku-5-5", 34, INK2, { alpha: ac });
  }
  o2.restore(); }
}

// ---- 0:47.6 to 0:56.4: three literatures, the concept all of them share, a sentence replayed in the graph
const P3a: Pose = { pos: c3mid.clone().add(new THREE.Vector3(0, 7.5, 0)).addScaledVector(side, 21.5), look: c3mid.clone().add(new THREE.Vector3(0, 0.5, 0)), fov: 52, focus: 22, ap: 0.05 };
async function seg4(t: number) {
  g85.visible = false; g3.visible = true;
  uDot.uBig.value = 2.8;
  const orbit = (t - 47.6) * 0.16, rel = P3a.pos.clone().sub(c3mid).applyAxisAngle(new THREE.Vector3(0, 1, 0), orbit);
  const push = seg(t, 52.4, 54.0);
  const look = lerpV(P3a.look, K1b.clone().add(new THREE.Vector3(0, 1.2, 0)), push);
  setCam({ ...P3a, pos: c3mid.clone().add(rel).addScaledVector(rel.clone().normalize(), -6 * push), look });
  spokes.forEach((m, i) => { m.visible = t > 49.6 + i * 0.3; m.geometry.setDrawRange(0, Math.floor((m.geometry.index!.count) * seg(t, 49.6 + i * 0.3, 50.4 + i * 0.3, E.cOut) / 3) * 3); });
  k1node.visible = t > 50.8; k1node.scale.setScalar(0.4 + 0.6 * E.qOut(cl((t - 50.8) / 0.35)));
  if (t > 55.4) {
    shots["answer-3lit"] ??= await img("/docs/video/motion-v4/ui/answer-3lit.png");
    const k = E.cInOut(seg(t, 55.4, 56.4)), g = card3d("three", shots["answer-3lit"]);
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); const near = camera.position.clone().addScaledVector(fwd, dFill());
    g.position.copy(K1b.clone().lerp(near, k)); g.quaternion.copy(camera.quaternion); g.scale.setScalar(lerp(0.15, 1, k));
    g.traverse((m: any) => { if (m.material) m.material.opacity = seg(t, 55.4, 55.6); }); if (!g.parent) scene.add(g); objs.push(g);
  }
  renderer.render(scene, camera);
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);
  const la = seg(t, 48.4, 49.0) * (1 - seg(t, 52.6, 53.0));
  o2.save(); o2.globalAlpha = la;
  model3.labels.forEach((l, i) => { const s = toScreen(v3(model3.layout.anchor(i))); if (s) nameTag(s[0], s[1], l.label, null, { size: 30, align: "center" }); });
  spokeEnds.forEach((e, i) => { const s = toScreen(e.clone().lerp(K1b, 0.38).add(new THREE.Vector3(0, 1.0, 0))); if (s && spokeN[i] !== undefined) { o2.globalAlpha = la * seg(t, 50.2 + i * 0.3, 50.6 + i * 0.3); nameTag(s[0] + 16, s[1], `${spokeN[i]} works`, null, { size: 24, color: SIGNAL }); } });
  o2.restore();
  // the word, typed on its beat, standing on the star
  const b = toScreen(K1b);
  const wOut = 1 - seg(t, 55.3, 55.6);
  if (t > 53.0 && b) words(W / 2, 330, typed("Prostaglandins", t, 53.0, 22), 190, SIGNAL, { align: "center", ls: -0.05, alpha: wOut });
  if (t > 53.4 && b) words(W / 2, 400, "All three literatures meet Prostaglandins, up to 1985.", 30, INK2, { align: "center", alpha: seg(t, 53.4, 53.9) * wOut });
  // "replays every sentence in the graph": a real sentence of this answer, each concept it names joined to its cluster
  if (t > 54.2 && t < 55.9 && b) {
    const sent = ["The earliest co-mentions date from 1974 for Migraine Disorders and from 1981 for both", "Fish Oils and Raynaud Disease, and a study titled Prostaglandin E 2 Levels in the Saliva", "of Common Migrainous Women links prostaglandins to migraine in 1983."];
    const a = seg(t, 54.2, 54.5) * (1 - seg(t, 55.5, 55.9));
    o2.save(); o2.globalAlpha = a * 0.9; o2.fillStyle = "#f7f8fa"; o2.beginPath(); o2.roundRect(W / 2 - 700, 756, 1400, 200, 18); o2.fill(); o2.restore();
    sent.forEach((L, i) => words(W / 2, 800 + i * 42, L, 30, INK, { align: "center", alpha: a }));
    words(W / 2, 800 + 3 * 42 + 6, "Replayed in the graph.    Sources support it.", 24, INK2, { align: "center", alpha: a * seg(t, 55.0, 55.3) });
    o2.save(); o2.font = FONT(30, 500);
    const hits: [string, number, number][] = [["Migraine Disorders", 0, 2], ["Fish Oils", 1, 0], ["Raynaud Disease", 1, 1]];
    hits.forEach(([w, line, lit], i) => {
      const L = sent[line], wFull = o2.measureText(L).width, x0 = W / 2 - wFull / 2 + o2.measureText(L.slice(0, L.indexOf(w))).width, ww = o2.measureText(w).width, y = 800 + line * 42;
      const s = toScreen(v3(model3.layout.clusterMid(lit))); const k = seg(t, 54.6 + i * 0.2, 55.0 + i * 0.2) * (1 - seg(t, 55.5, 55.9));
      o2.globalAlpha = k; o2.strokeStyle = SIGNAL; o2.lineWidth = 2.5; o2.beginPath(); o2.moveTo(x0, y + 8); o2.lineTo(x0 + ww, y + 8); o2.stroke();
      if (s) { o2.lineWidth = 1.5; o2.setLineDash([2, 6]); o2.beginPath(); o2.moveTo(x0 + ww / 2, y - 30); o2.lineTo(lerp(x0 + ww / 2, s[0], k), lerp(y - 30, s[1], k)); o2.stroke(); o2.setLineDash([]); }
    });
    o2.restore();
  }

}

// ---- 1:23.9 to 1:52.2: not a proof yet; the ranking of 1985; the frozen benchmark; the graph becomes the mark
const ORBIT = 0.06; // rad/s of the camera round the 1985 graph after the break (v4.5: was 0.035)
const BREAK = 83.8855, HIT = 109.338, END = 112.238; // v4.3 timeline, used inside seg6 and segLogo
// v4.4: the end is 3 bars longer (cut.js: HIT = RET + 15 bars) for the rewritten l11 and l12; film time after the break is mapped
// onto the v4.3 timeline at the words the voice says (new film time, v4.3 time)
const END_FILM = 117.692;
const PMAP: [number, number][] = [[BREAK, BREAK], [89.0, 86.8], [94.0, 90.3], [94.7, 91.4], [95.4, 92.5], [96.6, 94.3], [97.0, 94.6],
  [106.5, 100.3], [109.6, 101.9], [111.2, 105.3], [111.6, 105.8], [114.792, HIT], [END_FILM, END]];
function pmap(t: number) { for (let i = 1; i < PMAP.length; i++) { const [a, u] = PMAP[i - 1], [b, v] = PMAP[i]; if (t <= b) return u + (v - u) * (t - a) / (b - a); } return END; }
const P_far: Pose = { pos: C0.clone().addScaledVector(side, 40).add(new THREE.Vector3(0, 9, 0)), look: C0.clone(), fov: 34, focus: 40, ap: 0.03 };
function mark(x: number, y: number, k: number, a: number, blue = SIGNAL) {
  o2.save(); o2.globalAlpha = a; o2.lineWidth = 3.5 * k; o2.strokeStyle = INK; o2.beginPath(); o2.roundRect(x + 6 * k, y + 4 * k, 14 * k, 24 * k, 7 * k); o2.stroke();
  o2.strokeStyle = blue; o2.beginPath(); o2.roundRect(x + 14 * k, y + 11 * k, 14 * k, 9 * k, 4.5 * k); o2.stroke(); o2.restore();
}
/** A point at fraction u along a rounded rectangle's outline (screen px). */
function onRect(x: number, y: number, w: number, h: number, r: number, u: number): [number, number] {
  const sw = w - 2 * r, sh = h - 2 * r, arc = Math.PI * r / 2, L = 2 * sw + 2 * sh + 4 * arc; let d = (u % 1) * L;
  const segs: [number, (s: number) => [number, number]][] = [
    [sw, (s) => [x + r + s, y]], [arc, (s) => { const a = -Math.PI / 2 + s / r; return [x + w - r + r * Math.cos(a), y + r + r * Math.sin(a)]; }],
    [sh, (s) => [x + w, y + r + s]], [arc, (s) => { const a = s / r; return [x + w - r + r * Math.cos(a), y + h - r + r * Math.sin(a)]; }],
    [sw, (s) => [x + w - r - s, y + h]], [arc, (s) => { const a = Math.PI / 2 + s / r; return [x + r + r * Math.cos(a), y + h - r + r * Math.sin(a)]; }],
    [sh, (s) => [x, y + h - r - s]], [arc, (s) => { const a = Math.PI + s / r; return [x + r + r * Math.cos(a), y + r + r * Math.sin(a)]; }],
  ];
  for (const [len, f] of segs) { if (d <= len) return f(d); d -= len; }
  return [x + r, y];
}
const MK = { x: 150, y: 300, k: 12 };
let endDots: { s: [number, number]; e: [number, number]; lit: number }[] | null = null;
async function seg6(t: number) {
  g85.visible = true; g3.visible = false; tube1.visible = true; tube1.geometry.setDrawRange(0, Infinity); faint(0);
  scene.traverse((o: any) => { if (o.isMesh && o.geometry?.type === "SphereGeometry") o.visible = !o.userData.faintOf; });
  // "not a proof": the blue of the answer goes grey while the camera backs away
  const grey = seg(t, BREAK + 0.3, BREAK + 2.2);
  (tube1.material as any).color.copy(SIGNAL_GL).lerp(new THREE.Color(0xb9bcc4), grey * (1 - seg(t, 105.8, 106.6)));
  const far = { ...P_far, pos: C0.clone().add(P_far.pos.clone().sub(C0).applyAxisAngle(new THREE.Vector3(0, 1, 0), (t - BREAK) * ORBIT)) };
  const pose = mix(P_word, far, seg(t, BREAK, BREAK + 6));
  setCam(pose);
  if (t < BREAK + 2.2) { const f = await v3Frame(BREAK - 0.05); cardInFront(card3d("live", f), lerp(dFill(), dFill() * 9, E.cInOut(seg(t, BREAK, BREAK + 2.2))), 1 - seg(t, BREAK + 1.6, BREAK + 2.2), new THREE.Vector3(0, 2.5 * seg(t, BREAK, BREAK + 2.2), 0)); }
  tube1.visible = !(t > 87.2 && t < 105.8);
  ladder.visible = !PROOF2 && t > 86.6 && t < 94.5;
  if (ladder.visible) {
    const lit = new Map<number, number>(); swanson.forEach((b, i) => { if (b.rank) lit.set(b.rank, [90.3, 91.4][i] ?? 92); });
    ladderNodes.forEach((m, i) => { const r = i + 1, k = E.qOut(seg(t, 86.9 + r * 0.04, 87.2 + r * 0.04)), L = lit.get(r), on = L ? seg(t, L, L + 0.35, E.cOut) : 0;
      m.scale.setScalar(k * (1 + 1.4 * on)); (m.material as any).color.copy(new THREE.Color(0x9a9da6)).lerp(SIGNAL_GL, on); (m.material as any).opacity = 1 - seg(t, 94.0, 94.5); });
    swanson.filter((b) => b.rank).forEach((b, i) => ladderLinks[i].forEach((m) => { const L = lit.get(b.rank!)!; m.geometry.setDrawRange(0, Math.floor(m.geometry.index!.count * seg(t, L + 0.1, L + 1.0, E.cOut) / 3) * 3); (m.material as any).opacity = 1 - seg(t, 94.0, 94.5); }));
  }
  renderer.render(scene, camera); ladder.visible = false;
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H);
  const gA = 1 - (PROOF2 ? 0.6 : 0.82) * seg(t, 94.0, 94.6) * (1 - seg(t, 105.6, 106.2));
  if (t < 106.2) { o2.globalAlpha = gA; o2.drawImage(glc, 0, 0, W, H); o2.globalAlpha = 1; }
  const zoom = (t0: number) => { const z = 1 + 0.012 * Math.max(0, t - t0); o2.save(); o2.translate(W / 2, H / 2); o2.scale(z, z); o2.translate(-W / 2, -H / 2); };
  // the 32 candidate bridges of 1985 in rank order; Swanson's light up at their ranks (landing.json)
  const rk = PROOF2 ? 0 : seg(t, 86.6, 87.0) * (1 - seg(t, 94.0, 94.5));
  if (rk > 0) {
    zoom(86.6);
    words(160, 200, `Frozen at the end of ${landing.cutoff}: the ${landing.candidates} candidate bridges, ranked`, 36, INK2, { alpha: rk });
    const n = landing.candidates as number;
    for (const r of [1, 10, 20, n]) { const p = toScreen(rungAt(r)); if (p) words(p[0] - 30, p[1] + 8, `${r}`, 24, INK3, { alpha: rk * seg(t, 87.0, 87.6), align: "right" }); }
    swanson.forEach((b, i) => { if (!b.rank) return; const at = [90.3, 91.4][i] ?? 92, k = seg(t, at, at + 0.35, E.cOut) * rk, p = toScreen(rungAt(b.rank)); if (!p || k <= 0) return;
      words(p[0] + 40, p[1] + 30, `#${b.rank}`, 96, SIGNAL, { alpha: k, ls: -0.04 }); words(p[0] + 40 + (b.rank < 10 ? 140 : 205), p[1] + 30, b.term ?? b.concept, 48, INK, { alpha: k, ls: -0.02 }); });
    const third = swanson.find((b) => !b.rank);
    if (third) words(160, 930, `Not in the top 10: ${third.concept}. Swanson's three bridges, published in 1986.`, 30, INK2, { alpha: rk * seg(t, 92.5, 92.9) });
    o2.restore();
  }
  // the frozen benchmark: the numbers themselves, then their place between chance and perfect
  const bk = PROOF2 ? 0 : seg(t, 94.6, 95.1) * (1 - seg(t, 105.3, 105.8));
  if (bk > 0) {
    zoom(94.6);
    words(160, 200, "A whole field frozen in 2014: 70,285 papers", 44, INK, { alpha: bk, ls: -0.01 });
    words(160, 250, "ROC AUC: given one topic pair that met in 2015 to 2019 and one that did not, how often it picks right", 30, INK2, { alpha: bk * seg(t, 95.6, 96.0) });
    const swap = 0; // v4.4: no swap, the hard set is one line under the axis
    const ax = (v: number) => 160 + (v - 0.5) / 0.5 * 1600;
    const ay = 800, axA = bk * seg(t, 96.4, 97.4, E.cOut);
    o2.save(); o2.globalAlpha = axA; o2.strokeStyle = "rgba(34,37,46,0.3)"; o2.lineWidth = 2; o2.beginPath(); o2.moveTo(ax(0.5), ay); o2.lineTo(lerp(ax(0.5), ax(1), axA), ay); o2.stroke(); o2.restore();
    words(ax(0.5), ay + 44, "0.5  chance", 24, INK3, { alpha: axA }); words(ax(1), ay + 44, "1.0", 24, INK3, { alpha: axA, align: "right" });
    for (const [phase, alpha] of [[0, 1 - swap], [1, swap]] as const) {
      if (alpha <= 0) continue;
      const [u, o, oName, sub] = phase === 0 ? [SB.main, SB.pa, "Popularity (preferential attachment)", "Main benchmark"] : [SB.hard, SB.cos, "Vector similarity wins here", "Popularity-matched hard set"];
      const ku = phase === 0 ? seg(t, 100.3, 100.8, E.cOut) : seg(t, 104.2, 104.6, E.cOut), ko = phase === 0 ? seg(t, 101.9, 102.4, E.cOut) : seg(t, 104.5, 104.9, E.cOut);
      const A = bk * alpha;
      words(160, 360, sub, 30, INK2, { alpha: A * seg(t, phase ? 104.0 : 97.6, phase ? 104.3 : 98.0) });
      const kcu = seg(t, 100.3, 101.7, E.cOut), kco = seg(t, 101.9, 103.0, E.cOut); // the scores count up from chance (0.5)
      words(160, 600 - 30 * (1 - ku), (0.5 + (u - 0.5) * kcu).toFixed(3), 230, SIGNAL, { alpha: A * ku, ls: -0.04 }); words(170, 660, "Unlinked", 36, INK, { alpha: A * ku });
      words(1000, 600 - 30 * (1 - ko), (0.5 + (o - 0.5) * kco).toFixed(3), 230, phase ? INK : INK2, { alpha: A * ko, ls: -0.04 }); words(1010, 660, oName, 36, INK, { alpha: A * ko });
      for (const [v, k, kc, c] of [[u, ku, kcu, SIGNAL], [o, ko, kco, INK]] as const) { if (k <= 0) continue; o2.save(); o2.globalAlpha = A * k; o2.fillStyle = c; o2.beginPath(); o2.arc(lerp(ax(0.5), ax(v), kc), ay, 13, 0, 7); o2.fill(); o2.restore(); }
    }
    words(160, 892, `Popularity-matched hard set: Unlinked ${SB.hard.toFixed(3)}, vector similarity wins with ${SB.cos.toFixed(3)}.`, 30, INK2, { alpha: bk * seg(t, 102.6, 103.0) });
    o2.restore();
  }

}


// ---------- 3D additions (v4.2): pages as cards in space, the graph built page by page, the ranking as nodes ----------
const CW = 6, CH = CW * 9 / 16;
const cardsMap = new Map<string, { grp: THREE.Group; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; src: any }>();
function card3d(key: string, im: CanvasImageSource, sx = 0, sy = 0, sw?: number, sh?: number) {
  let c = cardsMap.get(key);
  if (!c) {
    const cv = document.createElement("canvas"); cv.width = 1920; cv.height = 1080;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const sc = document.createElement("canvas"); sc.width = 512; sc.height = 288; const s2 = sc.getContext("2d")!;
    s2.filter = "blur(16px)"; s2.fillStyle = "rgba(20,24,60,0.20)"; s2.beginPath(); s2.roundRect(40, 46, 432, 206, 16); s2.fill();
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.12, CH * 1.12), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.position.set(0, -CH * 0.035, -0.03);
    const grp = new THREE.Group(); grp.add(shadow, new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
    c = { grp, cv, tex, src: null }; cardsMap.set(key, c);
  }
  if (c.src !== im) {
    const g = c.cv.getContext("2d")!; g.clearRect(0, 0, 1920, 1080); g.save(); g.beginPath(); g.roundRect(0, 0, 1920, 1080, 26); g.clip();
    const w0 = (im as any).width, h0 = (im as any).height; g.drawImage(im, sx, sy, sw ?? w0, sh ?? h0, 0, 0, 1920, 1080); g.restore();
    g.strokeStyle = "rgba(34,37,46,0.14)"; g.lineWidth = 3; g.beginPath(); g.roundRect(1.5, 1.5, 1917, 1077, 25); g.stroke();
    c.tex.needsUpdate = true; c.src = im;
  }
  return c.grp;
}
/** Put a card in front of the current camera, facing it, at distance d (d = dFill fills the frame). */
function cardInFront(grp: THREE.Group, d: number, alpha: number, offset = new THREE.Vector3()) {
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  grp.position.copy(camera.position).addScaledVector(fwd, d).add(offset); grp.quaternion.copy(camera.quaternion);
  grp.traverse((m: any) => { if (m.material) m.material.opacity = alpha; });
  if (!grp.parent) scene.add(grp); objs.push(grp);
}
const dFill = () => (CH / 2) / Math.tan((camera.fov * Math.PI) / 360);

// the graph built page by page from the trace (fetch:page), each page raining into its cluster
const pageOf = new Map<string, number>(); { let p = 0; for (const e of trace.events) if (e.type === "fetch:page") { for (const w of e.works) if (!pageOf.has(w.id)) pageOf.set(w.id, p); p++; } }
const pageAt = [16.7, 17.0, 17.15, 18.0, 18.55, 19.05]; // the six fetch:page events, re-timed (recorded at 3.4 s to 6.6 s)
const buildWorks = [...model.works.values()];
const buildGeo = new THREE.BufferGeometry();
{ const size: number[] = [], col: number[] = [];
  for (const w of buildWorks) { size.push(dotSize(w.id) * (evidence.has(w.id) ? 0.085 : 0.05)); col.push(...(w.lits.length > 1 ? inkOf(0) : inkOf(w.lits[0]))); }
  buildGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(buildWorks.length * 3), 3));
  buildGeo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1)); buildGeo.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3)); }
const buildSize0 = Float32Array.from((buildGeo.getAttribute("aSize") as THREE.BufferAttribute).array as Float32Array);
const sizeBuild = (m: number) => { const a = buildGeo.getAttribute("aSize") as THREE.BufferAttribute; for (let i = 0; i < buildSize0.length; i++) a.setX(i, buildSize0[i] * m); a.needsUpdate = true; };
const buildPts = new THREE.Points(buildGeo, new THREE.ShaderMaterial({ uniforms: uDot, vertexShader: DOT_V, fragmentShader: DOT_F, transparent: true, depthWrite: false }));
buildPts.visible = false; buildPts.frustumCulled = false; scene.add(buildPts); // v4.6: its bounds were computed once with every point parked off screen, so the build was culled in the video
const statusAt = (t: number) => t < 19.7 ? ["Researcher", "Fetching 2 literatures from OpenAlex, a random sample of up to 1,000 works each"] : ["Researcher", "Building the graph with the pipeline's rules (terms, co-occurrences, bridges)"];
async function segBuild(t: number) {
  g85.visible = false; g3.visible = false; buildPts.visible = true; sizeBuild(1); uDot.uBig.value = 2.2;
  { const c2 = buildGeo.getAttribute("aCol") as THREE.BufferAttribute; buildWorks.forEach((w, i) => { const c = w.lits.length > 1 ? inkOf(0) : inkOf(w.lits[0]); c2.setXYZ(i, c[0], c[1], c[2]); }); c2.needsUpdate = true; }
  const P: Pose = { pos: C0.clone().addScaledVector(side, 15.5).add(new THREE.Vector3(0, 4, 0)), look: C0.clone().add(new THREE.Vector3(0, 0.2, 0)), fov: 46, focus: 15.5, ap: 0.05 };
  const rel = P.pos.clone().sub(C0).applyAxisAngle(new THREE.Vector3(0, 1, 0), (t - 16.4) * 0.1);
  const pose = { ...P, pos: C0.clone().add(rel).lerp(C0, (t - 16.4) * 0.03) };
  setCam(pose);
  const arr = buildGeo.getAttribute("position") as THREE.BufferAttribute; let n0 = 0, n1 = 0;
  buildWorks.forEach((w, i) => {
    const p = pageOf.get(w.id) ?? 0, k = E.cOut(cl((t - pageAt[p] - (hash(w.id) % 100) / 100 * 0.35) / 0.8));
    const end = v3(w.pos), start = end.clone().add(new THREE.Vector3(((hash(w.id + "x") % 200) - 100) / 25, 7 + (hash(w.id + "y") % 100) / 25, ((hash(w.id + "z") % 200) - 100) / 25));
    const q = k <= 0 ? new THREE.Vector3(0, -999, 0) : start.lerp(end, k);
    arr.setXYZ(i, q.x, q.y, q.z); if (k >= 1) { if (w.lits.includes(1)) n1++; if (w.lits.includes(0)) n0++; }
  });
  arr.needsUpdate = true;
  // the page flies in from behind the clusters and fills the frame on 21.0 (the next shot starts on it)
  if (t > 20.1) { const f = await v3Frame(t); const k = E.cInOut(seg(t, 20.1, 21.0)); cardInFront(card3d("build", f), lerp(dFill() * 6, dFill(), k), seg(t, 20.1, 20.4)); }
  renderer.render(scene, camera); buildPts.visible = false;
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);
  const [who, what] = statusAt(t), a = 1 - seg(t, 20.2, 20.6);
  words(120, 900, who, 34, INK, { w: 600, alpha: a }); words(330, 900, what, 30, INK2, { alpha: a });
  const r = toScreen(v3(model.layout.anchor(1))), f2 = toScreen(v3(model.layout.anchor(0)));
  o2.save(); o2.globalAlpha = a;
  if (r) nameTag(cl(r[0], 240, W - 240), cl(r[1], 110, 800), "Raynaud's syndrome", `${n1.toLocaleString("en-US")} works`, { size: 34, align: "center" });
  if (f2) nameTag(cl(f2[0], 240, W - 240), cl(f2[1], 110, 800), "Fish oil", `${n0.toLocaleString("en-US")} works`, { size: 34, align: "center" });
  o2.restore();
  if (t > 19.7) words(120, 946, "1,178 works fetched in 18 OpenAlex calls; store: 344 concepts, 458 co-occurrence edges", 26, INK3, { alpha: a * seg(t, 19.8, 20.1) });
}

// the 32 candidates of 1985 as nodes in a column between the two literatures; Swanson's bridges join both
const ladder = new THREE.Group(); ladder.visible = false; scene.add(ladder);
const ladderNodes: THREE.Mesh[] = [];
const rungAt = (r: number) => C0.clone().add(new THREE.Vector3(0, 5.6 - (r - 1) * 0.36, 0));
for (let r = 1; r <= (landing.candidates as number); r++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9a9da6, transparent: true })); m.position.copy(rungAt(r)); ladder.add(m); ladderNodes.push(m); }
const ladderLinks = swanson.filter((b) => b.rank).map((b) => { const top = rungAt(b.rank!); return [rayMid, fishMid].map((end) => { const mid = top.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 1.2, 0)); const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, mid, end]), 100, 0.03, 8, false), new THREE.MeshBasicMaterial({ color: SIGNAL_GL, transparent: true })); ladder.add(m); return m; }); });


// ---- 1:45.8 to the end: every work of the 1985 graph flies, in 3D, onto the outline of the site's mark; the camera
// swings round it and settles face on for the last hit, where the name lands
const logoAngle0 = (105.8 - BREAK) * ORBIT;
function logoPose(t: number): Pose {
  const e = E.cInOut(seg(t, 105.8, 109.1)), a = lerp(logoAngle0, -0.35, e) + 0.35 * E.cInOut(seg(t, 107.6, 109.2));
  const c = E.cOut(seg(t, 105.8, 107.4)), d = lerp(40, 23, c) - 3 * E.cInOut(seg(t, 107.4, 109.1)), h = lerp(9, 2.5, c) * (1 - E.cInOut(seg(t, 107.4, 109.1)));
  const rel = side.clone().multiplyScalar(d).add(new THREE.Vector3(0, h, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
  return { pos: C0.clone().add(rel).addScaledVector(side, -0.15 * Math.max(0, t - 109.3)), look: C0.clone(), fov: 34, focus: d, ap: 0.03 };
}
// the mark's place in the final frame (favicon units -> the 2D layout MK -> world, on the face-on camera)
const markWorld = (() => {
  const P = logoPose(109.3); setCam(P);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const D = P.pos.distanceTo(P.look), hh = D * Math.tan((P.fov * Math.PI) / 360), hw = hh * W / H;
  return (px: number, py: number) => P.look.clone().addScaledVector(right, ((px / W) * 2 - 1) * hw).addScaledVector(upv, (1 - (py / H) * 2) * hh);
})();
const pxWorld = markWorld(1, 0).distanceTo(markWorld(0, 0));
const R1 = { x: MK.x + 6 * MK.k, y: MK.y + 4 * MK.k, w: 14 * MK.k, h: 24 * MK.k, r: 7 * MK.k }, R2 = { x: MK.x + 14 * MK.k, y: MK.y + 11 * MK.k, w: 14 * MK.k, h: 9 * MK.k, r: 4.5 * MK.k };
const ringTube = (R: typeof R1, color: THREE.Color | number) => {
  const pts = Array.from({ length: 240 }, (_, i) => { const [x, y] = onRect(R.x, R.y, R.w, R.h, R.r, i / 240); return markWorld(x, y); });
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 480, 3.5 * MK.k * pxWorld / 2, 12, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 }));
};
const logoInk = ringTube(R1, 0x22252e), logoBlue = ringTube(R2, SIGNAL_GL);
logoInk.visible = logoBlue.visible = false; scene.add(logoInk, logoBlue);
const logoTarget = (() => { let i0 = 0, i1 = 0; const n1 = buildWorks.filter((w) => w.lits[0] === 1).length, n0 = buildWorks.length - n1;
  return buildWorks.map((w) => { const lit = w.lits[0] === 1 ? 1 : 0; const [x, y] = lit ? onRect(R1.x, R1.y, R1.w, R1.h, R1.r, (i1++) / n1) : onRect(R2.x, R2.y, R2.w, R2.h, R2.r, (i0++) / n0); return { end: markWorld(x, y), lit }; }); })();
async function segLogo(t: number) {
  g85.visible = false; g3.visible = false;
  setCam(logoPose(t)); sizeBuild(1.4 + 1.4 * seg(t, 105.8, 106.6));
  const arr = buildGeo.getAttribute("position") as THREE.BufferAttribute, col = buildGeo.getAttribute("aCol") as THREE.BufferAttribute;
  buildWorks.forEach((w, i) => {
    const k = E.cInOut(cl((t - 105.9) / 2.7 - (hash(w.id) % 100) / 100 * 0.22)), T = logoTarget[i];
    const q = v3(w.pos).lerp(T.end, k).add(new THREE.Vector3(0, Math.sin(Math.PI * k) * 2.2, 0));
    arr.setXYZ(i, q.x, q.y, q.z);
    const c = inkOf(w.lits[0]), b = T.lit ? inkOf(0) : [0.13, 0.25, 1.0], m = T.lit ? E.cOut(cl(k / 0.5)) : E.cInOut(cl((k - 0.5) / 0.5));
    col.setXYZ(i, lerp(c[0], b[0], m), lerp(c[1], b[1], m), lerp(c[2], b[2], m));
  });
  arr.needsUpdate = true; col.needsUpdate = true;
  buildPts.visible = t < HIT + 0.35;
  const ta = seg(t, HIT - 0.3, HIT + 0.05, E.cOut);
  logoInk.visible = logoBlue.visible = ta > 0; (logoInk.material as any).opacity = ta; (logoBlue.material as any).opacity = ta;
  renderer.render(scene, camera); buildPts.visible = false; logoInk.visible = logoBlue.visible = false;
  o2.globalAlpha = 1; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 0, W, H); o2.drawImage(glc, 0, 0, W, H);
  const a = seg(t, HIT - 0.25, HIT + 0.1, E.cOut);
    o2.save(); o2.globalAlpha = a; o2.textBaseline = "alphabetic";
    words(600, 470, "Unlinked", 150, INK, { w: 600, ls: -0.027, alpha: a });
    words(606, 566, "solanathouu.github.io/unlinked", 60, SIGNAL, { alpha: a });
    words(606, 640, "No install. No key for the examples.", 36, INK, { alpha: seg(t, HIT + 0.3, HIT + 0.6) });
    words(606, 696, "Same named Cypher queries: in the browser, in a terminal (Node CLI), over a read-only MCP server.", 26, INK2, { alpha: seg(t, HIT + 0.6, HIT + 0.9) });
    words(606, 738, "For R&D scouting, grant writing and systematic reviews.", 26, INK2, { alpha: seg(t, HIT + 0.8, HIT + 1.1) });
    words(160, 900, "Graph: Relate by Neo4j, in the browser tab. Works: OpenAlex.", 26, INK3, { w: 400, alpha: seg(t, HIT + 0.5, HIT + 0.8) });
    words(160, 940, "Music: Eleven Music (ElevenLabs). Voice: ElevenLabs.", 26, INK3, { w: 400, alpha: seg(t, HIT + 0.5, HIT + 0.8) });
    o2.restore();
}


// ---------- v4.6 (test): the proof as kinetic type and unit charts, drawn in film time over the turning 1985 graph ----------
// Real data only: Swanson's three bridges (landing.json), the frozen v2c top 10 of 1985 (data/snapshots/raynaud-fish-oil/replay.json,
// the same ranking as the proof page: 32 candidates), the 70,285 papers and the two ROC AUC of eval/results/scoreboard.json (SB).
// The 10 by 10 grid illustrates what a ROC AUC is: over pairs (one that met, one that did not), the share ranked right.
const PROOF2 = true;
const replayV2: any = await fetch("/data/snapshots/raynaud-fish-oil/replay.json").then((r) => r.json());
const TOP10 = (replayV2["replay-v2"].variants.v2c.closed.top10 as { rank: number; name: string }[]).map((x) => x.name);
const N_PAPERS = 70285; // scoreboard.json settings.main_T2015.corpus.works
const rnd = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const cap1 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
function scaled(x: number, y: number, k: number, f: () => void) { o2.save(); o2.translate(x, y); o2.scale(k, k); f(); o2.restore(); }
// the papers as a block, one dot each
const COLS = 400, PITCH = 3.3, BX = 300, BY = 330;
const dotT = new Float32Array(N_PAPERS), dotA = new Float32Array(N_PAPERS);
for (let i = 0; i < N_PAPERS; i++) { dotT[i] = 96.4 + rnd(i) * 3.4; dotA[i] = rnd(i + 0.5) * Math.PI * 2; }
const dotPos = (i: number, t: number): [number, number, number] => {
  const tx = BX + (i % COLS + (rnd(i + 0.25) - 0.5) * 0.7) * PITCH, ty = BY + (Math.floor(i / COLS) + (rnd(i + 0.75) - 0.5) * 0.7) * PITCH, k = E.cOut(cl((t - dotT[i]) / 1.1));
  const r = 1500 * (1 - k), sx = 960 + Math.cos(dotA[i]) * 1500, sy = 540 + Math.sin(dotA[i]) * 900;
  return [lerp(sx, tx, k) + Math.cos(dotA[i] + 1.3) * r * 0.08, lerp(sy, ty, k), k];
};
const WRONG_U = new Set([7, 23, 48, 66, 91]); // 5 of 100: Unlinked about 95 right
const WRONG_P = new Set([3, 7, 15, 23, 34, 48, 52, 66, 71, 84, 91]); // 11 of 100: popularity about 89 right
function proof2(t: number) {
  if (t < 85.9 || t >= 111.6) return;
  const out = 1 - seg(t, 111.0, 111.6);
  // 1. Swanson's three bridges, published in 1986, fly in
  if (t < 89.6) {
    words(160, 230, "Swanson's three bridges, published in 1986", 34, INK2, { alpha: seg(t, 86.2, 86.6) * (1 - seg(t, 88.7, 89.1)) });
    swanson.forEach((b, i) => {
      const a = 86.3 + i * 0.45, k = seg(t, a, a + 0.7, E.qOut), up = E.cInOut(seg(t, 88.7 + i * 0.08, 89.5 + i * 0.08));
      if (k <= 0) return;
      scaled(160 + Math.max(0, t - a - 0.7) * (50 + i * 30), 420 + i * 170 - up * 1100 + (1 - k) * 60, lerp(1.8, 1, k), () => words(0, 0, b.term ?? cap1(b.concept.split(" / ")[0]), 120, b.rank ? SIGNAL : INK, { alpha: k, ls: -0.03 }));
    });
  }
  // 2. the 32 candidates of 1985 roll up and stop on the top 10; Swanson's two light up at 2 and 10
  if (t > 88.9 && t < 96.6) {
    const R = 66, top = 300 - Math.max(0, t - 92.4) * 14 + (1 - seg(t, 88.9, 92.4, E.qOut)) * 2700 - E.cInOut(seg(t, 95.6, 96.5)) * 1300;
    const lit = (r: number) => r === 2 ? seg(t, 93.9, 94.3, E.cOut) : r === 10 ? seg(t, 94.6, 95.0, E.cOut) : 0;
    const dim = seg(t, 93.9, 94.4);
    words(160, 200, "Frozen at the end of 1985: 32 candidate bridges, ranked", 36, INK2, { alpha: seg(t, 89.0, 89.4) * (1 - seg(t, 95.6, 96.0)) });
    const sc = seg(t, 92.3, 93.9, (x) => x);
    if (sc > 0 && sc < 1) { const pos = sc < 0.7 ? E.cInOut(sc / 0.7) * 11 : 11 - E.cInOut((sc - 0.7) / 0.3) * 10; // rows 1 to 12, back to 2
      o2.save(); o2.globalAlpha = 0.22; o2.fillStyle = SIGNAL; o2.fillRect(270, top + pos * R - 50, 980, 64); o2.restore(); }
    for (let r = 1; r <= (landing.candidates as number); r++) {
      const y = top + (r - 1) * R; if (y < 150 || y > 1000) continue;
      const L = lit(r), a = (1 - dim * 0.65 * (1 - L));
      if (L > 0) { o2.save(); o2.globalAlpha = L; o2.fillStyle = SIGNAL; o2.beginPath(); o2.roundRect(270, y - 50, 980 * E.cOut(L), 64, 10); o2.fill(); o2.restore(); }
      words(240, y, `${r}`, 40, L > 0.5 ? "#fff" : INK3, { alpha: a, align: "right" });
      if (r <= 10) words(300, y, TOP10[r - 1], 48, L > 0.5 ? "#fff" : INK, { alpha: a, ls: -0.01 });
      else { o2.save(); o2.globalAlpha = a * 0.5; o2.fillStyle = INK3; o2.fillRect(300, y - 18, 220 + rnd(r) * 260, 6); o2.restore(); }
    }
    for (const [r, a, y] of [[2, 93.9, 470], [10, 94.6, 690]] as const) {
      const k = seg(t, a, a + 0.5, E.qOut); if (k <= 0) continue;
      scaled(1340, y - E.cInOut(seg(t, 95.6, 96.5)) * 1300, lerp(2.4, 1, k), () => words(0, 0, `#${r}`, 170, SIGNAL, { alpha: k, ls: -0.04 }));
    }
    const third = swanson.find((b) => !b.rank);
    if (third) words(1345, 830 - E.cInOut(seg(t, 95.6, 96.5)) * 1300, `Not in the top 10: ${third.concept.split(" / ")[0]}`, 30, INK2, { alpha: seg(t, 95.0, 95.3) });
  }
  // 3. the frozen field: 70,285 papers, one dot each, swarm into a block
  if (t > 96.3) {
    const gone = seg(t, 106.0, 106.6);
    // after the swarm, the camera dives into the field until each paper is a disc, then drifts across it
    const z = Math.exp(Math.log(16) * E.cInOut(seg(t, 100.9, 102.7))), fx = 960 + Math.max(0, t - 102.0) * 5, fy = 620 + Math.max(0, t - 102.0) * 1.5;
    if (gone < 1) {
      o2.save(); o2.globalAlpha = (0.75 - 0.4 * seg(t, 101.8, 102.7)) * (1 - gone) * out;
      o2.translate(960, 600); o2.scale(z, z); o2.translate(-fx, -fy);
      if (z < 1.5) {
        const fly = new Path2D(), sit = new Path2D();
        for (let i = 0; i < N_PAPERS; i++) {
          if (t < dotT[i]) continue;
          const [x, y, k] = dotPos(i, t);
          if (k < 1) { const [x0, y0] = dotPos(i, t - 0.025); fly.moveTo(x0, y0); fly.lineTo(x, y); } else sit.rect(x, y, 1.5, 1.5);
        }
        o2.fillStyle = INK; o2.fill(sit); o2.globalAlpha *= 0.45; o2.strokeStyle = SIGNAL; o2.lineWidth = 1.2; o2.stroke(fly);
      } else {
        const hw = 1000 / z, hh = 600 / z, c0 = Math.max(0, Math.floor((fx - hw - BX) / PITCH) - 1), c1 = Math.min(COLS - 1, Math.ceil((fx + hw - BX) / PITCH) + 1);
        const r0 = Math.max(0, Math.floor((fy - hh - BY) / PITCH) - 1), r1 = Math.ceil((fy + hh - BY) / PITCH) + 1, sit = new Path2D(), rad = lerp(0.75, 0.95, seg(z, 1.5, 16, (x) => x));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * COLS + c; if (i >= N_PAPERS) continue; const [x, y] = dotPos(i, 999); sit.moveTo(x + rad, y); sit.arc(x, y, rad, 0, 7); }
        o2.fillStyle = INK; o2.fill(sit);
      }
      o2.restore();
    }
    const hk = seg(t, 96.3, 96.7) * out, band = seg(t, 101.6, 102.2) * (1 - seg(t, 106.0, 106.6)) * out;
    if (band > 0) { o2.save(); o2.globalAlpha = 0.88 * band; o2.fillStyle = "#f7f8fa"; o2.fillRect(0, 130, W, 100); o2.restore(); }
    words(160, 200, "A whole field frozen in 2014", 44, INK, { alpha: hk, ls: -0.01 });
    const n = Math.round(N_PAPERS * seg(t, 96.5, 100.9, (x) => x));
    words(1760, 200, `${n.toLocaleString("en-US")} papers`, 44, SIGNAL, { alpha: hk * (1 - seg(t, 106.0, 106.4)), align: "right" });
  }
  // 4. two topic pairs, one that met by 2019 (linked in blue), one that did not
  if (t > 101.8 && t < 106.8) {
    const k = seg(t, 102.3, 103.0, E.qOut), g = 1 - seg(t, 106.0, 106.6);
    const P = [[560, 620], [880, 620], [1100, 620], [1420, 620]];
    P.forEach(([x, y], i) => { const [sx, sy] = dotPos([1234, 20888, 41777, 63001][i], 200); const px = lerp(sx, x, k), py = lerp(sy, y, k);
      o2.save(); o2.globalAlpha = g; o2.fillStyle = i < 2 ? SIGNAL : INK; o2.beginPath(); o2.arc(px, py, lerp(14, 34, k), 0, 7); o2.fill(); o2.restore(); });
    const m = seg(t, 102.9, 103.6, E.cOut), d = seg(t, 104.2, 104.9, E.cOut);
    o2.save(); o2.globalAlpha = g; o2.strokeStyle = SIGNAL; o2.lineWidth = 8; o2.beginPath(); o2.moveTo(590, 620); o2.lineTo(lerp(590, 850, m), 620); o2.stroke();
    o2.strokeStyle = INK3; o2.lineWidth = 4; o2.setLineDash([10, 12]); o2.beginPath(); o2.moveTo(1130, 620); o2.lineTo(lerp(1130, 1390, d), 620); o2.stroke(); o2.restore();
    if (m >= 1) { const u = ((t - 103.6) * 0.9) % 1; o2.save(); o2.globalAlpha = g * 0.9; o2.fillStyle = SIGNAL; o2.beginPath(); o2.arc(590 + 260 * u, 620, 16, 0, 7); o2.fill(); o2.restore(); }
    o2.save(); o2.fillStyle = "#f7f8fa"; o2.globalAlpha = 0.9 * m * g; o2.beginPath(); o2.roundRect(560, 664, 320, 50, 25); o2.fill(); o2.globalAlpha = 0.9 * d * g; o2.beginPath(); o2.roundRect(1180, 664, 160, 50, 25); o2.fill(); o2.restore();
    words(720, 700, "met in 2015 to 2019", 34, SIGNAL, { alpha: m * g, align: "center" });
    words(1260, 700, "did not", 34, INK2, { alpha: d * g, align: "center" });
  }
  // 5. what a ROC AUC means: 100 such comparisons, the share it gets right; then popularity alone
  if (t > 106.2) {
    const S = 56, G = 10, GX = 680, GY = 300;
    words(GX, 270, "100 comparisons: which pair met?", 30, INK2, { alpha: seg(t, 106.3, 106.7) * out });
    const flip2 = (i: number) => seg(t, 109.6 + ((i % 10) + Math.floor(i / 10)) * 0.045, 109.85 + ((i % 10) + Math.floor(i / 10)) * 0.045);
    for (let i = 0; i < 100; i++) {
      const c = i % 10, r = Math.floor(i / 10), a = 106.4 + (c + r) * 0.06, k = seg(t, a, a + 0.3, E.cOut), f2 = flip2(i);
      if (k <= 0) continue;
      const sy = f2 > 0 && f2 < 1 ? Math.abs(Math.cos(f2 * Math.PI)) : k;
      const pop = f2 >= 0.5, wrong = pop ? WRONG_P.has(i) : WRONG_U.has(i);
      const x = GX + c * (S + G), y = GY + r * (S + G) + (1 - k) * 220;
      const sh = t > 107.6 ? 0.7 * Math.max(0, Math.sin((t - 107.6) * 9 - (c + r) * 0.6)) : 0;
      o2.save(); o2.globalAlpha = out * (wrong ? 0.22 : 1 - sh) * Math.min(1, k * 1.4); o2.fillStyle = wrong ? INK3 : pop ? INK : SIGNAL;
      o2.translate(x + S / 2, y + S / 2); o2.scale(1, sy); o2.beginPath(); o2.roundRect(-S / 2, -S / 2, S, S, 8); o2.fill(); o2.restore();
    }
    const ku = seg(t, 106.5, 108.4, E.cOut), kp = seg(t, 109.7, 110.6, E.cOut);
    words(160, 560, (0.5 + (SB.main - 0.5) * ku).toFixed(3), 150, SIGNAL, { alpha: seg(t, 106.4, 106.7) * out, ls: -0.04 });
    words(166, 616, "Unlinked, ROC AUC", 32, INK, { alpha: seg(t, 106.4, 106.7) * out });
    words(1760, 560, (0.5 + (SB.pa - 0.5) * kp).toFixed(3), 150, INK, { alpha: seg(t, 109.6, 109.9) * out, ls: -0.04, align: "right" });
    words(1754, 616, "Popularity alone", 32, INK, { alpha: seg(t, 109.6, 109.9) * out, align: "right" });
    words(160, 760, "Popularity-matched hard set:", 26, INK2, { alpha: seg(t, 110.1, 110.4) * out });
    words(160, 796, `Unlinked ${SB.hard.toFixed(3)}, vector similarity`, 26, INK2, { alpha: seg(t, 110.1, 110.4) * out });
    words(160, 832, `wins with ${SB.cos.toFixed(3)}.`, 26, INK2, { alpha: seg(t, 110.1, 110.4) * out });
  }
}

async function render(t: number) {
  clear(); gapLine.visible = true; uDot.uBig.value = 1;
  tube1.visible = true; (tube1.material as any).color.copy(SIGNAL_GL); g85.visible = true; g3.visible = false;
  if (t < 11.0) await seg1(t);
  else if (t < 16.4) await screen(t);
  else if (t < 21.0) await segBuild(t);
  else if (t < 36.6) { scene.traverse((o: any) => { if (o.isMesh && o.geometry?.type === "SphereGeometry") o.visible = !o.userData.faintOf; }); await seg2(t); }
  else if (t < 37.2) await screen(t);
  else if (t < 40.0) await segMore(t);
  else if (t < 47.6) await seg3(t);
  else if (t < 56.4) await seg4(t);
  else if (t < 66.4) await segVerdict(t);
  else if (t < BREAK) await screen(t);
  else { const u = pmap(t); if (u < 105.8) { await seg6(u); if (PROOF2) proof2(t); } else await segLogo(u); }
  captionAt(t);
}
(window as any).render = render;
(window as any).DUR = END_FILM;
(window as any).still = async (name: string) => { await STILLS[name](); return true; };
(window as any).W = W; (window as any).H = H;
(window as any).ready = Promise.resolve(true);
