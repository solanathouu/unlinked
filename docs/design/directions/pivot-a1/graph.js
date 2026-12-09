// A1 mockup: the 3D literature graph growing while the agents work. Simulated data, not a real run.
// Deterministic in t (seconds), so ?t=8 freezes a frame for screenshots.
import * as THREE from "three";

const STYLES = {
  riso: {
    bg: 0xf3eee2,
    inks: [[1.0, 0.27, 0.56], [0.22, 0.45, 0.86], [1.0, 0.82, 0.18], [0.30, 0.74, 0.68]],
    path: [0.36, 0.16, 0.58],
    struck: [0.55, 0.53, 0.50],
    blend: "multiply",
    size: 1.0,
  },
  obs: {
    bg: 0x14205e,
    inks: [[1.0, 0.55, 0.50], [0.45, 0.92, 0.78], [0.80, 0.72, 1.0], [0.62, 0.80, 1.0]],
    path: [1.0, 0.86, 0.50],
    struck: [0.85, 0.32, 0.30],
    blend: "add",
    size: 1.25,
  },
};

const DOMAINS = ["Data centers", "District heating", "Greenhouse farming", "Absorption cooling"];
const BRIDGES = [
  { name: "Heat pumps", a: 0, c: 1 },
  { name: "Low-temperature heat", a: 0, c: 2 },
  { name: "Thermal storage", a: 1, c: 3 },
  { name: "Waste heat recovery", a: 0, c: 3 },
  { name: "Food drying", a: 2, c: 3 },
];
const STRUCK = 4;
export const T = { plan: 0.4, fetch: 1.2, query: 6.6, critic: 9.6, fly: 10.8, end: 17 };

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VERT = `
attribute float birth; attribute float size; attribute vec3 color;
uniform float uTime; uniform float uScale; varying vec3 vColor; varying float vSeed;
void main() {
  float age = uTime - birth;
  float k = clamp(age / 0.45, 0.0, 1.0);
  float pop = 1.0 + 0.6 * sin(3.14159 * k) * (1.0 - k);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = age < 0.0 ? 0.0 : min(size * k * pop * uScale * (260.0 / -mv.z), size < 5.0 ? 16.0 * uScale : 400.0);
  vColor = color; vSeed = fract(sin(dot(position.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG_RISO = `
