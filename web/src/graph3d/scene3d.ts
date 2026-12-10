// The 3D literature graph (three.js): one ink dot per fetched work, multiply-blended on paper like a riso
// print, one cluster per literature; dotted violet paths from a literature's evidence works through the
// bridge concept to the other literature; solid once the critic verifies them, grey and broken when struck.
// Everything is driven by AgentEvents through the GraphView interface; nothing here invents data.
import * as THREE from "three";
import type { LeadPath, WorkDot } from "../agent/events.ts";
import { Labels } from "./labels.ts";
import { dotSize, inkOf, mean, mid, dist, THEME, type V3 } from "./layout.ts";
import { bridgeCounts, GraphModel, type GraphView, type PathGeo, type PathState } from "./model.ts";

const BG = 0xf3eee2;
const VIOLET: V3 = THEME.path ?? [0.36, 0.16, 0.58];
const GREY: V3 = THEME.grey ?? [0.58, 0.56, 0.53];

let DOT_VERT = `
attribute vec3 from; attribute float moveAt; attribute float birth; attribute float size; attribute vec3 color; attribute float hot;
uniform float uTime; uniform float uScale; uniform float uFogNear; uniform float uFogFar;
varying vec3 vColor; varying float vSeed; varying float vFog;
void main() {
  float age = uTime - birth;
  float k = clamp(age / 0.45, 0.0, 1.0);
  float pop = 1.0 + 0.6 * sin(3.14159 * k) * (1.0 - k);
  float m = clamp((uTime - moveAt) / 0.9, 0.0, 1.0); m = 1.0 - pow(1.0 - m, 3.0);
  vec3 p = mix(from, position, m);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // depth: far dots print smaller and lighter, their ink fading toward the paper (not toward black)
  float fog = clamp((-mv.z - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  float s = size * (1.0 + 0.9 * hot) * (1.15 - 0.4 * fog);
  gl_PointSize = age < 0.0 ? 0.0 : min(s * k * pop * uScale * (260.0 / -mv.z), 18.0 * uScale);
  vFog = 0.55 * fog * (1.0 - hot);
  vColor = color; vSeed = fract(sin(dot(position.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_Position = projectionMatrix * mv;
}`;

// ink coverage: a solid dot with a grainy, slightly uneven edge, like a riso halftone cell
let FRAG = `
varying vec3 vColor; varying float vSeed; varying float vFog;
void main() {
  vec2 p = gl_PointCoord - 0.5; float r = length(p);
  float edge = 0.5 - 0.06 * vSeed;
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float cov = smoothstep(edge, edge - 0.08, r) * (0.82 + 0.18 * grain);
  if (cov < 0.02) discard;
  vec3 ink = mix(vColor, vec3(1.0), vFog);
  gl_FragColor = vec4(mix(vec3(1.0), ink, cov), 1.0);
}`;

