// Unlinked, film v4: motion design rendered from the product's own graph. The works, their places, the paths and
// their counts come from a recorded run (data/traces/fish-oil-raynaud-1985) laid out by the site's own code
// (web/src/graph3d/model.ts and layout.ts), so every dot is a real OpenAlex work at the spot the site draws it.
// The camera, the depth of field and the type are the film's. UI panels are screenshots of the live site.
// Step 1: style frames only (window.still(name)); step 2 adds render(t) on the voice-over timeline.
import * as THREE from "three";
import { GraphModel, type PathGeo } from "../../../../web/src/graph3d/model.ts";
import { dotSize, inkOf, type V3 } from "../../../../web/src/graph3d/layout.ts";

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
uniform float uScale, uFocus, uAperture, uFar;
attribute float aSize; attribute vec3 aCol;
varying vec3 vCol; varying float vSharp, vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(0.05, -mv.z);
  float px = aSize * uScale / d;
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
const uDot = { uScale: { value: 1 }, uFocus: { value: 10 }, uAperture: { value: 0.0 }, uFar: { value: 80 } };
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
  o2.save(); o2.font = FONT(30, 500); o2.letterSpacing = "-0.3px"; o2.textAlign = "center"; o2.textBaseline = "alphabetic";
  o2.lineJoin = "round"; o2.lineWidth = 10; o2.strokeStyle = "rgba(247,248,250,0.92)"; o2.strokeText(text, W / 2, H - 64);
  o2.fillStyle = INK2; o2.fillText(text, W / 2, H - 64); o2.restore();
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
  const parts = text.match(/[^,.:;]+[,.:;]?\s*/g)!.map((x) => x.trim());
  const chunks: string[] = []; for (const p of parts) { const last = chunks[chunks.length - 1]; if (last && (last + " " + p).length <= 58) chunks[chunks.length - 1] = last + " " + p; else chunks.push(p); }
  const total = chunks.reduce((n, c) => n + c.length, 0); let acc = 0;
  for (const c of chunks) { const a = t0 + speech * acc / total; acc += c.length; CAPS.push({ a, b: t0 + speech * acc / total + 0.15, s: c }); }
}
addLine(15.7, 12.37, "They fetch the literature from OpenAlex and build a graph in Relate, Neo4j's graph database, running right here in the browser tab. Then they query it in Cypher, write, and check.");
addLine(29.2, 7.24, "Blood viscosity: one of the bridges Swanson published. Unlinked offers it as a hypothesis, not a fact.");
function captionAt(t: number) { const c = CAPS.find((x) => t >= x.a && t < x.b); if (c) caption(c.s); }

function poseAt(t: number): Pose {
  let pose: Pose;
  if (t < 22.6) pose = mix(P_card, P_back, seg(t, 21.35, 22.6));
  else if (t < 27.8) pose = mix(P_back, P_inside, seg(t, 22.6, 27.8));
  else if (t < 29.8) pose = mix(P_inside, P_word, seg(t, 28.0, 29.8));
  else pose = { ...P_word, pos: lerpV(P_word.pos, B, (t - 29.8) * 0.012) };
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

async function render(t: number) {
  clear();
  const pose = poseAt(t);
  setCam(pose);
  const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);

  // ---- the page as a card in the graph, then the camera goes through it
  if (t < 23.7) {
    const frame = await takeTex("fish", 12.0 + (t - 21));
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
  tube1.geometry.setDrawRange(0, Math.floor(tubeCount * seg(t, 24.5, 25.9, E.cOut) / 3) * 3);
  const others = [...pathObjs.entries()].filter(([id]) => id !== L1.path.pathId);
  others.forEach(([id, m], i) => { const k = seg(t, 25.0 + i * 0.45, 25.6 + i * 0.45, E.cOut) * (1 - seg(t, 28.0, 28.8)); (m.material as any).opacity = 0.2 * k; });
  scene.traverse((o: any) => { if (o.userData.faintOf) o.visible = t > 25.2 && t < 28.6; });
  const node1 = [...scene.children].find((o: any) => o.isMesh && o.geometry?.type === "SphereGeometry" && !o.userData.faintOf && o.position.distanceTo(B) < 1e-6) as any;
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

  // ---- overlay: query names as the analyst runs them (the trace's 10 queries), then the titles of the works
  const qk = seg(t, 24.6, 26.6, (x) => x);
  if (t > 24.5 && t < 28.2) {
    const shown = Math.min(queries.length, Math.floor(qk * queries.length) + 1);
    o2.save(); o2.textBaseline = "alphabetic";
    for (let i = Math.max(0, shown - 4); i < shown; i++) {
      const q = queries[i], age = shown - 1 - i, y = 132 + (3 - age) * 0 + age * -0 + (i - Math.max(0, shown - 4)) * 40;
      o2.globalAlpha = (1 - age * 0.24) * (1 - seg(t, 27.6, 28.2));
      o2.font = "500 24px Menlo, ui-monospace, monospace"; o2.fillStyle = i === 0 ? SIGNAL : INK; o2.fillText(q.name, 120, y);
      o2.font = FONT(22, 500); o2.fillStyle = INK3; o2.fillText(`${q.n} rows    ${q.ms} ms`, 470, y);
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
      nameTag(s2[0] + 28, s2[1] + 6, `${tt.year}  ${ttl}`, null, { size: 22, color: INK2 }); o2.restore();
    });
  }
  // ---- the bridge written with its papers, flowing along the path
  if (t > 29.3 && t < 34.0) {
    const pts = pathScreen(L1), line = evTitles(L1).map((x) => `${x.year}  ${x.title.replace(/\.$/, "")}`).join("      ");
    textAlong(pts, line, `500 20px Switzer`, SIGNAL, 40 - (t - 29.3) * 70, 12, b ? [b[0], b[1], 22] : undefined, seg(t, 29.3, 29.9) * (1 - seg(t, 33.4, 33.9)));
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
  captionAt(t);
}
(window as any).render = render;
(window as any).DUR = 112.24;
(window as any).still = async (name: string) => { await STILLS[name](); return true; };
(window as any).W = W; (window as any).H = H;
(window as any).ready = Promise.resolve(true);
