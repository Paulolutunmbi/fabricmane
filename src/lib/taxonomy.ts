/**
 * Catalogue taxonomy: one top-level section, "Fabrics", with one category per material/type word that
 * actually appears in the product names. There is no audience level (no Men/Ladies/General): a name like
 * "Men's Polish Lux Lace" is simply a Lace fabric and keeps its full name.
 *
 * `category` is stored as the slug (e.g. "lace"); labels live here. A fabric whose name has no category
 * word keeps an empty category: it stays published and shows in search and in "All fabrics", but not
 * under any category. Pure functions, no dependencies, so scripts and the storefront share the rules.
 * Rules are checked in order; the first match wins (e.g. "velvet ... lace" is Velvet, not Lace).
 */

export const SECTION_LABEL = "Fabrics";

interface CategoryRule {
  slug: string;
  label: string;
  pattern: RegExp;
}

/** Approved categories (owner, 28 Oct 2026), in priority order. */
export const CATEGORY_RULES: readonly CategoryRule[] = [
  { slug: "velvet", label: "Velvet", pattern: /velvet/i },
  { slug: "organza", label: "Organza", pattern: /organza/i },
  { slug: "brocade-damask", label: "Brocade & Damask", pattern: /brocade|damask/i },
  { slug: "wax", label: "Wax", pattern: /\bwax\b/i },
  { slug: "cashmere", label: "Cashmere", pattern: /cashmer(?:e|ry)/i },
  { slug: "wool", label: "Wool", pattern: /\bwool\b/i },
  { slug: "lace", label: "Lace", pattern: /\blace\b|chantilly/i },
  { slug: "silk", label: "Silk", pattern: /\bsilk\b/i },
  { slug: "chiffon", label: "Chiffon", pattern: /chiffon/i },
  { slug: "head-tie", label: "Head-tie", pattern: /head-?\s?tie/i },
  { slug: "mesh", label: "Mesh", pattern: /\bmesh\b/i },
  { slug: "jacquard", label: "Jacquard", pattern: /jacquard/i },
  { slug: "cotton", label: "Cotton", pattern: /\bcotton\b/i },
];

/** Category slug for a fabric name, or null when the name has no category word. */
export function categoryOf(name: string): string | null {
  return CATEGORY_RULES.find((r) => r.pattern.test(name))?.slug ?? null;
}

const LABELS = new Map(CATEGORY_RULES.map((r) => [r.slug, r.label]));

export function categoryLabel(slug: string): string {
  return LABELS.get(slug) ?? slug;
}

export function isCategorySlug(slug: string): boolean {
  return LABELS.has(slug);
}
