import { connectDb } from "./db";
import { Category } from "./admin/models";
import { CATEGORY_RULES } from "./taxonomy";

/**
 * The live category list. Source of truth is the Category collection (seeded from taxonomy.ts and edited by the admin
 * assistant). Until it has been seeded, the built-in 13 from taxonomy.ts are used, so nothing breaks. Slugs are
 * permanent (they are in URLs); only labels can change.
 *
 * NOT cached on purpose: a separately cached copy did not refresh reliably when the admin changed a name. Instead these
 * are read INSIDE the cached storefront queries in fabrics.ts (getCategoryCounts, cards, covers...), which carry the
 * "fabrics" tag, so a category change refreshes everything together. Pages get the list from getCategoryCounts().
 */
export interface CategoryItem {
  slug: string;
  label: string;
}

export async function readCategories(): Promise<CategoryItem[]> {
  try {
    await connectDb();
    const docs = await Category.find().sort({ order: 1, label: 1 }).lean();
    return docs.length ? docs.map((d) => ({ slug: d.slug, label: d.label })) : CATEGORY_RULES.map((r) => ({ slug: r.slug, label: r.label }));
  } catch (err) {
    console.warn("[categories] DB unavailable, falling back to built-in taxonomy:", (err as Error).message);
    return CATEGORY_RULES.map((r) => ({ slug: r.slug, label: r.label }));
  }
}

/** slug -> display name. */
export async function readCategoryLabels(): Promise<Record<string, string>> {
  return Object.fromEntries((await readCategories()).map((c) => [c.slug, c.label]));
}

/** For request-time code (API routes). */
export async function isCategorySlug(slug: string): Promise<boolean> {
  return slug in (await readCategoryLabels());
}
