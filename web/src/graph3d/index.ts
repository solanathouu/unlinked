// Picks the graph view: the three.js scene, or the still 2D drawing without WebGL or with
// prefers-reduced-motion (or ?flat=1).
import { makeFlat } from "./flat.ts";
import type { GraphView } from "./model.ts";
import { makeScene } from "./scene3d.ts";

export type { GraphView, PathState } from "./model.ts";
export { inkOf } from "./layout.ts";

function webglWorks(): boolean {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

export function makeView(canvas: HTMLCanvasElement, overlay: HTMLElement, o: { capture: boolean; flat: boolean }): GraphView {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!o.flat && !reduce && webglWorks()) {
    try { return makeScene(canvas, overlay, { capture: o.capture }); } catch { /* fall through to 2D */ }
  }
  const fresh = canvas.cloneNode() as HTMLCanvasElement; // a canvas that tried WebGL cannot give a 2D context
  canvas.replaceWith(fresh);
  return makeFlat(fresh, overlay);
}
