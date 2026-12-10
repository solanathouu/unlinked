// Deterministic layout of the literature graph, shared by the 3D scene and the 2D fallback.
// One cluster per literature on a tilted ring; a work's place inside its cluster comes from a hash of its
// OpenAlex id, so a replay draws every dot at the same spot. A work fetched by two literatures sits between
// their clusters and is printed in both inks (overprint).

export type V3 = [number, number, number];

/** Riso inks, in literature order (index = Literature.index). Linear-ish RGB in 0..1 for the shaders. */
export const INKS: V3[] = [
  [1.0, 0.27, 0.56], // fluorescent pink
  [0.22, 0.45, 0.86], // blue
  [0.95, 0.66, 0.06], // golden yellow, deep enough to read once multiplied on paper (a third literature)
  [0.30, 0.74, 0.68], // teal
  [1.0, 0.52, 0.20], // orange
  [0.45, 0.72, 0.30], // green
];
/** Prototype theme (web/proto): a page may set window.__graphTheme before the modules load. */
export type GraphTheme = { bg?: number; dark?: boolean; inks?: V3[]; grid?: V3 | null; path?: V3; grey?: V3; soft?: boolean;
  /** Overview distance factor (1 = default); a page whose answer always flies to a path can come closer while the agents work. */
  near?: number; /** Height of the overview target (default 0.5): lower puts the clusters in the middle of the frame. */ lookY?: number };
export const THEME: GraphTheme = ((globalThis as unknown as { __graphTheme?: GraphTheme }).__graphTheme) ?? {};
if (THEME.inks) INKS.splice(0, INKS.length, ...THEME.inks);
/** Text versions of the same inks, dark enough to read on paper (classes .ink0 .. .ink5 in the page CSS). */
export const inkOf = (i: number) => INKS[((i % INKS.length) + INKS.length) % INKS.length];

/** FNV-1a 32-bit. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32 */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / 1.0; };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const mid = (a: V3, b: V3): V3 => scale(add(a, b), 0.5);
export const mean = (ps: V3[]): V3 => scale(ps.reduce(add, [0, 0, 0] as V3), 1 / Math.max(1, ps.length));
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const HEIGHTS = [-2.5, 3.5, -0.5, 2.0, -1.5, 1.0];

export class Layout {
  readonly radius: number;
  private centres: V3[] = [];
  private subs: V3[][] = [];
  private tops: number[] = [];

  constructor(readonly n: number) {
    this.radius = n <= 2 ? 9 : 9 + 1.2 * n;
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(n, 1)) * Math.PI * 2 + (n === 2 ? 0 : 0.4);
      const c: V3 = [Math.cos(a) * this.radius, HEIGHTS[i % HEIGHTS.length], Math.sin(a) * this.radius * 0.8];
      const r = rng(1000 + i * 7919);
      const subs = [0, 1, 2].map(() => add(c, [gauss(r) * 1.6, gauss(r) * 1.3, gauss(r) * 1.6]));
      this.centres.push(c);
      this.subs.push(subs);
      this.tops.push(Math.max(...subs.map((s) => s[1])));
    }
  }

  centre(i: number): V3 { return this.centres[i] ?? [0, 0, 0]; }

  /** The middle of a literature's cluster (mean of its sub-clusters). */
  clusterMid(i: number): V3 { return mean(this.subs[i] ?? [this.centre(i)]); }

  /** Where the literature's label sits: above its cluster. */
  anchor(i: number): V3 { const m = mean(this.subs[i] ?? [[0, 0, 0]]); return [m[0], (this.tops[i] ?? 0) + 2.4, m[2]]; }

  /** A work inside one literature's cluster. */
  workPos(id: string, lit: number): V3 {
    const r = rng(hash(id));
    const subs = this.subs[lit] ?? [[0, 0, 0]];
    const c = subs[Math.floor(r() * subs.length) % subs.length];
    return add(c, [gauss(r) * 1.15, gauss(r) * 1.0, gauss(r) * 1.15]);
  }

  /** A work fetched by several literatures: between their clusters, nudged toward the middle of the ring. */
  sharedPos(id: string, lits: number[]): V3 {
    const m = mean(lits.map((l) => this.centre(l)));
    const r = rng(hash(id) ^ 0x9e3779b9);
    return add(scale(m, 0.85), [gauss(r) * 0.9, gauss(r) * 0.8 + 0.5, gauss(r) * 0.9]);
  }

  /** The bridge concept node of a path: above the middle of its two ends, offset by a hash of its id. */
  bridgePos(id: string, from: V3, to: V3, k = 0): V3 {
    const r = rng(hash(id));
    const m = mid(from, to);
    // several bridges between the same two literatures fan out along the gap and in depth, a little higher
    // each time, instead of stacking on one vertical (their labels would cover each other)
    const dx = to[0] - from[0], dz = to[2] - from[2], len = Math.max(1e-6, Math.hypot(dx, dz));
    const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
    const along = side * 2.2, across = side * 1.4;
    const lift = 2.6 + Math.min(4, dist(from, to) * 0.1) + k * 2.4;
    return add(m, [(dx / len) * along - (dz / len) * across + gauss(r) * 0.6, lift + gauss(r) * 0.6, (dz / len) * along + (dx / len) * across + gauss(r) * 0.6]);
  }

  /** The bridge of a concordance: above the middle of the literatures it meets, k-th of its kind higher up. */
  starPos(id: string, ends: V3[], k = 0): V3 {
    const r = rng(hash(id));
    const m = mean(ends);
    return add(m, [gauss(r) * 0.5, 4.2 + k * 2.6 + gauss(r) * 0.4, gauss(r) * 0.5]);
  }

  /** Every point the scene can show, for framing. */
  extent(): number { return this.radius + 4; }
}

/** Sizes of a dot, in shader units, from its id (so a replay is identical). */
export const dotSize = (id: string) => 0.38 + (hash(id + "s") % 1000) / 1000 * 0.12; // a slight spread, so a work cited by a lit path (printed larger) stands out
