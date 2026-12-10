// What the graph shows, independent of how it is drawn (3D scene or 2D fallback): the works fetched per
// literature, the paths the analyst lit, and their state after the critic. Filled only from AgentEvents.
import type { LeadPath, WorkDot } from "../agent/events.ts";
import { Layout, mean, type V3 } from "./layout.ts";

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export type PathState = "found" | "verified" | "struck";

export type Dot = { id: string; lit: number; pos: V3 };
export type Work = { id: string; year: number; lits: number[]; pos: V3 };
export type PathGeo = {
  path: LeadPath;
  state: PathState;
  /** Order of arrival, 0-based. */
  ord: number;
  start: V3;
  end: V3;
  bridge: V3;
  /** Fetched evidence works on each side (their positions). */
  evFrom: V3[];
  evTo: V3[];
  /** A concordance (one bridge met by 3 or 4 literatures): the ends of its spokes past the first two. */
  more: V3[];
  /** The literatures the path joins: its two ends, or every spoke of a concordance. */
  lits: number[];
};

export class GraphModel {
  layout = new Layout(0);
  labels: { label: string; why: string }[] = [];
  works = new Map<string, Work>();
  paths = new Map<string, PathGeo>();
  perLit: number[] = [];

  plan(lits: { label: string; why: string }[]) {
    this.layout = new Layout(lits.length);
    this.labels = lits;
    this.perLit = lits.map(() => 0);
  }

  /** Adds a page of works. Returns the dots to draw: new ones, and works that moved because a second
   *  literature also fetched them (they are re-placed between clusters and get a second ink). */
  addWorks(lit: number, works: WorkDot[]): { added: Dot[]; moved: Work[] } {
    const added: Dot[] = [], moved: Work[] = [];
    for (const w of works) {
      const known = this.works.get(w.id);
      if (!known) {
        const pos = this.layout.workPos(w.id, lit);
        this.works.set(w.id, { id: w.id, year: w.year, lits: [lit], pos });
        added.push({ id: w.id, lit, pos });
        this.perLit[lit] = (this.perLit[lit] ?? 0) + 1;
      } else if (!known.lits.includes(lit)) {
        known.lits.push(lit);
        known.pos = this.layout.sharedPos(w.id, known.lits);
        moved.push(known);
        added.push({ id: w.id, lit, pos: known.pos });
        this.perLit[lit] = (this.perLit[lit] ?? 0) + 1;
      }
    }
    return { added, moved };
  }

  addPath(p: LeadPath): PathGeo {
    // evidence works printed only in this literature (works shared by several sit between clusters)
    const side = (lit: number) => [...new Set(p.works)].map((id) => this.works.get(id)).filter((w): w is Work => !!w && w.lits.length === 1 && w.lits[0] === lit).map((w) => w.pos);
    const evFrom = side(p.from), evTo = side(p.to);
    // the path leaves from the middle of the literature's cluster, pulled a little toward its evidence
    const end_ = (lit: number, ev: V3[]): V3 => { const c = this.layout.clusterMid(lit); return ev.length ? lerp(c, mean(ev), 0.6) : c; };
    const start = end_(p.from, evFrom), end = end_(p.to, evTo);
    const old = this.paths.get(p.pathId);
    const spokes = p.kind === "concordance" && p.spokes && p.spokes.length > 2 ? p.spokes : null;
    let bridge: V3, more: V3[] = [];
    if (spokes) {
      // a concordance is a star: its bridge above the middle of the literatures it meets, one spoke to each;
      // several concordances stack upward
      more = spokes.slice(2).map((sp) => this.layout.clusterMid(sp.lit));
      const k = [...this.paths.values()].filter((o) => o.path.pathId !== p.pathId && o.more.length).length;
      bridge = this.layout.starPos(p.bridge.id + p.pathId, [start, end, ...more], k);
    } else {
      // paths between the same two literatures get their bridge nodes stacked apart
      const k = [...this.paths.values()].filter((o) => o.path.pathId !== p.pathId && !o.more.length && ((o.path.from === p.from && o.path.to === p.to) || (o.path.from === p.to && o.path.to === p.from))).length;
      bridge = this.layout.bridgePos(p.bridge.id + p.pathId, start, end, k);
    }
    const lits = spokes ? spokes.map((sp) => sp.lit) : [p.from, p.to];
    const g: PathGeo = { path: p, state: old?.state ?? "found", ord: old?.ord ?? this.paths.size, start, end, bridge, evFrom, evTo, more, lits };
    this.paths.set(p.pathId, g);
    return g;
  }

  clear() {
    this.layout = new Layout(0);
    this.labels = [];
    this.works.clear();
    this.paths.clear();
    this.perLit = [];
  }
}

/** The counts under a bridge's label: works with each literature it joins (each spoke of a concordance). */
export const bridgeCounts = (p: LeadPath): string[] =>
  p.kind === "concordance" && p.spokes?.length
    ? p.spokes.map((sp, i, all) => `${sp.n} ${i === 0 ? "papers " : ""}with ${sp.term.name}${i < all.length - 1 ? "," : ""}`)
    : [`${p.n_ab} papers with ${p.a.name},`, `${p.n_bc} with ${p.c.name}`];

/** What the page asks of a graph view. Both the WebGL scene and the 2D fallback implement it. */
export interface GraphView {
  readonly kind: "webgl" | "flat";
  plan(lits: { label: string; why: string }[]): void;
  addWorks(lit: number, works: WorkDot[]): void;
  addPath(p: LeadPath): void;
  setPathState(pathId: string, s: PathState): void;
  /** Fly to a path (null: back to the whole graph). */
  focus(pathId: string | null): void;
  /** The line between two literatures, with what the graph says about it (how many works name both). */
  gap(from: number, to: number, n: number, text: string): void;
  /** Lights a path while the pointer is on its lead or its label (null: none). */
  hover(pathId: string | null): void;
  /** Space covered by overlays on the right, at the bottom and at the top, in CSS px, so the graph centres in the rest. */
  setInsets(right: number, bottom: number, top?: number): void;
  resize(): void;
  /** Ends every running animation (capture mode). */
  settle(): void;
  clear(): void;
  /** Capture mode, 3D only (the video's opening shot): focus a path and place the camera at progress p in
   *  [0, 1] of a flight along it, render one frame now (no wall clock), resolve once it is on the canvas. */
  fly?(pathId: string, p: number): Promise<void>;
  /** Capture mode: render once and pin the frame as an image (headless Chrome does not composite WebGL). */
  pin(): void;
  readonly model: GraphModel;
}
