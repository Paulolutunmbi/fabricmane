import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { connectDb } from "./db";
import { Fabric } from "./Fabric";
import { Look } from "./Look";
import { CATEGORY_COVERS, HERO_CATEGORIES } from "./covers";
import { readCategories, readCategoryLabels, type CategoryItem } from "./categories";
import { categoryOf } from "./taxonomy";
import type { SortKey } from "./sort";
import type { FabricCardData, FabricDetailData, FabricPage, LookData, TestimonialData } from "./fabric-types";

/**
 * Read-only storefront queries. Server-side only. Every query is limited to published records, and
 * catalogue queries to type "fabric": customer photos never appear in the catalogue, counts or search.
 */
export const PAGE_SIZE = 24;
const FABRIC_ID = /^FB-\d{6}$/;
const PUBLIC_FABRIC = { type: "fabric", status: "published" } as const;

interface RawFabric {
  fabricId: string;
  name?: string;
  category?: string;
  price?: number | null;
  priceUnit?: string | null;
  description?: string;
  colors?: string[];
  images?: { url: string; width?: number; height?: number }[];
}

const CARD_FIELDS = { fabricId: 1, name: 1, category: 1, price: 1, priceUnit: 1, images: { $slice: 1 } } as const;
const CARD_PROJECT = { fabricId: 1, name: 1, category: 1, price: 1, priceUnit: 1, images: { $slice: ["$images", 1] } } as const;

function toCard(d: RawFabric, labels: Record<string, string>): FabricCardData | null {
  const img = d.images?.[0];
  if (!img) return null;
  return {
    fabricId: d.fabricId,
    name: d.name ?? "",
    category: d.category ?? "",
    categoryLabel: d.category ? (labels[d.category] ?? d.category) : "",
    price: d.price ?? null,
    priceUnit: d.priceUnit ?? null,
    image: { url: img.url, width: img.width ?? 800, height: img.height ?? 1000 },
  };
}

const cards = async (docs: RawFabric[]): Promise<FabricCardData[]> => {
  const labels = await readCategoryLabels();
  return docs.map((d) => toCard(d, labels)).filter((c): c is FabricCardData => c !== null);
};

/**
 * One page of fabrics, sorted on the server. `text` = relevance-ranked text search (the default order for search).
 * Fetches one extra row to know whether more exist.
 *  - default: fabric ID ascending (search: relevance, then ID)
 *  - newest: fabric ID descending (all fabrics were imported within a few days, so ID order is import order)
 *  - name: A-Z, case-insensitive
 *  - price-asc / price-desc: by `priceSort` (per-yard equivalent); sets and "Enquire for Price" (no priceSort) always last
 */
async function findPage(filter: Record<string, unknown>, page: number, text: boolean, sort: SortKey): Promise<FabricPage> {
  await connectDb();
  const skip = (page - 1) * PAGE_SIZE;
  let docs: RawFabric[];

  if (sort === "price-asc" || sort === "price-desc" || sort === "name") {
    const order: Record<string, 1 | -1> =
      sort === "name"
        ? { nameKey: 1, fabricId: 1 }
        : { noPrice: 1, priceSort: sort === "price-asc" ? 1 : -1, fabricId: 1 };
    docs = (await Fabric.aggregate([
      { $match: filter }, // a $text match must be the first stage
      {
        $addFields: {
          noPrice: { $cond: [{ $isNumber: "$priceSort" }, 0, 1] },
          nameKey: { $toLower: { $ifNull: ["$name", ""] } },
        },
      },
      { $sort: order },
      { $skip: skip },
      { $limit: PAGE_SIZE + 1 },
      { $project: CARD_PROJECT },
    ])) as RawFabric[];
  } else {
    const ranked = text && sort === "default";
    const query = Fabric.find(filter).select(ranked ? { ...CARD_FIELDS, score: { $meta: "textScore" } } : CARD_FIELDS);
    query.sort(sort === "newest" ? { fabricId: -1 } : ranked ? { score: { $meta: "textScore" }, fabricId: 1 } : { fabricId: 1 });
    docs = (await query.skip(skip).limit(PAGE_SIZE + 1).lean()) as unknown as RawFabric[];
  }
  return { items: await cards(docs.slice(0, PAGE_SIZE)), hasMore: docs.length > PAGE_SIZE };
}

