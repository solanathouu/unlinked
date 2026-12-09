// The 3D literature graph (three.js): one ink dot per fetched work, multiply-blended on paper like a riso
// print, one cluster per literature; dotted violet paths from a literature's evidence works through the
// bridge concept to the other literature; solid once the critic verifies them, grey and broken when struck.
// Everything is driven by AgentEvents through the GraphView interface; nothing here invents data.
import * as THREE from "three";
import type { LeadPath, WorkDot } from "../agent/events.ts";
import { Labels } from "./labels.ts";
import { dotSize, inkOf, mean, mid, dist, type V3 } from "./layout.ts";
import { GraphModel, type GraphView, type PathGeo, type PathState } from "./model.ts";

const BG = 0xf3eee2;
const VIOLET: V3 = [0.36, 0.16, 0.58];
const GREY: V3 = [0.58, 0.56, 0.53];

const DOT_VERT = `
attribute vec3 from; attribute float moveAt; attribute float birth; attribute float size; attribute vec3 color; attribute float hot;
uniform float uTime; uniform float uScale; varying vec3 vColor; varying float vSeed;
void main() {
  float age = uTime - birth;
  float k = clamp(age / 0.45, 0.0, 1.0);
  float pop = 1.0 + 0.6 * sin(3.14159 * k) * (1.0 - k);
  float m = clamp((uTime - moveAt) / 0.9, 0.0, 1.0); m = 1.0 - pow(1.0 - m, 3.0);
  vec3 p = mix(from, position, m);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float s = size * (1.0 + 0.9 * hot);
  gl_PointSize = age < 0.0 ? 0.0 : min(s * k * pop * uScale * (260.0 / -mv.z), 18.0 * uScale);
  vColor = color; vSeed = fract(sin(dot(position.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_Position = projectionMatrix * mv;
}`;

// ink coverage: a solid dot with a grainy, slightly uneven edge, like a riso halftone cell
const FRAG = `
varying vec3 vColor; varying float vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5; float r = length(p);
  float edge = 0.5 - 0.06 * vSeed;
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float cov = smoothstep(edge, edge - 0.08, r) * (0.82 + 0.18 * grain);
  if (cov < 0.02) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vColor, cov), 1.0);
}`;

// kind 0: the path curve; 1: thin threads from evidence works; 2: the bridge node.
// uState 0: found (dotted), 1: verified (solid), 2: struck (grey, dashed).
const PATH_VERT = `
attribute float order; attribute float idx; attribute float base; attribute float kind;
uniform float uTime; uniform float uScale; uniform float uStart; uniform float uState; uniform float uStateAt; uniform float uFocus;
uniform vec3 uCol; uniform vec3 uGrey; varying vec3 vColor; varying float vSeed;
void main() {
  float prog = clamp((uTime - uStart) / 1.1, 0.0, 1.0);
  bool on = order <= prog;
  float s = base;
  float st = uTime >= uStateAt ? uState : 0.0;
  if (kind < 0.5) {
    if (st < 0.5) on = on && mod(idx, 2.0) < 0.5;
    else if (st < 1.5) s *= 1.05;
    else on = on && mod(floor(idx / 6.0), 2.0) < 0.5;
  } else if (kind < 1.5) {
    on = on && prog >= 1.0 && mod(idx, 2.0) < 0.5 && st < 1.5;
  }
  s *= 1.0 + 0.3 * uFocus;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = on ? min(s * uScale * (260.0 / -mv.z), 30.0 * uScale) : 0.0;
  vColor = st > 1.5 ? uGrey : uCol; vSeed = 0.5;
  gl_Position = projectionMatrix * mv;
}`;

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

  push(id: string, pos: V3, ink: V3, birth: number) {
    if (this.count >= this.cap) this.grow(this.cap * 2);
    const i = this.count++;
    this.a.position.set(pos, i * 3);
    this.a.from.set(pos, i * 3);
    this.a.moveAt[i] = 0;
    this.a.color.set(ink, i * 3);
    this.a.birth[i] = birth;
    this.a.size[i] = dotSize(id);
    this.a.hot[i] = 0;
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

  hot(ids: Set<string>) {
    this.a.hot.fill(0);
    for (const id of ids) for (const i of this.idx.get(id) ?? []) this.a.hot[i] = 1;
  }

  flush() {
    for (const k of Object.keys(Dots.SIZES)) this.geo.getAttribute(k).needsUpdate = true;
    this.geo.setDrawRange(0, this.count);
  }

  clear() { this.count = 0; this.idx.clear(); this.geo.setDrawRange(0, 0); }
}

