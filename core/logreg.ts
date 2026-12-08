// L2-penalised logistic regression fitted by Newton / IRLS. Deterministic.
// X is row-major: X[i * d + k].

export interface Scaler {
  mean: number[];
  std: number[];
}

export interface LogReg {
  coef: number[]; // on standardised inputs
  intercept: number;
  scaler: Scaler;
  iterations: number;
  converged: boolean;
}

export function fitScaler(X: Float64Array, n: number, d: number): Scaler {
  const mean = new Array<number>(d).fill(0);
  const std = new Array<number>(d).fill(0);
  for (let i = 0; i < n; i++) for (let k = 0; k < d; k++) mean[k] += X[i * d + k];
  for (let k = 0; k < d; k++) mean[k] /= n;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < d; k++) {
      const z = X[i * d + k] - mean[k];
      std[k] += z * z;
    }
  for (let k = 0; k < d; k++) std[k] = Math.sqrt(std[k] / n) || 1;
  return { mean, std };
}

export const sigmoid = (z: number): number => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

/** Solve A x = b for symmetric positive definite A (d x d, row-major) by Cholesky. */
export function solveSPD(A: number[], b: number[], d: number): number[] {
  const L = new Array<number>(d * d).fill(0);
  for (let i = 0; i < d; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * d + j];
      for (let k = 0; k < j; k++) s -= L[i * d + k] * L[j * d + k];
      if (i === j) L[i * d + i] = Math.sqrt(Math.max(s, 1e-12));
      else L[i * d + j] = s / L[j * d + j];
    }
  }
  const y = new Array<number>(d).fill(0);
  for (let i = 0; i < d; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i * d + k] * y[k];
    y[i] = s / L[i * d + i];
  }
  const x = new Array<number>(d).fill(0);
  for (let i = d - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < d; k++) s -= L[k * d + i] * x[k];
    x[i] = s / L[i * d + i];
  }
  return x;
}

export interface FitOptions {
  lambda?: number; // L2 on coefficients, not on the intercept
  weights?: ArrayLike<number>; // per-row weights (bootstrap counts, prevalence weights)
  maxIter?: number;
  tol?: number;
  scaler?: Scaler | null; // null = no standardisation
  init?: { coef: number[]; intercept: number }; // warm start (bootstrap refits)
}

export function fitLogReg(X: Float64Array, y: ArrayLike<number>, n: number, d: number, opts: FitOptions = {}): LogReg {
  const lambda = opts.lambda ?? 1e-4;
  const maxIter = opts.maxIter ?? 50;
  const tol = opts.tol ?? 1e-10;
  const scaler = opts.scaler === null ? { mean: new Array(d).fill(0), std: new Array(d).fill(1) } : (opts.scaler ?? fitScaler(X, n, d));
  const D = d + 1; // last = intercept
  let beta = opts.init ? [...opts.init.coef, opts.init.intercept] : new Array<number>(D).fill(0);
  const z = new Float64Array(D);
  let W = 0;
  for (let i = 0; i < n; i++) W += opts.weights ? opts.weights[i] : 1;
  let it = 0;
  let converged = false;
  for (; it < maxIter; it++) {
    const H = new Array<number>(D * D).fill(0);
    const g = new Array<number>(D).fill(0);
    for (let i = 0; i < n; i++) {
      const wi = opts.weights ? opts.weights[i] : 1;
      if (wi === 0) continue;
      let eta = beta[d];
      for (let k = 0; k < d; k++) {
        z[k] = (X[i * d + k] - scaler.mean[k]) / scaler.std[k];
        eta += beta[k] * z[k];
      }
      z[d] = 1;
      const p = sigmoid(eta);
      const r = (p - y[i]) * wi;
      const s = Math.max(p * (1 - p), 1e-12) * wi;
      for (let a = 0; a < D; a++) {
        g[a] += r * z[a];
        const sa = s * z[a];
        for (let b = 0; b <= a; b++) H[a * D + b] += sa * z[b];
      }
    }
    // normalise by total weight so lambda is per-sample, add penalty
    for (let a = 0; a < D; a++) {
      g[a] /= W;
      for (let b = 0; b <= a; b++) {
        H[a * D + b] /= W;
        H[b * D + a] = H[a * D + b];
      }
    }
    for (let k = 0; k < d; k++) {
      g[k] += lambda * beta[k];
      H[k * D + k] += lambda;
    }
    const step = solveSPD(H, g, D);
    let maxStep = 0;
    beta = beta.map((b, k) => {
      maxStep = Math.max(maxStep, Math.abs(step[k]));
      return b - step[k];
    });
    if (maxStep < tol) {
      converged = true;
      it++;
      break;
    }
  }
  return { coef: beta.slice(0, d), intercept: beta[d], scaler, iterations: it, converged };
}

/** Linear predictor (logit) of one row. */
export function logit(m: LogReg, x: ArrayLike<number>): number {
  let eta = m.intercept;
  for (let k = 0; k < m.coef.length; k++) eta += m.coef[k] * ((x[k] - m.scaler.mean[k]) / m.scaler.std[k]);
  return eta;
}
