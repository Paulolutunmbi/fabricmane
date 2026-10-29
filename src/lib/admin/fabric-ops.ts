import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { connectDb } from "../db";
import { Fabric, type IFabric } from "../Fabric";
import { formatPrice, pricePerYard } from "../price";
import { categoryLabelOf, resolveCategory } from "./categories";
import { AdminLog, PendingChange, type PendingExample } from "./models";

/** Shared fabric logic for the assistant's tools: selecting, planning changes, applying them with an audit log. */

export const FABRIC_ID = /^FB-\d{6}$/;
export const PRICE_UNITS = ["5yards", "4yards", "yard", "set"] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];
export const MAX_TARGETS = 1000;

/** Fields the assistant may change. Snapshots for undo cover exactly these. */
const EDITABLE = ["name", "description", "category", "colors", "price", "priceUnit", "priceSort", "images", "featured", "status", "deletedAt"] as const;
export type Snapshot = Partial<Pick<IFabric, (typeof EDITABLE)[number]>>;
export type Patch = Record<string, unknown>;
export interface Target {
  fabricId: string;
  patch: Patch;
}
export type FabricDoc = Pick<IFabric, "fabricId" | "name" | "category" | "price" | "priceUnit" | "status" | "featured" | "images" | "description" | "colors"> & {
  priceSort?: number | null;
  deletedAt?: Date | null;
};

/** Makes the live storefront pick up a change straight away. */
export function revalidateStorefront(): void {
  revalidateTag("fabrics", { expire: 0 });
  revalidateTag("site-content", { expire: 0 });
  revalidatePath("/", "layout"); // also purge the prerendered pages themselves, so the very next visit is already fresh
}

// ---------- selecting ----------

export const filterSchema = z.object({
  ids: z.array(z.string().regex(FABRIC_ID)).max(200).optional().describe("Specific fabric IDs, e.g. FB-000123"),
  category: z.string().max(60).optional().describe('A category name or slug, or "uncategorised"'),
  visibility: z.enum(["published", "hidden", "unnamed"]).optional().describe("published = live on the site, hidden = not shown, unnamed = no name yet"),
  nameContains: z.string().max(80).optional().describe("Words that appear in the fabric name"),
  hasPrice: z.boolean().optional().describe("true = only fabrics with a price, false = only Enquire for Price"),
});
export type Filter = z.infer<typeof filterSchema>;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mongo filter for a Filter. Throws a readable Error for an unknown category or an empty filter. */
export async function buildQuery(f: Filter): Promise<Record<string, unknown>> {
  if (!f.ids?.length && !f.category && !f.visibility && !f.nameContains && f.hasPrice === undefined) {
    throw new Error("Say which fabrics: give IDs, a category, a name, or visibility. I will not touch everything at once.");
  }
  const q: Record<string, unknown> = { type: "fabric", deletedAt: null, status: { $ne: "archived" } };
  if (f.ids?.length) q.fabricId = { $in: f.ids };
  if (f.category) {
    const c = f.category.trim().toLowerCase();
    if (c === "uncategorised" || c === "uncategorized") q.category = { $in: [null, ""] };
    else {
      const slug = await resolveCategory(f.category);
      if (!slug) throw new Error(`There is no category called "${f.category}". Use list_categories to see them.`);
      q.category = slug;
    }
  }
  if (f.visibility === "published") q.status = "published";
  if (f.visibility === "hidden") q.status = { $in: ["draft", "needs_review"] };
  const and: Record<string, unknown>[] = [];
  if (f.visibility === "unnamed") and.push({ $or: [{ name: "" }, { name: null }, { name: { $exists: false } }] });
  if (f.nameContains) for (const w of f.nameContains.trim().split(/\s+/).slice(0, 6)) and.push({ name: { $regex: escapeRe(w), $options: "i" } });
  if (f.hasPrice === true) q.price = { $ne: null };
  if (f.hasPrice === false) q.price = null;
  if (and.length) q.$and = and;
  return q;
}

