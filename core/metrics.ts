// Ranking metrics. All accept optional per-item weights (bootstrap counts times prevalence weights).

/** Indices sorted by score ascending. */
export const sortAsc = (s: ArrayLike<number>): Int32Array =>
  Int32Array.from({ length: s.length }, (_, i) => i).sort((a, b) => s[a] - s[b]);

/** ROC AUC (Mann-Whitney U, ties count one half). order = sortAsc(scores). */
export function rocAuc(scores: ArrayLike<number>, y: ArrayLike<number>, w?: ArrayLike<number>, order: Int32Array = sortAsc(scores)): number {
  let negBelow = 0, num = 0, wPos = 0, wNeg = 0;
  let k = 0;
  const n = order.length;
  while (k < n) {
    let gPos = 0, gNeg = 0;
    const s = scores[order[k]];
    while (k < n && scores[order[k]] === s) {
      const i = order[k];
      const wi = w ? w[i] : 1;
      if (y[i]) gPos += wi;
      else gNeg += wi;
      k++;
    }
    num += gPos * (negBelow + 0.5 * gNeg);
    negBelow += gNeg;
    wPos += gPos;
    wNeg += gNeg;
  }
  return wPos > 0 && wNeg > 0 ? num / (wPos * wNeg) : NaN;
}

/** Average precision (area under the precision-recall step curve), ties grouped. */
export function averagePrecision(scores: ArrayLike<number>, y: ArrayLike<number>, w?: ArrayLike<number>, order: Int32Array = sortAsc(scores)): number {
  let totPos = 0;
  for (let i = 0; i < scores.length; i++) if (y[i]) totPos += w ? w[i] : 1;
  if (totPos === 0) return NaN;
  let tp = 0, fp = 0, ap = 0;
  let k = order.length - 1;
  while (k >= 0) {
    const s = scores[order[k]];
    let gPos = 0, gNeg = 0;
    while (k >= 0 && scores[order[k]] === s) {
      const i = order[k];
      const wi = w ? w[i] : 1;
      if (y[i]) gPos += wi;
      else gNeg += wi;
      k--;
    }
    tp += gPos;
    fp += gNeg;
    if (gPos > 0) ap += (gPos / totPos) * (tp / (tp + fp));
  }
  return ap;
}

/**
 * Rank (1-based) of the first positive among candidates sorted by score descending.
 * Ties are resolved pessimistically-optimistically on average: the expected rank of the
 * first positive when tied items are in random order.
 */
export function firstPositiveRank(scores: ArrayLike<number>, y: ArrayLike<number>): number {
  // count candidates strictly above the best positive score
  let best = -Infinity;
  for (let i = 0; i < scores.length; i++) if (y[i] && scores[i] > best) best = scores[i];
  if (best === -Infinity) return Infinity;
  let above = 0, tiedPos = 0, tiedNeg = 0;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > best) above++;
    else if (scores[i] === best) {
      if (y[i]) tiedPos++;
      else tiedNeg++;
    }
  }
  // expected position of the first positive among tiedPos positives and tiedNeg negatives in random order
  return above + 1 + tiedNeg / (tiedPos + 1);
}

/** Hit@k: 1 if the first positive is within the top k. Uses the expected rank under random tie order. */
export const hitAt = (rank: number, k: number): number => (rank <= k ? 1 : 0);
