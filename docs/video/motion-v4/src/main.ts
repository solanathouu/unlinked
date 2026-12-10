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
for (const e of trace.events) {
  if (e.type === "plan") model.plan(e.literatures.map((l: any) => ({ label: l.label, why: l.why })));
  if (e.type === "fetch:page") model.addWorks(e.lit, e.works);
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

const STILLS: Record<string, () => Promise<void>> = {
  // 1. Inside the graph: the camera low among the Raynaud works, the blue path rising over it to Blood Viscosity
  async inside() {
    clear(); faint(0);
    const pos = rayMid.clone().addScaledVector(across, -6.5).addScaledVector(side, 4.2).add(new THREE.Vector3(0, 0.2, 0));
    const look = rayMid.clone().lerp(B, 0.62).addScaledVector(across, 1.5).add(new THREE.Vector3(0, -0.7, 0));
    camera.position.copy(pos); camera.lookAt(look); camera.updateMatrixWorld();
    const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const k = pos.distanceTo(B) / 12; // world height per screen size, so the labels read at 1080p
    place(typePlane([
      { text: "Blood Viscosity", px: 120, w: 600, color: SIGNAL, ls: -0.02 },
      { text: "2 works with Fish oil, 9 with Raynaud's syndrome", px: 62, color: INK2, gap: 1.2 },
    ], 0.95 * k), B.clone().addScaledVector(camRight, 0.35 * k).add(new THREE.Vector3(0, 0.5 * k, 0)));
    const rA = v3(model.layout.anchor(1)), fA = v3(model.layout.anchor(0));
    place(typePlane([{ text: "Raynaud's syndrome", px: 80, w: 500, color: INK, ls: -0.01 }], 0.42 * pos.distanceTo(rA) / 12), rA);
    place(typePlane([{ text: "Fish oil", px: 80, w: 500, color: INK, ls: -0.01 }], 0.42 * pos.distanceTo(fA) / 12), fA);
    shoot(pos, look, pos.distanceTo(rayMid) + 1.5, 0.07, 40);
    faint(0.22);
    caption("Then they query it in Cypher, write, and check.");
  },
  // 2. The word in space: the bridge's name, huge, standing on its node; the path runs through it
  async word() {
    clear();
    const word = typePlane([{ text: "Blood Viscosity", px: 300, w: 500, color: SIGNAL, ls: -0.05, gap: 1.02 }], 2.2, "center");
    place(word, B.clone().add(new THREE.Vector3(0, 2.1, 0)));
    const line = typePlane([
      { text: "2 works with Fish oil, 9 with Raynaud's syndrome", px: 60, color: INK2, ls: -0.01, gap: 1.3 },
    ], 0.95, "center");
    place(line, B.clone().add(new THREE.Vector3(0, 0.66, 0)));
    for (const [id, m] of pathObjs) if (id !== L1.path.pathId) (m.material as any).opacity = 0;
    const pos = B.clone().addScaledVector(side, 20.5).add(new THREE.Vector3(0, 0.9, 0)).addScaledVector(across, 0.3);
    shoot(pos, B.clone().add(new THREE.Vector3(0, -0.15, 0)), pos.distanceTo(B), 0.07, 38);
    for (const [id, m] of pathObjs) if (id !== L1.path.pathId) (m.material as any).opacity = 0.22;
    caption("Blood viscosity: one of the bridges Swanson published.");
  },
  // 3. The site's own panels floating in the graph: the answer, then the Cypher log behind it
  async panels() {
    clear(); faint(0);
    // the query log of the run, typeset from the trace itself (the same rows "Show more" lists): query, agent, rows, time
    const starts = trace.events.filter((e) => e.type === "query:start"), rows = new Map(trace.events.filter((e) => e.type === "query:rows").map((e) => [e.id, e]));
    const list = starts.slice(0, 7).map((q) => ({ name: q.name, agent: q.agent, n: rows.get(q.id)?.rows.length ?? 0, ms: Math.round(rows.get(q.id)?.ms ?? 0) }));
    const cv = document.createElement("canvas"), c = cv.getContext("2d")!; cv.width = 2200; cv.height = 1240;
    c.fillStyle = "#ffffff"; c.beginPath(); c.roundRect(0, 0, cv.width, cv.height, 44); c.fill();
    c.strokeStyle = "rgba(34,37,46,0.10)"; c.lineWidth = 3; c.stroke();
    const X = [110, 1240, 1700, 2090], top = 210, lh = 132;
    c.font = FONT(64, 500); c.fillStyle = INK; c.textBaseline = "alphabetic"; c.letterSpacing = "-0.6px"; c.fillText("Cypher run on the graph", X[0], 140);
    c.font = FONT(40, 500); c.fillStyle = INK3; c.letterSpacing = "0px";
    c.textAlign = "left"; c.fillText("Query", X[0], top + 30); c.fillText("Agent", X[1], top + 30);
    c.textAlign = "right"; c.fillText("Rows", X[2], top + 30); c.fillText("Time", X[3], top + 30);
    list.forEach((r, i) => {
      const y = top + 60 + (i + 1) * lh - 40, fade = Math.max(0, 1 - Math.max(0, i - 4) * 0.42);
      c.globalAlpha = fade;
      c.strokeStyle = "rgba(34,37,46,0.08)"; c.lineWidth = 2; c.beginPath(); c.moveTo(X[0], y - lh + 40); c.lineTo(X[3], y - lh + 40); c.stroke();
      c.textAlign = "left"; c.font = "500 54px Menlo, ui-monospace, monospace"; c.fillStyle = i === 0 ? SIGNAL : INK; c.fillText(r.name, X[0], y);
      c.font = FONT(50, 500); c.fillStyle = INK2; c.fillText(r.agent, X[1], y);
      c.textAlign = "right"; c.fillStyle = INK; c.fillText(String(r.n), X[2], y); c.fillStyle = INK2; c.fillText(`${r.ms} ms`, X[3], y);
      c.globalAlpha = 1;
    });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const w = 5.6, h = w * cv.height / cv.width;
    const grp = new THREE.Group();
    const sc = document.createElement("canvas"); sc.width = 512; sc.height = Math.round(512 * h / w); const s2 = sc.getContext("2d")!;
    s2.filter = "blur(22px)"; s2.fillStyle = "rgba(20,24,60,0.16)"; s2.beginPath(); s2.roundRect(50, 70, 412, sc.height - 110, 20); s2.fill();
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.14, h * 1.14), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.position.set(0, -h * 0.04, -0.05);
    grp.add(shadow, new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
    const centre = rayMid.clone().lerp(fishMid, 0.5).add(new THREE.Vector3(0, 0.6, 0));
    const pos = centre.clone().addScaledVector(side, 12).add(new THREE.Vector3(0, 0.6, 0));
    const toCam = pos.clone().sub(centre).normalize();
    place(grp, centre.clone().addScaledVector(toCam, 4.6).add(new THREE.Vector3(0, -0.15, 0)));
    shoot(pos, centre.clone().addScaledVector(toCam, 4.6).add(new THREE.Vector3(0, -0.55, 0)), pos.distanceTo(centre) - 4.6, 0.06, 36);
    faint(0.22);
    caption("Nothing is hidden: every query, the rows it returned, its timing.");
  },
};
(window as any).still = async (name: string) => { await STILLS[name](); return true; };
(window as any).W = W; (window as any).H = H;
(window as any).ready = Promise.resolve(true);