export async function selectFabrics(f: Filter, limit = MAX_TARGETS + 1): Promise<FabricDoc[]> {
  await connectDb();
  const docs = await Fabric.find(await buildQuery(f)).sort({ fabricId: 1 }).limit(limit).lean();
  return docs as unknown as FabricDoc[];
}

export async function getFabricDoc(fabricId: string): Promise<FabricDoc | null> {
  await connectDb();
  return (await Fabric.findOne({ fabricId, type: "fabric", deletedAt: null }).lean()) as unknown as FabricDoc | null;
}

// ---------- planning a change ----------

export const changeSchema = z.object({
  type: z.enum(["set_price", "add_to_price", "percent_change", "enquire_for_price", "publish", "unpublish", "move_category", "set_featured"]),
  amount: z.number().optional().describe("set_price: the new price in naira. add_to_price: naira to add (negative to reduce). percent_change: percent, e.g. 10 or -10"),
  priceUnit: z.enum(PRICE_UNITS).optional().describe("Price basis for set_price: 5yards, 4yards, yard or set"),
  category: z.string().max(60).optional().describe('Target category for move_category, or "uncategorised"'),
  featured: z.boolean().optional().describe("For set_featured"),
});
export type Change = z.infer<typeof changeSchema>;

export function priceFields(price: number, unit: PriceUnit): Patch {
  return { price, priceUnit: unit, priceSort: pricePerYard(price, unit) };
}

const NO_PRICE: Patch = { price: null, priceUnit: null, priceSort: null };

/** Patch for one fabric, or a reason it is skipped. Never invents a price: add/percent need an existing price. */
export function planChange(doc: FabricDoc, change: Change, resolvedCategory: string | null): { patch: Patch } | { skip: string } {
  switch (change.type) {
    case "set_price": {
      if (!(change.amount && change.amount > 0)) return { skip: "no valid price given" };
      const unit = change.priceUnit ?? (doc.priceUnit as PriceUnit | null);
      if (!unit) return { skip: "no price basis (for 5 yards, per yard...) known" };
      return { patch: priceFields(Math.round(change.amount), unit) };
    }
    case "add_to_price":
    case "percent_change": {
      if (doc.price == null || !doc.priceUnit) return { skip: "no price to change (Enquire for Price)" };
      if (change.amount === undefined) return { skip: "no amount given" };
      const next = Math.round(change.type === "add_to_price" ? doc.price + change.amount : doc.price * (1 + change.amount / 100));
      if (!(next > 0)) return { skip: "the new price would be zero or negative" };
      return { patch: priceFields(next, doc.priceUnit as PriceUnit) };
    }
    case "enquire_for_price":
      return doc.price == null ? { skip: "already Enquire for Price" } : { patch: { ...NO_PRICE } };
    case "publish":
      if (doc.status === "published") return { skip: "already published" };
      if (!doc.images?.length) return { skip: "has no photo" };
      return { patch: { status: "published" } };
    case "unpublish":
      return doc.status === "published" ? { patch: { status: "draft" } } : { skip: "already hidden" };
    case "move_category":
      if (resolvedCategory === null) return { skip: "unknown category" };
      return doc.category === resolvedCategory ? { skip: "already in that category" } : { patch: { category: resolvedCategory } };
    case "set_featured":
      if (change.featured === undefined) return { skip: "no value given" };
      return doc.featured === change.featured ? { skip: "already set" } : { patch: { featured: change.featured } };
  }
}

/** Target category slug for a move ("" = uncategorised); throws a readable error if it does not exist. */
export async function resolveMoveTarget(category: string | undefined): Promise<string> {
  if (!category) throw new Error("Which category should they move to?");
  const c = category.trim().toLowerCase();
  if (c === "uncategorised" || c === "uncategorized") return "";
  const slug = await resolveCategory(category);
  if (!slug) throw new Error(`There is no category called "${category}". Use list_categories to see them, or ask me to create it.`);
  return slug;
}

// ---------- describing (for previews and result cards) ----------

export function label(doc: Pick<FabricDoc, "fabricId" | "name">): string {
  return doc.name ? `${doc.fabricId} · ${doc.name}` : `${doc.fabricId} · (no name)`;
}

