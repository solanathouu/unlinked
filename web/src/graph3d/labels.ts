// HTML labels laid over the graph (literature names, bridge concepts with their counts, the critic's stamp).
// Each view projects a label's world position to the screen every frame it draws; overlapping labels are
// pushed apart in screen space, and a bridge label pushed off its node keeps a leader line back to it.
import type { PathState } from "./model.ts";
import type { V3 } from "./layout.ts";

type Label = {
  el: HTMLElement; at: V3; born: number;
  /** Literature names move less than bridge labels. */
  lit: boolean;
  /** Screen offset from the projected anchor, kept between frames so labels glide instead of jumping. */
  ox: number; oy: number;
  /** Cached size (0: measure again). */
  w: number; h: number;
  line?: SVGLineElement;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SVG = "http://www.w3.org/2000/svg";
/** The STRUCK stamp hangs to the right of a struck bridge label (the page CSS styles .lbl.brg.struck). */
const STAMP = 64;

export class Labels {
  private lits: Label[] = [];
  private bridges = new Map<string, Label>();
  private gaps = new Map<string, Label>();
  private svg!: SVGSVGElement;
  private frames = 0;
  /** The part of the overlay labels may use (overlays such as the answer panel cover the rest), in px. */
  bounds = { left: 0, top: 0, right: Infinity, bottom: Infinity };
  constructor(private overlay: HTMLElement) { this.clear(); }

  clear() {
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("class", "leaders");
    this.overlay.replaceChildren(this.svg);
    this.lits = [];
    this.bridges.clear();
    this.gaps.clear();
  }

  lit(i: number, text: string, why: string, at: V3, now: number) {
    const el = document.createElement("div");
    el.className = `lbl dom ink${i}`;
    el.textContent = text;
    el.title = why;
    this.overlay.appendChild(el);
    this.lits[i] = { el, at, born: now, lit: true, ox: 0, oy: 0, w: 0, h: 0 };
  }

  /** The caption of the line between two literatures. */
  gap(key: string, text: string, at: V3, now: number, met: boolean) {
    let L = this.gaps.get(key);
    if (!L) {
      const el = document.createElement("div");
      this.overlay.appendChild(el);
      L = { el, at, born: now, lit: true, ox: 0, oy: 0, w: 0, h: 0 };
      this.gaps.set(key, L);
    }
    L.at = at; L.w = 0;
    L.el.className = `lbl gap${met ? " met" : ""}`;
    L.el.textContent = text;
  }

  /** counts: the two sides of the path, in order (a narrow screen stacks them). */
  bridge(pathId: string, name: string, counts: string[], at: V3, now: number) {
    let L = this.bridges.get(pathId);
    if (!L) {
      const el = document.createElement("div");
      el.className = "lbl brg";
      el.dataset.path = pathId;
      // a bridge label is a handle on its lead: the page listens for these on the overlay
      const tell = (type: string, detail: string | null) => this.overlay.dispatchEvent(new CustomEvent(type, { detail }));
      el.addEventListener("click", () => tell("pick", pathId));
      el.addEventListener("pointerenter", () => tell("hoverpath", pathId));
      el.addEventListener("pointerleave", () => tell("hoverpath", null));
      this.overlay.appendChild(el);
      const line = document.createElementNS(SVG, "line");
      this.svg.appendChild(line);
      L = { el, at, born: now, lit: false, ox: 0, oy: 0, w: 0, h: 0, line };
      this.bridges.set(pathId, L);
    }
    L.at = at;
    L.w = 0;
    L.el.innerHTML = `<span class="nm">${esc(name)}</span><small>${counts.map((c) => `<span>${esc(c)}</span>`).join(" ")}</small>`;
  }

  state(pathId: string, s: PathState) {
    const L = this.bridges.get(pathId);
    if (!L) return;
    L.el.classList.toggle("struck", s === "struck");
    L.el.classList.toggle("verified", s === "verified");
  }

  hover(pathId: string | null) {
    for (const [id, L] of this.bridges) { L.el.classList.toggle("hov", id === pathId); L.line?.classList.toggle("hov", id === pathId); }
  }

  lead(pathId: string | null) {
    for (const [id, L] of this.bridges) { L.el.classList.toggle("islead", id === pathId); L.line?.classList.toggle("islead", id === pathId); }
  }

  /** project(at) returns screen px, or null when behind the camera. iters: relaxation steps this call
   *  (a few per frame while animating; many for a still drawing so it converges at once). */
  place(project: (at: V3) => [number, number] | null, now: number, fade = true, iters = 6) {
    const all = [...this.lits.filter(Boolean), ...this.gaps.values(), ...this.bridges.values()];
    // a still drawing (many steps at once) starts from the anchors: no offsets carried from another view
    if (iters >= 60) for (const L of all) { L.ox = 0; L.oy = 0; }
    // measure first (reads), then write: no layout thrash. Sizes are re-read now and then (web fonts).
    if (this.frames++ % 90 === 0) for (const L of all) L.w = 0;
    for (const L of all) if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }

    // a bridge label stands just above its node (the node stays visible under it, a short leader between)
    type Item = { L: Label; x: number; y: number; ay: number; cx: number; w: number; h: number; k: number };
    const items: Item[] = [];
    for (const L of all) {
      const p = project(L.at);
      if (!p) { L.el.style.opacity = "0"; if (L.line) L.line.style.opacity = "0"; continue; }
      const struck = L.el.classList.contains("struck");
      // how far a label gives way: literature names hold their place, the selected lead almost too
      const k = L.lit ? 0.2 : L.el.classList.contains("islead") ? 0.45 : 1;
      // a spring pulls every label back toward its anchor; the overlap pass below pushes it out again
      L.ox *= 0.9; L.oy *= 0.9;
      const lift = L.lit ? 0 : L.h / 2 + 16;
      items.push({ L, x: p[0], y: p[1] - lift, ay: p[1], cx: struck ? STAMP / 2 : 0, w: L.w + (struck ? STAMP : 0) + 12, h: L.h + 14, k });
    }
    for (let it = 0; it < iters; it++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const dx = (b.x + b.L.ox + b.cx) - (a.x + a.L.ox + a.cx), dy = (b.y + b.L.oy) - (a.y + a.L.oy);
        const px = (a.w + b.w) / 2 - Math.abs(dx), py = (a.h + b.h) / 2 - Math.abs(dy);
        if (px <= 0 || py <= 0) continue;
        moved = true;
        const ka = a.k / (a.k + b.k), kb = b.k / (a.k + b.k);
        // separate along the cheaper axis (labels are wide, so usually vertically)
        if (py <= px) { const s = dy === 0 ? (i < j ? 1 : -1) : Math.sign(dy); a.L.oy -= s * py * ka; b.L.oy += s * py * kb; }
        else { const s = dx === 0 ? 1 : Math.sign(dx); a.L.ox -= s * px * ka; b.L.ox += s * px * kb; }
      }
      // keep labels whose anchor is in view inside the usable part of the overlay (an anchor under a box at the
      // top, such as the legend, still counts as in view: its label moves below the box)
      const B = this.bounds;
      for (const m of items) {
        // (literature names and gap captions always stay inside: they name what is on screen)
        if (!m.L.lit && (m.x < B.left - 40 || m.x > B.right + 40 || m.y < Math.min(0, B.top) - 40 || m.y > B.bottom + 40)) continue;
        const cx = Math.max(B.left + m.w / 2, Math.min(B.right - m.w / 2, m.x + m.L.ox + m.cx));
        const cy = Math.max(B.top + m.h / 2, Math.min(B.bottom - m.h / 2, m.y + m.L.oy));
        if (cx !== m.x + m.L.ox + m.cx || cy !== m.y + m.L.oy) { m.L.ox = cx - m.x - m.cx; m.L.oy = cy - m.y; moved = true; }
      }
      if (!moved) break;
    }
    for (const { L, x, y, ay } of items) {
      const op = fade ? Math.min(1, Math.max(0, (now - L.born) / 0.4)) : 1;
      L.el.style.opacity = String(op);
      const lx = x + L.ox, ly = y + L.oy;
      L.el.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
      if (!L.line) continue;
      // leader from the bridge node to the nearest edge of its label
      const ex = Math.max(lx - L.w / 2, Math.min(x, lx + L.w / 2)), ey = Math.max(ly - L.h / 2, Math.min(ay, ly + L.h / 2));
      const off = Math.hypot(ex - x, ey - ay);
      if (off < 8) { L.line.style.opacity = "0"; continue; }
      L.line.setAttribute("x1", x.toFixed(1)); L.line.setAttribute("y1", (ay + Math.sign(ey - ay) * 7).toFixed(1));
      L.line.setAttribute("x2", ex.toFixed(1)); L.line.setAttribute("y2", ey.toFixed(1));
      L.line.style.opacity = String(op * Math.min(1, (off - 8) / 8));
    }
  }
}