varying vec3 vColor; varying float vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5; float r = length(p);
  // ink coverage: a solid dot with a grainy, slightly uneven edge, like a riso halftone cell
  float edge = 0.5 - 0.06 * vSeed;
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float cov = smoothstep(edge, edge - 0.08, r) * (0.82 + 0.18 * grain);
  if (cov < 0.02) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vColor, cov), 1.0);
}`;

const FRAG_OBS = `
varying vec3 vColor; varying float vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0;
  float core = exp(-r * r * 9.0); float halo = 0.0;
  float a = core + halo; if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a * (0.42 + 0.3 * vSeed), 1.0);
}`;

const PATH_VERT = `
attribute float order; attribute float pathId; attribute float base;
uniform float uTime; uniform float uStart[5]; uniform float uScale; uniform float uCritic; uniform float uStruck;
uniform vec3 uPath; uniform vec3 uStruckCol; varying vec3 vColor;
void main() {
  int id = int(pathId + 0.5);
  float s = 0.0; for (int i = 0; i < 5; i++) if (i == id) s = uStart[i];
  float prog = clamp((uTime - s) / 1.0, 0.0, 1.0);
  bool on = order <= prog;
  bool struck = abs(pathId - uStruck) < 0.5 && uTime > uCritic;
  float verified = (uTime > uCritic && !struck) ? 1.25 : 1.0;
  if (struck && mod(floor(order * 64.0), 3.0) == 0.0) on = false;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = on ? min(base * verified * uScale * (260.0 / -mv.z), 26.0 * uScale) : 0.0;
  vColor = struck ? uStruckCol : uPath;
  gl_Position = projectionMatrix * mv;
}`;

export function makeGraph(canvas, overlay, styleName) {
  const st = STYLES[styleName];
  const r = rng(7);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return u - 3; };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(st.bg, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  // domain centres on a tilted ring
  const centres = DOMAINS.map((_, i) => {
    const a = (i / DOMAINS.length) * Math.PI * 2 + 0.4;
    return new THREE.Vector3(Math.cos(a) * 12.5, [-2.5, 3.5, -0.5, 2.0][i], Math.sin(a) * 10);
  });

  // articles: one point per paper, 3 sub-clusters per domain
  const N = 650, pos = [], col = [], birth = [], size = [], anchors = [], haze = [];
  DOMAINS.forEach((_, d) => {
    const subs = [0, 1, 2].map(() => centres[d].clone().add(new THREE.Vector3(gauss() * 1.6, gauss() * 1.3, gauss() * 1.6)));
    const top = subs.reduce((m, v) => Math.max(m, v.y), -99);
    anchors.push(subs[0].clone().add(subs[1]).add(subs[2]).multiplyScalar(1 / 3).setY(top + 2.2));
    subs.forEach((c) => haze.push([c, d]));
    for (let i = 0; i < N; i++) {
      const c = subs[i % 3];
      pos.push(c.x + gauss() * 1.15, c.y + gauss() * 1.0, c.z + gauss() * 1.15);
      col.push(...st.inks[d]);
      birth.push(T.fetch + d * 0.35 + (i / N) * 4.2 + r() * 0.3);
      size.push((0.32 + r() * 0.35) * st.size);
    }
  });

  // bridge concept nodes, and the dotted paths A -> bridge -> C
  const bridgeNodes = BRIDGES.map((b, k) => {
    const m = centres[b.a].clone().lerp(centres[b.c], 0.5);
    return m.add(new THREE.Vector3(gauss() * 1.2, 2.5 + gauss() * 1.5, gauss() * 1.2));
  });
  const starts = BRIDGES.map((_, k) => T.query + k * 0.5);
  const ppos = [], porder = [], pid = [], pbase = [];
  BRIDGES.forEach((b, k) => {
    const A = centres[b.a].clone().add(new THREE.Vector3(gauss() * 0.8, gauss() * 0.8, gauss() * 0.8));
    const C = centres[b.c].clone().add(new THREE.Vector3(gauss() * 0.8, gauss() * 0.8, gauss() * 0.8));
    const curve = new THREE.CatmullRomCurve3([A, bridgeNodes[k], C]);
    const n = 64;
    for (let i = 0; i <= n; i++) {
      const p = curve.getPoint(i / n);
      ppos.push(p.x, p.y, p.z); porder.push(i / n); pid.push(k); pbase.push(0.42 * st.size);
    }
    // the bridge node itself, larger
    ppos.push(bridgeNodes[k].x, bridgeNodes[k].y, bridgeNodes[k].z); porder.push(0.5); pid.push(k); pbase.push(1.5 * st.size);
  });

  const blending = st.blend === "add"
    ? { blending: THREE.AdditiveBlending }
    : { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor };

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("birth", new THREE.Float32BufferAttribute(birth, 1));
  g.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  const uniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: st.blend === "add" ? FRAG_OBS : FRAG_RISO,
    transparent: true, depthWrite: false, ...blending,
  });
  scene.add(new THREE.Points(g, mat));

  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.Float32BufferAttribute(ppos, 3));
  pg.setAttribute("order", new THREE.Float32BufferAttribute(porder, 1));
  pg.setAttribute("pathId", new THREE.Float32BufferAttribute(pid, 1));
  pg.setAttribute("base", new THREE.Float32BufferAttribute(pbase, 1));
  const pu = {
    uTime: uniforms.uTime, uScale: uniforms.uScale, uStart: { value: starts }, uCritic: { value: T.critic },
    uStruck: { value: STRUCK }, uPath: { value: new THREE.Vector3(...st.path) }, uStruckCol: { value: new THREE.Vector3(...st.struck) },
  };
  const pmat = new THREE.ShaderMaterial({
    uniforms: pu, vertexShader: PATH_VERT,
    fragmentShader: (st.blend === "add" ? FRAG_OBS : FRAG_RISO).replace("varying float vSeed;", "float vSeed = 0.5;"),
    transparent: true, depthWrite: false, ...blending,
  });
  scene.add(new THREE.Points(pg, pmat));

  // background star field and nebula haze for the observatory only
  if (false) {
    const hp = [], hc = [], hb = [], hs = [];
    haze.forEach(([c, d]) => {
      for (let i = 0; i < 3; i++) {
        hp.push(c.x + gauss() * 1.2, c.y + gauss() * 1.0, c.z + gauss() * 1.2);
        hc.push(...st.inks[d].map((x) => x * 0.022)); hb.push(T.fetch + d * 0.35 + 1.5 + i * 0.4); hs.push(26 + r() * 18);
      }
    });
    const hg = new THREE.BufferGeometry();
    hg.setAttribute("position", new THREE.Float32BufferAttribute(hp, 3));
    hg.setAttribute("color", new THREE.Float32BufferAttribute(hc, 3));
    hg.setAttribute("birth", new THREE.Float32BufferAttribute(hb, 1));
    hg.setAttribute("size", new THREE.Float32BufferAttribute(hs, 1));
    const hmat = mat.clone(); hmat.uniforms = uniforms;
    hmat.fragmentShader = "varying vec3 vColor; varying float vSeed; void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; float a = exp(-r * r * 3.0); if (a < 0.01) discard; gl_FragColor = vec4(vColor * a, 1.0); }";
    scene.add(new THREE.Points(hg, hmat));
    const sp = [], sc = [], sb = [], ss = [];
    for (let i = 0; i < 900; i++) {
      const v = new THREE.Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(80 + r() * 40);
      sp.push(v.x, v.y, v.z); sc.push(0.75, 0.78, 0.95); sb.push(-1); ss.push(0.5 + r() * 1.2);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute("color", new THREE.Float32BufferAttribute(sc, 3));
    sg.setAttribute("birth", new THREE.Float32BufferAttribute(sb, 1));
    sg.setAttribute("size", new THREE.Float32BufferAttribute(ss, 1));
    scene.add(new THREE.Points(sg, mat));
  }

  // HTML labels projected from 3D
  const labels = [];
  const label = (text, cls, at, from) => {
    const el = document.createElement("div");
    el.className = "lbl " + cls; el.textContent = text; overlay.appendChild(el);
    labels.push({ el, at, from });
  };
  DOMAINS.forEach((d, i) => label(d, "dom dom" + i, anchors[i], T.plan + i * 0.25));
  BRIDGES.forEach((b, k) => label(b.name, "brg" + (k === STRUCK ? " struck-later" : ""), bridgeNodes[k], starts[k] + 0.55));

  const target = new THREE.Vector3(0, 0, 0);
  // final framing: the lead path (its two literatures and its bridge) centred and whole
  const best = anchors[BRIDGES[0].a].clone().add(anchors[BRIDGES[0].c]).add(bridgeNodes[0]).multiplyScalar(1 / 3).setY(bridgeNodes[0].y - 2);
  const births = birth.slice().sort((x, y) => x - y);
  const ease = (x) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
  const v = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    uniforms.uScale.value = h / 520;
  }

  function render(t) {
    uniforms.uTime.value = t;
    // orbit, then fly to the lead path
    const ang = 0.6 + t * 0.06;
    const orbit = new THREE.Vector3(Math.cos(ang) * 24, 17 + Math.sin(t * 0.2) * 1.5, Math.sin(ang) * 24);
    const f = ease((t - T.fly) / 1.8);
    const close = best.clone().add(new THREE.Vector3(Math.cos(ang) * 21, 19, Math.sin(ang) * 21));
    camera.position.copy(orbit.lerp(close, f));
    camera.lookAt(target.clone().lerp(best, f));
    renderer.render(scene, camera);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const L of labels) {
      v.copy(L.at).project(camera);
      const vis = t >= L.from && v.z < 1;
      L.el.style.opacity = vis ? Math.min(1, (t - L.from) / 0.4) : 0;
      L.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px)`;
      L.el.classList.toggle("struck", L.el.classList.contains("struck-later") && t > T.critic);
      L.el.classList.toggle("islead", L.el.textContent === BRIDGES[0].name && t > T.fly);
    }
  }
  // papers on screen at time t (simulated run)
  const count = (t) => { let lo = 0, hi = births.length; while (lo < hi) { const m = (lo + hi) >> 1; if (births[m] <= t) lo = m + 1; else hi = m; } return lo; };
  return { render, resize, count };
}

// Agent log lines, honest about being simulated
export const LOG = [
  [0.0, "Planner", "Splits the question into 4 literatures"],
  [1.2, "Researcher", "Fetching works from OpenAlex, page by page"],
  [6.6, "Analyst", "MATCH (a)-[:CO_OCCURS]-(b)-[:CO_OCCURS]-(c) ..."],
  [9.6, "Critic", "Replays every claim in the graph"],
  [10.8, "Writer", "Lead 1: Heat pumps"],
];