/** Plain text of the fields a patch changes, before and after. */
export async function describePatch(doc: FabricDoc, patch: Patch): Promise<{ before: string; after: string }> {
  const b: string[] = [];
  const a: string[] = [];
  const merged = { ...doc, ...patch } as FabricDoc;
  if ("price" in patch || "priceUnit" in patch) {
    b.push(formatPrice(doc.price ?? null, doc.priceUnit ?? null));
    a.push(formatPrice(merged.price ?? null, merged.priceUnit ?? null));
  }
  if ("name" in patch) {
    b.push(doc.name || "(no name)");
    a.push(merged.name);
  }
  if ("category" in patch) {
    b.push(await categoryLabelOf(doc.category ?? ""));
    a.push(await categoryLabelOf(merged.category ?? ""));
  }
  if ("status" in patch) {
    b.push(doc.status === "published" ? "shown" : doc.status === "archived" ? "removed" : "hidden");
    a.push(merged.status === "published" ? "shown" : merged.status === "archived" ? "removed" : "hidden");
  }
  if ("featured" in patch) {
    b.push(doc.featured ? "featured" : "not featured");
    a.push(merged.featured ? "featured" : "not featured");
  }
  if ("description" in patch) {
    b.push("description");
    a.push("description updated");
  }
  if ("colors" in patch) {
    b.push(`colours: ${(doc.colors ?? []).join(", ") || "none"}`);
    a.push(`colours: ${(merged.colors ?? []).join(", ") || "none"}`);
  }
  if ("images" in patch) {
    b.push(`${doc.images?.length ?? 0} photo(s)`);
    a.push(`${merged.images?.length ?? 0} photo(s)`);
  }
  return { before: b.join(" · ") || "-", after: a.join(" · ") || "-" };
}

// ---------- applying (with audit log) ----------

function snapshotOf(doc: FabricDoc): Snapshot {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE) out[k] = (doc as unknown as Record<string, unknown>)[k] ?? null;
  return out as Snapshot;
}

/** Writes patches, records one AdminLog entry (the undo point) and refreshes the storefront. */
export async function applyTargets(tool: string, summary: string, targets: Target[]): Promise<{ count: number; logId: string }> {
  await connectDb();
  const ids = targets.map((t) => t.fabricId);
  const docs = (await Fabric.find({ fabricId: { $in: ids } }).lean()) as unknown as FabricDoc[];
  const before: Record<string, Snapshot | null> = {};
  for (const d of docs) before[d.fabricId] = snapshotOf(d);
  const live = targets.filter((t) => before[t.fabricId]);
  if (!live.length) throw new Error("Those fabrics no longer exist.");
  await Fabric.bulkWrite(live.map((t) => ({ updateOne: { filter: { fabricId: t.fabricId }, update: { $set: t.patch } } })));
  const after: Record<string, Patch> = {};
  for (const t of live) after[t.fabricId] = t.patch;
  const log = await AdminLog.create({ tool, summary, kind: "fabric", affectedIds: live.map((t) => t.fabricId), before, after });
  revalidateStorefront();
  return { count: live.length, logId: String(log._id) };
}

export interface Proposal {
  id: string;
  tool: string;
  summary: string;
  count: number;
  examples: PendingExample[];
  warnings: string[];
  expiresAt: string;
}

const PENDING_MINUTES = 30;

/** Stores a bulk/destructive change as a pending proposal. Nothing is written to fabrics until confirmPending runs. */
export async function propose(args: {
  tool: string;
  summary: string;
  targets: Target[];
  docs: FabricDoc[];
  warnings?: string[];
}): Promise<Proposal> {
  await connectDb();
  const byId = new Map(args.docs.map((d) => [d.fabricId, d]));
  const examples: PendingExample[] = [];
  for (const t of args.targets.slice(0, 5)) {
    const doc = byId.get(t.fabricId);
    if (!doc) continue;
    examples.push({ id: t.fabricId, label: label(doc), ...(await describePatch(doc, t.patch)) });
  }
  const pending = await PendingChange.create({
    tool: args.tool,
    args: { targets: args.targets },
    summary: args.summary,
    count: args.targets.length,
    examples,
    warnings: args.warnings ?? [],
    expiresAt: new Date(Date.now() + PENDING_MINUTES * 60_000),
  });
  return {
    id: String(pending._id),
    tool: args.tool,
    summary: args.summary,
    count: args.targets.length,
    examples,
    warnings: args.warnings ?? [],
    expiresAt: pending.expiresAt.toISOString(),
  };
}

