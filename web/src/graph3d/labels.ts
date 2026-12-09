// HTML labels laid over the graph (literature names, bridge concepts with their counts, the critic's stamp).
// Each view projects a label's world position to the screen every frame it draws.
import type { PathState } from "./model.ts";
import type { V3 } from "./layout.ts";

type Label = { el: HTMLElement; at: V3; born: number };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class Labels {
  private lits: Label[] = [];
  private bridges = new Map<string, Label>();
  constructor(private overlay: HTMLElement) {}

  clear() {
    this.overlay.replaceChildren();
    this.lits = [];
    this.bridges.clear();
  }

  lit(i: number, text: string, why: string, at: V3, now: number) {
    const el = document.createElement("div");
    el.className = `lbl dom ink${i}`;
    el.textContent = text;
    el.title = why;
    this.overlay.appendChild(el);
    this.lits[i] = { el, at, born: now };
  }

  bridge(pathId: string, name: string, counts: string, at: V3, now: number) {
    let L = this.bridges.get(pathId);
    if (!L) {
      const el = document.createElement("div");
      el.className = "lbl brg";
      this.overlay.appendChild(el);
      L = { el, at, born: now };
      this.bridges.set(pathId, L);
    }
    L.at = at;
    L.el.innerHTML = `<span class="nm">${esc(name)}</span><small>${esc(counts)}</small>`;
  }

  state(pathId: string, s: PathState) {
    const L = this.bridges.get(pathId);
    if (!L) return;
    L.el.classList.toggle("struck", s === "struck");
    L.el.classList.toggle("verified", s === "verified");
  }

  lead(pathId: string | null) {
    for (const [id, L] of this.bridges) L.el.classList.toggle("islead", id === pathId);
  }

  /** project(at) returns screen px, or null when behind the camera. Bridge labels that would overlap
   *  are pushed apart vertically (several paths can meet near the same spot). */
  place(project: (at: V3) => [number, number] | null, now: number, fade = true) {
    const put = (L: Label, p: [number, number]) => {
      L.el.style.opacity = fade ? String(Math.min(1, Math.max(0, (now - L.born) / 0.4))) : "1";
      L.el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
    };
    for (const L of this.lits.filter(Boolean)) {
      const p = project(L.at);
      if (!p) { L.el.style.opacity = "0"; continue; }
      put(L, p);
    }
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const shown = [...this.bridges.values()].map((L) => ({ L, p: project(L.at) })).sort((a, b) => (a.p?.[1] ?? 0) - (b.p?.[1] ?? 0));
    for (const { L, p } of shown) {
      if (!p) { L.el.style.opacity = "0"; continue; }
      const w = L.el.offsetWidth, h = L.el.offsetHeight;
      let y = p[1];
      for (let moved = true, n = 0; moved && n < 8; n++) {
        moved = false;
        for (const r of placed) {
          if (Math.abs(p[0] - r.x) < (w + r.w) / 2 + 4 && Math.abs(y - r.y) < (h + r.h) / 2 + 2) { y = r.y + (h + r.h) / 2 + 3; moved = true; }
        }
      }
      placed.push({ x: p[0], y, w, h });
      put(L, [p[0], y]);
    }
  }
}