// kind 0: the path curve; 1: thin threads from evidence works; 2: the bridge node.
// uState 0: found (dotted), 1: verified (solid), 2: struck (grey, dashed).
// Motion carries the meaning: a found path draws itself in from A to C; when the critic verifies it, a
// wave of ink runs along it once, then ink keeps flowing A -> bridge -> C; a struck path goes grey and still.
const PATH_VERT = `
attribute float order; attribute float idx; attribute float base; attribute float kind;
uniform float uTime; uniform float uScale; uniform float uStart; uniform float uState; uniform float uStateAt; uniform float uFocus; uniform float uSeed; uniform float uDim;
uniform vec3 uCol; uniform vec3 uGrey; uniform float uFogNear; uniform float uFogFar;
varying vec3 vColor; varying float vSeed; varying float vFog; varying float vKind; varying float vRing;
void main() {
  float prog = clamp((uTime - uStart) / 1.1, 0.0, 1.0);
  bool on = order <= prog;
  float s = base;
  float st = uTime >= uStateAt ? uState : 0.0;
  float since = uTime - uStateAt;
  vRing = 0.0;
  if (kind < 0.5) {
    if (st < 0.5) on = on && mod(idx, 2.0) < 0.5;
    else if (st < 1.5) {
      // the critic's wave (once), then a steady flow of ink from A through the bridge to C
      float wave = 1.0 - smoothstep(0.0, 0.09, abs(order - since * 1.25));
      float ph = fract(order * 2.0 - uTime * 0.32 + uSeed);
      float flow = smoothstep(0.86, 0.97, ph) * (1.0 - smoothstep(0.97, 1.0, ph));
      s *= 1.0 + 1.0 * wave + 0.75 * flow * (0.5 + 0.5 * uFocus);
    }
    else on = on && mod(floor(idx / 6.0), 2.0) < 0.5;
    // the head of a path being drawn
    s *= 1.0 + 0.5 * (1.0 - smoothstep(0.0, 0.05, prog - order)) * step(order, prog) * (1.0 - step(1.0, prog));
  } else if (kind < 1.5) {
    on = on && prog >= 1.0 && mod(idx, 2.0) < 0.5 && st < 1.5; // kept once verified, dropped when struck
  } else {
    // the bridge concept: a ring around a core, breathing until the critic rules, a pop when verified
    on = prog >= 0.5;
    float pop = st > 0.5 && st < 1.5 ? 1.0 + 0.9 * exp(-max(0.0, since) * 3.0) * step(0.0, since) : 1.0;
    s *= (st < 0.5 ? 1.0 + 0.12 * sin(uTime * 3.2 + uSeed * 6.28) : 1.0) * pop * clamp((prog - 0.5) * 6.0, 0.0, 1.0);
    vRing = st > 1.5 ? 0.5 : 1.0;
  }
  s *= (1.0 + 0.3 * uFocus) * (1.0 - 0.3 * uDim);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float cap = kind > 1.5 ? 60.0 : 30.0;
  gl_PointSize = on ? min(s * uScale * (260.0 / -mv.z), cap * uScale) : 0.0;
  // another path in focus: this one steps back toward the paper
  vFog = max(0.4 * (1.0 - uFocus) * clamp((-mv.z - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0), 0.62 * uDim);
  vColor = st > 1.5 ? uGrey : uCol; vSeed = 0.5; vKind = kind;
  gl_Position = projectionMatrix * mv;
}`;

// the path's ink; the bridge node prints as a solid core inside a ring (a registration mark)
let PATH_FRAG = `
varying vec3 vColor; varying float vSeed; varying float vFog; varying float vKind; varying float vRing;
void main() {
  vec2 p = gl_PointCoord - 0.5; float r = length(p);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float cov;
  if (vKind > 1.5) {
    float core = smoothstep(0.25, 0.21, r);
    float ring = smoothstep(0.035, 0.0, abs(r - 0.42)) * vRing;
    cov = max(core, ring) * (0.86 + 0.14 * grain);
  } else {
    cov = smoothstep(0.47, 0.39, r) * (0.82 + 0.18 * grain);
  }
  if (cov < 0.02) discard;
  vec3 ink = mix(vColor, vec3(1.0), vFog);
  gl_FragColor = vec4(mix(vec3(1.0), ink, cov), 1.0);
}`;

// the ground: a faint halftone grid on a plane under the graph; its perspective gives the scene its depth
const GROUND_VERT = `
uniform float uScale; uniform float uR; uniform float uSize;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vA = 1.0 - smoothstep(uR * 0.5, uR, length(position.xz));
  gl_PointSize = vA <= 0.0 ? 0.0 : min(uSize * uScale * (260.0 / -mv.z), 10.0 * uScale);
  gl_Position = projectionMatrix * mv;
}`;
let GROUND_FRAG = `
uniform vec3 uInk; uniform float uCov;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float cov = smoothstep(0.5, 0.3, r) * vA * uCov;
  if (cov < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0), uInk, cov), 1.0);
}`;

