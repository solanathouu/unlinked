// 2D fallback of the literature graph (no WebGL, or prefers-reduced-motion): the same layout seen from a
// fixed oblique angle, drawn on a canvas 2D with multiply-blended ink dots. No animation: each event
// redraws the still picture.
import type { LeadPath, WorkDot } from "../agent/events.ts";
import { Labels } from "./labels.ts";
import { dotSize, inkOf, THEME, type V3 } from "./layout.ts";
import { bridgeCounts, GraphModel, type GraphView, type PathState } from "./model.ts";

const css = (c: V3, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const VIOLET = THEME.path ? css(THEME.path) : "rgb(92,41,148)", GREY = THEME.grey ? css(THEME.grey) : "rgb(148,143,135)";

export function makeFlat(canvas: HTMLCanvasElement, overlay: HTMLElement): GraphView {
  const ctx = canvas.getContext("2d")!;
  const model = new GraphModel();
  const labels = new Labels(overlay);
  let insetR = 0, insetB = 0, insetT = 0, W = 1, H = 1, focused: string | null = null, queued = 0;
  const gaps: { from: number; to: number; n: number }[] = [];
  const A = 0.6;

  const proj = (p: V3): [number, number] => {
    const e = Math.max(model.layout.extent(), 10);
    const k = Math.min((W - insetR) / (e * 2.3), (H - insetB - insetT) / (e * 1.6));
    const cx = (W - insetR) / 2, cy = insetT + (H - insetB - insetT) / 2;
    const x = p[0] * Math.cos(A) - p[2] * Math.sin(A);
    const d = p[0] * Math.sin(A) + p[2] * Math.cos(A);
    return [cx + x * k, cy + (d * 0.42 - p[1] * 0.9) * k];
  };
  const unit = () => { const e = Math.max(model.layout.extent(), 10); return Math.min((W - insetR) / (e * 2.3), (H - insetB - insetT) / (e * 1.6)); };

  function draw() {
    queued = 0;
    const dpr = Math.min(devicePixelRatio, 2);
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = THEME.bg !== undefined ? `#${THEME.bg.toString(16).padStart(6, "0")}` : "#f3eee2";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "multiply";
    const u = unit();
    const hot = new Set(focused ? model.paths.get(focused)?.path.works ?? [] : []);
    for (const w of model.works.values()) {
      const [x, y] = proj(w.pos);
      const r = dotSize(w.id) * u * 0.32 * (hot.has(w.id) ? 1.9 : 1);
      for (const l of w.lits) {
        ctx.fillStyle = css(inkOf(l), 0.92);
        ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, r), 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const g of gaps) {
      const [ax, ay] = proj(model.layout.clusterMid(g.from)), [bx, by] = proj(model.layout.clusterMid(g.to));
      ctx.strokeStyle = g.n > 0 ? VIOLET : "rgb(80,76,72)"; ctx.lineWidth = 2.4; ctx.setLineDash(g.n > 0 ? [] : [8, 7]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const g of model.paths.values()) {
      const [sx, sy] = proj(g.start), [bx, by] = proj(g.bridge), [ex, ey] = proj(g.end);
      const cx = 2 * bx - (sx + ex) / 2, cy = 2 * by - (sy + ey) / 2;
      const on = g.path.pathId === focused;
      ctx.strokeStyle = g.state === "struck" ? GREY : VIOLET;
      ctx.lineCap = "round";
      ctx.lineWidth = (g.state === "verified" ? 2.6 : 3) * (on ? 1.4 : 1);
      ctx.setLineDash(g.state === "found" ? [0.1, 7] : g.state === "struck" ? [10, 8] : []);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
      // a concordance's other spokes, from its bridge to each further literature
      for (const e of g.more) { const [mx, my] = proj(e); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(mx, my); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.fillStyle = g.state === "struck" ? GREY : VIOLET;
      ctx.beginPath(); ctx.arc(bx, by, on ? 8 : 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    labels.bounds = { left: 0, top: insetT, right: W - insetR, bottom: H };
    labels.place((at) => proj(at), 1e9, false, 60);
  }
  const redraw = () => { if (!queued) queued = requestAnimationFrame(draw); };
  new ResizeObserver(redraw).observe(canvas);

  const view: GraphView = {
    kind: "flat",
    model,
    plan(lits) {
      view.clear();
      model.plan(lits);
      lits.forEach((l, i) => labels.lit(i, l.label, l.why, model.layout.anchor(i), 0));
      redraw();
    },
    addWorks(lit: number, works: WorkDot[]) {
      if (lit < 0 || lit >= model.labels.length) return;
      model.addWorks(lit, works);
      redraw();
    },
    addPath(p: LeadPath) {
      const g = model.addPath(p);
      labels.bridge(p.pathId, p.bridge.name, bridgeCounts(p), g.bridge, 0);
      labels.state(p.pathId, g.state);
      redraw();
    },
    setPathState(pathId: string, s: PathState) {
      const g = model.paths.get(pathId);
      if (!g) return;
      g.state = s;
      labels.state(pathId, s);
      redraw();
    },
    focus(pathId) { focused = pathId; labels.lead(pathId); redraw(); },
    hover(pathId) { labels.hover(pathId); },
    gap(from, to, n, text) {
      gaps.push({ from, to, n });
      const a = model.layout.clusterMid(from), b = model.layout.clusterMid(to);
      labels.gap(`${from}-${to}`, text, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], 0, n > 0);
      redraw();
    },
    setInsets(r, b, top = 0) { insetR = r; insetB = b; insetT = top; redraw(); },
    resize: redraw,
    settle() {},
    clear() { model.clear(); labels.clear(); focused = null; gaps.length = 0; redraw(); },
    pin() { draw(); },
  };
  return view;
}
