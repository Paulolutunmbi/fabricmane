import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { Look } from "../Look";
import { AdminLog, SiteContent } from "./models";
import { resolveCategory } from "./categories";
import { undoCategory } from "./category-ops";
import { revalidateStorefront, FABRIC_ID } from "./fabric-ops";

/** Site content and home-hero "looks": small edits that apply immediately and are undoable. */

export const SITE_KEYS = {
  announcement: { label: "Announcement bar text shown at the top of the site (empty clears it)", max: 200, url: false },
  "social.instagram": { label: "Instagram link", max: 300, url: true },
  "social.threads": { label: "Threads link", max: 300, url: true },
} as const;
export type SiteKey = keyof typeof SITE_KEYS;
export const siteKeys = Object.keys(SITE_KEYS) as SiteKey[];

export async function getAllSiteContent(): Promise<Record<string, string>> {
  await connectDb();
  const docs = await SiteContent.find().lean();
  return Object.fromEntries(docs.map((d) => [d.key, d.value]));
}

export async function setSiteContent(key: string, value: string): Promise<{ summary: string }> {
  const spec = SITE_KEYS[key as SiteKey];
  if (!spec) throw new Error(`I can only edit: ${siteKeys.join(", ")}.`);
  const v = value.trim();
  if (v.length > spec.max) throw new Error(`That is too long (maximum ${spec.max} characters).`);
  if (spec.url && v) {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      throw new Error("That does not look like a full link (it should start with https://).");
    }
    if (u.protocol !== "https:") throw new Error("Links must start with https://.");
  }
  await connectDb();
  const prev = await SiteContent.findOne({ key }).lean();
  await SiteContent.updateOne({ key }, { $set: { value: v } }, { upsert: true });
  const summary = v ? `${key} set to "${v.length > 60 ? v.slice(0, 57) + "..." : v}"` : `${key} cleared`;
  await AdminLog.create({ tool: "update_site_content", summary, kind: "siteContent", affectedIds: [key], before: { key, value: prev ? prev.value : null }, after: { key, value: v } });
  revalidateStorefront();
  return { summary };
}

// ---------- looks (home hero slides) ----------

export interface LookRow {
  position: number;
  id: string;
  caption: string;
  button: string | null;
  link: string;
  published: boolean;
}

export async function listLooks(): Promise<LookRow[]> {
  await connectDb();
  const docs = await Look.find().sort({ order: 1 }).lean();
  return docs.map((d, i) => ({
    position: i + 1,
    id: String(d._id),
    caption: d.caption,
    button: d.ctaLabel ?? null,
    link: d.fabricId ? `/f/${d.fabricId}` : `/fabrics/${d.categorySlug}`,
    published: d.published,
  }));
}

export interface LookEdit {
  position: number;
  caption?: string;
  ctaLabel?: string;
  published?: boolean;
  linkToFabricId?: string;
  linkToCategory?: string;
}

export async function updateLook(e: LookEdit): Promise<{ summary: string }> {
  await connectDb();
  const docs = await Look.find().sort({ order: 1 }).lean();
  const doc = docs[e.position - 1];
  if (!doc) throw new Error(`There is no slide number ${e.position}.`);
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ""> = {};
  if (e.caption !== undefined) {
    if (!e.caption.trim()) throw new Error("The caption cannot be empty.");
    $set.caption = e.caption.trim().slice(0, 100);
  }
  if (e.ctaLabel !== undefined) $set.ctaLabel = e.ctaLabel.trim().slice(0, 40);
  if (e.published !== undefined) $set.published = e.published;
  if (e.linkToFabricId && e.linkToCategory) throw new Error("Link a slide to either a fabric or a category, not both.");
  if (e.linkToFabricId) {
    if (!FABRIC_ID.test(e.linkToFabricId)) throw new Error("That is not a fabric ID like FB-000123.");
    const f = await Fabric.findOne({ fabricId: e.linkToFabricId, type: "fabric", status: "published", deletedAt: null }).select("fabricId").lean();
    if (!f) throw new Error(`${e.linkToFabricId} is not a published fabric.`);
    $set.fabricId = e.linkToFabricId;
    $unset.categorySlug = "";
  }
  if (e.linkToCategory) {
    const slug = await resolveCategory(e.linkToCategory);
    if (!slug) throw new Error(`There is no category called "${e.linkToCategory}".`);
    $set.categorySlug = slug;
    $unset.fabricId = "";
  }
  if (!Object.keys($set).length) throw new Error("Nothing to change.");
  const keys = [...Object.keys($set), ...Object.keys($unset)];
  const prev: Record<string, unknown> = {};
  for (const k of keys) prev[k] = (doc as unknown as Record<string, unknown>)[k] ?? null;
  await Look.updateOne({ _id: doc._id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) });
  const summary = `home slide ${e.position} ("${doc.caption}") updated`;
  await AdminLog.create({ tool: "update_look", summary, kind: "look", affectedIds: [String(doc._id)], before: { id: String(doc._id), fields: prev }, after: $set });
  revalidateStorefront();
  return { summary };
}

/** Undo for site content and look entries (fabric entries are handled in fabric-ops). */
export async function undoNonFabric(kind: string, before: unknown): Promise<void> {
  await connectDb();
  if (kind === "siteContent") {
    const b = before as { key: string; value: string | null };
    if (b.value === null) await SiteContent.deleteOne({ key: b.key });
    else await SiteContent.updateOne({ key: b.key }, { $set: { value: b.value } }, { upsert: true });
  } else if (kind === "category") {
    await undoCategory(before);
  } else if (kind === "look") {
    const b = before as { id: string; fields: Record<string, unknown> };
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ""> = {};
    for (const [k, v] of Object.entries(b.fields)) (v === null ? $unset : $set)[k] = v === null ? "" : v;
    await Look.updateOne({ _id: b.id }, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) });
  }
}
