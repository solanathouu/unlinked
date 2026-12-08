// Mechanism-like MeSH categories (protocol v2, item 4). Browser-safe (no node: imports).
// Accepts 3-character tree prefixes ("G09", "C23") or bare letters ("D", "G") for categories
// whose subtree does not matter to the rule.

export const MECHANISM_PREFIXES = ["D", "G", "F01", "F02", "C23"];

export function isMechanism(categories: readonly string[] | undefined): boolean {
  return !!categories && categories.some((t) => MECHANISM_PREFIXES.some((p) => t.startsWith(p)));
}