export function makeScene(canvas: HTMLCanvasElement, overlay: HTMLElement, opts: { capture: boolean }): GraphView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: opts.capture });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(BG, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const model = new GraphModel();
  const labels = new Labels(overlay);

  const multiply = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor };
  const uTime = { value: 0 }, uScale = { value: 1 };
  const dotMat = new THREE.ShaderMaterial({ uniforms: { uTime, uScale }, vertexShader: DOT_VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply });
  const dots = new Dots(dotMat);
  scene.add(dots.points);
  const pathObjs = new Map<string, { obj: any; u: Record<string, { value: any }> }>();

  // clock: seconds since start, plus a skew that settle() uses to jump past every animation
  const t0 = performance.now();
  let skew = 0;
  const now = () => (performance.now() - t0) / 1000 + skew;

  // camera: an orbit around a target, tweened between the overview and a path
  let insetR = 0, insetB = 0, W = 1, H = 1;
  const overview = (): Cam => {
    const e = Math.max(model.layout.extent(), 10);
    // look between two clusters, not over one (the nearest would fill the foreground)
    const n = Math.max(model.labels.length, 1);
    // step back when an overlay covers part of the canvas (the graph then centres in the rest)
    const k = Math.min(1.8, W / Math.max(1, W - insetR));
    return { target: [0, 0.5, 0], dist: e * 1.95 * k, height: e * 1.15 * k, ang: 0.4 + Math.PI / n };
  };
  let camFrom: Cam = overview(), camGoal: Cam = overview(), camAt = -10;
  let spin = 0, lastDrag = -10, elev = 1;
  let focused: string | null = null;
  const camNow = (): Cam => {
    const f = ease((now() - camAt) / 1.6);
    return {
      target: lerp3(camFrom.target, camGoal.target, f), dist: camFrom.dist + (camGoal.dist - camFrom.dist) * f,
      height: camFrom.height + (camGoal.height - camFrom.height) * f, ang: camFrom.ang + wrap(camGoal.ang - camFrom.ang) * f,
    };
  };
  const flyTo = (c: Cam) => { camFrom = camNow(); camFrom.ang += spin; spin = 0; camGoal = c; camAt = now(); };
  function resize() {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    renderer.setSize(W, H, false);
    camera.aspect = (W + insetR) / (H + insetB);
    camera.setViewOffset(W + insetR, H + insetB, insetR, insetB, W, H);
    camera.updateProjectionMatrix();
    uScale.value = H / 520;
  }

  // drag to orbit
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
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
  function frame() {
    const t = now();
    const dt = Math.min(0.1, t - last); last = t;
    if (t - lastDrag > 4 && !focused) spin += dt * 0.05;
    uTime.value = t;
    const c = camNow();
    const a = c.ang + spin;
    camera.position.set(c.target[0] + Math.cos(a) * c.dist, c.target[1] + c.height * elev, c.target[2] + Math.sin(a) * c.dist);
    camera.lookAt(c.target[0], c.target[1], c.target[2]);
    renderer.render(scene, camera);
    labels.place((at) => {
      v.set(at[0], at[1], at[2]).project(camera);
      if (v.z > 1) return null;
      return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H];
    }, t);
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
    // threads from fetched evidence works to the end of the path they support (at most 8 per side)
    const threads = (ev: V3[], to: V3) => ev.slice(0, 8).forEach((w) => {
      const m = Math.max(4, Math.round(dist(w, to) / 0.16));
      for (let i = 0; i <= m; i++) { const q = lerp3(w, to, i / m); pos.push(...q); order.push(1); idx.push(i); base.push(0.2); kind.push(1); }
    });
    threads(g.evFrom, g.start);
    threads(g.evTo, g.end);
    pos.push(...g.bridge); order.push(0.5); idx.push(0); base.push(1.5); kind.push(2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("order", new THREE.Float32BufferAttribute(order, 1));
    geo.setAttribute("idx", new THREE.Float32BufferAttribute(idx, 1));
    geo.setAttribute("base", new THREE.Float32BufferAttribute(base, 1));
    geo.setAttribute("kind", new THREE.Float32BufferAttribute(kind, 1));
    const u = {
      uTime, uScale, uStart: { value: start }, uState: { value: stateNum(g.state) }, uStateAt: { value: start }, uFocus: { value: 0 },
      uCol: { value: new THREE.Vector3(...VIOLET) }, uGrey: { value: new THREE.Vector3(...GREY) },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: PATH_VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, ...multiply });
    const obj = new THREE.Points(geo, mat);
    obj.frustumCulled = false;
    scene.add(obj);
    pathObjs.set(g.path.pathId, { obj, u });
  }
  const stateNum = (s: PathState) => (s === "verified" ? 1 : s === "struck" ? 2 : 0);

  const view: GraphView = {
    kind: "webgl",
    model,
    plan(lits) {
      view.clear();
      model.plan(lits);
      const t = now();
      lits.forEach((l, i) => labels.lit(i, l.label, l.why, model.layout.anchor(i), t + i * 0.2));
      spin = 0; camFrom = camGoal = overview(); camAt = t;
    },
    addWorks(lit: number, works: WorkDot[]) {
      if (lit < 0 || lit >= model.labels.length) return;
      const { added, moved } = model.addWorks(lit, works);
      const t = now();
      for (const w of moved) dots.move(w.id, w.pos, t);
      added.forEach((d, k) => dots.push(d.id, d.pos, inkOf(d.lit), t + (k / Math.max(1, added.length)) * 0.8));
      dots.flush();
    },
    addPath(p: LeadPath) {
      const g = model.addPath(p);
      const t = now();
      buildPath(g, t);
      labels.bridge(p.pathId, p.bridge.name, `${p.n_ab} · ${p.n_bc} papers`, g.bridge, t + 0.5);
      labels.state(p.pathId, g.state);
    },
    setPathState(pathId, s) {
      const g = model.paths.get(pathId);
      if (!g) return;
      g.state = s;
      const o = pathObjs.get(pathId);
      if (o) { o.u.uState.value = stateNum(s); o.u.uStateAt.value = Math.max(now(), o.u.uStart.value + 1.1); }
      labels.state(pathId, s);
    },
    focus(pathId) {
      focused = pathId;
      for (const [id, o] of pathObjs) o.u.uFocus.value = id === pathId ? 1 : 0;
      labels.lead(pathId);
      const g = pathId ? model.paths.get(pathId) : null;
      dots.hot(new Set(g ? g.path.works : []));
      dots.flush();
      if (!g) { flyTo(overview()); return; }
      const centre = mean([g.start, g.bridge, g.end]);
      const span = Math.max(dist(g.start, g.end), dist(mid(g.start, g.end), g.bridge) * 2);
      const d = span * 1.6 + 9;
      // see the path broadside, from the outer side of the ring
      const phi = Math.atan2(g.end[2] - g.start[2], g.end[0] - g.start[0]);
      let a = phi + Math.PI / 2;
      if (Math.cos(a) * centre[0] + Math.sin(a) * centre[2] < 0) a += Math.PI;
      flyTo({ target: [centre[0], centre[1] - 0.5, centre[2]], dist: d, height: d * 0.55, ang: a });
    },
    setInsets(r, b) {
      const changed = r !== insetR;
      insetR = r; insetB = b; resize();
      if (changed && !focused && model.labels.length) flyTo(overview());
    },
    resize,
    settle() { skew += 60; camAt = -1e9; },
    clear() {
      model.clear();
      labels.clear();
      dots.clear();
      for (const o of pathObjs.values()) { scene.remove(o.obj); o.obj.geometry.dispose(); }
      pathObjs.clear();
      focused = null;
    },
    pin() {
      cancelAnimationFrame(raf);
      frame();
      const img = new Image();
      img.src = canvas.toDataURL();
      img.className = "pinned";
      canvas.after(img);
    },
  };
  return view;
}
