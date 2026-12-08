// Link prediction features on a term co-occurrence graph as of a cutoff.
// Pure functions, no I/O. Terms are dense integer indices 0..nTerms-1.

export interface Edge {
  u: number;
  v: number;
  n: number; // number of works co-mentioning u and v before the cutoff
}

/** Compressed sparse row graph, neighbour lists sorted by index. */
export interface CoGraph {
  nTerms: number;
  nWorks: number; // N_T: works before the cutoff with at least one term
  df: Float64Array; // works mentioning each term before the cutoff
  offsets: Int32Array; // length nTerms + 1
  nbr: Int32Array;
  w: Float64Array;
  deg: Int32Array;
  idf: Float64Array; // ln(N_T / df)
  invLogDeg: Float64Array; // 1 / ln(deg), 0 when deg < 2
  invDeg: Float64Array;
  norm: Float64Array; // L2 norm of the TF-IDF neighbour profile
}

export const FEATURE_NAMES = [
  "cn",
  "jaccard",
  "aa",
  "ra",
  "pa",
  "wl_max",
  "wl_sum",
  "support",
  "deg_min",
  "deg_max",
  "cosine",
  "wl_max_noidf",
  "wl_sum_noidf",
] as const;
export type FeatureName = (typeof FEATURE_NAMES)[number];
export const NF = FEATURE_NAMES.length;
export const F: Record<FeatureName, number> = Object.fromEntries(
  FEATURE_NAMES.map((n, i) => [n, i]),
) as Record<FeatureName, number>;

export function buildGraph(nTerms: number, nWorks: number, df: ArrayLike<number>, edges: Edge[]): CoGraph {
  const deg = new Int32Array(nTerms);
  for (const e of edges) {
    if (e.u === e.v || e.n <= 0) continue;
    deg[e.u]++;
    deg[e.v]++;
  }
  const offsets = new Int32Array(nTerms + 1);
  for (let i = 0; i < nTerms; i++) offsets[i + 1] = offsets[i] + deg[i];
  const fill = offsets.slice(0, nTerms);
  const nbr = new Int32Array(offsets[nTerms]);
  const w = new Float64Array(offsets[nTerms]);
  for (const e of edges) {
    if (e.u === e.v || e.n <= 0) continue;
    nbr[fill[e.u]] = e.v;
    w[fill[e.u]++] = e.n;
    nbr[fill[e.v]] = e.u;
    w[fill[e.v]++] = e.n;
  }
  // sort each neighbour list by index
  for (let i = 0; i < nTerms; i++) {
    const s = offsets[i];
    const e = offsets[i + 1];
    if (e - s < 2) continue;
    const idx = Array.from({ length: e - s }, (_, k) => k);
    const ns = nbr.slice(s, e);
    const ws = w.slice(s, e);
    idx.sort((a, b) => ns[a] - ns[b]);
    for (let k = 0; k < idx.length; k++) {
      nbr[s + k] = ns[idx[k]];
      w[s + k] = ws[idx[k]];
    }
  }
  const dfa = Float64Array.from(df);
  const idf = new Float64Array(nTerms);
  const invLogDeg = new Float64Array(nTerms);
  const invDeg = new Float64Array(nTerms);
  for (let i = 0; i < nTerms; i++) {
    idf[i] = dfa[i] > 0 ? Math.log(nWorks / dfa[i]) : 0;
    invLogDeg[i] = deg[i] >= 2 ? 1 / Math.log(deg[i]) : 0;
    invDeg[i] = deg[i] > 0 ? 1 / deg[i] : 0;
  }
  const norm = new Float64Array(nTerms);
  for (let i = 0; i < nTerms; i++) {
    let s2 = 0;
    for (let k = offsets[i]; k < offsets[i + 1]; k++) {
      const x = w[k] * idf[nbr[k]];
      s2 += x * x;
    }
    norm[i] = Math.sqrt(s2);
  }
  return { nTerms, nWorks, df: dfa, offsets, nbr, w, deg, idf, invLogDeg, invDeg, norm };
}