/** A seeded random page keeps the order stable while the user loads more results. */
async function findRandomPage(filter: Record<string, unknown>, page: number, seed: number): Promise<FabricPage> {
  await connectDb();
  const docs = (await Fabric.aggregate([
    { $match: filter },
    {
      $addFields: {
        randomKey: {
          $mod: [
            {
              $add: [
                { $multiply: [{ $convert: { input: { $substrBytes: ["$fabricId", 3, 6] }, to: "double", onError: 0, onNull: 0 } }, 1103515245] },
                seed,
              ],
            },
            2147483647,
          ],
        },
      },
    },
    { $sort: { randomKey: 1, fabricId: 1 } },
    { $skip: (page - 1) * PAGE_SIZE },
    { $limit: PAGE_SIZE + 1 },
    { $project: CARD_PROJECT },
  ])) as RawFabric[];
  return { items: await cards(docs.slice(0, PAGE_SIZE)), hasMore: docs.length > PAGE_SIZE };
}

/** Random published fabrics (optionally within a category). */
async function sampleFabrics(size: number, category?: string, excludeId?: string): Promise<FabricCardData[]> {
  await connectDb();
  const match: Record<string, unknown> = { ...PUBLIC_FABRIC };
  if (category) match.category = category;
  if (excludeId) match.fabricId = { $ne: excludeId };
  const docs = (await Fabric.aggregate([{ $match: match }, { $sample: { size } }, { $project: CARD_PROJECT }])) as RawFabric[];
  return await cards(docs);
}

/** Page of a category (null = all fabrics) in the chosen order. Cached per category, page and sort. */
export async function getFabricPage(category: string | null, page: number, sort: SortKey = "default"): Promise<FabricPage> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  const filter: Record<string, unknown> = { ...PUBLIC_FABRIC };
  if (category) filter.category = category;
  return findPage(filter, page, false, sort);
}

/** Randomized all-fabrics pages. The seed is shared by the page and its load-more requests. */
export async function getRandomFabricPage(page: number, seed: number): Promise<FabricPage> {
  await connection();
  return findRandomPage({ ...PUBLIC_FABRIC }, page, seed);
}

/** Text search over the existing text index (name, description, category, colours, ID). Never cached. */
export async function searchFabrics(q: string, page: number, sort: SortKey = "default"): Promise<FabricPage> {
  await connection(); // request time only: the query touches the clock, which cannot be prerendered
  return findPage({ ...PUBLIC_FABRIC, $text: { $search: q } }, page, true, sort);
}

/** Number of fabrics matching a search (for "N results"). Never cached. */
export async function countSearch(q: string): Promise<number> {
  await connection();
  await connectDb();
  return Fabric.countDocuments({ ...PUBLIC_FABRIC, $text: { $search: q } });
}

/** Different on every request: call `connection()` first and wrap the caller in <Suspense>. */
export function getDiscoverFabrics(size = 8): Promise<FabricCardData[]> {
  return sampleFabrics(size);
}

/** Published fabric counts per category slug, plus the total. Uncategorised fabrics only count in the total. */
export async function getCategoryCounts(): Promise<{ total: number; bySlug: Record<string, number>; categories: CategoryItem[] }> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  await connectDb();
  const rows = (await Fabric.aggregate([
    { $match: PUBLIC_FABRIC },
    { $group: { _id: "$category", n: { $sum: 1 } } },
  ])) as { _id: string; n: number }[];
  const bySlug: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    total += r.n;
    if (r._id) bySlug[r._id] = r.n;
  }
  return { total, bySlug, categories: await readCategories() };
}

/** The chosen cover fabric of each category; a random fabric of that category if the cover is no longer published. */
async function loadCovers(): Promise<Record<string, FabricCardData>> {
  await connectDb();
  const docs = (await Fabric.find({ fabricId: { $in: Object.values(CATEGORY_COVERS) }, ...PUBLIC_FABRIC })
    .select(CARD_FIELDS)
    .lean()) as unknown as RawFabric[];
  const byId = new Map((await cards(docs)).map((c) => [c.fabricId, c]));
  const covers: Record<string, FabricCardData> = {};
  for (const r of await readCategories()) {
    const cover = byId.get(CATEGORY_COVERS[r.slug]) ?? (await sampleFabrics(1, r.slug))[0];
    if (cover) covers[r.slug] = cover;
  }
  return covers;
}

