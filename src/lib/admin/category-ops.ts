import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { Look } from "../Look";
import { CATEGORY_RULES } from "../taxonomy";
import { revalidateStorefront, type Proposal } from "./fabric-ops";
import { AdminLog, Category, PendingChange } from "./models";

/**
 * Category management. Rules:
 *  - a slug is permanent (it is in public URLs): renaming changes the display name only;
 *  - a category that still has fabrics, or that a home slide links to, cannot be deleted until they are moved;
 *  - deleting needs the owner's confirmation (same stored-proposal flow as bulk changes).
 */
const RESERVED_SLUGS = new Set(["all", "list", "search", "new", "admin", "api"]);

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Moves the built-in 13 into the database the first time the owner edits categories (same data as scripts/seed-categories.ts). */
export async function ensureSeeded(): Promise<void> {
  await connectDb();
  if (await Category.estimatedDocumentCount()) return;
  await Category.insertMany(CATEGORY_RULES.map((r, i) => ({ slug: r.slug, label: r.label, order: i + 1 })));
}

function cleanLabel(name: string): string {
  const label = name.trim().replace(/\s+/g, " ");
  if (!label || label.length > 40) throw new Error("A category name must be 1 to 40 characters.");
  return label;
}

export async function createCategory(name: string): Promise<{ slug: string; label: string }> {
  const label = cleanLabel(name);
  await ensureSeeded();
  const slug = slugify(label);
  if (!slug || RESERVED_SLUGS.has(slug)) throw new Error(`"${label}" cannot be used as a category name. Please choose another.`);
  const all = await Category.find().lean();
  const clash = all.find((c) => c.slug === slug || norm(c.label) === norm(label));
  if (clash) throw new Error(`There is already a category called "${clash.label}".`);
  const order = Math.max(0, ...all.map((c) => c.order)) + 1;
  await Category.create({ slug, label, order });
  await AdminLog.create({ tool: "create_category", summary: `category "${label}" created`, kind: "category", affectedIds: [slug], before: { action: "create", slug }, after: { slug, label } });
  revalidateStorefront();
  return { slug, label };
}

/** Changes the display name only. The slug (and so every link) stays exactly as it is. */
export async function renameCategory(current: string, newName: string): Promise<{ slug: string; from: string; to: string }> {
  const label = cleanLabel(newName);
  await ensureSeeded();
  const all = await Category.find().lean();
  const want = norm(current);
  const cat = all.find((c) => norm(c.slug) === want || norm(c.label) === want);
  if (!cat) throw new Error(`There is no category called "${current}".`);
  const clash = all.find((c) => c.slug !== cat.slug && norm(c.label) === norm(label));
  if (clash) throw new Error(`There is already a category called "${clash.label}".`);
  if (cat.label === label) throw new Error("It already has that name.");
  await Category.updateOne({ slug: cat.slug }, { $set: { label } });
  await AdminLog.create({
    tool: "rename_category",
    summary: `category "${cat.label}" renamed to "${label}" (link /fabrics/${cat.slug} unchanged)`,
    kind: "category",
    affectedIds: [cat.slug],
    before: { action: "rename", slug: cat.slug, label: cat.label },
    after: { slug: cat.slug, label },
  });
  revalidateStorefront();
  return { slug: cat.slug, from: cat.label, to: label };
}

/** Why a category cannot be deleted right now, or null when it is empty and unused. */
async function deleteBlocker(slug: string): Promise<string | null> {
  const n = await Fabric.countDocuments({ type: "fabric", deletedAt: null, status: { $ne: "archived" }, category: slug });
  if (n) return `${n} fabric${n === 1 ? " is" : "s are"} still in it (including hidden ones). Move ${n === 1 ? "it" : "them"} to another category first.`;
  const slides = await Look.countDocuments({ categorySlug: slug });
  if (slides) return `${slides} home page slide${slides === 1 ? "" : "s"} link${slides === 1 ? "s" : ""} to it. Point ${slides === 1 ? "it" : "them"} somewhere else first.`;
  return null;
}

/** Step 1 of deleting: checks the blockers and stores a proposal. Nothing is deleted until the owner confirms. */
export async function proposeDeleteCategory(input: string): Promise<Proposal> {
  await ensureSeeded();
  const all = await Category.find().lean();
  const want = norm(input);
  const cat = all.find((c) => norm(c.slug) === want || norm(c.label) === want);
  if (!cat) throw new Error(`There is no category called "${input}".`);
  const blocker = await deleteBlocker(cat.slug);
  if (blocker) throw new Error(`"${cat.label}" cannot be deleted: ${blocker}`);
  const summary = `delete the empty category "${cat.label}"`;
  const p = await PendingChange.create({
    tool: "delete_category",
    args: { slug: cat.slug },
    summary,
    count: 1,
    examples: [{ id: cat.slug, label: cat.label, before: `/fabrics/${cat.slug} exists`, after: "category removed" }],
    warnings: [],
    expiresAt: new Date(Date.now() + 30 * 60_000),
  });
  return { id: String(p._id), tool: "delete_category", summary, count: 1, examples: p.examples, warnings: [], expiresAt: p.expiresAt.toISOString() };
}

/** Step 2, run only by the confirm endpoint. Re-checks the blockers: things may have changed since the preview. */
export async function executeDeleteCategory(slug: string, summary: string): Promise<void> {
  await connectDb();
  const cat = await Category.findOne({ slug }).lean();
  if (!cat) throw new Error("That category no longer exists.");
  const blocker = await deleteBlocker(slug);
  if (blocker) throw new Error(`"${cat.label}" can no longer be deleted: ${blocker}`);
  await Category.deleteOne({ slug });
  await AdminLog.create({ tool: "delete_category", summary, kind: "category", affectedIds: [slug], before: { action: "delete", slug, label: cat.label, order: cat.order }, after: null });
  revalidateStorefront();
}

/** Undo for category changes (called from the shared undo in fabric-ops via site-ops). */
export async function undoCategory(before: unknown): Promise<void> {
  await connectDb();
  const b = before as { action: "create" | "rename" | "delete"; slug: string; label?: string; order?: number };
  if (b.action === "create") {
    const blocker = await deleteBlocker(b.slug);
    if (blocker) throw new Error(`Cannot undo: ${blocker}`);
    await Category.deleteOne({ slug: b.slug });
  } else if (b.action === "rename") {
    await Category.updateOne({ slug: b.slug }, { $set: { label: b.label } });
  } else {
    await Category.updateOne({ slug: b.slug }, { $set: { label: b.label, order: b.order ?? 99 } }, { upsert: true });
  }
}
