// The analyst's rule for a bridge that only restates one end ("thermal runaway propagation" for "thermal runaway").
// Its own module so the page can apply the same rule without loading the agents.

const STOP = new Set(["of", "in", "the", "and", "a", "an", "to", "for", "on", "with", "by"]);
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map((w) => w.replace(/(ies)$/, "y").replace(/s$/, "")));

/** True when one name restates the other: same words (plural and stop words aside), one word set inside the other, or one name inside the other. */
export function nearSame(x: string, y: string): boolean {
  const cx = x.toLowerCase().replace(/[^a-z0-9]/g, ""), cy = y.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (cx.length >= 4 && cy.length >= 4 && (cx.includes(cy) || cy.includes(cx))) return true;
  const tx = tokens(x), ty = tokens(y);
  if (!tx.size || !ty.size) return false;
  const inside = (p: Set<string>, q: Set<string>) => [...p].every((w) => q.has(w));
  return inside(tx, ty) || inside(ty, tx);
}