/** Cover photo per category for the home page "Browse by fabric" tiles. */
export async function getCategoryCovers(): Promise<Record<string, FabricCardData>> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  return loadCovers();
}

/** A few fabrics per category for the Fabrics page sections: the cover first, then random ones. */
export async function getCategoryPreviews(size = 4): Promise<Record<string, FabricCardData[]>> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  const covers = await loadCovers();
  const entries = await Promise.all(
    (await readCategories()).map(async (r) => {
      const cover = covers[r.slug];
      const rest = await sampleFabrics(cover ? size - 1 : size, r.slug, cover?.fabricId);
      return [r.slug, cover ? [cover, ...rest] : rest] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** A few random fabrics with no category, for the "More fabrics" section. */
export async function getUncategorisedPreview(size = 4): Promise<FabricCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  await connectDb();
  const docs = (await Fabric.aggregate([
    { $match: { ...PUBLIC_FABRIC, category: { $in: [null, ""] } } },
    { $sample: { size } },
    { $project: CARD_PROJECT },
  ])) as RawFabric[];
  return await cards(docs);
}

/** Cover photos for the home page hero slideshow. */
export async function getHeroFabrics(): Promise<FabricCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  const covers = await loadCovers();
  return HERO_CATEGORIES.map((slug) => covers[slug]).filter((c): c is FabricCardData => Boolean(c));
}

/** Published "Looks" for the home hero carousel, in slide order. */
export async function getLooks(): Promise<LookData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  await connectDb();
  const docs = await Look.find({ published: true }).sort({ order: 1 }).lean();
  const labels = await readCategoryLabels();
  const homeCategorySlugs = new Set(["cotton", "lace", "jacquard"]);
  return docs.map((d) => {
    const detectedCategory = categoryOf(d.caption);
    const categorySlug = d.categorySlug ?? (detectedCategory && homeCategorySlugs.has(detectedCategory) ? detectedCategory : undefined);
    const isHomeCategory = categorySlug !== undefined && homeCategorySlugs.has(categorySlug);
    return {
      id: String(d._id),
      image: { url: d.imageUrl, width: d.width, height: d.height },
      caption: d.caption,
      href: isHomeCategory ? `/fabrics/${categorySlug}` : d.fabricId ? `/f/${d.fabricId}` : `/fabrics/${d.categorySlug}`,
      ctaLabel: isHomeCategory ? `Shop ${labels[categorySlug] ?? categorySlug}` : d.ctaLabel ?? null,
    };
  });
}

export async function getFabric(fabricId: string): Promise<FabricDetailData | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  if (!FABRIC_ID.test(fabricId)) return null;
  await connectDb();
  const doc = (await Fabric.findOne({ fabricId, ...PUBLIC_FABRIC })
    .select({ ...CARD_FIELDS, description: 1, colors: 1 })
    .lean()) as unknown as RawFabric | null;
  const card = doc ? toCard(doc, await readCategoryLabels()) : null;
  if (!doc || !card) return null;
  return { ...card, description: doc.description ?? "", colors: doc.colors ?? [] };
}

export async function getRelatedFabrics(category: string, excludeId: string, size = 4): Promise<FabricCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  return category ? sampleFabrics(size, category, excludeId) : [];
}

/** Customer photos for the testimonials section. Separate from the catalogue (type "customer_photo"). */
export async function getTestimonials(): Promise<TestimonialData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  await connectDb();
  const docs = (await Fabric.find({ type: "customer_photo", status: "published" })
    .select({ fabricId: 1, images: { $slice: 1 } })
    .sort({ fabricId: 1 })
    .lean()) as unknown as RawFabric[];
  return docs.flatMap((d) => {
    const img = d.images?.[0];
    return img ? [{ fabricId: d.fabricId, image: { url: img.url, width: img.width ?? 760, height: img.height ?? 1140 } }] : [];
  });
}