/** The confirm step. Runs ONLY from the confirm endpoint (button or typed "yes"), never from a model tool call. */
export async function confirmPending(id: string): Promise<{ ok: boolean; message: string; count?: number }> {
  await connectDb();
  if (!/^[a-f0-9]{24}$/.test(id)) return { ok: false, message: "That proposal was not found." };
  // atomically claim it so a double tap cannot apply it twice
  const claimed = await PendingChange.findOneAndUpdate(
    { _id: id, status: "pending", expiresAt: { $gt: new Date() } },
    { $set: { status: "confirmed" } },
    { returnDocument: "before" },
  ).lean();
  if (!claimed) return { ok: false, message: "That proposal has already been used or has expired. Please ask again." };
  try {
    if (claimed.tool === "delete_category") {
      const { executeDeleteCategory } = await import("./category-ops");
      await executeDeleteCategory((claimed.args as { slug: string }).slug, claimed.summary);
      return { ok: true, message: `Done: ${claimed.summary}.`, count: 1 };
    }
    const { targets } = claimed.args as { targets: Target[] };
    const { count } = await applyTargets(claimed.tool, claimed.summary, targets);
    return { ok: true, message: `Done: ${claimed.summary}.`, count };
  } catch (err) {
    await PendingChange.updateOne({ _id: id }, { $set: { status: "pending" } }); // nothing was written: allow a retry
    return { ok: false, message: err instanceof Error ? err.message : "The change could not be applied." };
  }
}

export async function cancelPending(id: string): Promise<{ ok: boolean; message: string }> {
  await connectDb();
  if (!/^[a-f0-9]{24}$/.test(id)) return { ok: false, message: "That proposal was not found." };
  const r = await PendingChange.updateOne({ _id: id, status: "pending" }, { $set: { status: "cancelled" } });
  return r.modifiedCount ? { ok: true, message: "Cancelled. Nothing was changed." } : { ok: false, message: "That proposal was already used or has expired." };
}

// ---------- undo ----------

/** Undo the most recent change that has not been undone. Restores the saved previous state. */
export async function undoLast(): Promise<{ ok: boolean; message: string }> {
  await connectDb();
  const log = await AdminLog.findOne({ undone: false }).sort({ createdAt: -1, _id: -1 });
  if (!log) return { ok: false, message: "There is nothing to undo." };
  return undoLog(String(log._id));
}

/** Undo one entry, but only the latest not-yet-undone one (undoing an older one could overwrite newer changes). */
export async function undoLog(id: string): Promise<{ ok: boolean; message: string }> {
  await connectDb();
  const latest = await AdminLog.findOne({ undone: false }).sort({ createdAt: -1, _id: -1 });
  if (!latest) return { ok: false, message: "There is nothing to undo." };
  if (String(latest._id) !== id) return { ok: false, message: "Only the most recent change can be undone. Undo that one first." };

  if (latest.kind === "fabric") {
    const before = latest.before as Record<string, Snapshot | null>;
    const ops = Object.entries(before).map(([fabricId, snap]) =>
      snap === null
        ? // the fabric was created by this change: hide it, never hard-delete (its ID is never reused)
          { updateOne: { filter: { fabricId }, update: { $set: { status: "archived", deletedAt: new Date() } } } }
        : { updateOne: { filter: { fabricId }, update: { $set: snap } } },
    );
    await Fabric.bulkWrite(ops);
  } else {
    const { undoNonFabric } = await import("./site-ops");
    try {
      await undoNonFabric(latest.kind, latest.before);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : "That could not be undone." };
    }
  }
  latest.undone = true;
  await latest.save();
  revalidateStorefront();
  return { ok: true, message: `Undone: ${latest.summary}` };
}
