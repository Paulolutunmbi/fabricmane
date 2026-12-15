import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { connectDb } from "./db";
import { Fabric } from "./Fabric";
import { Look } from "./Look";
import { CATEGORY_COVERS, HERO_CATEGORIES } from "./covers";
import { readCategories, readCategoryLabels, type CategoryItem } from "./categories";
import { categoryOf } from "./taxonomy";
import { lagosDay, pickSectionImage, secondsToLagosMidnight } from "./section-image";
import { eligibleSectionIds } from "./section-eligible";
import type { SortKey } from "./sort";
import type { FabricCardData, FabricDetailData, FabricPage, LookData, TestimonialData } from "./fabric-types";

/**
 * Read-only storefront queries. Server-side only. Every query is limited to published records, and
 * catalogue queries to type "fabric": customer photos never appear in the catalogue, counts or search.
 */
export const PAGE_SIZE = 24;
const FABRIC_ID = /^FB-\d{6}$/;
// hasPerson: photos with a person in them (Cloudinary face detection) never reach the catalogue, counts or search.
const PUBLIC_FABRIC = { type: "fabric", status: "published", hasPerson: { $ne: true } } as const;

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
 *  - default: newest first, i.e. fabric ID descending (search: relevance, then newest). Fabric IDs are never reused and
 *    rise with every import (older weeks first, then each new week), so the highest ID is the newest fabric.
 *  - newest: the same as default (fabric ID descending)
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
    query.sort(ranked ? { score: { $meta: "textScore" }, fabricId: -1 } : { fabricId: -1 });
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

/** The newest published fabrics (highest fabric ID first). category "" = fabrics with no category. */
async function newestFabrics(size: number, category?: string, excludeId?: string): Promise<FabricCardData[]> {
  await connectDb();
  const match: Record<string, unknown> = { ...PUBLIC_FABRIC };
  if (category === "") match.category = { $in: [null, ""] };
  else if (category) match.category = category;
  if (excludeId) match.fabricId = { $ne: excludeId };
  const docs = (await Fabric.find(match).sort({ fabricId: -1 }).limit(size).select(CARD_FIELDS).lean()) as unknown as RawFabric[];
  return await cards(docs);
}

/** Random published fabrics (optionally within a category). Only for Discover and related fabrics. */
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

/**
 * The cover fabric of each category: a hand-picked one from CATEGORY_COVERS only if it is published AND still in that
 * category; otherwise the newest fabric of the category.
 */
async function loadCovers(): Promise<Record<string, FabricCardData>> {
  await connectDb();
  const picked = Object.values(CATEGORY_COVERS);
  const docs = picked.length
    ? ((await Fabric.find({ fabricId: { $in: picked }, ...PUBLIC_FABRIC }).select(CARD_FIELDS).lean()) as unknown as RawFabric[])
    : [];
  const byId = new Map((await cards(docs)).map((c) => [c.fabricId, c]));
  const covers: Record<string, FabricCardData> = {};
  await Promise.all(
    (await readCategories()).map(async (r) => {
      const chosen = byId.get(CATEGORY_COVERS[r.slug]);
      const cover = chosen && chosen.category === r.slug ? chosen : (await newestFabrics(1, r.slug))[0];
      if (cover) covers[r.slug] = cover;
    }),
  );
  return covers;
}

/**
 * Today's picture for each fabric section (home "Browse by fabric" tiles): one of the section's published, person-free
 * fabrics, chosen by pickSectionImage from the Africa/Lagos date and the slug. The cache lasts until midnight in Lagos
 * (and is dropped with the "fabrics" tag when the catalogue changes), so the pick is stable all day and changes at
 * midnight. A section with no eligible fabric has no entry, so it is hidden.
 */
export async function getSectionImages(): Promise<{ day: string; images: Record<string, FabricCardData> }> {
  "use cache";
  const now = new Date();
  const toMidnight = secondsToLagosMidnight(now);
  cacheLife({ stale: 300, revalidate: Math.max(300, toMidnight), expire: toMidnight + 86_400 });
  cacheTag("fabrics");
  const day = lagosDay(now);
  await connectDb();
  const rows = (await Fabric.aggregate([
    { $match: { ...PUBLIC_FABRIC, category: { $nin: [null, ""] }, "images.0.url": { $exists: true, $ne: "" } } },
    { $group: { _id: "$category", rows: { $push: { fabricId: "$fabricId", hasPerson: "$hasPerson", image: { $first: "$images.url" } } } } },
  ])) as { _id: string; rows: { fabricId: string; hasPerson?: boolean; image?: string }[] }[];
  const picks = rows.map((r) => [r._id, pickSectionImage(eligibleSectionIds(r.rows), r._id, day)] as const).filter((p): p is readonly [string, string] => p[1] !== null);
  const docs = (await Fabric.find({ fabricId: { $in: picks.map((p) => p[1]) }, ...PUBLIC_FABRIC }).select(CARD_FIELDS).lean()) as unknown as RawFabric[];
  const byId = new Map((await cards(docs)).map((c) => [c.fabricId, c]));
  const images: Record<string, FabricCardData> = {};
  for (const [slug, id] of picks) {
    const card = byId.get(id);
    if (card) images[slug] = card;
  }
  return { day, images };
}

/** The newest few fabrics per category, for the Fabrics page sections. */
export async function getCategoryPreviews(size = 4): Promise<Record<string, FabricCardData[]>> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  const entries = await Promise.all((await readCategories()).map(async (r) => [r.slug, await newestFabrics(size, r.slug)] as const));
  return Object.fromEntries(entries);
}

/** The newest few fabrics with no category, for the "More fabrics" section. */
export async function getUncategorisedPreview(size = 4): Promise<FabricCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("fabrics");
  return newestFabrics(size, "");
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