if (THEME.dark || THEME.soft) {
  const dark = (src: string) => !THEME.dark ? src : src
    .replaceAll("mix(vColor, vec3(1.0), vFog)", "mix(vColor, vec3(0.0), vFog)")
    .replaceAll("mix(vec3(1.0), ink, cov)", "ink * cov")
    .replaceAll("mix(vec3(1.0), uInk, cov)", "uInk * cov");
  const soft = (src: string) => !THEME.soft ? src : src
    .replace("smoothstep(edge, edge - 0.08, r) * (0.82 + 0.18 * grain)", "pow(smoothstep(0.5, 0.0, r), 1.4) * 1.15")
    .replace("smoothstep(0.47, 0.39, r) * (0.82 + 0.18 * grain)", "pow(smoothstep(0.5, 0.05, r), 1.2)");
  if (THEME.soft) DOT_VERT = DOT_VERT.replace("vFog = 0.55 * fog", "vFog = 0.22 * fog");
  FRAG = soft(dark(FRAG)); PATH_FRAG = soft(dark(PATH_FRAG)); GROUND_FRAG = dark(GROUND_FRAG);
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

type Cam = { target: V3; dist: number; height: number; ang: number };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

class Dots {
  cap = 0; count = 0;
  geo = new THREE.BufferGeometry();
  points: any;
  private a: Record<string, Float32Array> = {};
  private idx = new Map<string, number[]>();
  private lit: number[] = [];
  private static SIZES: Record<string, number> = { position: 3, from: 3, moveAt: 1, color: 3, birth: 1, size: 1, hot: 1 };

  constructor(mat: any) {
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.grow(4096);
  }

  private grow(cap: number) {
    for (const [k, n] of Object.entries(Dots.SIZES)) {
      const next = new Float32Array(cap * n);
      if (this.a[k]) next.set(this.a[k]);
      this.a[k] = next;
      this.geo.setAttribute(k, new THREE.BufferAttribute(next, n));
    }
    this.cap = cap;
  }

  push(id: string, lit: number, pos: V3, ink: V3, birth: number) {
    if (this.count >= this.cap) this.grow(this.cap * 2);
    const i = this.count++;
    this.a.position.set(pos, i * 3);
    this.a.from.set(pos, i * 3);
    this.a.moveAt[i] = 0;
    this.a.color.set(ink, i * 3);
    this.a.birth[i] = birth;
    this.a.size[i] = dotSize(id);
    this.a.hot[i] = 0;
    this.lit[i] = lit;
    const l = this.idx.get(id);
    if (l) l.push(i); else this.idx.set(id, [i]);
  }

  move(id: string, pos: V3, at: number) {
    for (const i of this.idx.get(id) ?? []) {
      this.a.from.set(this.a.position.subarray(i * 3, i * 3 + 3), i * 3);
      this.a.position.set(pos, i * 3);
      this.a.moveAt[i] = at;
    }
  }

  /** A literature with few works prints its dots larger, so a small field reads as clearly as a large one
   *  (dot size carries no data: it comes from a hash of the id). */
  boost(perLit: number[]) {
    const k = perLit.map((n) => 1 + 0.75 * (1 - Math.min(1, n / 900)));
    for (const [id, l] of this.idx) for (const i of l) this.a.size[i] = dotSize(id) * (k[this.lit[i]] ?? 1);
  }

  hot(heat: Map<string, number>) {
    this.a.hot.fill(0);
    for (const [id, h] of heat) for (const i of this.idx.get(id) ?? []) this.a.hot[i] = h;
  }

  flush() {
    for (const k of Object.keys(Dots.SIZES)) this.geo.getAttribute(k).needsUpdate = true;
    this.geo.setDrawRange(0, this.count);
  }

  clear() { this.count = 0; this.idx.clear(); this.lit = []; this.geo.setDrawRange(0, 0); }
}

export function makeScene(canvas: HTMLCanvasElement, overlay: HTMLElement, opts: { capture: boolean }): GraphView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: opts.capture });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(THEME.bg ?? BG, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const model = new GraphModel();
  const labels = new Labels(overlay);

  const multiply = THEME.dark ? { blending: THREE.AdditiveBlending } : { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor };
  const uTime = { value: 0 }, uScale = { value: 1 }, uFogNear = { value: 10 }, uFogFar = { value: 40 };
  const dotMat = new THREE.ShaderMaterial({ uniforms: { uTime, uScale, uFogNear, uFogFar }, vertexShader: DOT_VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply });
  const dots = new Dots(dotMat);
  const GROUND = -7.5;
  const uR = { value: 30 };
  const gridGeo = new THREE.BufferGeometry();
  const grid = new THREE.Points(gridGeo, new THREE.ShaderMaterial({ uniforms: { uScale, uR, uSize: { value: 0.23 }, uInk: { value: new THREE.Vector3(...(THEME.grid ?? [0.42, 0.45, 0.6])) }, uCov: { value: THEME.grid === null ? 0 : 0.5 } }, vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply }));
  grid.frustumCulled = false;
  /** The halftone grid under the graph, sized to the layout. */
  const buildGrid = () => {
    const R = Math.max(model.layout.extent(), 10) * 1.6, step = 0.9, pos: number[] = [];
    for (let x = -R; x <= R; x += step) for (let z = -R; z <= R; z += step) if (Math.hypot(x, z) < R) pos.push(x, GROUND, z);
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    uR.value = R;
  };
  /** Dotted marks: each literature's plate (a ring just under its cluster, drawn as soon as the planner names
   *  the literature, so the space is laid out before the works arrive) and the gap line between two literatures. */
  const marks: any[] = [];
  function mark(pts: number[], ink: V3, size: number, cov: number) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const o = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: { uScale, uR, uSize: { value: size }, uInk: { value: new THREE.Vector3(...ink) }, uCov: { value: cov } }, vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply }));
    o.frustumCulled = false;
    o.renderOrder = 1;
    scene.add(o);
    marks.push(o);
    return o;
  }
  function plates() {
    model.labels.forEach((_, i) => {
      const c = model.layout.clusterMid(i), pts: number[] = [];
      for (let k = 0; k < 160; k++) if (k % 4 < 2) { const a = (k / 160) * Math.PI * 2; pts.push(c[0] + Math.cos(a) * 2.8, c[1] - 2.1, c[2] + Math.sin(a) * 2.8); }
      mark(pts, inkOf(i), 0.42, 0.55);
    });
  }
  grid.renderOrder = 0; dots.points.renderOrder = 2;
  scene.add(grid, dots.points);
  const pathObjs = new Map<string, { obj: any; u: Record<string, { value: any }> }>();

  // clock: seconds since start, plus a skew that settle() uses to jump past every animation
  const t0 = performance.now();
  let skew = 0;
  const now = () => (performance.now() - t0) / 1000 + skew;

  // camera: an orbit around a target, tweened between the overview and a path. On top of the tween, while
  // nobody drags: a slow orbit (overview) or a gentle sway (a path in focus), a slight rise and fall, and a
  // dolly-in as the works arrive. None of it under prefers-reduced-motion.
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const HALF_FOV = (42 / 2) * Math.PI / 180;
  const CENTRE: V3 = [0, THEME.lookY ?? 0.5, 0];
  let insetR = 0, insetB = 0, insetT = 0, W = 1, H = 1;
  /** The virtual frame the canvas is cut from, so the camera axis falls in the middle of the uncovered part. */
  const fullH = () => H + Math.abs(insetB - insetT);
  const overview = (ang = 0.4 + Math.PI / Math.max(model.labels.length, 1), target: V3 = CENTRE): Cam => {
    const e = Math.max(model.layout.extent(), 10);
    // step back when an overlay covers part of the canvas (the graph then centres in the rest)
    // and on a narrow canvas (a phone), where the ring would not fit across
    const k = Math.min(1.8, W / Math.max(1, W - insetR)) * Math.max(1, 1.4 / Math.max(0.5, (W - insetR) / Math.max(1, H - insetT)));
    const n = THEME.near ?? 1;
    return { target, dist: e * 1.95 * k * n, height: e * 1.15 * k * n, ang };
  };
  let camFrom: Cam = overview(), camGoal: Cam = overview(), camAt = -10, camDur = 1.6;
  let spin = 0, lastDrag = -10, elev = 1, orbPh = 0;
  let idle = 0, free = 1, swayPh = 0, zoom = 1;
  let focused: string | null = null, hovered: string | null = null;
  const camNow = (): Cam => {
    const f = ease((now() - camAt) / camDur);
    return {
      target: lerp3(camFrom.target, camGoal.target, f), dist: camFrom.dist + (camGoal.dist - camFrom.dist) * f,
      height: camFrom.height + (camGoal.height - camFrom.height) * f, ang: camFrom.ang + wrap(camGoal.ang - camFrom.ang) * f,
    };
  };
  const flyTo = (c: Cam, dur = 1.6) => { camFrom = camNow(); camFrom.ang += spin; spin = 0; camGoal = c; camAt = now(); camDur = dur; };
  const curAng = () => camNow().ang + spin;
  /** How far in the camera has come: 0 with no works, toward 1 as the clusters fill. */
  const zoomGoal = () => (focused ? 1 : 1.3 - 0.3 * (1 - Math.exp(-model.works.size / (Math.max(1, model.labels.length) * 350))));
  /** The side of a path, seen from outside the ring. */
  const broadside = (g: PathGeo) => {
    const c = mean([g.start, g.bridge, g.end]);
    const a = Math.atan2(g.end[2] - g.start[2], g.end[0] - g.start[0]) + Math.PI / 2;
    // two literatures: the side the camera is already on (the clusters never swap sides on a click);
    // more: the side outside the ring, so no other cluster stands in front
    if (model.labels.length <= 2) return Math.abs(wrap(a - curAng())) <= Math.abs(wrap(a + Math.PI - curAng())) ? a : a + Math.PI;
    return Math.cos(a) * c[0] + Math.sin(a) * c[2] < 0 ? a + Math.PI : a;
  };
  /** Near a heading, the angle that shows the lit paths broadside while keeping the clusters apart on
   *  screen (several paths can light within a second: each call starts from the same heading, so the
   *  turns do not add up). */
  function bestAngle(from: number): number {
    const L = model.layout, cs = model.labels.map((_, i) => L.clusterMid(i)), ps = [...model.paths.values()];
    let best = from, top = -Infinity;
    for (let k = -12; k <= 12; k++) {
      const a = from + k * 0.05, rx = -Math.sin(a), rz = Math.cos(a); // the screen's horizontal axis
      let side = 0;
      for (const g of ps) { const dx = g.end[0] - g.start[0], dz = g.end[2] - g.start[2]; side += Math.abs(dx * rx + dz * rz) / Math.max(1e-6, Math.hypot(dx, dz)); }
      let apart = 1;
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) apart = Math.min(apart, Math.abs((cs[i][0] - cs[j][0]) * rx + (cs[i][2] - cs[j][2]) * rz) / (L.radius * 0.8));
      const score = side / Math.max(1, ps.length) + 0.8 * apart - 0.25 * Math.abs(k * 0.05);
      if (score > top) { top = score; best = a; }
    }
    return best;
  }
  function resize() {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    renderer.setSize(W, H, false);
    camera.aspect = (W + insetR) / fullH();
    camera.setViewOffset(W + insetR, fullH(), insetR, Math.max(0, insetB - insetT), W, H);
    labels.bounds = { left: 0, top: insetT, right: W - insetR, bottom: H };
    camera.updateProjectionMatrix();
    uScale.value = H / 520;
  }

  // drag to orbit
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; lastDrag = now(); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e: PointerEvent) => {
    if (!drag) return;
    spin += (e.clientX - drag.x) * 0.006;
    elev = Math.min(2.2, Math.max(0.15, elev - (e.clientY - drag.y) * 0.006));
    drag = { x: e.clientX, y: e.clientY };
    lastDrag = now();
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  const v = new THREE.Vector3();
  let last = now();
  /** Capture mode only (the video's frame-by-frame camera flight): a fixed camera and a fixed clock. */
  let camOverride: { pos: V3; look: V3 } | null = null, timeOverride: number | null = null, flyT0: number | null = null;
  let pinned: HTMLImageElement | null = null;
  function frame() {
    const t = timeOverride ?? now();
    const dt = Math.min(0.1, t - last); last = t;
    // idle resumes 3 s after the last drag, easing in; orbit in the overview, sway around a path in focus
    const ease1 = (x: number, goal: number, tau: number) => x + (goal - x) * (1 - Math.exp(-dt / tau));
    idle = ease1(idle, !still && !drag && t - lastDrag > 3 ? 1 : 0, 1.2);
    free = ease1(free, focused ? 0 : 1, 0.8);
    zoom = ease1(zoom, zoomGoal(), 1.6);
    // the idle motion swings to and fro instead of turning round, so each literature keeps its side of the screen
    orbPh += dt * 0.24 * idle * free;
    swayPh += dt * 0.38;
    uTime.value = t;
    const c = camNow();
    const a = c.ang + spin + 0.5 * Math.sin(orbPh) + 0.2 * idle * (1 - free) * Math.sin(swayPh);
    const z = zoom, rise = 1 + 0.08 * idle * Math.sin(t * 0.27);
    const look = camOverride?.look ?? c.target;
    if (camOverride) camera.position.set(...camOverride.pos);
    else camera.position.set(c.target[0] + Math.cos(a) * c.dist * z, c.target[1] + c.height * elev * z * rise, c.target[2] + Math.sin(a) * c.dist * z);
    camera.lookAt(look[0], look[1], look[2]);
    // fog band: from just in front of the graph to just behind it
    const e = Math.max(model.layout.extent(), 10), cd = camera.position.distanceTo(v.set(look[0], look[1], look[2]));
    uFogNear.value = cd - e * 0.4; uFogFar.value = cd + e * 1.0;
    renderer.render(scene, camera);
    labels.place((at) => {
      v.set(at[0], at[1], at[2]).project(camera);
      if (v.z > 1) return null;
      return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H];
    }, t, true, opts.capture ? 60 : 6);
  }

  let raf = 0;
  const loop = () => { frame(); raf = requestAnimationFrame(loop); };
  if (!opts.capture) raf = requestAnimationFrame(loop);
  new ResizeObserver(() => { resize(); if (opts.capture) frame(); }).observe(canvas);
  resize();

  function buildPath(g: PathGeo, start: number) {
    const old = pathObjs.get(g.path.pathId);
    if (old) { scene.remove(old.obj); old.obj.geometry.dispose(); }
    const p = (x: V3) => new THREE.Vector3(x[0], x[1], x[2]);
    const curve = new THREE.CatmullRomCurve3([p(g.start), p(g.bridge), p(g.end)]);
    const n = Math.round(Math.min(700, Math.max(90, curve.getLength() / 0.075)));
    const pos: number[] = [], order: number[] = [], idx: number[] = [], base: number[] = [], kind: number[] = [];
    for (let i = 0; i <= n; i++) {
      const q = curve.getPoint(i / n);
      pos.push(q.x, q.y, q.z); order.push(i / n); idx.push(i); base.push(0.42); kind.push(0);
    }
    // a concordance's other spokes: from its bridge to each further literature, drawn with the second half
    for (const e of g.more) {
      const lift: V3 = [(g.bridge[0] + e[0]) / 2, Math.max(g.bridge[1], e[1]) + 0.6, (g.bridge[2] + e[2]) / 2];
      const spoke = new THREE.CatmullRomCurve3([p(g.bridge), p(lift), p(e)]);
      const m = Math.round(Math.min(400, Math.max(50, spoke.getLength() / 0.075)));
      for (let i = 0; i <= m; i++) { const q = spoke.getPoint(i / m); pos.push(q.x, q.y, q.z); order.push(0.5 + 0.5 * i / m); idx.push(i); base.push(0.42); kind.push(0); }
    }
    // threads from fetched evidence works to the end of the path they support (at most 8 per side)
    const threads = (ev: V3[], to: V3) => ev.slice(0, 8).forEach((w) => {
      const m = Math.max(4, Math.round(dist(w, to) / 0.16));
      for (let i = 0; i <= m; i++) { const q = lerp3(w, to, i / m); pos.push(...q); order.push(1); idx.push(i); base.push(0.3); kind.push(1); }
    });
    threads(g.evFrom, g.start);
    threads(g.evTo, g.end);
    pos.push(...g.bridge); order.push(0.5); idx.push(0); base.push(3.4); kind.push(2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("order", new THREE.Float32BufferAttribute(order, 1));
    geo.setAttribute("idx", new THREE.Float32BufferAttribute(idx, 1));
    geo.setAttribute("base", new THREE.Float32BufferAttribute(base, 1));
    geo.setAttribute("kind", new THREE.Float32BufferAttribute(kind, 1));
    const u = {
      uTime, uScale, uFogNear, uFogFar, uStart: { value: start }, uState: { value: stateNum(g.state) }, uStateAt: { value: start }, uFocus: { value: 0 }, uDim: { value: 0 }, uSeed: { value: (g.ord * 0.37) % 1 },
      uCol: { value: new THREE.Vector3(...VIOLET) }, uGrey: { value: new THREE.Vector3(...GREY) },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: PATH_VERT, fragmentShader: PATH_FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply });
    const obj = new THREE.Points(geo, mat);
    obj.frustumCulled = false;
    obj.renderOrder = 3;
    scene.add(obj);
    pathObjs.set(g.path.pathId, { obj, u });
    lightPaths();
  }
  /** The path in focus (or under the pointer) prints darker and larger; the others step back. */
  function lightPaths() {
    const lit = hovered ?? focused;
    for (const [id, o] of pathObjs) {
      o.u.uFocus.value = id === focused ? 1 : id === hovered ? 0.8 : 0;
      o.u.uDim.value = lit && id !== focused && id !== hovered ? 1 : 0;
    }
  }
  /** The works behind the lit paths print larger (the papers a bridge stands on); those of the path in focus most. */
  function heat() {
    const m = new Map<string, number>();
    for (const g of model.paths.values()) if (g.state !== "struck") for (const w of g.path.works) m.set(w, 0.5);
    const f = focused ? model.paths.get(focused) : null;
    if (f) for (const w of f.path.works) m.set(w, 1);
    dots.hot(m);
    dots.flush();
  }
  const stateNum = (s: PathState) => (s === "verified" ? 1 : s === "struck" ? 2 : 0);

  const view: GraphView = {
    kind: "webgl",
    model,
    plan(lits) {
      view.clear();
      model.plan(lits);
      buildGrid();
      plates();
      const t = now();
      lits.forEach((l, i) => labels.lit(i, l.label, l.why, model.layout.anchor(i), t + i * 0.2));
      // a crane move: the camera starts low and close to the plates, then rises to the overview as the works arrive
      spin = 0; orbPh = 0; zoom = 1.3; camGoal = overview();
      camFrom = still ? camGoal : { ...camGoal, dist: camGoal.dist * 0.62, height: camGoal.height * 0.18, ang: camGoal.ang - 0.5 };
      camAt = t; camDur = 3.4;
    },
    addWorks(lit: number, works: WorkDot[]) {
      if (lit < 0 || lit >= model.labels.length) return;
      const { added, moved } = model.addWorks(lit, works);
      const t = now();
      for (const w of moved) dots.move(w.id, w.pos, t);
      added.forEach((d, k) => dots.push(d.id, d.lit, d.pos, inkOf(d.lit), t + (k / Math.max(1, added.length)) * 0.8));
      dots.boost(model.perLit);
      dots.flush();
    },
    addPath(p: LeadPath) {
      const fresh = !model.paths.has(p.pathId);
      const g = model.addPath(p);
      const t = now();
      buildPath(g, t);
      // turn toward the path as it lights, a partial turn so the whole graph stays in view and no
      // cluster swings into the foreground
      if (fresh && !focused) flyTo(overview(bestAngle(camGoal.ang + spin), lerp3(CENTRE, mean([g.start, g.bridge, g.end]), 0.3)), 2.6);
      heat();
      labels.bridge(p.pathId, p.bridge.name, bridgeCounts(p), g.bridge, t + 0.5);
      labels.state(p.pathId, g.state);
    },
    setPathState(pathId, s) {
      const g = model.paths.get(pathId);
      if (!g) return;
      g.state = s;
      const o = pathObjs.get(pathId);
      if (o) { o.u.uState.value = stateNum(s); o.u.uStateAt.value = Math.max(now(), o.u.uStart.value + 1.1); }
      if (s === "struck") heat();
      labels.state(pathId, s);
    },
    hover(pathId) {
      hovered = pathId;
      labels.hover(pathId);
      lightPaths();
    },
    focus(pathId) {
      focused = pathId;
      lightPaths();
      labels.lead(pathId);
      const g = pathId ? model.paths.get(pathId) : null;
      heat();
      if (!g) { flyTo(overview(curAng()), 1.8); return; }
      // frame both literature clusters (with their names) and the bridge, seen broadside
      const L = model.layout, lits = g.lits;
      const balls: [V3, number][] = [...lits.map((i): [V3, number] => [L.clusterMid(i), 3.6]), ...lits.map((i): [V3, number] => [L.anchor(i), 1.6]), [g.bridge, 2.4]];
      const lo = [0, 1, 2].map((k) => Math.min(...balls.map(([p, r]) => p[k] - r))), hi = [0, 1, 2].map((k) => Math.max(...balls.map(([p, r]) => p[k] + r)));
      const centre: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      // fit every ball in the uncovered part of the canvas (the answer panel covers the right), seen
      // broadside from a little above: the distance at which the widest one just touches the edge
      const fpx = fullH() / 2 / Math.tan(HALF_FOV);
      const tanH = (W - insetR) / 2 / fpx, tanV = (H - insetB - insetT) / 2 / fpx;
      // leads alternate between two sides and heights, so a click from one lead to the next always moves
      const a = broadside(g) + (g.ord % 2 ? 0.32 : -0.32), el = g.ord % 2 ? 0.3 : 0.5;
      const back = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const right = new THREE.Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right).normalize();
      let D = 0;
      for (const [p, r] of balls) {
        const q = new THREE.Vector3(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]);
        const near = q.dot(back) + r; // how much closer to the camera than the target this ball reaches
        D = Math.max(D, (Math.abs(q.dot(right)) + r) / tanH + near, (Math.abs(q.dot(up)) + r) / tanV + near);
      }
      D *= 1.08; // room for the sway
      swayPh = 0;
      flyTo({ target: centre, dist: D * Math.cos(el), height: D * Math.sin(el), ang: a }, 1.9);
    },
    gap(from, to, n, text) {
      // the line the question is about: graphite and broken when no work names both literatures, violet when some do
      const a = model.layout.clusterMid(from), b = model.layout.clusterMid(to), pts: number[] = [];
      const len = dist(a, b), steps = Math.round(len / 0.12);
      for (let k = 0; k <= steps; k++) if (n > 0 || k % 10 < 5) pts.push(...lerp3(a, b, k / steps));
      mark(pts, n > 0 ? VIOLET : [0.3, 0.29, 0.28], 0.34, 0.9);
      const m = lerp3(a, b, 0.5);
      labels.gap(`${from}-${to}`, text, [m[0], m[1] - 1.6, m[2]], now(), n > 0);
    },
    setInsets(r, b, top = 0) {
      const changed = r !== insetR;
      insetR = r; insetB = b; insetT = top; resize();
      if (changed && !focused && model.labels.length) flyTo(overview(curAng(), camGoal.target));
    },
    resize,
    settle() { skew += 60; camAt = -1e9; zoom = zoomGoal(); },
    clear() {
      model.clear();
      labels.clear();
      dots.clear();
      for (const o of pathObjs.values()) { scene.remove(o.obj); o.obj.geometry.dispose(); }
      pathObjs.clear();
      focused = null; hovered = null;
      for (const o of marks) { scene.remove(o); o.geometry.dispose(); }
      marks.length = 0;
      gridGeo.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
    },
    pin() {
      cancelAnimationFrame(raf);
      frame();
      const img = new Image();
      img.src = canvas.toDataURL();
      img.className = "pinned";
      canvas.after(img);
      pinned = img;
    },
    fly(pathId, p) {
      const g = model.paths.get(pathId);
      if (!g) return Promise.reject(new Error(`no path ${pathId}`));
      if (focused !== pathId) view.focus(pathId);
      // where a click on the lead would end: the framing of the whole path
      const goal = camGoal;
      const endPos: V3 = [goal.target[0] + Math.cos(goal.ang) * goal.dist, goal.target[1] + goal.height, goal.target[2] + Math.sin(goal.ang) * goal.dist];
      const P = (x: V3) => new THREE.Vector3(x[0], x[1], x[2]);
      const curve = new THREE.CatmullRomCurve3([P(g.start), P(g.bridge), P(g.end)]);
      // the camera rides beside the path, on the side the framing camera is on, a little above, looking ahead
      const dir = P(g.end).sub(P(g.start)).setY(0).normalize();
      let side = new THREE.Vector3(-dir.z, 0, dir.x);
      if (side.dot(P(endPos).sub(P(goal.target)).setY(0)) < 0) side.negate();
      const follow = (s: number) => {
        const q = curve.getPoint(s), tan = curve.getTangent(s), ahead = curve.getPoint(Math.min(1, s + 0.22));
        const pos = q.clone().addScaledVector(tan, -2.2).addScaledVector(side, 3.2).add(new THREE.Vector3(0, 1.6, 0));
        return { pos: [pos.x, pos.y, pos.z] as V3, look: [ahead.x, ahead.y, ahead.z] as V3 };
      };
      const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
      const q = Math.min(1, Math.max(0, p));
      if (q <= 0.7) camOverride = follow(0.05 + 0.75 * smooth(q / 0.7));
      else { const f = smooth((q - 0.7) / 0.3), a0 = follow(0.8); camOverride = { pos: lerp3(a0.pos, endPos, f), look: lerp3(a0.look, goal.target, f) }; }
      flyT0 ??= now();
      timeOverride = flyT0 + q * 4; // the ink keeps flowing along the verified paths, in step with p
      frame();
      if (pinned) pinned.src = canvas.toDataURL();
      return Promise.resolve();
    },
  };
  return view;
}
