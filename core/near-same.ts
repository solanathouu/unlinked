// The analyst's rule for a bridge that only restates one end ("thermal runaway propagation" for "thermal runaway").
// Its own module so the page can apply the same rule without loading the agents.

const STOP = new Set(["of", "in", "the", "and", "a", "an", "to", "for", "on", "with", "by"]);
/** A word's stem: plural dropped, then a noun or adjective ending of 4+ letter stems ("pollutants", "pollution" -> "pollut"). */
const stem = (w: string) => {
  const sing = w.replace(/ies$/, "y").replace(/s$/, "");
  const m = sing.match(/^(.{4,}?)(ation|ion|ant|ent|ive|al)$/);
  return m ? m[1] : sing;
};
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem));

/** True when one name restates the other: same word stems (plural, endings such as -ion and -ant, and stop words aside), one word set inside the other, or one name inside the other. */
export function nearSame(x: string, y: string): boolean {
  const cx = x.toLowerCase().replace(/[^a-z0-9]/g, ""), cy = y.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (cx.length >= 4 && cy.length >= 4 && (cx.includes(cy) || cy.includes(cx))) return true;
  const tx = tokens(x), ty = tokens(y);
  if (!tx.size || !ty.size) return false;
  const inside = (p: Set<string>, q: Set<string>) => [...p].every((w) => q.has(w));
  return inside(tx, ty) || inside(ty, tx);
}
