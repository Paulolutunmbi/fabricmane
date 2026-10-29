import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { CATEGORY_RULES } from "../taxonomy";
import { Category } from "./models";

export interface CategoryInfo {
  slug: string;
  label: string;
  count: number;
}

/** The category list: from the database once seeded (scripts/seed-categories.ts), otherwise the built-in 13 from taxonomy.ts. */
async function baseCategories(): Promise<{ slug: string; label: string }[]> {
  await connectDb();
  const docs = await Category.find().sort({ order: 1, label: 1 }).lean();
  return docs.length ? docs.map((d) => ({ slug: d.slug, label: d.label })) : CATEGORY_RULES.map((r) => ({ slug: r.slug, label: r.label }));
}

/** Categories with the number of live fabrics in each. */
export async function listCategories(): Promise<{ categories: CategoryInfo[]; uncategorised: number }> {
  const base = await baseCategories();
  const rows = (await Fabric.aggregate([
    { $match: { type: "fabric", deletedAt: null, status: { $ne: "archived" } } },
    { $group: { _id: "$category", n: { $sum: 1 } } },
  ])) as { _id: string | null; n: number }[];
  const counts = new Map(rows.map((r) => [r._id ?? "", r.n]));
  return { categories: base.map((c) => ({ ...c, count: counts.get(c.slug) ?? 0 })), uncategorised: counts.get("") ?? 0 };
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Category slug for what the owner typed (the slug or the display name, any case). Null when it does not exist. */
export async function resolveCategory(input: string): Promise<string | null> {
  const want = norm(input);
  if (!want) return null;
  const base = await baseCategories();
  return base.find((c) => norm(c.slug) === want || norm(c.label) === want)?.slug ?? null;
}

export async function categoryLabelOf(slug: string): Promise<string> {
  if (!slug) return "Uncategorised";
  return (await baseCategories()).find((c) => c.slug === slug)?.label ?? slug;
}