/** Edge weight n(u, v) in the graph, 0 if absent (binary search). */
export function edgeWeight(g: CoGraph, u: number, v: number): number {
  let lo = g.offsets[u];
  let hi = g.offsets[u + 1] - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const x = g.nbr[mid];
    if (x === v) return g.w[mid];
    if (x < v) lo = mid + 1;
    else hi = mid - 1;
  }
  return 0;
}

/**
 * Raw features of the pair {u, v}, written into out (length NF).
 * Optional overrides let the per-hypothesis bootstrap pass resampled counts:
 * wu/wv give n(u, b) and n(v, b) by neighbour position; degU/degV/dfU/dfV replace the endpoints' values.
 */
export function pairFeatures(
  g: CoGraph,
  u: number,
  v: number,
  out: Float64Array = new Float64Array(NF),
  ov?: { wu: Float64Array; wv: Float64Array; degU: number; degV: number; dfU: number; dfV: number },
): Float64Array {
  const { offsets, nbr, w, idf, invLogDeg, invDeg } = g;
  const dfU = ov ? ov.dfU : g.df[u];
  const dfV = ov ? ov.dfV : g.df[v];
  const degU = ov ? ov.degU : g.deg[u];
  const degV = ov ? ov.degV : g.deg[v];
  let i = offsets[u];
  const ie = offsets[u + 1];
  let j = offsets[v];
  const je = offsets[v + 1];
  let cn = 0, aa = 0, ra = 0, wlMax = 0, wlSum = 0, sup = 0, dot = 0, wl0Max = 0, wl0Sum = 0;
  while (i < ie && j < je) {
    const a = nbr[i];
    const b = nbr[j];
    if (a < b) i++;
    else if (a > b) j++;
    else {
      const nu = ov ? ov.wu[i - offsets[u]] : w[i];
      const nv = ov ? ov.wv[j - offsets[v]] : w[j];
      if (nu > 0 && nv > 0) {
        cn++;
        aa += invLogDeg[a];
        ra += invDeg[a];
        const m0 = Math.min(dfU > 0 ? nu / dfU : 0, dfV > 0 ? nv / dfV : 0);
        const m = m0 * idf[a];
        wlSum += m;
        if (m > wlMax) wlMax = m;
        wl0Sum += m0;
        if (m0 > wl0Max) wl0Max = m0;
        sup += Math.min(nu, nv);
        dot += nu * nv * idf[a] * idf[a];
      }
      i++;
      j++;
    }
  }
  const union = degU + degV - cn;
  out[0] = cn;
  out[1] = union > 0 ? cn / union : 0;
  out[2] = aa;
  out[3] = ra;
  out[4] = degU * degV;
  out[5] = wlMax;
  out[6] = wlSum;
  out[7] = sup;
  out[8] = Math.min(degU, degV);
  out[9] = Math.max(degU, degV);
  const nn = g.norm[u] * g.norm[v];
  out[10] = nn > 0 ? dot / nn : 0;
  out[11] = wl0Max;
  out[12] = wl0Sum;
  return out;
}

/** Feature sets used by the models, as column indices into the raw feature vector. */
export const FEATURE_SETS: Record<string, FeatureName[]> = {
  full: ["cn", "jaccard", "aa", "ra", "pa", "wl_max", "wl_sum", "support", "deg_min", "deg_max"],
  // post hoc variant (protocol amendment A1): registered features + vector similarity
  full_cos: ["cn", "jaccard", "aa", "ra", "pa", "wl_max", "wl_sum", "support", "deg_min", "deg_max", "cosine"],
  no_path: ["deg_min", "deg_max"],
  no_idf: ["cn", "jaccard", "aa", "ra", "pa", "wl_max_noidf", "wl_sum_noidf", "support", "deg_min", "deg_max"],
};

/** Model input transform: log1p of every feature except jaccard and cosine. */
export function transform(raw: Float64Array, cols: FeatureName[], out: Float64Array = new Float64Array(cols.length)): Float64Array {
  for (let k = 0; k < cols.length; k++) {
    const name = cols[k];
    const x = raw[F[name]];
    out[k] = name === "jaccard" || name === "cosine" ? x : Math.log1p(x);
  }
  return out;
}
